/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Upstream revision-literal consistency. Two workflows carry the adopted ZARC revision as a
// dispatch default and an env fallback, which is a second copy of a value that
// requirements/upstream-baseline.json owns. When that record moved from the versioned layout
// (commit a5455760…, docs/requirements/5.0.0) to the live layout (5fb3c33e…, docs/requirements)
// the copies did not move with it, so a planned campaign would silently target a tree whose
// pinned path no longer resolves. This test pins the copies to the record and proves the
// extraction can fail. It checks tracked bytes only; it executes nothing and reviews nobody.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const HEX40 = /\b[0-9a-f]{40}\b/g;
const ENV_KEY = 'ZARC_COMMIT';
const INPUT_KEY = 'zarc_commit:';
// Files, plus how many revision bindings each is expected to yield. The counts are the
// anti-vacuity control: an extraction that stops matching its own syntax reports 0 and fails
// here instead of passing on an empty set.
const WORKFLOWS = [
  ['linked-unit-campaign.yml', 3],
  ['upstream-candidate-plan.yml', 1],
];

// Scoped to the lines that bind a ZARC revision (an env assignment carries the value on the
// same line; an input default carries it within the following lines). Action `uses:` pins are
// also 40-hex, so a blanket scan would either drown in them or hide a real binding.
function boundRevisions(text) {
  const lines = text.split('\n');
  const found = [];
  lines.forEach((line, index) => {
    if (line.includes(ENV_KEY)) found.push(...(line.match(HEX40) ?? []));
    else if (line.trim() === INPUT_KEY) {
      for (const next of lines.slice(index + 1, index + 5)) {
        found.push(...(next.match(HEX40) ?? []));
        if (next.includes('default:')) break;
      }
    }
  });
  return found;
}

function baselineSource() {
  return JSON.parse(readFileSync(join(repoRoot, 'requirements', 'upstream-baseline.json'), 'utf8')).source;
}

test('the baseline record is a full commit at an unversioned path', () => {
  const source = baselineSource();
  assert.match(source.commit, /^[0-9a-f]{40}$/, 'source.commit must be a full 40-hex ZARC revision');
  assert.doesNotMatch(`/${source.path}/`, /\/\d+\.\d+\.\d+\//,
    'source.path must not carry a version segment; upstream de-versioned the controlled tree');
});

test('every workflow ZARC-revision literal equals the baseline record', () => {
  const {commit} = baselineSource();
  for (const [name, expected] of WORKFLOWS) {
    const text = readFileSync(join(repoRoot, '.github', 'workflows', name), 'utf8');
    const revisions = boundRevisions(text);
    assert.equal(revisions.length, expected,
      `${name} yielded ${revisions.length} revision binding(s), expected ${expected}; the extractor no longer matches this file's shape`);
    for (const value of revisions) {
      assert.equal(value, commit,
        `${name} binds ${value}, but requirements/upstream-baseline.json records ${commit}`);
    }
  }
});

test('a stale binding is reported rather than passing vacuously', () => {
  const stale = [
    '      zarc_commit:',
    '        type: string',
    "        default: '0000000000000000000000000000000000000000'",
    "      ZARC_COMMIT: ${{ inputs.zarc_commit || '1111111111111111111111111111111111111111' }}",
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  ].join('\n');
  assert.deepEqual(boundRevisions(stale),
    ['0000000000000000000000000000000000000000', '1111111111111111111111111111111111111111'],
    'two stale bindings must yield two findings, and an action pin must not be counted');
});
