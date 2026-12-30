// SPDX-License-Identifier: Apache-2.0
// Trusted-host OTA test-target admission. Keys and policy are supplied by the
// host operator. No network, physical flashing or Uptane conformance claim.
import { createHash, createPublicKey, verify } from 'node:crypto';

const MAX_IMAGE = 32 * 1024 * 1024;
const id = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(x);
const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const counter = x => Number.isSafeInteger(x) && x >= 0;
const need = (condition, code) => { if (!condition) throw new Error(code); };
const closed = (o, keys) => o !== null && typeof o === 'object' &&
  !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype &&
  Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestKeys = ['schema','target','version','securityVersion','sha256','size','dependencies'];
const recoveryKeys = ['schema','target','from','to','nonce','expiresMs'];

// Explicit field ordering defines the signed representation. Reject unknown
// fields and duplicate dependency names to avoid ambiguous interpretations.
export function canonicalManifest(m) {
  need(closed(m, manifestKeys) && m.schema === 'zarc.ota.manifest/1' &&
    id(m.target) && typeof m.version === 'string' &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(m.version) && m.version.length <= 64 &&
    counter(m.securityVersion) && digest(m.sha256) && counter(m.size) && m.size > 0 && m.size <= MAX_IMAGE &&
    Array.isArray(m.dependencies) && m.dependencies.length <= 64, 'INVALID_MANIFEST');
  const seen = new Set();
  const dependencies = m.dependencies.map(d => {
    need(closed(d,['target','minSecurityVersion']) && id(d.target) &&
      counter(d.minSecurityVersion) && !seen.has(d.target) && d.target !== m.target, 'INVALID_DEPENDENCY');
    seen.add(d.target);
    return { target: d.target, minSecurityVersion: d.minSecurityVersion };
  }).sort((a,b) => a.target < b.target ? -1 : a.target > b.target ? 1 : 0);
  return Buffer.from(JSON.stringify({schema:m.schema,target:m.target,version:m.version,
    securityVersion:m.securityVersion,sha256:m.sha256,size:m.size,dependencies}), 'utf8');
}
export function canonicalRecovery(t) {
  need(closed(t,recoveryKeys) && t.schema === 'zarc.ota.recovery/1' && id(t.target) &&
    digest(t.from) && digest(t.to) && id(t.nonce) && counter(t.expiresMs), 'INVALID_RECOVERY');
  return Buffer.from(JSON.stringify({schema:t.schema,target:t.target,from:t.from,to:t.to,
    nonce:t.nonce,expiresMs:t.expiresMs}), 'utf8');
}
function authenticate(bytes, envelope, keys) {
  need(closed(envelope,['keyId','signature']) && id(envelope.keyId) &&
    typeof envelope.signature === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(envelope.signature), 'INVALID_SIGNATURE_ENVELOPE');
  need(keys.has(envelope.keyId), 'UNTRUSTED_KEY');
  const key = createPublicKey(keys.get(envelope.keyId));
  need(key.asymmetricKeyType === 'ed25519', 'INVALID_KEY_TYPE');
  const sig = Buffer.from(envelope.signature,'base64');
  need(sig.length === 64 && sig.toString('base64') === envelope.signature &&
    verify(null,bytes,key,sig), 'SIGNATURE_REJECTED');
}

