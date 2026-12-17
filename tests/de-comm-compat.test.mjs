/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W5 closure (mission §28, S28-18): bounded protocol-version compatibility
   rules (SOME/IP interface versions, CAN vs CAN FD mixing, UDS session and
   DoIP activation versions). Modelling rules only; no standards conformance. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  checkSomeIpInterfaceVersion,checkCanFamilyMixing,checkUdsSessionVersion,
  checkDoIpActivationVersion,checkProtocolVersionCompatibility,
  protocolVersionRuleSummary,COMPAT_PROTOCOLS,
} from '../lab/comm-compatibility.mjs';

test('SOME/IP interface versions: major must match, minor must not exceed',()=>{
  assert.equal(checkSomeIpInterfaceVersion({offeredMajor:1,offeredMinor:5,requestedMajor:1,requestedMinor:3}).compatible,true);
  assert.equal(checkSomeIpInterfaceVersion({offeredMajor:1,offeredMinor:5,requestedMajor:1,requestedMinor:6}).compatible,false);
  const major=checkSomeIpInterfaceVersion({offeredMajor:1,offeredMinor:9,requestedMajor:2,requestedMinor:0});
  assert.equal(major.compatible,false);
  assert.match(major.reason,/major-version mismatch/);
  assert.throws(()=>checkSomeIpInterfaceVersion({offeredMajor:-1,offeredMinor:0,requestedMajor:1,requestedMinor:0}),/offeredMajor/);
});

test('CAN family mixing refuses incompatible node/network combinations',()=>{
  const fdNet=checkCanFamilyMixing({networkFormat:'can-fd',nodes:[{id:'a',canFdCapable:true},{id:'b',canFdCapable:false}]});
  assert.equal(fdNet.compatible,false);
  assert.equal(fdNet.problems.length,1);
  assert.match(fdNet.problems[0].problem,/classic-CAN-only node/);
  const classicWithFd=checkCanFamilyMixing({networkFormat:'can',nodes:[{id:'a',canFdCapable:true}]});
  assert.equal(classicWithFd.compatible,false);
  const classicOk=checkCanFamilyMixing({networkFormat:'can',nodes:[{id:'a',canFdCapable:true,classicMode:true},{id:'b',canFdCapable:false}]});
  assert.equal(classicOk.compatible,true);
  const fdOk=checkCanFamilyMixing({networkFormat:'can-fd',nodes:[{id:'a',canFdCapable:true}]});
  assert.equal(fdOk.compatible,true);
  assert.throws(()=>checkCanFamilyMixing({networkFormat:'can-x',nodes:[{id:'a',canFdCapable:true}]}),/Invalid CAN network format/);
});

test('UDS session and DoIP activation version rules',()=>{
  assert.equal(checkUdsSessionVersion({ecuVersion:3,testerVersion:2}).compatible,true);
  assert.equal(checkUdsSessionVersion({ecuVersion:1,testerVersion:3}).compatible,false);
  assert.equal(checkDoIpActivationVersion({vehicleProtocolYear:2010%256,testerProtocolYear:2010%256}).compatible,true);
  assert.equal(checkDoIpActivationVersion({vehicleProtocolYear:200,testerProtocolYear:201}).compatible,false);
});

test('dispatch covers every admitted protocol and refuses unknown ones',()=>{
  assert.equal(COMPAT_PROTOCOLS.length,4);
  assert.equal(checkProtocolVersionCompatibility({protocol:'someip-interface',offeredMajor:1,offeredMinor:1,requestedMajor:1,requestedMinor:1}).compatible,true);
  assert.equal(checkProtocolVersionCompatibility({protocol:'can-family',networkFormat:'can-fd',nodes:[{id:'a',canFdCapable:true}]}).compatible,true);
  assert.equal(checkProtocolVersionCompatibility({protocol:'uds-session',ecuVersion:2,testerVersion:1}).compatible,true);
  assert.equal(checkProtocolVersionCompatibility({protocol:'doip-activation',vehicleProtocolYear:5,testerProtocolYear:5}).compatible,true);
  assert.throws(()=>checkProtocolVersionCompatibility({protocol:'dds'}),/Unknown protocol/);
});

test('rule summary is a bounded simulated declaration',()=>{
  const summary=protocolVersionRuleSummary();
  assert.equal(summary.ruleCount,4);
  assert.equal(summary.basis,'simulated');
  assert.equal(summary.isolation,'VIRTUAL-ONLY');
  assert.deepEqual(summary.protocols,[...COMPAT_PROTOCOLS]);
});