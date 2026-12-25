/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* O1-015-OUTCOME-VOCABULARY-MAPPING: the checked place where Studio's provider operation status and the
   OAIF contract outcome categories are required to meet.

   WHY THIS FILE EXISTS. Two vocabularies share three spellings — `succeeded`, `failed`, `cancelled` are a
   provider runtime status in `core/contracts.mjs:54` and a contract outcome category in the OAIF grammar —
   and until now no test connected them: `tests/contracts.test.mjs:176-177` pins the Studio list to itself,
   and `tests/oaif200-vocabulary-parity.test.mjs` pins the Studio validator's transcriptions to the vendored
   2.0.0 schema, which has no outcomes construct at all. So the lists never met in a place anything checks,
   and either could gain a member silently while every existing gate stayed green.

   WHAT IT ENFORCES. Only the mapping record at
   `docs/governance/oaif-outcome-vocabulary-mapping-2026-12-25.md`: every value in both vocabularies must be
   accounted for there, in both directions, with a disposition from a closed set and a citation into this
   repository's own code. It enforces the *record*, not a vocabulary. It asserts no equivalence: `failed` is
   recorded as a collapse, the two pre-terminal statuses as having no counterpart, and the closed disposition
   set plus the condition-text guard inside `audit` are what stop a later edit quietly promoting a shared
   spelling to a translation.

   WHAT IT DOES NOT DO, AND WHY THAT MATTERS. It does not rename, merge, widen or reorder either vocabulary;
   the row's lead correction (2026-12-24T21:30:00Z) puts that with the `cross.contract` owner band. It reads
   no sibling OAIF checkout — none exists in CI, per `docs/governance/ci-force-open-gates-2026-12-24.json` and
   the note at `tests/oaif200-vocabulary-parity.test.mjs:20-26` — so the twelve categories are cross-checked
   between two in-tree transcriptions (the record, and the verbatim `specification/core.md:77` quotation inside
   `docs/oaif-outcome-status-axis-2026-12-24.md`) rather than against the upstream file. The authority-side half
   of O1-015 stays open: OAIF is single-writer this wave. Nothing here admits an interface, certifies
   conformance, or approves a vocabulary. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {OPERATION_STATUS,FINAL_OPERATION_STATUS,PROVIDER_HEALTH,AUTHORIZATION_STATES,CANCELLATION_REASONS}
 from '../core/contracts.mjs';
import {validateContract,reportHasFinding,codesOf} from '../core/oaif200-validate.mjs';
import {parseControlledYaml} from '../core/oaif200-yaml.mjs';
import {CODES} from '../core/errors.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const RECORD='docs/governance/oaif-outcome-vocabulary-mapping-2026-12-25.md';
const AXIS='docs/oaif-outcome-status-axis-2026-12-24.md';
const VENDORED_SCHEMA='examples/oaif-2.0.0/schemas/interface.schema.json';
const read=relative=>readFileSync(resolve(ROOT,relative),'utf8');

/* The closed vocabularies of the record itself. A disposition outside one of these sets is the record
   declining to say something, so it must be one of the four named forms and never a new best guess. */
const STATUS_DISPOSITIONS=new Set(['no-counterpart','conditional','collapse']);
const OUTCOME_REACHES=new Set(['from-status','other-axis','no-counterpart','none']);
const SHARED_SPELLINGS=['succeeded','failed','cancelled'];

const record=JSON.parse(/```mapping-record\n([\s\S]*?)\n```/.exec(read(RECORD))[1]);

/* The authority list, derived a second time from an independent in-tree transcription: the axis note quotes
   `specification/core.md:77` verbatim inside a blockquote, so the twelve can be parsed out of that sentence.
   Two transcriptions agreeing is a measurement; one transcription agreeing with itself is a tautology. */
function specCategories(){
 const quoted=read(AXIS).split('\n').filter(line=>line.startsWith('> '))
  .map(line=>line.slice(2)).join(' ');
 const sentence=/Common outcome categories: ([a-z, ]+)\./.exec(quoted);
 assert.ok(sentence,'the axis note must still carry the verbatim "Common outcome categories:" quotation');
 return sentence[1].split(', ').map(token=>token.trim());
}
const outcomes=()=>specCategories();
const statuses=()=>[...OPERATION_STATUS];

