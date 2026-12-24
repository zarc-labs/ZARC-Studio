/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2026 ZARC Labs Apache-2.0 */
/* One module that implements the two OAIF 2.0.0 candidate rules the shared vector set exercises.

   Authority of the rule text: upstream zarc-labs/OAIF at
     commit 932cdee7d47ff94adbf844ca27daca90bb932a30
     tree   69285762bd0720a38ba51d8f2b89a501153d3cf2
   `specification/core.md:26` (normalised JSON: object keys sorted by Unicode code point, compact
   separators, array order preserved) and `specification/core.md:24` (the read path refuses
   duplicate member names, non-integer number tokens, structural integers outside +/- (2^53-1),
   nonstandard constants, invalid surrogate code points and multiple documents).

   This module is a RULE implementation, not authority: Studio records upstream digests as
   literals and deliberately holds no OAIF bytes — the Milestone A posture that
   tests/zarc-oaif-200-reference.test.mjs gates. Nothing here reads, fetches or vendoes an
   upstream document; the vectors it is checked against live in tests/fixtures/oaif-200/.

   Why a second implementation instead of reusing the shared one. When this module was written the
   repository already had hand-rolled canonicalisers that sorted with `Object.keys(v).sort()`, which
   orders UTF-16 code UNITS. core.md:26 orders by code POINT, so the two disagree exactly where a BMP
   character below U+10000 (e.g. U+E000) is compared with a supplementary-plane character encoded as a
   surrogate pair (e.g. U+1F600 = U+D83D U+DE00): the code-unit comparator puts the surrogate pair
   first because 0xD83D < 0xE000, and the code-point comparator puts U+E000 first.
   That estate has since been migrated onto `core/canonical-order.mjs` under an owner decision
   (docs/governance/oaif-200-canonical-order-2026-12-19.md), and
   tests/oaif200-canonical-order.test.mjs keeps the inventory honest.
   This module is still deliberately NOT folded onto that comparator. The vector set's value is that
   published digests are reproduced by an implementation written independently of the one Studio's
   production code uses; making the proof and the product share one body of code would downgrade the
   agreement to a tautology. The two orderings are instead asserted to agree, leg by leg, in
   tests/oaif200-canonical-order.test.mjs.

   Deliberate scope choices, each stated rather than implied:
   * `canonicalText` is total over the JSON value domain except for values no OAIF document can
     carry: `undefined` and non-finite numbers are refused rather than silently rewritten to
     `null` (a rewrite would manufacture a digest for a document that does not exist), and a string
     holding a lone surrogate is refused under core.md:24 instead of being escaped into an
     equivalent-looking byte sequence.
   * `canonicalText` does not re-check the integer restriction on numbers; that is the read path's
     clause and `strictParse` enforces it. Formatting a finite number here uses the shortest
     round-trip form, which is what a JSON writer emits.
   * `strictParse` is a single-pass scanner, not `JSON.parse` plus a walk. `JSON.parse` cannot
     observe a duplicate member name (it is last-write-wins) and it accepts `\ud800`; a post-parse
     walk cannot recover a number token that was written `1e3`, because JavaScript has already
     turned it into the integer 1000. The refusals the clause requires are only observable while
     scanning.
   * Every refusal is labelled with the clause it enforces (`error.clause`) and an `error.detail`
     naming what was refused, so a consumer can assert the refusal happened for the stated reason
     instead of merely that something threw. */

import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';

/* The revision the rule text below was read from. Digests stay out of this module: they belong to
   the reference pin, which tests/zarc-oaif-200-reference.test.mjs already gates. */
export const OAIF_CANDIDATE = Object.freeze({
  repository: 'zarc-labs/OAIF',
  commit: PINNED_OAIF_REVISION,
  tree: '69285762bd0720a38ba51d8f2b89a501153d3cf2',
  version: '2.0.0',
  status: 'FROZEN_REVIEW_CANDIDATE',
});

/* The two clause handles, in the short form the vector set's `rules[].source` values use. */
export const CORE_CLAUSES = Object.freeze({
  canonicalisation: 'core.md:26',
  read: 'core.md:24',
});

