// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S19-03 — bounded linear/affine Modelica subset interpretation
   (lab/w3-interop-models.mjs parseModelicaLinearAffine + linearAffineProvider
   + runLinearAffine over the fixed-step SimulationEngine). These tests prove
   the subset refuses every construct outside linear/affine equations, and
   that admitted models integrate by explicit Euler exactly as hand-computed.
   No Modelica semantics, solver-order or conformance claim is made. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseModelicaLinearAffine, linearAffineProvider, runLinearAffine, MODELICA_LIMITS} from '../lab/w3-interop-models.mjs';
import {SimulationEngine} from '../lab/simulation-engine.mjs';

const FIRST_ORDER = `
model FirstOrder
  parameter Real k = 2;
  input Real u;
  Real x(start = 0);
equation
  der(x) = k * u - 4 * x;
end FirstOrder;
`;

test('parseModelicaLinearAffine structures the admitted subset', () => {
  const record = parseModelicaLinearAffine(FIRST_ORDER);
  assert.equal(record.version, 1);
  assert.equal(record.fidelity, 'linear-affine-subset/1');
  assert.equal(record.models.length, 1);
  const model = record.models[0];
  assert.equal(model.name, 'FirstOrder');
  assert.deepEqual(model.parameters, {k: 2});
  assert.deepEqual(model.states, [{name: 'x', start: 0}]);
  assert.equal(model.inputName, 'u');
  assert.equal(model.equations.length, 1);
  assert.deepEqual(model.equations[0].rhs.states, {x: -4});
  assert.equal(model.equations[0].rhs.input, 2);
  assert.equal(model.equations[0].rhs.constant, 0);
});

test('affine equations with plain coefficient terms parse to resolved coefficients', () => {
  const text = `
model SecondOrder
  parameter Real a = 1.5;
  Real v(start = 0);
  Real p(start = 1);
  input Real u;
equation
  der(v) = -a * v + 2 * u - 0.5;
  der(p) = v;
end SecondOrder;
`;
  const record = parseModelicaLinearAffine(text);
  const model = record.models[0];
  const dv = model.equations.find(e => e.state === 'v');
  assert.deepEqual(dv.rhs.states, {v: -1.5});
  assert.equal(dv.rhs.input, 2);
  assert.equal(dv.rhs.constant, -0.5);
  const dp = model.equations.find(e => e.state === 'p');
  assert.deepEqual(dp.rhs.states, {v: 1});
  assert.equal(dp.rhs.input, 0);
  assert.equal(dp.rhs.constant, 0);
});

test('constructs outside the linear/affine subset are refused, never guessed', () => {
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nequation\n  der(x) = when x > 1 then 1 else 0;\nend N;'), /when/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nequation\n  der(x) = if x > 1 then 2 else 3;\nend N;'), /\bif\b/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nequation\n  der(x) = x * x;\nend N;'), /linear subset/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nalgorithm\n  der(x) := 1;\nend N;'), /algorithm/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x(start = someSymbol);\nend N;'), /non-numeric start/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  parameter Integer k = 3;\n  Real x;\nequation\n  der(x) = k;\nend N;'), /must be Real/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nequation\n  der(x) = mystery;\nend N;'), /mystery/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nequation\n  der(x) = 1 junk;\nend N;'), /trailing junk/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  input Real u;\n  Real x;\nequation\n  der(x) = k * (u - x);\nend N;'), /linear subset/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  Real x;\nend N;'), /der\(\) equation/);
  assert.throws(() => parseModelicaLinearAffine('model N\n  input Real u;\nequation\nend N;'), /at least one state/);
  assert.throws(() => parseModelicaLinearAffine('no model here'), /No model blocks/);
});

test('runLinearAffine integrates by explicit Euler exactly as hand-computed', () => {
  const text = `
model Drift
  parameter Real k = 2;
  input Real u;
  Real x(start = 0);
equation
  der(x) = -k * x + u;
end Drift;
`;
  // k=2, u=1 constant, x0=0, dt=0.1 s: x_{n+1} = x_n + 0.1*(-2 x_n + 1)
  const inputs = Array.from({length: 10}, () => ({u: 1}));
  const result = runLinearAffine({text, inputs, stepMs: 100, seed: 7});
  assert.equal(result.fidelity, 'linear-affine-subset/1');
  let x = 0;
  for (let n = 0; n < 10; n += 1) x = x + 0.1 * (-2 * x + 1);
  assert.ok(Math.abs(result.replay.final.model.states.x - x) < 1e-12, `expected ${x}, got ${result.replay.final.model.states.x}`);
  assert.equal(result.replay.frames.length, 10);
  assert.ok(result.replay.limitations === undefined); // replay carries engine frames; limitations live on the record
  const record = parseModelicaLinearAffine(text);
  assert.equal(record.limitations.length, 3);
  assert.match(record.limitations[2], /explicit Euler/);
});

test('linearAffineProvider is a valid SimulationEngine provider and refuses divergence', () => {
  const record = parseModelicaLinearAffine(`
model Positive
  Real x(start = 1);
equation
  der(x) = 10 * x;
end Positive;
`);
  const provider = linearAffineProvider(record.models[0]);
  const engine = new SimulationEngine(provider, {}, {stepMs: 100});
  engine.start();
  let steps = 0;
  assert.throws(() => {
    while (steps < 100000) { engine.step(); steps += 1; }
  }, /diverged beyond the published bound|non-finite/);
  assert.ok(steps < 1000, 'growth must be refused quickly, not run to the tick limit');
});

test('linearAffineProvider validates step inputs before advancing', () => {
  const record = parseModelicaLinearAffine(`
model WithInput
  input Real u;
  Real x(start = 0);
equation
  der(x) = u;
end WithInput;
`);
  const provider = linearAffineProvider(record.models[0]);
  const engine = new SimulationEngine(provider, {}, {stepMs: 100});
  engine.start();
  assert.throws(() => engine.step({u: 'not-a-number'}), /finite/);
  const frame = engine.step({u: 5});
  assert.equal(frame.model.states.x, 0.5); // 100 ms at u=5
  const held = engine.step();
  assert.equal(held.model.states.x, 0.5); // zero-order hold keeps the state
  assert.equal(held.model.lastInput, 0);
});

test('the subset honours its published term and state bounds', () => {
  const states = Array.from({length: MODELICA_LIMITS.statesPerModel + 1}, (_, i) => `  Real x${i};\n`);
  const ders = Array.from({length: MODELICA_LIMITS.statesPerModel + 1}, (_, i) => `  der(x${i}) = 0;\n`);
  assert.throws(() => parseModelicaLinearAffine(`model Big\n${states.join('')}${ders.join('')}end Big;`), /State count/);
  const manyTerms = Array.from({length: MODELICA_LIMITS.affineTermsPerEquation + 1}, () => '+ 1').join('');
  assert.throws(() => parseModelicaLinearAffine(`model T\n  Real x;\nequation\n  der(x) = 0 ${manyTerms};\nend T;`), /term count/);
});