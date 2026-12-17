/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W3-SIM-INTEROP — model interoperability boundaries (mission §19).

   Two honest surfaces:
   1. a bounded Modelica declaration-subset reader: it imports model names and
      parameter declarations only, classifies every construct outside the
      subset instead of dropping it, and makes no Modelica semantics or
      conformance claim;
   2. a support-level registry that records, per §19 target, what the repo
      genuinely implements today versus what stays pending, with evidence
      paths. Nothing in the registry may claim external qualification. */
import {CODES, expect} from '../core/errors.mjs';
import {SimulationEngine, replayScenario} from './simulation-engine.mjs';

/** Published admission limits for the Modelica declaration reader. */
export const MODELICA_LIMITS = Object.freeze({
  textBytes: 512 * 1024,
  models: 32,
  parametersPerModel: 64,
  unsupportedKinds: 32,
  statesPerModel: 16,
  affineTermsPerEquation: 32,
  maxStateMagnitude: 1e12
});

/** Closed support vocabulary; every registry entry must use one of these. */
export const INTEROP_SUPPORT_LEVELS = Object.freeze(['implemented', 'subset-implemented', 'boundary-declared', 'pending']);

const MODELICA_UNSUPPORTED_KEYWORDS = Object.freeze([
  'equation', 'algorithm', 'connect', 'when', 'elsewhen', 'function', 'package',
  'encapsulated', 'operator', 'connector', 'block', 'annotation', 'redeclare',
  'discrete', 'if', 'for', 'while', 'within', 'import', 'protected', 'public',
  'extends', 'initial', 'final'
]);

const MODEL_OPEN = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/gm;
const BLOCK_CLOSE = /^\s*end\s+([A-Za-z_][A-Za-z0-9_]*)\s*;\s*$/gm;
const PARAMETER = /^\s*parameter\s+(Real|Integer|Boolean)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:=\s*([^;]+?))?\s*;\s*$/gm;

function parseValue(raw) {
  if (raw === undefined) return {value: null, parsed: false};
  const text = raw.trim();
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) return {value: Number(text), parsed: true};
  if (/^(true|false)$/.test(text)) return {value: text === 'true', parsed: true};
  if (/^"(?:[^"\\]|\\.)*"$/.test(text)) {
    try { return {value: JSON.parse(text), parsed: true}; } catch { return {value: text, parsed: false}; }
  }
  return {value: text, parsed: false};
}

/**
 * Import the admitted declaration subset of a Modelica text document.
 *
 * Supported: `model Name ... end Name;` blocks whose bodies contain only
 * `parameter Real|Integer|Boolean name [= value];` declarations. Every
 * construct outside the subset is counted in `unsupportedConstructs`, so the
 * record can never be read as full Modelica support.
 *
 * @param {string} text — Modelica source text.
 * @returns {object} version-1 declaration-subset record.
 */
