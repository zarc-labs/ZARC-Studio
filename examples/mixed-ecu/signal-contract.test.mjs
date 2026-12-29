// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeCommand,readFreshSpeed} from './signal-contract.mjs';
test('UART commands are bounded and newline terminated',()=>{
  assert.equal(encodeCommand('speed',12),'SPEED 12\n');
  assert.equal(encodeCommand('door',true),'DOOR 1\n');
  assert.equal(encodeCommand('fault',false),'FAULT 0\n');
  for(const [a,v] of [['speed',46],['speed',1.5],['door',1],['unknown',true]])
    assert.equal(encodeCommand(a,v),null);
});
test('VHAL speed requires an available fresh reference feed',()=>{
  const f={schema:'zarc.aaos.telemetry/1',source:'AAOS_REFERENCE_VHAL_DEBUG',serial:'emulator-5554',
    timestampMs:1000,properties:{speed:{status:'AVAILABLE',value:12.4}}};
  assert.equal(readFreshSpeed(f,1100),12);
  assert.equal(readFreshSpeed(f,20000),null);
  assert.equal(readFreshSpeed({...f,serial:'physical'},1100),null);
  assert.equal(readFreshSpeed({...f,properties:{speed:{status:'UNAVAILABLE',value:12}}},1100),null);
});
