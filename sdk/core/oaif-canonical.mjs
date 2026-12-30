/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* The single OAIF 6.0.0 representation engine inside this repository.

   One module owns the canonicalisation rules, the two read dialects the OAIF
   conformance corpus names (`strict-json` and `restricted-yaml`) and the digest.
   Earlier estates kept three overlapping copies of these rules under era names;
   the owner dropped backward compatibility, so this is the only one. The rules
   themselves are not invented here — every limit, escape and refusal below is
   stated in the vendored bytes:
     specification/core.md §2  — the read-dialect ceilings (1 MiB encoded source,
                                 48 nesting levels, 50,000 parsed nodes), the
                                 closed escape set, code-point key order, the
                                 no-trailing-newline digest input.
     grammar/identity-token-model.md — why the interface token is `oaif/3.0.0`
                                 while the release is 6.0.0.
     conformance/manifest.json — the profile name, its profile_version and the
                                 reference refusal texts this engine reproduces.

   REFUSAL TEXT IS PART OF THE CONTRACT. Each message mirrors the corpus
   `reference_message`, because the vectors assert `message_contains` against it:
   a differently worded refusal is a failing vector, not a stylistic choice. The
   prefix `source: ` marks the stage the upstream reference reports the failure
   at, so a reader can tell a read failure from a canonicalisation failure.

   ENVIRONMENT: pure ESM, no Node built-ins, no dynamic import, no filesystem.
   SHA-256 comes from the caller's WebCrypto provider (default
   `globalThis.crypto`), never from a stub; when no provider exists the engine
   refuses instead of returning a made-up digest. */

import {parseControlledYaml} from './oaif-yaml.mjs';

/** `specification/core.md` §2 at the pinned release, as authoring ingress limits. */
export const OAIF_LIMITS = Object.freeze({
  maxSourceBytes: 1_048_576,
  maxNesting: 48,
  maxParsedNodes: 50_000,
  safeInt: 9_007_199_254_740_991,
});

export const OAIF_CANONICAL_PROFILE = 'oaif-canonical-json/1';
export const OAIF_CANONICAL_PROFILE_VERSION = '4.0.0';
export const OAIF_READERS = Object.freeze(['strict-json', 'restricted-yaml']);
export const OAIF_INPUT_MODES = Object.freeze(['inline_text', 'tracked_file', 'inline_hex']);
/** The rule names the corpus carries with every vector. */
export const OAIF_NORMALIZATION_RULES = Object.freeze([
  'object-keys-sorted-by-code-point',
  'compact-separators-no-insignificant-whitespace',
  'utf8-no-ascii-escaping-beyond-json-required',
  'array-order-preserved',
  'digest-input-has-no-trailing-newline',
  'sha256-lowercase-hex',
]);

/** A refusal at the read-or-canonicalise stage: the corpus's only REFUSE stage. */
export class OaifRefusal extends Error {
  constructor(message, stage = 'read-or-canonicalise') {
    super(message);
    this.name = 'OaifRefusal';
    this.stage = stage;
  }
}

function fail(message) {
  throw new OaifRefusal('source: ' + message);
}

/* ------------------------------------------------------------------ encoding */

/** Code-point ordering, never UTF-16 unit ordering: U+1F600 sorts AFTER U+FFFF.
    Imported rather than restated, so this engine and every Studio serialiser that
    only needs the ORDER cannot drift apart. */
import { compareCodePoints } from './canonical-order.mjs';

export { compareCodePoints };

export function sortedKeys(keys) {
  return [...keys].sort(compareCodePoints);
}

/* The closed escape set of core.md §2: quotation mark, reverse solidus, and
   U+0000–U+001F as the named form where one exists, else lower-case \u00XX.
   Everything else is raw UTF-8 — U+007F, U+2028, U+2029, '<', '>', '&' are NOT
   escaped, and an implementation that applies HTML-safe escaping produces
   different bytes and therefore a different digest for one contract. */
