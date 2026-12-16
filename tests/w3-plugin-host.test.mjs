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