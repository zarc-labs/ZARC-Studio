// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-SAFE-004/005 (closure W8, S48-01/S48-02): signed configuration store and
   bounded secrets vault. Platform WebCrypto only (globalThis.crypto.subtle and
   the base64 globals) - no node built-ins, so the domain layer stays
   platform-neutral. In-memory bounded stores: no filesystem, network or
   execution authority. Configuration records carry an HMAC-SHA-256 signature
   over canonical JSON; secrets are AES-GCM encrypted under a master key with a
   fresh per-secret IV and authenticated associated data (the secret name).
   Plaintext is never recorded: event adapters receive names and metadata only,
   and the shared redaction policy applies to every recorded detail. */

import {sortedMemberNames} from '../core/canonical-order.mjs';

const MAX_CONFIGS = 64;
const MAX_SECRETS = 256;
const MAX_CONFIG_BYTES = 65536;
const MAX_SECRET_BYTES = 4096;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const KEY_BYTES = 32;

const assert = (ok, message) => { if (!ok) throw new Error(message); };
const plain = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const copy = v => JSON.parse(JSON.stringify(v));
const nameOk = v => typeof v === 'string' && NAME.test(v);

function subtle() {
  const c = globalThis.crypto?.subtle;
  assert(c, 'WebCrypto subtle is unavailable in this runtime');
  return c;
}

