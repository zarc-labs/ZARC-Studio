// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ProviderSession,SpeedConsumer,decodeProvider,runProviderContractCampaign} from '../studio/vendor-contract-campaign.mjs';
test('independent supplier encodings satisfy unchanged consumer contract',()=>{
  const report=runProviderContractCampaign();
  assert.equal(report.verdict,'PASS');assert.equal(report.consumer.samples,8);
  assert.equal(report.active,'milli');
  assert.notDeepEqual(report.events[1].packet,report.events[6].packet);
});
test('switch preserves consumer state and rejects incompatible contract',()=>{
  const s=new ProviderSession();s.sample(5.2,100);s.switchProvider('milli');s.sample(12.4,200);
  assert.equal(s.consumer.samples,2);assert.equal(s.consumer.last.speed,12.4);
  assert.throws(()=>s.switchProvider('incompatible'),/INCOMPATIBLE/);
  assert.equal(s.provider,'milli');assert.equal(s.events.at(-1).status,'REJECTED');
});
test('consumer rejects stale, repeated, wrong-unit and out-of-range samples',()=>{
  const c=new SpeedConsumer(),sample=decodeProvider('decimal',{sequence:1,timeMs:100,decimetresPerSecond:52});
  c.receive(sample,100);
  assert.throws(()=>c.receive(sample,100),/SEQUENCE/);
  assert.throws(()=>c.receive({...sample,sequence:2},401),/STALE/);
  assert.throws(()=>c.receive({...sample,sequence:2,unit:'km/h'},100),/CONTRACT/);
  assert.throws(()=>c.receive({...sample,sequence:2,speed:46},100),/RANGE/);
  assert.equal(c.snapshot().samples,1);
});
test('malformed provider packets are rejected',()=>{
  assert.throws(()=>decodeProvider('milli',{counter:1,stamp:0,velocityMmS:NaN}),/INVALID/);
  assert.throws(()=>decodeProvider('decimal',{sequence:1,timeMs:0,decimetresPerSecond:-1}),/RANGE/);
  assert.throws(()=>decodeProvider('unknown',{}),/INCOMPATIBLE/);
});
