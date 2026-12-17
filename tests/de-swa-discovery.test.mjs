// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S24-18 — bounded runtime service discovery: the in-process
   loopback broker (services/runtime-typed-communication.mjs
   createLoopbackDiscoveryBroker) resolving the declarative discovery entries
   of lab/w3-swa-model.mjs discoveryBindings against the live typed-
   communication registry. Entries whose services are registered and
   available leave pending-runtime as RESOLVED with their declared endpoints;
   everything else stays PENDING_RUNTIME with an explicit reason. Loopback
   only: no socket, no network, declared addresses are never dialled. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSoftwareArchitecture, discoveryBindings} from '../lab/w3-swa-model.mjs';
import {createTypedCommunication, createLoopbackDiscoveryBroker, DISCOVERY_STATES, DISCOVERY_MECHANISMS} from '../services/runtime-typed-communication.mjs';

const ARCHITECTURE = createSoftwareArchitecture({
 name: 'W4 Discovery Test',
 components: [
  {id: 'sense-svc', role: 'service', provided: ['sense'], required: [], dependsOn: []},
  {id: 'plan-svc', role: 'service', provided: ['plan'], required: [], dependsOn: []}
 ],
 interfaces: [
  {id: 'sense', methods: [], properties: [], events: [], signals: []},
  {id: 'plan', methods: [], properties: [], events: [], signals: []}
 ],
 serviceDiscovery: [
  {serviceId: 'sense-svc', mechanism: 'static-config'},
  {serviceId: 'plan-svc', mechanism: 'declared-manifest'}
 ],
 endpoints: [
  {id: 'sense-ipc', kind: 'ipc', address: 'loopback://sense', serviceId: 'sense-svc'},
  {id: 'plan-shm', kind: 'shared-memory', address: 'loopback://plan', serviceId: 'plan-svc'}
 ]
});

const bindings = discoveryBindings(ARCHITECTURE);

test('discoveryBindings package declarative entries with their endpoints, pending-runtime', () => {
 assert.equal(bindings.length, 2);
 const sense = bindings.find(b => b.serviceId === 'sense-svc');
 assert.equal(sense.mechanism, 'static-config');
 assert.equal(sense.status, 'pending-runtime');
 assert.deepEqual(sense.endpoints, [{id: 'sense-ipc', kind: 'ipc', address: 'loopback://sense'}]);
 assert.equal(bindings.find(b => b.serviceId === 'plan-svc').endpoints[0].kind, 'shared-memory');
});

test('broker resolves live registrations and leaves the rest pending-runtime', async () => {
 const typed = createTypedCommunication({sessionId: 'w4-discovery'});
 typed.registerService({id: 'sense-svc', contract: 'zarc/sensing', revision: '1.0.0', publications: ['speed']});
 typed.activate('sense-svc');
 const broker = createLoopbackDiscoveryBroker({typed, bindings});
 assert.equal(broker.scope.includes('loopback'), true);

 const results = broker.resolveAll();
 const sense = results.find(r => r.serviceId === 'sense-svc');
 assert.equal(sense.status, 'RESOLVED'); // leaves pending-runtime
 assert.equal(sense.mechanism, 'static-config');
 assert.deepEqual(sense.endpoints, [{id: 'sense-ipc', kind: 'ipc', address: 'loopback://sense'}]);
 assert.equal(sense.registration.contract, 'zarc/sensing');

 const plan = results.find(r => r.serviceId === 'plan-svc');
 assert.equal(plan.status, 'PENDING_RUNTIME'); // never registered -> stays pending
 assert.equal(plan.reason, 'UNKNOWN_SERVICE');

 assert.equal(broker.status('sense-svc').status, 'RESOLVED');
 assert.equal(broker.status('plan-svc').reason, 'UNKNOWN_SERVICE');
 assert.equal(broker.status('never-asked').reason, 'NOT_QUERIED');
 const inspected = broker.inspect();
 assert.deepEqual(inspected.metrics, {resolved: 1, pending: 1});
 typed.close();
});

test('an unavailable registration keeps the entry pending-runtime', () => {
 const typed = createTypedCommunication({sessionId: 'w4-discovery-2'});
 typed.registerService({id: 'sense-svc', contract: 'zarc/sensing', revision: '1.0.0'});
 typed.deactivate('sense-svc');
 const broker = createLoopbackDiscoveryBroker({typed, bindings});
 const sense = broker.resolve({serviceId: 'sense-svc', mechanism: 'static-config'});
 assert.equal(sense.status, 'PENDING_RUNTIME');
 assert.equal(sense.reason, 'UNAVAILABLE');
});

test('broker refuses invalid bindings and mechanisms without guessing', () => {
 const typed = createTypedCommunication({sessionId: 'w4-discovery-3'});
 const broker = createLoopbackDiscoveryBroker({typed, bindings: []});
 assert.throws(() => broker.resolve({serviceId: 'x', mechanism: 'dns-sd'}), /unknown discovery mechanism/);
 assert.throws(() => broker.resolve({mechanism: 'static-config'}), /service identity/);
 assert.throws(() => broker.resolve({serviceId: 'x', mechanism: 'static-config', endpoints: [{id: 'e', address: 42}]}), /bounded records/);
 assert.deepEqual(DISCOVERY_STATES, ['PENDING_RUNTIME', 'RESOLVED']);
 assert.deepEqual(DISCOVERY_MECHANISMS, ['static-config', 'declared-manifest']);
 assert.throws(() => createLoopbackDiscoveryBroker({typed: {}, bindings}), /typed communication surface required/);
 typed.close();
});