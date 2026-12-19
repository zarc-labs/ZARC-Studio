/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF 2.0.0 canonical representation, implemented independently in JavaScript.
//
// This module is a deliberate second implementation of the canonicalization
// rules in `specification/core.md` section 2 of the pinned review candidate
// (zarc-labs/OAIF@932cdee7d47ff94adbf844ca27daca90bb932a30). Agreement with
// the Python reference checker is review evidence only: this pin is a not
// authorized candidate and nothing here implies consumer cutover.
//
// Canonical form (as declared by the candidate, not RFC 8785):
//   * UTF-8 bytes of compact JSON: separators "," and ":", no other
//     whitespace, object keys sorted by Unicode code point, array order
//     preserved;
//   * no ASCII escaping beyond what JSON requires (ensure_ascii=false):
//     only the quote, the backslash and control characters below U+0020 are
//     escaped, the latter with the short forms \b \t \n \f \r or \u00xx;
//     U+2028/U+2029 are emitted raw (JSON.stringify would escape them, the
//     reference does not, so the escaper here is hand written);
//   * structural numbers are integers only, limited to +/- (2^53 - 1);
//     non-integers, negative zero and oversized integer tokens are refused;
//   * lone UTF-16 surrogates anywhere in keys or strings are refused, and
//     string keys are compared by code point, not by UTF-16 code unit (the
//     default Array.prototype.sort order diverges from code-point order when
//     an astral character is compared with a BMP character in U+E000..U+FFFF).
// A canonical FILE ends with exactly one LF; the digest covers the canonical
// bytes WITHOUT that LF.

export const OAIF2_LIMITS = Object.freeze({
  maxBytes: 1_048_576,
  maxDepth: 48,
  maxNodes: 50_000,
  safeInt: 9_007_199_254_740_991,
});

export class InvalidContract extends Error {
  constructor(where, message) {
    super(where + ': ' + message);
    this.name = 'InvalidContract';
    this.where = where;
  }
}

function fail(where, message) {
  throw new InvalidContract(where, message);
}

// Rejects a JS string that contains any unpaired surrogate code unit. JS
// strings are UTF-16, so this is the exact analogue of the reference's
// "value.encode('utf-8', errors='strict')" refusal; V8 JSON.stringify would
// instead well-form the lone surrogate into an escape and hide the defect.
export function assertSurrogateFree(value, where = 'source') {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : -1;
      if (next < 0xdc00 || next > 0xdfff) fail(where, 'invalid Unicode surrogate');
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      fail(where, 'invalid Unicode surrogate');
    }
  }
  return value;
}

// Code-point ordering: identical to UTF-16 code-unit ordering for BMP-only
// strings, but an astral pair (leading unit U+D800..U+DBFF) sorts AFTER every
// BMP unit in U+E000..U+FFFF here, which the naive default sort gets wrong.
export function compareCodePointStrings(a, b) {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ca = a.codePointAt(i);
    const cb = b.codePointAt(j);
    if (ca !== cb) return ca < cb ? -1 : 1;
    i += ca > 0xffff ? 2 : 1;
    j += cb > 0xffff ? 2 : 1;
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

export function sortedKeys(keys) {
  return [...keys].sort(compareCodePointStrings);
}

// Mirrors the reference check_tree: every string is surrogate-free, every
// number is a safe non-negative-zero integer (JS has no int/float distinction
// at this layer, so any number that is not a safe integer is refused outright,
// which is stricter than and compatible with the reference's float refusal),
// and the node count and depth stay bounded. Keys count as nodes here exactly
// as the reference pushes them onto its pending stack.
export function checkTree(value) {
  const stack = [[value, 1]];
  let count = 0;
  while (stack.length) {
    const [node, depth] = stack.pop();
    count += 1;
    if (count > OAIF2_LIMITS.maxNodes || depth > OAIF2_LIMITS.maxDepth + 1) {
      fail('source', 'parsed node or depth limit exceeded');
    }
    if (Array.isArray(node)) {
      for (const child of node) stack.push([child, depth + 1]);
    } else if (node !== null && typeof node === 'object') {
      for (const key of Object.keys(node)) {
        // Keys count as nodes and are surrogate-checked exactly as the
        // reference pushes (key, depth+1) onto its pending stack.
        stack.push([key, depth + 1]);
        stack.push([node[key], depth + 1]);
      }
    } else if (typeof node === 'string') {
      assertSurrogateFree(node);
    } else if (typeof node === 'number') {
      if (!Number.isSafeInteger(node) || Object.is(node, -0)) {
        fail('source', 'structural numbers must be safe integers');
      }
      if (Math.abs(node) > OAIF2_LIMITS.safeInt) {
        fail('source', 'integer exceeds interoperable range');
      }
    } else if (typeof node === 'boolean' || node === null || node === undefined) {
      if (node === undefined) fail('source', 'unsupported structural value');
    } else {
      fail('source', 'unsupported structural value');
    }
  }
  return value;
}

function escapeJsonString(value) {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    const code = value.charCodeAt(i);
    if (ch === '"' || ch === '\\') out += '\\' + ch;
    else if (ch === '\b') out += '\\b';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\f') out += '\\f';
    else if (ch === '\r') out += '\\r';
    else if (code < 0x20) out += '\\u' + code.toString(16).padStart(4, '0');
    else out += ch;
  }
  return '"' + out + '"';
}