/* Exact structural integer bound: 2^53-1, applied symmetrically. */
export const MAX_STRUCTURAL_INTEGER = 9007199254740991n;

/* A scanner guard, not a published limit of the candidate: no admitted document nests this deep,
   and the guard keeps a hostile stream from exhausting the JavaScript stack as a RangeError that
   would carry no clause. */
export const MAX_NESTING_DEPTH = 256;

export class OaifRuleError extends Error {
  constructor(detail, { clause = CORE_CLAUSES.canonicalisation, rule = 'not-a-json-value' } = {}) {
    super(clause + ': ' + detail);
    this.name = 'OaifRuleError';
    this.clause = clause;
    this.rule = rule;
    this.detail = detail;
  }
}

export class OaifReadError extends Error {
  constructor(detail, { rule, position, clause = CORE_CLAUSES.read } = {}) {
    super(clause + ': ' + detail + (position === undefined ? '' : ' (at offset ' + position + ')'));
    this.name = 'OaifReadError';
    this.clause = clause;
    this.rule = rule;
    this.detail = detail;
    this.position = position;
  }
}

/* ------------------------------------------------------------------ *
 * core.md:26 — normalised JSON
 * ------------------------------------------------------------------ */

/* Code-point comparison of two member names: a shorter prefix sorts first, and a supplementary
   plane character is one unit of comparison rather than two surrogate halves. */
export function compareCodePoints(a, b) {
  const left = Array.from(a);
  const right = Array.from(b);
  const shared = left.length < right.length ? left.length : right.length;
  for (let index = 0; index < shared; index += 1) {
    const ca = left[index].codePointAt(0);
    const cb = right[index].codePointAt(0);
    if (ca !== cb) return ca < cb ? -1 : 1;
  }
  return left.length - right.length;
}

export function sortedMemberNames(value) {
  return Object.keys(value).sort(compareCodePoints);
}

function isSurrogateCodeUnit(codeUnit) {
  return codeUnit >= 0xd800 && codeUnit <= 0xdfff;
}

/* String encoding for the canonical form: the JSON mandatory escapes and nothing else. Non-ASCII
   is emitted raw (no gratuitous \uXXXX raising) and a lone surrogate is refused under core.md:24
   rather than escaped, because the escaped and the raw forms hash apart downstream. */
function encodeString(value) {
  let out = '"';
  for (const character of value) {
    const cp = character.codePointAt(0);
    /* `for...of` yields a well-formed pair as one character, so anything landing inside the
       surrogate range here is a lone surrogate held in a single UTF-16 code unit. */
    if (cp >= 0xd800 && cp <= 0xdfff) {
      throw new OaifRuleError('a lone surrogate code point in a string is invalid Unicode and is',
        { clause: CORE_CLAUSES.read, rule: 'lone-surrogate' });
    }
    switch (character) {
      case '"': out += '\\"'; break;
      case '\\': out += '\\\\'; break;
      case '\b': out += '\\b'; break;
      case '\f': out += '\\f'; break;
      case '\n': out += '\\n'; break;
      case '\r': out += '\\r'; break;
      case '\t': out += '\\t'; break;
      default: {
        if (cp < 0x20) out += '\\u' + cp.toString(16).padStart(4, '0');
        else out += character;
      }
    }
  }
  return out + '"';
}

