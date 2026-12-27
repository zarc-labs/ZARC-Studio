/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF 2.0.0 campaign: Studio-side stale-reference register gates.
//
// The register answers, per tracked file, whether Studio still names an OAIF revision or a
// top-level root the frozen candidate does not carry, and what the disposition is. These tests
// keep it from degenerating into the failure modes this campaign actually hit: a tally that
// reads zero because it aggregates the wrong field, a scope narrowed by silent exclusion, and
// a matcher whose regular expression never fires so every row comes back empty and looks clean.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const TOOL='tools/oaif200-stale-reference-scan.mjs';
const REGISTER='docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json';

const json=relative=>JSON.parse(readFileSync(resolve(ROOT,relative),'utf8'));
const read=relative=>readFileSync(resolve(ROOT,relative),'utf8');
const register=()=>json(REGISTER);
const rowFor=path=>{
 const row=register().rows.find(entry=>entry.path===path);
 assert.ok(row,'no register row for '+path);
 return row;
};
const trackedPaths=()=>new Set(execFileSync('git',['-C',ROOT,'ls-files'],{encoding:'utf8'}).split('\n').filter(Boolean));

// Reading the module must not run it. The tool carries a CLI tail, and an unguarded top-level
// block prints the whole register on import, which makes any future test that imports build()
// unreadable and, worse, hides an error behind a successful import.
await test('the scan tool exposes build without executing its command line',async()=>{
 const module=await import('../tools/oaif200-stale-reference-scan.mjs');
 assert.deepEqual(Object.keys(module).sort(),['build','classify']);
 assert.equal(typeof module.build,'function');
 assert.equal(typeof module.classify,'function');
});

test('the register is current and the check gate passes',()=>{
 const run=spawnSync(process.execPath,[resolve(ROOT,TOOL),'--check'],{cwd:ROOT,encoding:'utf8'});
 assert.equal(run.status,0,run.stdout+run.stderr);
 const found=/register current: (\d+) rows, 0 unclassified/.exec(run.stdout);
 assert.ok(found,'unexpected --check output: '+run.stdout);
 assert.equal(Number(found[1]),register().rows.length,'the gate counted a different number of rows than the register carries');
 assert.ok(Number(found[1])>0,'a zero-row register is not a clean sweep');
});

test('every row is a tracked path inside the declared sweep scope',()=>{
 const doc=register();
 const tracked=trackedPaths();
 for(const row of doc.rows)assert.ok(tracked.has(row.path),row.path+' is not tracked but was reported as swept');
 for(const entry of doc.sweep_scope.not_swept)assert.ok(entry.pattern&&entry.reason,'an exclusion must state why: '+JSON.stringify(entry));
 for(const row of doc.rows){
  assert.ok(!doc.sweep_scope.not_swept.some(entry=>row.path.startsWith(entry.pattern)),
   row.path+' lies under a declared exclusion yet still produced a row');
 }
 // The scope numbers must be arithmetically consistent with the tree, not asserted.
 const swept=doc.sweep_scope;
 assert.equal(swept.tracked_paths_total,tracked.size,'tracked_paths_total disagrees with git ls-files');
 const excluded=[...tracked].filter(path=>swept.not_swept.some(entry=>path.startsWith(entry.pattern))).length;
 assert.equal(swept.tracked_paths_swept,swept.tracked_paths_total-excluded,'tracked_paths_swept does not follow from the declared exclusions');
 assert.ok(swept.tracked_paths_swept>2000,'the sweep shrank to '+swept.tracked_paths_swept+' paths');
});

test('the disposition tally is a measurement over the rows, not a constant zero',()=>{
 const doc=register();
 const sum=Object.values(doc.counts).reduce((a,b)=>a+b,0);
 assert.equal(sum,doc.rows.length,'counts sums to '+sum+' against '+doc.rows.length+' rows');
 assert.equal(doc.counts.UNCLASSIFIED,0,'unclassified rows must be adjudicated, not reported past');
 assert.deepEqual(Object.keys(doc.counts),doc.disposition_vocabulary,'the tally keys and the vocabulary diverged');
 for(const row of doc.rows){
  assert.ok(doc.disposition_vocabulary.includes(row.disposition.disposition),row.path+' has an unknown disposition');
  assert.ok(row.disposition.reason&&row.disposition.reason.length>20,row.path+' carries a disposition without a reason');
  assert.ok(['rule','explicit adjudication','none'].includes(row.disposition.basis),row.path+' basis is '+row.disposition.basis);
 }
 // Each class must be reachable: a classifier whose rules never fire is a defect, not a result.
 for(const disposition of ['MIGRATED_CANDIDATE','PRESERVE_AUTHORIZED_PATH','BLOCKED_PENDING_APPROVAL','HISTORICAL_IMMUTABLE']){
  assert.ok(doc.counts[disposition]>0,'no row classifies as '+disposition);
 }
});