// Compact canonical JSON text (no trailing LF). The tree must already have
// passed checkTree (encodeCanonicalBytes performs it).
function encodeNode(value, depth) {
  if (depth > OAIF2_LIMITS.maxDepth) fail('source', 'document nesting limit exceeded');
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      fail('source', 'structural numbers must be safe integers');
    }
    return String(value);
  }
  if (typeof value === 'string') return escapeJsonString(value);
  if (Array.isArray(value)) {
    return '[' + value.map(child => encodeNode(child, depth + 1)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const parts = [];
    for (const key of sortedKeys(Object.keys(value))) {
      parts.push(escapeJsonString(key) + ':' + encodeNode(value[key], depth + 1));
    }
    return '{' + parts.join(',') + '}';
  }
  return fail('source', 'unsupported structural value');
}

export function encodeCanonical(value) {
  checkTree(value);
  return encodeNode(value, 0);
}

const encoder = () => globalThis.TextEncoder ? new TextEncoder() : null;

export function canonicalBytes(value) {
  const encode = encoder();
  if (!encode) fail('source', 'TextEncoder is unavailable in this environment');
  return encode.encode(encodeCanonical(value));
}

// Canonical file bytes: canonical JSON plus exactly one final LF delimiter.
export function canonicalFileBytes(value) {
  const bytes = canonicalBytes(value);
  const withLf = new Uint8Array(bytes.length + 1);
  withLf.set(bytes);
  withLf[bytes.length] = 0x0a;
  return withLf;
}

export async function digestHex(value) {
  const bytes = canonicalBytes(value);
  return sha256HexOfBytes(bytes);
}

export async function sha256HexOfBytes(bytes) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) fail('source', 'WebCrypto is unavailable in this environment');
  const hash = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The reference applies the 48-level limit twice on the JSON read path, with two
// different units, and both refusals are part of `core.md:24`. `scan_json_depth`
// counts raw `{`/`[` nesting in the TEXT (quote- and escape-aware, so braces
// inside a string are not structure) and refuses above MAX_DEPTH. `check_tree`
// below counts TREE depth and refuses above MAX_DEPTH + 1, because it walks a
// root at depth 1 and pushes object keys as nodes. The two are not redundant:
// an array-only document reaches tree depth 49 while still exceeding the text
// scanner at 49 open brackets, so a reader that only implements one of them
// accepts documents the reference reader refuses.
export function scanJsonNesting(text) {
  let level = 0;
  let quote = false;
  let escape = false;
  for (const ch of text) {
    if (quote) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') quote = false;
      continue;
    }
    if (ch === '"') quote = true;
    else if (ch === '{' || ch === '[') {
      level += 1;
      if (level > OAIF2_LIMITS.maxDepth) fail('source', 'document nesting limit exceeded');
    } else if (ch === '}' || ch === ']') level -= 1;
  }
  return level;
}

const INT_TOKEN = /^-?(?:0|[1-9][0-9]*)$/;

// Mirrors the reference strict_int: "-0" and tokens longer than 17 characters
// and non-canonical forms are refused before evaluation, then the magnitude
// bound is applied. Returns the JS number for safe values.
export function strictInt(token) {
  if (token === '-0' || token.length > 17 || !INT_TOKEN.test(token)) {
    fail('source', 'noncanonical or oversized integer token');
  }
  const value = Number(token);
  if (!Number.isSafeInteger(value) || Math.abs(value) > OAIF2_LIMITS.safeInt) {
    fail('source', 'integer token exceeds interoperable range; use a string for exact quantities');
  }
  return value;
}

