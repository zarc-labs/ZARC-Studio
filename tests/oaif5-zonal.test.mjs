// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// The zonal surface is only honest while its vocabulary is the released one and its
// refusals fire. Every expected value here is read from the vendored OAIF bytes, so
// the suite fails when Studio drifts from the release rather than when the release
// changes a word Studio happens to have cached.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  ZONAL_SCHEMA, SDV_CLASS_AUTHORITY, SUBSTRATE_AXES, CHANGE_VOCABULARY,
  zonalVocabulary, placementLaw, canonicalKey, classifyEvolution, admitDeployment, assertClaim, timingClasses,
} from '../studio/oaif5-zonal.mjs';
import {OAIF_AUTHORITY} from '../studio/oaif5-authority.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendored = (relative) => JSON.parse(readFileSync(join(ROOT, 'examples/oaif-5.0.0', relative), 'utf8'));

const zone = (name, over = {}) => ({
  name,
  assumption: 'the operator owns this substrate end to end',
  profiles: ['distributed', 'secure'],
  facets: {
    distribution: {scope: 'vehicle', connectivity: 'intermittent', discovery: 'dynamic', partition: 'local_fallback'},
    compute: {devices: ['cpu', 'gpu'], transfer: 'shared', synchronization: 'fence', lifetime: 'owner_retained', max_inflight: 2, fallback: 'refuse'},
    trust: {identity: 'mutual', policy_ref: 'example-policy:review-only', integrity: true, confidentiality: true, audit: true, revocation: 'required'},
    delivery: {reliability: 'reliable', ordering: 'per_source', queue_depth: 8, history: 1, overflow: 'drop_oldest', deduplication: 'none'},
    timing: {class: 'soft', clock: 'monotonic', deadline_ns: 2000000, freshness_ns: 1000000, jitter_ns: 100000, on_miss: 'discard'},
  },
  ...over,
});

test('the projected vocabularies are the released ones, not a Studio list', () => {
  const profiles = vendored('schemas/profiles.json');
  const schema = vendored('schemas/interface.schema.json');
  const vocabulary = zonalVocabulary();
  assert.equal(vocabulary.profiles.length, 19, 'the release declares 19 profiles');
  assert.deepEqual(vocabulary.profiles, Object.keys(profiles.profiles));
  assert.deepEqual(vocabulary.profiles, OAIF_AUTHORITY.profiles);
  assert.equal(vocabulary.element_types.length, 15, 'the release declares 15 tensor element types');
  assert.deepEqual(vocabulary.element_types, schema.$defs.namedType.oneOf.find((row) => row.properties.element).properties.element.enum);
  assert.deepEqual(vocabulary.distribution_scopes, schema.$defs.facets.properties.distribution.properties.scope.enum);
  assert.deepEqual(vocabulary.compute_devices, schema.$defs.facets.properties.compute.properties.devices.items.enum);
  assert.deepEqual(vocabulary.member_kinds, [...new Set(schema.$defs.member.oneOf.map((row) => row.properties.kind.const))]);
  assert.deepEqual(vocabulary.facet_keys, Object.keys(schema.$defs.facets.properties).sort());
  assert.deepEqual(timingClasses(), schema.$defs.facets.properties.timing.properties.class.enum);
  assert.deepEqual(Object.keys(vocabulary.profile_obligations).sort(), Object.keys(profiles.profiles).sort());
  assert.equal(vocabulary.profile_obligations.safety.critical_path, true);
  assert.deepEqual(vocabulary.profile_obligations.stateful.conflicts_with, ['stateless']);
  /* The quiet failure this guards: a projection that reads as a vocabulary but holds
     nothing would let every placement below be admitted over an empty set. */
  for (const [name, row] of Object.entries(vocabulary)) {
    assert.ok(Array.isArray(row) ? row.length > 0 : Object.keys(row).length > 0, name + ': the projection is empty');
  }
});