function encodeValue(value, depth, trail) {
  if (depth > MAX_NESTING_DEPTH) {
    throw new OaifRuleError('value nested deeper than ' + MAX_NESTING_DEPTH + ' levels at ' + trail,
      { rule: 'nesting-too-deep' });
  }
  if (value === null) return 'null';
  if (value === undefined) {
    throw new OaifRuleError('undefined has no JSON representation at ' + trail +
      '; refusing rather than substituting null', { rule: 'undefined-value' });
  }
  if (Array.isArray(value)) {
    return '[' + value
      .map((item, index) => encodeValue(item, depth + 1, trail + '[' + index + ']'))
      .join(',') + ']';
  }
  const kind = typeof value;
  if (kind === 'boolean') return value ? 'true' : 'false';
  if (kind === 'string') return encodeString(value);
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new OaifRuleError('nonstandard constant ' + String(value) + ' at ' + trail +
        ' is not a JSON value', { clause: CORE_CLAUSES.read, rule: 'nonstandard-constant' });
    }
    /* Shortest round-trip form; a negative zero object is written 0, as every JSON writer does. */
    return Object.is(value, -0) ? '0' : String(value);
  }
  if (kind === 'object') {
    return '{' + sortedMemberNames(value)
      .map((key) => encodeString(key) + ':' + encodeValue(value[key], depth + 1, trail + '.' + key))
      .join(',') + '}';
  }
  throw new OaifRuleError('a ' + kind + ' value at ' + trail + ' has no JSON representation',
    { rule: 'not-a-json-value' });
}

export function canonicalText(value) {
  return encodeValue(value, 0, '$');
}

/* UTF-8 bytes of the canonical form. No line feed is appended: the LF that delimits a stored file
   is a file-system convention and core.md:26 hashes the document, not the delimiter. */
export function canonicalBytes(value) {
  return Buffer.from(canonicalText(value), 'utf8');
}

/* Lowercase hex SHA-256 over canonicalBytes, i.e. the canonical digest of core.md:26. */
export function canonicalDigest(value) {
  return createHash('sha256').update(canonicalBytes(value)).digest('hex');
}

/* ------------------------------------------------------------------ *
 * core.md:24 — the read path
 * ------------------------------------------------------------------ */

const WHITESPACE = new Set([' ', '\t', '\n', '\r']);
/* Authoring constructs the clause names as refused rather than as unparseable, kept distinct so a
   refusal says which construct the stream actually contained. */
const YAML_CONSTRUCTS = new Map(Object.entries({
  '&': 'anchor', '*': 'alias', '!': 'explicit tag', '%': 'directive', '|': 'block scalar', '>': 'folded scalar',
}));
const SAFE_INTEGER = MAX_STRUCTURAL_INTEGER;

function isDigit(character) {
  return character !== undefined && character >= '0' && character <= '9';
}

function codeUnitLabel(codeUnit) {
  return 'U+' + codeUnit.toString(16).padStart(4, '0');
}

class Scanner {
  constructor(text) {
    if (typeof text !== 'string') {
      throw new OaifReadError('strictParse takes document text, got ' + typeof text, { rule: 'not-text' });
    }
    this.text = text;
    this.index = 0;
  }

  fail(detail, rule) {
    throw new OaifReadError(detail, { rule, position: this.index });
  }

  peek() {
    return this.index < this.text.length ? this.text[this.index] : null;
  }

  skipSpace() {
    while (this.index < this.text.length && WHITESPACE.has(this.text[this.index])) this.index += 1;
  }

  require(character, description) {
    const actual = this.peek();
    if (actual !== character) {
      this.fail(description + ': expected ' + JSON.stringify(character) + ', found ' +
        (actual === null ? 'end of stream' : JSON.stringify(actual)), 'invalid-structure');
    }
    this.index += 1;
  }

  /* A bare literal, matched only when the following character cannot extend it, so a stream that
     says `truex` is refused as an invalid token rather than read as `true` plus junk. */
  takeLiteral(word) {
    if (!this.text.startsWith(word, this.index)) return false;
    const next = this.text[this.index + word.length];
    if (next !== undefined && /[A-Za-z0-9_$]/.test(next)) return false;
    this.index += word.length;
    return true;
  }

