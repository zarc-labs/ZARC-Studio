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
// document it reads, any claim that a run is all green when its own job list shows a
// skip, and it requires the dated evidence record that carries the false basis to carry
// a dated correction naming both run ids and both counts. The distribution-leg half of
// that refusal has since reversed direction — see the two distribution tests below:
// 43d4199f9 made the leg execute on push, so an unscoped claim that it is skipped is
// now the false statement, while a claim that a green leg publishes anything is still.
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

/* The tag identities a narrative may name, read out of the register rather than written here: every
   published release, the product baseline tag, and the tag refs the register measured on the remote.
   Written 2026-12-24 as "the published release, plus the product baseline only while the register says
   that baseline is tagged"; on 2026-12-31 the owner published a second Release, `v6.0.1`, so a set built
   from `publishedReleases[0]` alone would refuse the true sentence "the `v6.0.1` release names…". The
   authority under enforcement is unchanged — the register is the admissible set — and it is now read in
   full instead of at its head, so a tag nobody measured is still refused by the bounded case below. */
const publishedReleases = register.publishedReleases;
const publishedTags = new Set(publishedReleases.map((each) => each.tag));
const recordedTags = new Set(publishedTags);
if (register.productVersionLine.tagged && register.productVersionLine.tag)
  recordedTags.add(register.productVersionLine.tag);
for (const tag of register.tag_namespace_2026_12_31?.release_tags ?? []) recordedTags.add(tag);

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

test('the register is internally consistent, self-limiting and names its published releases', () => {
  assert.equal(register.schema, 'zarc.studio.release-publication-register/1');
  assert.match(register.provenance, /^DELEGATED_AGENT_PUBLICATION_\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(register.limitations) && register.limitations.length >= 3);
  const joined = register.limitations.join(' ');
  for (const claim of ['not an independent human review', 'NOT RUN', 'No reviewer, approver or review date'])
    assert.ok(joined.includes(claim), `the register must disclaim ${claim}`);
  /* Was `assert.equal(publishedReleases.length, 1)` — a count of the estate written into the gate. On
     2026-12-31 the owner published `v6.0.1` beside `v1.0.0`, so the literal went false while nothing about
     the rule did. The rule is that the set is non-empty and that every entry is a complete publication
     record; the per-entry invariants below are what the single-entry pin was actually protecting. */
  assert.ok(publishedReleases.length >= 1, 'the register must name at least one published release');
  assert.equal(new Set(publishedReleases.map((each) => each.tag)).size, publishedReleases.length,
    'a tag identity may not be recorded as published twice');
  for (const release of publishedReleases) {
    assert.match(release.tag, /^v\d+\.\d+\.\d+$/, 'each published release must name a tag');
    assert.equal(release.draft, false, `release ${release.tag} must be recorded as not a draft`);
    assert.equal(release.prerelease, false, `release ${release.tag} must be recorded as not a prerelease`);
    assert.equal(release.assetCount, release.assets.length, `${release.tag} asset count disagrees with its list`);
    assert.ok(release.assetCount >= 1, `${release.tag} records an empty asset set`);
    for (const field of ['tagObject', 'tagTargetCommit', 'publishedAt', 'url', 'builtByRun', 'releaseId'])
      assert.match(String(release[field]), /\S/, `the register omits ${release[field]} for ${release.tag}`);
    assert.equal(release.acceptance, 'NOT RUN', `${release.tag} must not record acceptance`);
    assert.equal(release.qualification, 'NOT_QUALIFIED', `${release.tag} must not record qualification`);
    assert.equal(release.signing, 'NOT RUN', `${release.tag} must not record a signature`);
    assert.ok(release.assets.some((asset) => asset.name.endsWith('-source.zip')),
      `${release.tag} must carry the source archive it published`);
  }
  assert.equal(published.tag, 'v1.0.0');
  assert.equal(published.assetCount, published.assets.length);
  assert.equal(published.assets.length, 8, 'the measured v1.0.0 asset set is eight entries');
  const zip = published.assets.find((asset) => asset.name.endsWith('-source.zip'));
  assert.ok(zip && zip.size > 3.5e7, 'the register must record the published source archive size');
  for (const field of ['tagObject', 'tagTargetCommit', 'publishedAt', 'url', 'builtByRun'])
    assert.match(String(published[field]), /\S/, `the register omits ${field}`);
  assert.equal(published.acceptance, 'NOT RUN');
  assert.equal(published.qualification, 'NOT_QUALIFIED');
  assert.equal(published.signing, 'NOT RUN');
  /* Was `assert.equal(productVersionLine.published, false)`. The publication state is a fact about the
     remote, not a standing prohibition: it must equal whether the register lists a Release for the tag the
     product baseline actually carries, and the register keeps the pre-2026-12-31 reading as a dated sibling. */
  const authorityTagged = register.productVersionLine.tagged === true;
  assert.equal(register.productVersionLine.published, authorityTagged && publishedTags.has(register.productVersionLine.tag),
    'the product baseline may be recorded published only if a release entry names its tag');
  assert.equal(register.productVersionLine.currentAuthorityTagged,
    register.tag_namespace_2026_12_31.release_tags.includes(register.productVersionLine.tag),
    'the current-authority tag state must agree with the measured tag namespace');
  assert.equal(register.productVersionLine.githubReleaseForThisTag,
    register.productVersionLine.published,
    'a baseline may not be recorded as having a Release for its tag while recorded unpublished');
  assert.equal(register.productVersionLine.publication_prior_state_2026_12_24_to_2026_12_30
    ["asRecorded2026-12-24_through_2026-12-30"].published, false,
    'the register must keep the reading it replaced instead of overwriting it');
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
  // Every tag a narrative names must be an identity the register actually records, and the register
  // must keep exactly one of them published. Expressed before 2026-12-29 as "equals published.tag":
  // the owner then tagged the product baseline, so a second identity exists whose state is
  // tagged-but-unpublished. The authority under enforcement is the register, not a literal tag name;
  // the bounded case in the next test shows an unrecorded identity is still refused.
  for (const [path, source] of Object.entries(live)) {
    const tags = [...source().matchAll(/`(v\d+\.\d+\.\d+)`/g)].map((match) => match[1]);
    for (const tag of tags)
      assert.ok(recordedTags.has(tag),
        `${path} names ${tag} as a release identity; the register records only ${[...recordedTags].join(', ')}`);
  }
});

