// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Test skip-disclosure gate.
//
// WHY THIS EXISTS. `npm test` can be green while a suite silently omits verification. The discovered
// corpus omits verification in THREE forms, and a detector that recognises fewer publishes a number
// that understates the debt. Form `call` is `t.skip('reason')`. Form `option` is the option-object
// `test('name', { skip: <expr> }, fn)`, which is how the host-capability and cross-repo suites mostly
// gate themselves. Form `logged-return` is the worst of the three: the body logs and returns without
// asserting, so the runner reports PASS while the verification never ran, and node's own skip
// reporting cannot see it at all.
//
// Measured at the recorded revision: 57 omission sites across 27 files — 21 `call`, 32 `option`,
// 4 `logged-return` — of which only 5 sit behind a `ZARC_REQUIRE_*` force-open guard that converts the
// omission into a failure, and all 5 of those are `call` form. Nothing recorded what was being
// omitted, so a new omission could be added, or an existing guard silently removed, without any signal.
// The register in docs/governance/test-skip-disclosure-2026-12-19.json is that enumeration; this gate
// forbids REGRESSION only, following the measured-debt pattern at tests/source-hygiene.test.mjs.
//
// HOW THE COUNT WAS CORROBORATED, because two earlier drafts of this detector were wrong in the
// dangerous direction. A first draft matched only `call` and recorded 18 sites. An independent
// line-based census found 32 further `option` sites it never saw. A second draft added a lexical mask
// intended to skip strings, comments and regex literals, and reported 16 `call` sites where the corpus
// holds 18: a regex literal containing a quote (tests/next-studio.test.mjs:14 `/\bid="([^"]+)"/g`)
// desynchronised the scanner and hid the two force-open-guarded browser gates for the rest of those
// files. The current detector excludes comment lines only, a rule that cannot lose a real site, and its
// totals now reconcile exactly with the independent census (18 + 32 + 4 = 54). Re-measured
// 2026-12-20 at revision 2ba29488a1d8cdd8e2420e0ed4c5a7f4962e4165: three `t.skip('python
// unavailable')` sites disclosed in tests/zarc-peer-interop-report.test.mjs (silent-return guards
// replaced with honest skips, deep-review finding ZC-03) bring the corpus to 21 + 32 + 4 = 57 sites
// across 27 files; the option and logged-return forms are unchanged.
//
// WHAT IT DOES NOT DO. It does not require any skip to be removed, does not judge whether a skip is
// justified, and does not qualify the suites it covers. It does not prove a skipped verification was
// ever run elsewhere. A recorded skip is disclosed, not approved. Shrinking the register is always
// allowed; growing it is not, and repairing a recorded offender by deleting the skip is fine.
//
// GUARD SEMANTICS. `force_open_guard` is true only where the same line carries a `ZARC_REQUIRE_*`
// variable, the convention that converts a capability skip into a failure. It is deliberately narrow:
// the many `{skip:!process.env.SOMETHING}` gates are capability gates with no force-open escape, and
// they are recorded as unguarded rather than being flattered into a guard count.
//
// CORPUS. Discovery is `tools/run-tests.mjs discoverTests`, the same recursive `.test.mjs` walk the
// suite itself runs, so this gate cannot see a file `npm test` ignores. The standalone python gate
// suites under tests/ are outside that corpus and outside this register; a green `npm test` has never
// implied they passed (see the HONESTY NOTE at the head of `tools/run-tests.mjs`). That note is not a
// claim that the JS corpus is interpreter-free: some discovered suites bridge to Python as a
// subprocess, which is an execution of a script, not a skipped verification, and is re-derived by
// `pythonBridgingSuites()` in `tests/python-bridge.mjs` rather than counted here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverTests } from '../tools/run-tests.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTER = 'docs/governance/test-skip-disclosure-2026-12-19.json';
const SCHEMA = 'zarc-studio.test-skip-disclosure/1';
const BACKSLASH = String.fromCharCode(92);
const ADMITTED_FORMS = new Set(['call', 'option', 'logged-return']);

