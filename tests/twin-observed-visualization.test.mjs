// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// C03 track tests: the digital twin must display admitted observation values,
// not illustrative animation. These tests exercise the pure projection and the
// renderer indication maths only; no browser, GPU or Babylon runtime is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {importP01NativeMeasurement} from '../lab/measurement.mjs';
import {twinSignalFeed} from '../lab/native-twin-observations.mjs';
import {observedIndication,bindObservedIndications} from '../lab/renderer.mjs';

// Synthetic fixture copied from the repository's existing P01 measurement test.
// It is not a native execution record and cannot establish provider evidence.
function p01Report(count=3){
 const frames=[];
 for(let sequence=1;sequence<=count;sequence++){
  const f={sequence,logical_ms:sequence*1000,clockBasis:'application-logical-grant',projectSha256:'d'.repeat(64),campaignSha256:'e'.repeat(64)};
  for(const [zone,edge,adc,output] of [['front','body',100*sequence,1],['rear','power',200,0]]){
   Object.assign(f,{[zone+'_adc']:adc,[zone+'_demand']:output,[zone+'_output']:output,[zone+'_seq']:sequence,[zone+'_model_input_uv']:adc*100,
    [edge+'_demand']:output,[edge+'_epoch']:1,[edge+'_tx_seq']:sequence,[edge+'_matched_zone_rx_seq']:sequence});
  }
  Object.assign(f,{hpc_grant_observed:true,hpc_front_seq:sequence,hpc_rear_seq:sequence,hpc_bits:1});
  frames.push(f);
 }
 return {version:1,profile:'p01-native',mode:'emulated',origin:'fresh-native-p01-campaign',sourceRevision:'a'.repeat(40),
  studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',frames,omissionReason:null};
}
const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'p01-native',mode:'emulated'};
const feedFor=(count=3)=>twinSignalFeed(importP01NativeMeasurement(identity,p01Report(count),'1.0.0'),{clockDomain:'p01.application-grant'});

test('twin signal feed projects only admitted observations at the requested clock',()=>{
 const feed=feedFor();
 assert.equal(feed.clockDomain,'p01.application-grant');
 assert.deepEqual(feed.times(),[1000,2000,3000]);
 assert.equal(feed.identity().sessionId,'run-1');
 assert.equal(feed.provenance().artifactSha256,'c'.repeat(64));
 assert.ok(feed.sources().includes('p01.front.application-grant'));
 assert.ok(feed.classification.includes('never physical telemetry'));
 // The declared range comes from the admitted catalog, not an invented scale.
 const front=feed.signals().find(s=>s.localId==='adc'&&s.sourceId==='p01.front.application-grant');
 assert.equal(front.min,0);assert.equal(front.max,65535);assert.equal(front.unit,'count');
 assert.deepEqual(front.observations.map(o=>o.value),[100,200,300]);
 assert.throws(()=>twinSignalFeed(importP01NativeMeasurement(identity,p01Report(),'1.0.0'),{clockDomain:'absent.domain'}),/No admitted signal observations/);
 assert.throws(()=>twinSignalFeed(importP01NativeMeasurement(identity,p01Report(),'1.0.0')),/Explicit observation clock domain required/);
});

test('twin signal feed never carries a value forward or fabricates an unavailable one',()=>{
 const feed=feedFor();
 const front=id=>'p01.front.application-grant';
 const at2000=feed.at(2000).find(s=>s.sourceId===front()&&s.localId==='adc');
 assert.equal(at2000.value,200);assert.equal(at2000.timeMs,2000);assert.equal(at2000.quality,'valid');
 // Before the first retained observation there is nothing to display.
 const before=feed.at(500).find(s=>s.sourceId===front()&&s.localId==='adc');
 assert.equal(before.value,null);assert.equal(before.quality,'unavailable');assert.equal(before.retained,false);
 // A timestamp with no observation reports the most recent retained sample with
 // its own time, so a consumer can never mistake it for a current reading.
 const between=feed.at(2500).find(s=>s.sourceId===front()&&s.localId==='adc');
 assert.equal(between.value,200);assert.equal(between.timeMs,2000);
 for(const bad of [-1,1.5,NaN,'2000',null])assert.throws(()=>feed.at(bad),/Invalid observation time/);
});

