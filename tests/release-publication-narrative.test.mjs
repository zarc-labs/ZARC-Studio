// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Release narrative reconciliation gate (PRD-105, PRD-099, PRD-287, PRD-288, PRD-295).
//
// WHY THIS EXISTS. Three live documents described the same publication state and
// disagreed with each other and with the remote: CHANGELOG.md asserted "There is no
// earlier published release" and that the releases collection was empty, while
// docs/feature-status.md named the published v1.0.0 source distribution and the
// public site denied any release was asserted. Measured on 2026-12-24 the remote
// answers once: `gh release list -R zarc-labs/ZARC-Studio` returns exactly one
// release, v1.0.0, published 2026-12-18T19:50:15Z with eight assets. Prose cannot be
// trusted to stay in agreement with a remote it does not read, so this gate makes
// `evidence/release-publication-register-2026-12-24.json` the committed authority and
// refuses any narrative that contradicts it — a check against a recorded remote
// measurement rather than against other prose.
//
// WHAT IT ALSO REFUSES. A run whose jobs were skipped must not be reported as all
// green: the published release basis cited run 50373533717 as "29 jobs, 0 non-green"
// where the measured conclusions are 27 success and 2 skipped (release-distribution
// build, public-information-site publish). The gate therefore refuses, in every live
// document it reads, any claim that the release-distribution leg runs on push, and it
// requires the dated evidence record that carries the false basis to carry a dated
// correction naming both run ids and both counts.
//
// WHAT IT DOES NOT DO. It does not call the GitHub API, so it cannot detect a
// publication that happened after the register was written; re-measuring the register
// is an owner/dispatch action and the register's own limitations[] say so. It records
// no review, approval, qualification or acceptance, and it does not publish anything:
// tagging, releasing and editing a published release body are owner-gated steps.
//
// ZARC_NARRATIVE_ROOT re-points only the NARRATIVE files, so the pre-correction text
// can be shown to fail this gate without touching the working tree. The register is
// always read from this repository: it is the authority, not a subject under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NARRATIVE_ROOT = process.env.ZARC_NARRATIVE_ROOT ? resolve(process.env.ZARC_NARRATIVE_ROOT) : ROOT;
const registerPath = 'evidence/release-publication-register-2026-12-24.json';
const register = JSON.parse(readFileSync(join(ROOT, registerPath), 'utf8'));

const read = (path) => readFileSync(join(NARRATIVE_ROOT, path), 'utf8');
const live = {
  'CHANGELOG.md': () => read('CHANGELOG.md'),
  'public-site/index.html': () => read('public-site/index.html'),
  'docs/feature-status.md': () => read('docs/feature-status.md'),
};
const published = register.publishedReleases[0];

/* Whitespace-flexible so a sentence wrapped across source lines still matches. */
function spans(text, words) {
  const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\`]/g, '\\$&')).join('\\s+'), 'gi');
  const out = [];
  for (const match of text.matchAll(pattern)) out.push({ index: match.index, text: match[0] });
  return out;
}
/* An occurrence is permitted only when it is an explicit citation of the corrected
   sentence, never when it is the live claim. A citation is introduced by the words
   "read" immediately followed by an opening quote. */
const CITATION = /read\s*["“`]/;
function assertOnlyCited(text, words, path) {
  for (const hit of spans(text, words)) {
    const before = text.slice(Math.max(0, hit.index - 24), hit.index);
    assert.ok(CITATION.test(before),
      `${path} states "${hit.text}" as a live claim; the sentence may only appear as a citation of the corrected text (introduced by: read ")`);
  }
}