  string() {
    this.require('"', 'a quoted member name or string value');
    let out = '';
    for (;;) {
      if (this.index >= this.text.length) this.fail('unterminated string', 'invalid-token');
      const character = this.text[this.index];
      const codeUnit = character.charCodeAt(0);
      if (codeUnit < 0x20) {
        this.fail('an unescaped control character ' + codeUnitLabel(codeUnit) + ' inside a string', 'invalid-token');
      }
      if (isSurrogateCodeUnit(codeUnit)) {
        /* A supplementary-plane character written raw arrives as a surrogate PAIR, which is valid
           UTF-8-derived text; only an unpaired half is the refused case. */
        if (codeUnit <= 0xdbff) {
          const next = this.text.charCodeAt(this.index + 1);
          if (next >= 0xdc00 && next <= 0xdfff) {
            out += this.text[this.index] + this.text[this.index + 1];
            this.index += 2;
            continue;
          }
        }
        this.fail('lone surrogate code point ' + codeUnitLabel(codeUnit) +
          ' in a string; UTF-8 only, invalid surrogate code points refused', 'lone-surrogate');
      }
      this.index += 1;
      if (character === '"') return out;
      if (character !== '\\') { out += character; continue; }

      const escape = this.peek();
      if (escape === null) this.fail('unterminated escape sequence', 'invalid-token');
      this.index += 1;
      const simple = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[escape];
      if (simple !== undefined) { out += simple; continue; }
      if (escape !== 'u') this.fail('unsupported escape sequence ' + JSON.stringify('\\' + escape), 'invalid-escape');

      const hex = this.text.slice(this.index, this.index + 4);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail('malformed \\u escape ' + JSON.stringify('\\u' + hex), 'invalid-escape');
      this.index += 4;
      const unit = parseInt(hex, 16);
      if (unit >= 0xd800 && unit <= 0xdbff) {
        /* A high surrogate is admissible only when the very next thing is a low surrogate escape. */
        const partner = this.text.slice(this.index, this.index + 6);
        if (!/^\\u[dD][c-fF][0-9a-fA-F]{2}$/.test(partner)) {
          this.fail('lone surrogate escape ' + JSON.stringify('\\u' + hex) + ' is invalid Unicode', 'lone-surrogate');
        }
        this.index += 6;
        out += String.fromCharCode(unit, parseInt(partner.slice(2, 6), 16));
        continue;
      }
      if (unit >= 0xdc00 && unit <= 0xdfff) {
        this.fail('lone surrogate escape ' + JSON.stringify('\\u' + hex) + ' is invalid Unicode', 'lone-surrogate');
      }
      out += String.fromCharCode(unit);
    }
  }

  number() {
    const start = this.index;
    if (this.peek() === '-') this.index += 1;
    /* `-Infinity` is a nonstandard constant wearing a number prefix, so check it before the digit
       scan would report a missing digit. */
    if (this.text.startsWith('Infinity', this.index)) {
      const next = this.text[this.index + 8];
      if (next === undefined || !/[A-Za-z0-9_$]/.test(next)) {
        this.index += 8;
        this.fail('nonstandard constant -Infinity is not a JSON value', 'nonstandard-constant');
      }
    }
    if (!isDigit(this.peek())) this.fail('a number token with no digit', 'invalid-token');
    if (this.peek() === '0' && isDigit(this.text[this.index + 1])) {
      this.fail('a number token with a leading zero', 'invalid-token');
    }
    while (isDigit(this.peek())) this.index += 1;
    let integerToken = true;
    if (this.peek() === '.') {
      integerToken = false;
      this.index += 1;
      if (!isDigit(this.peek())) this.fail('a fraction with no digits', 'invalid-token');
      while (isDigit(this.peek())) this.index += 1;
    }
    if (this.peek() === 'e' || this.peek() === 'E') {
      integerToken = false;
      this.index += 1;
      if (this.peek() === '+' || this.peek() === '-') this.index += 1;
      if (!isDigit(this.peek())) this.fail('an exponent with no digits', 'invalid-token');
      while (isDigit(this.peek())) this.index += 1;
    }
    const token = this.text.slice(start, this.index);
    if (!integerToken) {
      this.fail('non-integer structural number token ' + token + '; exact quantities use strings', 'non-integer-number');
    }
    /* The token is an integer written in full, so BigInt compares it exactly. Number(token) would
       already have rounded away the very case this bound exists to catch. */
    const magnitude = BigInt(token);
    if (magnitude > SAFE_INTEGER || magnitude < -SAFE_INTEGER) {
      this.fail('structural integer token ' + token + ' exceeds +/- (2^53-1)', 'integer-range');
    }
    return Number(token);
  }