test('twin signal feed returns independent copies of its projections',()=>{
 const feed=feedFor(),first=feed.signals();
 first[0].observations.push({sequence:99,timeMs:9999,quality:'valid',value:9999});
 first[0].localId='tampered';
 assert.equal(feed.signals()[0].localId,'adc');
 assert.ok(feed.signals()[0].observations.every(o=>o.sequence!==99));
});

test('observed indication maps only valid readings and reports out-of-range values',()=>{
 assert.deepEqual(observedIndication({quality:'valid',value:50,min:0,max:100}),{value:50,normalized:.5,quality:'valid',outOfRange:false,clamped:false});
 assert.equal(observedIndication({quality:'valid',value:50,min:null,max:null}).normalized,null);
 // A non-valid quality never produces a number, whatever the payload carries.
 for(const quality of ['stale','invalid','missing','unavailable','disconnected','unknown','unverified'])
  assert.deepEqual(observedIndication({quality,value:null,min:0,max:1}),{value:null,normalized:null,quality,outOfRange:false,clamped:false});
 // An observed value outside the declared range is clamped and disclosed.
 assert.deepEqual(observedIndication({quality:'valid',value:140,min:0,max:100}),{value:100,normalized:1,quality:'valid',outOfRange:true,clamped:true});
 assert.equal(observedIndication({quality:'valid',value:-4,min:0,max:100}).clamped,true);
 // A valid quality with a non-finite or missing value is refused, never shown as zero.
 // `null`/`undefined` fail Number.isFinite, so they are refused here too.
 for(const value of [NaN,Infinity,null,undefined,'50'])assert.throws(()=>observedIndication({quality:'valid',value,min:0,max:100}),/Invalid observed value/);
 // An unbounded range is admissible; an inverted range is not.
 assert.equal(observedIndication({quality:'valid',value:50,min:10,max:null}).normalized,null);
 assert.equal(observedIndication({quality:'valid',value:50,min:null,max:null}).normalized,null);
 assert.throws(()=>observedIndication({quality:'valid',value:50,min:9,max:1}),/inverted/);
 // A range that is present but not numeric is refused rather than ignored.
 assert.throws(()=>observedIndication({quality:'valid',value:50,min:'0',max:100}),/Invalid declared observation range/);
 // An omitted range means unbounded, which is admissible and simply unnormalised.
 assert.deepEqual(observedIndication({quality:'valid',value:50}),{value:50,normalized:null,quality:'valid',outOfRange:false,clamped:false});
 assert.throws(()=>observedIndication(null));assert.throws(()=>observedIndication([1,2]));
});

test('observed indications bind only to declared twin identities without guessing',()=>{
 const identities=['front','rear','body'],reading={quality:'valid',value:1,min:0,max:1};
 const bound=bindObservedIndications([{id:'front',reading},{id:'rear',reading:{quality:'stale',value:null,min:0,max:1}}],identities);
 assert.equal(bound.length,2);
 assert.equal(bound[0].id,'front');assert.equal(bound[0].indication.value,1);
 assert.equal(bound[1].indication.value,null);
 assert.throws(()=>bindObservedIndications([{id:'ghost',reading}],identities),/Unknown twin identity/);
 assert.throws(()=>bindObservedIndications([{id:'front',reading},{id:'front',reading}],identities),/Duplicate twin identity/);
 assert.throws(()=>bindObservedIndications([],identities),/Invalid observed indication batch/);
 assert.throws(()=>bindObservedIndications([{id:'front',reading}],[]),/Twin identities are required/);
 // A missing or malformed reading is refused by the reading validator, not guessed.
 assert.throws(()=>bindObservedIndications([{id:'front'}],identities),/Invalid observed reading/);
 assert.throws(()=>bindObservedIndications([{id:'front',quality:'valid',value:1}],identities),/Invalid observed reading/);
 assert.throws(()=>bindObservedIndications([{id:'front',reading:null}],identities),/Invalid observed reading/);
});