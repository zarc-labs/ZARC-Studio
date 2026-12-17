// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateScenarioAssertions,evaluateScenarioAssertions} from '../studio/analysis.mjs';
const check=(testId,field,min,max)=>({testId,field,min,max});
const result=(vehicle={speed:2,energy:0},total=1)=>({version:1,frames:Array.from({length:Math.min(total,256)},()=>({})),dropped:Math.max(0,total-256),final:{clock:{elapsedMs:total*100},model:{metadata:{vehicleModel:'si-motion/1'},vehicle}}});
test('synthetic assertions retain user test identity, inclusive limits and actual units',()=>{
 const rows=[check('T-1','speed',2,2),check('T-2','energy',0,1)],before=JSON.stringify(rows),output=result(),report=evaluateScenarioAssertions(rows,output,1);
 assert.equal(report.status,'PASS');assert.equal(report.results[0].actual,2);assert.equal(report.results[0].unit,'m/s');assert.equal(report.results[1].actual,0);assert.equal(report.results[1].unit,'kWh');assert.equal(report.results[0].testId,'T-1');assert.equal(JSON.stringify(rows),before);
 assert.equal(evaluateScenarioAssertions([check('fail','speed',3,4)],output,1).status,'FAIL');
});
test('missing final fields and empty expectations never imply pass',()=>{
 const output=result({speed:NaN});assert.equal(evaluateScenarioAssertions([],output,1).status,'NOT RUN');
 const r=evaluateScenarioAssertions([check('missing','speed',0,1),check('missing-energy','energy',0,1)],output,1);
 assert.equal(r.status,'NOT RUN');assert.deepEqual(r.results.map(x=>[x.actual,x.status]),[[null,'NOT RUN'],[null,'NOT RUN']]);
 assert.equal(evaluateScenarioAssertions([check('fail','speed',0,1),check('missing','energy',0,1)],result({speed:2}),1).status,'FAIL');
});
test('assertion admission rejects duplicate, malformed and unbounded definitions',()=>{
 const valid=check('test','speed',0,10);
 for(const invalid of [null,{},Array(1),[valid,valid],[{...valid,field:'constructor'}],[{...valid,min:Infinity}],[{...valid,min:11}],[{...valid,max:'10'}],[{...valid,script:'x'}],[{...valid,testId:'bad id'}],Array.from({length:65},(_,i)=>check('T'+i,'speed',0,1))])assert.throws(()=>validateScenarioAssertions(invalid));
});
test('completed worker retention and SI model identity are checked before evaluation',()=>{
 const output=result({speed:2},300);assert.equal(evaluateScenarioAssertions([check('T','speed',1,3)],output,300).status,'PASS');
 for(const invalid of [{...output,version:2},{...output,dropped:0},{...output,frames:[]},{...output,final:{...output.final,clock:{elapsedMs:1}}},{...output,final:{...output.final,model:{...output.final.model,metadata:{vehicleModel:'legacy'}}}}])assert.throws(()=>evaluateScenarioAssertions([],invalid,300));
 assert.throws(()=>evaluateScenarioAssertions([],output,0));
});
