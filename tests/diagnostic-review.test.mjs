/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateDataset,createDiagnosticReview,runDiagnosticChecks} from '../diagnostics/review.mjs';
const fixture=()=>({schema:'zarc-studio.synthetic-diagnostics/1',origin:'SYNTHETIC',datasetId:'example',ecus:[{id:'body',label:'Body model',state:'UNKNOWN'}],definitions:[{code:'local-1',label:'Synthetic observation'}],faults:[{id:'f1',ecu:'body',code:'local-1',state:'ACTIVE',freezeFrame:[{name:'example',value:12,unit:'percent'}]},{id:'f2',ecu:'body',code:'unlisted',state:'UNKNOWN',freezeFrame:null}],messages:[{sequence:0,timeMs:2,ecu:'body',label:'Synthetic read'},{sequence:1,timeMs:3,ecu:'body',label:'Synthetic response'}]});
test('offline catalog, unknown codes and missing freeze frames remain explicit',()=>{
 const input=fixture(),r=createDiagnosticReview(input);assert.equal(r.describe().writeAuthority,false);assert.equal(r.read('faults')[1].interpretation,'UNKNOWN_CODE');assert.equal(r.read('freeze-frames')[1].availability,'UNAVAILABLE');assert.equal(r.read('session-status').physicalHealth,'UNKNOWN');const a=r.read('inventory');a[0].state='AVAILABLE';assert.equal(r.read('inventory')[0].state,'UNKNOWN');assert.equal(r.read('report').acceptance,'NOT RUN');
});
test('state changing operations are refused, audit is bounded, closed review cannot read',()=>{
 const r=createDiagnosticReview(fixture(),{maxAudit:2});assert.throws(()=>r.read('write'),/Unsupported/);assert.equal(r.audit()[0].result,'REFUSED');r.read('inventory');assert.throws(()=>r.read('faults'),/Audit limit/);r.close();assert.throws(()=>r.read('inventory'),/closed/);
});
test('malformed, excessive, cross-ECU, or non-synthetic inputs fail closed',()=>{
 for(const mutate of [x=>x.origin='LIVE',x=>x.extra=true,x=>x.ecus.push(x.ecus[0]),x=>x.faults[0].ecu='other',x=>x.faults[0].freezeFrame[0].value=Infinity,x=>x.messages[1].timeMs=1,x=>x.messages[1].sequence=0,x=>delete x.faults[0],x=>x.messages=Array(513).fill(x.messages[0])]){const x=fixture();mutate(x);assert.throws(()=>validateDataset(x),TypeError);}
});
test('authored offline checks preserve both positive and negative outcomes deterministically',()=>{
 const steps=[{operation:'inventory',expectedCount:1},{operation:'faults',expectedCount:0}];const a=runDiagnosticChecks(fixture(),steps);assert.deepEqual(a.checks.map(x=>x.result),['PASS','FAIL']);assert.equal(a.acceptance,'NOT RUN');assert.deepEqual(a,runDiagnosticChecks(fixture(),steps));assert.throws(()=>runDiagnosticChecks(fixture(),[{operation:'reset',expectedCount:1}]),TypeError);
});
