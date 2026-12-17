// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Test-evidence auto-collection (mission §43 test evidence, W3 data platform).

   This tool closes the manual-admission gap: it runs the named test files for
   real with `node --test --test-reporter=tap`, parses the actual per-test TAP
   outcomes, admits one bounded 'test-evidence' record per test into a fresh
   W3 data store (lab/w3-data-platform.mjs), and writes the canonical store
   export to --out (or stdout when --out is omitted).

   What is real here: the outcomes are parsed from an actual test run, so the
   evidence is measured, not declared. What is not claimed: no qualification,
   no hardware validation, and no source-digest binding (that stays with the
   controlled register). A failing test file makes this tool exit non-zero.

   Usage:
     node tools/w3-evidence-collect.mjs --tests a.test.mjs,b.test.mjs [--out FILE] [--now MS] */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createDataStore, admitTestEvidence } from '../lab/w3-data-platform.mjs';

const clean = value => String(value).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 2000);

export function slugify(name, index) {
 const slug = String(name).replace(/[^A-Za-z0-9._:-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'case';
 return `t${index}-${slug}`;
}

/* Parse TAP outcome lines and summary counters from a node --test run. */
export function parseTap(stdout) {
 const results = [];
 let summary = null;
 for (const line of String(stdout).split(/\r?\n/)) {
  const match = line.match(/^\s*(not ok|ok)\s+\d+\s+-\s+(.+?)\s*$/);
  if (match) results.push({ ok: match[1] === 'ok', name: match[2], line: line.trim() });
  const counts = line.match(/^#\s+(tests|pass|fail)\s+(\d+)\s*$/);
  if (counts) summary = summary ?? {};
  if (counts) summary[counts[1]] = Number(counts[2]);
 }
 return { results, summary };
}

export function collectEvidence({ tests, nowMs = Date.now() }) {
 if (!Array.isArray(tests) || tests.length === 0) throw new Error('At least one test file is required');
 // NODE_TEST_CONTEXT is inherited when this tool runs inside a test runner;
 // the child must be a plain `node --test` process, so drop it.
 const env = { ...process.env };
 delete env.NODE_TEST_CONTEXT;
 const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
 if (run.error) throw new Error('Test run could not start: ' + run.error.message);
 const { results, summary } = parseTap(run.stdout ?? '');
 if (results.length === 0) throw new Error('No TAP outcome lines found; the test run produced no parsable output');
 const store = createDataStore();
 let order = 0;
 for (const result of results) {
  admitTestEvidence(store, {
   id: `ev-${order}`,
   testId: slugify(result.name, order),
   result: result.ok ? 'pass' : 'fail',
   evidence: clean('node --test TAP: ' + result.line),
   recordedAtMs: nowMs + order,
   tags: ['node-test'],
   source: 'tools/w3-evidence-collect.mjs (node --test TAP)',
  });
  order++;
 }
 if (summary && Number.isSafeInteger(summary.tests)) {
  store.put('engineering-fact', {
   id: 'run-summary',
   recordedAtMs: nowMs + order,
   tags: ['node-test', 'summary'],
   data: {
    measured: true,
    statement: clean(`node --test reported tests=${summary.tests ?? '?'} pass=${summary.pass ?? '?'} fail=${summary.fail ?? '?'} across ${tests.join(', ')}`),
   },
   provenance: { source: 'tools/w3-evidence-collect.mjs (node --test summary)', derivedFrom: [] },
  });
 }
 return { store, exitCode: run.status ?? 1, summary };
}

function main(argv) {
 let tests = null, out = null, nowMs = Date.now();
 for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--tests' && argv[i + 1]) tests = argv[++i].split(',').map(entry => entry.trim()).filter(Boolean);
  else if (argv[i] === '--out' && argv[i + 1]) out = argv[++i];
  else if (argv[i] === '--now' && argv[i + 1]) nowMs = Number(argv[++i]);
  else throw new Error('Unsupported argument: ' + argv[i]);
 }
 const { store, exitCode } = collectEvidence({ tests, nowMs });
 const text = store.exportText();
 if (out) { writeFileSync(out, text); console.log(`Wrote ${store.count()} evidence records to ${out}`); }
 else console.log(text);
 return exitCode;
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replaceAll('\\', '/')).href) {
 process.exitCode = main(process.argv.slice(2));
}