test('the placement law is the seven clauses with their released enforcement classes', () => {
  const enforcement = vendored('governance/enforcement.json');
  const law = placementLaw();
  assert.deepEqual(law.map((row) => row.clause), ['OAIF2-083', 'OAIF2-084', 'OAIF2-085', 'OAIF2-086', 'OAIF2-087', 'OAIF2-088', 'OAIF2-089']);
  for (const row of law) {
    assert.equal(row.enforcement, enforcement[row.clause], row.clause + ': the enforcement class is not the released one');
    assert.ok(row.text.length > 80, row.clause + ': no clause text');
    assert.ok(row.studio_check.length > 20, row.clause + ': no stated Studio check');
    assert.equal(row.reference_machine_enforced, row.enforcement === 'SEMANTIC' || row.enforcement === 'CHECKER');
  }
  /* Four of the seven are EXTERNAL or MANUAL upstream: Studio is describing a law the
     reference tool does not machine-check, which the report has to keep saying. */
  assert.deepEqual(law.filter((row) => row.enforcement === 'EXTERNAL').map((row) => row.clause), ['OAIF2-085', 'OAIF2-086', 'OAIF2-087']);
  assert.deepEqual(law.filter((row) => row.enforcement === 'MANUAL').map((row) => row.clause), ['OAIF2-088']);
});

test('the 29 SDV classes stay unenumerated: Studio invents none', () => {
  assert.equal(SDV_CLASS_AUTHORITY.claimed_count, 29);
  assert.equal(SDV_CLASS_AUTHORITY.carried_in_release_bytes, 0);
  assert.equal(SDV_CLASS_AUTHORITY.status, 'ABSENT_FROM_RELEASE_BYTES');
  assert.equal(SDV_CLASS_AUTHORITY.enforcement, vendored('governance/enforcement.json')['OAIF2-085']);
  const text = readFileSync(join(ROOT, 'examples/oaif-5.0.0/specification/core.md'), 'utf8');
  assert.match(text, /Each of the 29 software-defined-vehicle architecture classes/);
  /* A negative-existence proof over the whole vendored tree: if any released file
     enumerates the classes, this leg fails and Studio may project them. */
  const index = vendored('index.json');
  const found = index.files.filter((row) => row.originPath.endsWith('.json'))
    .filter((row) => /"architecture_classes"|"sdv_classes"|"placement_classes"/.test(readFileSync(join(ROOT, 'examples/oaif-5.0.0', row.originPath), 'utf8')));
  assert.deepEqual(found.map((row) => row.originPath), [], 'the release enumerates the classes after all; re-measure this leg');
  assert.equal(Object.keys(OAIF_AUTHORITY.profile_obligations).length, 19, 'profiles are not classes; none may be relabelled');
});

const facetsOf = (name) => structuredClone(zone(name).facets);

