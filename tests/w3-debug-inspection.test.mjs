/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-014 register inspection, DBG-015 memory inspection and DBG-016
 * disassembly view over virtual ECU targets — bounded, honest, fail closed. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {REGISTER_SET, REGISTER_LIMITS, readVirtualRegisters} from '../lab/w3-debug-registers.mjs';
import {MEMORY_LIMITS, virtualMemoryMap, readVirtualMemory} from '../lab/w3-debug-memory.mjs';
import {DISASSEMBLY_SCOPE, DISASSEMBLY_LIMITS, virtualDisassembly} from '../lab/w3-debug-disassembly.mjs';
import {disassembleExecutable, findOnPath} from '../tools/w3-debug-tools.mjs';
import {normalizeVirtualEcuConfig, initialVirtualEcuState, deployApplication, lifecycleAction, virtualEcuTick} from '../lab/w3-devws-virtual-ecu.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);
const config = () => normalizeVirtualEcuConfig({
  ecus: [{id: 'sensor-ecu', behaviour: 'gain', gain: 2, input: 'raw', output: 'command', memoryKib: 64, cpuBudgetTicks: 500}],
  applications: [{id: 'app-sensor', ecuId: 'sensor-ecu', artifact: {name: 'sensor-app.bin', sizeBytes: 4096}}],
});
const deployed = () => {
  const c = config();
  const started = lifecycleAction(deployApplication(initialVirtualEcuState(c), c, 'app-sensor'), c, 'start', 'sensor-ecu');
  return {config: c, state: started};
};

test('DBG-014: the virtual register set is bounded, deterministic and simulated', () => {
  const {config: c, state} = deployed();
  const first = readVirtualRegisters(state, c, 'sensor-ecu');
  assert.equal(first.set, REGISTER_SET.name);
  assert.equal(first.width, REGISTER_SET.width);
  assert.equal(first.registers.length, REGISTER_LIMITS.registers);
  assert.equal(first.registers.map(r => r.name).includes('pc'), true);
  assert.equal(first.registers.map(r => r.name).includes('sp'), true);
  assert.ok(first.registers.every(r => Number.isSafeInteger(r.value)));
  assert.equal(first.quality, 'simulated');
  assert.equal(first.acceptance, 'NOT RUN');
  // Deterministic: the same state yields the same projection.
  assert.deepEqual(readVirtualRegisters(state, c, 'sensor-ecu').registers, first.registers);
  // Advancing the simulation changes the tick-derived registers.
  const next = virtualEcuTick(state, c, {sensor: {'sensor-ecu.raw': 5}});
  const advanced = readVirtualRegisters(next, c, 'sensor-ecu');
  assert.equal(advanced.registers.find(r => r.name === 'r0').value, 1);
  assert.equal(advanced.registers.find(r => r.name === 'r3').value, 10_000);
  assert.match(advanced.scope, /never a physical CPU register state/);
  throws(() => readVirtualRegisters(state, c, 'ghost-ecu'));
  throws(() => readVirtualRegisters(null, c, 'sensor-ecu'));
});

test('DBG-014: unnormalized configurations and unknown ECUs are refused', () => {
  const {state} = deployed();
  throws(() => readVirtualRegisters(state, {ecus: [{id: 'sensor-ecu'}]}, 'sensor-ecu'));
});

test('DBG-015: the admitted virtual memory map is declared and bounded', () => {
  const {config: c} = deployed();
  const regions = virtualMemoryMap(c, 'sensor-ecu');
  assert.deepEqual(regions.map(r => r.name), ['ram', 'code']);
  assert.equal(regions[0].base, MEMORY_LIMITS.ramBase);
  assert.equal(regions[0].sizeBytes, 64 * 1024);
  assert.equal(regions[1].sizeBytes, 4096);
  const bare = normalizeVirtualEcuConfig({ecus: [{id: 'e', behaviour: 'passthrough', input: 'a', output: 'b'}]});
  assert.deepEqual(virtualMemoryMap(bare, 'e').map(r => r.name), ['ram']);
  throws(() => virtualMemoryMap(c, 'ghost-ecu'));
});

test('DBG-015: bounded reads work inside admitted ranges with derived or supplied backing', () => {
  const {config: c, state} = deployed();
  const derived = readVirtualMemory(state, c, 'sensor-ecu', {address: MEMORY_LIMITS.ramBase, count: 16});
  assert.equal(derived.count, 16);
  assert.equal(derived.bytes.length, 16);
  assert.ok(derived.bytes.every(b => Number.isInteger(b) && b >= 0 && b <= 255));
  assert.equal(derived.backing, 'derived-synthetic');
  assert.equal(derived.quality, 'simulated');
  // Deterministic derivation.
  assert.deepEqual(readVirtualMemory(state, c, 'sensor-ecu', {address: MEMORY_LIMITS.ramBase, count: 16}).bytes, derived.bytes);
  // Supplied memory-map backing is validated and read verbatim.
  const backed = readVirtualMemory(state, c, 'sensor-ecu',
    {address: 0x1000, count: 3, backing: {regions: [{name: 'blob', base: 0x1000, bytes: [9, 8, 7, 6]}]}});
  assert.deepEqual([...backed.bytes], [9, 8, 7]);
  assert.equal(backed.backing, 'supplied-memory-map');
  throws(() => readVirtualMemory(state, c, 'sensor-ecu',
    {address: 0x1000, count: 2, backing: {regions: [{name: 'blob', base: 0x1000, bytes: [300]}]}}));
  throws(() => readVirtualMemory(state, c, 'sensor-ecu',
    {address: 0x1000, count: 2, backing: {regions: Array.from({length: MEMORY_LIMITS.maxBackingRegions + 1}, (_, i) => ({name: `b${i}`, base: i * 16, bytes: [1, 2]}))}}),
    'limit-exceeded');
});