/* THE CHECK. Runs over whatever lists it is handed, so the mutations in the last test are real refusals and
   not prose. Throws on an unmapped value in either direction, on a disposition outside the closed sets, on a
   one-sided edge, on an equivalence claim, and on a citation this repository cannot contain. */
function audit({record:doc,providerStatus,outcomeTokens}={}){
 const failWith=message=>{throw Error('mapping record: '+message)};
 const statusRows=doc.provider_status,outcomeRows=doc.contract_outcomes;
 const requireUnique=(rows,kind)=>{
  const seen=new Set();
  for(const row of rows){
   if(typeof row.token!=='string'||!row.token)failWith(kind+' row without a token');
   if(seen.has(row.token))failWith(kind+' row repeated: '+row.token);
   seen.add(row.token);
  }
  return seen;
 };
 const recordedStatus=requireUnique(statusRows,'provider status');
 const recordedOutcome=requireUnique(outcomeRows,'contract outcome');
 /* Unmapped value, direction one: a vocabulary member the record says nothing about. */
 for(const token of providerStatus)if(!recordedStatus.has(token))
  failWith('provider status '+token+' is in the vocabulary and mapped by nothing');
 /* Unmapped value, direction two: a record entry the vocabulary no longer contains, which is the same defect
    in the other direction and the one a rename would produce. */
 for(const row of statusRows)if(!providerStatus.includes(row.token))
  failWith('record maps provider status '+row.token+', which the vocabulary no longer has');
 for(const token of outcomeTokens)if(!recordedOutcome.has(token))
  failWith('contract outcome '+token+' is in the authority list and mapped by nothing');
 for(const row of outcomeRows)if(!outcomeTokens.includes(row.token))
  failWith('record maps contract outcome '+row.token+', which the authority list no longer has');
 for(const row of statusRows){
  if(!STATUS_DISPOSITIONS.has(row.disposition))failWith('status '+row.token+' disposition '+row.disposition
   +' is outside the closed set '+[...STATUS_DISPOSITIONS].join('/'));
  if(!Array.isArray(row.satisfies))failWith('status '+row.token+' states no satisfies list');
  for(const token of row.satisfies)if(!outcomeTokens.includes(token))
   failWith('status '+row.token+' claims the outcome '+token+', which the authority list does not admit');
  /* The record may not be promoted to a translation, and it may not be quietly rewritten as one. */
  if(/equivalen/i.test(row.disposition+' '+(row.condition??'')))
   failWith('status '+row.token+' asserts an equivalence; a provider status is never the outcome by spelling');
 }
 for(const row of outcomeRows){
  if(!OUTCOME_REACHES.has(row.reach))failWith('outcome '+row.token+' reach '+row.reach
   +' is outside the closed set '+[...OUTCOME_REACHES].join('/'));
  if(row.reach==='from-status'){
   if(!Array.isArray(row.statuses)||!row.statuses.length)
    failWith('outcome '+row.token+' is reachable from a status but names none');
   for(const token of row.statuses)if(!providerStatus.includes(token))
    failWith('outcome '+row.token+' is said to arrive from '+token+', which is not a provider status');
  }else if(row.statuses!==undefined)
   failWith('outcome '+row.token+' reach '+row.reach+' must not list statuses');
 }
 /* Both directions of one claim, stated twice, must agree. This is what makes the record one statement. */
 for(const statusRow of statusRows)for(const outcomeRow of outcomeRows){
  const forward=statusRow.satisfies.includes(outcomeRow.token);
  const backward=outcomeRow.reach==='from-status'&&outcomeRow.statuses.includes(statusRow.token);
  if(forward!==backward)failWith(outcomeRow.token+' is claimed by status '+statusRow.token+' in one direction only');
 }
 /* Tie the record to the live terminal subset, not to prose about it. */
 for(const statusRow of statusRows){
  const terminal=FINAL_OPERATION_STATUS.includes(statusRow.token);
  if(!terminal&&statusRow.satisfies.length)
   failWith('non-terminal status '+statusRow.token+' carries an outcome');
  if(!terminal&&statusRow.phase!=='pre-terminal')
   failWith('status '+statusRow.token+' is not in FINAL_OPERATION_STATUS and must be recorded pre-terminal');
 }
 /* An evidence citation must be a line this repository actually has, so a fabricated pointer fails. */
 for(const row of [...statusRows,...outcomeRows]){
  const citations=String(row.evidence??'').match(/\bcore\/[a-z0-9-]+\.mjs:[\d,-]+/g)??[];
  if(!citations.length)failWith('row '+row.token+' carries no core/ citation');
  for(const citation of citations){
   const [file,lineList]=citation.split(':');
   const lines=read(file).split('\n').length;
   for(const part of lineList.split(',')){
    const [from,to=from]=part.split('-').map(Number);
    if(!(from>=1&&to<=lines))failWith('row '+row.token+' cites '+citation+', outside the 1..'+lines+' lines of '+file);
   }
  }
 }
 return {statusRows,outcomeRows};
}

