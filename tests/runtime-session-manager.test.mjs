/* SPDX-License-Identifier: MIT */
// Runtime service-session manager tests. The loopback transport is a
// documented FIXTURE (mission §25: development test, never evidence of real
// runtime integration); these tests prove the session protocol, not ZARC
// interop.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntimeSessionManager,createMemoryLedger,createFileLedger,verifyLedgerChain,SESSION_STATES,SESSION_TRANSITIONS,INTERACTIVE_REFUSAL} from '../services/runtime-session-manager.mjs';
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