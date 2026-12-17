/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-08: graceful missing-dependency recovery. Degraded mode carries
   the loud refusal reason plus an admitted fallback provider; the admission
   boundary is preserved — the fallback itself must pass the real adapter gate.
   Package discovery keeps its per-file isolation and never hides a rejection. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveAdapterWithFallback,admitSimulationAdapter} from '../lab/simulation-adapters.mjs';
import {discoverLocalPackages} from '../lab/package-discovery.mjs';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const declared={id:'ext-sim',fidelity:'MIL',runtime:'some-unadmitted-runtime',capabilities:['model-execution']};

test('unadmitted declarations degrade to an admitted fallback, never silently',()=>{
  const plain=resolveAdapterWithFallback(declared);
  assert.equal(plain.admitted,false);
  assert.equal(plain.degraded,false);
  assert.match(plain.reason,/Runtime not admitted for fidelity/);
  assert.equal(plain.fallback,null);

  const degraded=resolveAdapterWithFallback(declared,{fallback:true});
  assert.equal(degraded.admitted,false);
  assert.equal(degraded.degraded,true);
  assert.match(degraded.reason,/Runtime not admitted/);
  assert.equal(degraded.fallback.adapter.fidelity,'SIL');
  assert.equal(degraded.fallback.adapter.runtime,'reference-provider');
  assert.equal(degraded.fallback.adapter.access,'simulate');
  assert.match(degraded.fallback.notice,/Degraded mode/);
  // The fallback id derives from the declaration but stays admitted.
  assert.equal(degraded.fallback.adapter.id,'ext-sim-fallback');

  // An explicitly refused fallback (false) keeps the loud refusal only.
  const refused=resolveAdapterWithFallback(declared,{fallback:false});
  assert.equal(refused.degraded,false);
  assert.equal(refused.fallback,null);
  assert.throws(()=>resolveAdapterWithFallback(declared,{fallback:'yes'}),/Invalid fallback/);
  assert.throws(()=>resolveAdapterWithFallback(declared,{escape:true}),/Unsupported recovery option/);
});

test('recovery never launder an unadmitted runtime into admission',()=>{
  // A declaration that is already valid admits directly, no degradation.
  const good={id:'ok',fidelity:'SIL',runtime:'reference-provider',capabilities:['signal-injection']};
  const result=resolveAdapterWithFallback(good,{fallback:true});
  assert.equal(result.admitted,true);
  assert.equal(result.degraded,false);
  assert.equal(result.fallback,null);
  // The fallback path itself is gated by the real adapter boundary.
  assert.throws(()=>admitSimulationAdapter({id:'x',fidelity:'HIL',runtime:'reference-provider',capabilities:['read-only-observation']}),/Runtime not admitted/);
});

test('package discovery keeps per-file isolation and surfaces rejections',()=>{
  const root=mkdtempSync(join(tmpdir(),'w6-de-recovery-'));
  try{
    mkdirSync(root,{recursive:true});
    writeFileSync(join(root,'good.json'),JSON.stringify({
      apiVersion:1,id:'fictional.de-recovery',version:'1.0.0',license:'Apache-2.0',
      permissions:[],dependencies:[],capabilities:['signal-definitions'],
      signals:[{id:'speed',schemaVersion:1,type:'number',unit:'km/h'}]}));
    writeFileSync(join(root,'bad.json'),'{ not json');
    const result=discoverLocalPackages(root,{source:'w6-test'});
    assert.equal(result.admitted.length,1);
    assert.equal(result.rejected.length,1);
    assert.match(result.rejected[0].reason,/Extension manifest|JSON/);
    assert.equal(result.admitted[0].admission,'MANIFEST_VALIDATED_ONLY');
    assert.equal(result.admitted[0].signatureVerified,false);
  }finally{rmSync(root,{recursive:true,force:true})}
  // An unreadable declared directory is a loud refusal, not a silent empty result.
  assert.throws(()=>discoverLocalPackages(join(tmpdir(),'definitely-missing-dir-w6')),/not readable/);
});