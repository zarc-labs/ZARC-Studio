/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs */
// WP13 row b, Studio half: the author of a real base/edited declaration pair, emitted as data.
//
// LINEAGE. The base document is read from the vendored OAIF 5.0.0 corpus and its SHA-256 is checked
// against the per-file pin in examples/oaif-5.0.0/index.json before anything is emitted. A drifted
// vendored file stops this script with a non-zero exit; nothing here invents a document.
//
// CHANGE VOCABULARY — MEASURED. This repo's CHANGE_VOCABULARY (studio/oaif5-zonal.mjs) is
// ['profile_removed', 'profile_added', 'profile_unchanged']: the closed label set for evolution of a
// declaration's `profiles` ARRAY under clause OAIF2-084, and CHANGE_VOCABULARY_ORIGIN labels it
// Studio-owned and not named in the release bytes. It classifies nothing about a declaration MEMBER,
// and the pinned examples/temperature.json carries no `profiles` key at all. So that vocabulary is
// deliberately NOT used here; reusing it for a member edit would mislabel a profile-evolution token
// as a member-change token. `intended_changes` is a dotted document position in this script's own
// notation, nothing more.
//
// PURE DATA. This script computes no verdict: it imports no admission, validator or ZARC code, and
// emits no status, digest or claim about whether either document is admissible. Whether the pair is
// admitted is ZARC's output and ZARC's alone. The self-check below compares base against edited; it
// proves the edit landed and landed once, which is a property of this file's own writing.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = 'examples/oaif-5.0.0';
/** Repo-relative on-disk path, as reported in `source`. */
const SOURCE_PATH = VENDOR + '/examples/temperature.json';
/** The same file's key inside the index pin, which is relative to the vendoring directory. */
const ORIGIN_PATH = 'examples/temperature.json';
const EDIT = {path: 'members.temperature.range[1]', from: '85', to: '105'};

const fail = (message) => {
  process.stderr.write('wp13-author-declaration: ' + message + '\n');
  process.exit(1);
};
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Assemble a dotted path from tokens, where a `[n]` token attaches to its parent without a dot. */
function joinPath(tokensIn) {
  return tokensIn.reduce((acc, token) => (token.startsWith('[') ? acc + token : acc ? acc + '.' + token : token), '');
}

/** Every leaf position that differs between two plain values, in `a.b[0]` notation. */
function diffPaths(before, after, at = [], acc = []) {
  if (before === after) return acc;
  if (Array.isArray(before) || Array.isArray(after)) {
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) {
      acc.push(joinPath(at));
      return acc;
    }
    before.forEach((row, index) => diffPaths(row, after[index], [...at, '[' + index + ']'], acc));
    return acc;
  }
  const plain = (value) => typeof value === 'object' && value !== null;
  if (!plain(before) || !plain(after)) {
    acc.push(joinPath(at));
    return acc;
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of [...keys].sort()) {
    if (!Object.hasOwn(before, key) || !Object.hasOwn(after, key)) acc.push(joinPath([...at, key]));
    else diffPaths(before[key], after[key], [...at, key], acc);
  }
  return acc;
}

/** The tokenised form of a dotted path: `a.b[1]` becomes ['a', 'b', '1']. */
function tokens(path) {
  return path.replace(/\[(\d+)\]/g, '.$1').split('.');
}

/** Dotted-path lookup, `[]`-suffix aware, used to confirm the edit target is really where it claims. */
function readAt(document, path) {
  let cursor = document;
  for (const token of tokens(path)) {
    if (cursor === null || typeof cursor !== 'object' || !Object.hasOwn(cursor, token)) return undefined;
    cursor = cursor[token];
  }
  return cursor;
}

/** Dotted-path assignment that refuses to create a position the path does not already reach. */
function writeAt(document, path, value) {
  const names = tokens(path);
  const last = names.pop();
  let cursor = document;
  for (const token of names) {
    if (cursor === null || typeof cursor !== 'object' || !Object.hasOwn(cursor, token)) {
      return false;
    }
    cursor = cursor[token];
  }
  if (cursor === null || typeof cursor !== 'object' || !Object.hasOwn(cursor, last)) return false;
  cursor[last] = value;
  return true;
}

let rawIndex;
try {
  rawIndex = readFileSync(join(ROOT, VENDOR, 'index.json'), 'utf8');
} catch (error) {
  fail('cannot read the vendored index pin at ' + VENDOR + '/index.json: ' + error.message);
}
let index;
try {
  index = JSON.parse(rawIndex);
} catch (error) {
  fail('the vendored index pin is not parseable JSON: ' + error.message);
}
const pin = (index.files ?? []).find((row) => row.originPath === ORIGIN_PATH);
if (!pin) fail('the vendored index states no pin for ' + ORIGIN_PATH + ', so its lineage is unprovable');

let rawSource;
try {
  rawSource = readFileSync(join(ROOT, SOURCE_PATH));
} catch (error) {
  fail('the pinned source is missing at ' + SOURCE_PATH + ': ' + error.message);
}
if (sha(rawSource) !== pin.sha256) {
  fail(SOURCE_PATH + ' drifted from its index pin ' + pin.sha256 + '; refusing to author from an unpinned corpus');
}

let base;
try {
  base = JSON.parse(rawSource.toString('utf8'));
} catch (error) {
  fail('the pinned source is not parseable JSON: ' + error.message);
}

/* The edit is only deliberate if it starts from the value the pinned corpus actually states. */
if (readAt(base, EDIT.path) !== EDIT.from) {
  fail('the intended edit cannot be applied: ' + EDIT.path + ' holds ' + JSON.stringify(readAt(base, EDIT.path))
    + ' in the pinned source, not ' + JSON.stringify(EDIT.from));
}
const edited = structuredClone(base);
if (!writeAt(edited, EDIT.path, EDIT.to)) {
  fail('the intended edit cannot be applied: ' + EDIT.path + ' is not a position the pinned source reaches');
}

const changed = diffPaths(base, edited);
if (changed.length !== 1 || changed[0] !== EDIT.path) {
  fail('the edit did not land on exactly one position; the pair differs at '
    + (changed.length ? changed.join(', ') : 'no position at all'));
}

process.stdout.write(JSON.stringify({
  schema: 'zarc-pair/1',
  base,
  edited,
  intended_changes: [EDIT.path],
  source: SOURCE_PATH,
}) + '\n');