test('the admitted tag set is the register, so widening it cannot admit an unrecorded identity', () => {
  const names = (text) => [...text.matchAll(/`(v\d+\.\d+\.\d+)`/g)].map((match) => match[1]);
  const refused = (text) => names(text).filter((tag) => !recordedTags.has(tag));
  // Every identity the remote actually carries is admitted, which is the part that moved on 2026-12-29
  // (the baseline tag) and again on 2026-12-31 (the published 6.0.1 Release).
  assert.deepEqual(refused('the `v1.0.0` release and the `v6.0.0` tag and the `v6.0.1` release'), [],
    'the register records all three identities, so a narrative naming any of them must not be refused');
  // An identity the register does not record is still refused: the guard is the register, not a count.
  assert.deepEqual(refused('the `v9.9.9` release'), ['v9.9.9'],
    'a narrative may not introduce a release identity the register does not carry');
  // The admissible set is exactly what the register measured on the remote, no wider.
  assert.deepEqual([...recordedTags].sort(),
    [...new Set([...register.tag_namespace_2026_12_31.release_tags,
      ...publishedReleases.map((each) => each.tag)])].sort(),
    'the narrative may name only tags the register measured, plus published releases it records');
  assert.equal(recordedTags.size, register.tag_namespace_2026_12_31.release_tags.length,
    'every recorded tag must be a ref the register measured on the remote');
  // Each published identity is distinct and the product baseline is one of them now, so the published
  // flag is a derived agreement rather than a literal: a Release that does not name the baseline tag
  // would make `productVersionLine.published` false again.
  assert.ok(publishedTags.has(register.productVersionLine.tag) === register.productVersionLine.published,
    'the baseline publication flag must follow the release set');
});

/* THE DISTRIBUTION LEG, IN BOTH DIRECTIONS. Written 2026-12-24 against a pilot that admitted
   `release-distribution` with `execute: false`. Commit 43d4199f9 (X2-013, 2026-12-25) made that leg
   execute on every consolidated push run, which left this test asserting a skip the required verdict
   no longer produces and refusing the exact sentences that had become true — so it enforced the stale
   reading into every document it governs. Asserting the literal `false` pinned a date, not a rule.
   The rule is now derived from the thing it describes: the recorded call inputs must equal the
   admission in the workflow file, and the recorded push state must equal the state the cited run's own
   job list shows. The publication refusals are kept, and the now-false reverse claims are refused in
   the same shape — each may stand only inside a bullet carrying a dated supersede marker, which is how
   the changelog entry this replaces survives as history without being permitted as a current claim. */
