/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  VECU_LIMITS, MODEL_KIND, BEHAVIOURS, DTC_TABLE, normalizeVirtualEcuConfig, initialVirtualEcuState,
  lifecycleAction, deployApplication, virtualEcuTick, readMeasurements, readDiagnostics,
  inspectVirtualEcu, readVirtualEcuLog, readResourceMonitoring, MIXED_INTEGRATION_NOTE,
  WATCH_FIELDS, debugStep, readWatchpoints, readCallStack, toggleBreakpoint,
} from '../lab/w3-devws-virtual-ecu.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);
const config = extra => normalizeVirtualEcuConfig({
  ecus: [
    {id: 'sensor-ecu', behaviour: 'passthrough', input: 'raw', output: 'filtered'},
    {id: 'body-ecu', behaviour: 'gain', gain: 2, input: 'filtered_in', output: 'command'},
  ],
  connections: [{id: 'sensor-to-body', from: {ecu: 'sensor-ecu', port: 'filtered'}, to: {ecu: 'body-ecu', port: 'filtered_in'}, latencyTicks: 1}],
  applications: [{id: 'app-sensor', ecuId: 'sensor-ecu', artifact: {name: 'sensor-app.bin', sizeBytes: 4096}},
    {id: 'app-body', ecuId: 'body-ecu', artifact: {name: 'body-app.bin', sizeBytes: 2048}}],
  ...extra,
});

test('config validates the closed behavioural vocabulary and bounded populations', () => {
  const c = config();
  assert.equal(c.modelKind, MODEL_KIND);
  assert.equal(c.ecus.length, 2);
  assert.deepEqual([...BEHAVIOURS], ['passthrough', 'gain', 'limit', 'integrator']);
  throws(() => config({ecus: [{id: 'x', behaviour: 'execute-firmware', input: 'i', output: 'o'}]}));
  throws(() => config({ecus: Array.from({length: VECU_LIMITS.ecus + 1}, (_, i) => ({id: `ecu-${i}`, behaviour: 'passthrough', input: 'i', output: 'o'}))}), 'invalid-input');
  throws(() => config({connections: [{id: 'bad', from: {ecu: 'sensor-ecu', port: 'wrong'}, to: {ecu: 'body-ecu', port: 'filtered_in'}, latencyTicks: 1}]}));
  throws(() => normalizeVirtualEcuConfig({ecus: [{id: 'a', behaviour: 'limit', input: 'i', output: 'o', min: 5, max: 1}]}));
  throws(() => normalizeVirtualEcuConfig({ecus: [{id: 'a', behaviour: 'gain', gain: 1e9, input: 'i', output: 'o'}]}));
});

test('initial state is stopped, undeployed and honest about execution', () => {
  const state = initialVirtualEcuState(config());
  assert.equal(state.tick, 0);
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'STOPPED');
  assert.equal(state.ecus['sensor-ecu'].deployed, false);
  assert.equal(state.execution, 'NOT RUN');
  assert.equal(state.acceptance, 'NOT RUN');
});

test('lifecycle enforces an explicit transition table', () => {
  let state = initialVirtualEcuState(config());
  throws(() => lifecycleAction(state, config(), 'pause')); // STOPPED cannot pause
  state = lifecycleAction(state, config(), 'start');
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'RUNNING');
  throws(() => lifecycleAction(state, config(), 'resume')); // RUNNING cannot resume
  state = lifecycleAction(state, config(), 'pause');
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'PAUSED');
  state = lifecycleAction(state, config(), 'resume');
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'RUNNING');
  state = lifecycleAction(state, config(), 'stop');
  assert.equal(state.ecus['body-ecu'].lifecycle, 'STOPPED');
});

test('virtual reset reinitialises internals while retaining deployment', () => {
  let state = initialVirtualEcuState(config());
  state = deployApplication(state, config(), 'app-sensor');
  assert.equal(state.ecus['sensor-ecu'].deployed, true);
  state = lifecycleAction(state, config(), 'reset');
  assert.equal(state.ecus['sensor-ecu'].resetCount, 1);
  assert.equal(state.ecus['sensor-ecu'].deployed, true);
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'STOPPED');
  assert.equal(state.ecus['sensor-ecu'].output, 0);
  assert.ok(readVirtualEcuLog(state, 'sensor-ecu').some(e => e.code === 'reset'));
});

