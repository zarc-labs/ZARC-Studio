// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {importP01NativeMeasurement} from '../lab/measurement.mjs';
import {nativeRoleObservation,nativeMeasurementHierarchy} from '../lab/native-twin-observations.mjs';

// Synthetic test fixture copied from the repository's existing P01 measurement test.
// This is not a native execution record and cannot establish actual provider evidence.
function nativeP01MeasurementFixture(count=2){
 const frames=[];
 for(let sequence=1;sequence<=count;sequence++){
  const f={sequence,logical_ms:sequence*1000,clockBasis:'application-logical-grant',projectSha256:'d'.repeat(64),campaignSha256:'e'.repeat(64)};
  for(const [zone,edge,adc,output] of [['front','body',100,1],['rear','power',200,0]]){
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
test('P01 role projection preserves exact logical time, provenance and observed values',()=>{
 const report=nativeP01MeasurementFixture(),record=importP01NativeMeasurement(identity,report,'1.0.0');
 const v=nativeRoleObservation(record,1000);
 assert.deepEqual(v.roles.map(r=>r.id),['front','rear','body','power','hpc']);
 assert.equal(v.roles.find(r=>r.id==='front').signals.find(s=>s.id==='adc').value,100);
 assert.equal(v.roles.find(r=>r.id==='rear').signals.find(s=>s.id==='adc').value,200);
 assert.equal(v.identity.sessionId,'run-1');assert.equal(v.provenance.sourceRevision,report.sourceRevision);assert.equal(v.provenance.artifactSha256,report.providerSha256);
 assert.equal(v.clockDomain,'p01.application-grant');assert.equal(v.timeMs,1000);
 assert.ok(v.classification.includes('not physical telemetry'));
});
test('unavailable timestamp does not fabricate a zero or carry forward stale data',()=>{
 const record=importP01NativeMeasurement(identity,nativeP01MeasurementFixture(),'1.0.0');
 const v=nativeRoleObservation(record,999);
 assert.ok(v.roles.flatMap(r=>r.signals).every(s=>s.quality==='unavailable'&&s.value===null));
 assert.throws(()=>nativeRoleObservation(record,-1));
 const invalid=JSON.parse(JSON.stringify(record));invalid.identity.providerId='unadmitted';assert.throws(()=>nativeRoleObservation(invalid,1000));
});

test('native inventory keeps exact session, clock, source and all retained values',()=>{
 const report=nativeP01MeasurementFixture(),record=importP01NativeMeasurement(identity,report,'1.0.0');
 const t=nativeMeasurementHierarchy(record),clocks=t.inventory();
 assert.equal(clocks.length,1);assert.equal(clocks[0].id,'p01.application-grant');assert.deepEqual(clocks[0].times,[1000,2000]);
 const source='p01.front.application-grant',v=t.at(clocks[0].id,1000,source);
 assert.equal(t.identity().sessionId,'run-1');assert.equal(t.provenance().artifactSha256,report.providerSha256);
 assert.equal(v.signals.find(s=>s.id==='adc').observations[0].value,100);
 assert.ok(t.at(clocks[0].id,999,source).signals.every(s=>s.quality==='unavailable'&&s.observations.length===0));
 assert.throws(()=>t.at('unknown',1000,source));assert.throws(()=>t.at(clocks[0].id,-1,source));
});