const NAMED_ESCAPES = {'\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t'};
export function encodeString(value) {
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (NAMED_ESCAPES[ch]) out += NAMED_ESCAPES[ch];
    else if (code < 0x20) out += '\\u' + code.toString(16).padStart(4, '0');
    else out += ch;
  }
  return out + '"';
}

function encodeNode(value, depth) {
  if (value === null) return 'null';
  const kind = typeof value;
  if (kind === 'boolean') return value ? 'true' : 'false';
  if (kind === 'number') {
    if (!Number.isSafeInteger(value)) fail('non-integer number reached the encoder');
    return String(value);
  }
  if (kind === 'string') return encodeString(value);
  if (depth > OAIF_LIMITS.maxNesting) fail('document nesting limit exceeded');
  if (Array.isArray(value)) return '[' + value.map((item) => encodeNode(item, depth + 1)).join(',') + ']';
  if (kind === 'object') {
    return '{' + sortedKeys(Object.keys(value))
      .map((key) => encodeString(key) + ':' + encodeNode(value[key], depth + 1)).join(',') + '}';
  }
  fail('unsupported value reached the encoder: ' + kind);
}

/** The canonical text of a parsed document, compact and key-sorted. */
export function encodeCanonical(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail('top-level document must be an object');
  }
  return encodeNode(value, 0);
}

const utf8Encoder = () => {
  if (!globalThis.TextEncoder) fail('this environment provides no TextEncoder');
  return new globalThis.TextEncoder();
};

/** Canonical UTF-8 bytes: NO trailing newline (that LF is a file delimiter only). */
export function canonicalBytes(value) {
  return utf8Encoder().encode(encodeCanonical(value));
}

/** The same bytes plus the single LF the reference tool writes as a delimiter. */
export function canonicalFileBytes(value) {
  const body = canonicalBytes(value);
  const file = new Uint8Array(body.length + 1);
  file.set(body, 0);
  file[body.length] = 0x0a;
  return file;
}

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** SHA-256 of raw bytes as lower-case hex, from a real WebCrypto provider. */
export async function sha256Hex(bytes, crypto = globalThis.crypto) {
  if (!(bytes instanceof Uint8Array)) fail('digest input must be bytes');
  if (!crypto?.subtle?.digest) fail('no SHA-256 provider is available; a digest is never synthesised');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(new Uint8Array(digest));
}

export const digestCanonicalHex = async (value, crypto) => sha256Hex(canonicalBytes(value), crypto);

/* ------------------------------------------------------------------ decoding */

/* UTF-8 validation with the byte and position a reader needs to report. A fatal
   TextDecoder cannot name the offending octet, and the corpus pins it, so the
   sequence walk is done here.

   THE SPAN, NOT JUST THE OCTET. The reference decoder reports an incomplete sequence as a
   span — `byte 0x.. in position N` when the span is one octet, `bytes in position N-M` when it
   is longer — where N is the LEAD octet and M is the last octet the source actually holds. A
   truncated sequence and a sequence cut short by a bad continuation octet differ only in the
   reason; both name the whole readable prefix. Measured against the reference decoder:
     b'\x7b\xf0'              -> byte 0xf0 in position 1: unexpected end of data
     b'\x7b\xf0\x9f'          -> bytes in position 1-2: unexpected end of data
     b'\xe2\x28'              -> byte 0xe2 in position 0: invalid continuation byte
     b'\xe2\x82\x28'          -> bytes in position 0-1: invalid continuation byte */