test('deployment requires declared artifacts and a stopped ECU', () => {
  const state = initialVirtualEcuState(config());
  throws(() => deployApplication(state, config(), 'ghost-app'));
  const running = lifecycleAction(state, config(), 'start');
  throws(() => deployApplication(running, config(), 'app-sensor'));
  const deployed = deployApplication(state, config(), 'app-sensor');
  assert.ok(readVirtualEcuLog(deployed, 'sensor-ecu').some(e => e.code === 'deploy'));
  const twoApps = config({applications: [
    {id: 'app-sensor', ecuId: 'sensor-ecu', artifact: {name: 'sensor-app.bin', sizeBytes: 4096}},
    {id: 'app-other', ecuId: 'sensor-ecu', artifact: {name: 'other.bin', sizeBytes: 1024}},
  ]});
  throws(() => deployApplication(deployApplication(deployed, twoApps, 'app-sensor'), twoApps, 'app-other'));
});

test('one deterministic tick flows sensor input through passthrough and gain with latency', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = deployApplication(state, c, 'app-body');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 5}});
  assert.equal(state.tick, 1);
  assert.equal(state.ecus['sensor-ecu'].output, 5);
  assert.equal(state.ecus['sensor-ecu'].outputQuality, 'valid');
  // latency 1 tick: body-ecu receives the value on the next tick
  assert.equal(state.ecus['body-ecu'].output, 0);
  assert.equal(state.ecus['body-ecu'].outputQuality, 'unavailable');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 6}});
  assert.equal(state.ecus['body-ecu'].lastInput, 5);
  assert.equal(state.ecus['body-ecu'].output, 10); // gain 2 on the value delivered last tick
  assert.equal(state.ecus['sensor-ecu'].output, 6);
  // repeated ticks are deterministic
  const again = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  let mirror = deployApplication(again, c, 'app-sensor');
  mirror = deployApplication(mirror, c, 'app-body');
  mirror = lifecycleAction(mirror, c, 'start');
  mirror = virtualEcuTick(mirror, c, {sensor: {'sensor-ecu.raw': 5}});
  mirror = virtualEcuTick(mirror, c, {sensor: {'sensor-ecu.raw': 6}});
  assert.equal(mirror.ecus['body-ecu'].output, state.ecus['body-ecu'].output);
});

test('external stimuli are tagged external and never claim hardware truth', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {external: {'sensor-ecu.raw': 3}});
  assert.equal(state.ecus['sensor-ecu'].outputQuality, 'external');
  assert.equal(inspectVirtualEcu(state, 'sensor-ecu').quality, 'simulated');
  throws(() => virtualEcuTick(state, c, {external: {'sensor-ecu.wrong': 1}}));
  throws(() => virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 1e9}}));
  assert.equal(MIXED_INTEGRATION_NOTE.transport.includes('runtime-bridge'), true);
});

test('fault injection produces simulated DTCs, stale quality and withheld messages', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 4}});
  state = virtualEcuTick(state, c, {faults: [{target: 'sensor-ecu', kind: 'shutdown', durationTicks: 2}]});
  const dtcs = readDiagnostics(state);
  assert.equal(dtcs.find(d => d.ecuId === 'sensor-ecu').codes[0].code, DTC_TABLE.shutdown);
  assert.equal(dtcs.find(d => d.ecuId === 'sensor-ecu').codes[0].status, 'simulated');
  assert.equal(state.ecus['sensor-ecu'].outputQuality, 'unavailable');
  // faults expire after their duration
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 4}});
  state = virtualEcuTick(state, c, {});
  assert.equal(readDiagnostics(state).find(d => d.ecuId === 'sensor-ecu'), undefined);
  // stuck sensor keeps the last value with stale quality
  let stuck = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  stuck = lifecycleAction(stuck, c, 'start');
  stuck = virtualEcuTick(stuck, c, {sensor: {'sensor-ecu.raw': 7}});
  stuck = virtualEcuTick(stuck, c, {sensor: {'sensor-ecu.raw': 9}, faults: [{target: 'sensor-ecu.raw', kind: 'stuck', durationTicks: 1}]});
  assert.equal(stuck.ecus['sensor-ecu'].output, 7);
  assert.equal(stuck.ecus['sensor-ecu'].outputQuality, 'stale');
  throws(() => virtualEcuTick(state, c, {faults: [{target: 'x', kind: 'explode', durationTicks: 1}]}));
  throws(() => virtualEcuTick(state, c, {faults: Array.from({length: VECU_LIMITS.faultsPerTick + 1}, (_, i) => ({target: `t${i}`, kind: 'stuck', durationTicks: 1}))}), 'limit-exceeded');
});