test('a deployment over the real vocabulary is admitted and reports its zones', () => {
  const report = admitDeployment({
    name: 'described-only',
    components: [zone('ecu'), zone('perception-stack', {
      host: 'ecu',
      profiles: ['accelerated', 'ai', 'distributed', 'secure'],
      facets: {...facetsOf('perception-stack'),
        ai: {model_format: 'ONNX', model_ref: 'synthetic:model-not-supplied', model_version: '1.0.0', artifact_sha256: '0'.repeat(64), intended_use: 'offline demonstration only', uncertainty: 'a score is not correctness', fallback: 'return unavailable'},
        resource: {max_payload_bytes: 1048576, max_memory_bytes: 16777216, max_concurrency: 2, allocation: 'bounded'}},
    })],
  });
  assert.equal(report.result, 'ADMITTED', JSON.stringify(report.refusals));
  assert.equal(report.schema, ZONAL_SCHEMA);
  assert.equal(report.components, 2);
  assert.deepEqual(report.zones, ['vehicle']);
  assert.deepEqual(report.substrates, ['cpu', 'gpu']);
  assert.deepEqual(report.profiles_used, ['accelerated', 'ai', 'distributed', 'secure']);
  assert.deepEqual(report.external_reach, []);
  assert.deepEqual(report.reservations, []);
  assert.equal(report.coverage.supported, false);
  assert.equal(report.coverage.exercised, false);
  assert.equal(report.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(report.qualification, 'NOT_RUN');
  assert.deepEqual(report.substrate_axes, SUBSTRATE_AXES);
  assert.deepEqual(report.canonical_keys, [
    {component: 'ecu', key: canonicalKey(['distributed', 'secure'])},
    {component: 'perception-stack', key: canonicalKey(['accelerated', 'ai', 'distributed', 'secure'])},
  ]);
});

test('every refusal the clauses state actually fires', () => {
  const cases = [
    ['an empty deployment describes nothing', {name: 'none', components: []}, 'OAIF2-086'],
    ['component names must be unique', {components: [zone('a'), zone('a')]}, 'OAIF2-086'],
    ['self-nesting is refused', {components: [zone('a', {host: 'a'})]}, 'OAIF2-086'],
    ['the placement relation is not a strict order', {components: [zone('a', {host: 'b'}), zone('b', {host: 'a'})]}, 'OAIF2-085'],
    ['a class is not admitted without its assumption', {components: [zone('a', {assumption: ''})]}, 'OAIF2-085'],
    ['an undeclared profile is refused', {components: [zone('a', {profiles: ['zonal']})]}, 'OAIF2-084'],
    ['a required facet cannot be omitted', {components: [zone('a', {profiles: ['safety'], facets: (() => {const f = facetsOf('a'); delete f.safety; return f;})()})]}, 'OAIF2-083'],
    ['a facet the schema does not admit is an invented core field', {components: [zone('a', {facets: {...zone('a').facets, deployment_zone: {scope: 'vehicle'}}})]}, 'OAIF2-083'],
    ['a conflicting profile pair is refused', {components: [zone('a', {profiles: ['stateful', 'stateless'], facets: {...zone('a').facets, state: {mode: 'stateful'}}})]}, 'OAIF2-084'],
    ['a state profile binds the declared mode', {components: [zone('a', {profiles: ['stateless'], facets: {...zone('a').facets, state: {mode: 'stateful'}}})]}, 'OAIF2-083'],
    ['the host must hold the guest scope', {components: [zone('host'), zone('guest', {host: 'host', facets: {...zone('guest').facets, distribution: {...zone('guest').facets.distribution, scope: 'cloud'}}})]}, 'OAIF2-086'],
    ['the host must hold the guest devices', {components: [zone('host'), zone('guest', {host: 'host', facets: {...zone('guest').facets, compute: {...zone('guest').facets.compute, devices: ['npu']}}})]}, 'OAIF2-086'],
    ['an undeclared device is refused', {components: [zone('a', {facets: {...zone('a').facets, compute: {...zone('a').facets.compute, devices: ['tensor-core']}}})]}, 'OAIF2-086'],
    ['a stricter ceiling needs a stated reservation', {components: [zone('host', {facets: {...zone('host').facets, timing: {...zone('host').facets.timing, class: 'soft'}}}), zone('guest', {host: 'host', facets: {...zone('guest').facets, timing: {...zone('guest').facets.timing, class: 'hard'}}})]}, 'OAIF2-087'],
    ['a volatile store MUST NOT promise restore recovery', {components: [zone('a', {store: {kind: 'volatile', recovery: 'restore'}})]}, 'OAIF2-083'],
    ['a durable store MUST name its recovery class', {components: [zone('a', {store: {kind: 'durable'}})]}, 'OAIF2-083'],
    ['a bounded block declares a positive queue depth', {components: [zone('a', {facets: {...zone('a').facets, delivery: {...zone('a').facets.delivery, queue_depth: 0}}})]}, 'OAIF2-083'],
    ['a dependency reaches an undeclared component', {components: [zone('a', {depends_on: ['ghost']})]}, 'OAIF2-083'],
    ['a cyclic dependency graph MUST be refused', {components: [zone('a', {depends_on: ['b']}), zone('b', {depends_on: ['a']})]}, 'OAIF2-083'],
    ['a disconnected vehicle holds no external component', {
      components: [
        zone('car', {facets: {...zone('car').facets, distribution: {...zone('car').facets.distribution, connectivity: 'offline'}}}),
        zone('cloud-service', {ownership: 'external'}),
      ],
    }, 'OAIF2-088'],
  ];
  for (const [label, deployment, clause] of cases) {
    const report = admitDeployment(deployment);
    assert.equal(report.result, 'REFUSED', label + ': the deployment was admitted anyway');
    const hit = report.refusals.filter((row) => row.clause === clause);
    assert.ok(hit.length, label + ': no refusal cites ' + clause + ' — got ' + JSON.stringify(report.refusals));
    assert.ok(hit.every((row) => row.detail.length > 12), label + ': a refusal cites its clause and names nothing');
  }
});

test('external ownership is reported with the components it reaches through', () => {
  const report = admitDeployment({
    components: [
      zone('ecu'),
      zone('stack', {host: 'ecu'}),
      zone('vendor-cloud', {ownership: 'external', host: 'stack', profiles: ['cloud', 'distributed', 'secure', 'stateless'],
        facets: {...zone('vendor-cloud').facets, state: {mode: 'stateless'}, distribution: {...zone('vendor-cloud').facets.distribution, scope: 'vehicle'}}}),
    ],
  });
  assert.equal(report.result, 'ADMITTED', JSON.stringify(report.refusals));
  assert.deepEqual(report.external_reach, [{component: 'vendor-cloud', reaches_through: ['stack', 'ecu']}]);
});

test('a reservation is recorded when it makes the placement legal rather than silent', () => {
  const host = zone('host', {facets: {...zone('host').facets, compute: {devices: ['cpu', 'gpu', 'npu'], transfer: 'shared', synchronization: 'fence', lifetime: 'owner_retained', max_inflight: 2, fallback: 'refuse'}}});
  const guest = zone('guest', {
    host: 'host',
    facets: {...zone('guest').facets, compute: {...zone('guest').facets.compute, devices: ['gpu', 'npu']}, timing: {...zone('guest').facets.timing, class: 'hard'}},
    reservation: 'the host publishes a fence per transfer; the reservation is bounded by that fence',
  });
  const report = admitDeployment({components: [host, guest]});
  assert.equal(report.result, 'ADMITTED', JSON.stringify(report.refusals));
  assert.equal(report.reservations.length, 1);
  assert.deepEqual(report.reservations[0], {
    component: 'guest', host: 'host', ceiling: 'hard', host_ceiling: 'soft', reservation: guest.reservation,
  });
});

test('evolution is classified from the closed vocabulary and never as compatibility', () => {
  const base = {id: 'org.example.zone', profiles: ['ai', 'distributed', 'secure']};
  const wider = {id: 'org.example.zone', profiles: ['ai', 'cloud', 'distributed', 'secure']};
  const narrower = {id: 'org.example.zone', profiles: ['ai', 'secure']};
  assert.equal(classifyEvolution(base, wider).change, 'profile_added');
  assert.deepEqual(classifyEvolution(base, base).change, 'profile_unchanged');
  const both = classifyEvolution(base, {id: 'org.example.zone', profiles: ['cloud', 'distributed', 'secure']});
  assert.equal(both.change, 'profile_removed', 'subtraction MUST outrank addition');
  assert.deepEqual(both.removed, ['ai']);
  assert.deepEqual(both.added, ['cloud']);
  assert.deepEqual(both.vocabulary, [...CHANGE_VOCABULARY]);
  for (const row of [classifyEvolution(base, wider), both, classifyEvolution(base, base)]) {
    assert.equal(row.compatibility, 'NOT_REPORTED');
    assert.equal(row.consumer_cutover, 'NOT_AUTHORIZED');
  }
  const foreign = classifyEvolution(base, {id: 'org.example.other', profiles: ['ai', 'distributed', 'secure']});
  assert.equal(foreign.result, 'REFUSED');
  assert.match(foreign.detail, /different interfaces/);
  assert.throws(() => canonicalKey(['distributed', 'distributed']), /duplicate/);
  assert.throws(() => canonicalKey(['zonal']), /undeclared profile/);
});

test('a described architecture is never reported as supported or exercised', () => {
  const report = admitDeployment({components: [zone('ecu')]});
  assert.equal(report.coverage.claim, 'DESCRIBED_ARCHITECTURE_ONLY');
  assert.equal(report.coverage.clause, 'OAIF2-088');
  assert.equal(report.coverage.exercised, false);
  assert.match(report.coverage.limit, /nothing here ran on a vehicle/);
  for (const claim of ['supported', 'exercised', 'qualified', 'certified', 'production', 'admitted_platform']) {
    assert.throws(() => assertClaim(report, claim), new RegExp('OAIF2-088.*MUST NOT be reported as a ' + claim));
  }
  assert.deepEqual(assertClaim(report, 'described-architecture'), {
    claim: 'described-architecture', permitted: true, clause: 'OAIF2-088', coverage: 'DESCRIBED_ARCHITECTURE_ONLY',
  });
  assert.throws(() => assertClaim({...report, coverage: {...report.coverage, exercised: true}}, 'described-architecture'),
    /stopped stating that nothing was exercised/);
  const refused = admitDeployment({components: []});
  assert.equal(refused.coverage, undefined, 'a refused deployment states no coverage claim at all');
  assert.equal(refused.result, 'REFUSED');
});
