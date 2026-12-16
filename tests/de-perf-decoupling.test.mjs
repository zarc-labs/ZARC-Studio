// SPDX-License-Identifier: Apache-2.0
// Decoupling contract tests (mission §46 simulation/rendering decoupling).
// These tests assert the structural contract between the headless simulation
// engine (domain layer) and the renderer (view layer): one-directional
// dependencies, serializable snapshots, logical-time frame pacing and
// deterministic replay. No renderer or GPU is exercised here; the contract is
// about module boundaries and engine behaviour, not hardware performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SimulationEngine, replayScenario } from '../lab/simulation-engine.mjs';

const importsOf = file => {
 const source = readFileSync(new URL(file, import.meta.url), 'utf8');
 return [...source.matchAll(/from\s+'([^']+)'/g)].map(match => match[1]);
};

function oscillator() {
 let energy = 0, steps = 0;
 return {
  initialize() { energy = 0; steps = 0; },
  reset() { energy = 0; steps = 0; },
  step(dtMs) { energy += dtMs * 0.25; steps++; },
  snapshot() { return { energy, steps }; },
  close() {},
 };
}

test('the simulation engine never depends on the view layer', () => {
 const engineDeps = importsOf('../lab/simulation-engine.mjs');
 for (const dep of engineDeps) {
  assert.ok(!dep.includes('renderer'), 'engine must not import the renderer: ' + dep);
  assert.ok(!dep.startsWith('../view/') && !dep.startsWith('view/'), 'engine must not import view modules: ' + dep);
 }
 // The engine depends only on core primitives.
 for (const dep of engineDeps) assert.ok(dep.startsWith('../core/'), 'unexpected engine dependency: ' + dep);
});

test('the renderer does not pull the simulation engine in as a hard dependency', () => {
 // One-directional coupling: the view layer may sit above the domain, but the
 // engine snapshot (not the engine) is the only data the two share.
 const rendererDeps = importsOf('../lab/renderer.mjs');
 for (const dep of rendererDeps) {
  assert.ok(!dep.includes('simulation-engine'), 'renderer must not import the simulation engine: ' + dep);
 }
});

test('engine snapshots are plain serializable data', () => {
 const engine = new SimulationEngine(oscillator(), {}, { seed: 5, stepMs: 40 });
 engine.start();
 engine.step();
 const snapshot = engine.snapshot();
 const round = JSON.parse(JSON.stringify(snapshot));
 assert.deepEqual(round, snapshot);
 assert.equal(round.version, 1);
 assert.equal(round.clock.stepMs, 40);
 engine.close();
});

test('frame pacing is logical, not wall-clock: ticks track steps deterministically', () => {
 const engine = new SimulationEngine(oscillator(), {}, { seed: 5, stepMs: 40 });
 engine.start();
 for (let i = 1; i <= 4; i++) {
  const snapshot = engine.step();
  assert.equal(snapshot.clock.ticks, i, 'each step advances exactly one logical tick');
  assert.equal(snapshot.clock.elapsedMs, i * 40, 'elapsed time is ticks*stepMs, independent of wall time');
 }
 engine.stop();
});

test('identical engines replay identically and snapshots repeat across runs', () => {
 const runOnce = () => {
  const engine = new SimulationEngine(oscillator(), {}, { seed: 11, stepMs: 25 });
  engine.start();
  const snapshots = [];
  for (let i = 0; i < 5; i++) snapshots.push(engine.step());
  engine.stop();
  return snapshots;
 };
 assert.deepEqual(runOnce(), runOnce());
 const replay = inputs => {
  const engine = new SimulationEngine(oscillator(), {}, { seed: 11, stepMs: 25 });
  return replayScenario(engine, inputs, { captureLimit: 8 });
 };
 const inputs = [{}, {}, {}];
 const a = replay(inputs), b = replay(inputs);
 assert.deepEqual(a.frames, b.frames);
 assert.equal(a.dropped, b.dropped);
 assert.deepEqual(a.final.model, b.final.model);
});