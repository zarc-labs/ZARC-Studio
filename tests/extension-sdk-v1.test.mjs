// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProject} from '../lab/project.mjs';
import {EXTENSION_SDK_V1,parseExtensionManifestV1,discoverExtensionsV1,installExtensionV1,removeExtensionV1} from '../lab/extension-sdk-v1.mjs';
import {run} from '../cli/main.mjs';
const alpha=readFileSync(new URL('../examples/alpha.json',import.meta.url),'utf8');
const beta=readFileSync(new URL('../examples/beta.json',import.meta.url),'utf8');
const sample=()=>JSON.parse(alpha);
const docs=()=>[{source:'local beta',text:beta},{source:'local alpha',text:alpha}];

test('SDK v1 discovers independent packages without rebuilding core; deterministic namespace and units',()=>{
  const result=discoverExtensionsV1(docs()), again=discoverExtensionsV1(docs().reverse());
  assert.deepEqual(result,again);
  assert.equal(result.apiVersion,EXTENSION_SDK_V1.apiVersion);
  assert.equal(result.records[0].manifest.id,'fictional.alpha');
  assert.equal(result.records[1].manifest.id,'fictional.beta');
  assert.equal(result.records[0].signals[0].id,'fictional.alpha/v1/velocity');
  assert.equal(result.records[1].signals[0].id,'fictional.beta/v1/velocity');
  assert.equal(result.records[0].signals[0].unit,'m/s');
  assert.equal(result.records[1].signals[0].unit,'km/h');
  assert.ok(result.records.every(r=>!r.signatureVerified&&!r.executable&&r.admission==='MANIFEST_VALIDATED_ONLY'));
  assert.ok(Object.isFrozen(result.records[0].manifest.signals[0]));
  assert.throws(()=>result.records[0].manifest.signals[0].unit='invalid',TypeError);
  assert.deepEqual(parseExtensionManifestV1(alpha),sample());
});
test('public manifest profile rejects executable, incompatible and ambiguous nested declarations',()=>{
  for(const invalid of [
    {...sample(),apiVersion:2},{...sample(),permissions:['network']},
    {...sample(),dependencies:['fictional.beta']},{...sample(),capabilities:['execute']},
    {...sample(),entrypoint:'untrusted.mjs'},
    {...sample(),signals:[{...sample().signals[0],handler:'untrusted'}]},
    {...sample(),signals:[{...sample().signals[0],id:'path/velocity'}]},
    {...sample(),signals:[{...sample().signals[0],unit:'x'.repeat(33)}]},
    {...sample(),signals:[sample().signals[0],sample().signals[0]]},
    {...sample(),ecuTypes:[{id:'zone',name:'Zone',cpu:5,cost:10,driver:'untrusted'}]}
  ])assert.throws(()=>parseExtensionManifestV1(JSON.stringify(invalid)));
  assert.throws(()=>parseExtensionManifestV1('{bad'));
  assert.throws(()=>parseExtensionManifestV1(' '.repeat(128_001)));
  assert.throws(()=>discoverExtensionsV1([{source:'a',text:alpha},{source:'b',text:alpha}]),/Conflicting/);
  assert.throws(()=>discoverExtensionsV1([{source:'a',text:alpha},{source:'a',text:beta}]),/duplicate/);
  assert.throws(()=>discoverExtensionsV1([{source:'a',text:alpha,load:true}]));
});
test('SDK boundary accepts 128 distinct signals and 32 manifest documents; refuses excess and aggregate bytes',()=>{
  const signals=Array.from({length:128},(_,i)=>({...sample().signals[0],id:'signal'+i}));
  assert.equal(parseExtensionManifestV1(JSON.stringify({...sample(),signals})).signals.length,128);
  assert.throws(()=>parseExtensionManifestV1(JSON.stringify({...sample(),signals:[...signals,{...signals[0],id:'extra'}]})));
  const entries=Array.from({length:32},(_,i)=>({source:'local '+i,text:JSON.stringify({...sample(),id:'fictional.vendor'+i})}));
  assert.equal(discoverExtensionsV1(entries).records.length,32);
  assert.throws(()=>discoverExtensionsV1([...entries,entries[0]]));
  assert.throws(()=>discoverExtensionsV1([]));
  assert.throws(()=>discoverExtensionsV1([{source:'x'.repeat(257),text:alpha}]));
  const padded=entries.slice(0,21).map(entry=>({...entry,text:entry.text+' '.repeat(100_000)}));
  assert.throws(()=>discoverExtensionsV1(padded),/byte limit/);
});
test('SDK snapshot lifecycle preserves unrelated configuration and refuses duplicates without side effects',()=>{
  const before=createProject({name:'SDK example',kind:'EV',architecture:'zonal'}), original=structuredClone(before);
  const a=installExtensionV1(before,alpha);
  const b=installExtensionV1(a,beta);
  assert.equal(b.packages.length,2);
  assert.deepEqual(before,original);
  assert.throws(()=>installExtensionV1(b,alpha));
  assert.throws(()=>installExtensionV1(b,JSON.stringify({...sample(),permissions:['device']})));
  assert.deepEqual(removeExtensionV1(b,'fictional.beta'),a);
  assert.deepEqual(removeExtensionV1(a,'fictional.alpha'),before);
  assert.throws(()=>removeExtensionV1(a,'fictional.beta'));
  assert.equal(a.packages.length,1);assert.equal(b.packages.length,2);
});
test('unified CLI exposes SDK discovery and refuses a mixed valid/invalid batch without partial output',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'extension-sdk-v1-'));
  const invoke=async (...args)=>{let stdout='',stderr='';const code=await run(args,{out:{write:s=>stdout+=s},err:{write:s=>stderr+=s}});return {code,stdout,stderr}};
  try{
    const a=join(dir,'a.json'),b=join(dir,'b.json'),bad=join(dir,'bad.json'),batch=join(dir,'batch.json');
    writeFileSync(a,alpha);writeFileSync(b,beta);writeFileSync(bad,JSON.stringify({...sample(),permissions:['network']}));
    const result=await invoke('package','discover',b,a);
    assert.equal(result.code,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),discoverExtensionsV1([{source:a,text:alpha},{source:b,text:beta}]));
    const rejected=await invoke('package','discover',a,bad);
    assert.equal(rejected.code,1);assert.equal(rejected.stdout,'');
    writeFileSync(batch,JSON.stringify({version:1,commands:[['package','discover',a,b]]}));
    const batched=await invoke('batch','run',batch);
    assert.equal(batched.code,0,batched.stderr);
    assert.deepEqual(JSON.parse(batched.stdout).results[0].result,JSON.parse(result.stdout));
    assert.equal(readFileSync(a,'utf8'),alpha);assert.equal(readFileSync(b,'utf8'),beta);
  }finally{rmSync(dir,{recursive:true,force:true})}
});
