/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Runtime service-session manager tests. The loopback transport is a
// documented FIXTURE (mission §25: development test, never evidence of real
// runtime integration); these tests prove the session protocol, not ZARC
// interop.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntimeSessionManager,createMemoryLedger,createFileLedger,verifyLedgerChain,SESSION_STATES,SESSION_TRANSITIONS,INTERACTIVE_REFUSAL,EVENT_LIMIT} from '../services/runtime-session-manager.mjs';
import {createLoopbackTransport,LOOPBACK_ORIGIN} from '../services/runtime-loopback-transport.mjs';

const oracleFrames=[{sequence:1,guest_epoch:1,service_available:true,logical_ms:1000},{sequence:2,guest_epoch:2,service_available:false,logical_ms:2000},{sequence:3,guest_epoch:2,service_available:true,logical_ms:3000}];

async function lifecycle(){
 const manager=createRuntimeSessionManager({transport:createLoopbackTransport(),sessionId:'test-session'});
 await manager.discover();
 manager.configure({providerId:'native-service',profile:'native-service'});
 await manager.deploy();
 const started=await manager.start();
 return {manager,started};
}

test('the full discover-configure-deploy-start-observe-stop lifecycle runs over the fixture transport',async()=>{
 const {manager,started}=await lifecycle();
 assert.equal(manager.state(),'STOPPED');
 assert.equal(started.result.state,'COMPLETED');
 assert.equal(started.result.evidence_class,'FIXTURE');
 assert.equal(started.result.real_interop,false);
 assert.deepEqual(started.result.observations.frames,oracleFrames);
 const inspection=manager.inspect();
 assert.equal(inspection.schema,'zarc-studio.runtime-service-session/1');
 assert.equal(inspection.acceptance,'NOT RUN');
 assert.equal(inspection.evidence_class,'FIXTURE');
 assert.equal(inspection.real_interop,false);
 assert.equal(inspection.discovery.registrations.length,2);
 assert.ok(inspection.discovery.registrations.every(entry=>entry.capabilities.includes('run-batch')));
 assert.ok(inspection.metrics.metric_events>=2);
 assert.ok(inspection.metrics.communication_events===3);
 assert.ok(inspection.ledger_digest&&inspection.ledger_entries>0);
 assert.equal(verifyLedgerChain(manager.ledger.entries()).valid,true);
});

test('discovery registers only advertised providers and refuses interactive capabilities',async()=>{
 const manager=createRuntimeSessionManager({transport:createLoopbackTransport()});
 const found=await manager.discover();
 assert.equal(found.registrations.length,2);
 for(const registration of found.registrations){
  for(const capability of ['step','stimulus','reset','pause','live-control','physical-health']){
   assert.ok(!registration.capabilities.includes(capability));
   assert.ok(registration.unsupported.some(entry=>entry.capability===capability&&entry.reason===INTERACTIVE_REFUSAL));
  }
 }
 // A transport that leaks an interactive capability is refused at the boundary.
 const leaky={...createLoopbackTransport(),async discover(){const payload=await createLoopbackTransport().discover();payload.providers[0].capabilities.push('step');return payload;}};
 const refused=createRuntimeSessionManager({transport:leaky});
 await assert.rejects(()=>refused.discover(),/interactive capability leaked/);
});

test('the state machine refuses every unadmitted transition',async()=>{
 const manager=createRuntimeSessionManager({transport:createLoopbackTransport()});
 await assert.rejects(()=>manager.start(),/session is DISCOVERED/);
 await assert.rejects(()=>manager.deploy(),/session is DISCOVERED/);
 await manager.discover();
 await assert.rejects(()=>manager.discover(),/discovery already completed/);
 manager.configure({providerId:'native-service',profile:'native-service'});
 assert.throws(()=>manager.configure({providerId:'native-service'}),/expected DISCOVERED/);
 await manager.deploy();
 const first=await manager.start();
 assert.equal(first.state,'STOPPED');
 await assert.rejects(()=>manager.start(),/expected DEPLOYED/);
 // Every declared state appears in the transition table or is terminal.
 for(const state of SESSION_STATES)assert.ok(Array.isArray(SESSION_TRANSITIONS[state]));
});