function assertUtf8(bytes) {
  const length = bytes.length;
  const hex = (byte) => byte.toString(16).padStart(2, '0');
  const failSpan = (start, end, reason) => fail(start + 1 === end
    ? `'utf-8' codec can't decode byte 0x${hex(bytes[start])} in position ${start}: ${reason}`
    : `'utf-8' codec can't decode bytes in position ${start}-${end - 1}: ${reason}`);
  for (let index = 0; index < length; index += 1) {
    const lead = bytes[index];
    let continuation = 0;
    /* The band of SECOND octets this lead accepts; later octets are always 80-BF. */
    let lo = 0x80;
    let hi = 0xbf;
    if (lead < 0x80) continue;
    else if (lead >= 0xc2 && lead <= 0xdf) continuation = 1;
    else if (lead >= 0xe0 && lead <= 0xef) {
      continuation = 2;
      if (lead === 0xe0) lo = 0xa0;
      else if (lead === 0xed) hi = 0x9f;
    } else if (lead >= 0xf0 && lead <= 0xf4) {
      continuation = 3;
      if (lead === 0xf0) lo = 0x90;
      else if (lead === 0xf4) hi = 0x8f;
    } else fail(`'utf-8' codec can't decode byte 0x${lead.toString(16).padStart(2, '0')} in position ${index}: invalid start byte`);
    /* The octets the source DOES hold are tested before the sequence is called truncated, which
       is the order the reference decoder uses: a lead followed by an octet that cannot continue it
       is `invalid continuation byte` even when the source also stops there, and only a sequence
       whose present octets are all valid runs out of data. `index + continuation` is the index of
       the final octet the sequence needs, so it is whole exactly while that index is at most
       `length - 1`. The guard here read `>= length + 1` before this change, one octet too late:
       a truncation short of the LAST continuation slot fell through to the loop below, which
       reported `0x00` — an octet the source never held — at an index past the end of the
       document. */
    for (let k = 1; k <= continuation; k += 1) {
      const next = bytes[index + k];
      if (next === undefined) failSpan(index, length, 'unexpected end of data');
      if (next < (k === 1 ? lo : 0x80) || next > (k === 1 ? hi : 0xbf)) failSpan(index, index + k, 'invalid continuation byte');
    }
    /* The four bands above are the whole of the reference's overlong, surrogate and out-of-range
       refusals, and they replace a code-point computation that used to happen here. That walk
       derived a code point and then tested it, which refused exactly the same documents but called
       them `invalid Unicode surrogate` and `code point outside Unicode range` — two phrases the
       reference decoder never prints for a raw octet sequence. Measured against the reference:
         b'\xe0\x80\x80' -> byte 0xe0 in position 0: invalid continuation byte
         b'\xed\xa0\x80' -> byte 0xed in position 0: invalid continuation byte
         b'\xf0\x80\x80\x80' -> byte 0xf0 in position 0: invalid continuation byte
         b'\xf4\x90\x80\x80' -> byte 0xf4 in position 0: invalid continuation byte
       and the span matters as much as the reason: because the band is applied to the SECOND octet,
       a source that ends right there names the lead alone (`b'\xf0\x80'` is `byte 0xf0 in position
       0: invalid continuation byte`), where the old permissive range 80-BF accepted the octet, ran
       out of data one slot later and reported a two-octet `unexpected end of data` span instead.
       `invalid Unicode surrogate` remains the correct text where the surrogate arrives as a JSON
       `\uD800` escape — that is the shape OAIF-REF-009 pins, and it is a different branch. */
    index += continuation;
  }
}

/** Bytes to text: 1 MiB ceiling, no unstripped BOM, valid UTF-8 only. */
export function decodeSourceBytes(bytes, {where = 'document'} = {}) {
  if (!(bytes instanceof Uint8Array)) fail('a source must be bytes for the ' + where + ' reader');
  if (bytes.length === 0) fail('empty source: no document to read for the ' + where);
  if (bytes.length > OAIF_LIMITS.maxSourceBytes) fail('file exceeds 1 MiB source limit');
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    fail('Unexpected UTF-8 BOM (decode using utf-8-sig): line 1 column 1 (char 0)');
  }
  assertUtf8(bytes);
  return new globalThis.TextDecoder('utf-8').decode(bytes);
}

const INT_TOKEN = /^-?(?:0|[1-9][0-9]*)$/;

