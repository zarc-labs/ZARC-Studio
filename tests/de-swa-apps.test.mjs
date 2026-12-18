// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S24-02 — application instance + start/stop/execution semantics
   over the virtual runtime (lab/w3-swa-model.mjs createApplicationInstances +
   services/runtime-session-manager.mjs createApplicationSupervisor). These
   tests prove the declarative groupings instantiate with a deterministic
   dependency-first start order, that dependencies are enforced, that a
   component failure rolls back in reverse order, and that every artifact is
   labelled virtual-runtime. No real processes or host authority. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSoftwareArchitecture, createApplicationInstances} from '../lab/w3-swa-model.mjs';
import {createApplicationSupervisor, APPLICATION_STATES, APPLICATION_TRANSITIONS} from '../services/runtime-session-manager.mjs';

const ARCHITECTURE = createSoftwareArchitecture({
 name: 'W4 Apps Test',
 components: [
  {id: 'sensor-svc', role: 'service', provided: ['sense'], required: [], dependsOn: []},
  {id: 'fusion-comp', role: 'component', provided: [], required: [], dependsOn: ['sensor-svc']},
  {id: 'plan-svc', role: 'service', provided: ['plan'], required: [{interface: 'sense'}], dependsOn: ['fusion-comp']}
 ],
 interfaces: [
  {id: 'sense', methods: [], properties: [], events: [], signals: []},
  {id: 'plan', methods: [], properties: [], events: [], signals: []}
 ],
 applications: [
  {id: 'planning-app', components: ['plan-svc', 'fusion-comp'], requires: ['sensing-app']},
  {id: 'sensing-app', components: ['sensor-svc'], requires: []}
 ]
});

const instances = createApplicationInstances(ARCHITECTURE);

test('createApplicationInstances instantiates each application with a dependency-first start order', () => {
 assert.equal(instances.schema, 'zarc-studio.sw-application-instances/1');
 assert.equal(instances.instances.length, 2);
 // Dependencies before dependents.
 assert.deepEqual(instances.startOrder, ['sensing-app', 'planning-app']);
 const planning = instances.instances.find(i => i.applicationId === 'planning-app');
 assert.equal(planning.instanceId, 'app-instance:planning-app');
 assert.deepEqual(planning.requires, ['sensing-app']);
 assert.deepEqual(planning.components, ['fusion-comp', 'plan-svc']);
 assert.match(instances.limitations[0], /injected runtime runner/);
});

test('createApplicationInstances refuses foreign records', () => {
 assert.throws(() => createApplicationInstances({name: 'x'}), /Invalid software architecture record/);
 assert.throws(() => createApplicationInstances(null), /Invalid software architecture record/);
});

function recordingRunner({failComponent = null} = {}) {
 const started = [];
 const stopped = [];
 return {
  started, stopped,
  async start({componentId}) {
   if (componentId === failComponent) throw new Error('component refused: ' + componentId);
   started.push(componentId);
  },
  async stop({componentId}) { stopped.push(componentId); }
 };
}

test('supervisor starts instances in dependency order and refuses dependents first', async () => {
 const runner = recordingRunner();
 const supervisor = createApplicationSupervisor({instances, runner});
 assert.equal(supervisor.scope.includes('virtual-runtime'), true);
 // Starting the dependent before its dependency is refused, no components start.
 await assert.rejects(() => supervisor.start('app-instance:planning-app'), /dependency not started: sensing-app/);
 assert.equal(runner.started.length, 0);

 const first = await supervisor.start('app-instance:sensing-app');
 assert.equal(first.state, 'STARTED');
 assert.deepEqual(first.components, ['sensor-svc']);
 const second = await supervisor.start('app-instance:planning-app');
 assert.equal(second.state, 'STARTED');
 assert.deepEqual(runner.started, ['sensor-svc', 'fusion-comp', 'plan-svc']);
 assert.equal(supervisor.status('app-instance:sensing-app').state, 'STARTED');
 // A second start is refused.
 await assert.rejects(() => supervisor.start('app-instance:sensing-app'), /only INSTANTIATED instances may start/);
});

test('supervisor stops started instances in reverse component order', async () => {
 const runner = recordingRunner();
 const supervisor = createApplicationSupervisor({instances, runner});
 await supervisor.start('app-instance:sensing-app');
 await supervisor.start('app-instance:planning-app');
 const result = await supervisor.stop('app-instance:planning-app');
 assert.equal(result.state, 'STOPPED');
 assert.deepEqual(result.components, ['plan-svc', 'fusion-comp']); // reverse declared order
 // A stopped instance cannot be stopped twice.
 await assert.rejects(() => supervisor.stop('app-instance:planning-app'), /only STARTED instances may stop/);
 const stopped = await supervisor.stop('app-instance:sensing-app');
 assert.equal(stopped.state, 'STOPPED');
 assert.deepEqual(stopped.components, ['sensor-svc']);
});

