// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createExtensionLifecycleStore,EXTENSION_LIFECYCLE_V1} from '../lab/extension-lifecycle.mjs';

const manifest=(version,schemaVersion,extra={})=>({
 apiVersion:1,id:'fictional.alpha',version,permissions:[],dependencies:[],
 capabilities:['signal-definitions'],
 signals:[{id:'velocity',type:'number',unit:'m/s',schemaVersion},
  ...(extra.acceleration?[{id:'acceleration',type:'number',unit:'m/s²',schemaVersion}]:[])],
 license:extra.license});

test('controlled install, disable, enable and uninstall transitions with history',()=>{
 const store=createExtensionLifecycleStore();
 const first=store.install(manifest('1.0.0',1));
 assert.equal(first.packages[0].state,'enabled');
 store.disable('fictional.alpha','1.0.0');
 assert.equal(store.snapshot().packages[0].state,'disabled');
 store.enable('fictional.alpha','1.0.0');
 assert.throws(()=>store.enable('fictional.alpha','1.0.0'),/Only a disabled version/);
 store.disable('fictional.alpha','1.0.0');
 assert.throws(()=>store.disable('fictional.alpha','1.0.0'),/Only an enabled version/);
 assert.throws(()=>store.uninstall('fictional.beta','1.0.0'),/Unknown installed extension version/);
 store.uninstall('fictional.alpha','1.0.0');
 const last=store.snapshot();
 assert.equal(last.packages[0].state,'removed');
 assert.deepEqual(last.events.map(e=>e.action),['install','disable','enable','disable','uninstall']);
 assert.ok(last.events.every(e=>e.packageId==='fictional.alpha'&&e.version==='1.0.0'));
 assert.throws(()=>store.uninstall('fictional.alpha','1.0.0'),/Unknown installed extension version/);
});

test('version coexistence keeps multiple admitted versions with explicit update and rollback',()=>{
 const store=createExtensionLifecycleStore();
 store.install(manifest('1.0.0',1));
 store.update(manifest('1.1.0',2,{acceleration:true}));
 const coexisting=store.snapshot().packages.filter(p=>p.state!=='removed');
 assert.equal(coexisting.length,2);
 assert.deepEqual(coexisting.map(p=>p.state).sort(),['enabled','retained']);
 assert.equal(store.admitted()[0].version,'1.1.0');
 assert.throws(()=>store.update(manifest('1.0.5',1)),/strictly newer version/);
 assert.throws(()=>store.update(manifest('0.9.0',1)),/strictly newer version/);
 store.rollback('fictional.alpha');
 assert.equal(store.versions('fictional.alpha')[0].state,'retained');
 assert.equal(store.versions('fictional.alpha')[1].state,'enabled');
 assert.equal(store.admitted()[0].version,'1.0.0');
 assert.throws(()=>store.update(manifest('1.1.0',1)),/already admitted/);
 assert.throws(()=>store.update({...manifest('2.0.0',1),id:'fictional.beta'}),/enabled baseline/);
 const fresh=createExtensionLifecycleStore();
 fresh.install(manifest('1.0.0',1));
 fresh.disable('fictional.alpha','1.0.0');
 fresh.install(manifest('1.1.0',1));
 assert.equal(fresh.versions('fictional.alpha').length,2);
 assert.throws(()=>fresh.install(manifest('1.1.0',1)),/already admitted/);
 assert.throws(()=>fresh.install(manifest('1.2.0',1)),/Namespace conflict/);
});

test('declarative-only admission is unchanged: executable and privileged manifests are refused',()=>{
 const store=createExtensionLifecycleStore();
 assert.throws(()=>store.install({...manifest('1.0.0',1),capabilities:['executable']}),/Invalid declarative package/);
 assert.throws(()=>store.install({...manifest('1.0.0',1),permissions:['network']}),/Invalid declarative package/);
 assert.throws(()=>store.install({...manifest('1.0.0',1),apiVersion:2}),/Invalid declarative package/);
 assert.throws(()=>store.registerConversionAdapter({id:'fictional.adapter',
  source:{packageId:'fictional.alpha',version:'1.0.0'},target:{packageId:'fictional.alpha',version:'9.9.9'},
  signals:[{from:'velocity',to:'velocity'}]}),/Unknown installed extension version/);
});

