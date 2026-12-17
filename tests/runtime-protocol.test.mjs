/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Provider-bridge protocol negotiation for the ZARC runtime bridge. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BRIDGE_PROTOCOL,negotiateProviderProtocol,providerDescriptors} from '../runtime/bridge.mjs';
import {createProvider,validateProvider} from '../core/contracts.mjs';

const advertised=(version,minimum=version,maximum=version)=>({state:'advertised',version,
 supported:[minimum,maximum],reason:null});
const unavailable=reason=>({state:'absent',version:null,supported:null,reason});
const broken=reason=>({state:'invalid',version:null,supported:null,reason});
const payload=(protocol,providers={'native-service':{health:'unknown',mode:'batch',missing:[],batch_stimulus:null}})=>({
 source_revision:'a'.repeat(40),provider_protocol:protocol,providers,
 unavailable:{'runtime-interactive-grant':'Arbitrary interactive grants require a separately admitted live session contract.'}});
const refusal=entry=>entry.capability+': '+entry.reason;

test('Studio states one bridge protocol version and one exercised range',()=>{
 assert.match(BRIDGE_PROTOCOL.version,/^\d+\.\d+\.\d+$/);
 assert.equal(BRIDGE_PROTOCOL.supported.length,2);
 assert.ok(Object.isFrozen(BRIDGE_PROTOCOL)&&Object.isFrozen(BRIDGE_PROTOCOL.supported));
});

test('the advertised matching version is adopted by every descriptor',()=>{
 const found=providerDescriptors(payload(advertised('1.0.0')));
 assert.equal(found.protocol.state,'compatible');
 assert.equal(found.protocol.version,'1.0.0');
 assert.equal(found.descriptors.length,2);
 for(const descriptor of found.descriptors){
  assert.equal(descriptor.version,'1.0.0');
  assert.equal(descriptor.protocol.state,'compatible');
  assert.equal(descriptor.protocol.version,'1.0.0');
 }
 assert.deepEqual(found.descriptors[0].capabilities,
  ['run-batch','observe','cancel','host-batch-resource-observation']);
 // The unavailable provider keeps its own distinct reason beside the protocol state.
 assert.equal(found.descriptors[1].capabilities.length,0);
 assert.match(found.descriptors[1].unsupported[0].reason,/separately admitted live session/);
});

test('an older provider version inside both declared ranges stays compatible',()=>{
 const consumer={version:'1.4.0',supported:['1.0.0','1.4.0']};
 const outcome=negotiateProviderProtocol(advertised('1.1.0','1.0.0','1.5.0'),consumer);
 assert.equal(outcome.state,'compatible');
 assert.equal(outcome.version,'1.1.0');
 const descriptors=providerDescriptors(payload(advertised('1.1.0','1.0.0','1.5.0')),consumer);
 assert.equal(descriptors.descriptors[0].version,'1.1.0');
 assert.ok(descriptors.descriptors[0].capabilities.includes('run-batch'));
});

test('a provider range that does not admit the Studio version is incompatible',()=>{
 const consumer={version:'1.4.0',supported:['1.0.0','1.4.0']};
 const refused=negotiateProviderProtocol(advertised('1.0.0','1.0.0','1.0.0'),consumer);
 assert.equal(refused.state,'incompatible');
 assert.match(refused.reason,/does not admit the Studio bridge version 1\.4\.0/);
});

test('a major mismatch is incompatible and withdraws every runtime capability',()=>{
 const found=providerDescriptors(payload(advertised('2.0.0','2.0.0','2.4.0')));
 assert.equal(found.protocol.state,'incompatible');
 assert.match(found.protocol.reason,/major version 2 is not the supported major 1/);
 // The advertised version is retained for diagnosis but never adopted as usable.
 assert.equal(found.protocol.version,'2.0.0');
 for(const descriptor of found.descriptors){
  assert.equal(descriptor.version,null);
  assert.deepEqual(descriptor.capabilities,[]);
  for(const capability of ['run-batch','observe','cancel'])
   assert.ok(descriptor.unsupported.some(entry=>entry.capability===capability));
 }
 assert.ok(found.descriptors[0].unsupported.every(entry=>/bridge protocol is incompatible/.test(entry.reason)
  ||/does not expose interactive control/.test(entry.reason)));
});

test('a version beyond the exercised Studio range is incompatible',()=>{
 const outcome=negotiateProviderProtocol(advertised('1.9.0','1.0.0','1.9.0'));
 assert.equal(outcome.state,'incompatible');
 assert.match(outcome.reason,/outside the supported Studio range/);
});

test('a missing advertisement is absent and is never assumed compatible',()=>{
 for(const advertisement of [undefined,null]){
  const found=providerDescriptors(payload(advertisement));
  assert.equal(found.protocol.state,'absent');
  assert.match(found.protocol.reason,/no protocol advertisement/);
  const [available,blocked]=found.descriptors;
  assert.equal(available.version,null,'an unadvertised version is never stamped');
  assert.equal(available.protocol.state,'absent');
  assert.deepEqual(available.capabilities,[]);
  assert.ok(available.unsupported.some(entry=>entry.capability==='run-batch'
   &&/Provider bridge protocol is absent/.test(entry.reason)));
  assert.ok(blocked.unsupported.some(entry=>entry.capability==='run-batch'
   &&/separately admitted live session/.test(entry.reason)),
   'a declared cause is not overwritten by the protocol state');
  assert.equal(blocked.protocol.state,'absent');
  assert.deepEqual(blocked.capabilities,[]);
 }
});

