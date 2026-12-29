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
import {existsSync,readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,cpSync} from 'node:fs';
import {dirname,resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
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
/* The committed capture is a dated register: it is only re-derived by its own generator, so a lane
   that deletes tracked surfaces sees rows for paths that no longer exist until that step runs. The
   two residue controls below therefore read the LIVE sweep from build() rather than the committed
   capture — that is what makes them true both before and after the re-derivation, instead of only
   after it. Everything else in this suite still audits the committed file, which is the point. */
const derivedRows=async()=>(await import('../tools/oaif200-stale-reference-scan.mjs')).build().rows;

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
    "no findings". These rows are known-true from the E03 addendum and the pin records. Two of the
    original anchors — studio/oaif-consumer.mjs and tools/xrepo-sdk-bindings.mjs — were retired
    with the 2.0.0 consumption island, so the control moved to rows that still exist and carry the
    same shape: a four-root prose row, a dated capture carrying the cross-repo revision, and a live
    module whose blocked class is earned by reading a retired root. */
 const legacy=rowFor('docs/governance/prog-e/E03-studio-oaif.md');
 assert.equal(legacy.disposition.disposition,'HISTORICAL_IMMUTABLE');
 assert.deepEqual(legacy.retired_roots,['candidates','metamodel','registry','test-vectors']);
 const xrepo=rowFor('evidence/xrepo-sdk-bindings-20261217.json');
 assert.equal(xrepo.disposition.disposition,'HISTORICAL_IMMUTABLE');
 assert.deepEqual(xrepo.retired_roots,['test-vectors']);
 assert.ok(xrepo.revisions.includes('d5e841f8'),'the xrepo pinned revision is not in its row');
 const hook=rowFor('tools/oaif-conformance-hook.mjs');
 assert.equal(hook.disposition.disposition,'BLOCKED_PENDING_APPROVAL');
 assert.deepEqual(hook.retired_roots,['conformance']);
 assert.ok(hook.revisions.includes('932cdee7'),'the conformance hook row lost the candidate revision it names');
 const authorized=rowFor('docs/oaif-review-pin.json');
 assert.equal(authorized.disposition.disposition,'PRESERVE_AUTHORIZED_PATH');
 assert.ok(authorized.revisions.includes('9040bd3f'),'the live authorized review pin revision is not in its row');
 const candidate=rowFor('docs/oaif-2.0.0-candidate-pin.json');
 assert.equal(candidate.disposition.disposition,'MIGRATED_CANDIDATE');
 assert.ok(candidate.revisions.includes('932cdee7'),'the frozen candidate revision is not in its row');
 for(const row of register().rows)assert.ok(row.revisions.length||row.retired_roots.length,row.path+' is a row with nothing in it');
});

