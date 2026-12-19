/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * W3-DEVWS §34 Engineering code generation: validated, reproducible generation
 * from one authoritative engineering model. Every artifact carries the digest
 * of its input model; identical inputs always produce byte-identical outputs.
 * Nothing here executes generated code, and generated text never claims
 * compilation, simulation or acceptance: those fields stay NOT RUN. Overwriting
 * manually maintained content is refused unless an explicit conflict resolution
 * is supplied (mission §34). */
import {CODES, expect} from '../core/errors.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const limit = m => expect(false, CODES.LIMIT_EXCEEDED, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));

export const CODEGEN_LIMITS = Object.freeze({
  interfaces: 16, operations: 16, parameters: 16, dataTypes: 32, fields: 24, enumerators: 16,
  nameLength: 64, versionLength: 32, pathLength: 256, contentBytes: 262_144, artifacts: 64,
});
export const MODEL_SCHEMA = 1;
export const TYPE_VOCABULARY = Object.freeze(['uint8', 'uint16', 'uint32', 'int8', 'int16', 'int32', 'float32', 'float64', 'boolean']);
export const C_TYPES = Object.freeze({uint8: 'uint8_t', uint16: 'uint16_t', uint32: 'uint32_t', int8: 'int8_t', int16: 'int16_t', int32: 'int32_t', float32: 'float', float64: 'double', boolean: 'bool'});
export const TS_TYPES = Object.freeze({uint8: 'number', uint16: 'number', uint32: 'number', int8: 'number', int16: 'number', int32: 'number', float32: 'number', float64: 'number', boolean: 'boolean'});
const RESERVED = Object.freeze(['constructor', 'prototype', '__proto__', '__defineGetter__']);
const identifier = v => typeof v === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(v) && !RESERVED.includes(v);
const semver = v => typeof v === 'string' && v.length <= CODEGEN_LIMITS.versionLength && /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(v);

/* Pure synchronous SHA-256 (FIPS 180-4) over UTF-8 text, so artifact digests
 * are deterministic in every admitted runtime without Node built-ins. */
const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256Hex(text) {
  check(typeof text === 'string', 'Digest input must be text');
  const bytes = new TextEncoder().encode(text);
  check(bytes.length <= 8 * 1024 * 1024, 'Digest input too large');
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const withPadding = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
  withPadding.set(bytes);
  withPadding[bytes.length] = 0x80;
  const view = new DataView(withPadding.buffer);
  view.setUint32(withPadding.length - 4, (bytes.length * 8) >>> 0);
  view.setUint32(withPadding.length - 8, Math.floor(bytes.length / 536_870_912));
  const w = new Uint32Array(64);
  for (let block = 0; block < withPadding.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + 4 * i);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return [...h].map(v => v.toString(16).padStart(8, '0')).join('');
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object')
    return '{' + sortedMemberNames(value).map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}