test('the register is internally consistent, self-limiting and names exactly one published release', () => {
  assert.equal(register.schema, 'zarc.studio.release-publication-register/1');
  assert.match(register.provenance, /^DELEGATED_AGENT_PUBLICATION_\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(register.limitations) && register.limitations.length >= 3);
  const joined = register.limitations.join(' ');
  for (const claim of ['not an independent human review', 'NOT RUN', 'No reviewer, approver or review date'])
    assert.ok(joined.includes(claim), `the register must disclaim ${claim}`);
  assert.equal(register.publishedReleases.length, 1, 'the register must name exactly one published release');
  assert.equal(published.tag, 'v1.0.0');
  assert.equal(published.assetCount, published.assets.length);
  assert.equal(published.assets.length, 8, 'the measured asset set is eight entries');
  const zip = published.assets.find((asset) => asset.name.endsWith('-source.zip'));
  assert.ok(zip && zip.size > 3.5e7, 'the register must record the published source archive size');
  for (const field of ['tagObject', 'tagTargetCommit', 'publishedAt', 'url', 'builtByRun'])
    assert.match(String(published[field]), /\S/, `the register omits ${field}`);
  assert.equal(published.acceptance, 'NOT RUN');
  assert.equal(published.qualification, 'NOT_QUALIFIED');
  assert.equal(published.signing, 'NOT RUN');
  assert.equal(register.productVersionLine.published, false,
    'the 3.0.0/3.0.1/4.0.0 baseline line must stay recorded as untagged and unpublished');
  assert.equal(register.productVersionLine.authority, JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version,
    'the register states a baseline authority other than the package.json version');
});

test('every register run record states its measured job counts and never calls a skip green', () => {
  assert.ok(register.verificationRuns.length >= 2);
  for (const run of register.verificationRuns) {
    assert.equal(typeof run.id, 'number', 'each cited run must be identified by id');
    assert.ok(run.command.startsWith('gh run view '), `run ${run.id} cites no reproducible command`);
    const total = Object.values(run.conclusions).reduce((sum, value) => sum + value, 0);
    assert.equal(total, run.jobCount, `run ${run.id} job conclusions do not sum to its job count`);
    assert.equal(run.conclusions.success ?? 0, run.jobCount - (run.conclusions.skipped ?? 0));
    for (const name of run.skippedJobs ?? [])
      assert.match(run.conclusions.skipped > 0 ? name : '', /\S/, `run ${run.id} names a skipped job without a skipped count`);
    assert.notEqual(run.status, 'queued', 'only a completed run may be cited as a release basis');
  }
  const basis = register.verificationRuns.find((run) => run.usedAsReleaseBasis && run.basisClaimAsPublished);
  assert.ok(basis, 'the register must record the basis claim the release body published');
  assert.match(basis.basisClaimVerdict, /FALSE AS PUBLISHED/, 'the false basis must be labelled false');
  assert.deepEqual(basis.conclusions, { success: 27, skipped: 2 },
    'the measured basis run conclusions must be 27 success and 2 skipped');
  assert.match(basis.basisClaimAsPublished, /0 non-green/, 'the corrected narrative must name the claim it replaces');
  const builder = register.verificationRuns.filter((run) => run.usedAsReleaseBasis)
    .map((run) => run.id);
  assert.ok(builder.includes(50375187471),
    'the run that actually built the published assets must be named alongside the verdict run');
});

test('the CHANGELOG records the published release with its date, tag object, commit and asset set', () => {
  const changelog = live['CHANGELOG.md']();
  const facts = [
    [published.tag], [published.publishedAt], [String(published.releaseId)],
    [published.tagObject], [published.tagTargetCommit], [String(published.builtByRun)],
    ['Dated correction'], [registerPath], [register.provenance],
  ];
  for (const words of facts)
    assert.ok(spans(changelog, words).length > 0, `CHANGELOG.md omits the measured fact ${words.join(' ')}`);
  for (const asset of published.assets)
    assert.ok(changelog.includes(asset.name), `CHANGELOG.md omits the published asset ${asset.name}`);
  assert.match(changelog, /unsigned (SOURCE|source) distribution/,
    'the CHANGELOG must state the published artifact is an unsigned source distribution');
  assert.doesNotMatch(changelog, /There is no earlier published release:/,
    'the CHANGELOG may not restate the release-absence claim outside the dated correction');
  assertOnlyCited(changelog, ['There is no earlier published release'], 'CHANGELOG.md');
  assertOnlyCited(changelog, ['no release tag for this product exists'], 'CHANGELOG.md');
  assertOnlyCited(changelog, ['returns an empty collection'], 'CHANGELOG.md');
});