test('the retired consumption island leaves no named surface and no planned path',async()=>{
 /* The residue half of the control, added when the island was deleted. It must hold after the
    register is re-derived: the retired paths stop being rows because they stop being tracked, and
    the candidate-layout paths the island planned may not reappear in a surviving module. The
    planned-path list was measured from the retired surfaces' own bytes (9 for the studio consumer,
    7 for the cross-repo binding surface, deduplicated here); pinning the strings rather than the
    counts means a reintroduction names itself. */
 const retired=['core/oaif2-canonical.mjs','core/oaif2-pin.mjs','core/oaif2-validate.mjs',
  'core/oaif2-yaml-subset.mjs','core/oaif200-canonical.mjs','core/oaif200-model.mjs',
  'core/oaif200-pins.mjs','core/oaif200-validate.mjs','services/oaif-deep-consumer.mjs',
  'studio/oaif-consumer.mjs','tools/oaif-200-rule.mjs','tools/oaif-200-format-tokens.mjs',
  'tools/oaif-consume.mjs','tools/oaif-consumer-source.mjs','tools/oaif-model-map.mjs',
  'tools/oaif200-pin.mjs','tools/xrepo-sdk-bindings.mjs'];
 const tracked=trackedPaths();
 const rows=await derivedRows();
 for(const path of retired)assert.ok(!tracked.has(path),path+' is tracked again after the retirement');
 for(const path of retired)assert.ok(!rows.some(row=>row.path===path),
  path+' still sweeps as a register row, which means a retired surface came back');
 /* Built from parts, so this census cannot match its own source text — the same discipline the
    retired island's own suite used. */
 const planned=[['candidates','0.1.0-candidate.1/delivery.json'],['candidates','0.1.0-candidate.1/manifest.json'],
  ['metamodel','compatibility-review-01/matrix.json'],['registry','draft-interfaces.json'],
  ['test-vectors','draft-diagnostic-correlation-v1.json'],['test-vectors','draft-governed-service-v1.json'],
  ['test-vectors','draft-observation-envelope-v1.json'],['test-vectors','draft-observation-v1.json'],
  ['test-vectors','draft-resource-measurement-v1.json'],['test-vectors','draft-stateful-v1.json']]
  .map(([root,body])=>root+'/'+body);
 const readers=[...tracked].filter(path=>path.endsWith('.mjs')&&!path.startsWith('sdk/')
  &&planned.some(entry=>read(path).includes("'"+entry+"'")));
 assert.deepEqual(readers,['tests/zarc-contract-package.test.mjs'],
  'the retired candidate paths the island planned are quoted by an unexpected module: '+readers.join(', ')
  +' — one exception is admitted by name: tests/zarc-contract-package.test.mjs is an explicitly adjudicated '
  +'PRESERVE_AUTHORIZED_PATH row that pins the 0.1.0 candidate manifest as upstream identity, not as a path it consumes');
 // The single live OAIF leg that survived (tools/demo-c-live.mjs) must resolve the vendored carrier,
 // never a sibling checkout, because a moving dependency read at runtime is what this register exists
 // to make visible. Comments may name what is barred (the file explains why); executable lines may not.
 const demo=read('tools/demo-c-live.mjs').split('\n').filter(line=>!/^\s*(?:\/\/|\*|\/\*)/.test(line)).join('\n');
 assert.ok(!/consumeSiblingOaif|oaif-consumer-source|OAIF_STUDIO_ROOT/.test(demo),
  'tools/demo-c-live.mjs is back to resolving a sibling OAIF checkout at runtime');
 assert.ok(/from\s*['"]\.\.\/studio\/oaif5-authority\.mjs['"]/.test(demo),
  'tools/demo-c-live.mjs no longer consumes the vendored release carrier it was retargeted onto');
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

test('a blocked class is earned by the module\'s own bytes, and a live-at-the-pinned-release root is not blocked',async()=>{
 /* tests/zarc-oaif-200-reference.test.mjs used to count planned retired PATHS per consumption site,
    and this test related that count to the register's named ROOTS. The four sites it measured
    (services/oaif-deep-consumer.mjs, tools/oaif-model-map.mjs, studio/oaif-consumer.mjs,
    tools/xrepo-sdk-bindings.mjs) were retired with the island, so the per-site ledger is gone and
    its residue assertion moved to the test above. What still has to hold, and is the failure mode
    the original was written against, is that a class is never claimed by location alone: every
    BLOCKED row must name a retired revision, and a module that only quotes a root the pinned release
    itself publishes must not be swept into BLOCKED. The sweep is read live from build(), so this
    holds before and after the capture is re-derived. */
 const doc={rows:await derivedRows()};
 const blocked=doc.rows.filter(row=>row.disposition.disposition==='BLOCKED_PENDING_APPROVAL');
 assert.ok(blocked.length>0,'a vocabulary class with no row is dead, not clean');
 for(const row of blocked){
  assert.ok(row.revisions.includes('932cdee7')||row.revisions.includes('d5e841f8'),
   row.path+' is BLOCKED without naming a retired revision: '+JSON.stringify(row.revisions));
  assert.ok(row.disposition.reason.length>20,row.path+' is BLOCKED without a reason');
 }
 const liveModules=blocked.filter(row=>row.path.endsWith('.mjs')&&!row.path.startsWith('tests/'));
 assert.deepEqual(liveModules.map(row=>row.path).sort(),
  ['lab/oaif-review-inspection.mjs','tools/oaif-conformance-hook.mjs'],
  'the live blocked set changed; re-read each row instead of extending the expectation');
 for(const row of liveModules){
  const source=read(row.path);
  assert.ok(source.includes('932cdee7'),row.path+' is blocked on the candidate revision it no longer states');
  if(row.retired_roots.length)assert.ok(source.includes('conformance'),
   row.path+' is recorded reading a retired root it never names');
 }
 /* `conformance/` is on the 2.0.0 candidate's absent-top-level list and is LIVE at the pinned release,
    so quoting it is not by itself a stale reference: the five release surfaces that name it are
    PRESERVE_AUTHORIZED_PATH, and the one row that is BLOCKED is blocked because it resolves the path
    against a sibling checkout at runtime, not because a string appears. Promoting a release surface
    on a string match is the prose-noise failure the `docs` root was declared out of scope for. */
 const conformance=doc.rows.filter(entry=>entry.retired_roots.includes('conformance'));
 assert.deepEqual(conformance.filter(entry=>entry.disposition.disposition==='PRESERVE_AUTHORIZED_PATH')
  .map(entry=>entry.path).sort(),
  ['docs/oaif-6.0.0-release-pin.json','docs/test-command-mapping.md','studio/oaif5-authority.mjs',
   'tests/oaif5-conformance.test.mjs',
   'tests/wp13-paired-product.test.mjs','tools/oaif5-authority.mjs','tools/oaif5-pin.mjs'],
  'the release surfaces quoting the conformance root changed class; re-read the register rather than the expectation');
 assert.deepEqual(conformance.filter(entry=>entry.disposition.disposition==='BLOCKED_PENDING_APPROVAL')
  .map(entry=>entry.path),['tools/oaif-conformance-hook.mjs'],
  'a second conformance-quoting surface became blocked; a string match is not a reason, a runtime resolution is');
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
    The list below is the register's explicit-adjudication set measured after the 2.0.0 consumption
    island was retired, less the canonical-order row recorded at the end of this note: five rows, down
    from ten. Four dropped out because the adjudication described
    their own bytes and those bytes are gone (tools/oaif-200-rule.mjs, tools/oaif-model-map.mjs,
    tests/oaif-model-map.test.mjs, tests/zarc-oaif-200-format-tokens.test.mjs); that is the intended
    outcome of the retirement, not a lost control, because
    "the retired consumption island leaves no named surface and no planned path" is what keeps them
    from creeping back. core/oaif-revision.mjs had already dropped out at the single-contract commit,
    because the cutover moved the home to the released revision, so no retired candidate
    identity is stated there to adjudicate; its replacement coverage is the measured absence plus the
    single-home equality asserted directly below and in tests/oaif-single-authority.test.mjs.
 core/canonical-order.mjs dropped out at 229687e7, which put the member-order law on the vendored release
    bytes and took the frozen candidate's commit and tree out of its header authority block. A module
    that names no retired revision is not a stale-reference row, so its absence is pinned below as a
    measured fact instead of carried forward as a citation against bytes that no longer exist. */
 const adjudicated=register().rows
  .filter(row=>row.disposition.basis==='explicit adjudication')
  .map(row=>row.path).sort();
 assert.deepEqual(adjudicated,[
  'docs/oaif-2-0-0-consumer-pin.json',
  'docs/test-command-mapping.md',
  'docs/vendor-neutrality-assessment.md',
  'lab/oaif-review-inspection.mjs',
  'tests/wp13-paired-product.test.mjs',
  'tests/zarc-contract-package.test.mjs',
  'tools/oaif-conformance-hook.mjs',
 ]);
 /* docs/test-command-mapping.md joined this set at the 6.0.0 retarget merge: the entry describing the
    drift gate's carrier leg quotes the vendored release paths to explain why eight rows were classified
    instead of migrated, and the shaped form of that quote is what the sweep matches. It is prose with no
    reader behind it, so it takes PRESERVE_AUTHORIZED_PATH on the same footing as
    tests/wp13-paired-product.test.mjs above; deleting the quote would remove the evidence for the
    dispositions the document states. */
 const citations={
  'tools/oaif-conformance-hook.mjs':["join(root,'conformance')"],
  'lab/oaif-review-inspection.mjs':['is NOT the 2.0.0 candidate authority'],
  'docs/vendor-neutrality-assessment.md':['Formal assessment produced 2026-12-16'],
  'tests/wp13-paired-product.test.mjs':["readVendorText('conformance/manifest.json')"],
  'docs/test-command-mapping.md':["`conformance/manifest.json` and `conformance/vectors/`"],
  /* The single home has no row and therefore no citation to defend: after the cutover it states
     the released revision only. The measured claims that justified its former row — one statement
     of the revision, identifiers and no verdict, nine importers — are re-derived below rather than
     carried forward as a citation against bytes that no longer exist. */
 };
 /* Measured absence, not a remembered one: if the member-order law starts naming a retired revision
    again it must come back as an adjudicated row, and the two identifiers below are what would put it
    back. The former citation list carried this path twice, so only its second entry was ever read; the
    pair is retired with the row rather than left as a key nothing consults. */
 const orderRow=register().rows.find(row=>row.path==='core/canonical-order.mjs');
 assert.equal(orderRow,undefined,
  'core/canonical-order.mjs is a stale-reference row again: it states a retired revision and must be re-adjudicated');
 const orderSource=read('core/canonical-order.mjs');
 assert.ok(!orderSource.includes('932cdee7d47ff94adbf844ca27daca90bb932a30')
  &&!orderSource.includes('69285762bd0720a38ba51d8f2b89a501153d3cf2'),
  'the frozen 2.0.0 candidate has moved back into the member-order law; docs/oaif-6.0.0-release-pin.json owns that identity');
 const orderImporters=[...trackedPaths()].filter(file=>file.endsWith('.mjs')&&!file.startsWith('sdk/')
  &&!file.startsWith('tests/')&&!file.startsWith('tools/oaif200-')
  &&/from\s*['"][^'"]*canonical-order\.mjs['"]/.test(read(file)));
 assert.equal(orderImporters.length,12,
  '12 non-test modules import core/canonical-order.mjs by a from-edge, measured '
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
   "export const PINNED_OAIF_REVISION = '"+json('docs/oaif-6.0.0-release-pin.json').commit+"';"],
  'the home states the repository and the live revision first; the identifiers after them are edition identity, never a verdict');
 assert.ok(!/approval|authorized|NOT_RUN|PENDING/.test(revisionSource.replace(/^\/\/.*$/gm,'')),
  'the single home must state identifiers only; a status word in code position belongs to the pin records');
 const revisionImporters=[...trackedPaths()].filter(file=>file.endsWith('.mjs')&&!file.startsWith('sdk/')
  &&!file.startsWith('tests/')
  &&/^import[^\n]*from\s*['"]\.\.?\/[^'"]*oaif-revision\.mjs['"]/m.test(read(file)));
 assert.equal(revisionImporters.length,1,
  'the single home is imported by 1 non-test module after the island was retired, measured '
   +revisionImporters.length);
 /* The census excludes tests/ and sdk/. It was nine while the 2.0.0 consumption surfaces imported
    the home as their own candidate identity — core/oaif2-pin.mjs, studio/oaif-consumer.mjs,
    services/oaif-deep-consumer.mjs and the rest — and it is one now that they are gone:
    tools/oaif-conformance-hook.mjs, still blocked on the revision it states. The count moved because
    the aliasing did, not because a reader was lost: the module itself is the regex's positive
    control, and a pattern that could not match would report 0. The suite that enforces the single-home
    rule in both directions is tests/oaif-single-authority.test.mjs, carried out of the retired e03
    pair with this census named in its own bytes. */
 const home=read('tests/oaif-single-authority.test.mjs');
 assert.ok(/await import\(['"]\.\.\/core\/oaif-revision\.mjs['"]\)/.test(home),
  'tests/oaif-single-authority.test.mjs must read both constants from the home; that is the carried '
   +'half of the single-home control retired out of tests/e03-oaif-consumer.test.mjs');
 assert.ok(/rel === 'core\/oaif-revision\.mjs'/.test(home),
  'the single-home scan must still name this path in its own exemption; without it the '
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

/* `tracked_paths_swept` is a coverage claim. The counter used to be raised BEFORE the
   read and a failure was swallowed by a bare `continue`, so a path that git still lists
   but the reader cannot open was counted as swept while contributing no row. That state
   is ordinary, not exotic: `git ls-files` answers from the INDEX, so deleting a tracked
   file without unstaging it produces exactly one. `--check` cannot see the difference,
   because the rebuild skips the same path and the two documents agree byte-for-byte — a
   short register and an incomplete one look identical. This exercises the real CLI in a
   scratch repository, since the tool derives its sweep root from its own location. */
const scanFixture=()=>{
 const root=mkdtempSync(join(tmpdir(),'oaif200-sweep-'));
 const put=(relative,text)=>{const target=join(root,relative);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,text)};
 put('docs/oaif-review-pin.json',JSON.stringify({candidate_commit:'932cdee7d47ff94adbf844ca27daca90bb932a30',status:'REVIEW_ONLY'},null,1)+'\n');
 put('docs/oaif-2.0.0-candidate-pin.json',JSON.stringify({commit:'932cdee7d47ff94adbf844ca27daca90bb932a30'},null,1)+'\n');
 put('docs/oaif-2.0.0-candidate-reference.json',JSON.stringify({
  candidate_commit:'932cdee7d47ff94adbf844ca27daca90bb932a30',
  candidate_tree:'69285762bd0720a38ba51d8f2b89a501153d3cf2',
  retired_candidate_layout:{absent_top_level_paths:['conformance','candidates']}
 },null,1)+'\n');
 put('evidence/xrepo-sdk-bindings-20261217.json',JSON.stringify({pinned_revision:'d5e841f800000000000000000000000000000000'},null,1)+'\n');
 put('docs/governance/prog-e/E03-track-report.md','capture checkout at `abcdef1234567`\n');
 put('probe/tracked.mjs','export const probe=1;\n');
 mkdirSync(join(root,'tools'),{recursive:true});
 cpSync(join(ROOT,TOOL),join(root,TOOL));
 execFileSync('git',['-C',root,'init','-q','-b','main']);
 execFileSync('git',['-C',root,'add','-A']);
 execFileSync('git',['-C',root,'-c','user.name=Studio test','-c','user.email=studio@example.invalid','commit','-q','-m','fixture sweep']);
 return root;
};
const runScan=(root,args)=>spawnSync(process.execPath,[join(root,TOOL),...args],{cwd:root,encoding:'utf8'});

await test('a tracked path the sweep cannot read is refused rather than counted as covered',async()=>{
 const root=scanFixture();
 const gone=join(root,'probe','tracked.mjs');
 try{
  // Positive control: a readable tree sweeps everything it claims, and --check passes it.
  const printed=runScan(root,[]);
  assert.equal(printed.status,0,printed.stderr);
  const doc=JSON.parse(printed.stdout);
  const listed=execFileSync('git',['-C',root,'ls-files'],{encoding:'utf8'}).split('\n').filter(Boolean);
  const excluded=listed.filter(path=>doc.sweep_scope.not_swept.some(entry=>path.startsWith(entry.pattern))).length;
  assert.equal(doc.sweep_scope.tracked_paths_swept,doc.sweep_scope.tracked_paths_total-excluded,
   'the sweep count does not follow from the declared exclusions');
  assert.ok(doc.sweep_scope.tracked_paths_swept>0);
  assert.equal(runScan(root,['--write']).status,0);
  assert.equal(runScan(root,['--check']).status,0);

  // Tracked in the index, absent from the worktree: the exact state the old code hid.
  rmSync(gone);
  assert.ok(execFileSync('git',['-C',root,'ls-files'],{encoding:'utf8'}).includes('probe/tracked.mjs'),
   'the fixture lost the condition it is testing');
  const swept=runScan(root,[]);
  assert.notEqual(swept.status,0,'an incomplete sweep was published as a document');
  assert.equal(swept.stdout,'','nothing may be emitted once the sweep is known to be short');
  assert.match(swept.stderr,/sweep is not complete/);
  assert.match(swept.stderr,/probe\/tracked\.mjs/,'the refusal must name the unreadable path');
  // The leg the drift gate actually runs. Under the swallowed read this exited 0,
  // because the rebuild skipped the same path and so matched the committed register.
  const checked=runScan(root,['--check']);
  assert.notEqual(checked.status,0,'--check passed a sweep that never read a tracked path');
  assert.match(checked.stderr,/sweep is not complete/);
  assert.doesNotMatch(checked.stderr,/register drift/,'the shortfall must not be reported as drift');

  // Restoring the file restores the pass: the refusal is specific to the shortfall.
  writeFileSync(gone,'export const probe=1;\n');
  assert.equal(runScan(root,['--check']).status,0);
 }finally{rmSync(root,{recursive:true,force:true});}
});
