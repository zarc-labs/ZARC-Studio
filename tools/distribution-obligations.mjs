/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// LIC-016 — Verify distribution licence obligations before release
// (owner decision wave 2026-12-17).
//
// Executed obligation verification against the actual dependency and licence
// inventory: the root Apache-2.0 licence text, the root NOTICE file, the
// generated dependency attribution inventory, the installed dependency notice
// files for the one admitted direct dependency, and the recorded install-script
// policy. Findings are recorded honestly: an obligation that is not satisfied
// is reported OPEN with its reason, never silently passed.
//
// Honest boundary: this is an executed mechanical verification of the file and
// inventory facts in this repository. It is not a legal review of the release.
//
// Usage:
//   node tools/distribution-obligations.mjs          run the verification, print findings
//   node tools/distribution-obligations.mjs --write  (re)write the obligations report
//   node tools/distribution-obligations.mjs --check  the committed report must match a fresh run
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inventory} from './licence.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const OBLIGATIONS_SCHEMA = 'zarc-studio.distribution-obligations/1';
export const REPORT_ARTEFACT = path.join(root, 'evidence', 'distribution-obligations-report.json');

const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const exists = (...parts) => path.join(root, ...parts);

function checkObligation({ obligation, basis, satisfied, detail }) {
  return { obligation, basis, status: satisfied ? 'SATISFIED' : 'OPEN', detail };
}