/** The integer-token bound of core.md §2: canonical, no -0, within 2^53-1. */
export function strictInt(token) {
  if (!INT_TOKEN.test(token) || token === '-0' || token.length > 17) {
    fail('noncanonical or oversized integer token');
  }
  const value = Number(token);
  if (!Number.isSafeInteger(value) || Math.abs(value) > OAIF_LIMITS.safeInt) {
    fail('integer token exceeds interoperable range; use a string for exact quantities');
  }
  return value;
}

const NON_FINITE = ['NaN', 'Infinity', '-Infinity'];
const NUMBER_TOKEN = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/;
const SIMPLE_ESCAPES = {'"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t'};

/**
 * The `strict-json` reader: RFC 8259 grammar with the OAIF refusals. Duplicate
 * members, non-integer or non-finite numeric tokens, lone surrogates, a
 * non-object top level, trailing content, and both ceilings are refused.
 */
export function parseStrictJson(text) {
  let pos = 0;
  let nodes = 0;
  let line = 1;
  let lineStart = 0;
  const bump = () => {
    nodes += 1;
    if (nodes > OAIF_LIMITS.maxParsedNodes) fail('parsed node limit exceeded');
  };
  const ws = () => {
    while (pos < text.length) {
      const ch = text[pos];
      if (ch === '\n') { line += 1; lineStart = pos + 1; pos += 1; continue; }
      if (ch === ' ' || ch === '\t' || ch === '\r') { pos += 1; continue; }
      break;
    }
  };
  const column = () => pos - lineStart + 1;
  const at = (depth) => {
    if (depth > OAIF_LIMITS.maxNesting) fail('document nesting limit exceeded');
    bump();
  };
  function parseValue(depth) {
    ws();
    if (pos >= text.length) fail('Unexpected end of data: line ' + line + ' column ' + column() + ' (char ' + pos + ')');
    const ch = text[pos];
    if (ch === '{') return parseObject(depth);
    if (ch === '[') return parseArray(depth);
    if (ch === '"') return parseString(depth);
    if (text.startsWith('true', pos)) { pos += 4; at(depth); return true; }
    if (text.startsWith('false', pos)) { pos += 5; at(depth); return false; }
    if (text.startsWith('null', pos)) { pos += 4; at(depth); return null; }
    return parseNumber(depth);
  }
  function parseObject(depth) {
    pos += 1;
    at(depth);
    const result = {};
    ws();
    if (text[pos] === '}') { pos += 1; return result; }
    for (;;) {
      ws();
      if (text[pos] !== '"') fail('expecting property name enclosed in double quotes: line ' + line + ' column ' + column() + ' (char ' + pos + ')');
      const key = parseString(depth, true);
      ws();
      if (text[pos] !== ':') fail('expecting value: line ' + line + ' column ' + column() + ' (char ' + pos + ')');
      pos += 1;
      if (Object.prototype.hasOwnProperty.call(result, key)) fail("duplicate key '" + key + "'");
      result[key] = parseValue(depth + 1);
      ws();
      if (text[pos] === ',') { pos += 1; continue; }
      if (text[pos] === '}') { pos += 1; return result; }
      fail('expecting \',\' or \'}\': line ' + line + ' column ' + column() + ' (char ' + pos + ')');
    }
  }
  function parseArray(depth) {
    pos += 1;
    at(depth);
    const result = [];
    ws();
    if (text[pos] === ']') { pos += 1; return result; }
    for (;;) {
      result.push(parseValue(depth + 1));
      ws();
      if (text[pos] === ',') { pos += 1; continue; }
      if (text[pos] === ']') { pos += 1; return result; }
      fail('expecting \',\' or \']\': line ' + line + ' column ' + column() + ' (char ' + pos + ')');
    }
  }
  function parseString(depth, asKey = false) {
    pos += 1;
    let out = '';
    for (;;) {
      if (pos >= text.length) fail('unterminated string starting at line ' + line + ' column ' + column());
      const ch = text[pos];
      if (ch === '"') { pos += 1; if (!asKey) at(depth); return out; }
      if (ch === '\\') {
        pos += 1;
        const esc = text[pos];
        if (esc === 'u') {
          const hex = text.slice(pos + 1, pos + 5);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('invalid \\u escape sequence');
          out += String.fromCharCode(parseInt(hex, 16));
          pos += 5;
        } else if (Object.prototype.hasOwnProperty.call(SIMPLE_ESCAPES, esc)) {
          out += SIMPLE_ESCAPES[esc];
          pos += 1;
        } else fail('invalid escape character');
        continue;
      }
      if (ch.charCodeAt(0) < 0x20) fail('invalid control character');
      out += ch;
      pos += 1;
    }
  }
  function parseNumber(depth) {
    const rest = text.slice(pos);
    const nonFinite = NON_FINITE.find((token) => rest.startsWith(token));
    if (nonFinite) {
      pos += nonFinite.length;
      at(depth);
      fail("non-integer or non-finite numeric token '" + nonFinite + "'; use a quoted exact value");
    }
    const match = NUMBER_TOKEN.exec(rest);
    if (!match) fail('expecting value: line ' + line + ' column ' + column() + ' (char ' + pos + ')');
    const token = match[0];
    pos += token.length;
    at(depth);
    if (/[.eE]/.test(token)) {
      fail("non-integer or non-finite numeric token '" + token + "'; use a quoted exact value");
    }
    return strictInt(token);
  }
  const value = parseValue(0);
  ws();
  if (pos !== text.length) fail('Extra data: line ' + line + ' column ' + column() + ' (char ' + pos + ')');
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail('top-level document must be an object');
  }
  /* A lone surrogate survives string assembly and would encode to invalid
     UTF-8, which is exactly what core.md §2 refuses. The rule binds a member NAME
     as hard as it binds a value: `canonicalBytes` runs a TextEncoder over the
     whole canonical text, so a surrogate left in a key is silently rewritten to
     U+FFFD and the digest covers octets the source never held. */
  assertScalarStrings(value);
  return value;
}

