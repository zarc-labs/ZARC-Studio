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