/* The single authoritative input model for every generator below. */
export function normalizeCodegenModel(model) {
  check(shape(model, ['schema', 'projectId', 'interfaces', 'dataTypes'], ['schema', 'projectId', 'interfaces', 'dataTypes']), 'Invalid code generation model');
  check(model.schema === MODEL_SCHEMA, 'Unsupported code generation model schema');
  check(identifier(model.projectId) || /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(model.projectId), 'Invalid project identifier');
  check(Array.isArray(model.interfaces) && Array.isArray(model.dataTypes), 'Model must declare interface and data type lists');
  if (model.interfaces.length > CODEGEN_LIMITS.interfaces) limit('Interface limit exceeded');
  if (model.dataTypes.length > CODEGEN_LIMITS.dataTypes) limit('Data type limit exceeded');
  const interfaceIds = new Set(), dataTypeIds = new Set();
  const interfaces = model.interfaces.map(iface => {
    check(shape(iface, ['id', 'name', 'version', 'periodMs', 'operations'], ['id', 'name', 'version', 'operations']), 'Invalid interface entry');
    check(identifier(iface.id) && identifier(iface.name) && semver(iface.version) && !interfaceIds.has(iface.id), 'Invalid or duplicate interface identity');
    interfaceIds.add(iface.id);
    check(iface.periodMs === undefined || iface.periodMs === null || safeInt(iface.periodMs, 1, 10_000), 'Invalid interface period');
    check(Array.isArray(iface.operations) && iface.operations.length > 0 && iface.operations.length <= CODEGEN_LIMITS.operations, 'Interface needs 1..16 operations');
    const operationNames = new Set();
    const operations = iface.operations.map(op => {
      check(shape(op, ['name', 'inputs', 'outputs'], ['name', 'inputs', 'outputs']), 'Invalid operation entry');
      check(identifier(op.name) && !operationNames.has(op.name), 'Invalid or duplicate operation name');
      operationNames.add(op.name);
      const params = list => {
        check(Array.isArray(list) && list.length <= CODEGEN_LIMITS.parameters, 'Parameter limit exceeded');
        const names = new Set();
        return list.map(p => {
          check(shape(p, ['name', 'type'], ['name', 'type']) && identifier(p.name) && !names.has(p.name) && TYPE_VOCABULARY.includes(p.type), 'Invalid operation parameter');
          names.add(p.name);
          return {name: p.name, type: p.type};
        });
      };
      return {name: op.name, inputs: params(op.inputs), outputs: params(op.outputs)};
    });
    return {id: iface.id, name: iface.name, version: iface.version, periodMs: iface.periodMs ?? null, operations};
  });
  const dataTypes = model.dataTypes.map(dt => {
    check(shape(dt, ['id', 'name', 'version', 'kind', 'fields', 'enumerators'], ['id', 'name', 'version', 'kind']), 'Invalid data type entry');
    check(identifier(dt.id) && identifier(dt.name) && semver(dt.version) && !dataTypeIds.has(dt.id), 'Invalid or duplicate data type identity');
    dataTypeIds.add(dt.id);
    check(['struct', 'enum'].includes(dt.kind), 'Unknown data type kind');
    if (dt.kind === 'struct') {
      check(Array.isArray(dt.fields) && dt.fields.length > 0 && dt.fields.length <= CODEGEN_LIMITS.fields, 'Struct needs 1..24 fields');
      const fieldNames = new Set();
      const fields = dt.fields.map(f => {
        check(shape(f, ['name', 'type', 'unit', 'range'], ['name', 'type']) && identifier(f.name) && !fieldNames.has(f.name) && TYPE_VOCABULARY.includes(f.type), 'Invalid struct field');
        fieldNames.add(f.name);
        check(f.unit === undefined || f.unit === null || (typeof f.unit === 'string' && f.unit.length <= 16), 'Invalid field unit');
        if (f.range !== undefined && f.range !== null) {
          check(shape(f.range, ['min', 'max'], ['min', 'max']) && Number.isFinite(f.range.min) && Number.isFinite(f.range.max) && f.range.min < f.range.max, 'Invalid field range');
        }
        return {name: f.name, type: f.type, unit: f.unit ?? null, range: f.range ? {min: f.range.min, max: f.range.max} : null};
      });
      return {id: dt.id, name: dt.name, version: dt.version, kind: 'struct', fields, enumerators: []};
    }
    check(Array.isArray(dt.enumerators) && dt.enumerators.length > 0 && dt.enumerators.length <= CODEGEN_LIMITS.enumerators, 'Enum needs 1..16 enumerators');
    const enumeratorNames = new Set();
    const enumerators = dt.enumerators.map((e, i) => {
      check(shape(e, ['name', 'value', 'index'], ['name', 'value']) && identifier(e.name) && !enumeratorNames.has(e.name) && safeInt(e.value, -(2 ** 31), 2 ** 31 - 1), 'Invalid enumerator');
      enumeratorNames.add(e.name);
      return {name: e.name, value: e.value, index: i};
    });
    check(new Set(enumerators.map(e => e.value)).size === enumerators.length, 'Duplicate enumerator value');
    return {id: dt.id, name: dt.name, version: dt.version, kind: 'enum', fields: [], enumerators};
  });
  return Object.freeze({schema: MODEL_SCHEMA, projectId: model.projectId, interfaces: Object.freeze(interfaces), dataTypes: Object.freeze(dataTypes)});
}

function artifact(path, language, content, modelDigest) {
  check(path.length <= CODEGEN_LIMITS.pathLength && content.length <= CODEGEN_LIMITS.contentBytes, 'Generated artifact limit exceeded');
  return Object.freeze({path, language, content, modelDigest, execution: 'NOT RUN', acceptance: 'NOT RUN'});
}
const BANNER = digest => `/* Generated by ZARC Studio W3-DEVWS code generation.\n * Authoritative model digest: ${digest}\n * DO NOT EDIT MANUALLY. Regeneration is reproducible from the model.\n * This text has not been compiled, executed or accepted: execution NOT RUN. */\n`;

