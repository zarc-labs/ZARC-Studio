// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PLUGIN_HOST_V1,parsePluginManifestV1,checkPluginCompatibility,checkPluginPermissions,
  decidePluginTrust,verifyPluginManifest,createPluginHost,SAMPLE_PLUGIN_MANIFESTS,samplePluginManifestTexts} from '../lab/w3-plugin-host.mjs';

const trust=[{publisher:'fictional.example-labs',authorized:true,license:'Apache-2.0'}];
const text=manifest=>JSON.stringify(manifest);
const clone=manifest=>JSON.parse(JSON.stringify(manifest));

test('host declares honest declarative-only scope and all twelve mission kinds',()=>{
  assert.equal(PLUGIN_HOST_V1.executable,false);
  assert.equal(PLUGIN_HOST_V1.signatureVerification,false);
  assert.equal(PLUGIN_HOST_V1.networkAccess,false);
  assert.equal(PLUGIN_HOST_V1.kinds.length,12);
  for(const kind of PLUGIN_HOST_V1.kinds)assert.ok(PLUGIN_HOST_V1.runtimeSurfaces[kind],kind+' lacks a declared surface');
  for(const permission of PLUGIN_HOST_V1.forbiddenPermissions)
    assert.ok(!PLUGIN_HOST_V1.admittedPermissions.includes(permission));
});

test('sample manifests parse, verify and admit under explicit trust',()=>{
  assert.equal(SAMPLE_PLUGIN_MANIFESTS.length,3);
  for(const manifest of SAMPLE_PLUGIN_MANIFESTS){
    const parsed=parsePluginManifestV1(text(manifest));
    assert.equal(parsed.id,manifest.id);
    const verification=verifyPluginManifest(text(manifest));
    assert.equal(verification.valid,true);
    assert.equal(verification.cryptographic,false);
    assert.match(verification.fingerprint,/^[0-9a-f]{8}$/);
  }
  const host=createPluginHost({grants:['read-project','read-measurements','export-report'],trust});
  const result=host.discover(samplePluginManifestTexts());
  assert.equal(result.admitted.length,3);
  assert.equal(result.refusals.length,0);
  assert.deepEqual(result.admitted.map(a=>a.id),['fictional.sample-dashboard','fictional.sample-importer','fictional.sample-sensor']);
});

test('manifest validation is fail-closed on every boundary',()=>{
  const good=clone(SAMPLE_PLUGIN_MANIFESTS[0]);
  assert.throws(()=>parsePluginManifestV1(''),/Invalid or oversized/);
  assert.throws(()=>parsePluginManifestV1('{'),/Plugin manifest/);
  assert.throws(()=>parsePluginManifestV1('x'.repeat(PLUGIN_HOST_V1.maxManifestBytes+1)),/oversized/);
  assert.throws(()=>parsePluginManifestV1(text({...good,extra:1})),/unknown fields are refused/);
  assert.throws(()=>parsePluginManifestV1(text({...good,apiVersion:2})),/Unsupported plugin API version/);
  assert.throws(()=>parsePluginManifestV1(text({...good,id:'not dns'})),/reverse-DNS/);
  assert.throws(()=>parsePluginManifestV1(text({...good,version:'1.0'})),/semver/);
  assert.throws(()=>parsePluginManifestV1(text({...good,kind:'telepathy'})),/Unknown plugin kind/);
  assert.throws(()=>parsePluginManifestV1(text({...good,publisher:'  '})),/title or publisher/);
  assert.throws(()=>parsePluginManifestV1(text({...good,entry:{mode:'executable',description:'x'}})),/declarative-only/);
  assert.throws(()=>parsePluginManifestV1(text({...good,limits:{maxRecords:0}})),/Invalid plugin limits/);
  assert.throws(()=>parsePluginManifestV1(text({...good,compatibility:{minHostApi:2,maxHostApi:1}})),/compatibility/);
});

test('unattainable permissions are refused, not merely ungranted',()=>{
  const good=clone(SAMPLE_PLUGIN_MANIFESTS[0]);
  for(const forbidden of PLUGIN_HOST_V1.forbiddenPermissions){
    assert.throws(()=>parsePluginManifestV1(text({...good,permissions:[forbidden]})),/admitted boundary/);
  }
  assert.throws(()=>parsePluginManifestV1(text({...good,permissions:['read-project','read-project']})),/admitted boundary/);
});