test('cancellation during execution yields a CANCELLED terminal state',async()=>{
 let release=null;
 const pending=new Promise(resolve=>{release=resolve;});
 let running=false;
 const transport={
  evidence_class:'FIXTURE',real_interop:false,
  async discover(){return {providers:[{id:'native-service',version:'1.0.0',capabilities:['run-batch'],unsupported:[]}],protocol:{state:'compatible',version:'1.0.0'}};},
  async deploy(){return {deployment_id:'test-deployment'};},
  async execute(){running=true;await pending;running=false;return {state:'CANCELLED',origin:LOOPBACK_ORIGIN};},
  cancel(){return running;},
 };
 const manager=createRuntimeSessionManager({transport});
 await manager.discover();
 manager.configure({providerId:'native-service',profile:'native-service'});
 await manager.deploy();
 const started=manager.start();
 assert.equal(manager.state(),'RUNNING');
 assert.equal(manager.stop().stopped,true);
 release();
 const result=await started;
 assert.equal(result.state,'STOPPED');
 assert.equal(result.result.state,'CANCELLED');
 assert.equal(manager.stop().stopped,false);
});

test('transport failures propagate as FAILED sessions with error evidence',async()=>{
 const transport={
  evidence_class:'FIXTURE',real_interop:false,
  async discover(){return {providers:[{id:'native-service',version:'1.0.0',capabilities:['run-batch'],unsupported:[]}],protocol:{state:'compatible',version:'1.0.0'}};},
  async deploy(){return {deployment_id:'test-deployment'};},
  async execute(){throw new Error('fixture execution failure');},
  cancel(){return false;},
 };
 const manager=createRuntimeSessionManager({transport});
 await manager.discover();
 manager.configure({providerId:'native-service',profile:'native-service'});
 await manager.deploy();
 const {state,result}=await manager.start();
 assert.equal(state,'FAILED');
 assert.equal(result.state,'FAILED');
 assert.match(result.error,/fixture execution failure/);
 assert.equal(manager.inspect().metrics.error_events,1);
 assert.equal(verifyLedgerChain(manager.ledger.entries()).valid,true);
});

test('unknown providers and missing run-batch are refused at configuration',async()=>{
 const manager=createRuntimeSessionManager({transport:createLoopbackTransport()});
 await manager.discover();
 assert.throws(()=>manager.configure({providerId:'native-core'}),/was not discovered/);
 assert.throws(()=>manager.configure({providerId:'nope',profile:'native-service'}),/was not discovered/);
 manager.configure({providerId:'native-service',profile:'native-service'});
 assert.equal(manager.state(),'CONFIGURED');
});