test('an unusable advertisement is reported apart from a missing one',()=>{
 const missing=providerDescriptors(payload(unavailable('pinned checkout publishes nothing')));
 const damaged=providerDescriptors(payload(broken('the advertisement is not valid JSON')));
 assert.equal(missing.protocol.state,'absent');
 assert.equal(damaged.protocol.state,'invalid');
 assert.match(damaged.protocol.reason,/not valid JSON/);
 assert.notEqual(missing.protocol.reason,damaged.protocol.reason);
 assert.equal(damaged.descriptors[0].version,null);
 // A stated-but-unusable version stays distinct from a version never stated.
 const malformed=providerDescriptors(payload({state:'advertised',version:'1.0',supported:['1.0.0','1.0.0']}));
 assert.equal(malformed.protocol.state,'invalid');
 assert.match(malformed.protocol.reason,/not major\.minor\.patch/);
 const rangeless=providerDescriptors(payload({state:'advertised',version:'1.0.0',supported:[]}));
 assert.equal(rangeless.protocol.state,'invalid');
 assert.match(rangeless.protocol.reason,/no usable supported range/);
 const selfContradictory=providerDescriptors(payload(advertised('1.5.0','1.0.0','1.2.0')));
 assert.equal(selfContradictory.protocol.state,'invalid');
 assert.match(selfContradictory.protocol.reason,/outside its own supported range/);
 const unknownState=providerDescriptors(payload({state:'maybe',version:'1.0.0'}));
 assert.equal(unknownState.protocol.state,'invalid');
});

test('tool refusals remain distinct causes beside a compatible protocol',()=>{
 const found=providerDescriptors(payload(advertised('1.0.0'),
  {'p01-native':{health:'unavailable',mode:'batch',missing:['bwrap','renode'],batch_stimulus:null}}));
 const descriptor=found.descriptors[0];
 assert.equal(found.protocol.state,'compatible');
 assert.equal(descriptor.health,'unavailable');
 assert.deepEqual(descriptor.capabilities,[]);
 assert.deepEqual([...new Set(descriptor.unsupported.map(entry=>entry.capability))],
  descriptor.unsupported.map(entry=>entry.capability));
 assert.ok(descriptor.unsupported.some(entry=>entry.capability==='run-batch'
  &&/Missing local tools or source: bwrap, renode/.test(entry.reason)));
 assert.ok(descriptor.unsupported.some(entry=>entry.capability==='observe'
  &&/No admitted execution or import/.test(entry.reason)));
});

test('a recorded profile is offered only under a compatible protocol',()=>{
 const replay=payload(advertised('1.0.0'),{'renode-capture':{health:'unknown',mode:'replay',missing:[],batch_stimulus:null}});
 assert.ok(providerDescriptors(replay).descriptors[0].capabilities.includes('import-recorded'));
 const stale=payload(advertised('3.0.0','3.0.0','3.0.0'),
  {'renode-capture':{health:'unknown',mode:'replay',missing:[],batch_stimulus:null}});
 const descriptor=providerDescriptors(stale).descriptors[0];
 assert.equal(descriptor.version,null);
 assert.ok(!descriptor.capabilities.includes('import-recorded'));
 assert.ok(refusal(descriptor.unsupported.find(entry=>entry.capability==='import-recorded'))
  .includes('bridge protocol is incompatible'));
});

test('the provider descriptor contract refuses a fabricated protocol state',()=>{
 const base={id:'provider.simulation',health:'unknown',authorization:{state:'not-requested',grantId:null}};
 assert.throws(()=>createProvider({...base,version:'1.0.0',capabilities:['run-batch'],unsupported:[],
  protocol:{state:'absent',version:null,reason:'nothing published'}}),/version must be null/);
 assert.throws(()=>createProvider({...base,version:null,capabilities:['run-batch'],unsupported:[],
  protocol:{state:'absent',version:null,reason:'nothing published'}}),/capabilities must be empty/);
 assert.throws(()=>createProvider({...base,version:null,capabilities:[],unsupported:[],
  protocol:{state:'assumed',version:null,reason:'invented'}}),/protocol\.state/);
 assert.throws(()=>createProvider({...base,version:'1.0.0',capabilities:[],unsupported:[],
  protocol:{state:'compatible',version:null,reason:'no version'}}),/protocol\.version is required/);
 assert.throws(()=>createProvider({...base,version:'9.9.9',capabilities:[],unsupported:[],
  protocol:{state:'compatible',version:'1.0.0',reason:'echo'}}),/does not echo/);
 assert.throws(()=>validateProvider({...base,version:null,capabilities:[],unsupported:[]}),
  /version must be a major\.minor\.patch version/);
 const compatible=createProvider({...base,version:'1.0.0',capabilities:['run-batch'],unsupported:[],
  protocol:{state:'compatible',version:'1.0.0',reason:'exact major match'}});
 assert.equal(compatible.version,'1.0.0');
 const absent=createProvider({...base,version:null,capabilities:[],
  unsupported:[{capability:'run-batch',reason:'Provider bridge protocol is absent: none published'}],
  protocol:{state:'absent',version:null,reason:'none published'}});
 assert.equal(absent.protocol.state,'absent');
});

test('negotiation refuses to run without a usable Studio statement',()=>{
 for(const consumer of [{version:'1.0',supported:['1.0.0','1.0.0']},
  {version:'1.0.0',supported:['1.0.0','2.0.0']},{version:'1.0.0',supported:[]}]){
  assert.throws(()=>negotiateProviderProtocol(advertised('1.0.0'),consumer),
   /must state one usable protocol version and range/);
 }
});