test('connection dropouts withhold messages and raise a dropout DTC', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = deployApplication(state, c, 'app-body');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 5}, faults: [{target: 'sensor-to-body', kind: 'dropout', durationTicks: 2}]});
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 5}});
  assert.equal(state.ecus['body-ecu'].outputQuality, 'unavailable');
  const dtcs = readDiagnostics(state);
  assert.ok(dtcs.some(d => d.codes.some(code => code.code === DTC_TABLE.dropout)));
});

test('CPU budget overrun is accounted and reported honestly', () => {
  const c = normalizeVirtualEcuConfig({
    ecus: [{id: 'busy-ecu', behaviour: 'integrator', min: -100, max: 100, input: 'in', output: 'out', cpuBudgetTicks: 2}],
    applications: [{id: 'app-busy', ecuId: 'busy-ecu', artifact: {name: 'busy.bin', sizeBytes: 10}}],
  });
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-busy');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'busy-ecu.in': 1}});
  const monitor = readResourceMonitoring(state, c);
  assert.equal(monitor[0].overrun, true);
  assert.ok(monitor[0].cpuTicksUsed > monitor[0].cpuBudgetTicks);
  assert.equal(monitor[0].quality, 'simulated');
  assert.ok(readDiagnostics(state).some(d => d.codes.some(code => code.code === DTC_TABLE.overrun)));
  assert.ok(readVirtualEcuLog(state, 'busy-ecu').some(e => e.code === DTC_TABLE.overrun));
});

test('measurements accumulate bounded deterministic statistics', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = lifecycleAction(state, c, 'start');
  for (const v of [2, 4, 6]) state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': v}});
  const measured = readMeasurements(state).find(m => m.signal === 'ecu:sensor-ecu:filtered');
  assert.equal(measured.count, 3);
  assert.equal(measured.sum, 12);
  assert.equal(measured.min, 2);
  assert.equal(measured.max, 6);
  assert.equal(measured.mean, 4);
  assert.equal(measured.sourceKind, 'simulated');
});

test('breakpoints pause the ECU deterministically and inspection exposes simulated internals', () => {
  const c = config({breakpoints: [{ecuId: 'sensor-ecu', tick: 2}]});
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 1}});
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'RUNNING');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 2}});
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'PAUSED');
  const inspected = inspectVirtualEcu(state, 'sensor-ecu');
  assert.equal(inspected.lastInput, 1); // paused before consuming tick-2 stimulus
  assert.equal(inspected.acceptance, 'NOT RUN');
  throws(() => inspectVirtualEcu(state, 'ghost'));
});

test('debugStep single-steps deterministically and reports breakpoint pauses', () => {
  const c = config({breakpoints: [{ecuId: 'sensor-ecu', tick: 2}]});
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = deployApplication(state, c, 'app-body');
  state = lifecycleAction(state, c, 'start');
  const first = debugStep(state, c, {sensor: {'sensor-ecu.raw': 1}});
  assert.equal(first.tick, 1);
  assert.deepEqual([...first.pausedEcuIds], []);
  assert.equal(first.state.ecus['sensor-ecu'].output, 1);
  const second = debugStep(first.state, c, {sensor: {'sensor-ecu.raw': 2}});
  assert.equal(second.tick, 2);
  assert.deepEqual([...second.pausedEcuIds], ['sensor-ecu']);
  // the paused ECU did not consume the step stimulus
  assert.equal(second.state.ecus['sensor-ecu'].lastInput, 1);
  // stepping is repeatable from an identical state
  let mirror = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  mirror = deployApplication(mirror, c, 'app-body');
  mirror = lifecycleAction(mirror, c, 'start');
  const mirrorStep = debugStep(debugStep(mirror, c, {sensor: {'sensor-ecu.raw': 1}}).state, c, {sensor: {'sensor-ecu.raw': 2}});
  assert.equal(mirrorStep.state.ecus['sensor-ecu'].output, second.state.ecus['sensor-ecu'].output);
  assert.equal(mirrorStep.tick, second.tick);
  assert.equal(first.quality, 'simulated');
  throws(() => debugStep(state, c, {sensor: {'ghost-ecu.raw': 1}}));
});