// A single trusted test target. The caller must persist the anti-rollback
// high-water mark and nonce journal in protected storage before any production
// use. This model never executes or writes firmware.
export class OtaTestTarget {
  #target; #releaseKeys; #recoveryKeys; #versions; #floor; #active = null;
  #previous = null; #staged = null; #status = 'IDLE'; #events = []; #used = new Set(); #sequence = 0;
  constructor({target,releaseKeys,recoveryKeys,dependencies = {},securityFloor = 0}) {
    need(id(target) && releaseKeys instanceof Map && recoveryKeys instanceof Map &&
      counter(securityFloor) && dependencies && Object.getPrototypeOf(dependencies) === Object.prototype, 'INVALID_POLICY');
    need(Object.entries(dependencies).every(([k,v]) => id(k) && counter(v)), 'INVALID_POLICY');
    this.#target = target;
    this.#releaseKeys = new Map(releaseKeys); this.#recoveryKeys = new Map(recoveryKeys);
    this.#versions = new Map(Object.entries(dependencies)); this.#floor = securityFloor;
  }
  #record(kind, details = {}) {
    this.#events.push({ sequence: ++this.#sequence, kind, ...details });
    if (this.#events.length > 10000) this.#events.shift();
  }
  stage(manifest, signature, image) {
    need(this.#status !== 'ACTIVE', 'CONFIRM_OR_RECOVER_FIRST');
    // A failed replacement must never leave an older staged image activatable.
    this.#staged = null;
    this.#status = this.#active ? 'CONFIRMED' : 'IDLE';
    try {
      const bytes = canonicalManifest(manifest);
      authenticate(bytes, signature, this.#releaseKeys);
      need(manifest.target === this.#target, 'TARGET_MISMATCH');
      need(manifest.securityVersion >= this.#floor, 'ANTI_ROLLBACK');
      need(Buffer.isBuffer(image) && image.length === manifest.size && hash(image) === manifest.sha256, 'IMAGE_MISMATCH');
      need(manifest.dependencies.every(d => (this.#versions.get(d.target) ?? -1) >= d.minSecurityVersion), 'DEPENDENCY_MISMATCH');
      need(this.#active?.manifest.sha256 !== manifest.sha256, 'ALREADY_ACTIVE');
      this.#staged = { manifest: JSON.parse(bytes.toString()), image: Buffer.from(image) };
      this.#status = 'STAGED';
      this.#record('staged', { sha256: manifest.sha256, version: manifest.version, keyId: signature.keyId });
      return this.snapshot();
    } catch (error) {
      this.#record('rejected', { reason: error.message });
      throw error;
    }
  }
  activate() {
    need(this.#status === 'STAGED' && this.#staged, 'NO_ADMITTED_STAGE');
    this.#previous = this.#active; this.#active = this.#staged; this.#staged = null;
    this.#status = 'ACTIVE';
    this.#record('activated', { sha256: this.#active.manifest.sha256 });
    return this.snapshot();
  }
  confirm() {
    need(this.#status === 'ACTIVE', 'NO_ACTIVE_UPDATE');
    this.#floor = Math.max(this.#floor, this.#active.manifest.securityVersion);
    this.#status = 'CONFIRMED';
    this.#record('confirmed', { sha256: this.#active.manifest.sha256, securityFloor: this.#floor });
    return this.snapshot();
  }
  recover(token, signature, nowMs) {
    need(['ACTIVE','CONFIRMED'].includes(this.#status) && this.#previous, 'NO_RECOVERY_IMAGE');
    authenticate(canonicalRecovery(token), signature, this.#recoveryKeys);
    need(counter(nowMs) && token.expiresMs >= nowMs && token.target === this.#target &&
      token.from === this.#active.manifest.sha256 && token.to === this.#previous.manifest.sha256 &&
      !this.#used.has(token.nonce), 'RECOVERY_NOT_AUTHORIZED');
    this.#used.add(token.nonce);
    const failed = this.#active; this.#active = this.#previous; this.#previous = null;
    this.#staged = null; this.#status = 'RECOVERED';
    this.#record('recovered', { from: failed.manifest.sha256, to: this.#active.manifest.sha256,
      keyId: signature.keyId, nonce: token.nonce, securityFloor: this.#floor });
    return this.snapshot();
  }
  snapshot() {
    const info = slot => slot ? { version: slot.manifest.version, sha256: slot.manifest.sha256,
      securityVersion: slot.manifest.securityVersion } : null;
    return { schema: 'zarc.ota.test-evidence/1', scope: 'HOST_TEST_TARGET',
      target: this.#target, status: this.#status, securityFloor: this.#floor,
      active: info(this.#active), previous: info(this.#previous), staged: info(this.#staged),
      droppedEvents: this.#sequence - this.#events.length,
      events: structuredClone(this.#events) };
  }
}
