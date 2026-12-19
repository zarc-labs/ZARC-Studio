/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Restricted YAML parser for the OAIF 2.0.0 authoring subset, implemented
// independently in JavaScript (a deliberate second implementation against the
// Python reference checker of the pinned review candidate; agreement is
// review evidence only and implies no consumer-cutover authorization).
//
// The accepted subset (specification/core.md section 2): exactly one document;
// block maps and block sequences; flow maps and flow sequences closed on one
// line; plain, single-quoted and double-quoted strings. Keys must be strings.
// Only the lower-case literals true/false/null and canonical integer tokens
// are interpreted implicitly; every other plain scalar is a string. Quoted
// scalars are never interpreted. Explicitly refused: anchors, aliases, tags,
// directives, duplicate keys, multiple documents, empty plain scalars,
// numeric decimal/exponent tokens, non-finite tokens, tabs used for
// indentation, block scalars, multi-line plain or flow continuations, and any
// lone UTF-16 surrogate (rejected downstream by canonical.checkTree, matching
// the reference's strict UTF-8 refusal). Bounded like the reference: 1 MiB of
// source, nesting depth 48, 50 000 nodes.

import { OAIF2_LIMITS, InvalidContract, strictInt } from './oaif2-canonical.mjs';

function fail(where, message) {
  throw new InvalidContract(where, message);
}

const INT_RX = /^-?(?:0|[1-9][0-9]*)$/;
const NUM_LIKE = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

// Mirrors the reference resolution of a PLAIN scalar.
export function resolvePlain(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (value === '') fail('source', 'empty plain scalar; use null or quoted empty string');
  if (INT_RX.test(value)) return strictInt(value);
  if (NUM_LIKE.test(value) || ['.nan', '.inf', '+.inf', '-.inf'].includes(value.toLowerCase())) {
    fail('source', `non-integer or non-finite numeric token '${value.slice(0, 40)}'; use a quoted exact value`);
  }
  return value;
}

const QUOTE_ESCAPES = {
  '0': '\0', a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v',
  f: '\f', r: '\r', e: '\x1b', ' ': ' ', _: '\xa0', '"': '"', '*': '*',
  '/': '/', '\\': '\\', 'N': '\x85', 'L': '\u2028', 'P': '\u2029',
};

function readDoubleQuoted(line, start, end) {
  let i = start + 1;
  let out = '';
  for (;;) {
    if (i >= end) fail('source', 'unterminated double-quoted scalar');
    const ch = line[i];
    if (ch === '"') return { text: out, next: i + 1 };
    if (ch !== '\\') { out += ch; i += 1; continue; }
    const esc = line[i + 1];
    if (esc === undefined) fail('source', 'trailing backslash in double-quoted scalar');
    if (esc === 'x' || esc === 'u' || esc === 'U') {
      const width = esc === 'x' ? 2 : esc === 'u' ? 4 : 8;
      const hex = line.slice(i + 2, i + 2 + width);
      if (hex.length !== width || !/^[0-9a-fA-F]+$/.test(hex)) {
        fail('source', 'invalid unicode escape in double-quoted scalar');
      }
      const code = parseInt(hex, 16);
      if (code > 0x10ffff) fail('source', 'unicode escape beyond the code point range');
      out += String.fromCodePoint(code);
      i += 2 + width;
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(QUOTE_ESCAPES, esc)) {
      fail('source', `unsupported escape '\\${esc}' in double-quoted scalar`);
    }
    out += QUOTE_ESCAPES[esc];
    i += 2;
  }
}

function readSingleQuoted(line, start, end) {
  let i = start + 1;
  let out = '';
  for (;;) {
    if (i >= end) fail('source', 'unterminated single-quoted scalar');
    if (line[i] === "'") {
      if (line[i + 1] === "'") { out += "'"; i += 2; continue; }
      return { text: out, next: i + 1 };
    }
    out += line[i];
    i += 1;
  }
}

