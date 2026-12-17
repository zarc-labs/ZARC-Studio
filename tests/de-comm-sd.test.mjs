/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W5 closure (mission §27, S27-07): generic service discovery beyond SOME/IP-SD
   — a bounded DNS-SD-style instance registry (register/browse/resolve/retire).
   Deterministic in-process model; no mDNS wire or multicast conformance claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGenericSdRegistry} from '../lab/comm-someip.mjs';

const TYPE='vehicle-sensor_udp_';

test('generic SD registry registers, browses and resolves instances deterministically',()=>{
  const sd=createGenericSdRegistry({nodes:['head','gateway','sensor']});
  sd.registerInstance({nodeId:'sensor',serviceType:TYPE,instanceName:'sensor-b',host:'127.0.0.2',port:9003,txtRecords:['fw=1.2']});
  sd.registerInstance({nodeId:'sensor',serviceType:TYPE,instanceName:'sensor-a',host:'127.0.0.1',port:9001});
  const browse=sd.browse({serviceType:TYPE});
  assert.equal(browse.count,2);
  assert.deepEqual(browse.instances.map(i=>i.instanceName),['sensor-a','sensor-b']);
  const resolved=sd.resolveInstance({serviceType:TYPE,instanceName:'sensor-b'});
  assert.equal(resolved.host,'127.0.0.2');
  assert.equal(resolved.port,9003);
  assert.deepEqual(resolved.txtRecords,['fw=1.2']);
  assert.equal(resolved.nodeId,'sensor');
});

test('retirement removes an instance from browse but keeps the record',()=>{
  const sd=createGenericSdRegistry({nodes:['n1','n2']});
  sd.registerInstance({nodeId:'n1',serviceType:TYPE,instanceName:'svc',port:8000});
  const retired=sd.retireInstance({nodeId:'n1',serviceType:TYPE,instanceName:'svc'});
  assert.equal(retired.active,false);
  assert.equal(sd.browse({serviceType:TYPE}).count,0);
  assert.throws(()=>sd.resolveInstance({serviceType:TYPE,instanceName:'svc'}),/not registered or retired/);
  // Re-registration under the same name is refused: identities are not recycled.
  assert.throws(()=>sd.registerInstance({nodeId:'n2',serviceType:TYPE,instanceName:'svc',port:8001}),/already registered/);
});

test('only the registering node retires its instance and invalid inputs are refused',()=>{
  const sd=createGenericSdRegistry({nodes:['n1','n2']});
  sd.registerInstance({nodeId:'n1',serviceType:TYPE,instanceName:'svc',port:8000});
  assert.throws(()=>sd.retireInstance({nodeId:'n2',serviceType:TYPE,instanceName:'svc'}),/Only the registering node/);
  assert.throws(()=>sd.registerInstance({nodeId:'n1',serviceType:'NOT A TYPE',instanceName:'x'}),/Invalid service type/);
  assert.throws(()=>sd.registerInstance({nodeId:'n1',serviceType:TYPE,instanceName:'svc',port:70000}),/Invalid host or port/);
  assert.throws(()=>sd.browse({serviceType:'Bad_Type'}),/Invalid service type/);
  const described=sd.describe();
  assert.equal(described.types[0].serviceType,TYPE);
  assert.equal(described.types[0].instances[0].active,true);
});