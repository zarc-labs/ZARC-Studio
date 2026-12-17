/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulateDiagnosticBench,interpretRecordedObdSample} from '../diagnostics/virtual-ecu.mjs';
const bench=samples=>({schema:'zarc-studio.synthetic-ecu/1',datasetId:'bench',samples});
const row=(timeMs,temperatureC,available=true)=>({timeMs,temperatureC,available});
const obd=(pid,bytes)=>({schema:'zarc-studio.recorded-obd-sample/1',origin:'RECORDED_UNVERIFIED',pid,bytes});
test('synthetic thermal scenario produces stable fault and freeze-frame history',()=>{
 const input=bench([row(0,20),row(10,100),row(20,120),row(30,99),row(40,105)]);
 const result=simulateDiagnosticBench(input);assert.deepEqual(result,simulateDiagnosticBench(input));assert.equal(result.origin,'SYNTHETIC');assert.deepEqual(result.faults.map(f=>[f.state,f.freezeFrame[0].value]),[['HISTORICAL',100],['ACTIVE',105]]);assert.equal(result.messages.length,5);
});
test('unavailable observations do not imply recovery',()=>{
 const r=simulateDiagnosticBench(bench([row(0,110),row(1,20,false)]));assert.equal(r.faults[0].state,'UNKNOWN');assert.equal(r.ecus[0].state,'UNAVAILABLE');
});
test('synthetic model rejects invalid time, sample, and scope',()=>{
 for(const input of [bench([]),bench([row(1,20),row(1,20)]),bench([row(1,216)]),bench([row(1,20,1)]),bench(Array(257).fill(row(1,20))),{...bench([row(0,1)]),target:'live'}])assert.throws(()=>simulateDiagnosticBench(input),TypeError);
});
test('recorded OBD subset decodes only explicit educational parameter bytes',()=>{
 for(const [pid,bytes,value,unit] of [['04',[255],100,'percent'],['05',[80],40,'C'],['0C',[31,64],2000,'rpm'],['0D',[80],80,'km/h']]){const r=interpretRecordedObdSample(obd(pid,bytes));assert.equal(r.value,value);assert.equal(r.unit,unit);assert.equal(r.acceptance,'NOT RUN');assert.equal(r.liveConnection,false);}
});
test('unsupported, malformed and purported live OBD data fail closed',()=>{
 assert.equal(interpretRecordedObdSample(obd('FF',[0])).status,'UNSUPPORTED');
 for(const input of [obd('0C',[1]),obd('05',[256]),obd('05',new Array(1)),{...obd('05',[0]),origin:'LIVE'},obd('5',[0])])assert.throws(()=>interpretRecordedObdSample(input),TypeError);
});
