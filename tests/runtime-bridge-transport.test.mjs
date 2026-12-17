/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bridge-transport contract tests (services/runtime-bridge-transport.mjs).
// The transport's deploy stage is the admitted RuntimeSession configuration
// record: the bridge has no separate deployment artifact, so deploy() states
// that truthfully and launches nothing. Discovery and execution stay
// fail-closed on hosts without a trusted pinned ZARC checkout; the full
// real-upstream lifecycle runs only where the bridge can execute (Linux plus
// ZARC_SOURCE and a 40-hex ZARC_COMMIT), mirroring the gating of
// tests/runtime-bridge.test.mjs. Nothing here mocks runtime integration: the
// stub-free assertions below exercise only the transport's own contract.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBridgeTransport} from '../services/runtime-bridge-transport.mjs';
import {createRuntimeSessionManager} from '../services/runtime-session-manager.mjs';

const abs=name=>process.platform==='win32'?'C:\\zarc-bridge\\'+name:'/zarc-bridge/'+name;
const commit='ab'.repeat(20);
const trusted={source:abs('source'),commit,output:abs('run'),timeout:5};

test('the bridge transport refuses untrusted source, commit and output pins',()=>{
 // The transport constructor refuses empty pins; the absolute-path and fixed
 // profile enforcement stays in runtime/bridge.mjs invocation admission.
 assert.throws(()=>createBridgeTransport({source:'',commit,output:abs('run')}),/trusted absolute ZARC source/);
 assert.throws(()=>createBridgeTransport({source:abs('source'),commit:'abc123',output:abs('run')}),/40-hex/);
 assert.throws(()=>createBridgeTransport({source:abs('source'),commit,output:''}),/trusted absolute output/);
});

test('deploy states the RuntimeSession configuration truthfully and launches nothing',async()=>{
 const transport=createBridgeTransport(trusted);
 assert.equal(transport.evidence_class,'REAL-UPSTREAM');
 assert.equal(transport.real_interop,true);
 const record=await transport.deploy({provider_id:'native-service',profile:'native-service',parameters:{}});
 assert.equal(record.profile,'native-service');
 assert.equal(record.provider_id,'native-service');
 assert.equal(record.deployment_model,'runtime-session-configuration');
 assert.equal(record.evidence_class,'REAL-UPSTREAM');
 assert.match(record.note,/RuntimeSession configuration/,'the record must state that no separate deployment artifact exists');
 // Without an explicit profile the provider id is the deployment identity;
 // nothing else is invented.
 const fallback=await transport.deploy({provider_id:'native-core-scenario',profile:null,parameters:{}});
 assert.equal(fallback.profile,'native-core-scenario');
 await assert.rejects(()=>transport.deploy({provider_id:null,profile:null,parameters:{}}),/profile or provider id/);
 assert.equal(transport.cancel(),false,'cancellation without a running session reports false');
});

const enabled=process.platform==='linux'&&!!process.env.ZARC_SOURCE&&/^[a-f0-9]{40}$/.test(process.env.ZARC_COMMIT??'');

test('manager+bridge discover-configure-deploy-start lifecycle on the trusted Linux host',{skip:!enabled,timeout:300000},async()=>{
 const transport=createBridgeTransport({source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,output:abs('run'),timeout:240});
 const manager=createRuntimeSessionManager({transport,sessionId:'bridge-lifecycle'});
 await manager.discover();
 const provider=manager.inspect().discovery.registrations.find(entry=>entry.id==='native-service');
 assert.ok(provider,'the pinned revision advertises native-service');
 manager.configure({providerId:provider.id,profile:provider.id});
 const {deployment}=await manager.deploy();
 assert.equal(deployment.profile,'native-service');
 assert.match(deployment.config_sha256,/^[a-f0-9]{64}$/);
 assert.equal(deployment.transport,'REAL-UPSTREAM');
 const {state,result}=await manager.start();
 assert.equal(state,'STOPPED');
 assert.equal(result.state,'COMPLETED',result.error);
 assert.equal(result.evidence_class,'REAL-UPSTREAM');
 assert.equal(result.real_interop,true);
});

test('without a trusted pinned checkout the manager fails closed on bridge discovery',{skip:enabled,timeout:30000},async()=>{
 // On any host without an admitted pinned ZARC checkout the bridge refuses
 // discovery; the manager then refuses the session because the discovery
 // payload carries no provider-protocol advertisement. No session can reach
 // DEPLOYED or RUNNING on such a host, and nothing claims real interop.
 const transport=createBridgeTransport({...trusted});
 const manager=createRuntimeSessionManager({transport,sessionId:'bridge-untrusted'});
 await assert.rejects(()=>manager.discover(),/discovery providers bound violated|discovery protocol advertisement required/);
 assert.equal(manager.state(),'DISCOVERED');
});