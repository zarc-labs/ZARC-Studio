/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  CODEGEN_LIMITS, MODEL_SCHEMA, TYPE_VOCABULARY, sha256Hex, normalizeCodegenModel,
  generateInterfaceBindings, generateDataTypeDefinitions, generateSerializationCode,
  generateConfigurationArtifact, generateServiceSkeleton, generateApplicationSkeleton,
  generateDeploymentDescriptor, generateSimulationAdapter, generateTestScaffolding,
  generateDocumentation, generateTraceabilityArtifact, applyGeneratedArtifacts,
} from '../lab/w3-devws-codegen.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);
const model = () => normalizeCodegenModel({
  schema: MODEL_SCHEMA, projectId: 'w3-demo',
  interfaces: [{id: 'speed_iface', name: 'SpeedInterface', version: '1.0.0', periodMs: 10,
    operations: [{name: 'read', inputs: [{name: 'sensorId', type: 'uint8'}], outputs: [{name: 'mps', type: 'float32'}]}]}],
  dataTypes: [
    {id: 'speed_t', name: 'Speed', version: '1.2.0', kind: 'struct', fields: [{name: 'mps', type: 'float32', unit: 'm/s', range: {min: 0, max: 70}}]},
    {id: 'gear_t', name: 'Gear', version: '1.0.0', kind: 'enum', enumerators: [{name: 'PARK', value: 0}, {name: 'DRIVE', value: 1}]},
  ],
});

test('pure SHA-256 matches the FIPS 180-4 test vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  assert.equal(sha256Hex('x'.repeat(1000)).length, 64);
  throws(() => sha256Hex(42));
});

test('the authoritative model validates strictly and is idempotent', () => {
  const m = model();
  assert.equal(m.schema, MODEL_SCHEMA);
  assert.equal(normalizeCodegenModel(m).interfaces.length, 1); // re-normalization is stable
  throws(() => normalizeCodegenModel({schema: 2, projectId: 'x', interfaces: [], dataTypes: []}));
  throws(() => normalizeCodegenModel({schema: 1, projectId: 'x', interfaces: [{id: 'i', name: 'I', version: '1.0.0', operations: [{name: 'op', inputs: [], outputs: [{name: 'o', type: 'string'}]}]}], dataTypes: []}));
  throws(() => normalizeCodegenModel({schema: 1, projectId: '__proto__', interfaces: [], dataTypes: []}));
  throws(() => normalizeCodegenModel({schema: 1, projectId: 'x', interfaces: [{id: 'dup', name: 'D', version: '1.0.0', operations: [{name: 'op', inputs: [], outputs: []}]}, {id: 'dup', name: 'D2', version: '1.0.0', operations: [{name: 'op', inputs: [], outputs: []}]}], dataTypes: []}));
  throws(() => normalizeCodegenModel({schema: 1, projectId: 'x', interfaces: [], dataTypes: [{id: 'e', name: 'E', version: '1.0.0', kind: 'enum', enumerators: [{name: 'A', value: 0}, {name: 'B', value: 0}]}]}));
});