test('capability declarations are bound to the declared kind',()=>{
  const good=clone(SAMPLE_PLUGIN_MANIFESTS[0]);
  assert.throws(()=>parsePluginManifestV1(text({...good,capabilities:[{id:'dashboard-descriptor',summary:'s',spec:{}}]})),/not declared for kind/);
  assert.throws(()=>parsePluginManifestV1(text({...good,capabilities:[{id:'signal-definitions',summary:'',spec:{}}]})),/Invalid plugin capability entry/);
  assert.throws(()=>parsePluginManifestV1(text({...good,capabilities:[{id:'signal-definitions',summary:'s',spec:{}},{id:'signal-definitions',summary:'s2',spec:{}}]})),/capability list/);
  // A dashboard manifest may not smuggle sensor signal definitions.
  const dash=clone(SAMPLE_PLUGIN_MANIFESTS[1]);
  assert.throws(()=>parsePluginManifestV1(text({...dash,capabilities:[{id:'signal-definitions',summary:'s',spec:{}}]})),/not declared for kind/);
});

test('compatibility checks refuse out-of-range host API versions',()=>{
  const manifest=parsePluginManifestV1(text(SAMPLE_PLUGIN_MANIFESTS[0]));
  assert.deepEqual(checkPluginCompatibility(manifest,1),{compatible:true,reasons:[]});
  const verdict=checkPluginCompatibility(manifest,2);
  assert.equal(verdict.compatible,false);
  assert.match(verdict.reasons.join(' '),/above plugin maximum/);
  assert.throws(()=>checkPluginCompatibility(manifest,0),/Invalid host API version/);
});

test('permission boundaries refuse declarations beyond host grants',()=>{
  const manifest=parsePluginManifestV1(text(SAMPLE_PLUGIN_MANIFESTS[2]));
  const full=checkPluginPermissions(manifest,['read-project','read-requirements','read-measurements','read-diagnostics','write-draft-notes','export-report']);
  assert.equal(full.granted,true);
  const partial=checkPluginPermissions(manifest,['read-project']);
  assert.equal(partial.granted,false);
  assert.equal(partial.reasons.length,1);
  assert.match(partial.reasons[0],/export-report/);
  assert.throws(()=>checkPluginPermissions(manifest,['execute']),/Invalid host grant list/);
});

test('untrusted plugins are refused at admission with a reason',()=>{
  const host=createPluginHost({grants:['read-project','read-measurements','export-report'],trust:[]});
  const result=host.discover(samplePluginManifestTexts());
  assert.equal(result.admitted.length,0);
  assert.equal(result.refusals.length,3);
  for(const refusal of result.refusals)assert.match(refusal.reason,/Untrusted plugin refused/);
  // An unauthorized trust record is not trust.
  const host2=createPluginHost({grants:['read-project'],trust:[{publisher:'fictional.example-labs',authorized:false,license:'Apache-2.0'}]});
  assert.equal(host2.discover([samplePluginManifestTexts()[0]]).admitted.length,0);
  // A trust record from another publisher does not authorize this plugin.
  const host3=createPluginHost({grants:['read-project'],trust:[{publisher:'someone.else',authorized:true,license:'MIT'}]});
  assert.equal(host3.discover([samplePluginManifestTexts()[0]]).admitted.length,0);
  assert.equal(decidePluginTrust(parsePluginManifestV1(text(SAMPLE_PLUGIN_MANIFESTS[0])),trust).trusted,true);
});