// A hand written RFC 8259 parser with the reference's refusals: duplicate
// object members, non-integer numbers, scientific notation, NaN/Infinity
// constants and oversized or non-canonical integer tokens are refused; valid
// \uD800-style surrogate PAIRS combine normally, and a lone escape produces a
// lone surrogate that checkTree (and therefore any digest path) refuses, which
// matches the reference where JSON.parse accepts and utf-8 encoding rejects.
export function parseStrictJson(text) {
  const byteLength = () => {
    const encode = encoder();
    return encode ? encode.encode(text).length : text.length;
  };
  if (byteLength() > OAIF2_LIMITS.maxBytes) fail('source', 'file exceeds 1 MiB');
  // The reference scans the text for nesting before it parses it, so an
  // over-deep document is refused without ever building a tree.
  scanJsonNesting(text);
  let pos = 0;
  let nodes = 0;
  const ws = () => {
    while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t' || text[pos] === '\n' || text[pos] === '\r')) pos += 1;
  };
  const bump = (depth) => {
    nodes += 1;
    if (nodes > OAIF2_LIMITS.maxNodes) fail('source', 'parsed node or depth limit exceeded');
    if (depth > OAIF2_LIMITS.maxDepth) fail('source', 'document nesting limit exceeded');
  };
  function parseValue(depth) {
    ws();
    if (pos >= text.length) fail('source', 'unexpected end of JSON input');
    const ch = text[pos];
    if (ch === '{') return parseObject(depth);
    if (ch === '[') return parseArray(depth);
    if (ch === '"') return parseString(depth);
    if (text.startsWith('true', pos)) { pos += 4; bump(depth); return true; }
    if (text.startsWith('false', pos)) { pos += 5; bump(depth); return false; }
    if (text.startsWith('null', pos)) { pos += 4; bump(depth); return null; }
    return parseNumber(depth);
  }
  function parseObject(depth) {
    pos += 1; // {
    bump(depth);
    const result = {};
    ws();
    if (text[pos] === '}') { pos += 1; return result; }
    for (;;) {
      ws();
      if (text[pos] !== '"') fail('source', 'expected object member name');
      const key = parseString(depth, true);
      ws();
      if (text[pos] !== ':') fail('source', 'expected colon after object member name');
      pos += 1;
      if (Object.prototype.hasOwnProperty.call(result, key)) fail('source', `duplicate key '${key}'`);
      result[key] = parseValue(depth + 1);
      ws();
      if (text[pos] === ',') { pos += 1; continue; }
      if (text[pos] === '}') { pos += 1; return result; }
      fail('source', 'expected comma or closing brace in object');
    }
  }
  function parseArray(depth) {
    pos += 1; // [
    bump(depth);
    const result = [];
    ws();
    if (text[pos] === ']') { pos += 1; return result; }
    for (;;) {
      result.push(parseValue(depth + 1));
      ws();
      if (text[pos] === ',') { pos += 1; continue; }
      if (text[pos] === ']') { pos += 1; return result; }
      fail('source', 'expected comma or closing bracket in array');
    }
  }
  const SIMPLE_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
  function parseString(depth, asKey = false) {
    pos += 1; // opening quote
    let out = '';
    for (;;) {
      if (pos >= text.length) fail('source', 'unterminated string');
      const ch = text[pos];
      if (ch === '"') { pos += 1; bump(depth); return out; }
      if (ch === '\\') {
        pos += 1;
        const esc = text[pos];
        if (esc === 'u') {
          const hex = text.slice(pos + 1, pos + 5);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('source', 'invalid \\u escape');
          out += String.fromCharCode(parseInt(hex, 16));
          pos += 5;
        } else if (Object.prototype.hasOwnProperty.call(SIMPLE_ESCAPES, esc)) {
          out += SIMPLE_ESCAPES[esc];
          pos += 1;
        } else {
          fail('source', 'invalid JSON escape');
        }
        continue;
      }
      if (ch.charCodeAt(0) < 0x20) fail('source', 'unescaped control character in string');
      out += ch;
      pos += 1;
    }
    void asKey;
  }
  function parseNumber(depth) {
    const match = /^(?:-?(?:0|[1-9][0-9]*))(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(pos));
    if (!match) fail('source', 'unexpected token in JSON input');
    const token = match[0];
    pos += token.length;
    bump(depth);
    if (/[.eE]/.test(token)) fail('source', `non-integer JSON number token '${token}'`);
    return strictInt(token);
  }
  const value = parseValue(0);
  ws();
  if (pos !== text.length) fail('source', 'extra characters after JSON input');
  return value;
}