test('the sweep finds the references this campaign proved exist',()=>{
 /* Positive control. Every matcher regression so far produced an empty column that read as
    "no findings". These rows are known-true from the E03 addendum and the pin records. */
 const legacy=rowFor('studio/oaif-consumer.mjs');
 assert.equal(legacy.disposition.disposition,'BLOCKED_PENDING_APPROVAL');
 assert.deepEqual(legacy.retired_roots,['candidates','metamodel','registry','test-vectors']);
 const xrepo=rowFor('tools/xrepo-sdk-bindings.mjs');
 assert.equal(xrepo.disposition.disposition,'BLOCKED_PENDING_APPROVAL');
 assert.deepEqual(xrepo.retired_roots,['candidates','registry','test-vectors']);
 assert.ok(xrepo.revisions.includes('d5e841f8'),'the xrepo pinned revision is not in its row');
 const authorized=rowFor('docs/oaif-review-pin.json');
 assert.equal(authorized.disposition.disposition,'PRESERVE_AUTHORIZED_PATH');
 assert.ok(authorized.revisions.includes('9040bd3f'),'the live authorized review pin revision is not in its row');
 const candidate=rowFor('docs/oaif-2.0.0-candidate-pin.json');
 assert.equal(candidate.disposition.disposition,'MIGRATED_CANDIDATE');
 assert.ok(candidate.revisions.includes('932cdee7'),'the frozen candidate revision is not in its row');
 for(const row of register().rows)assert.ok(row.revisions.length||row.retired_roots.length,row.path+' is a row with nothing in it');
});