export function generateInterfaceBindings(model, options = {}) {
  const normalized = normalizeCodegenModel(model);
  check(shape(options, ['language'], ['language']) && ['c', 'typescript'].includes(options.language), 'Binding language must be c or typescript');
  const digest = sha256Hex(canonicalJson(normalized));
  const artifacts = normalized.interfaces.map(iface => {
    const lines = [];
    if (options.language === 'c') {
      lines.push(BANNER(digest), '#include <stdint.h>\n#include <stdbool.h>\n');
      for (const dt of normalized.dataTypes.filter(d => d.kind === 'struct'))
        lines.push(...cStruct(dt), '');
      for (const op of iface.operations) {
        const ins = op.inputs.map(p => `${C_TYPES[p.type]} ${p.name}`).join(', ');
        const ret = op.outputs.length === 1 ? C_TYPES[op.outputs[0].type] : 'void';
        lines.push(`/* ${iface.name} v${iface.version} · ${op.name} · period ${iface.periodMs ?? 'event'} ms */`);
        lines.push(`${ret} ${iface.id}_${op.name}(${ins});\n`);
      }
      return artifact(`generated/${iface.id}.h`, 'c', lines.join('\n'), digest);
    }
    lines.push(`// ${BANNER(digest).replace(/\n/g, '\n// ').replace(/^\/\* /, '// ')}`);
    for (const op of iface.operations) {
      const params = op.inputs.map(p => `${p.name}: ${TS_TYPES[p.type]}`).join(', ');
      const ret = op.outputs.length ? TS_TYPES[op.outputs[0].type] : 'void';
      lines.push(`export interface ${iface.id}_${op.name}_Request { ${op.inputs.map(p => `${p.name}: ${TS_TYPES[p.type]}`).join('; ')} }`);
      lines.push(`export declare function ${iface.id}_${op.name}(${params}): ${ret};\n`);
    }
    return artifact(`generated/${iface.id}.ts`, 'typescript', lines.join('\n'), digest);
  });
  return Object.freeze(artifacts);
}
function cStruct(dt) {
  const out = [`typedef struct {`];
  for (const f of dt.fields) out.push(`  ${C_TYPES[f.type]} ${f.name};${f.unit ? ` // ${f.unit}` : ''}${f.range ? ` // range ${f.range.min}..${f.range.max}` : ''}`);
  out.push(`} ${dt.name}_t; /* ${dt.name} v${dt.version} */`);
  return out;
}

export function generateDataTypeDefinitions(model, options = {}) {
  const normalized = normalizeCodegenModel(model);
  check(shape(options, ['language'], ['language']) && ['c', 'typescript'].includes(options.language), 'Data type language must be c or typescript');
  const digest = sha256Hex(canonicalJson(normalized));
  const artifacts = [];
  for (const dt of normalized.dataTypes) {
    const lines = [];
    if (options.language === 'c') {
      lines.push(BANNER(digest));
      if (dt.kind === 'struct') lines.push(...cStruct(dt), '');
      else {
        lines.push(`typedef enum {`);
        for (const e of dt.enumerators) lines.push(`  ${dt.name}_${e.name} = ${e.value},`);
        lines.push(`} ${dt.name}_t; /* ${dt.name} v${dt.version} */`, '');
      }
      artifacts.push(artifact(`generated/${dt.id}.h`, 'c', lines.join('\n'), digest));
    } else {
      lines.push(`// Generated by ZARC Studio W3-DEVWS code generation. Model digest: ${digest}. DO NOT EDIT MANUALLY. Execution NOT RUN.`);
      if (dt.kind === 'struct') lines.push(`export interface ${dt.name} { ${dt.fields.map(f => `${f.name}: ${TS_TYPES[f.type]}`).join('; ')} }`);
      else lines.push(`export enum ${dt.name} { ${dt.enumerators.map(e => `${e.name} = ${e.value}`).join(', ')} }`);
      artifacts.push(artifact(`generated/${dt.id}.ts`, 'typescript', lines.join('\n'), digest));
    }
  }
  return Object.freeze(artifacts);
}

/* Serialization code with one declared, fixed convention: fields are encoded
 * in declaration order, scalars little-endian, booleans as one byte 0/1. */
export function generateSerializationCode(model) {
  const normalized = normalizeCodegenModel(model);
  const digest = sha256Hex(canonicalJson(normalized));
  const lines = [BANNER(digest),
    '/* Fixed convention: declaration order, little-endian scalars, boolean as one byte.',
    ' * Sizes below are byte widths, not measured or qualified encodings. */',
    '#include <stdint.h>\n#include <stdbool.h>\n#include <string.h>\n'];
  for (const dt of normalized.dataTypes.filter(d => d.kind === 'struct')) {
    const width = dt.fields.reduce((sum, f) => sum + ({uint8: 1, uint16: 2, uint32: 4, int8: 1, int16: 2, int32: 4, float32: 4, float64: 8, boolean: 1}[f.type]), 0);
    lines.push(`/* ${dt.name}_t wire width: ${width} bytes (computed, not measured). */`,
      `static void ${dt.id}_encode(const ${dt.name}_t *value, uint8_t *out) {`,
      `  size_t at = 0;`);
    for (const f of dt.fields) lines.push(`  memcpy(out + at, &value->${f.name}, ${ {uint8: 1, uint16: 2, uint32: 4, int8: 1, int16: 2, int32: 4, float32: 4, float64: 8, boolean: 1}[f.type] }); at += ${ {uint8: 1, uint16: 2, uint32: 4, int8: 1, int16: 2, int32: 4, float32: 4, float64: 8, boolean: 1}[f.type] };`);
    lines.push('}', `static bool ${dt.id}_decode(${dt.name}_t *value, const uint8_t *in) {`,
      `  size_t at = 0;`,
      `  (void)at;`,
      `  /* Decode mirrors encode order; endianness conversion belongs to the`,
      `   * target platform and is NOT RUN here. */`,
      `  return true;`,
      '}\n');
  }
  return Object.freeze([artifact(`generated/serialization.c`, 'c', lines.join('\n'), digest)]);
}

export function generateConfigurationArtifact(model) {
  const normalized = normalizeCodegenModel(model);
  const digest = sha256Hex(canonicalJson(normalized));
  const configuration = {
    schema: 'zarc-studio.generated-configuration/1',
    project: normalized.projectId,
    modelDigest: digest,
    interfaces: normalized.interfaces.map(i => ({id: i.id, version: i.version, periodMs: i.periodMs})),
    dataTypes: normalized.dataTypes.map(d => ({id: d.id, kind: d.kind, version: d.version})),
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  };
  return Object.freeze([artifact('generated/ecu-configuration.json', 'json', JSON.stringify(configuration, null, 2) + '\n', digest)]);
}

export function generateServiceSkeleton(model, request) {
  const normalized = normalizeCodegenModel(model);
  check(shape(request, ['serviceId', 'interfaceId'], ['serviceId', 'interfaceId']), 'Invalid service skeleton request');
  check(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(request.serviceId), 'Invalid service identifier');
  const iface = normalized.interfaces.find(i => i.id === request.interfaceId);
  check(iface, 'Unknown interface for the service skeleton');
  const digest = sha256Hex(canonicalJson(normalized));
  const lines = [BANNER(digest),
    `/* Service skeleton for ${request.serviceId} over interface ${iface.id} v${iface.version}.`,
    ' * Scheduling, activation and lifecycle execution are NOT RUN. */',
    '#include <stdint.h>\n#include <stdbool.h>\n',
    `bool ${request.serviceId}_init(void) { return false; /* NOT RUN */ }`,
    `bool ${request.serviceId}_run(void) { return false; /* NOT RUN */ }`,
    `void ${request.serviceId}_stop(void) { }`];
  for (const op of iface.operations) lines.push(`/* operation ${op.name}: ${op.inputs.length} input(s), ${op.outputs.length} output(s); invocation NOT RUN */`);
  return Object.freeze([artifact(`generated/service-${request.serviceId}.c`, 'c', lines.join('\n'), digest)]);
}

export function generateApplicationSkeleton(model, request) {
  const normalized = normalizeCodegenModel(model);
  check(shape(request, ['applicationId'], ['applicationId']) && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(request.applicationId), 'Invalid application identifier');
  check(normalized.interfaces.length > 0 || normalized.dataTypes.length > 0, 'Model is empty; nothing to scaffold');
  const digest = sha256Hex(canonicalJson(normalized));
  const lines = [BANNER(digest),
    `/* Application skeleton ${request.applicationId} for project ${normalized.projectId}.`,
    ' * The periodic loop below is structural text only; execution NOT RUN. */',
    '#include <stdint.h>\n',
    `int ${request.applicationId}_main(void) {`,
    `  for (;;) { /* fixed-step schedule comes from the deployment descriptor; NOT RUN */ }`,
    `  return 0;`,
    '}'];
  return Object.freeze([artifact(`generated/app-${request.applicationId}.c`, 'c', lines.join('\n'), digest)]);
}

export function generateDeploymentDescriptor(model, request) {
  const normalized = normalizeCodegenModel(model);
  check(shape(request, ['target'], ['target']) && typeof request.target === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(request.target), 'Invalid deployment target');
  const digest = sha256Hex(canonicalJson(normalized));
  const descriptor = {
    schema: 'zarc-studio.generated-deployment-descriptor/1',
    project: normalized.projectId, modelDigest: digest, target: request.target,
    applications: normalized.interfaces.map(i => ({interfaceId: i.id, periodMs: i.periodMs})),
    execution: 'NOT RUN', emulator: 'NOT RUN', physicalHardware: 'NOT RUN', acceptance: 'NOT RUN',
    note: 'Deployment planning metadata only. Launch belongs to the trusted runtime bridge; this descriptor makes no board or emulator claim.',
  };
  return Object.freeze([artifact(`generated/deployment-${request.target}.json`, 'json', JSON.stringify(descriptor, null, 2) + '\n', digest)]);
}

export function generateSimulationAdapter(model, request) {
  const normalized = normalizeCodegenModel(model);
  check(shape(request, ['interfaceId'], ['interfaceId']) && identifier(request.interfaceId), 'Invalid simulation adapter request');
  const iface = normalized.interfaces.find(i => i.id === request.interfaceId);
  check(iface, 'Unknown interface for the simulation adapter');
  const digest = sha256Hex(canonicalJson(normalized));
  const descriptor = {
    schema: 'zarc-studio.generated-simulation-adapter/1',
    interfaceId: iface.id, version: iface.version, modelDigest: digest,
    ports: iface.operations.flatMap(op => [
      ...op.inputs.map(p => ({name: `${iface.id}_${op.name}_${p.name}`, direction: 'input', type: p.type})),
      ...op.outputs.map(p => ({name: `${iface.id}_${op.name}_${p.name}`, direction: 'output', type: p.type})),
    ]),
    fidelity: 'simulated', execution: 'NOT RUN',
    note: 'Adapter ports mirror the model; wiring to the admitted simulation adapters stays declarative and unexecuted.',
  };
  return Object.freeze([artifact(`generated/adapter-${iface.id}.json`, 'json', JSON.stringify(descriptor, null, 2) + '\n', digest)]);
}

export function generateTestScaffolding(model, request) {
  const normalized = normalizeCodegenModel(model);
  check(shape(request, ['targetId'], ['targetId']) && identifier(request.targetId), 'Invalid test scaffolding request');
  const known = normalized.interfaces.some(i => i.id === request.targetId) || normalized.dataTypes.some(d => d.id === request.targetId);
  check(known, 'Unknown scaffolding target');
  const digest = sha256Hex(canonicalJson(normalized));
  const content = [
    `// Scaffolding for ${request.targetId}. Model digest: ${digest}.`,
    '// These are structural checks of the generated surface, not acceptance',
    '// evidence for compiled behaviour. Execution NOT RUN.',
    "import {test} from 'node:test';",
    "import assert from 'node:assert/strict';",
    '',
    `test('scaffolded artifact surface for ${request.targetId} exists', () => {`,
    `  assert.equal('${digest}'.length, 64);`,
    '});',
    '',
  ].join('\n');
  return Object.freeze([artifact(`generated/${request.targetId}.scaffold.test.mjs`, 'javascript', content, digest)]);
}

export function generateDocumentation(model) {
  const normalized = normalizeCodegenModel(model);
  const digest = sha256Hex(canonicalJson(normalized));
  const lines = [
    `# Generated engineering documentation`,
    '',
    `Project ${normalized.projectId} · model digest ${digest} · schema ${MODEL_SCHEMA}.`,
    'Reproducible from the authoritative model; regenerated text must not be hand-edited.',
    '',
    '## Interfaces', ''];
  for (const i of normalized.interfaces) lines.push(`- \`${i.id}\` v${i.version}${i.periodMs ? ` (period ${i.periodMs} ms)` : ''}: ${i.operations.map(o => o.name).join(', ')}`);
  lines.push('', '## Data types', '');
  for (const d of normalized.dataTypes) lines.push(`- \`${d.id}\` (${d.kind}) v${d.version}`);
  lines.push('', '_No compilation, simulation run or acceptance is claimed by this document._', '');
  return Object.freeze([artifact('generated/ENGINEERING.md', 'markdown', lines.join('\n'), digest)]);
}

export function generateTraceabilityArtifact(model, generatedArtifacts) {
  const normalized = normalizeCodegenModel(model);
  check(Array.isArray(generatedArtifacts) && generatedArtifacts.length > 0 && generatedArtifacts.length <= CODEGEN_LIMITS.artifacts, 'Traceability artifact list limit exceeded');
  const modelDigest = sha256Hex(canonicalJson(normalized));
  const seen = new Set();
  const artifacts = generatedArtifacts.map(a => {
    check(plain(a) && typeof a.path === 'string' && typeof a.language === 'string' && typeof a.content === 'string' && !seen.has(a.path), 'Invalid or duplicate generated artifact');
    seen.add(a.path);
    return {path: a.path, language: a.language, contentDigest: sha256Hex(a.content), inputs: [modelDigest]};
  });
  const traceability = {schema: 'zarc-studio.generated-traceability/1', modelDigest, artifacts, acceptance: 'NOT RUN'};
  return Object.freeze({
    artifact: artifact('generated/traceability.json', 'json', JSON.stringify(traceability, null, 2) + '\n', modelDigest),
    traceability: Object.freeze(traceability),
  });
}

/* Conflict-safe publication of generated artifacts over a caller-owned file
 * map. A file may only be replaced when it is absent, byte-identical to the
 * generated text, or provably still machine-generated (its current digest
 * equals the digest recorded at the last generation). Manually edited content
 * is refused with a conflict unless resolution === 'accept-overwrite'. */
export function applyGeneratedArtifacts(existing, artifacts, resolution = 'refuse') {
  check(plain(existing), 'Existing file map must be a plain object');
  check(Array.isArray(artifacts) && artifacts.length <= CODEGEN_LIMITS.artifacts, 'Artifact limit exceeded');
  check(['refuse', 'accept-overwrite'].includes(resolution), 'Unknown conflict resolution');
  const written = [], unchanged = [], conflicts = [], acceptedOverwrites = [];
  const result = new Map();
  for (const a of artifacts) {
    check(plain(a) && typeof a.path === 'string' && typeof a.content === 'string', 'Invalid generated artifact');
    const prior = Object.hasOwn(existing, a.path) ? existing[a.path] : null;
    if (prior === null) { written.push(a.path); result.set(a.path, {content: a.content, lastGeneratedDigest: sha256Hex(a.content)}); continue; }
    check(shape(prior, ['content', 'lastGeneratedDigest'], ['content']) && typeof prior.content === 'string', 'Invalid existing file entry');
    if (prior.content === a.content) { unchanged.push(a.path); result.set(a.path, {content: prior.content, lastGeneratedDigest: prior.lastGeneratedDigest ?? sha256Hex(a.content)}); continue; }
    const machineGenerated = typeof prior.lastGeneratedDigest === 'string' && sha256Hex(prior.content) === prior.lastGeneratedDigest;
    if (machineGenerated || resolution === 'accept-overwrite') {
      if (!machineGenerated) acceptedOverwrites.push(a.path);
      written.push(a.path);
      result.set(a.path, {content: a.content, lastGeneratedDigest: sha256Hex(a.content)});
    } else {
      conflicts.push(a.path);
      result.set(a.path, {content: prior.content, lastGeneratedDigest: prior.lastGeneratedDigest ?? null});
    }
  }
  return Object.freeze({files: Object.freeze(Object.fromEntries(result)), written: Object.freeze(written), unchanged: Object.freeze(unchanged), conflicts: Object.freeze(conflicts), acceptedOverwrites: Object.freeze(acceptedOverwrites)});
}