export function parseModelicaDeclaration(text) {
  expect(typeof text === 'string' && text.length > 0 && new TextEncoder().encode(text).length <= MODELICA_LIMITS.textBytes, CODES.INVALID_INPUT, 'Modelica text must be bounded');
  const unsupportedConstructs = Object.fromEntries(MODELICA_UNSUPPORTED_KEYWORDS.map(k => [k, 0]));
  const scan = new RegExp('\\b(' + MODELICA_UNSUPPORTED_KEYWORDS.join('|') + ')\\b', 'g');
  for (const m of text.matchAll(scan)) unsupportedConstructs[m[1]] += 1;
  const models = [];
  let open;
  MODEL_OPEN.lastIndex = 0;
  while ((open = MODEL_OPEN.exec(text)) !== null) {
    expect(models.length < MODELICA_LIMITS.models, CODES.LIMIT_EXCEEDED, 'Model count exceeds published bound');
    const name = open[1];
    const bodyStart = open.index + open[0].length;
    BLOCK_CLOSE.lastIndex = bodyStart;
    const close = BLOCK_CLOSE.exec(text);
    expect(close !== null && close[1] === name, CODES.INVALID_INPUT, 'Model block "' + name + '" is not closed by a matching end declaration');
    const body = text.slice(bodyStart, close.index);
    const parameters = [];
    let p;
    PARAMETER.lastIndex = 0;
    while ((p = PARAMETER.exec(body)) !== null) {
      expect(parameters.length < MODELICA_LIMITS.parametersPerModel, CODES.LIMIT_EXCEEDED, 'Parameter count exceeds published bound per model');
      const {value, parsed} = parseValue(p[3]);
      parameters.push({name: p[2], type: p[1], value, parsed});
    }
    models.push({name, parameters});
    MODEL_OPEN.lastIndex = close.index;
  }
  const kinds = Object.entries(unsupportedConstructs).filter(([, n]) => n > 0).length;
  expect(kinds <= MODELICA_LIMITS.unsupportedKinds, CODES.LIMIT_EXCEEDED, 'Unsupported construct vocabulary bound exceeded');
  return {
    version: 1,
    fidelity: 'declaration-subset/1',
    interpretation: 'Model and parameter declaration import only; no Modelica semantics, no simulation and no conformance claim',
    models,
    unsupportedConstructs,
    limitations: Object.freeze([
      'Only parameter declarations inside model blocks are imported',
      'Equations, algorithms, connectors and every other construct are counted, never interpreted',
      'Unparsed parameter values are recorded with parsed=false, never guessed'
    ])
  };
}

// ---------------------------------------------------------------------------
// Bounded linear/affine equation-class interpretation (mission §19, S19-03).
// The subset: one model block with numeric `parameter Real` declarations,
// `Real x(start = v);` state declarations, at most one `input Real u;`
// channel, and affine derivative equations `der(x) = <affine rhs>;` whose
// terms are numeric literals, parameters, states or the input channel only.
// Anything outside the subset is refused, never guessed. Integration is
// explicit Euler over the fixed-step SimulationEngine logical clock.
// ---------------------------------------------------------------------------
const AFFINE_REFUSED_KEYWORDS = Object.freeze([
  'when', 'elsewhen', 'if', 'for', 'while', 'algorithm', 'connect', 'function',
  'each', 'redeclare', 'discrete', 'initial', 'final', 'extends', 'annotation',
  'operator', 'encapsulated', 'block', 'package'
]);
const AFFINE_STATE = /^\s*Real\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(\s*start\s*=\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*\))?\s*;\s*$/gm;
const AFFINE_INPUT = /^\s*input\s+Real\s+([A-Za-z_][A-Za-z0-9_]*)\s*;\s*$/gm;
const DER_EQ = /^\s*der\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*=\s*([^;]+?)\s*;\s*$/gm;
const AFFINE_NUMBER = '\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?';
const AFFINE_FACTOR = '(?:' + AFFINE_NUMBER + '|[A-Za-z_][A-Za-z0-9_]*)';
// One affine term: [sign] factor [* factor] with at most two factors.
const AFFINE_TERM = new RegExp('([+-]?)\\s*(' + AFFINE_FACTOR + ')(?:\\s*\\*\\s*(' + AFFINE_FACTOR + '))?', 'g');