test('roots are only counted where a literal names a path, not where prose uses the word',()=>{
 /* The matcher requires a quote or backtick before the root and a slash after it. Without that
    boundary the word `docs` alone matched 101 of 226 rows, so the shape is pinned here. */
 const source=resolve(ROOT,TOOL);
 const tool=read('tools/oaif200-stale-reference-scan.mjs');
 assert.match(tool,/function rootHits\(/);
 const probe=rowFor('docs/oaif-2.0.0-candidate-consumer.md');
 assert.ok(probe.retired_roots.includes('specifications'),
  'the markdown cites specifications/ paths in backticks and must report them');
 assert.ok(!probe.retired_roots.includes('docs'),'the declared Studio-native root must not be string-matched');
 assert.ok(existsSync(source));
});

test('scope narrowing is declared and the retired vocabulary stays complete',()=>{
 const doc=register();
 const authority=json('docs/oaif-2.0.0-candidate-reference.json');
 const absent=authority.retired_candidate_layout.absent_top_level_paths;
 assert.equal(absent.length,10,'the upstream retired vocabulary changed size without a register update');
 assert.ok(absent.includes('docs'),'docs must remain in the upstream retired vocabulary record');
 assert.deepEqual(doc.sweep_scope.retired_roots,[...absent].sort(),'the register dropped a retired root');
 const skipped=doc.sweep_scope.roots_not_string_matched;
 for(const entry of skipped){
  assert.ok(absent.includes(entry.root),entry.root+' is excluded but is not a retired root');
  assert.ok(entry.reason&&entry.reason.length>30,entry.root+' is excluded without a reason');
 }
 assert.deepEqual(doc.sweep_scope.roots_string_matched,
  [...absent].filter(root=>!skipped.some(entry=>entry.root===root)).sort(),
  'the matched root set does not follow from the declared exclusions');
});

test('each revision prefix is sourced from a tracked authority record',()=>{
 const doc=register();
 const tracked=trackedPaths();
 assert.ok(doc.sweep_scope.revision_prefixes.length>=7,'the derived revision set shrank to '+doc.sweep_scope.revision_prefixes.length);
 for(const entry of doc.sweep_scope.revision_prefixes){
  assert.match(entry.full,/^[0-9a-f]{7,40}$/,'revision is not a lowercase hex object id: '+entry.full);
  assert.equal(entry.prefix,entry.full.slice(0,8),entry.prefix+' is not the first eight of '+entry.full);
  assert.ok(entry.identity,'a revision must record whose value it is');
  const path=entry.source.split(' ')[0];
  assert.ok(tracked.has(path),entry.source+' names an untracked source');
 }
 const prefixes=doc.sweep_scope.revision_prefixes.map(entry=>entry.prefix);
 assert.ok(prefixes.includes('932cdee7'),'the frozen candidate is missing from the derived revision set');
 assert.ok(prefixes.includes('9040bd3f'),'the live authorized review pin is missing from the derived revision set');
});

test('the register and the per-site retired-path ledger agree about which surfaces are blocked',()=>{
 /* tests/zarc-oaif-200-reference.test.mjs counts planned retired PATHS per site. That is a
    different quantity from the register's named ROOTS: a comment mentioning `idl/` names a root
    without planning a path. The relationship between them is what must hold. */
 const authority=json('docs/oaif-2.0.0-candidate-reference.json');
 const absent=new Set(authority.retired_candidate_layout.absent_top_level_paths);
 const sites={'services/oaif-deep-consumer.mjs':0,'tools/oaif-model-map.mjs':0,'studio/oaif-consumer.mjs':9,'tools/xrepo-sdk-bindings.mjs':7};
 for(const [path,expected] of Object.entries(sites)){
  const source=read(path);
  const planned=new Set();
  for(const match of source.matchAll(/'((?:test-vectors|candidates|specifications|conformance|registry|idl|metamodel|api)\/[^']+)'/g))planned.add(match[1]);
  const retired=[...planned].filter(entry=>absent.has(entry.split('/')[0]));
  assert.equal(retired.length,expected,path+' plans '+retired.length+' retired paths, expected '+expected);
  const trackedInRegister=register().rows.some(row=>row.path===path);
  if(retired.length){
   assert.equal(rowFor(path).disposition.disposition,'BLOCKED_PENDING_APPROVAL',
    path+' plans retired paths but the register does not call it blocked');
   assert.match(source,/BLOCKED_PENDING_APPROVAL/,path+' must state the blocked disposition in its own bytes');
  }else if(trackedInRegister){
   assert.notEqual(rowFor(path).disposition.disposition,'BLOCKED_PENDING_APPROVAL',
    path+' plans no retired path yet the register calls it blocked');
  }
 }
});

test('the register references the cross-repo authority instead of duplicating it',()=>{
 const doc=register();
 assert.equal(doc.schema,'zarc-studio.oaif200-stale-reference-register/1');
 assert.equal(doc.generated_by,TOOL);
 assert.match(doc.note,/ZARC docs\/governance\/oaif-2\.0\.0-stale-reference-inventory-2026-12-19\.json/);
 assert.equal(doc.candidate_commit,'932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(json('docs/oaif-2.0.0-candidate-pin.json').commit,doc.candidate_commit,'the register and the pin disagree about the candidate');
 assert.equal(doc.rows.length,new Set(doc.rows.map(row=>row.path)).size,'duplicate rows');
});

await test('a live path that names an OAIF revision is never absorbed by a catch-all',async()=>{
 /* classify() is the judgement inside the gate, so it is tested directly: a rule that silently
    absorbs a live file reads exactly like a clean sweep. The register committed at cf414fc6 labelled
    five current files HISTORICAL_IMMUTABLE through a catch-all no row had ever needed, and the drift
    only became visible because the one file matching a retired root failed closed.
    Every disposition this campaign got wrong came from a rule that claimed a file by location.
    A path under docs/ can be live code, and a path that looks migrated can be a retired layout
    resurrected, so the classifier has to return UNCLASSIFIED rather than pick the nearest class.
    These are the shapes the register must refuse to guess at. */
 const {classify}=await import('../tools/oaif200-stale-reference-scan.mjs');
 const revisionOnly={roots:[],revisions:['932cdee7']};
 assert.equal(classify('docs/governance/dated-capture.md',revisionOnly).disposition,'HISTORICAL_IMMUTABLE',
  'a record location keeps the dated-capture reading');
 assert.equal(classify('services/a-new-live-consumer.mjs',revisionOnly).disposition,'UNCLASSIFIED',
  'a live module naming a revision has to be adjudicated, not called historical');
 assert.equal(classify('core/oaif2-pin.mjs',revisionOnly).disposition,'MIGRATED_CANDIDATE',
  'the Studio candidate consumer core is recognised by location after commit 518c7f8d moved it');
 assert.equal(classify('oaif2/pin.mjs',revisionOnly).disposition,'UNCLASSIFIED',
  'the retired location is not remembered as a glob: a file reappearing there is adjudicated');
 assert.equal(classify('tests/fixtures/oaif-200/anything.json',revisionOnly).disposition,'MIGRATED_CANDIDATE',
  'candidate vector fixtures are recognised by location');
 assert.equal(classify('services/a-new-legacy-reader.mjs',{roots:['registry'],revisions:[]}).disposition,'UNCLASSIFIED',
  'a new retired-root reader is not claimed by any existing glob');
 assert.equal(classify('tools/oaif-consume.mjs',{roots:['candidates'],revisions:[]}).disposition,'BLOCKED_PENDING_APPROVAL',
  'the pre-2.0.0 consumption surface keeps its blocked class');
});

test('the explicitly adjudicated rows are the known set and their citations still hold',()=>{
 /* Two failures matter here: a path that drifts out of ADJUDICED silently reverts to a glob, and
    a reason that cites bytes which no longer exist becomes a claim without evidence. Both are
    pinned, so an adjudication cannot rot into the guess it replaced.
    The list below is the register's explicit-adjudication set measured at the single-contract
    commit: ten rows. core/oaif-revision.mjs dropped out of it because the cutover moved the home
    to the released 5.0.0 revision, so no retired candidate identity is stated there to adjudicate;
    its replacement coverage is the measured absence plus the single-home equality asserted directly
    below and in tests/e03-oaif-consumer.test.mjs. */
 const adjudicated=register().rows
  .filter(row=>row.disposition.basis==='explicit adjudication')
  .map(row=>row.path).sort();
 assert.deepEqual(adjudicated,[
  'core/canonical-order.mjs',
  'docs/oaif-2-0-0-consumer-pin.json',
  'docs/vendor-neutrality-assessment.md',
  'lab/oaif-review-inspection.mjs',
  'tests/oaif-model-map.test.mjs',
  'tests/zarc-contract-package.test.mjs',
  'tests/zarc-oaif-200-format-tokens.test.mjs',
  'tools/oaif-200-rule.mjs',
  'tools/oaif-conformance-hook.mjs',
  'tools/oaif-model-map.mjs',
 ]);
 const citations={
  'core/canonical-order.mjs':['932cdee7d47ff94adbf844ca27daca90bb932a30',
   '69285762bd0720a38ba51d8f2b89a501153d3cf2','`docs/oaif-2.0.0-candidate-pin.json`'],
  'tools/oaif-conformance-hook.mjs':["join(root,'conformance')"],
  'tools/oaif-model-map.mjs':["export const PINNED_CANDIDATE_COMMIT=PINNED_OAIF_REVISION;",
   "import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';"],
  'tools/oaif-200-rule.mjs':['932cdee7d47ff94adbf844ca27daca90bb932a30'],
  'tests/oaif-model-map.test.mjs':['932cdee7d47ff94adbf844ca27daca90bb932a30'],
  'tests/zarc-oaif-200-format-tokens.test.mjs':['932cdee7d47ff94adbf844ca27daca90bb932a30',
   '69285762bd0720a38ba51d8f2b89a501153d3cf2'],
  'lab/oaif-review-inspection.mjs':['is NOT the 2.0.0 candidate authority'],
  'docs/vendor-neutrality-assessment.md':['Formal assessment produced 2026-12-16'],
  /* The canonical-order row rests on two measured facts: the revisions it names sit in its header
     authority block, and the module is live rather than historical. Pinned as citations so the reason
     cannot rot into a claim without evidence. */
  'core/canonical-order.mjs':['zarc-labs/OAIF commit 932cdee7d47ff94adbf844ca27daca90bb932a30 (tree',
   '69285762bd0720a38ba51d8f2b89a501153d3cf2), as recorded by',
   '`docs/oaif-2.0.0-candidate-pin.json`','specification/core.md:26'],
  /* The single home has no row and therefore no citation to defend: after the cutover it states
     the released revision only. The measured claims that justified its former row — one statement
     of the revision, identifiers and no verdict, nine importers — are re-derived below rather than
     carried forward as a citation against bytes that no longer exist. */
 };
 const orderRow=register().rows.find(row=>row.path==='core/canonical-order.mjs');
 assert.ok(orderRow,'core/canonical-order.mjs must be a row: it names the frozen candidate in its header');
 assert.deepEqual(orderRow.retired_roots,[],
  'the canonical-order row claims it reads no retired root; if that changes the adjudication must be re-read');
 const orderImporters=[...trackedPaths()].filter(file=>file.endsWith('.mjs')&&!file.startsWith('sdk/')
  &&!file.startsWith('tests/')&&!file.startsWith('tools/oaif200-')
  &&/from\s*['"][^'"]*canonical-order\.mjs['"]/.test(read(file)));
 assert.equal(orderImporters.length,11,
  'the row states 11 non-test modules import core/canonical-order.mjs by a from-edge, measured '
   +orderImporters.length);
 /* Same shape for the single home, which is no longer a register row. The absence is asserted as
    a measured fact — if the home starts naming a retired candidate again it must come back as an
    adjudicated row, not as an unadjudicated literal — and both halves of the row's original
    justification stay pinned here: exactly one module states the revision, the rest import it. */
 const revisionRow=register().rows.find(row=>row.path==='core/oaif-revision.mjs');
 assert.equal(revisionRow,undefined,
  'core/oaif-revision.mjs is a stale-reference row again: the single home states a retired revision and must be re-adjudicated');
 const revisionSource=read('core/oaif-revision.mjs');
 assert.ok(!revisionSource.includes('932cdee7d47ff94adbf844ca27daca90bb932a30'),
  'the frozen 2.0.0 candidate has moved back into the single home; the era surfaces own that identity, not the home');
 assert.equal((revisionSource.match(/export const PINNED_OAIF_REVISION = '[0-9a-f]{40}';/g)||[]).length,1,
  'the single home states the revision once; a second statement means the home split');
 assert.deepEqual(revisionSource.split('\n').filter(line=>line.startsWith('export')).map(line=>line.trim()).slice(0,2),
  ["export const OAIF_UPSTREAM_REPOSITORY = 'zarc-labs/OAIF';",
   "export const PINNED_OAIF_REVISION = '"+json('docs/oaif-5.0.0-release-pin.json').commit+"';"],
  'the home states the repository and the live revision first; the identifiers after them are edition identity, never a verdict');
 assert.ok(!/approval|authorized|NOT_RUN|PENDING/.test(revisionSource.replace(/^\/\/.*$/gm,'')),
  'the single home must state identifiers only; a status word in code position belongs to the pin records');
 const revisionImporters=[...trackedPaths()].filter(file=>file.endsWith('.mjs')&&!file.startsWith('sdk/')
  &&!file.startsWith('tests/')
  &&/^import[^\n]*from\s*['"]\.\.?\/[^'"]*oaif-revision\.mjs['"]/m.test(read(file)));
 assert.equal(revisionImporters.length,9,
  'the row states 9 non-test modules import core/oaif-revision.mjs by a from-edge, measured '
   +revisionImporters.length);
 /* The census excludes tests/ and sdk/, so the e03 suite is not part of that nine; it is checked
    separately because it is the suite that enforces the single-home rule, in both directions. The
    nine themselves are the regex's positive control: a pattern that could not match would report 0. */
 const e03=read('tests/e03-oaif-consumer.test.mjs');
 assert.ok(/await import\(['"]\.\.\/core\/oaif-revision\.mjs['"]\)/.test(e03),
  'the row cites tests/e03-oaif-consumer.test.mjs:573 as the test that reads both constants from the home');
 assert.ok(/rel === 'core\/oaif-revision\.mjs'/.test(e03),
  'the row states that the e03 single-home scan names this path in its own exemption; without it the '
   +'module would fail the no-restated-literal rule it is cited as satisfying');
 for(const [path,needles] of Object.entries(citations)){
  const source=read(path);
  for(const needle of needles)assert.ok(source.includes(needle),path+' no longer contains the cited text: '+needle);
 }
 // The consumer-pin row states that supersession is recorded in the candidate reference *rather
 // than* by editing the historical review pin, because an intermediate revision of PR #810 added
 // a supersession key there and made the audit record contradict the authority file. The edit was
 // reverted; these three assertions are what keep it reverted, because nothing else reads the
 // claim that the file was left byte-identical.
 const reviewPin=json('docs/oaif-review-pin.json');
 assert.ok(!('superseded_by'in reviewPin),
  'docs/oaif-review-pin.json gained a supersession key again; the consumer-pin row says supersession lives in the candidate reference');
 assert.equal(reviewPin.status,'REVIEW_ONLY',
  'the live pin is no longer REVIEW_ONLY, so its row and the register reasons must be re-read');
 const defect=json('docs/oaif-2.0.0-candidate-reference.json').legacy_pin_defect;
 assert.equal(defect.disposition,'RETAINED_BYTE_IDENTICAL_AS_HISTORICAL_RECORD');
 assert.match(defect.superseded_by,/docs\/oaif-2\.0\.0-candidate-reference\.json/);
 const digest=createHash('sha256').update(readFileSync(resolve(ROOT,'docs/oaif-review-pin.json'))).digest('hex');
 assert.equal(digest,defect.pin_document_sha256,
  'docs/oaif-review-pin.json is no longer the byte-identical historical record the candidate reference claims');
 assert.equal(execFileSync('git',['-C',ROOT,'hash-object','docs/oaif-review-pin.json'],{encoding:'utf8'}).trim(),
  defect.pin_document_git_blob,'the recorded git blob for the historical pin no longer matches the file');
});