const baseline=()=>audit({record,providerStatus:statuses(),outcomeTokens:outcomes()});

test('the record exists, parses, and names itself and its authority',()=>{
 assert.equal(record.schema,'zarc-studio.outcome-vocabulary-mapping/1');
 assert.equal(record.record,RECORD,'the record must name its own path so a move cannot orphan the gate');
 assert.match(record.provenance,/^DELEGATED_AGENT_[A-Z0-9_]+_\d{4}-\d{2}-\d{2}$/);
 assert.equal(record.provider_status_source,'core/contracts.mjs:54');
 assert.match(record.contract_authority.revision_observed,/^[0-9a-f]{40}$/);
 assert.equal(record.contract_authority.vocabulary_home,'oaif/outcome.py:15-34',
  'the outcome tokens live in oaif/outcome.py at the measured revision, not in oaif/contract.py');
 /* The prose that uses the ambiguous words must point here, or the record is unread. The basename is what a
    relative link inside docs/ carries, so the check follows the link rather than a citation style. */
 const BASENAME='oaif-outcome-vocabulary-mapping-2026-12-25.md';
 for(const path of ['docs/clock-contracts.md','docs/api-contracts.md','docs/oaif-2.0.0-candidate-consumer.md'])
  assert.ok(read(path).includes(BASENAME),path+' does not reference the mapping record');
 assert.ok(read('docs/clock-contracts.md').includes(BASENAME),
  'the lifecycle prose is the primary place a reader meets the ambiguous words');
});

test('the two vocabularies are accounted for completely, against the live code',()=>{
 const {statusRows,outcomeRows}=baseline();
 assert.equal(statusRows.length,5,'the record states five provider statuses');
 assert.deepEqual(statusRows.map(row=>row.token),statuses(),
  'record order must be the live OPERATION_STATUS order, so a re-listing is visible');
 assert.deepEqual([...statuses()],['queued','running','succeeded','failed','cancelled']);
 assert.equal(outcomeRows.length,12,'the record states twelve contract outcomes');
 assert.deepEqual(outcomeRows.map(row=>row.token),outcomes(),
  'the record must carry the authority list in its published order');
 assert.equal(outcomes().length,12,'the transcribed specification sentence must carry twelve categories');
 assert.equal(new Set(outcomes()).size,12,'the transcribed list must not repeat a category');
});

test('the premise is real: three spellings overlap, and the overlap is exactly three',()=>{
 // Positive control against a vacuous gate. If the lists stopped overlapping, the whole finding would be
 // prose about nothing, so the intersection is asserted in both directions rather than assumed.
 const shared=outcomes().filter(token=>statuses().includes(token));
 assert.deepEqual(shared,SHARED_SPELLINGS,'the shared spelling set changed: '+shared.join(', '));
 assert.deepEqual(SHARED_SPELLINGS.filter(token=>!outcomes().includes(token)),[]);
 assert.deepEqual(SHARED_SPELLINGS.filter(token=>!statuses().includes(token)),[]);
 // And the two non-shared halves, named: two statuses on the Studio side, nine outcomes on the authority side.
 assert.deepEqual(statuses().filter(token=>!outcomes().includes(token)),['queued','running']);
 assert.equal(outcomes().filter(token=>!statuses().includes(token)).length,9);
 assert.deepEqual([...FINAL_OPERATION_STATUS],SHARED_SPELLINGS,
  'the three shared spellings are exactly Studio terminal statuses');
});