test('discovery isolates per-plugin errors without contaminating the batch',()=>{
  const host=createPluginHost({grants:['read-project','read-measurements','export-report'],trust});
  const good=samplePluginManifestTexts();
  const result=host.discover([
    good[0],
    {source:'broken:not-json',text:'{{{not json'},
    {source:'broken:forbidden-permission',text:text({...clone(SAMPLE_PLUGIN_MANIFESTS[0]),permissions:['execute']})},
    {source:'broken:incompatible',text:text({...clone(SAMPLE_PLUGIN_MANIFESTS[0]),id:'fictional.other',compatibility:{minHostApi:5,maxHostApi:6}})}
  ]);
  assert.equal(result.admitted.length,1);
  assert.equal(result.refusals.length,3);
  assert.match(result.refusals.find(r=>r.source==='broken:not-json').reason,/Plugin manifest/);
  assert.match(result.refusals.find(r=>r.source==='broken:forbidden-permission').reason,/admitted boundary/);
  assert.match(result.refusals.find(r=>r.source==='broken:incompatible').reason,/incompatible/);
  // Malformed batch envelopes still throw: isolation applies to plugins, not to the call.
  assert.throws(()=>host.discover([]),/1-16 plugin documents/);
  assert.throws(()=>host.discover([{source:'a',text:'{}'},{source:'a',text:'{}'}]),/duplicate plugin document source/);
  assert.throws(()=>host.discover([{source:'a',text:'{}',extra:1}]),/Invalid or duplicate/);
});

test('lifecycle transitions are explicit, bounded and audited',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  host.admit(text(SAMPLE_PLUGIN_MANIFESTS[0]));
  const sensor=host.describe('fictional.sample-sensor','1.0.0');
  assert.equal(sensor.state,'enabled');
  assert.equal(sensor.reviewRequired,true);
  assert.equal(sensor.executable,false);
  assert.equal(sensor.runtimeSurface,PLUGIN_HOST_V1.runtimeSurfaces.sensor);
  assert.equal(Object.isFrozen(sensor),true);
  assert.throws(()=>host.admit(text(SAMPLE_PLUGIN_MANIFESTS[0])),/already admitted/);
  host.disable('fictional.sample-sensor','1.0.0');
  assert.equal(host.describe('fictional.sample-sensor','1.0.0').state,'disabled');
  assert.throws(()=>host.disable('fictional.sample-sensor','1.0.0'),/Only an enabled/);
  host.enable('fictional.sample-sensor','1.0.0');
  host.uninstall('fictional.sample-sensor','1.0.0');
  assert.equal(host.describe('fictional.sample-sensor','1.0.0').state,'removed');
  assert.throws(()=>host.admit(text(SAMPLE_PLUGIN_MANIFESTS[0])),/already admitted/);
  assert.throws(()=>host.describe('fictional.absent','1.0.0'),/Unknown plugin version/);
  const snapshot=host.snapshot();
  assert.deepEqual(snapshot.plugins.map(p=>p.state),['removed']);
  assert.deepEqual(snapshot.events.map(e=>e.action),['admit','disable','enable','uninstall']);
  assert.equal(host.admitted().length,0);
});

test('descriptor surfaces and capabilities are frozen honest declarations',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  const descriptor=host.admit(text(SAMPLE_PLUGIN_MANIFESTS[0]));
  assert.equal(descriptor.kind,'sensor');
  assert.deepEqual(descriptor.declaredPermissions,['read-project']);
  assert.deepEqual(descriptor.grantedPermissions,['read-project']);
  assert.equal(descriptor.capabilities[0].id,'signal-definitions');
  assert.throws(()=>descriptor.capabilities.push({}),TypeError);
  // A plugin declaring only read-project cannot see measurement permissions.
  const dash=host.admit(text({...clone(SAMPLE_PLUGIN_MANIFESTS[1]),permissions:['read-project']}));
  assert.deepEqual(dash.grantedPermissions,['read-project']);
});

test('verification fingerprint detects changes and is honestly non-cryptographic',()=>{
  const original=samplePluginManifestTexts()[0];
  const before=verifyPluginManifest(original.text);
  assert.equal(before.valid,true);
  const tampered=original.text.replace('roadFriction','roadGrip');
  const after=verifyPluginManifest(tampered);
  assert.notEqual(before.fingerprint,after.fingerprint);
  assert.equal(before.cryptographic,false);
  assert.equal(before.signatureVerified,false);
  const invalid=verifyPluginManifest('not a manifest');
  assert.equal(invalid.valid,false);
  assert.ok(invalid.reasons.length>0);
});

