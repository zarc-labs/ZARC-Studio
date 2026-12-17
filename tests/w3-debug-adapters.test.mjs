/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-003 / DBG-004: bounded OpenOCD and pyOCD adapter surfaces — tool
 * detection, stated-reason refusal when the tool is absent, and working
 * virtual-target operation paths. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEBUG_ADAPTER_KINDS, DEBUG_ADAPTER_TOOLS, ADAPTER_COMMANDS,
  normalizeDebugToolReport, createDebugToolAdapter, createOpenOcdAdapter, createPyOcdAdapter} from '../lab/w3-debug-adapters.mjs';
import {detectDebugTool, detectDebugTools, findOnPath} from '../tools/w3-debug-tools.mjs';
import {normalizeVirtualEcuConfig} from '../lab/w3-devws-virtual-ecu.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);
const config = () => normalizeVirtualEcuConfig({
  ecus: [{id: 'sensor-ecu', behaviour: 'gain', gain: 2, input: 'raw', output: 'command', memoryKib: 64, cpuBudgetTicks: 500}],
  applications: [{id: 'app-sensor', ecuId: 'sensor-ecu', artifact: {name: 'sensor-app.bin', sizeBytes: 4096}}],
});
const absentReport = kind => ({kind, available: false, path: null, version: null, probe: 'executed',
  absenceReason: `${DEBUG_ADAPTER_TOOLS[kind]} was not found on the host PATH`});

test('the tool report is validated and an unavailable report must state its reason', () => {
  const report = normalizeDebugToolReport(absentReport('openocd'));
  assert.equal(report.tool, 'openocd');
  assert.equal(report.available, false);
  assert.ok(report.absenceReason.length > 0);
  throws(() => normalizeDebugToolReport({kind: 'openocd', available: false, probe: 'executed'}));
  throws(() => normalizeDebugToolReport({kind: 'jlink', available: true, probe: 'executed'}));
  throws(() => normalizeDebugToolReport({kind: 'pyocd', available: 'yes', probe: 'executed'}));
  throws(() => normalizeDebugToolReport({kind: 'pyocd', available: true, probe: 'guessed'}));
});

test('an absent tool refuses hardware opens with a stated reason and never fabricates', () => {
  for (const kind of DEBUG_ADAPTER_KINDS) {
    const adapter = kind === 'openocd' ? createOpenOcdAdapter(absentReport(kind)) : createPyOcdAdapter(absentReport(kind));
    const described = adapter.describe();
    assert.equal(described.available, false);
    assert.match(described.hardwareMode, /REFUSED/);
    assert.throws(() => adapter.open({mode: 'hardware', config: config(), ecuId: 'sensor-ecu'}),
      e => isStudioError(e) && e.code === 'invalid-input' && /never.*fabricated/.test(e.message));
  }
});

test('virtual-target operation paths work through both adapters', () => {
  for (const kind of DEBUG_ADAPTER_KINDS) {
    const adapter = kind === 'openocd' ? createOpenOcdAdapter(absentReport(kind)) : createPyOcdAdapter(absentReport(kind));
    const session = adapter.open({mode: 'virtual', config: config(), ecuId: 'sensor-ecu'});
    assert.equal(session.mode, 'virtual');
    assert.equal(session.toolUsed, false);
    assert.equal(session.state.ecus['sensor-ecu'].lifecycle, 'RUNNING');
    assert.equal(adapter.command(session, 'inspect').ecuId, 'sensor-ecu');
    assert.equal(adapter.command(session, 'read-registers').set, 'virtual-core-32');
    assert.equal(adapter.command(session, 'memory-map').length >= 1, true);
    const memory = adapter.command(session, 'read-memory', {address: 0x20000000, count: 4});
    assert.equal(memory.bytes.length, 4);
    assert.equal(adapter.command(session, 'stack').frames[0].ecuId, 'sensor-ecu');
    const stepped = adapter.command(session, 'step', {stimuli: {sensor: {'sensor-ecu.raw': 3}}});
    assert.equal(stepped.tick, 1);
    assert.equal(session.acceptance, 'NOT RUN');
  }
});

test('an executed probe that found the tool admits a structural hardware open', () => {
  const adapter = createPyOcdAdapter({kind: 'pyocd', available: true, path: '/opt/pyocd/bin/pyocd', version: 'pyOCD 1.9.0 (probe output)', probe: 'executed'});
  const session = adapter.open({mode: 'hardware', config: config(), ecuId: 'sensor-ecu'});
  assert.equal(session.mode, 'hardware');
  assert.equal(session.toolUsed, true);
  assert.equal(adapter.describe().hardwareMode, 'bounded adapter surface declared');
  // The virtual paths remain honest about what they are.
  assert.match(session.scope, /synthetic virtual ECU surface/);
});

test('adapter commands outside the closed set are refused', () => {
  const adapter = createOpenOcdAdapter(absentReport('openocd'));
  const session = adapter.open({mode: 'virtual', config: config(), ecuId: 'sensor-ecu'});
  for (const name of ['flash', 'erase', 'halt', 'unknown'])
    throws(() => adapter.command(session, name));
  assert.ok(ADAPTER_COMMANDS.includes('inspect'));
  throws(() => createDebugToolAdapter('jlink', absentReport('openocd')));
  throws(() => createDebugToolAdapter('openocd', absentReport('pyocd')));
});

test('host tool detection is executed and reports availability honestly', () => {
  const reports = detectDebugTools();
  assert.deepEqual(reports.map(r => r.kind), ['openocd', 'pyocd']);
  for (const report of reports) {
    assert.equal(report.probe, 'executed');
    if (report.available) {
      assert.ok(report.path && report.path.length > 0);
    } else {
      assert.match(report.absenceReason, /not found on the host PATH/);
      // Absence must refuse hardware mode and must not fabricate a version.
      const adapter = createDebugToolAdapter(report.kind, report);
      assert.throws(() => adapter.open({mode: 'hardware', config: config(), ecuId: 'sensor-ecu'}));
      assert.equal(report.version, null);
    }
  }
  // Detection agrees with an independent PATH lookup.
  for (const kind of DEBUG_ADAPTER_KINDS) {
    const report = detectDebugTool(kind);
    assert.equal(report.available, findOnPath(DEBUG_ADAPTER_TOOLS[kind]) !== null);
  }
  assert.throws(() => detectDebugTool('jlink'), /Unknown debug adapter kind/);
});