  object(depth) {
    this.require('{', 'an object');
    const names = new Set();
    const value = {};
    this.skipSpace();
    if (this.peek() === '}') { this.index += 1; return value; }
    for (;;) {
      this.skipSpace();
      if (this.peek() !== '"') this.fail('a quoted member name', 'invalid-structure');
      const name = this.string();
      if (names.has(name)) {
        this.fail('duplicate member name ' + JSON.stringify(name) +
          ' in an object; the read path does not last-write-win', 'duplicate-member');
      }
      names.add(name);
      this.skipSpace();
      this.require(':', 'a member value separator');
      this.skipSpace();
      value[name] = this.value(depth + 1);
      this.skipSpace();
      const tail = this.peek();
      if (tail === ',') { this.index += 1; continue; }
      if (tail === '}') { this.index += 1; return value; }
      this.fail('a member separator or the closing brace of an object', 'invalid-structure');
    }
  }

  array(depth) {
    this.require('[', 'an array');
    const items = [];
    this.skipSpace();
    if (this.peek() === ']') { this.index += 1; return items; }
    for (;;) {
      this.skipSpace();
      items.push(this.value(depth + 1));
      this.skipSpace();
      const tail = this.peek();
      if (tail === ',') { this.index += 1; continue; }
      if (tail === ']') { this.index += 1; return items; }
      this.fail('an item separator or the closing bracket of an array', 'invalid-structure');
    }
  }

  value(depth) {
    if (depth > MAX_NESTING_DEPTH) this.fail('document nested deeper than ' + MAX_NESTING_DEPTH + ' levels', 'nesting-too-deep');
    this.skipSpace();
    if (this.index >= this.text.length) this.fail('no document in the stream', 'empty-stream');
    const head = this.peek();
    if (YAML_CONSTRUCTS.has(head)) {
      this.fail('YAML ' + YAML_CONSTRUCTS.get(head) + ' construct ' + JSON.stringify(head) +
        ' is refused in a JSON stream', 'authoring-construct');
    }
    if (head === '{') return this.object(depth);
    if (head === '[') return this.array(depth);
    if (head === '"') return this.string();
    if (this.takeLiteral('true')) return true;
    if (this.takeLiteral('false')) return false;
    if (this.takeLiteral('null')) return null;
    if (head === 'N' && this.text.startsWith('NaN', this.index)) {
      this.index += 3;
      this.fail('nonstandard constant NaN is not a JSON value', 'nonstandard-constant');
    }
    if (head === 'I' && this.text.startsWith('Infinity', this.index)) {
      this.index += 8;
      this.fail('nonstandard constant Infinity is not a JSON value', 'nonstandard-constant');
    }
    if (head === '-' || isDigit(head)) return this.number();
    this.fail('unexpected character ' + JSON.stringify(head) + ' at the start of a value', 'invalid-token');
  }

  document() {
    const value = this.value(0);
    this.skipSpace();
    if (this.index < this.text.length) {
      this.fail('Extra data: a second document follows the first in one stream; multiple documents are refused', 'multiple-documents');
    }
    return value;
  }
}

/* One document, strictly. A refusal throws OaifReadError carrying `clause` core.md:24, a `rule`
   handle and a `detail` naming what was refused. */
export function strictParse(text) {
  return new Scanner(text).document();
}

/* Which vector-set rule ids each clause covers, kept here so a test can name the rule it exercised
   instead of asserting against a bare offset. */
export const IMPLEMENTED_RULES = Object.freeze({
  'core.md:26': Object.freeze(['R-KEYORDER', 'R-DIGEST', 'R-ARRAY']),
  'core.md:24': Object.freeze(['R-DUP', 'R-NONINT', 'R-INTLIM', 'R-SURR', 'R-MULTI']),
});