/* ---------- mission S45-21: real cryptographic signature verification ---------- */
import {PLUGIN_SIGNATURE_V1,signPluginManifest,verifyPluginManifestSignature,
  PLUGIN_CONSUMPTION_V1,bindPluginSurface} from '../lab/w3-plugin-host.mjs';

const ecKeyPair=()=>globalThis.crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const pubJwk=key=>globalThis.crypto.subtle.exportKey('jwk',key.publicKey);
const boundManifest=(kind,spec,permissions=['read-project'])=>JSON.stringify({apiVersion:1,
  id:'fictional.bound-'+kind,version:'1.0.0',kind,title:'Bound sample',publisher:'fictional.example-labs',
  permissions,compatibility:{minHostApi:1,maxHostApi:1},
  capabilities:[{id:PLUGIN_HOST_V1.kindCapabilities[kind][0],summary:'Declared bound surface',spec}],
  entry:{mode:'declarative-only',description:'Bounded consumption surface sample'},limits:{maxRecords:8}});

test('ECDSA P-256 signatures verify real manifests and refuse tampering',async()=>{
  assert.equal(PLUGIN_SIGNATURE_V1.algorithm,'ECDSA-P256-SHA256');
  assert.equal(PLUGIN_SIGNATURE_V1.cryptographic,true);
  const text=samplePluginManifestTexts()[0].text;
  const own=await ecKeyPair();
  const sig=await signPluginManifest(text,own.privateKey);
  const ok=await verifyPluginManifestSignature({text,signature:sig,publicKeyJwk:await pubJwk(own)});
  assert.equal(ok.valid,true);
  assert.equal(ok.signatureVerified,true);
  const stranger=await ecKeyPair();
  const bad=await verifyPluginManifestSignature({text,signature:sig,publicKeyJwk:await pubJwk(stranger)});
  assert.equal(bad.valid,false); // a different key must not verify
  const tampered=await verifyPluginManifestSignature({text:text+' ',signature:sig,publicKeyJwk:await pubJwk(own)});
  assert.equal(tampered.valid,false);
  assert.ok(tampered.reasons.length>0);
  const ownPublic=await pubJwk(own);
  const malformed=await verifyPluginManifestSignature({text,signature:'not base64!!',publicKeyJwk:ownPublic});
  assert.equal(malformed.valid,false);
  assert.ok(malformed.reasons.length>0);
  await assert.rejects(()=>verifyPluginManifestSignature({text,signature:sig,publicKeyJwk:{kty:'RSA'}}),/EC P-256/);
});

test('admitSigned admits only with a trust-registered signing key and a valid signature',async()=>{
  const own=await ecKeyPair();
  const ownPublic=await pubJwk(own);
  const text=samplePluginManifestTexts()[0].text;
  const sig=await signPluginManifest(text,own.privateKey);
  const withKey=[{publisher:'fictional.example-labs',authorized:true,license:'Apache-2.0',signingKey:ownPublic}];
  const host=createPluginHost({grants:['read-project'],trust:withKey});
  const admitted=await host.admitSigned({source:'signed:sample',text},sig);
  assert.equal(admitted.signatureVerified,true);
  assert.equal(admitted.state,'enabled');
  // No signing key registered: loud refusal, not silent acceptance.
  const plain=createPluginHost({grants:['read-project'],trust});
  await assert.rejects(()=>plain.admitSigned({source:'signed:sample',text},sig),/no registered signing key/);
  // Bad signature: refused.
  const badHost=createPluginHost({grants:['read-project'],trust:withKey});
  const badSig=await signPluginManifest(text+'x',own.privateKey);
  await assert.rejects(()=>badHost.admitSigned({source:'signed:sample',text},badSig),/signature refused/);
  // Invalid trust signing key shape is refused at trust validation.
  assert.throws(()=>decidePluginTrust(JSON.parse(text),[{publisher:'fictional.example-labs',authorized:true,license:'Apache-2.0',signingKey:{kty:'RSA'}}]),/EC P-256/);
});