function parseAffineRhs(rhs, context) {
  const src = rhs.trim();
  expect(src.length > 0, CODES.INVALID_INPUT, 'Empty affine right-hand side');
  const classify = (token) => {
    if (new RegExp('^' + AFFINE_NUMBER + '$').test(token)) return {kind: 'number', value: Number(token)};
    if (token === context.inputName) return {kind: 'input'};
    if (Object.hasOwn(context.stateNames, token)) return {kind: 'state', name: token};
    if (Object.hasOwn(context.parameters, token)) return {kind: 'parameter', value: context.parameters[token]};
    expect(false, CODES.UNKNOWN_IDENTIFIER, 'Affine identifier outside the subset: ' + token);
  };
  const out = {constant: 0, input: 0, states: Object.create(null)};
  const addState = (name, coefficient) => { out.states[name] = (out.states[name] || 0) + coefficient; };
  let pos = 0; let count = 0;
  while (pos < src.length) {
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
    if (pos >= src.length) break;
    expect(count < MODELICA_LIMITS.affineTermsPerEquation, CODES.LIMIT_EXCEEDED, 'Affine term count exceeds published bound');
    AFFINE_TERM.lastIndex = pos;
    const m = AFFINE_TERM.exec(src);
    expect(m !== null && m.index === pos, CODES.INVALID_INPUT, 'Affine term outside the linear subset: ' + src.slice(pos));
    pos += m[0].length;
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
    if (pos < src.length) {
      const next = src[pos];
      expect(next === '+' || next === '-', CODES.INVALID_INPUT,
        next === '*' || next === '/' || next === '('
          ? 'Nonlinear term outside the linear subset: ' + src.slice(pos)
          : 'Affine right-hand side has trailing junk: ' + src.slice(pos));
    }
    count += 1;
    const sign = m[1] === '-' ? -1 : 1;
    const factors = [classify(m[2])];
    if (m[3] !== undefined) factors.push(classify(m[3]));
    if (factors.length === 1) {
      const f = factors[0];
      if (f.kind === 'number' || f.kind === 'parameter') out.constant += sign * f.value;
      else if (f.kind === 'input') out.input += sign;
      else addState(f.name, sign);
      continue;
    }
    // Two-factor product: at most one factor may be a state or the input;
    // two variables multiplied is nonlinear and refused.
    const variableCount = factors.filter(f => f.kind === 'state' || f.kind === 'input').length;
    expect(variableCount <= 1, CODES.INVALID_INPUT, 'Nonlinear product of variables outside the linear subset: ' + m[0]);
    const variable = factors.find(f => f.kind === 'state' || f.kind === 'input');
    if (variable === undefined) {
      out.constant += sign * factors[0].value * factors[1].value;
      continue;
    }
    const scalar = factors.find(f => f.kind === 'number' || f.kind === 'parameter');
    const coefficient = sign * (scalar === undefined ? 1 : scalar.value);
    if (variable.kind === 'input') out.input += coefficient;
    else addState(variable.name, coefficient);
  }
  expect(count > 0, CODES.INVALID_INPUT, 'Empty affine right-hand side');
  return {constant: out.constant, input: out.input, states: {...out.states}};
}

/**
 * Import and structure-check the bounded linear/affine Modelica subset.
 * @param {string} text — Modelica source text.
 * @returns {object} linear-affine-subset/1 record; every admitted equation
 *   carries resolved state/input coefficients and a constant term.
 */