test('the pre-terminal statuses carry no outcome and the collapsed one carries three',()=>{
 const byToken=new Map(record.provider_status.map(row=>[row.token,row]));
 for(const token of ['queued','running']){
  assert.deepEqual(byToken.get(token).satisfies,[],token+' must map to nothing');
  assert.equal(byToken.get(token).disposition,'no-counterpart');
 }
 assert.deepEqual(byToken.get('failed').satisfies,['failed','timeout','invalid'],
  'the deadline and the unadmittable adapter result are both recorded as failed, so three categories share one token');
 assert.equal(byToken.get('failed').disposition,'collapse');
 assert.equal(byToken.get('succeeded').disposition,'conditional');
 assert.equal(byToken.get('cancelled').disposition,'conditional');
 /* The discriminator is only honest if the codes it names are the codes the runtime emits. */
 const source=read('core/contracts.mjs');
 for(const [code,outcome] of Object.entries(byToken.get('failed').discriminator)){
  assert.ok(source.includes("'"+code+"'"),code+' is not a diagnostic code the runner emits');
  assert.ok(byToken.get('failed').satisfies.includes(outcome),code+' discriminates an outcome the row does not claim');
 }
 assert.deepEqual(Object.keys(byToken.get('failed').discriminator).sort(),
  ['operation.adapter-failed','operation.invalid-result','operation.timeout']);
});

test('seven categories are recorded as unreachable from the status axis, each with a location',()=>{
 const rows=new Map(record.contract_outcomes.map(row=>[row.token,row]));
 const fromStatus=[...rows.values()].filter(row=>row.reach==='from-status').map(row=>row.token).sort();
 assert.deepEqual(fromStatus,['cancelled','failed','invalid','succeeded','timeout'],
  'exactly five categories may be reached from a status, and every one of them is via the collapse or a condition');
 const unreachable=[...rows.values()].filter(row=>row.reach!=='from-status').map(row=>row.token).sort();
 assert.deepEqual(unreachable,['accepted','conflict','rejected','stale','unauthorized','unavailable','unsupported']);
 for(const row of rows.values()){
  if(row.reach==='other-axis')assert.ok(row.axis&&row.axis.length>3,row.token+' names no other axis');
  if(row.token==='conflict'||row.token==='rejected'){
   // The error-code values collide with two outcome spellings; the record must not be the place that hides it.
   assert.ok(Object.values(CODES).includes('conflict')||Object.values(CODES).includes('cancelled'),
    'the error-code axis is where these two spellings actually live');
   assert.ok(CODES.CONFLICT==='conflict'&&CODES.CANCELLED==='cancelled',
    'a renamed error code must be recorded before it is relied on');
  }
 }
 assert.ok(PROVIDER_HEALTH.includes('unavailable')&&AUTHORIZATION_STATES.includes('denied'),
  'the standing-condition and authorization axes the record points at must still carry those members');
 assert.ok(CANCELLATION_REASONS.includes('cancellation-requested'),
  'the cancellation request record the cancelled edge depends on must still exist');
});

test('Studio has no in-band outcomes construct, measured through the live validator',()=>{
 const schema=JSON.parse(read(VENDORED_SCHEMA));
 assert.deepEqual(Object.keys(schema.$defs).filter(key=>key==='outcome'),[],
  'the vendored 2.0.0 grammar is the reason Studio never met the outcomes list; if it grows one, this gate moves');
 assert.ok(!/outcomes/.test(/const MEMBER_KEYS=Object\.freeze\(\{([\s\S]*?)\}\);/.exec(read('core/oaif200-validate.mjs'))[1]),
  'the member key table must stay free of an outcomes key, which is the premise the record states');
 // Positive control for the parse above: the same table does carry a key that really exists.
 assert.ok(/'errors'/.test(/const MEMBER_KEYS=Object\.freeze\(\{([\s\S]*?)\}\);/.exec(read('core/oaif200-validate.mjs'))[1]),
  'the MEMBER_KEYS read is live, not an empty match');
 const profiles=JSON.parse(read('examples/oaif-2.0.0/schemas/profiles.json'));
 const contract=parseControlledYaml(read('examples/oaif-2.0.0/examples/temperature.yaml'));
 const clean=validateContract({contract,profilesDocument:profiles});
 assert.equal(clean.ok,true,'the untouched vendored contract must validate clean: '+JSON.stringify(codesOf(clean)));
 const withOutcomes=JSON.parse(JSON.stringify(contract));
 withOutcomes.members.temperature.outcomes=[...outcomes()];
 const report=validateContract({contract:withOutcomes,profilesDocument:profiles});
 assert.equal(report.ok,false,'a member declaring the twelve categories must not validate in Studio');
 assert.ok(reportHasFinding(report,'MEMBER_UNKNOWN_KEY'),
  'the refusal must come from the member key table: '+JSON.stringify(codesOf(report)));
});