// Comment exclusion, and why it is this narrow. A line whose first non-whitespace characters are `//`
// or `/*` is a comment, so no omission site can live on it. The converse is deliberately NOT attempted:
// a lexical mask that also tried to skip strings and regex literals is unsafe here, because a regex
// literal containing a quote (tests/next-studio.test.mjs:14 `/\bid="([^"]+)"/g`) desynchronises any
// quote-counting scanner and silently hides real sites for the rest of the file. That failure mode was
// measured, not hypothesised: a masked first draft reported 16 call sites where the corpus holds 18,
// and the two it lost were exactly the two force-open-guarded browser gates. Excluding only comment
// lines cannot lose a real site; it can over-count a `skip:` that happens to sit in a trailing comment
// or a string on a code-bearing line, which fails closed by adding a register entry rather than
// concealing an omission. Two test files carry prose comments mentioning "skip" and are excluded today.
function isCommentLine(line) {
  const trimmed = line.trimStart();
  return trimmed.startsWith('//') || trimmed.startsWith('/*');
}

function skipString(text, start) {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === BACKSLASH) { i += 2; continue; }
    if (quote === '`' && c === '$' && text[i + 1] === '{') { i = skipTemplate(text, i + 2); continue; }
    if (c === quote) return i + 1;
    i += 1;
  }
  return i;
}

function skipTemplate(text, start) {
  let depth = 1;
  let i = start;
  while (i < text.length) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') { i = skipString(text, i); continue; }
    if (c === '{') depth += 1;
    else if (c === '}') { depth -= 1; if (depth === 0) return i + 1; }
    i += 1;
  }
  return i;
}

// The argument of a `.skip(...)` call: the text up to the balanced closing paren.
function extractCallArgument(text, start) {
  let depth = 1;
  let i = start;
  while (i < text.length) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') { i = skipString(text, i); continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i);
    }
    i += 1;
  }
  return text.slice(start);
}

// The value of a `skip:` option-object key: the text up to a depth-zero `,` or closing bracket.
function extractOptionValue(text, start) {
  let depth = 0;
  let i = start;
  while (i < text.length) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') { i = skipString(text, i); continue; }
    if (c === '(' || c === '[' || c === '{') { depth += 1; i += 1; continue; }
    if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) return text.slice(start, i);
      depth -= 1;
      i += 1;
      continue;
    }
    if (c === ',' && depth === 0) return text.slice(start, i);
    i += 1;
  }
  return text.slice(start);
}

export function discoverSkipSites(root = ROOT) {
  const sites = [];
  for (const file of discoverTests(resolve(root, 'tests'))) {
    const rel = relative(root, file).split(BACKSLASH).join('/');
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    let offset = 0;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const at0 = offset;
      offset += line.length + 1;
      if (isCommentLine(line)) continue;
      const guarded = /ZARC_REQUIRE_[A-Z0-9_]*/.test(line);
      const callPattern = /\.skip\s*\(/g;
      let match;
      while ((match = callPattern.exec(line)) !== null) {
        sites.push({
          file: rel,
          line: index + 1,
          form: 'call',
          reason: extractCallArgument(text, at0 + match.index + match[0].length).trim(),
          force_open_guard: guarded,
        });
      }
      const optionPattern = /skip\s*:/g;
      while ((match = optionPattern.exec(line)) !== null) {
        const at = at0 + match.index;
        const previous = at > 0 ? text[at - 1] : '';
        if (previous && /[A-Za-z0-9_$.]/.test(previous)) continue;
        sites.push({
          file: rel,
          line: index + 1,
          form: 'option',
          reason: extractOptionValue(text, at + match[0].length).trim(),
          force_open_guard: guarded,
        });
      }
      // A third omission class, worse than a skip: the test body logs and returns without asserting,
      // so the runner reports PASS while the verification never ran. It is invisible to every skip
      // detector, including node's own. Detected here by a console.log whose recorded text names a
      // skip; a silent early return that logs nothing would still be missed, and that limit is stated
      // in the register rather than glossed.
      const logPattern = /console\.log\(/g;
      while ((match = logPattern.exec(line)) !== null) {
        const raw = extractCallArgument(text, at0 + match.index + match[0].length).trim();
        if (!/skip/i.test(raw)) continue;
        sites.push({
          file: rel,
          line: index + 1,
          form: 'logged-return',
          reason: raw,
          force_open_guard: guarded,
        });
      }
    }
  }
  return sites.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line);
}