test('component failure rolls back started components in reverse order', async () => {
 const runner = recordingRunner({failComponent: 'plan-svc'});
 const supervisor = createApplicationSupervisor({instances, runner});
 await supervisor.start('app-instance:sensing-app');
 const result = await supervisor.start('app-instance:planning-app');
 assert.equal(result.state, 'FAILED');
 assert.match(result.error, /component refused: plan-svc/);
 // fusion-comp started, then plan-svc failed; rollback stops fusion-comp only.
 assert.deepEqual(runner.started, ['sensor-svc', 'fusion-comp']);
 assert.deepEqual(runner.stopped, ['fusion-comp']);
 assert.equal(supervisor.status('app-instance:planning-app').state, 'FAILED');
 assert.equal(supervisor.inspect().instances.find(i => i.instanceId === 'app-instance:planning-app').state, 'FAILED');
});

test('supervisor refuses overlapping starts before a runner completes', async () => {
 let release;
 const pending = new Promise(resolve => { release = resolve; });
 const started = [];
 const supervisor = createApplicationSupervisor({instances, runner: {
  async start({componentId}) { started.push(componentId); await pending; },
  async stop() {}
 }});
 const first = supervisor.start('app-instance:sensing-app');
 const second = supervisor.start('app-instance:sensing-app');
 try {
  assert.deepEqual(started, ['sensor-svc']);
  await assert.rejects(second, /operation in progress/);
  assert.equal(supervisor.status('app-instance:sensing-app').state, 'INSTANTIATED');
 } finally {
  release();
  await Promise.allSettled([first, second]);
 }
 assert.equal(supervisor.status('app-instance:sensing-app').state, 'STARTED');
 assert.equal(supervisor.inspect().events.length, 1);
});

test('supervisor refuses overlapping stops before a runner completes', async () => {
 let release;
 const pending = new Promise(resolve => { release = resolve; });
 const stopped = [];
 const supervisor = createApplicationSupervisor({instances, runner: {
  async start() {},
  async stop({componentId}) { stopped.push(componentId); await pending; }
 }});
 await supervisor.start('app-instance:sensing-app');
 const first = supervisor.stop('app-instance:sensing-app');
 const second = supervisor.stop('app-instance:sensing-app');
 try {
  assert.deepEqual(stopped, ['sensor-svc']);
  await assert.rejects(second, /operation in progress/);
  assert.equal(supervisor.status('app-instance:sensing-app').state, 'STARTED');
 } finally {
  release();
  await Promise.allSettled([first, second]);
 }
 assert.equal(supervisor.status('app-instance:sensing-app').state, 'STOPPED');
 assert.equal(supervisor.inspect().events.length, 2);
});

test('a failed stop releases its operation guard so cleanup can be retried', async () => {
 let attempts = 0;
 const supervisor = createApplicationSupervisor({instances, runner: {
  async start() {},
  async stop() { if (++attempts === 1) throw new Error('cleanup failed'); }
 }});
 await supervisor.start('app-instance:sensing-app');
 await assert.rejects(() => supervisor.stop('app-instance:sensing-app'), /cleanup failed/);
 assert.equal(supervisor.status('app-instance:sensing-app').state, 'STARTED');
 assert.equal((await supervisor.stop('app-instance:sensing-app')).state, 'STOPPED');
 assert.equal(attempts, 2);
});

test('an in-flight instance does not block operations on an independent instance', async () => {
 let release;
 const pending = new Promise(resolve => { release = resolve; });
 const independent = {
  instances: instances.instances.map(instance => ({...instance, requires: []})),
  startOrder: [...instances.startOrder]
 };
 const supervisor = createApplicationSupervisor({instances: independent, runner: {
  async start({componentId}) { if (componentId === 'sensor-svc') await pending; },
  async stop() {}
 }});
 const first = supervisor.start('app-instance:sensing-app');
 try {
  assert.equal((await supervisor.start('app-instance:planning-app')).state, 'STARTED');
 } finally {
  release();
  await first;
 }
 assert.ok(supervisor.inspect().instances.every(instance => instance.state === 'STARTED'));
});

test('supervisor validates its inputs and exposes the closed state vocabulary', () => {
 assert.throws(() => createApplicationSupervisor({instances: null, runner: recordingRunner()}), /application instances record required/);
 assert.throws(() => createApplicationSupervisor({instances, runner: {}}), /runner.start and runner.stop are required/);
 assert.deepEqual(APPLICATION_STATES, ['INSTANTIATED', 'STARTED', 'STOPPED', 'FAILED']);
 assert.deepEqual(APPLICATION_TRANSITIONS.STOPPED, []);
 assert.deepEqual(APPLICATION_TRANSITIONS.FAILED, []);
 assert.throws(() => createApplicationSupervisor({instances, runner: recordingRunner()}).status('nope'), /unknown instance/);
});