export function parseModelicaLinearAffine(text) {
  expect(typeof text === 'string' && text.length > 0 && new TextEncoder().encode(text).length <= MODELICA_LIMITS.textBytes, CODES.INVALID_INPUT, 'Modelica text must be bounded');
  const models = [];
  let open;
  MODEL_OPEN.lastIndex = 0;
  while ((open = MODEL_OPEN.exec(text)) !== null) {
    expect(models.length < MODELICA_LIMITS.models, CODES.LIMIT_EXCEEDED, 'Model count exceeds published bound');
    const name = open[1];
    const bodyStart = open.index + open[0].length;
    BLOCK_CLOSE.lastIndex = bodyStart;
    const close = BLOCK_CLOSE.exec(text);
    expect(close !== null && close[1] === name, CODES.INVALID_INPUT, 'Model block "' + name + '" is not closed by a matching end declaration');
    const body = text.slice(bodyStart, close.index);
    for (const keyword of AFFINE_REFUSED_KEYWORDS) {
      expect(!new RegExp('\\b' + keyword + '\\b').test(body), CODES.INVALID_INPUT,
        'Model "' + name + '" uses "' + keyword + '", outside the bounded linear/affine subset');
    }
    const parameters = {};
    let p;
    PARAMETER.lastIndex = 0;
    while ((p = PARAMETER.exec(body)) !== null) {
      expect(p[1] === 'Real', CODES.INVALID_INPUT, 'Parameter "' + p[2] + '" must be Real in the linear/affine subset');
      const {value, parsed} = parseValue(p[3]);
      expect(parsed && Number.isFinite(value), CODES.INVALID_INPUT, 'Parameter "' + p[2] + '" must carry a numeric value in the linear/affine subset');
      parameters[p[2]] = value;
    }
    const states = []; const stateNames = Object.create(null);
    let s;
    AFFINE_STATE.lastIndex = 0;
    while ((s = AFFINE_STATE.exec(body)) !== null) {
      expect(states.length < MODELICA_LIMITS.statesPerModel, CODES.LIMIT_EXCEEDED, 'State count exceeds published bound');
      expect(!Object.hasOwn(stateNames, s[1]), CODES.INVALID_INPUT, 'Duplicate state declaration "' + s[1] + '"');
      stateNames[s[1]] = true;
      states.push({name: s[1], start: s[2] === undefined ? 0 : Number(s[2])});
    }
    const explicitStarts = [...body.matchAll(/^\s*Real\s+[A-Za-z_][A-Za-z0-9_]*\s*\(([^)]*)\)/gm)];
    for (const st of explicitStarts) {
      expect(new RegExp('^\\s*start\\s*=\\s*' + AFFINE_NUMBER + '\\s*$').test(st[1]), CODES.INVALID_INPUT,
        'State declaration with a non-numeric start value in the linear/affine subset');
    }
    expect(states.length > 0, CODES.INVALID_INPUT, 'The linear/affine subset admits at least one state per model');
    const inputs = [...body.matchAll(AFFINE_INPUT)];
    expect(inputs.length <= 1, CODES.INVALID_INPUT, 'At most one input channel is admitted in the linear/affine subset');
    const inputName = inputs.length ? inputs[0][1] : null;
    const equations = [];
    let e;
    DER_EQ.lastIndex = 0;
    while ((e = DER_EQ.exec(body)) !== null) {
      expect(Object.hasOwn(stateNames, e[1]), CODES.UNKNOWN_IDENTIFIER, 'der() targets undeclared state "' + e[1] + '"');
      expect(!equations.some(q => q.state === e[1]), CODES.INVALID_INPUT, 'State "' + e[1] + '" has more than one derivative equation');
      const rhs = parseAffineRhs(e[2], {parameters, stateNames, inputName});
      equations.push({state: e[1], rhs});
    }
    expect(equations.length === states.length, CODES.INVALID_INPUT,
      'Every state in the linear/affine subset must carry exactly one der() equation');
    models.push({name, parameters, states, inputName, equations});
    MODEL_OPEN.lastIndex = close.index;
  }
  expect(models.length > 0, CODES.INVALID_INPUT, 'No model blocks found in the linear/affine subset');
  return {
    version: 1,
    fidelity: 'linear-affine-subset/1',
    interpretation: 'Bounded linear/affine equation-class interpretation; explicit Euler integration over the fixed-step simulation engine; no Modelica semantics or conformance claim',
    models,
    limitations: Object.freeze([
      'Only numeric Real parameters, Real states, at most one input channel and affine der() equations are admitted',
      'Nonlinear terms, event constructs and algorithms are refused, never approximated',
      'Integration is explicit Euler at the engine logical step; no solver order, tolerance or event handling'
    ])
  };
}

/**
 * Build a SimulationEngine provider over one admitted linear/affine model.
 * step() performs one explicit Euler update x += dt * (A x + B u + c).
 * Divergent or non-finite states are refused so a run can never fabricate data.
 */