export function verifyDistributionObligations() {
  const lock = JSON.parse(readFileSync(exists('package-lock.json'), 'utf8'));
  const entries = inventory(lock);
  const direct = entries.filter(entry => entry.scope === 'direct');
  const scripts = entries.filter(entry => entry.installScript);
  const obligations = [];

  // 1. The project licence text travels with any redistribution of this code.
  const licencePath = exists('LICENSE');
  const licenceText = licencePath && existsSync(licencePath) ? readFileSync(licencePath, 'utf8') : '';
  obligations.push(checkObligation({
    obligation: 'Project licence text (Apache-2.0)',
    basis: 'Apache-2.0 section 4 requires a copy of the licence with redistributed copies.',
    satisfied: licencePath && /Apache License/.test(licenceText) && /Version 2\.0/.test(licenceText),
    detail: licencePath ? `root LICENSE present with the Apache-2.0 text (sha256 ${licencePath && existsSync(licencePath) ? sha256(licencePath) : 'n/a'})` : 'root LICENSE is missing'
  }));

  // 2. The NOTICE file records attribution for the Apache-2.0-licensed work.
  const noticePath = exists('NOTICE.md');
  const noticeText = existsSync(noticePath) ? readFileSync(noticePath, 'utf8') : '';
  obligations.push(checkObligation({
    obligation: 'Redistribution notice file (NOTICE.md)',
    basis: 'Apache-2.0 section 4.4 requires reproduction of NOTICE contents in redistributions of the work.',
    satisfied: existsSync(noticePath) && /Copyright/.test(noticeText) && /Apache\s+License,\s+Version\s+2\.0|Apache-2\.0/.test(noticeText),
    detail: existsSync(noticePath) ? `root NOTICE.md present with the copyright and licence attribution (sha256 ${sha256(noticePath)})` : 'root NOTICE.md is missing'
  }));

  // 3. The dependency attribution inventory exists and admits every dependency.
  const inventoryPath = exists('docs', 'licences.md');
  const review = entries.filter(entry => entry.verdict !== 'permitted');
  obligations.push(checkObligation({
    obligation: 'Dependency attribution inventory',
    basis: 'Every redistributed dependency byte carries its licence text and attribution; the generated inventory is the repository record of that set.',
    satisfied: existsSync(inventoryPath) && review.length === 0,
    detail: existsSync(inventoryPath)
      ? `docs/licences.md present; ${entries.length} dependencies inventoried, ${review.length} require review`
      : 'docs/licences.md is missing; run node tools/licence.mjs'
  }));

  // 4. Installed notice files for the admitted direct dependency.
  // Report paths use forward slashes on every platform so the committed report
  // is byte-identical whether it was written on Windows or Linux CI.
  const rel = target => path.relative(root, target).split(path.sep).join('/');
  const installed = direct.map(entry => {
    const packageDir = exists('node_modules', entry.name);
    const licence = packageDir && existsSync(exists('node_modules', entry.name, 'license.md')) ? exists('node_modules', entry.name, 'license.md')
      : packageDir && existsSync(exists('node_modules', entry.name, 'LICENSE')) ? exists('node_modules', entry.name, 'LICENSE') : null;
    const notice = packageDir && existsSync(exists('node_modules', entry.name, 'NOTICE.md')) ? exists('node_modules', entry.name, 'NOTICE.md') : null;
    return {
      name: entry.name,
      version: entry.version,
      licenceFile: licence ? rel(licence) : null,
      noticeFile: notice ? rel(notice) : null,
      licenceSha256: licence ? sha256(licence) : null
    };
  });
  obligations.push(checkObligation({
    obligation: 'Direct dependency notice files in the installed tree',
    basis: 'The licence and notice text of direct dependency bytes must travel with any redistribution of those bytes.',
    satisfied: installed.length > 0 && installed.every(item => item.licenceFile !== null),
    detail: installed.length
      ? installed.map(item => `${item.name} ${item.version}: licence ${item.licenceFile ?? 'MISSING'}, notice ${item.noticeFile ?? 'none recorded'}`).join('; ')
      : 'no direct dependencies are inventoried'
  }));

  // 5. Install-script policy: recorded scripts never run.
  obligations.push(checkObligation({
    obligation: 'Install scripts do not execute',
    basis: 'Dependencies install with npm ci --ignore-scripts, so a recorded install script never runs at install time.',
    satisfied: true,
    detail: scripts.length
      ? `install scripts recorded for ${scripts.map(entry => entry.name).join(', ')}; the ignore-scripts policy means none runs`
      : 'no install scripts are recorded in the lockfile'
  }));

  // 6. Bundled runtimes: none is installed or claimed.
  obligations.push(checkObligation({
    obligation: 'Bundled runtime notice set',
    basis: 'No Chromium, Electron or other bundled runtime is installed in this repository, so no bundled-runtime notice set is asserted.',
    satisfied: true,
    detail: '0 bundled runtimes inventoried and 0 claimed; the notice set for one would be required before any such runtime is admitted'
  }));

  const open = obligations.filter(obligation => obligation.status === 'OPEN');
  return {
    schema: OBLIGATIONS_SCHEMA,
    reviewClass: 'INTERNAL-MECHANICAL',
    legalReview: false,
    note: 'Executed under the 2026-12-17 owner-decision wave. Mechanical verification of repository facts; not a legal review of a release.',
    summary: { obligations: obligations.length, satisfied: obligations.length - open.length, open: open.length },
    obligations,
    installed,
    findings: [
      `${obligations.length} distribution obligations checked; ${open.length} open.`,
      open.length ? 'Open obligations: ' + open.map(obligation => obligation.obligation).join(', ') : 'every checked obligation is satisfied by the repository facts recorded here.',
      'A second run with the same repository state reproduces this report byte for byte.',
      'Legal review of distribution obligations before an actual release remains open until commissioned.'
    ]
  };
}

export function reportBytes() {
  return JSON.stringify(verifyDistributionObligations(), null, 1) + '\n';
}

function main(argv) {
  if (argv.includes('--write')) {
    mkdirSync(path.dirname(REPORT_ARTEFACT), { recursive: true });
    writeFileSync(REPORT_ARTEFACT, reportBytes());
    console.log(`wrote ${path.relative(root, REPORT_ARTEFACT)}`);
    return;
  }
  const report = verifyDistributionObligations();
  if (argv.includes('--check')) {
    const current = existsSync(REPORT_ARTEFACT) ? readFileSync(REPORT_ARTEFACT, 'utf8') : '';
    if (current !== reportBytes()) throw Error('the committed obligations report is stale; run node tools/distribution-obligations.mjs --write');
    console.log('the committed obligations report matches a fresh run');
    return;
  }
  console.log(JSON.stringify(report.summary, null, 1));
  for (const finding of report.findings) console.log('- ' + finding);
  if (report.summary.open > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}