test('the published site names the live release, links it, and no longer denies publication', () => {
  const page = live['public-site/index.html']();
  assert.ok(/Releases/.test(page), 'the site must name the GitHub Releases surface it links');
  assert.ok(page.includes(published.url), 'the site must link the live published release');
  assert.ok(spans(page, [published.tagTargetCommit]).length > 0,
    'the site must state the commit the published release names');
  assert.match(page, /is asserted for that baseline/, 'the site must scope its no-release claim to the baseline');
  assert.match(page, /not a statement that nothing is published/,
    'the site must state that its baseline scoping is not a claim that nothing is published');
  assert.match(page, /product acceptance and independent review are NOT RUN/,
    'the site must keep the non-qualification status of the published artifact beside the link');
  assertOnlyCited(page, ['There is no earlier published release'], 'public-site/index.html');
  assertOnlyCited(page, ['no release tag or GitHub Release is asserted for it'], 'public-site/index.html');
});

test('feature-status and the site agree with the register instead of with each other', () => {
  const status = live['docs/feature-status.md']();
  for (const words of [[published.tag], [published.tagObject], [published.tagTargetCommit]])
    assert.ok(spans(status, words).length > 0,
      `docs/feature-status.md must name ${words.join(' ')} because the register records it as published`);
  for (const denial of [['no earlier published release'], ['no release tag for this product exists']]) {
    assertOnlyCited(status, denial, 'docs/feature-status.md');
    assertOnlyCited(live['public-site/index.html'](), denial, 'public-site/index.html');
  }
  // One authority: every narrative that names a published tag must name the same one.
  for (const [path, source] of Object.entries(live)) {
    const tags = [...source().matchAll(/`(v\d+\.\d+\.\d+)`/g)].map((match) => match[1]);
    for (const tag of tags)
      assert.equal(tag, published.tag, `${path} names ${tag} as a published identity; the register names only ${published.tag}`);
  }
});

test('no live document claims the release-distribution leg builds the distribution on push', () => {
  assert.equal(register.distributionLeg.callInputs.execute, false,
    'the register must record the pilot call as measured, not as desired');
  assert.equal(register.distributionLeg.measuredStateOnPush, 'skipped');
  const forbidden = [
    ['the', 'release-distribution', 'leg', 'runs', 'on', 'push'],
    ['built', 'by', 'every', 'consolidated', 'run'],
    ['distribution', 'is', 'built', 'on', 'push'],
  ];
  for (const [path, text] of Object.entries(live))
    for (const words of forbidden)
      assert.equal(spans(text(), words).length, 0,
        `${path} claims ${words.join(' ')}; the measured push run skips that leg (run ${register.verificationRuns.at(-1).id})`);
});

test('the dated release basis carries a dated correction that names both counts and both runs', () => {
  const record = readFileSync(join(ROOT, 'evidence', 'tasks', 'rel-031.txt'), 'utf8');
  const falseClaim = spans(record, ['29 jobs, 0 non-green']);
  assert.ok(falseClaim.length > 0, 'the dated 2026-12-18 record must stay as written; this gate reads it, it does not edit it');
  const start = record.search(/^Dated (addendum|correction) \S+ 2026-12-24/m);
  assert.notEqual(start, -1, 'evidence/tasks/rel-031.txt carries no dated 2026-12-24 correction section');
  const correction = record.slice(start);
  assert.match(correction, /DELEGATED_AGENT/, 'the correction must carry its provenance token');
  for (const id of [50373533717, 50375187471])
    assert.ok(correction.includes(String(id)), `the correction must name run ${id}`);
  assert.match(correction, /27[^0-9]{0,4}success/, 'the correction must state 27 success jobs');
  assert.match(correction, /2[^0-9]{0,4}skipped/, 'the correction must state 2 skipped jobs');
  assert.match(correction, /0 non-green[\s\S]{0,240}(measured false|now measured|false as a basis)/i,
    'the correction must quote the false basis and state that it is false');
  assert.doesNotMatch(correction, /29 jobs, 0 non-green, at that exact revision\.\s*$/m,
    'the correction must not repeat the published basis row as a current claim');
});