test('watchpoints snapshot declared internals with honest simulated tagging', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = lifecycleAction(state, c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 5}});
  const watched = readWatchpoints(state, c, [
    {ecuId: 'sensor-ecu', field: 'output', label: 'filtered-signal'},
    {ecuId: 'sensor-ecu', field: 'lastInput'},
  ]);
  assert.equal(watched.length, 2);
  assert.equal(watched[0].label, 'filtered-signal');
  assert.equal(watched[0].value, 5);
  assert.equal(watched[1].label, 'sensor-ecu.lastInput');
  assert.equal(watched[0].quality, 'simulated');
  assert.equal(watched[0].acceptance, 'NOT RUN');
  assert.ok(WATCH_FIELDS.includes('accumulator'));
  throws(() => readWatchpoints(state, c, [{ecuId: 'sensor-ecu', field: 'firmwareRegisters'}]));
  throws(() => readWatchpoints(state, c, [{ecuId: 'ghost', field: 'output'}]));
  throws(() => readWatchpoints(state, c, []));
});

test('the debug call stack is declared dataflow provenance, never firmware', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = deployApplication(state, c, 'app-body');
  state = lifecycleAction(state, c, 'start');
  const stack = readCallStack(state, c, 'body-ecu');
  assert.equal(stack.ecuId, 'body-ecu');
  assert.equal(stack.frames.length, 2);
  assert.equal(stack.frames[0].ecuId, 'body-ecu');
  assert.equal(stack.frames[0].fedBy[0].connectionId, 'sensor-to-body');
  assert.equal(stack.frames[0].fedBy[0].fromEcu, 'sensor-ecu');
  assert.equal(stack.frames[1].ecuId, 'sensor-ecu');
  assert.deepEqual([...stack.frames[1].fedBy], []);
  assert.match(stack.interpretation, /not a firmware call stack/);
  assert.equal(stack.quality, 'simulated');
  throws(() => readCallStack(state, c, 'ghost'));
});

test('toggleBreakpoint adds and removes deterministic breakpoints', () => {
  const c = config();
  const armed = toggleBreakpoint(c, 'body-ecu', 5);
  assert.deepEqual(armed.breakpoints.map(bp => ({...bp})), [{ecuId: 'body-ecu', tick: 5}]);
  const disarmed = toggleBreakpoint(armed, 'body-ecu', 5);
  assert.deepEqual([...disarmed.breakpoints], []);
  throws(() => toggleBreakpoint(c, 'ghost-ecu', 1));
  throws(() => toggleBreakpoint(c, 'body-ecu', 0));
});

test('starting an ECU without a deployed application raises the undeployed DTC', () => {
  const c = config();
  let state = lifecycleAction(initialVirtualEcuState(c), c, 'start');
  state = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 1}});
  assert.ok(readDiagnostics(state).some(d => d.codes.some(code => code.code === DTC_TABLE.undeployed)));
  assert.equal(state.ecus['sensor-ecu'].outputQuality, 'unavailable');
});

test('stimuli validate against declared ports and stay bounded', () => {
  const c = config();
  let state = deployApplication(initialVirtualEcuState(c), c, 'app-sensor');
  state = lifecycleAction(state, c, 'start');
  throws(() => virtualEcuTick(state, c, {sensor: {'ghost-ecu.raw': 1}}));
  throws(() => virtualEcuTick(state, c, {external: {'sensor-ecu.raw': 1, 'body-ecu.filtered_in': 1, 'sensor-ecu.other': 1}}));
  throws(() => virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': Number.NaN}}));
  assert.equal(state.ecus['sensor-ecu'].lifecycle, 'RUNNING');
});