test('the gate is live: an unmapped value in either list is refused',()=>{
 const clone=()=>JSON.parse(JSON.stringify(record));
 baseline();
 // 1. A provider status added to the vocabulary with no mapping row.
 assert.throws(()=>audit({record:clone(),providerStatus:[...statuses(),'pausing'],outcomeTokens:outcomes()}),
  /provider status pausing is in the vocabulary and mapped by nothing/);
 // 2. A provider status dropped from the vocabulary while the record still maps it.
 assert.throws(()=>audit({record:clone(),providerStatus:statuses().filter(t=>t!=='running'),outcomeTokens:outcomes()}),
  /record maps provider status running, which the vocabulary no longer has/);
 // 3. A contract outcome added to the authority list with no mapping row.
 assert.throws(()=>audit({record:clone(),providerStatus:statuses(),outcomeTokens:[...outcomes(),'deferred']}),
  /contract outcome deferred is in the authority list and mapped by nothing/);
 // 4. A contract outcome removed from the authority list while the record still carries it.
 assert.throws(()=>audit({record:clone(),providerStatus:statuses(),outcomeTokens:outcomes().filter(t=>t!=='stale')}),
  /record maps contract outcome stale, which the authority list no longer has/);
 // 5. An edge that names a category the authority list does not admit, and a record row the list still needs.
 const outsideVocabulary=clone();outsideVocabulary.provider_status.find(row=>row.token==='succeeded').satisfies=['victory'];
 assert.throws(()=>audit({record:outsideVocabulary,providerStatus:statuses(),outcomeTokens:outcomes()}),
  /claims the outcome victory, which the authority list does not admit/);
 const narrowed=clone();narrowed.contract_outcomes=narrowed.contract_outcomes.filter(row=>row.token!=='accepted');
 assert.throws(()=>audit({record:narrowed,providerStatus:statuses(),outcomeTokens:outcomes()}),
  /contract outcome accepted is in the authority list and mapped by nothing/);
 // 6. A shared spelling promoted from a conditional edge to an unconditional equivalence.
 const promoted=clone();promoted.provider_status.find(row=>row.token==='cancelled').disposition='equivalence';
 assert.throws(()=>audit({record:promoted,providerStatus:statuses(),outcomeTokens:outcomes()}),
  /outside the closed set/, 'the disposition vocabulary must be closed against an equivalence');
 const smuggled=clone();smuggled.provider_status.find(row=>row.token==='succeeded').condition='equivalent to the outcome by spelling';
 assert.throws(()=>audit({record:smuggled,providerStatus:statuses(),outcomeTokens:outcomes()}),
  /asserts an equivalence/);
 // 7. A one-sided edge: the status claims an outcome the outcome row does not accept back.
 const oneSided=clone();oneSided.provider_status.find(row=>row.token==='queued').satisfies=['rejected'];
 assert.throws(()=>audit({record:oneSided,providerStatus:statuses(),outcomeTokens:outcomes()}),
  /in one direction only|carries an outcome|claims the outcome/,
  'queued taking on an outcome must fail, in whichever guard catches it first');
 // 8. A fabricated citation and a non-core citation, so the evidence cannot be decoration.
 const fake=clone();fake.provider_status[0].evidence='core/contracts.mjs:999999';
 assert.throws(()=>audit({record:fake,providerStatus:statuses(),outcomeTokens:outcomes()}),/outside the 1\.\./);
 const vague=clone();vague.contract_outcomes.find(row=>row.token==='stale').evidence='somewhere in the design';
 assert.throws(()=>audit({record:vague,providerStatus:statuses(),outcomeTokens:outcomes()}),/no core\/ citation/);
 // None of the above may have touched what is on disk or in the imported constants.
 baseline();
 assert.deepEqual([...OPERATION_STATUS],['queued','running','succeeded','failed','cancelled']);
 assert.deepEqual([...statuses()],record.provider_status.map(row=>row.token));
});
