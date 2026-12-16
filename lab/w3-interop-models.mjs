/* SPDX-License-Identifier: Apache-2.0 */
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

/** Published admission limits for the Modelica declaration reader. */
export const MODELICA_LIMITS = Object.freeze({
  textBytes: 512 * 1024,
  models: 32,
  parametersPerModel: 64,
  unsupportedKinds: 32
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
    evidence: Object.freeze(['lab/w3-interop-models.mjs']),
    limitations: Object.freeze(['Declaration-subset import only; no Modelica semantics, toolchain workflow or conformance'])},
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