test('explicit conversion adapters map declared signals without executing code',()=>{
 const store=createExtensionLifecycleStore();
 store.install(manifest('1.0.0',1));
 store.update(manifest('1.1.0',2,{acceleration:true}));
 store.registerConversionAdapter({id:'fictional.alpha-adapter',
  source:{packageId:'fictional.alpha',version:'1.0.0'},
  target:{packageId:'fictional.alpha',version:'1.1.0'},
  signals:[{from:'velocity',to:'velocity'}]});
 const converted=store.convert('fictional.alpha-adapter',{velocity:12.5});
 assert.deepEqual(converted.values,{velocity:12.5});
 assert.equal(converted.source.version,'1.0.0');
 assert.equal(converted.target.version,'1.1.0');
 assert.ok(Object.isFrozen(converted.values));
 assert.throws(()=>store.convert('fictional.alpha-adapter',{brake:1}),/no inferred conversion/);
 assert.throws(()=>store.convert('fictional.alpha-adapter',{velocity:'fast'}),/Non-numeric/);
 assert.throws(()=>store.convert('fictional.missing-adapter',{}),/Unknown conversion adapter/);
 assert.throws(()=>store.registerConversionAdapter({id:'fictional.alpha-adapter',
  source:{packageId:'fictional.alpha',version:'1.0.0'},
  target:{packageId:'fictional.alpha',version:'1.1.0'},
  signals:[{from:'velocity',to:'velocity'}]}),/already registered/);
 assert.throws(()=>store.registerConversionAdapter({id:'fictional.bad',
  source:{packageId:'fictional.alpha',version:'1.0.0'},
  target:{packageId:'fictional.alpha',version:'1.1.0'},
  signals:[{from:'velocity',to:'ghost'}]}),/not declared/);
 assert.deepEqual(store.snapshot().adapters,['fictional.alpha-adapter']);
});

test('proprietary closed-source attestation declares interface conformance only',()=>{
 const store=createExtensionLifecycleStore();
 store.install(manifest('1.0.0',1,{license:'Proprietary-Education-1.0'}));
 assert.throws(()=>store.attest({packageId:'fictional.alpha',packageVersion:'1.0.0',
  implementation:'open-source',authorized:true,interfaceSignals:['velocity']}),/proprietary closed-source/);
 assert.throws(()=>store.attest({packageId:'fictional.alpha',packageVersion:'1.0.0',
  implementation:'proprietary-closed-source',authorized:false,interfaceSignals:['velocity']}),/explicit authorization/);
 assert.throws(()=>store.attest({packageId:'fictional.alpha',packageVersion:'1.0.0',
  implementation:'proprietary-closed-source',authorized:true,interfaceSignals:['ghost']}),/not declared/);
 const attestation=store.attest({packageId:'fictional.alpha',packageVersion:'1.0.0',
  implementation:'proprietary-closed-source',authorized:true,interfaceSignals:['velocity']});
 assert.equal(attestation.implementation,'proprietary-closed-source');
 assert.equal(attestation.authorized,true);
 assert.equal(attestation.internalAlgorithmsDisclosed,false);
 assert.deepEqual(attestation.interfaceSignals,['velocity']);
 assert.ok(Object.isFrozen(attestation));
 assert.deepEqual(store.attestation('fictional.alpha','1.0.0'),attestation);
 assert.equal(store.snapshot().packages[0].attested,true);
 assert.throws(()=>store.attest({packageId:'fictional.alpha',packageVersion:'1.0.0',
  implementation:'proprietary-closed-source',authorized:true,interfaceSignals:['velocity']}),/already attested/);
 assert.equal(store.attestation('fictional.alpha','2.0.0'),null);
 assert.equal(EXTENSION_LIFECYCLE_V1.executable,false);
});

test('snapshot is deterministic, bounded and immutable',()=>{
 const store=createExtensionLifecycleStore();
 store.install(manifest('1.0.0',1));
 const first=store.snapshot(),again=createExtensionLifecycleStore();
 again.install(manifest('1.0.0',1));
 assert.deepEqual(first,again.snapshot());
 assert.ok(Object.isFrozen(first.packages));
 assert.throws(()=>first.packages.push({}),TypeError);
 assert.equal(first.apiVersion,1);
});