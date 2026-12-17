/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiagnosticSession,SESSION_KINDS,RESPONSE,VIRTUAL_SERVICES,statusMaskToInterpretation,interpretationToStatusMask} from '../diagnostics/session.mjs';
import {createDtcMemory,validateFreezeFrame} from '../diagnostics/dtc.mjs';

function target(){
 const faults=[{code:'P01A0',state:'ACTIVE'}];
 return {listFaultMemory:()=>faults.map(f=>({...f})),clearFaultMemory:()=>{faults.length=0;return [{code:'P01A0',cleared:true}];},health:()=>({schema:'zarc-studio.ecu-health-report/1',informationClass:'SIMULATED',environmentId:'t',ecus:[{ecuId:'e0',label:'E0',state:'DEGRADED',activeFaults:['f1']}],activeFaultCount:1,interpretation:'virtual',isolationLabel:'VIRTUAL_ONLY',acceptance:'NOT RUN'})};
}

test('session kinds and states are the virtual equivalents only',()=>{
 assert.deepEqual([...SESSION_KINDS],['default','extended','programming']);
 const session=createDiagnosticSession({sessionId:'s1',target:target()});
 assert.equal(session.kind,'default');
 assert.equal(session.state,'offline');
});

test('virtual service requests follow the session sequence rules',()=>{
 const session=createDiagnosticSession({sessionId:'s2',target:target()});
 const early=session.request('read-fault-memory',null,0);
 assert.equal(early.response,RESPONSE.conditionsNotCorrect);
 const started=session.request('session-control',{action:'start'},10);
 assert.equal(started.response,RESPONSE.positive);
 assert.equal(started.state,'active');
 const again=session.request('session-control',{action:'start'},20);
 assert.equal(again.response,RESPONSE.requestSequenceError);
 const read=session.request('read-fault-memory',null,30);
 assert.equal(read.response,RESPONSE.positive);
 assert.equal(read.faultMemory.length,1);
 const clearDefault=session.request('clear-fault-memory',null,40);
 assert.equal(clearDefault.response,RESPONSE.securityAccessDenied);
 const escalated=session.request('session-control',{action:'set-kind',kind:'extended'},50);
 assert.equal(escalated.response,RESPONSE.positive);
 assert.equal(escalated.kind,'extended');
 const cleared=session.request('clear-fault-memory',null,60);
 assert.equal(cleared.response,RESPONSE.positive);
 const programming=session.request('session-control',{action:'set-kind',kind:'programming'},70);
 assert.equal(programming.response,RESPONSE.positive);
 assert.equal(programming.kind,'programming');
 const downgraded=session.request('session-control',{action:'set-kind',kind:'default'},80);
 assert.equal(downgraded.response,RESPONSE.securityAccessDenied);
 const unsupported=session.request('write-anything',null,90);
 assert.equal(unsupported.response,RESPONSE.serviceNotSupported);
 assert.equal(session.requestLog.length>=10,true);
});

test('service-state inspection states admissions and refusals',()=>{
 const session=createDiagnosticSession({sessionId:'s3',target:target()});
 const state=session.request('inspect-service-state',null,0);
 assert.equal(state.response,RESPONSE.positive);
 assert.equal(state.kind,'default');
 assert.equal(state.writeAuthority,false);
 for(const service of VIRTUAL_SERVICES)assert.equal(typeof state.admittedServices[service],'string');
});

test('session clock is explicit and monotonic',()=>{
 const session=createDiagnosticSession({sessionId:'s4',target:target()});
 assert.throws(()=>session.request('inspect-service-state',null,'now'),/clock/i);
 session.request('inspect-service-state',null,100);
 assert.throws(()=>session.request('inspect-service-state',null,99),/backwards/i);
});

test('diagnostic status masks round-trip through interpretation',()=>{
 const mask=statusMaskToInterpretation(0b10001111);
 assert.equal(mask.bits.testFailed,true);
 assert.equal(mask.bits.confirmedDTC,true);
 assert.equal(mask.summary,'CONFIRMED_FAULT');
 assert.equal(interpretationToStatusMask(mask),0b10001111);
 assert.throws(()=>statusMaskToInterpretation(256),/mask/i);
 assert.throws(()=>statusMaskToInterpretation(-1),/mask/i);
});

test('DTC memory raises, captures one freeze frame and interprets status',()=>{
 const memory=createDtcMemory();
 const first=memory.raise({codeValue:'P01A0',statusMask:0b00000110,timeMs:100,freezeFrame:[{name:'coolant',value:97.5,unit:'C'}]});
 assert.equal(first.occurrences.testFailedCounter,1);
 assert.equal(first.freezeFrame.length,1);
 assert.equal(first.statusInterpretation.bits.testFailed,true);
 const second=memory.raise({codeValue:'P01A0',statusMask:0b00000110,timeMs:200,freezeFrame:[{name:'coolant',value:98,unit:'C'}]});
 assert.equal(second.occurrences.testFailedCounter,2);
 // The since-clear failure counter tracks every raise and is not vacuous.
 assert.equal(second.occurrences.testFailedSinceClearCounter,2);
 // The freeze frame is captured once, on the first occurrence.
 assert.equal(second.freezeFrame[0].value,97.5);
 memory.completeOperationCycle();
 const confirmed=memory.get('P01A0');
 assert.equal(confirmed.statusInterpretation.bits.confirmedDTC,true);
 assert.equal(confirmed.statusInterpretation.bits.pendingDTC,false);
 const cleared=memory.clear();
 assert.equal(cleared.length,1);
 // The cleared snapshot carries the counter as it stood at clear time; the
 // live entry is reset, so the since-clear count starts over after a clear.
 assert.equal(cleared[0].occurrences.testFailedSinceClearCounter,2);
 assert.equal(memory.get('P01A0').occurrences.testFailedSinceClearCounter,0);
 assert.equal(memory.get('P01A0').statusInterpretation.bits.confirmedDTC,false);
 assert.throws(()=>memory.raise({codeValue:'ZZ01A0',timeMs:300}),/code/i);
 assert.throws(()=>memory.raise({codeValue:'P01A0',timeMs:100}),/backwards/i);
});

test('freeze frames are bounded and rejected when malformed',()=>{
 assert.throws(()=>validateFreezeFrame([]),/population/i);
 assert.throws(()=>validateFreezeFrame(Array.from({length:17},(_,i)=>({name:'n'+i,value:1,unit:'C'}))),/population/i);
 assert.throws(()=>validateFreezeFrame([{name:'n',value:'hot',unit:'C'}]),/sample/i);
});