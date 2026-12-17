// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProviderRun} from '../tools/wp09-native-provider-benchmark.mjs';
const commit='a'.repeat(40),studioRevision='b'.repeat(40),providerSha256='c'.repeat(64);
const config=(profile,value)=>({commit,studioRevision,profile,value});
const result=(profile,observations)=>({state:'COMPLETED',acceptance:'NOT RUN',source_revision:commit,studio_revision:studioRevision,profile,provider_sha256:providerSha256,observations});
const scenario=()=>({...result('native-core-scenario',{frames:['composed','started','request-admitted','request-repeated','queue-delivery','faulted','stopped'].map(event=>({event,...(event==='request-admitted'?{value:50}:event==='queue-delivery'?{code:42}:{})}))}),origin:'fresh-native-core-scenario',health:'ok'});
test('provider benchmark admits only fixed workload outcomes and matching evidence identity',()=>{
 assert.deepEqual(validateProviderRun(scenario(),config('native-core-scenario',50)),{frames:7,tests:0,providerSha256,hostBatchUsage:null});
 for(const key of ['state','acceptance','source_revision','studio_revision','profile','provider_sha256','health','origin']){
  assert.throws(()=>validateProviderRun({...scenario(),[key]:'bad'},config('native-core-scenario',50)));
 }
 assert.throws(()=>validateProviderRun(scenario(),config('native-core-scenario',17)));
 const missing=scenario();missing.observations.frames.pop();assert.throws(()=>validateProviderRun(missing,config('native-core-scenario',50)));
 const queue=scenario();queue.observations.frames[4].code=41;assert.throws(()=>validateProviderRun(queue,config('native-core-scenario',50)));
 assert.throws(()=>validateProviderRun(result('unadmitted',{}),config('unadmitted')));
 assert.throws(()=>validateProviderRun(result('native-core',{tests:[null]}),config('native-core')));
});
test('native service, host and native test workload validation',()=>{
 const usage={elapsed_ns:500},service=result('native-service',{frames:[true,false,true].map(service_available=>({service_available})),host_batch_usage:usage});
 assert.equal(validateProviderRun(service,config('native-service')).hostBatchUsage,usage);
 assert.throws(()=>validateProviderRun(result('native-service',{frames:[{service_available:true}]}),config('native-service')));
 for(const profile of ['host-vehicle','host-socket']){
  assert.equal(validateProviderRun(result(profile,{frames:Array.from({length:24},()=>({}))}),config(profile)).frames,24);
  assert.throws(()=>validateProviderRun(result(profile,{frames:[{}]}),config(profile)));
 }
 const frames=[true,true,false].map(a_available=>({a_available,b_observed_value:10752}));
 assert.equal(validateProviderRun(result('host-guest-pair',{frames}),config('host-guest-pair')).frames,3);
 assert.throws(()=>validateProviderRun(result('host-guest-pair',{frames:frames.map(f=>({...f,b_observed_value:0}))}),config('host-guest-pair')));
 for(const profile of ['native-core','host-guests']){
  assert.equal(validateProviderRun(result(profile,{tests:[{result:'PASS'}]}),config(profile)).tests,1);
  assert.throws(()=>validateProviderRun(result(profile,{tests:[]}),config(profile)));
  assert.throws(()=>validateProviderRun(result(profile,{tests:[{result:'FAIL'}]}),config(profile)));
 }
});