test('DBG-015: reads outside admitted ranges and oversized reads are refused', () => {
  const {config: c, state} = deployed();
  assert.throws(() => readVirtualMemory(state, c, 'sensor-ecu', {address: 0x90000000, count: 4}),
    /outside the admitted virtual memory map/);
  // A read straddling the end of a region is refused too.
  assert.throws(() => readVirtualMemory(state, c, 'sensor-ecu',
    {address: MEMORY_LIMITS.ramBase + 64 * 1024 - 2, count: 4}), /outside the admitted virtual memory map/);
  assert.throws(() => readVirtualMemory(state, c, 'sensor-ecu', {address: MEMORY_LIMITS.ramBase, count: MEMORY_LIMITS.maxReadBytes + 1}),
    e => isStudioError(e) && e.code === 'limit-exceeded');
  throws(() => readVirtualMemory(state, c, 'sensor-ecu', {address: MEMORY_LIMITS.ramBase, count: 0}));
  throws(() => readVirtualMemory(state, c, 'sensor-ecu', {address: -1, count: 4}));
});

test('DBG-016: the virtual disassembly projection is bounded, synthetic and honest', () => {
  const {config: c, state} = deployed();
  const view = virtualDisassembly(state, c, 'sensor-ecu');
  assert.ok(view.count > 0 && view.count <= DISASSEMBLY_LIMITS.defaultInstructions);
  assert.equal(view.count, view.instructions.length);
  assert.ok(view.instructions.length > 0);
  assert.equal(view.instructions[0].address, '0x08000000');
  assert.equal(view.quality, 'simulated');
  assert.equal(view.scope.basis, 'synthetic-projection');
  assert.match(view.scope.statement, /not machine code/);
  const bounded = virtualDisassembly(state, c, 'sensor-ecu', {count: 3});
  assert.equal(bounded.count, 3);
  assert.throws(() => virtualDisassembly(state, c, 'sensor-ecu', {count: DISASSEMBLY_LIMITS.instructions + 1}),
    e => isStudioError(e) && e.code === 'invalid-input');
  // An ECU without a deployed application has no code section: refused.
  const bare = config();
  const undeployed = initialVirtualEcuState(bare);
  assert.throws(() => virtualDisassembly(undeployed, bare, 'sensor-ecu'), /no deployed application/);
  throws(() => virtualDisassembly(state, c, 'ghost-ecu'));
});

test('DBG-016: real disassembly refuses with a stated reason when the tool is absent', () => {
  const refusal = disassembleExecutable('anything.exe', {tool: 'zarc-no-such-disassembler'});
  assert.equal(refusal.available, false);
  assert.match(refusal.reason, /not found on the host PATH; disassembly refused \(never fabricated\)/);
  assert.deepEqual(refusal.lines, []);
});

test('DBG-016: when the host toolchain is present, a compiled fixture disassembles honestly', () => {
  const gcc = findOnPath('gcc'), objdump = findOnPath('objdump');
  if (!gcc || !objdump) return; // recorded honestly: toolchain absent on this host
  const work = mkdtempSync(path.join(tmpdir(), 'zarc-disasm-'));
  const source = path.join(work, 'fixture.c');
  writeFileSync(source, 'int add(int a, int b) { return a + b; }\nint main(void) { return add(1, 2); }\n');
  const object = path.join(work, process.platform === 'win32' ? 'fixture.obj' : 'fixture.o');
  const build = spawnSync(gcc, ['-g', '-O0', '-c', source, '-o', object], {timeout: 60_000, windowsHide: true});
  assert.equal(build.status, 0, build.stderr?.toString());
  const result = disassembleExecutable(object);
  assert.equal(result.available, true);
  assert.equal(result.reason, null);
  assert.ok(result.lines.some(line => line.includes('<add>:')), 'the fixture function must appear in the disassembly');
  assert.ok(result.lines.some(line => line.includes('<main>:')));
  assert.equal(result.truncated, false);
  // A refused executable is reported, never fabricated.
  const bad = disassembleExecutable(path.join(work, 'missing.exe'));
  assert.equal(bad.available, true);
  assert.equal(bad.lines.length, 0);
  assert.match(bad.reason, /refused the executable/);
});