export function linearAffineProvider(model) {
  expect(model && Array.isArray(model.equations) && Array.isArray(model.states), CODES.INVALID_INPUT, 'Invalid linear/affine model record');
  const names = model.states.map(s => s.name);
  const matrix = model.equations.map(eq => {
    const row = names.map(n => eq.rhs.states[n] || 0);
    return {row, input: eq.rhs.input, constant: eq.rhs.constant, state: eq.state};
  });
  let x = Object.create(null); let lastInput = null;
  const applyInput = (input) => {
    expect(input === undefined || (input && typeof input === 'object' && !Array.isArray(input)), CODES.INVALID_INPUT, 'Input must be a bounded object');
    const u = input === undefined ? undefined : input[model.inputName];
    expect(u === undefined || Number.isFinite(u), CODES.INVALID_INPUT, 'Input channel value must be finite');
    return u === undefined ? 0 : u; // zero-order hold when a step supplies no input
  };
  return {
    initialize() { x = Object.fromEntries(model.states.map(s => [s.name, s.start])); },
    reset() { x = Object.fromEntries(model.states.map(s => [s.name, s.start])); lastInput = null; },
    validateInput(input) { applyInput(input); },
    step(dtMs, input) {
      const u = applyInput(input);
      lastInput = u;
      const dt = dtMs / 1000;
      const next = Object.create(null);
      for (const {row, input: b, constant, state} of matrix) {
        let derivative = constant + b * u;
        for (let i = 0; i < names.length; i += 1) derivative += row[i] * x[names[i]];
        const value = x[state] + dt * derivative;
        expect(Number.isFinite(value), CODES.INVALID_INPUT, 'Linear/affine integration produced a non-finite state "' + state + '"');
        expect(Math.abs(value) <= MODELICA_LIMITS.maxStateMagnitude, CODES.LIMIT_EXCEEDED, 'State "' + state + '" diverged beyond the published bound');
        next[state] = value;
      }
      x = next;
    },
    snapshot() { return {states: {...x}, lastInput}; },
    close() {}
  };
}

/**
 * End-to-end bounded run: parse, build the provider and replay the input
 * sequence over the fixed-step SimulationEngine. One model per run.
 */
export function runLinearAffine({text, inputs, stepMs = 100, seed = 1}) {
  const record = parseModelicaLinearAffine(text);
  expect(record.models.length === 1, CODES.INVALID_INPUT, 'A linear/affine run admits exactly one model block');
  expect(Array.isArray(inputs) && inputs.length > 0, CODES.INVALID_INPUT, 'Inputs must be a non-empty array');
  const engine = new SimulationEngine(linearAffineProvider(record.models[0]), {}, {seed, stepMs});
  const replay = replayScenario(engine, inputs);
  return {version: 1, fidelity: record.fidelity, model: record.models[0], replay};
}

/**
 * The §19 interoperability support registry. Every entry names the support
 * level, the repo evidence and the honest limitation. Nothing claims external
 * tool conformance or physical qualification.
 */
