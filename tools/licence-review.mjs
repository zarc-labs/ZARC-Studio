/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// QA-008 — Licensing review execution (owner decision wave 2026-12-17).
//
// Executes the actual licensing review: the committed-lockfile dependency scan
// through tools/licence.mjs plus the published-document currency check, and
// records the result as a review artefact. INTERNAL MECHANICAL REVIEW ONLY:
// no legal determination is made, no legal owner is engaged, and the artefact
// says so. A second run with the same inputs reproduces the same bytes because
// the artefact carries no clock value.
//
// Usage:
//   node tools/licence-review.mjs          run the review, print the summary
//   node tools/licence-review.mjs --write  (re)write the review artefact
//   node tools/licence-review.mjs --check  the committed artefact must match a fresh run
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inventory,renderDocument,measurePnpm,output as licencesDocument} from './licence.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const REVIEW_SCHEMA = 'zarc-studio.licence-review/1';
export const REVIEW_ARTEFACT = path.join(root, 'evidence', 'licensing-review-2026-12-17.json');

export function runLicensingReview() {
  const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const entries = inventory(lock);
  // The published document's measurements are assembled in one place (renderDocument in
  // tools/licence.mjs). This caller must not re-derive them: when the pnpm inventory became part of
  // docs/licences.md, a second hand-written argument list silently reported a current document stale.
  const pnpm = measurePnpm();
  const markdown = renderDocument(entries, {lock, pnpm});
  const documentCurrent = existsSync(licencesDocument) && readFileSync(licencesDocument, 'utf8') === markdown;
  const review = entries.filter(entry => entry.verdict !== 'permitted');
  const scripts = entries.filter(entry => entry.installScript);
  const findings = [
    `${entries.length} locked dependencies scanned; ${review.length} require licence review under the admitted policy.`,
    documentCurrent
      ? 'docs/licences.md matches a fresh inventory run.'
      : 'docs/licences.md is stale or missing; run node tools/licence.mjs.',
    scripts.length
      ? `Install scripts recorded for ${scripts.map(entry => entry.name).join(', ')}; the npm ci --ignore-scripts policy means none runs.`
      : 'No install scripts are recorded in the lockfile.',
    'Native and binary packages are not recorded in the lockfile; the inventory is a scope qualification, not an approval.',
    // The published document now enumerates the application's pnpm graph too. A reader of this artefact
    // must not carry "1 package scanned" across that surface: the scan does not reach it, and the
    // count comes from the measurement so it cannot go stale beside the document it describes.
    pnpm.measured
      ? `${pnpm.entries.length} packages under ${pnpm.source} are enumerated in docs/licences.md with the licence UNRECORDED; this mechanical scan covers the npm inventory only and reaches no verdict on them.`
      : `The pnpm inventory under v0-workbench/ was NOT MEASURED (${pnpm.reason}); docs/licences.md states that refusal and no licence verdict is implied for those packages.`,
    'This review is a mechanical licence-expression check executed by repository tooling. It is not a legal determination and no legal owner has reviewed the inventory.'
  ];
  return {
    schema: REVIEW_SCHEMA,
    reviewClass: 'INTERNAL-MECHANICAL',
    legalDetermination: false,
    legalOwnerEngaged: false,
    note: 'Executed under the 2026-12-17 owner-decision wave. Honest findings only; nothing here approves a licence or assigns a legal owner.',
    lockfileVersion: lock.lockfileVersion ?? null,
    summary: {
      packages: entries.length,
      direct: entries.filter(entry => entry.scope === 'direct').length,
      transitive: entries.filter(entry => entry.scope === 'transitive').length,
      requiringReview: review.length,
      installScriptsRecorded: scripts.length,
      // `packages` is the npm scan scope, stated next to the surface the scan does not reach so the
      // two numbers cannot be read as one inventory.
      pnpmEnumerated: pnpm.measured ? pnpm.entries.length : null,
      pnpmLicencesMeasured: false,
      publishedDocumentCurrent: documentCurrent
    },
    entries: entries.map(entry => ({
      name: entry.name,
      version: entry.version,
      licence: entry.licence,
      verdict: entry.verdict,
      scope: entry.scope,
      selected: entry.selected,
      installScript: entry.installScript
    })),
    findings
  };
}

export function reviewBytes() {
  return JSON.stringify(runLicensingReview(), null, 1) + '\n';
}

function main(argv) {
  const write = argv.includes('--write');
  const check = argv.includes('--check');
  if (write) {
    mkdirSync(path.dirname(REVIEW_ARTEFACT), { recursive: true });
    writeFileSync(REVIEW_ARTEFACT, reviewBytes());
    console.log(`wrote ${path.relative(root, REVIEW_ARTEFACT)}`);
    return;
  }
  const review = runLicensingReview();
  if (check) {
    const current = existsSync(REVIEW_ARTEFACT) ? readFileSync(REVIEW_ARTEFACT, 'utf8') : '';
    if (current !== reviewBytes()) throw Error('the committed licensing review artefact is stale; run node tools/licence-review.mjs --write');
    console.log('the committed licensing review artefact matches a fresh run');
    return;
  }
  console.log(JSON.stringify(review.summary, null, 1));
  for (const finding of review.findings) console.log('- ' + finding);
  if (review.summary.requiringReview > 0 || !review.summary.publishedDocumentCurrent) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}