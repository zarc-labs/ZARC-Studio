// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {expectedEvents,reviewBusCampaign} from '../studio/bus-campaign.mjs';
function fixture() {
  const hash='a'.repeat(64);
  return {schema:'zarc.virtual-bus-campaign/1',source_commit:'a'.repeat(40),
    zephyr_commit:'b'.repeat(40),scope:'ZEPHYR_RENODE_TWO_ECU',result:'PASS_SCOPED',
    someip_profile:'REQUEST_RESPONSE_UDP',physical_hardware:'NOT RUN',acceptance:'NOT RUN',
    images:[0,1].map(ecu=>({ecu,elf_sha256:hash})),
    observations:[0,1].map(ecu=>({ecu,uart_sha256:hash,events:expectedEvents(ecu).map(s=>JSON.parse(s))}))};
}
test('reviews all four transports and both ECU directions',()=>{
  assert.equal(reviewBusCampaign(fixture()).rows.length,20);
});
test('rejects missing, duplicate and physically qualified evidence',()=>{
  const a=fixture();a.observations[0].events.pop();
  assert.throws(()=>reviewBusCampaign(a),/protocol evidence/);
  const b=fixture();b.observations[1].events[0]=b.observations[1].events[1];
  assert.throws(()=>reviewBusCampaign(b),/protocol evidence/);
  const c=fixture();c.physical_hardware='PASS';
  assert.throws(()=>reviewBusCampaign(c),/scope/);
});