function isSeparatorAfter(raw, index) {
  const next = raw[index + 1];
  return next === undefined || next === ' ' || next === '\t';
}

function readPlain(line, start, end, inFlow) {
  let i = start;
  let out = '';
  while (i < end) {
    const ch = line[i];
    if (ch === '#' && /\s/.test(line[i - 1] ?? ' ')) break;
    if (ch === ':' && (i + 1 === end || line[i + 1] === ' ' || line[i + 1] === '\t')) {
      if (!inFlow) fail('source', 'unexpected mapping separator inside a plain scalar');
      break;
    }
    if (inFlow && (ch === ',' || ch === '[' || ch === ']' || ch === '{' || ch === '}')) break;
    out += ch;
    i += 1;
  }
  out = out.replace(/\s+$/, '');
  return { text: out, next: i };
}

const PLAIN_BLOCKERS = ['&', '*', '!', '|', '>', '%', '@', '`'];

function indicatorRefusal(ch) {
  if (ch === '|' || ch === '>') fail('source', 'block scalars are outside the OAIF YAML subset');
  if (ch === '&' || ch === '*' || ch === '!') {
    fail('source', 'anchors, aliases and explicit YAML tags are not supported');
  }
  if (ch === '%') fail('source', 'multiple documents and YAML directives are not supported');
  fail('source', `reserved indicator '${ch}' is outside the OAIF YAML subset`);
}

// Reads a scalar at [start,end) of a line. Returns {text, style, next} for
// scalars or {flow: '['|'{', next} to signal that a flow collection begins.
function readScalarToken(line, start, end, inFlow) {
  const ch = line[start];
  if (ch === undefined) fail('source', 'empty plain scalar; use null or quoted empty string');
  if (inFlow && (ch === ',' || ch === ']' || ch === '}')) {
    fail('source', 'empty plain scalar; use null or quoted empty string');
  }
  if (ch === "'") {
    const got = readSingleQuoted(line, start, end);
    return { text: got.text, next: got.next, style: 'quoted' };
  }
  if (ch === '"') {
    const got = readDoubleQuoted(line, start, end);
    return { text: got.text, next: got.next, style: 'quoted' };
  }
  if (ch === '[' || ch === '{') return { flow: ch, next: start };
  if (PLAIN_BLOCKERS.includes(ch)) indicatorRefusal(ch);
  if (/^[?:-](?:\s|$)/.test(line.slice(start, start + 2))) {
    fail('source', 'structural indicator where a scalar was expected');
  }
  const got = readPlain(line, start, end, inFlow);
  return { text: got.text, next: got.next, style: 'plain' };
}

class Cursor {
  constructor(lines) {
    this.lines = lines;
    this.i = 0;
    this.nodes = 0;
  }
  rawAt(index) { return this.lines[index].text; }
  bump(depth) {
    this.nodes += 1;
    if (this.nodes > OAIF2_LIMITS.maxNodes) fail('source', 'parsed node or depth limit exceeded');
    if (depth > OAIF2_LIMITS.maxDepth) fail('source', 'document nesting limit exceeded');
  }
  peek() {
    while (this.i < this.lines.length && this.lines[this.i].blank) this.i += 1;
    return this.i < this.lines.length ? this.lines[this.i] : null;
  }
}

function parseFlow(cursor, line, start, end, depth) {
  const opening = line[start];
  const isMap = opening === '{';
  const closing = isMap ? '}' : ']';
  const container = isMap ? {} : [];
  cursor.bump(depth);
  let i = start + 1;
  const skipWs = () => { while (i < end && (line[i] === ' ' || line[i] === '\t')) i += 1; };
  skipWs();
  if (line[i] === closing) return { value: container, next: i + 1 };
  for (;;) {
    skipWs();
    if (isMap) {
      const key = readFlowKey(line, i, end);
      i = key.next;
      skipWs();
      if (line[i] !== ':') fail('source', 'flow mapping member needs a colon after its key');
      i += 1;
      skipWs();
      const value = readFlowValue(cursor, line, i, end, depth + 1);
      i = value.next;
      if (Object.prototype.hasOwnProperty.call(container, key.text)) {
        fail('source', `duplicate key '${key.text}'`);
      }
      container[key.text] = value.value;
    } else {
      const value = readFlowValue(cursor, line, i, end, depth + 1);
      i = value.next;
      container.push(value.value);
    }
    skipWs();
    if (line[i] === ',') { i += 1; continue; }
    if (line[i] === closing) return { value: container, next: i + 1 };
    fail('source', 'flow collections must close on the same line');
  }
}

