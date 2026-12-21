// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngineeringProvider} from '../core/assistant-engineering.mjs';
const provider=createEngineeringProvider(),signal=new AbortController().signal;
const item=(kind,value,id=kind)=>({id,kind,label:kind,revision:'fixture',text:typeof value==='string'?value:JSON.stringify(value)});
const run=(task,context,question='review temperature')=>provider.respond({task,context,question},signal);
test('declared load and dependency context without inferred runtime measurements',async()=>{
 const x=item('configuration',{name:'Fixture',architecture:'zonal',ecus:[{id:'a',cpu:100,enabled:true}],services:[{id:'s',ecu:'a',cpu:30,requires:['absent']}],links:[]});
 const r=await run('configuration-review',[x]);assert.match(r.answer,/remaining 70/);assert.match(r.answer,/references: 1/);assert.deepEqual(r.citations,['configuration']);assert.equal(r.proposal,null);
});
test('controlled requirements, gaps and unexecuted tests',async()=>{
 const x=item('requirement',{id:'R-1',statement:'Report temperature',acceptance:'Temperature observable',verificationId:'V-1',tracePresent:true,evidencePresent:false,integrity:'NO RECORD',gaps:['MISSING_EVIDENCE_RECORD']});
 assert.match((await run('requirement-explanation',[x])).answer,/Temperature observable/);
 assert.match((await run('traceability',[x])).answer,/MISSING_EVIDENCE_RECORD/);
 assert.match((await run('test-suggestions',[x])).answer,/NOT RUN/);
});
test('reported statistics and scenario remain declared, never invented',async()=>{
 const m=item('measurement',{definition:{localId:'temp',unit:'C',clockDomain:'fixture'},retainedWindowSamples:2,omittedWindowSamples:0,statistics:{min:10,max:20,mean:15}});
 assert.match((await run('measurement-interpretation',[m])).answer,/mean: 15/);
 const s=item('simulation',{scenario:'brake',frames:4,dropped:0,final:{speed:0}});assert.match((await run('simulation-explanation',[s])).answer,/speed=0/);
 assert.match((await run('measurement-interpretation',[])).answer,/No matching/);
});
test('redacted artifacts excluded, selected citations only, no automatic edits',async()=>{
 const x=item('document','temperature sensor'),secret=item('notes','[REDACTED: withheld]');
 const r=await run('document-search',[x,secret]);assert.deepEqual(r.citations,['document']);assert.doesNotMatch(r.answer,/withheld/);
 assert.equal((await run('source-proposal',[item('source','int main(){}')])).proposal,null);
 const d=await run('documentation',[item('notes','review')]);assert.equal(d.proposal.kind,'notes');assert.match(d.proposal.after,/NOT RUN/);
});

test('exact explicit offline proposals; ambiguous and unsupported changes refused',async()=>{
 const x=item('source','int value=1;');
 let r=await run('source-proposal',[x],JSON.stringify({find:'value=1',replace:'value=2'}));
 assert.equal(r.proposal.after,'int value=2;');assert.equal(r.proposal.before,x.text);
 r=await run('source-proposal',[item('source','aa aa')],JSON.stringify({find:'aa',replace:'bb'}));assert.equal(r.proposal,null);
 r=await run('configuration-proposal',[item('configuration',{name:'Old',ecus:[],services:[]})],JSON.stringify({name:'New'}));assert.equal(JSON.parse(r.proposal.after).name,'New');
 r=await run('configuration-proposal',[item('configuration',{name:'Old',ecus:[],services:[]})],JSON.stringify({name:'New',ecus:[]}));assert.equal(r.proposal,null);
});
test('all twenty-one declared task handlers return bounded unverified assistance without context',async()=>{
 for(const task of ['document-search','requirement-explanation','architecture-explanation','dependency-analysis','configuration-review','hardware-allocation','code-explanation','compiler-diagnostics','measurement-interpretation','simulation-explanation','traceability','verification-gap-explanation','test-suggestions','documentation','review-summary','configuration-proposal','source-proposal','requirement-quality','architecture-suggestions','log-summary','evidence-search']){
  const r=await run(task,[]);assert.ok(r.answer.length>0&&r.answer.length<=12000);assert.deepEqual(r.citations,[]);assert.equal(r.proposal,null);assert.match(r.uncertainty,/No test/);
 }
});

