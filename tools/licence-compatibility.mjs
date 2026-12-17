/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// LIC-003 — Validate license compatibility (owner decision wave 2026-12-17).
//
// Executable SPDX-style compatibility validation across the committed
// dependency set, reusing the admitted expression policy in
// tools/licence-policy.mjs and the lockfile inventory in tools/licence.mjs.
// The project licence is Apache-2.0 (root LICENSE); a dependency expression is
// reported compatible only when the admitted policy admits it, and everything
// else — copyleft, unknown, malformed — is reported as incompatible-pending-
// review with its stated reason.
//
// Honest boundary: this is a mechanical compatibility check executed by
// repository tooling. It is not a legal determination, no legal owner has been
// engaged, and the report says exactly that.
//
// Usage:
//   node tools/licence-compatibility.mjs          run the validation, print the summary
//   node tools/licence-compatibility.mjs --write  (re)write the compatibility report
//   node tools/licence-compatibility.mjs --check  the committed report must match a fresh run
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inventory} from './licence.mjs';
import {evaluateLicenceExpression} from './licence-policy.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const COMPATIBILITY_SCHEMA = 'zarc-studio.licence-compatibility/1';
export const REPORT_ARTEFACT = path.join(root, 'evidence', 'license-compatibility-report.json');
export const PROJECT_LICENCE = 'Apache-2.0';

export function validateCompatibility() {
  const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const entries = inventory(lock);
  const results = entries.map(entry => {
    const evaluated = evaluateLicenceExpression(entry.licence);
    const compatible = evaluated.verdict === 'permitted';
    return {
      name: entry.name,
      version: entry.version,
      scope: entry.scope,
      licence: entry.licence,
      compatibilityClass: compatible ? 'compatible' : 'incompatible-pending-review',
      basis: evaluated.reason,
      selected: evaluated.selected
    };
  });
  const incompatible = results.filter(result => result.compatibilityClass !== 'compatible');
  return {
    schema: COMPATIBILITY_SCHEMA,
    reviewClass: 'INTERNAL-MECHANICAL',
    legalDetermination: false,
    legalOwnerEngaged: false,
    note: 'Executed under the 2026-12-17 owner-decision wave. Mechanical SPDX expression validation only; not a legal determination and not an approval.',
    projectLicence: PROJECT_LICENCE,
    lockfileVersion: lock.lockfileVersion ?? null,
    summary: {
      packages: results.length,
      compatible: results.length - incompatible.length,
      incompatiblePendingReview: incompatible.length
    },
    results,
    findings: [
      `${results.length} locked dependencies checked against the admitted SPDX expression policy for a ${PROJECT_LICENCE} project.`,
      incompatible.length
        ? `${incompatible.length} dependency(ies) are incompatible-pending-review: ` + incompatible.map(result => result.name + ' ' + result.licence).join(', ')
        : 'every locked dependency expression is admitted by the policy; no copyleft or unknown expression is present.',
      'A second run with the same lockfile reproduces this report byte for byte.',
      'License compatibility as a legal determination remains open until a legal owner reviews the inventory.'
    ]
  };
}

export function reportBytes() {
  return JSON.stringify(validateCompatibility(), null, 1) + '\n';
}

function main(argv) {
  if (argv.includes('--write')) {
    mkdirSync(path.dirname(REPORT_ARTEFACT), { recursive: true });
    writeFileSync(REPORT_ARTEFACT, reportBytes());
    console.log(`wrote ${path.relative(root, REPORT_ARTEFACT)}`);
    return;
  }
  const report = validateCompatibility();
  if (argv.includes('--check')) {
    const current = existsSync(REPORT_ARTEFACT) ? readFileSync(REPORT_ARTEFACT, 'utf8') : '';
    if (current !== reportBytes()) throw Error('the committed compatibility report is stale; run node tools/licence-compatibility.mjs --write');
    console.log('the committed compatibility report matches a fresh run');
    return;
  }
  console.log(JSON.stringify(report.summary, null, 1));
  for (const finding of report.findings) console.log('- ' + finding);
  if (report.summary.incompatiblePendingReview > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}