/* ---------- mission S45-05/06/07/08/12: runtime consumption surfaces ---------- */
test('bound kinds dispatch admitted descriptors through the real consumer modules',()=>{
  assert.equal(PLUGIN_CONSUMPTION_V1.executable,false);
  const host=createPluginHost({grants:['read-project','export-report','write-draft-notes'],trust});
  host.admit(boundManifest('simulation-model',{adapters:[
    {id:'sil-1',fidelity:'SIL',runtime:'reference-provider',capabilities:['signal-injection']},
    {id:'mil-1',fidelity:'MIL',runtime:'reference-provider',capabilities:['model-execution']},
    {id:'hil-1',fidelity:'HIL',runtime:'synthetic-fixture',capabilities:['read-only-observation']}]}));
  const sim=bindPluginSurface(host,'fictional.bound-simulation-model','1.0.0');
  assert.equal(sim.bound,true);
  const adapters=sim.invoke().adapters;
  assert.equal(adapters.length,3);
  assert.equal(adapters[2].access,'read-only');
  host.admit(boundManifest('communication-adapter',{profiles:[
    {name:'main',format:'dbc',text:'VERSION ""\n\nNS_:\n\nBS_:\n\nBU_: ECU\n\nBO_ 100 Msg: 8 ECU\n SG_ Sig : 0|8@1+ (1,0) [0|255] "kph" ECU\n'},
    {name:'trace',format:'ASC',text:'date Mon Dec 1 00:00:00 2025\nbase hex timestamps absolute\n'}]}));
  const comm=bindPluginSurface(host,'fictional.bound-communication-adapter','1.0.0');
  assert.equal(comm.invoke('main').profile.messages.length,1);
  assert.equal(comm.invoke('trace').inspection.format,'ASC');
  assert.throws(()=>comm.invoke('missing'),/Unknown declared profile/);
  host.admit(boundManifest('importer',{format:'vehicle-parameters',maxBytes:262144}));
  const importer=bindPluginSurface(host,'fictional.bound-importer','1.0.0');
  assert.match(importer.consumer,/twin-imports/);
  host.admit(boundManifest('exporter',{formats:['network-xml','trace-json']}));
  const exporter=bindPluginSurface(host,'fictional.bound-exporter','1.0.0');
  assert.equal(typeof exporter.invoke('network-xml'),'function');
  assert.throws(()=>exporter.invoke('signals-yaml'),/not declared by the plugin/);
  host.admit(boundManifest('automation-workflow',{steps:[{action:'set-parameter',key:'mass',value:1500}]},['read-project','write-draft-notes']));
  const workflow=bindPluginSurface(host,'fictional.bound-automation-workflow','1.0.0');
  const run=workflow.invoke([{action:'set-parameter',key:'mass',value:1500},{action:'record-note',note:'bounded note'}]);
  assert.equal(run.stepsExecuted,2);
  assert.equal(run.parameters.mass,1500);
  assert.throws(()=>workflow.invoke([{action:'set-parameter',key:'mass',value:1e9}]),/admitted range/);
  assert.throws(()=>workflow.invoke([{action:'format-disk'}]),/workflow action|step shape/);
});

test('descriptor-only kinds and disabled plugins refuse to bind',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  host.admit(samplePluginManifestTexts()[0].text); // sensor: descriptor-only surface
  host.admit(boundManifest('exporter',{formats:['network-xml']}));
  assert.throws(()=>bindPluginSurface(host,'fictional.sample-sensor','1.0.0'),/descriptor-only/);
  host.disable('fictional.bound-exporter','1.0.0');
  assert.throws(()=>bindPluginSurface(host,'fictional.bound-exporter','1.0.0'),/enabled plugin/);
  // An invalid declared spec refuses at bind time through the real consumer.
  const bad=createPluginHost({grants:['read-project'],trust});
  bad.admit(boundManifest('simulation-model',{adapters:[
    {id:'x',fidelity:'SIL',runtime:'reference-provider',capabilities:['signal-injection']},
    {id:'y',fidelity:'MIL',runtime:'not-admitted',capabilities:['model-execution']},
    {id:'z',fidelity:'HIL',runtime:'synthetic-fixture',capabilities:['read-only-observation']}]}));
  assert.throws(()=>bindPluginSurface(bad,'fictional.bound-simulation-model','1.0.0'),/Runtime not admitted/);
});