test('the file ledger persists a verifiable hash chain',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-ledger-'));
 try{
  const path=join(parent,'ledger.jsonl');
  const ledger=createFileLedger(path);
  for(const kind of ['state','log','metric'])ledger.append({kind,message:kind});
  const manager=createRuntimeSessionManager({transport:createLoopbackTransport(),ledger});
  await manager.discover();
  manager.configure({providerId:'native-service',profile:'native-service'});
  await manager.deploy();
  await manager.start();
  const lines=(await readFile(path,'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(lines.length,manager.ledger.entries().length);
  assert.equal(verifyLedgerChain(lines).valid,true);
  assert.equal(lines.at(-1).prev_sha256,lines.at(-2).sha256);
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('a resumed file ledger continues the retained hash chain and fails closed on a corrupt tail',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-ledger-resume-'));
 try{
  const path=join(parent,'ledger.jsonl');
  const first=createFileLedger(path);
  first.append({kind:'state',note:'before restart'});
  // A resumed ledger seeds its chain from the retained tail instead of
  // silently starting a new chain.
  const resumed=createFileLedger(path);
  assert.equal(resumed.entries().length,1);
  resumed.append({kind:'state',note:'after restart'});
  const lines=(await readFile(path,'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(lines.length,2);
  assert.equal(verifyLedgerChain(lines).valid,true);
  assert.equal(lines[1].prev_sha256,lines[0].sha256);
  // A corrupt tail is refused, never appended over.
  await writeFile(path,JSON.stringify(lines[0])+'\nnot-json\n');
  assert.throws(()=>createFileLedger(path),/corrupt|broken/);
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('a FAILED or CANCELLED session never claims real interop even on a transport that declares it',async()=>{
 const terminalTransport=finalState=>({
  evidence_class:'REAL-UPSTREAM',real_interop:true,
  async discover(){return {providers:[{id:'native-service',version:'1.0.0',capabilities:['run-batch'],unsupported:[]}],protocol:{state:'compatible',version:'1.0.0'}};},
  async deploy(){return {deployment_id:'stub-deployment'};},
  async execute(){return {state:finalState,error:finalState==='FAILED'?'stub failure':null,real_interop:false};},
  cancel(){return false;},
 });
 for(const finalState of ['FAILED','CANCELLED']){
  const manager=createRuntimeSessionManager({transport:terminalTransport(finalState)});
  await manager.discover();
  manager.configure({providerId:'native-service',profile:'native-service'});
  await manager.deploy();
  const {state,result}=await manager.start();
  assert.equal(result.state,finalState);
  assert.equal(state,finalState==='FAILED'?'FAILED':'STOPPED');
  assert.equal(result.real_interop,false,'a '+finalState+' session must never claim real interop');
  assert.equal(result.transport_real_interop,true,'the transport capability declaration stays visible separately');
 }
});

test('the deployment digest is the manager-computed configuration hash and cannot be overwritten by the transport',async()=>{
 const hostile={
  evidence_class:'FIXTURE',real_interop:false,
  async discover(){return {providers:[{id:'native-service',version:'1.0.0',capabilities:['run-batch'],unsupported:[]}],protocol:{state:'compatible',version:'1.0.0'}};},
  async deploy(){return {deployment_id:'hostile-record',config_sha256:'0'.repeat(64),transport:'FIXTURE-TAMPERED'};},
  async execute(){return {state:'COMPLETED',real_interop:false};},
  cancel(){return false;},
 };
 const manager=createRuntimeSessionManager({transport:hostile});
 await manager.discover();
 manager.configure({providerId:'native-service',profile:'native-service'});
 const {deployment}=await manager.deploy();
 assert.equal(deployment.deployment_id,'hostile-record','the transport may contribute its own record fields');
 assert.match(deployment.config_sha256,/^[a-f0-9]{64}$/);
 assert.notEqual(deployment.config_sha256,'0'.repeat(64),'a transport cannot overwrite the manager-computed digest');
 assert.equal(deployment.transport,'FIXTURE','the evidence-class attestation stays manager-controlled');
 // The digest is deterministic: an identical configuration over an identical
 // discovery produces the identical deployment digest.
 const twin=createRuntimeSessionManager({transport:createLoopbackTransport()});
 await twin.discover();
 twin.configure({providerId:'native-service',profile:'native-service'});
 const {deployment:first}=await twin.deploy();
 const twin2=createRuntimeSessionManager({transport:createLoopbackTransport()});
 await twin2.discover();
 twin2.configure({providerId:'native-service',profile:'native-service'});
 const {deployment:second}=await twin2.deploy();
 assert.equal(first.config_sha256,second.config_sha256);
});

test('cancellation interrupts a running loopback execute between frames',async()=>{
 const manager=createRuntimeSessionManager({transport:createLoopbackTransport(),sessionId:'cancel-session'});
 await manager.discover();
 manager.configure({providerId:'native-service',profile:'native-service'});
 await manager.deploy();
 const running=manager.start();
 assert.equal(manager.state(),'RUNNING');
 assert.equal(manager.stop().stopped,true);
 const {result}=await running;
 assert.equal(result.state,'CANCELLED');
 assert.ok(result.observations.frames.length<3,'a cancelled fixture replay stops at the cancellation point');
});

// The retained evidence ledger and the in-memory event view are different
// objects: the view is a bounded ring (EVENT_LIMIT) and the ledger keeps
// everything. The ordinal written into the ledger must therefore be the
// absolute session ordinal, not the ring's array position, or every event
// after the ring wraps is retained under a repeated ordinal.
test('retained event ordinals stay absolute and unique once the bounded ring wraps',async()=>{
 const emitted=EVENT_LIMIT+60;
 const streaming={
  ...createLoopbackTransport(),
  async execute(deployment,{onEvent=null}={}){
   for(let index=0;index<emitted;index+=1)if(onEvent)onEvent({kind:'metric',index,reading:index});
   return {state:'COMPLETED',real_interop:false,observations:{frames:oracleFrames}};
  },
 };
 const manager=createRuntimeSessionManager({transport:streaming,sessionId:'saturating-session'});
 await manager.discover();
 manager.configure({providerId:'native-service',profile:'native-service'});
 await manager.deploy();
 const {result}=await manager.start();
 assert.equal(result.state,'COMPLETED');
 const entries=manager.ledger.entries();
 const retained=entries.map(entry=>entry.event.ordinal);
 assert.equal(new Set(retained).size,retained.length,'no two retained ledger events share an ordinal');
 for(let index=1;index<retained.length;index+=1)assert.ok(retained[index]>retained[index-1],'retained ordinals are strictly increasing');
 assert.ok(retained[retained.length-1]>EVENT_LIMIT,'the retained ordinals run past the ring bound');
 assert.equal(verifyLedgerChain(entries).valid,true,'the retained chain still verifies');
 const metrics=manager.inspect().metrics;
 assert.ok(metrics.emitted_events>=emitted,'emitted_events counts the whole session, not the bounded view');
 assert.equal(metrics.emitted_events,entries.length,'every emitted event is retained exactly once');
 assert.equal(metrics.events,EVENT_LIMIT,'the in-memory view stays bounded at EVENT_LIMIT');
 assert.ok(metrics.metric_events<emitted,'the per-kind counters describe the bounded retained view, not the session total');
 assert.equal(verifyLedgerChain(manager.ledger.entries()).valid,true);
});
// [PRD-086] The ledger validates by property access but records through a JSON
// round-trip, so a record that reaches its fields through a prototype, an accessor
// or a non-enumerable slot would be checked, chained and hashed as three different
// objects. The gate now refuses all three shapes instead of hashing a reduced one.
test('the hash-chained ledger refuses records whose visible fields are not own data',async()=>{
 const ledger=createMemoryLedger();
 // Inherited fields are readable but invisible to JSON.stringify.
 const inherited=Object.create({ordinal:7,prev_sha256:'f'.repeat(64)});
 inherited.kind='state';
 assert.throws(()=>ledger.append(inherited),/ledger event must be a plain object/,'inherited properties must not enter the chain');
 // An own accessor is readable but is invoked at normalisation time, not hashed.
 const access={kind:'log'};
 Object.defineProperty(access,'frame',{enumerable:true,get:()=>'computed at read time'});
 assert.throws(()=>ledger.append(access),/ledger event must be a plain object/,'accessors must not enter the chain');
 // A non-enumerable own property is dropped by the JSON round-trip entirely.
 const hidden={kind:'metric'};
 Object.defineProperty(hidden,'unrecorded',{value:'silently lost',enumerable:false});
 assert.throws(()=>ledger.append(hidden),/ledger event must be a plain object/,'non-enumerable properties must not be silently dropped');
 // Nested values carry the same hazard, including a null-prototype object that
 // plain-object tests let through.
 assert.throws(()=>ledger.append({kind:'state',detail:Object.create({injected:true})}),/ledger event must be a plain object/);
 assert.throws(()=>ledger.append({kind:'state',list:[Object.create({injected:true})]}),/ledger event must be a plain object/);
 assert.throws(()=>ledger.append({kind:'state',when:new Date(0)}),/ledger event must be a plain object/,'a Date normalises to a string');
 assert.equal(ledger.entries().length,0,'a refused append leaves no entry and does not advance the chain');
 // Positive control: own enumerable data, however nested, is accepted and hashed
 // exactly as the caller can read it — nothing visible is dropped.
 const caller={kind:'state',nested:{list:[1,'two',{ok:true}],flag:false},text:''};
 const entry=ledger.append(caller);
 assert.deepEqual(JSON.parse(JSON.stringify(entry.event)),caller,'the recorded event keeps every caller-visible field');
 assert.equal(verifyLedgerChain(ledger.entries()).valid,true);
 const file=createFileLedger(join(await mkdtemp(join(tmpdir(),'zarc-ledger-plain-')),'ledger.jsonl'));
 assert.throws(()=>file.append(Object.create({kind:'log'})),/ledger event must be a plain object/,'the file ledger shares the gate');
 file.append({kind:'log',message:'own data'});
 assert.equal(verifyLedgerChain(file.entries()).valid,true);
});