function readFlowKey(line, start, end) {
  const ch = line[start];
  if (ch === "'") {
    const got = readSingleQuoted(line, start, end);
    return { text: got.text, next: got.next };
  }
  if (ch === '"') {
    const got = readDoubleQuoted(line, start, end);
    return { text: got.text, next: got.next };
  }
  if (ch === ':' || PLAIN_BLOCKERS.includes(ch)) indicatorRefusal(ch);
  let i = start;
  let out = '';
  while (i < end) {
    const c = line[i];
    if (c === ':' || c === ',' || c === '}' || c === ']' || c === ' ' || c === '\t') break;
    out += c;
    i += 1;
  }
  if (out === '') fail('source', 'empty plain scalar; use null or quoted empty string');
  if (INT_RX.test(out) || out === 'true' || out === 'false' || out === 'null') {
    fail('source', 'mapping keys must be strings');
  }
  return { text: out, next: i };
}

function readFlowValue(cursor, line, start, end, depth) {
  const token = readScalarToken(line, start, end, true);
  if (token.flow) return parseFlow(cursor, line, token.next, end, depth);
  cursor.bump(depth);
  const value = token.style === 'plain' ? resolvePlain(token.text) : token.text;
  return { value, next: token.next };
}

function isSeqLine(row) {
  const s = row.text.slice(row.indent);
  return s === '-' || s.startsWith('- ');
}

function parseBlock(cursor, indent, depth) {
  const line = cursor.peek();
  if (!line || line.indent < indent) fail('source', 'expected a block node but the document ended');
  if (isSeqLine(line)) return parseBlockSequence(cursor, depth);
  return parseBlockMapping(cursor, depth);
}

function parseBlockSequence(cursor, depth) {
  const first = cursor.peek();
  const indent = first.indent;
  const out = [];
  cursor.bump(depth);
  for (;;) {
    const line = cursor.peek();
    if (!line || line.indent !== indent) break;
    if (!isSeqLine(line)) break;
    const index = cursor.i;
    cursor.i += 1;
    const restStart = line.text.slice(line.indent).trimEnd() === '-' ? line.text.length : line.indent + 2;
    const leading = /^\s*/.exec(line.text.slice(restStart))[0].length;
    const contentCol = restStart + leading;
    const trimmed = line.text.slice(contentCol);
    if (trimmed === '') {
      const child = cursor.peek();
      if (!child || child.indent <= indent) fail('source', 'sequence item without content');
      out.push(parseBlock(cursor, child.indent, depth + 1));
      continue;
    }
    // A nested block sequence indicator on the same line is re-presented as
    // its own line so the ordinary sequence machinery consumes it.
    if (trimmed.startsWith('- ') || trimmed.trimEnd() === '-') {
      cursor.lines[index] = { indent: contentCol, text: line.text.slice(contentCol), blank: false };
      cursor.i = index;
      out.push(parseBlockSequence(cursor, depth + 1));
      continue;
    }
    out.push(parseItemValue(cursor, index, contentCol, trimmed, indent, depth));
  }
  return out;
}