/* ---------- mission S45-01/02/11: visualization, panel and dashboard surfaces ---------- */
test('visualization bindings dispatch through the real view consumer and refuse non-operational modes',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  host.admit(boundManifest('visualization',{shadeMode:'wireframe',projection:'orthographic',view:'top'}));
  const surface=bindPluginSurface(host,'fictional.bound-visualization','1.0.0');
  assert.equal(surface.bound,true);
  assert.match(surface.consumer,/w3-viz-engineering-views/);
  const result=surface.invoke({distance:12});
  assert.equal(result.shadeMode,'wireframe');
  assert.equal(result.view,'top');
  assert.equal(result.pose.view,'top');
  assert.equal(result.pose.projection,'orthographic');
  assert.ok(Array.isArray(result.pose.position)&&result.pose.position.length===3);
  // R1 merged the configuration-gated photorealistic stack, so the consumer now
  // admits photorealistic as an honest candidate approximation; the surface must
  // carry the consumer's own status basis and never a ray-tracing or
  // certified-imagery claim.
  const photo=createPluginHost({grants:['read-project'],trust});
  photo.admit(boundManifest('visualization',{shadeMode:'photorealistic',projection:'perspective',view:'front'}));
  const photoSurface=bindPluginSurface(photo,'fictional.bound-visualization','1.0.0');
  const photoResult=photoSurface.invoke({distance:12});
  assert.equal(photoResult.shadeMode,'photorealistic');
  assert.equal(photoResult.shadeStatus.operational,true);
  assert.match(photoResult.shadeStatus.basis,/candidate approximation/);
  assert.doesNotMatch(photoResult.shadeStatus.basis,/ray tracing is operational|path tracing is operational|certified photoreal/);
  // A shade mode outside the admitted vocabulary is still refused by the real
  // consumer at bind time.
  const unknown=createPluginHost({grants:['read-project'],trust});
  unknown.admit(boundManifest('visualization',{shadeMode:'raytraced',projection:'perspective',view:'front'}));
  assert.throws(()=>bindPluginSurface(unknown,'fictional.bound-visualization','1.0.0'),/Unknown shade mode/);
  // Vocabulary outside the admitted views refuses at bind time.
  const bogus=createPluginHost({grants:['read-project'],trust});
  bogus.admit(boundManifest('visualization',{shadeMode:'solid',projection:'stereoscopic',view:'front'}));
  assert.throws(()=>bindPluginSurface(bogus,'fictional.bound-visualization','1.0.0'),/admitted vocabulary/);
});

test('engineering-panel bindings build a data-only menu model with no executable behaviour',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  host.admit(boundManifest('engineering-panel',{panels:[
    {id:'panel-a',label:'Declared panel A',items:[{id:'item-1',label:'First'},{id:'item-2',label:'Second'}]},
    {id:'panel-b',label:'Declared panel B',items:[{id:'item-3',label:'Third'}]}]}));
  const surface=bindPluginSurface(host,'fictional.bound-engineering-panel','1.0.0');
  assert.match(surface.consumer,/w3-ux-cockpit/);
  const result=surface.invoke();
  assert.equal(result.panels.length,2);
  assert.equal(result.panels[0].itemCount,2);
  assert.equal(result.panels[1].id,'panel-b');
  assert.match(result.notice,/no executable behaviour/);
  // Bounds refuse: 9 panels and a 13-item panel are outside the declared budgets.
  const many=createPluginHost({grants:['read-project'],trust});
  many.admit(boundManifest('engineering-panel',{panels:Array.from({length:9},(_,i)=>({id:'panel-'+i,label:'P'+i,items:[{id:'i',label:'I'}]}))}));
  assert.throws(()=>bindPluginSurface(many,'fictional.bound-engineering-panel','1.0.0'),/1-8 panels/);
  const items=createPluginHost({grants:['read-project'],trust});
  items.admit(boundManifest('engineering-panel',{panels:[{id:'panel-a',label:'A',items:Array.from({length:13},(_,i)=>({id:'item-'+i,label:'I'+i}))}]}));
  assert.throws(()=>bindPluginSurface(items,'fictional.bound-engineering-panel','1.0.0'),/Invalid declared engineering panel/);
});

