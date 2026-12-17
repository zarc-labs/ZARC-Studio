/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MODELICA_LIMITS, INTEROP_SUPPORT_LEVELS, MODEL_INTEROP_REGISTRY, parseModelicaDeclaration, validateInteropRegistry} from '../lab/w3-interop-models.mjs';

const DECLARATION = `model VehicleParams
  parameter Real mass = 1500.0;
  parameter Integer gears = 6;
  parameter Real drag = 0.32;
  parameter Boolean awd = true;
end VehicleParams;

model ControllerDecl
  parameter Real kp = 1.5e-2;
equation
  der(x) = u;
end ControllerDecl;`;

test('declaration subset imports model names and parameter values only', () => {
  const parsed = parseModelicaDeclaration(DECLARATION);
  assert.equal(parsed.fidelity, 'declaration-subset/1');
  assert.equal(parsed.models.length, 2);
  const [vehicle, controller] = parsed.models;
  assert.equal(vehicle.name, 'VehicleParams');
  assert.deepEqual(vehicle.parameters, [
    {name: 'mass', type: 'Real', value: 1500, parsed: true},
    {name: 'gears', type: 'Integer', value: 6, parsed: true},
    {name: 'drag', type: 'Real', value: 0.32, parsed: true},
    {name: 'awd', type: 'Boolean', value: true, parsed: true}
  ]);
  assert.equal(controller.parameters[0].value, 0.015);
  // Constructs outside the subset are counted, never interpreted.
  assert.equal(parsed.unsupportedConstructs.equation, 1);
  assert.match(parsed.interpretation, /no Modelica semantics/);
});

test('unparsed parameter values are recorded, never guessed', () => {
  const parsed = parseModelicaDeclaration('model P\n  parameter Real x = someConstant;\nend P;');
  assert.deepEqual(parsed.models[0].parameters, [{name: 'x', type: 'Real', value: 'someConstant', parsed: false}]);
  const bare = parseModelicaDeclaration('model Q\n  parameter Real y;\nend Q;');
  assert.deepEqual(bare.models[0].parameters, [{name: 'y', type: 'Real', value: null, parsed: false}]);
});

test('mismatched or unterminated model blocks are refused', () => {
  assert.throws(() => parseModelicaDeclaration('model A\n  parameter Real x = 1;\nend B;'), /not closed/);
  assert.throws(() => parseModelicaDeclaration('model A\n  parameter Real x = 1;'), /not closed/);
  assert.throws(() => parseModelicaDeclaration(''), /bounded/);
  assert.throws(() => parseModelicaDeclaration('x'.repeat(MODELICA_LIMITS.textBytes + 1)), /bounded/);
});

test('model count bound is enforced', () => {
  const text = Array.from({length: MODELICA_LIMITS.models + 1}, (_, i) => `model M${i}\nend M${i};`).join('\n');
  assert.throws(() => parseModelicaDeclaration(text), /Model count/);
});

test('interop registry validates against the closed support vocabulary', () => {
  assert.equal(validateInteropRegistry().admitted, true);
  assert.equal(MODEL_INTEROP_REGISTRY.length, 12);
  const levels = new Set(MODEL_INTEROP_REGISTRY.map(e => e.support));
  for (const level of levels) assert.ok(INTEROP_SUPPORT_LEVELS.includes(level));
  assert.equal(MODEL_INTEROP_REGISTRY.find(e => e.id === 'external-simulation-engines').support, 'pending');
  assert.equal(MODEL_INTEROP_REGISTRY.find(e => e.id === 'fmi').support, 'subset-implemented');
  assert.equal(MODEL_INTEROP_REGISTRY.find(e => e.id === 'hil-interfaces').support, 'boundary-declared');
});

test('registry refuses inflated or unevidenced entries', () => {
  assert.throws(() => validateInteropRegistry([{id: 'x', target: 't', support: 'fully-qualified', evidence: ['a'], limitations: ['l']}]), /support level/);
  assert.throws(() => validateInteropRegistry([{id: 'x', target: 't', support: 'implemented', evidence: [], limitations: ['l']}]), /evidence/);
  assert.throws(() => validateInteropRegistry([{id: 'x', target: 't', support: 'implemented', evidence: ['a'], limitations: []}]), /limitations/);
  assert.throws(() => validateInteropRegistry([{id: 'x', target: 't', support: 'pending', evidence: ['a'], limitations: ['l']}, {id: 'x', target: 't', support: 'pending', evidence: ['a'], limitations: ['l']}]), /duplicate/i);
});