// Parses the value of one sequence item whose content begins at contentCol on
// lines[index]: flow, inline mapping entry, or scalar. A mapping opened here
// continues on following lines indented to contentCol.
function parseItemValue(cursor, index, contentCol, trimmed, seqIndent, depth) {
  const raw = cursor.rawAt(index);
  const end = raw.length;
  const first = trimmed[0];
  if (first === '[' || first === '{') {
    const nested = parseFlow(cursor, raw, contentCol, end, depth + 1);
    const after = raw.slice(nested.next).replace(/\s+$/, '');
    if (after !== '' && !after.startsWith('#')) fail('source', 'trailing content after a flow sequence item');
    return nested.value;
  }
  const split = splitKey(raw, contentCol);
  if (split) {
    const map = {};
    acceptEntry(cursor, map, split, contentCol, index, depth + 1, seqIndent);
    for (;;) {
      const line = cursor.peek();
      if (!line || line.indent !== contentCol) break;
      const next = splitKey(line.text, contentCol);
      if (!next) break;
      const nextIndex = cursor.i;
      cursor.i += 1;
      acceptEntry(cursor, map, next, contentCol, nextIndex, depth + 1, seqIndent);
    }
    return map;
  }
  return parseScalarValue(cursor, raw, contentCol, end, depth + 1);
}

function parseBlockMapping(cursor, depth) {
  const first = cursor.peek();
  const indent = first.indent;
  const out = {};
  cursor.bump(depth);
  for (;;) {
    const line = cursor.peek();
    if (!line || line.indent < indent) break;
    if (line.indent > indent) fail('source', 'unexpected indentation inside a block mapping');
    const index = cursor.i;
    const split = splitKey(line.text, indent);
    if (!split) fail('source', 'expected "key: value" in a block mapping');
    cursor.i += 1;
    acceptEntry(cursor, out, split, indent, index, depth, null);
  }
  return out;
}

// Splits "key: rest" on a raw line starting at column `from`. Returns null
// when the line is not a mapping entry.
function splitKey(raw, from) {
  const end = raw.length;
  let i = from;
  while (i < end && raw[i] === ' ') i += 1;
  const ch = raw[i];
  if (ch === undefined) return null;
  if (ch === "'") {
    const got = readSingleQuoted(raw, i, end);
    let k = got.next;
    while (k < end && raw[k] === ' ') k += 1;
    if (raw[k] !== ':' || !isSeparatorAfter(raw, k)) return null;
    return keyParts(raw, end, k, got.text);
  }
  if (ch === '"') {
    const got = readDoubleQuoted(raw, i, end);
    let k = got.next;
    while (k < end && raw[k] === ' ') k += 1;
    if (raw[k] !== ':' || !isSeparatorAfter(raw, k)) return null;
    return keyParts(raw, end, k, got.text);
  }
  if (PLAIN_BLOCKERS.includes(ch)) indicatorRefusal(ch);
  if (ch === '?' && (raw[i + 1] === ' ' || i + 1 === end)) {
    fail('source', 'explicit mapping keys are outside the OAIF YAML subset');
  }
  // Plain key candidate: everything before the first ": " / trailing colon.
  let j = i;
  let candidate = '';
  while (j < end) {
    const c = raw[j];
    if (c === ':' && isSeparatorAfter(raw, j)) break;
    if (c === '#' && /\s/.test(raw[j - 1] ?? ' ')) return null;
    candidate += c;
    j += 1;
  }
  if (raw[j] !== ':') return null;
  candidate = candidate.replace(/\s+$/, '');
  if (candidate === '') fail('source', 'empty plain scalar; use null or quoted empty string');
  if (candidate.includes(':')) return null;
  const resolved = resolvePlain(candidate);
  if (typeof resolved !== 'string') fail('source', 'mapping keys must be strings');
  return keyParts(raw, end, j, resolved);
  function keyParts(source, sourceEnd, colonIndex, keyText) {
    let restCol = colonIndex + 1;
    while (restCol < sourceEnd && source[restCol] === ' ') restCol += 1;
    const rest = source.slice(restCol);
    return { keyText, rest, restCol, hasRest: restCol < sourceEnd };
  }
}