export function buildSkipRegister(sites) {
  const entries = new Map();
  for (const site of sites) {
    const key = JSON.stringify([site.file, site.form, site.reason, site.force_open_guard]);
    const found = entries.get(key);
    if (found) found.occurrences += 1;
    else entries.set(key, {
      file: site.file,
      form: site.form,
      reason: site.reason,
      force_open_guard: site.force_open_guard,
      occurrences: 1,
    });
  }
  const skips = [...entries.values()].sort((a, b) => {
    if (a.file !== b.file) return a.file < b.file ? -1 : 1;
    if (a.form !== b.form) return a.form < b.form ? -1 : 1;
    if (a.reason !== b.reason) return a.reason < b.reason ? -1 : 1;
    return a.force_open_guard === b.force_open_guard ? 0 : (a.force_open_guard ? -1 : 1);
  });
  return {
    schema: SCHEMA,
    totals: {
      sites: sites.length,
      entries: skips.length,
      files: new Set(sites.map((site) => site.file)).size,
      call_form: sites.filter((site) => site.form === 'call').length,
      option_form: sites.filter((site) => site.form === 'option').length,
      logged_return_form: sites.filter((site) => site.form === 'logged-return').length,
      force_open_guarded: sites.filter((site) => site.force_open_guard).length,
      unguarded: sites.filter((site) => !site.force_open_guard).length,
    },
    skips,
  };
}

const readRegister = () => JSON.parse(readFileSync(resolve(ROOT, REGISTER), 'utf8'));

test('the skip-disclosure register describes itself consistently', () => {
  const register = readRegister();
  assert.equal(register.schema, SCHEMA);
  assert.match(register.measured_at_revision, /^[0-9a-f]{40}$/);
  assert.equal(typeof register.measured_on, 'string');
  assert.ok(register.policy && register.limits,
    'the register must state its own policy and limits, as tools/safety-approval.mjs:17 does');
  const keys = register.skips.map((entry) => JSON.stringify([entry.file, entry.form, entry.reason, entry.force_open_guard]));
  assert.deepEqual(keys, [...keys].sort(), 'register entries must be sorted by file then form then reason');
  assert.equal(new Set(keys).size, keys.length, 'register entries must be unique');
  const synthetic = [];
  for (const entry of register.skips) {
    for (let occurrence = 0; occurrence < entry.occurrences; occurrence += 1) {
      synthetic.push({
        file: entry.file,
        form: entry.form,
        reason: entry.reason,
        force_open_guard: entry.force_open_guard,
      });
    }
  }
  const derived = buildSkipRegister(synthetic);
  assert.deepEqual(derived.totals, register.totals,
    'recorded totals must be recomputable from the recorded entries');
});

test('every recorded skip site discloses a non-empty reason', () => {
  const register = readRegister();
  const blank = register.skips.filter((entry) => !entry.reason || !entry.reason.trim());
  assert.deepEqual(blank, [],
    'a skip with no reason discloses nothing; every site must name what it omits');
  for (const entry of register.skips) {
    assert.ok(Number.isInteger(entry.occurrences) && entry.occurrences > 0,
      entry.file + ' must record a positive occurrence count');
    assert.equal(typeof entry.force_open_guard, 'boolean',
      entry.file + ' must record whether a force-open guard exists');
    assert.ok(ADMITTED_FORMS.has(entry.form),
      entry.file + ' must record which omission form the site uses');
  }
});

test('live skip discovery matches the recorded register exactly', () => {
  const register = readRegister();
  const live = buildSkipRegister(discoverSkipSites());
  assert.deepEqual(live.totals, register.totals,
    'live discovery disagrees with ' + REGISTER + '; the register is a measured snapshot and must be re-derived');
  assert.deepEqual(live.skips, register.skips,
    'a skip site was added, removed, re-worded or had its force-open guard changed without updating '
    + REGISTER + '. Record the site with its reason and guard state, or delete the skip. A green npm test '
    + 'is not evidence the omitted verification ran.');
});

test('the recorded undisclosed debt never grows', () => {
  const register = readRegister();
  const live = discoverSkipSites();
  const recordedUnguarded = register.skips
    .filter((entry) => !entry.force_open_guard)
    .reduce((total, entry) => total + entry.occurrences, 0);
  const liveUnguarded = live.filter((site) => !site.force_open_guard).length;
  assert.ok(liveUnguarded <= recordedUnguarded,
    `unguarded skip sites grew from ${recordedUnguarded} recorded to ${liveUnguarded} live`);
  assert.ok(live.length <= register.totals.sites,
    `skip sites grew from ${register.totals.sites} recorded to ${live.length} live`);
  const recordedOption = register.skips
    .filter((entry) => entry.form === 'option')
    .reduce((total, entry) => total + entry.occurrences, 0);
  const liveOption = live.filter((site) => site.form === 'option').length;
  assert.ok(liveOption <= recordedOption,
    `option-form skip sites grew from ${recordedOption} recorded to ${liveOption} live`);
});
