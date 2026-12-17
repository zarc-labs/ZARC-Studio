// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Requirement → recorded test → retained evidence chain under one project
   identity. Synthetic rows plus the real controlled registers pin the join
   contract; every result stays a declaration, never an execution or verdict. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrace} from '../requirements/trace-model.mjs';
import {requirementEvidenceChain} from '../studio/analysis.mjs';

const sha=v=>v.repeat(64);
const identity={projectId:'PRJ-DEMO',projectSha256:sha('a')};
const reference=over=>({kind:'LOCAL_SYNTHETIC_RUN',sha256:sha('b'),bytes:128,configurationSha256:sha('a'),requirementId:'STU-DEMO-001',verificationId:'V-STU-DEMO-001',...over});
const row=over=>({id:'STU-DEMO-001',verificationId:'V-STU-DEMO-001',method:'test',tracePresent:true,evidencePresent:true,evidenceRecord:{state:'TESTED',verification_id:'V-STU-DEMO-001'},tests:['tests/demo.test.mjs'],directTestSelectors:['tests/demo.test.mjs::case'],gaps:[],...over});

test('a bound retained reference completes the chain without asserting execution',()=>{
 const report=requirementEvidenceChain([row()], [reference()], identity);
 assert.equal(report.schema,'zarc-studio.requirement-evidence-chain/1');
 assert.equal(report.projectId,identity.projectId);
 const [chain]=report.rows;
 assert.equal(chain.status,'RECORDED_CHAIN');
 assert.deepEqual(chain.candidateTests,['tests/demo.test.mjs','tests/demo.test.mjs::case']);
 assert.deepEqual(chain.evidenceRecord,{state:'TESTED',integrity:'NOT CHECKED'});
 assert.deepEqual(chain.identity,{bound:1,foreign:0});
 assert.equal(chain.execution,'NOT RUN');
 assert.equal(report.execution,'NOT RUN');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.classification,'DECLARED REGISTER AND RETAINED METADATA ONLY');
 assert.equal(report.counts.recordedChain,1);
});
test('same-project evidence cannot be assigned to an unrelated requirement',()=>{
 const unrelated=row({id:'STU-DEMO-002',verificationId:'V-STU-DEMO-002',evidenceRecord:{state:'TESTED',verification_id:'V-STU-DEMO-002'}});
 const generic=reference({requirementId:undefined,verificationId:undefined});
 const first=requirementEvidenceChain([row(),unrelated],[reference()],identity);
 assert.equal(first.rows[0].status,'RECORDED_CHAIN');
 assert.equal(first.rows[1].status,'NO_IDENTITY_BOUND_REFERENCE');
 assert.deepEqual(first.rows[1].retainedReferences,[]);
 assert.equal(requirementEvidenceChain([row()],[generic],identity).counts.recordedChain,0);
 assert.throws(()=>requirementEvidenceChain([row({evidenceRecord:{state:'TESTED',verification_id:'OTHER'}})],[reference()],identity),/Mismatched evidence verification identity/);
});
test('foreign, missing-trace and missing-evidence states stay explicit',()=>{
 const foreign=requirementEvidenceChain([row()], [reference({configurationSha256:sha('c')})], identity);
 assert.equal(foreign.rows[0].status,'NO_IDENTITY_BOUND_REFERENCE');
 assert.deepEqual(foreign.rows[0].identity,{bound:0,foreign:1});
 assert.equal(foreign.counts.foreignReferences,1);
 const noTrace=requirementEvidenceChain([row({tracePresent:false,gaps:['MISSING_TRACE']})], [], identity);
 assert.equal(noTrace.rows[0].status,'TRACE_MISSING');
 const noEvidence=requirementEvidenceChain([row({evidencePresent:false,evidenceRecord:null,gaps:['MISSING_EVIDENCE_RECORD']})], [], identity);
 assert.equal(noEvidence.rows[0].status,'EVIDENCE_RECORD_MISSING');
 assert.equal(noEvidence.rows[0].evidenceRecord,null);
 assert.deepEqual(noEvidence.counts,{requirements:1,traceMissing:0,evidenceRecordMissing:1,recordedChain:0,identityBoundReferences:0,foreignReferences:0});
});
test('identity, references and rows are validated strictly',()=>{
 assert.throws(()=>requirementEvidenceChain([row()], [], {projectId:'',projectSha256:sha('a')}),/Invalid project identity/);
 assert.throws(()=>requirementEvidenceChain([row()], [], {projectId:'PRJ'}),/Invalid project identity/);
 assert.throws(()=>requirementEvidenceChain([], [reference()], identity),/Invalid trace row set/);
 assert.throws(()=>requirementEvidenceChain([row(),row()], [], identity),/duplicate trace requirement/);
 assert.throws(()=>requirementEvidenceChain([row()], [reference(),reference()], identity),/duplicate retained evidence reference/);
 assert.throws(()=>requirementEvidenceChain([row()], [reference({kind:'UNKNOWN_KIND'})], identity),/retained evidence reference/);
 assert.throws(()=>requirementEvidenceChain([row()], [reference({bytes:'128'})], identity),/retained evidence reference/);
 assert.throws(()=>requirementEvidenceChain([row({evidencePresent:false})], [], identity),/Inconsistent evidence presence/);
 assert.throws(()=>requirementEvidenceChain([row({tests:['x','x']})], [], identity),/Invalid trace tests/);
});
test('the real controlled registers feed the chain without promoting verdicts',()=>{
 const data=['register','trace','evidence','features','upstream-baseline'].map(n=>JSON.parse(readFileSync(new URL('../requirements/'+n+'.json',import.meta.url),'utf8')));
 const trace=buildTrace(...data);
 const report=requirementEvidenceChain(trace.rows, [], identity);
 assert.equal(report.counts.requirements,trace.rows.length);
 assert.equal(report.rows.length,trace.rows.length);
 assert.deepEqual(report.rows.map(r=>r.requirementId),trace.rows.map(r=>r.id));
 for(const [chain,source] of report.rows.map((c,i)=>[c,trace.rows[i]])){
  assert.equal(chain.verificationId,source.verificationId);
  assert.equal(chain.method,source.method);
  assert.deepEqual(chain.gaps,source.gaps);
  assert.deepEqual(chain.candidateTests,[...new Set([...source.tests,...source.directTestSelectors])].sort());
  assert.equal(chain.execution,'NOT RUN');
  assert.equal(chain.evidenceRecord===null,!source.evidencePresent);
  if(chain.evidenceRecord)assert.equal(chain.evidenceRecord.integrity,'NOT CHECKED');
  assert.ok(['TRACE_MISSING','EVIDENCE_RECORD_MISSING','NO_IDENTITY_BOUND_REFERENCE','RECORDED_CHAIN'].includes(chain.status));
 }
 assert.equal(report.counts.recordedChain,0);
});
test('the chain is deterministic and frozen',()=>{
 const references=[reference(),reference({sha256:sha('d'),kind:'INSPECTED_REGRESSION_REVIEW'})];
 const first=requirementEvidenceChain([row()],references,identity);
 assert.deepEqual(first,requirementEvidenceChain([row()],references,identity));
 assert.ok(Object.isFrozen(first));
 assert.ok(Object.isFrozen(first.rows));
 assert.ok(Object.isFrozen(first.rows[0]));
 assert.ok(Object.isFrozen(first.rows[0].retainedReferences));
 assert.equal(first.counts.identityBoundReferences,2);
 assert.equal(first.counts.foreignReferences,0);
});