function acceptEntry(cursor, target, split, indent, lineIndex, depth, seqOwnerIndent) {
  if (Object.prototype.hasOwnProperty.call(target, split.keyText)) {
    fail('source', `duplicate key '${split.keyText}'`);
  }
  target[split.keyText] = parseValueAfterKey(cursor, split, indent, lineIndex, depth, seqOwnerIndent);
}

function parseValueAfterKey(cursor, split, indent, lineIndex, depth, seqOwnerIndent) {
  if (!split.hasRest) {
    const child = cursor.peek();
    if (!child) fail('source', 'empty plain scalar; use null or quoted empty string');
    // A block sequence may sit at the mapping key's own indentation (the
    // shape the candidate's own examples use); a block map may not.
    if (child.indent === indent && isSeqLine(child)) {
      return parseBlockSequence(cursor, depth + 1);
    }
    if (child.indent <= indent) {
      fail('source', 'empty plain scalar; use null or quoted empty string');
    }
    return parseBlock(cursor, child.indent, depth + 1);
  }
  const raw = cursor.rawAt(lineIndex);
  const first = split.rest[0];
  if (first === '[' || first === '{') {
    const nested = parseFlow(cursor, raw, split.restCol, raw.length, depth);
    const trailing = raw.slice(nested.next).replace(/\s+$/, '');
    if (trailing !== '' && !trailing.startsWith('#')) fail('source', 'trailing content after a flow collection');
    return nested.value;
  }
  return parseScalarValue(cursor, raw, split.restCol, raw.length, depth);
  void seqOwnerIndent;
}

function parseScalarValue(cursor, raw, start, end, depth) {
  cursor.bump(depth);
  const token = readScalarToken(raw, start, end, false);
  if (token.flow) fail('source', 'flow collection could not be parsed here');
  const trailing = raw.slice(token.next).replace(/\s+$/, '');
  if (trailing !== '' && !trailing.startsWith('#')) {
    fail('source', 'unexpected trailing content after a scalar');
  }
  return token.style === 'plain' ? resolvePlain(token.text) : token.text;
}

function lineize(text) {
  if (text.includes('\r')) text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const bytes = globalThis.TextEncoder ? new TextEncoder().encode(text).length : text.length;
  if (bytes > OAIF2_LIMITS.maxBytes) fail('source', 'file exceeds 1 MiB');
  return text.split('\n').map(raw => {
    const trimmed = raw.trim();
    const blank = trimmed === '' || trimmed.startsWith('#');
    let indent = 0;
    while (indent < raw.length && raw[indent] === ' ') indent += 1;
    if (!blank && raw.slice(indent, indent + 1) === '\t') {
      fail('source', 'tabs are not allowed for indentation');
    }
    return { indent, text: raw, blank };
  });
}

function isDocumentMarker(row) {
  const t = row.text.trim();
  return t === '---' || t === '...' || t.startsWith('--- ') || t.startsWith('---\t') || t.startsWith('... ');
}

export function parseYamlSubset(text, options = {}) {
  const cursor = new Cursor(lineize(text));
  const first = cursor.peek();
  if (!first) fail('source', 'empty or unsupported document');
  if (isDocumentMarker(first) || first.text.trim().startsWith('%')) {
    const marker = first.text.trim();
    if (marker !== '---' || first.indent !== 0) {
      fail('source', 'multiple documents and YAML directives are not supported');
    }
    cursor.i += 1;
    const after = cursor.peek();
    if (!after || isDocumentMarker(after) || after.text.trim().startsWith('%')) {
      fail('source', 'multiple documents and YAML directives are not supported');
    }
  }
  const root = parseBlock(cursor, cursor.peek().indent, 0);
  const leftover = cursor.peek();
  if (leftover) {
    if (isDocumentMarker(leftover) || leftover.text.trim().startsWith('%')) {
      fail('source', 'multiple documents and YAML directives are not supported');
    }
    fail('source', 'unexpected content after the root document node');
  }
  if (!options.allowNonObjectRoot && (root === null || typeof root !== 'object' || Array.isArray(root))) {
    fail('source', 'top-level document must be an object');
  }
  return root;
}