/* Walk every string an encoder can reach — each member name and every scalar
   value, at any depth — and refuse the first lone surrogate. Keys are read from
   the object itself rather than passed down, so a nested document cannot put a
   name outside the walk. */
function assertScalarStrings(node) {
  if (typeof node === 'string') return assertScalarText(node);
  if (Array.isArray(node)) return node.forEach((item) => assertScalarStrings(item));
  if (node && typeof node === 'object') {
    for (const key of Object.keys(node)) {
      assertScalarText(key);
      assertScalarStrings(node[key]);
    }
  }
}

function assertScalarText(text) {
  for (const ch of text) {
    const point = ch.codePointAt(0);
    if (point >= 0xd800 && point <= 0xdfff) fail('invalid Unicode surrogate');
  }
}

/* ------------------------------------------------------------------- readers */

/** Read one corpus source with the dialect the vector names. */
export function readOaifSource(bytes, reader) {
  if (!OAIF_READERS.includes(reader)) fail('unsupported read dialect: ' + String(reader));
  const text = decodeSourceBytes(bytes);
  if (reader === 'strict-json') return parseStrictJson(text);
  return parseControlledYaml(text);
}

/** Text already in hand (the `inline_text` mode). */
export function readOaifText(text, reader) {
  if (!OAIF_READERS.includes(reader)) fail('unsupported read dialect: ' + String(reader));
  if (typeof text !== 'string') fail('inline_text requires text');
  if (text.startsWith('\ufeff')) {
    fail('Unexpected UTF-8 BOM (decode using utf-8-sig): line 1 column 1 (char 0)');
  }
  return reader === 'strict-json' ? postParse(parseStrictJson(text)) : postParse(parseControlledYaml(text));
}

function postParse(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('top-level document must be an object');
  return value;
}

/** Hex input mode: the octets are the document, exactly as the corpus ships them. */
export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) fail('inline_hex requires an even-length hex string');
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}