test('requirements quality and evidence search flag review gaps without a verdict',async()=>{
 const x=item('requirement',{id:'R-2',statement:'System shall be fast',acceptance:'',verificationId:'V-2',recordedEvidence:'NOT RUN',integrity:'NOT CHECKED',evidenceInputs:['evidence/fixture.json'],directTestSelectors:['tests/fixture.test.mjs::candidate']});
 const q=await run('requirement-quality',[x]);assert.match(q.answer,/ambiguous terms: fast/);assert.match(q.answer,/missing acceptance criterion/);assert.equal(q.proposal,null);
 const e=await run('evidence-search',[x]);assert.match(e.answer,/evidence\/fixture.json/);assert.match(e.answer,/NOT RUN/);assert.equal(e.proposal,null);
});
test('architecture comparisons use declared capacity only and log summaries are bounded',async()=>{
 const x=item('configuration',{name:'Fixture',architecture:'zonal',ecus:[{id:'a',cpu:100,enabled:false,capabilities:['simulation']},{id:'b',cpu:100,enabled:true,capabilities:['simulation']},{id:'c',cpu:15,enabled:true,capabilities:['simulation']}],services:[{id:'s',ecu:'a',cpu:30,requires:[]}],links:[]});
 const a=await run('architecture-suggestions',[x]);assert.match(a.answer,/non-enabled declared ECU a/);assert.match(a.answer,/b remaining after hypothetical move 70/);assert.doesNotMatch(a.answer,/c remaining after hypothetical move/);assert.equal(a.proposal,null);
 const l=await run('log-summary',[item('diagnostic','error: first\nwarning: second\nordinary')]);assert.match(l.answer,/error=1/);assert.match(l.answer,/warning=1/);assert.match(l.answer,/unclassified=1/);
});

test('verification-gap explanation reports declared gaps and refuses unanswerable input without a verdict',async()=>{
 const row={id:'STU-X-001',statement:'Report temperature',acceptance:'Temperature observable',verificationId:'V-STU-X-001',method:'test',recordedEvidence:'NOT RUN',tracePresent:true,evidencePresent:false,integrity:'NO RECORD',gaps:['MISSING_EVIDENCE_RECORD','NO_DIRECT_SOURCE_TRACE']};
 const bound={...item('requirement',row,'req:STU-X-001'),revision:'sha256:'+'a'.repeat(64)};
 const session=item('requirement',row,'req:STU-X-002');
 const broken={id:'req:broken',kind:'requirement',label:'broken',revision:'fixture',text:'not json'};
 const r=await run('verification-gap-explanation',[bound,session,broken],'why is STU-X-001 unverified?');
 assert.equal(r.classification,'UNVERIFIED_ASSISTANCE');
 assert.match(r.answer,/STU-X-001 \(verification V-STU-X-001, method test\)/);
 assert.match(r.answer,/recorded evidence NOT RUN/);
 assert.match(r.answer,/evidence status NOT RUN/);
 assert.match(r.answer,/MISSING_EVIDENCE_RECORD: no evidence record is registered/);
 assert.match(r.answer,/NO_DIRECT_SOURCE_TRACE: no direct source trace is recorded/);
 assert.ok(r.answer.includes('sha256:'+'a'.repeat(64)+' is sha256 digest-bound'));
 assert.match(r.answer,/host session revision, not digest-bound/);
 assert.match(r.answer,/Record refused: the admitted text is not a parseable trace row/);
 assert.match(r.answer,/Missing links remain gaps, not passing evidence/);
 assert.match(r.answer,/acceptance: NOT RUN\.$/);
 assert.equal(r.proposal,null);
 assert.doesNotMatch(r.answer,/requirement is verified|verified verdict|acceptance granted/);
 const refused=await run('verification-gap-explanation',[],'why is anything unverified?');
 assert.match(refused.answer,/Refused: no admitted requirement trace record/);
 assert.deepEqual(refused.citations,[]);
 const noId=await run('verification-gap-explanation',[item('requirement',{statement:'x'},'req:no-id')]);
 assert.match(noId.answer,/missing an id or verificationId/);
 const recorded=await run('verification-gap-explanation',[item('requirement',{id:'STU-X-002',verificationId:'V-STU-X-002',method:'review',recordedEvidence:'INTERNAL REVIEW',integrity:'NOT CHECKED',gaps:[]},'req:STU-X-002')]);
 assert.match(recorded.answer,/No declared gaps on this record/);
 assert.match(recorded.answer,/declared reference, not independently verified evidence/);
 const doc={id:'doc:'+'b'.repeat(64)+':0',kind:'document',label:'trace.json [0–120]',revision:'sha256:'+'b'.repeat(64),text:'{"requirement_id":"STU-X-001","evidence":"NOT RUN"}'};
 const d=await run('verification-gap-explanation',[doc,session],'why is STU-X-001 unverified?');
 assert.ok(d.answer.includes('sha256:'+'b'.repeat(64)));
 assert.ok(d.answer.includes('trace.json [0–120]'));
 assert.match(d.answer,/Recorded reference only; not independently verified evidence/);
});

test('every offline engineering answer carries the record-level unverified-assistance classification',async()=>{
 for(const task of ['traceability','verification-gap-explanation','evidence-search','document-search']){
  const r=await run(task,[item('requirement',{id:'R-1',statement:'s',acceptance:'a',verificationId:'V-1',tracePresent:true,evidencePresent:false,integrity:'NO RECORD',gaps:[]})]);
  assert.equal(r.classification,'UNVERIFIED_ASSISTANCE');
 }
});