test('interface bindings are reproducible, digested and never executed', () => {
  const m = model();
  const c = generateInterfaceBindings(m, {language: 'c'});
  assert.equal(c.length, 1);
  assert.equal(c[0].path, 'generated/speed_iface.h');
  assert.match(c[0].content, /float32|float/);
  assert.match(c[0].content, /speed_iface_read\(/);
  assert.equal(c[0].execution, 'NOT RUN');
  assert.equal(c[0].acceptance, 'NOT RUN');
  assert.match(c[0].modelDigest, /^[a-f0-9]{64}$/);
  const other = normalizeCodegenModel({schema: 1, projectId: 'w3-demo', interfaces: model().interfaces, dataTypes: []});
  assert.notEqual(generateInterfaceBindings(other, {language: 'c'})[0].modelDigest, c[0].modelDigest);
  const again = generateInterfaceBindings(m, {language: 'c'});
  assert.deepEqual(again, c); // byte-identical regeneration
  const ts = generateInterfaceBindings(m, {language: 'typescript'});
  assert.equal(ts[0].path, 'generated/speed_iface.ts');
  assert.match(ts[0].content, /export declare function speed_iface_read/);
  throws(() => generateInterfaceBindings(m, {language: 'python'}));
});

test('data-type definitions cover structs and enums in both languages', () => {
  const m = model();
  const c = generateDataTypeDefinitions(m, {language: 'c'});
  assert.deepEqual(c.map(a => a.path), ['generated/speed_t.h', 'generated/gear_t.h']);
  assert.match(c[0].content, /typedef struct/);
  assert.match(c[0].content, /float mps;/);
  assert.match(c[1].content, /SPEED?|Gear_PARK|Gear_DRIVE/);
  const ts = generateDataTypeDefinitions(m, {language: 'typescript'});
  assert.match(ts[0].content, /export interface Speed/);
  assert.match(ts[1].content, /export enum Gear/);
});

test('serialization code declares one fixed convention', () => {
  const [serde] = generateSerializationCode(model());
  assert.equal(serde.path, 'generated/serialization.c');
  assert.match(serde.content, /little-endian/);
  assert.match(serde.content, /speed_t_encode/);
  assert.match(serde.content, /wire width: 4 bytes \(computed, not measured\)/);
  assert.equal(serde.execution, 'NOT RUN');
});

test('serialization decode is a real per-field memcpy mirror, not an inert stub', () => {
  const m = normalizeCodegenModel({
    schema: MODEL_SCHEMA, projectId: 'w3-serde',
    interfaces: [{id: 'i', name: 'I', version: '1.0.0', operations: [{name: 'op', inputs: [], outputs: []}]}],
    dataTypes: [{id: 'pair_t', name: 'Pair', version: '1.0.0', kind: 'struct',
      fields: [{name: 'lo', type: 'uint8'}, {name: 'hi', type: 'float64'}, {name: 'flag', type: 'boolean'}]}],
  });
  const [serde] = generateSerializationCode(m);
  const decode = serde.content.split('static bool pair_t_decode(')[1] ?? '';
  assert.ok(decode, 'generated serialization must declare a decode for each struct');
  // Each field materialises in its own memcpy at its type's width, in declaration order.
  const expected = ['memcpy(&value->lo, in + at, 1);', 'memcpy(&value->hi, in + at, 8);', 'memcpy(&value->flag, in + at, 1);'];
  let cursor = 0;
  for (const needle of expected) {
    const at = decode.indexOf(needle, cursor);
    assert.ok(at >= 0, `decode missing ${needle}`);
    cursor = at;
  }
  // An inert stub never touches the cursor or the destination fields.
  assert.ok(!decode.includes('(void)at;'), 'decode still discards its cursor (inert stub)');
  assert.equal(decode.split('memcpy(').length - 1, expected.length, 'decode must emit exactly one memcpy per field');
});

test('configuration, service, application, deployment and adapter artifacts', () => {
  const m = model();
  const [config] = generateConfigurationArtifact(m);
  const parsed = JSON.parse(config.content);
  assert.equal(parsed.schema, 'zarc-studio.generated-configuration/1');
  assert.equal(parsed.execution, 'NOT RUN');
  assert.deepEqual(parsed.interfaces.map(i => i.id), ['speed_iface']);
  const [service] = generateServiceSkeleton(m, {serviceId: 'speed_service', interfaceId: 'speed_iface'});
  assert.equal(service.path, 'generated/service-speed_service.c');
  assert.match(service.content, /speed_service_init/);
  throws(() => generateServiceSkeleton(m, {serviceId: 'x', interfaceId: 'ghost'}));
  const [app] = generateApplicationSkeleton(m, {applicationId: 'demo_app'});
  assert.match(app.content, /demo_app_main/);
  const [deployment] = generateDeploymentDescriptor(m, {target: 'qemu-cortex-m3'});
  const dep = JSON.parse(deployment.content);
  assert.equal(dep.execution, 'NOT RUN');
  assert.equal(dep.physicalHardware, 'NOT RUN');
  throws(() => generateDeploymentDescriptor(m, {target: 'My Board!'}));
  const [adapter] = generateSimulationAdapter(m, {interfaceId: 'speed_iface'});
  const ad = JSON.parse(adapter.content);
  assert.equal(ad.fidelity, 'simulated');
  assert.deepEqual(ad.ports.map(p => p.name), ['speed_iface_read_sensorId', 'speed_iface_read_mps']);
});

test('test scaffolding and documentation stay honest about NOT RUN status', () => {
  const m = model();
  const [scaffold] = generateTestScaffolding(m, {targetId: 'speed_t'});
  assert.match(scaffold.content, /node:test/);
  assert.match(scaffold.content, /not acceptance/);
  throws(() => generateTestScaffolding(m, {targetId: 'ghost'}));
  const [docs] = generateDocumentation(m);
  assert.equal(docs.path, 'generated/ENGINEERING.md');
  assert.match(docs.content, /speed_iface/);
  assert.match(docs.content, /No compilation, simulation run or acceptance is claimed/);
});

test('traceability artifacts bind every generated file to the model digest', () => {
  const m = model();
  const generated = [...generateInterfaceBindings(m, {language: 'c'}), ...generateDataTypeDefinitions(m, {language: 'c'}), generateConfigurationArtifact(m)[0]];
  const {artifact, traceability} = generateTraceabilityArtifact(m, generated);
  assert.equal(traceability.modelDigest, generated[0].modelDigest);
  assert.equal(traceability.artifacts.length, 4);
  for (const a of traceability.artifacts) {
    assert.deepEqual(a.inputs, [traceability.modelDigest]);
    assert.equal(a.contentDigest, sha256Hex(generated.find(g => g.path === a.path).content));
  }
  throws(() => generateTraceabilityArtifact(m, []));
});

test('generated publication refuses manual content without explicit resolution', () => {
  const m = model();
  const generated = [...generateInterfaceBindings(m, {language: 'c'}), generateConfigurationArtifact(m)[0]];
  const empty = applyGeneratedArtifacts({}, generated);
  assert.equal(empty.written.length, 2);
  assert.equal(empty.conflicts.length, 0);
  // identical content is a no-op
  const same = applyGeneratedArtifacts(Object.fromEntries(generated.map(a => [a.path, {content: a.content, lastGeneratedDigest: sha256Hex(a.content)}])), generated);
  assert.equal(same.unchanged.length, 2);
  // untouched machine-generated content may be replaced when the model changes
  const staleGenerated = generated[0].content.replace('speed_iface_read', 'speed_iface_read_old');
  const drifted = applyGeneratedArtifacts({'generated/speed_iface.h': {content: staleGenerated, lastGeneratedDigest: sha256Hex(staleGenerated)}}, generated);
  assert.deepEqual([...drifted.written], ['generated/speed_iface.h', 'generated/ecu-configuration.json']);
  assert.equal(drifted.conflicts.length, 0);
  // manual content is refused
  const manual = {'generated/speed_iface.h': {content: '// hand maintained', lastGeneratedDigest: null}};
  const refused = applyGeneratedArtifacts(manual, generated);
  assert.deepEqual([...refused.conflicts], ['generated/speed_iface.h']);
  assert.equal(refused.files['generated/speed_iface.h'].content, '// hand maintained');
  // explicit resolution overwrites and records the accepted overwrite
  const accepted = applyGeneratedArtifacts(manual, generated, 'accept-overwrite');
  assert.deepEqual([...accepted.acceptedOverwrites], ['generated/speed_iface.h']);
  assert.equal(accepted.conflicts.length, 0);
  throws(() => applyGeneratedArtifacts({}, generated, 'force'));
});

test('generator limits are enforced', () => {
  const interfaces = Array.from({length: CODEGEN_LIMITS.interfaces + 1}, (_, i) =>
    ({id: `iface_${i}`, name: `Iface${i}`, version: '1.0.0', operations: [{name: 'op', inputs: [], outputs: []}]}));
  throws(() => normalizeCodegenModel({schema: 1, projectId: 'x', interfaces, dataTypes: []}), 'limit-exceeded');
});