const bytesOf = text => new TextEncoder().encode(text);
const textOf = bytes => new TextDecoder().decode(bytes);
const toHex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = hex => {
  assert(typeof hex === 'string' && hex.length === KEY_BYTES * 2 && /^[0-9a-f]+$/.test(hex), 'Invalid key material');
  const out = new Uint8Array(KEY_BYTES);
  for (let i = 0; i < KEY_BYTES; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};
const toB64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = value => {
  assert(typeof value === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(value), 'Invalid encoded material');
  return Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
};

// Canonical JSON: object members in OAIF `core.md:26` order (Unicode code point)
// at every depth, no whitespace. Two structurally equal configurations always
// canonicalise byte-identically, and the HMAC below is taken over those bytes.
function canonical(value) {
  const walk = v => {
    if (Array.isArray(v)) return v.map(walk);
    if (plain(v)) return sortedMemberNames(v).map(k => [k, walk(v[k])]);
    assert(typeof v !== 'function' && typeof v !== 'undefined', 'Non-serialisable configuration value');
    return v;
  };
  return JSON.stringify(walk(value));
}

async function importKey(raw, usage) {
  return subtle().importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}
async function importAes(raw) {
  return subtle().importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const constantTimeEqual = (a, b) => a.length === b.length && a.split('').reduce((acc, ch, i) => acc | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

/* S48-01: protected configuration store with signed records. */
export function createConfigStore({ key, events = null } = {}) {
  assert(key !== undefined, 'Signing key required');
  let signing = fromHex(key);
  let keyHex = key;
  let signKey = null; // lazily imported CryptoKey bound to keyHex
  const entries = new Map();
  let seq = 0;

  const emit = (actor, subject, outcome, detail) => {
    events?.record({ at: Date.now(), kind: 'configuration', actor, subject, outcome, detail });
  };
  const ensureKey = async () => {
    if (!signKey || signKeyHex !== keyHex) { signKey = await importKey(signing, 'sign'); signKeyHex = keyHex; }
    return signKey;
  };
  let signKeyHex = null;

  const validateConfig = config => {
    assert(plain(config), 'Configuration must be a plain object');
    const text = canonical(config);
    assert(text.length <= MAX_CONFIG_BYTES, 'Configuration exceeds size limit');
    return text;
  };

  return Object.freeze({
    async set(name, config, { actor = 'local-operator' } = {}) {
      assert(nameOk(name), 'Invalid configuration name');
      assert(actor !== null && typeof actor === 'string' && actor.length <= 100, 'Invalid actor');
      if (entries.size >= MAX_CONFIGS && !entries.has(name)) throw new Error('Configuration store capacity reached');
      const text = validateConfig(config);
      const k = await ensureKey();
      const signature = toHex(await subtle().sign('HMAC', k, bytesOf(text)));
      const revision = `${++seq}`;
      entries.set(name, { name, config: copy(config), canonical: text, signature, algorithm: 'HMAC-SHA-256', keyId: keyHex.slice(0, 8), revision, updatedAt: Date.now() });
      emit(actor, `config:${name}`, 'permitted', { reference: `revision ${revision}` });
      return { name, revision, signature, algorithm: 'HMAC-SHA-256', keyId: entries.get(name).keyId };
    },
    async get(name, { actor = 'local-operator' } = {}) {
      assert(nameOk(name), 'Invalid configuration name');
      const entry = entries.get(name);
      if (!entry) { emit(actor, `config:${name}`, 'refused', { reason: 'unknown configuration' }); throw new Error('Unknown configuration'); }
      const k = await importKey(signing, 'sign');
      const expected = toHex(await subtle().sign('HMAC', k, bytesOf(entry.canonical)));
      if (!constantTimeEqual(expected, entry.signature)) {
        emit(actor, `config:${name}`, 'refused', { reason: 'signature verification failed' });
        throw new Error('Configuration signature verification failed; record refused');
      }
      return copy(entry);
    },
    async rotateKey(nextKey, { actor = 'local-operator' } = {}) {
      const next = fromHex(nextKey);
      const k = await importKey(next, 'sign');
      // Re-sign every stored record under the new key; a record that fails to
      // re-sign is dropped rather than carried with a stale signature.
      const previous = [];
      for (const entry of entries.values()) {
        const signature = toHex(await subtle().sign('HMAC', k, bytesOf(entry.canonical)));
        previous.push({ ...entry, signature, keyId: nextKey.slice(0, 8) });
      }
      entries.clear();
      for (const entry of previous) entries.set(entry.name, entry);
      keyHex = nextKey; signing = next; signKeyHex = null;
      emit(actor, 'config-store:key', 'permitted', { reference: `rotated ${previous.length} records` });
      return { rotated: previous.length };
    },
    snapshot() {
      return { version: 1, count: entries.size, names: [...entries.keys()].sort(), secrecy: 'plaintext configuration may leave via get(); events carry names and revisions only' };
    },
  });
}

/* S48-02: bounded secrets vault with an explicit credential-rotation story. */
export function createSecretsVault({ masterKey, events = null } = {}) {
  assert(masterKey !== undefined, 'Master key required');
  const master = fromHex(masterKey);
  const secrets = new Map();
  let reveals = 0;

  const emit = (actor, subject, outcome, detail) => {
    events?.record({ at: Date.now(), kind: 'security', actor, subject, outcome, detail });
  };
  const validateName = name => {
    assert(nameOk(name), 'Invalid secret name');
    return name;
  };

  const encrypt = async (name, value) => {
    assert(typeof value === 'string' && value.length > 0 && value.length <= MAX_SECRET_BYTES, 'Invalid secret value');
    const k = await importAes(master);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: bytesOf(name) }, k, bytesOf(value));
    return { ciphertext: toB64(ciphertext), iv: toB64(iv) };
  };

  return Object.freeze({
    async put(name, value, { actor = 'local-operator', expiresAt = null } = {}) {
      validateName(name);
      assert(actor !== null && typeof actor === 'string' && actor.length <= 100, 'Invalid actor');
      if (secrets.size >= MAX_SECRETS && !secrets.has(name)) throw new Error('Secrets vault capacity reached');
      const sealed = await encrypt(name, value);
      assert(expiresAt === null || (Number.isSafeInteger(expiresAt) && expiresAt > 0), 'Invalid expiry');
      const existing = secrets.get(name);
      secrets.set(name, {
        name, ...sealed, version: (existing?.version ?? 0) + 1,
        createdAt: existing?.createdAt ?? Date.now(), rotatedAt: existing ? Date.now() : null,
        expiresAt, algorithm: 'AES-256-GCM',
      });
      emit(actor, `secret-store:${name}`, 'permitted', { reference: `version ${secrets.get(name).version}` });
      // Metadata only: the stored value never appears in any return or event.
      const { ciphertext, iv, ...meta } = secrets.get(name);
      return copy(meta);
    },
    async get(name, { actor = 'local-operator' } = {}) {
      validateName(name);
      const entry = secrets.get(name);
      if (!entry) { emit(actor, `secret-store:${name}`, 'refused', { reason: 'unknown secret' }); throw new Error('Unknown secret'); }
      if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
        emit(actor, `secret-store:${name}`, 'refused', { reason: 'expired' });
        throw new Error('Secret expired');
      }
      try {
        const k = await importAes(master);
        const text = textOf(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(entry.iv), additionalData: bytesOf(name) }, k, fromB64(entry.ciphertext)));
        reveals += 1;
        emit(actor, `secret-store:${name}`, 'permitted', { reference: `reveal ${reveals}; version ${entry.version}` });
        return text;
      } catch {
        emit(actor, `secret-store:${name}`, 'failure', { reason: 'decryption failed' });
        throw new Error('Secret decryption failed; record refused');
      }
    },
    async rotate(name, value, { actor = 'local-operator' } = {}) {
      const before = secrets.get(name);
      assert(before, 'Unknown secret; rotate requires an existing secret');
      const meta = await this.put(name, value, { actor, expiresAt: before.expiresAt });
      emit(actor, `secret-store:${name}`, 'permitted', { reference: 'credential rotation' });
      return meta;
    },
    async destroy(name, { actor = 'local-operator' } = {}) {
      assert(secrets.delete(name), 'Unknown secret');
      emit(actor, `secret-store:${name}`, 'permitted', { reference: 'destroyed' });
    },
    audit() {
      return { version: 1, count: secrets.size, reveals, names: [...secrets.keys()].sort(), secrecy: 'encrypted at rest in memory; plaintext only via authenticated get(); events carry names only' };
    },
    exportEncrypted() {
      return copy([...secrets.values()].map(({ ciphertext, iv, name, version, algorithm }) => ({ name, ciphertext, iv, version, algorithm })));
    },
  });
}

export const limits = Object.freeze({ MAX_CONFIGS, MAX_SECRETS, MAX_CONFIG_BYTES, MAX_SECRET_BYTES, KEY_BYTES });