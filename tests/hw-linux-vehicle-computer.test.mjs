/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBoardRegistry} from '../lab/hw-board-registry.mjs';
import {createVirtualLinuxVehicleComputer, initialLinuxComputerState, linuxComputerLifecycle, linuxComputerTick, readLinuxComputerLog, MODEL_KIND, PROCESS_KINDS, CONTAINER_STATEMENT} from '../lab/hw-linux-vehicle-computer.mjs';
import {isStudioError} from '../core/errors.mjs';

const registry = () => createBoardRegistry();
const spec = extra => ({id: 'vcu-01', boardId: 'synthetic-cortex-a78ae-vehicle-computer',
  processes: [{id: 'sensor-svc', kind: 'service', restart: 'bounded', maxRestarts: 2},
    {id: 'apps-box', kind: 'container-like', restart: 'never'}], ...extra});
const computer = () => createVirtualLinuxVehicleComputer(spec(), registry());
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('virtual Linux vehicle computer declares a process/container-backed lifecycle', () => {
  const c = computer();
  assert.equal(c.modelKind, MODEL_KIND);
  assert.equal(c.targetKind, 'virtual');
  assert.equal(c.execution, 'NOT RUN');
  assert.match(c.containerization, /no container runtime is used/);
  assert.equal(c.containerization, CONTAINER_STATEMENT);
  assert.equal(c.processes.length, 2);
  const state = initialLinuxComputerState(c);
  assert.equal(state.lifecycle, 'STOPPED');
  assert.equal(state.tick, 0);
});

test('physical vehicle computers are refused with the owner-decision reason', () => {
  assert.throws(() => createVirtualLinuxVehicleComputer(spec({targetKind: 'physical'}), registry()),
    e => isStudioError(e) && e.message.includes('owner decision 12'));
});

test('non-MMU and unknown boards are refused for Linux-class targets', () => {
  throws(() => createVirtualLinuxVehicleComputer(spec({boardId: 'synthetic-cortex-m7-automotive-mcu'}), registry()), 'invalid-input');
  throws(() => createVirtualLinuxVehicleComputer(spec({boardId: 'unknown-board'}), registry()), 'unknown-identifier');
  // x86-64 boards are Linux-class and admitted.
  const c = createVirtualLinuxVehicleComputer(spec({boardId: 'synthetic-x86-64-vehicle-pc'}), registry());
  assert.equal(c.socClass, 'x86-64');
});

test('lifecycle enforces an explicit transition table', () => {
  const c = computer();
  let state = initialLinuxComputerState(c);
  throws(() => linuxComputerLifecycle(state, c, 'restart'), 'invalid-input');
  state = linuxComputerLifecycle(state, c, 'start');
  assert.equal(state.lifecycle, 'RUNNING');
  throws(() => linuxComputerLifecycle(state, c, 'start'), 'invalid-input');
  state = linuxComputerLifecycle(state, c, 'stop');
  assert.equal(state.lifecycle, 'STOPPED');
  state = linuxComputerLifecycle(state, c, 'start');
  state = linuxComputerTick(state, c, {faults: [{processId: 'apps-box', kind: 'crash', durationTicks: 1}]});
  assert.equal(state.lifecycle, 'FAULTED');
  throws(() => linuxComputerLifecycle(state, c, 'start'), 'invalid-input'); // must clear first
  state = linuxComputerLifecycle(state, c, 'clearFault');
  assert.equal(state.lifecycle, 'STOPPED');
  assert.ok(readLinuxComputerLog(state).some(e => e.code === 'fault-cleared'));
});

test('ticks advance cycles; bounded restarts consume budget; never-restart faults the computer', () => {
  const c = computer();
  let state = linuxComputerLifecycle(initialLinuxComputerState(c), c, 'start');
  state = linuxComputerTick(state, c);
  assert.equal(state.tick, 1);
  assert.equal(state.processes['sensor-svc'].cycles, 1);
  // Crash within the bounded restart budget: restarts, cycles reset.
  state = linuxComputerTick(state, c, {faults: [{processId: 'sensor-svc', kind: 'crash', durationTicks: 1}]});
  assert.equal(state.lifecycle, 'RUNNING');
  assert.equal(state.processes['sensor-svc'].restartsUsed, 1);
  assert.equal(state.processes['sensor-svc'].cycles, 0);
  // Crash on the never-restart process faults the whole computer.
  state = linuxComputerTick(state, c, {faults: [{processId: 'apps-box', kind: 'crash', durationTicks: 1}]});
  assert.equal(state.lifecycle, 'FAULTED');
  // Inert ticks are consumed honestly while not RUNNING.
  const inert = linuxComputerTick(state, c);
  assert.equal(inert.lifecycle, 'FAULTED');
  assert.ok(readLinuxComputerLog(inert).some(e => e.code === 'inert'));
});

test('stimuli validation refuses unknown processes, kinds and overruns', () => {
  const c = computer();
  const state = linuxComputerLifecycle(initialLinuxComputerState(c), c, 'start');
  throws(() => linuxComputerTick(state, c, {faults: [{processId: 'ghost', kind: 'crash', durationTicks: 1}]}), 'invalid-input');
  throws(() => linuxComputerTick(state, c, {faults: [{processId: 'sensor-svc', kind: 'explode', durationTicks: 1}]}), 'invalid-input');
  throws(() => linuxComputerTick(state, c, {faults: [{processId: 'sensor-svc', kind: 'crash', durationTicks: 0}]}), 'invalid-input');
  throws(() => linuxComputerTick(state, c, {extra: true}), 'invalid-input');
  throws(() => linuxComputerTick(state, c, {faults: Array.from({length: 5}, (_, i) => ({processId: 'sensor-svc', kind: 'crash', durationTicks: 1 + i}))}), 'invalid-input');
});

test('process declarations validate kind, restart policy and population', () => {
  assert.deepEqual([...PROCESS_KINDS], ['service', 'container-like', 'scenario-runner']);
  throws(() => createVirtualLinuxVehicleComputer(spec({processes: [{id: 'p', kind: 'daemon', restart: 'never'}]}), registry()), 'invalid-input');
  throws(() => createVirtualLinuxVehicleComputer(spec({processes: [{id: 'p', kind: 'service', restart: 'bounded'}]}), registry()), 'invalid-input');
  throws(() => createVirtualLinuxVehicleComputer(spec({processes: []}), registry()), 'invalid-input');
  throws(() => createVirtualLinuxVehicleComputer(spec({processes: Array.from({length: 9}, (_, i) => ({id: `p${i}`, kind: 'service', restart: 'never'}))}), registry()), 'invalid-input');
  throws(() => createVirtualLinuxVehicleComputer(spec({processes: [{id: 'p', kind: 'service', restart: 'never'}, {id: 'p', kind: 'service', restart: 'never'}]}), registry()), 'invalid-input');
});