test('dashboard bindings dispatch through the real perspective consumer',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  host.admit(boundManifest('dashboard',{perspectives:['vehicle-design','simulation']}));
  const surface=bindPluginSurface(host,'fictional.bound-dashboard','1.0.0');
  assert.match(surface.consumer,/w3-ux-perspectives/);
  const result=surface.invoke();
  assert.equal(result.dashboards.length,2);
  assert.equal(result.dashboards[0].id,'vehicle-design');
  assert.equal(result.dashboards[1].layout.version,1);
  assert.ok(Array.isArray(result.dashboards[1].layout.tabs));
  // Unknown perspectives and duplicates refuse through the real consumer.
  const unknown=createPluginHost({grants:['read-project'],trust});
  unknown.admit(boundManifest('dashboard',{perspectives:['not-a-workspace-perspective']}));
  assert.throws(()=>bindPluginSurface(unknown,'fictional.bound-dashboard','1.0.0'),/Unknown workspace perspective/);
  const dup=createPluginHost({grants:['read-project'],trust});
  dup.admit(boundManifest('dashboard',{perspectives:['simulation','simulation']}));
  assert.throws(()=>bindPluginSurface(dup,'fictional.bound-dashboard','1.0.0'),/unique workspace perspectives/);
});

test('runtime-integration bindings validate providers through the real bridge protocol',()=>{
  const host=createPluginHost({grants:['read-project'],trust});
  host.admit(boundManifest('runtime-integration',{providerProtocol:{version:'1.0.0',supported:['1.0.0','1.0.0']},
    providers:[{id:'native-core-scenario',mode:'execute',health:'ok'},{id:'replay-fixture',mode:'replay',health:'degraded'}]}));
  const surface=bindPluginSurface(host,'fictional.bound-runtime-integration','1.0.0');
  assert.match(surface.consumer,/runtime\/bridge\.mjs#providerDescriptors/);
  const result=surface.invoke();
  assert.equal(result.protocol.state,'compatible');
  assert.equal(result.descriptors.length,2);
  const execute=result.descriptors.find(d=>d.id==='native-core-scenario');
  assert.ok(execute.capabilities.includes('run-batch'));
  assert.ok(execute.capabilities.includes('host-batch-resource-observation'));
  const replay=result.descriptors.find(d=>d.id==='replay-fixture');
  assert.ok(replay.capabilities.includes('import-recorded'));
  // Interactive capabilities are always withheld: the bridge never grants them here.
  assert.ok(execute.unsupported.some(u=>u.capability==='live-control'));
  // An incompatible advertisement yields the loud incompatible state, never a silent accept.
  const odd=createPluginHost({grants:['read-project'],trust});
  odd.admit(boundManifest('runtime-integration',{providerProtocol:{version:'2.0.0',supported:['2.0.0','2.0.0']},
    providers:[{id:'native-core-scenario',mode:'execute',health:'ok'}]}));
  const oddResult=bindPluginSurface(odd,'fictional.bound-runtime-integration','1.0.0').invoke();
  assert.equal(oddResult.protocol.state,'incompatible');
  assert.equal(oddResult.descriptors[0].capabilities.length,0);
  // Vocabulary outside the admitted provider vocabularies refuses at bind time;
  // a malformed protocol version refuses before the bridge is ever consulted.
  const bogus=createPluginHost({grants:['read-project'],trust});
  bogus.admit(boundManifest('runtime-integration',{providerProtocol:{version:'1.0',supported:['1.0','1.0']},
    providers:[{id:'native-core-scenario',mode:'execute',health:'ok'}]}));
  assert.throws(()=>bindPluginSurface(bogus,'fictional.bound-runtime-integration','1.0.0'),/well-formed bridge version/);
  const badHealth=createPluginHost({grants:['read-project'],trust});
  badHealth.admit(boundManifest('runtime-integration',{providerProtocol:{version:'1.0.0',supported:['1.0.0','1.0.0']},
    providers:[{id:'native-core-scenario',mode:'execute',health:'healthy'}]}));
  assert.throws(()=>bindPluginSurface(badHealth,'fictional.bound-runtime-integration','1.0.0'),/Invalid declared runtime provider/);
});