export const MODEL_INTEROP_REGISTRY = Object.freeze([
  {id: 'fmi', target: 'Functional Mock-up Interface', support: 'subset-implemented',
    evidence: Object.freeze(['lab/w3-interop-fmi.mjs']),
    limitations: Object.freeze(['Descriptor manifest/variable subset parse and non-qualified skeleton export only; no FMI execution; no qualification'])},
  {id: 'fmu', target: 'Functional Mock-up Units', support: 'subset-implemented',
    evidence: Object.freeze(['lab/w3-interop-fmi.mjs']),
    limitations: Object.freeze(['Stored-only ZIP container import with CRC verification; deflated containers pending; FMUs are never executed'])},
  {id: 'modelica-workflows', target: 'Modelica-compatible workflows', support: 'subset-implemented',
    evidence: Object.freeze(['lab/w3-interop-models.mjs', 'lab/simulation-engine.mjs']),
    limitations: Object.freeze(['Declaration-subset import plus bounded linear/affine equation-class interpretation (explicit Euler over the fixed-step engine); no Modelica semantics, toolchain workflow or conformance'])},
  {id: 'python-models', target: 'Python engineering models', support: 'boundary-declared',
    evidence: Object.freeze(['runtime/bridge.py', 'runtime/bridge.mjs']),
    limitations: Object.freeze(['Fixed trusted host execution profiles only; arbitrary Python model import remains pending'])},
  {id: 'c-cpp-models', target: 'C and C++ models', support: 'boundary-declared',
    evidence: Object.freeze(['runtime/bridge.mjs', 'runtime/fixtures/native_core_scenario.c']),
    limitations: Object.freeze(['Fixed native fixture profiles through the trusted bridge; arbitrary C/C++ model import remains pending'])},
  {id: 'external-simulation-engines', target: 'External simulation engines', support: 'pending',
    evidence: Object.freeze(['lab/simulation-adapters.mjs']),
    limitations: Object.freeze(['No external engine is admitted or integrated; the adapter runtime vocabulary authorizes none'])},
  {id: 'co-simulation', target: 'Co-simulation', support: 'implemented',
    evidence: Object.freeze(['lab/simulation-fidelity.mjs']),
    limitations: Object.freeze(['Coordinator-owned master clock with declared sync policies and drift accounting over synthetic providers only'])},
  {id: 'sil', target: 'Software-in-the-loop', support: 'implemented',
    evidence: Object.freeze(['lab/simulation-adapters.mjs', 'lab/simulation-reference.mjs']),
    limitations: Object.freeze(['Declarative SIL adapter plus the deterministic reference provider; no third-party software target'])},
  {id: 'mil', target: 'Model-in-the-loop', support: 'implemented',
    evidence: Object.freeze(['lab/simulation-adapters.mjs', 'lab/virtual-hardware.mjs']),
    limitations: Object.freeze(['Declarative MIL adapter over the synthetic behavioural model; no external model code executes'])},
  {id: 'virtual-ecu', target: 'Virtual ECU environments', support: 'implemented',
    evidence: Object.freeze(['lab/virtual-hardware.mjs', 'lab/simulation-reference.mjs']),
    limitations: Object.freeze(['Synthetic logical ECU/peripheral fixture; no firmware, CPU or bus timing emulation'])},
  {id: 'pil-interfaces', target: 'Processor-in-the-loop extension interfaces', support: 'boundary-declared',
    evidence: Object.freeze(['lab/extension-sdk-v1.mjs', 'lab/simulation-adapters.mjs']),
    limitations: Object.freeze(['Declarative extension-manifest boundary only; no processor image execution'])},
  {id: 'hil-interfaces', target: 'Hardware-in-the-loop extension interfaces', support: 'boundary-declared',
    evidence: Object.freeze(['lab/simulation-adapters.mjs', 'lab/native-twin-observations.mjs']),
    limitations: Object.freeze(['Read-only emulated observation gates only; no physical harness, actuation or qualification'])}
]);

/** Validate the registry against the closed support vocabulary and shape. */
export function validateInteropRegistry(registry = MODEL_INTEROP_REGISTRY) {
  expect(Array.isArray(registry) && registry.length > 0, CODES.INVALID_INPUT, 'Invalid registry');
  const ids = new Set();
  for (const entry of registry) {
    expect(entry && typeof entry.id === 'string' && !ids.has(entry.id), CODES.INVALID_INPUT, 'Invalid or duplicate registry id');
    ids.add(entry.id);
    expect(INTEROP_SUPPORT_LEVELS.includes(entry.support), CODES.INVALID_INPUT, 'Registry entry uses a non-admitted support level');
    expect(Array.isArray(entry.evidence) && entry.evidence.length > 0 && entry.evidence.every(e => typeof e === 'string' && e.length > 0), CODES.INVALID_INPUT, 'Registry entry lacks evidence');
    expect(Array.isArray(entry.limitations) && entry.limitations.length > 0, CODES.INVALID_INPUT, 'Registry entry lacks limitations');
    expect(entry.support !== 'implemented' || entry.limitations.length > 0, CODES.INVALID_INPUT, 'Implemented entries must still state limitations');
  }
  return {version: 1, entries: registry.length, admitted: true};
}