const pilotFile = '.github/workflows/main-verification-pilot.yml';
const LEG_JOB = 'release-distribution / build';
const SUPERSEDED = /\*\((?:Superseded|Corrected|Scoped)\b[\s\S]{0,60}2026-\d{2}-\d{2}/;
/* Backtick-tolerant sentence matching. These documents wrap identifiers in `code`, so the claim reads
   "calls `release-distribution.yml` with `execute: false`" and a whitespace-only join never sees it —
   a refusal written that way tests nothing. Used only by the distribution-leg refusals below; the
   citation rule above keeps its stricter whitespace join. */
function spansQ(text, words) {
  const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s`]+'), 'gi');
  const out = [];
  for (const match of text.matchAll(pattern)) out.push({ index: match.index, text: match[0] });
  return out;
}
/* An occurrence is permitted only where the bullet that carries it also carries a dated supersede
   marker AFTER the claim — a correction has to follow the sentence it corrects, so a false line
   cannot borrow a marker that sits earlier in the same list item. */
function assertSuperseded(text, words, path) {
  for (const hit of spansQ(text, words)) {
    const end = text.indexOf('\n\n', hit.index);
    const tail = text.slice(hit.index, end === -1 ? text.length : end);
    assert.ok(SUPERSEDED.test(tail),
      `${path} states "${hit.text}" as a live claim; it is false since 43d4199f9 and may only appear where a dated "(Superseded/Corrected <date>)" marker follows it in the same bullet`);
  }
}

test('the register records the distribution leg as the workflow admits it and as the cited run ran it', () => {
  const pilot = readFileSync(join(ROOT, pilotFile), 'utf8');
  const admitted = pilot.match(/^ {2}release-distribution:\n[\s\S]{0,200}?^ {6}execute: (true|false)$/m);
  assert.ok(admitted, `${pilotFile} must declare a release-distribution call with an execute input for this gate to read`);
  assert.equal(register.distributionLeg.callInputs.execute, admitted[1] === 'true',
    `the register records execute:${register.distributionLeg.callInputs.execute} while the pilot admits execute:${admitted[1]}`);
  const run = register.verificationRuns.find((each) => each.id === register.distributionLeg.measuredByRun);
  assert.ok(run, 'the leg must cite a run this register measures');
  assert.equal(run.workflow, 'Consolidated main verification', 'the leg state must be measured on the required pilot');
  assert.equal(run.status, 'completed', 'only a completed run may establish the leg state');
  assert.equal(run.conclusion, 'success', 'the cited run must have concluded, not merely finished');
  const observed = (run.skippedJobs ?? []).includes(LEG_JOB) ? 'skipped' : 'success';
  assert.equal(register.distributionLeg.measuredStateOnPush, observed,
    `the leg is recorded ${register.distributionLeg.measuredStateOnPush} but run ${run.id} lists ${LEG_JOB} as ${observed}`);
  // A record that changes keeps its prior reading beside the change instead of losing it.
  // Bracket access: the key name carries the date it describes, so it is not a JS identifier.
  const prior = register.distributionLeg['asRecorded2026-12-24'];
  assert.ok(prior && prior.callInputs, 'the leg record must keep the dated 2026-12-24 reading it replaces');
  assert.equal(prior.callInputs.execute, false, 'the 2026-12-24 reading must survive unchanged');
  assert.equal(prior.measuredStateOnPush, 'skipped');
  assert.ok((register.verificationRuns.find((each) => each.id === prior.basisRun).skippedJobs ?? []).includes(LEG_JOB),
    'the preserved reading must stay bound to the run that measured it');
  assert.match(prior.note, /43d4199f9|X2-013/, 'the preserved reading must name what superseded it');
  // Building a distribution publishes nothing; the record must keep saying so in these words.
  const notClaimed = register.distributionLeg.notClaimed;
  for (const kept of ['contents: read', 'run-scoped artifacts only', 'not a release authorization',
    'not independent review', 'not acceptance and not qualification'])
    assert.ok(notClaimed.includes(kept), `the leg record must keep the disclaimer ${kept}`);
});

test('no live document claims the distribution leg is skipped on push, or that a green leg publishes', () => {
  const noLongerTrue = [
    ['calls', 'release-distribution.yml', 'with', 'execute:', 'false'],
    ['never', 'builds', 'or', 'publishes', 'a', 'distribution'],
    ['the', 'call', 'reports', 'skipped'],
    ['still', 'built', 'and', 'reproduced', 'only'],
    ['the', 'release-distribution', 'leg', 'is', 'still', 'skipped'],
    ['distribution', 'is', 'not', 'built', 'on', 'push'],
  ];
  const publishes = [
    ['the', 'leg', 'publishes', 'the', 'distribution'],
    ['distribution', 'is', 'published', 'by', 'every'],
    ['green', 'distribution', 'leg', 'authorizes'],
    ['release', 'authorization', 'is', 'granted', 'by', 'the', 'leg'],
  ];
  for (const [path, text] of Object.entries(live)) {
    for (const words of noLongerTrue) assertSuperseded(text(), words, path);
    for (const words of publishes) assert.equal(spansQ(text(), words).length, 0,
      `${path} claims ${words.join(' ')}; release-distribution.yml declares permissions: contents: read and uploads run-scoped artifacts only`);
  }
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
