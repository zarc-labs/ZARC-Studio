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
// stub-free assertions below exercise only the transport's own contract. The
// discovery-contract tests below are the exception in kind, not in claim: they
// feed a bridge-shaped payload built by the real providerDescriptors()
// normalizer through a declaration-only transport stub, so the transport↔manager
// shape is pinned on hosts where no upstream process can exist. No real interop
// is asserted from them.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {providerDescriptors} from '../runtime/bridge.mjs';
import {createBridgeTransport,projectBridgeDiscovery} from '../services/runtime-bridge-transport.mjs';
import {createRuntimeSessionManager,INTERACTIVE_CAPABILITIES} from '../services/runtime-session-manager.mjs';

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

// The consolidated Linux run is the only place the bridge payload and the
// session-manager contract used to meet, which is how a shape mismatch survived
// to main. These two tests pin the contract on every host instead.
const bridgeAdvertisement=()=>({
 source_revision:'0'.repeat(40),
 provider_protocol:{state:'advertised',version:'1.0.0',supported:['1.0.0','1.0.0']},
 providers:{
  'native-service':{mode:'native-host',health:'ok',missing:[],execution_mode:'native-host'},
  'renode-native':{mode:'replay',health:'ok',missing:['renode-server'],execution_mode:'native-host'},
 },
 unavailable:{'runtime-interactive-grant':'Arbitrary interactive grants require a separately admitted live session contract.'},
});
// discoverRuntime() is the upstream payload spread over providerDescriptors();
// this rebuilds that composition without an upstream checkout.
const bridgeDiscovery=()=>{const data=bridgeAdvertisement();return {...data,...providerDescriptors(data)};};
const project=()=>projectBridgeDiscovery(bridgeDiscovery(),
 {origin:'runtime/bridge.mjs fixed-profile execution',evidence_class:'REAL-UPSTREAM',real_interop:true});

test('bridge discovery projects the advertisement into the registration array',()=>{
 const projected=project();
 assert.ok(Array.isArray(projected.providers),'the session contract is a provider array');
 assert.deepEqual(projected.providers.map(entry=>entry.id),['native-service','renode-native','runtime-interactive-grant']);
 assert.equal(projected.providers[0].mode,'native-host','the advertised mode must survive projection');
 assert.deepEqual(projected.providers[1].capabilities,[],'a provider missing its tool advertises no capability');
 assert.deepEqual(projected.upstream_providers['native-service'].missing,[],'the raw advertisement stays readable');
 for(const entry of projected.providers)for(const capability of entry.capabilities)
  assert.ok(!INTERACTIVE_CAPABILITIES.includes(capability),'interactive capability '+capability+' reached a registration');
 // Nothing invents a provider: the projection is exactly the negotiated set.
 assert.equal(projected.providers.length,bridgeDiscovery().descriptors.length);
});

test('the session manager accepts projected bridge discovery and still refuses the raw payload',async()=>{
 const stub=providers=>Object.freeze({evidence_class:'REAL-UPSTREAM',real_interop:true,origin:'projection fixture',
  discover:async()=>providers,
  deploy:async()=>({deployment_id:'projection-deployment',profile:'native-service'}),
  execute:async()=>({state:'COMPLETED',real_interop:true,evidence_class:'REAL-UPSTREAM'}),
  cancel:()=>false});
 const manager=createRuntimeSessionManager({transport:stub(project()),sessionId:'projection-accepted'});
 const discovery=await manager.discover();
 assert.equal(discovery.registrations.length,3);
 assert.equal(discovery.protocol.state,'compatible');
 assert.equal(discovery.evidence_class,'REAL-UPSTREAM','a real transport must not report an undeclared discovery class');
 assert.equal(manager.inspect().real_interop,true);
 assert.equal(manager.inspect().discovery.origin,'runtime/bridge.mjs fixed-profile execution');
 // The un-projected payload is the upstream shape, and the manager must keep
 // refusing it: dropping the projection cannot pass this suite unnoticed.
 const raw=createRuntimeSessionManager({transport:stub(bridgeDiscovery()),sessionId:'projection-raw'});
 await assert.rejects(()=>raw.discover(),/discovery providers bound violated/);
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
 // On any host without an admitted pinned ZARC checkout the bridge yields no
 // usable provider advertisement, so the transport refuses the payload before it
 // reaches the manager. No session can reach DEPLOYED or RUNNING on such a host,
 // and nothing claims real interop.
 const transport=createBridgeTransport({...trusted});
 const refusal=/bridge discovery carried no provider advertisement object|bridge discovery carried no negotiated provider descriptors|bridge discovery advertised no providers|Linux process-group supervision required/;
 await assert.rejects(()=>transport.discover(),refusal);
 const manager=createRuntimeSessionManager({transport,sessionId:'bridge-untrusted'});
 await assert.rejects(()=>manager.discover(),refusal);
 assert.equal(manager.state(),'DISCOVERED');
 assert.equal(manager.inspect().discovery,null,'a refused discovery retains no registrations');
});