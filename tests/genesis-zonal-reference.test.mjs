// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// Structural contract of the editable Genesis zonal reference vehicle produced by
// lab/project.mjs createGenesisProject().
//
// Every expectation below is derived, not copied: the five zone identities come from the capture
// grammar's own role table (studio/runtime-observations exports GENESIS_CAPTURE_ROLES), the baseline
// service inventory comes from lab/project.mjs createProject() for the same kind/architecture pair,
// the admitted-key list and byte cap come from the module's own exported declarations, and the
// referential checks walk the produced document against itself. Nothing here re-asserts a literal
// that only exists in the producer, so a producer that stops producing the reference fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGenesisProject, createProject, serializeProject, parseProject,
  exportArchitectureSnapshot, parseArchitectureSnapshot, stageArchitectureRestore,
  MAX_PROJECT_BYTES, PROJECT_CONFIGURATION_FIELDS,
} from '../lab/project.mjs';
import {GENESIS_CAPTURE_ROLES} from '../studio/runtime-observation.mjs';

const ZONE_ROLES = GENESIS_CAPTURE_ROLES;

/* The reference, produced fresh per call so no test can leak state into another. */
function reference(overrides) {
  return createGenesisProject(overrides);
}

/* Derived hub identity: the single ECU that every link starts from. Not a typed literal. */
function hubOf(document) {
  const starts = new Set(document.links.map((l) => l.from));
  assert.equal(starts.size, 1, 'expected exactly one link origin in the reference topology');
  const [hub] = [...starts];
  assert.ok(document.ecus.some((e) => e.id === hub), 'link origin must be a declared ECU');
  return hub;
}

function ecuIds(document) {
  return document.ecus.map((e) => e.id);
}

function serviceMap(document) {
  return new Map(document.services.map((s) => [s.id, s]));
}

function linkPairs(document) {
  return new Set(document.links.map((l) => [l.from, l.to].sort().join('|')));
}

test('genesis reference declares the capture grammar zones plus exactly one hub node', () => {
  const doc = reference();
  assert.equal(doc.version, 1, 'reference must stay on the admitted portable version');
  assert.equal(doc.architecture, 'zonal', 'Genesis reference is the zonal partition');
  assert.equal(doc.kind, 'EV', 'Genesis reference is the electric vehicle template');
  // The capture grammar reports five zones; the reference must carry exactly those five and no more.
  assert.equal(ZONE_ROLES.length, 5);
  const ids = ecuIds(doc);
  assert.equal(ids.length, ZONE_ROLES.length + 1, 'six compute nodes: five zones and one hub');
  assert.equal(new Set(ids).size, ids.length, 'compute node identities must be unique');
  for (const role of ZONE_ROLES) assert.ok(ids.includes(role), `capture zone ${role} has no compute node`);
  const hub = hubOf(doc);
  assert.ok(!ZONE_ROLES.includes(hub), 'the link hub must not double as a capture zone');
  assert.equal(ids.filter((id) => !ZONE_ROLES.includes(id)).length, 1, 'exactly one non-zone node');
  // Node metadata the editor needs and the validator bounds.
  for (const ecu of doc.ecus) {
    assert.equal(typeof ecu.name, 'string');
    assert.ok(ecu.name.trim().length > 0, 'every compute node carries a display name');
    assert.equal(ecu.enabled, true, 'the reference ships every node enabled');
    assert.ok(ecu.capabilities.includes('simulation'), 'a node hosting services must be simulatable');
    assert.ok(Number.isSafeInteger(ecu.cpu) && ecu.cpu > 0, 'node cpu budget must be a positive integer');
    assert.ok(ecu.cost > 0);
    assert.equal(ecu.xyz.length, 3);
    assert.ok(ecu.xyz.every((v) => Number.isFinite(v)), 'node placement must be finite');
  }
});

test('genesis zone partition is geometrically coherent and mirrored', () => {
  const doc = reference();
  const byId = new Map(doc.ecus.map((e) => [e.id, e]));
  const hub = byId.get(hubOf(doc));
  // Nothing sits outside the validator's admitted placement envelope.
  for (const ecu of doc.ecus) for (const v of ecu.xyz) assert.ok(v >= -20 && v <= 20);
  // Ids carry the zone semantics; the coordinates must agree with them rather than being arbitrary.
  for (const role of ZONE_ROLES) {
    const ecu = byId.get(role);
    const [x, y, z] = ecu.xyz;
    assert.ok(Number.isFinite(y) && y !== 0, 'nodes are lifted off the ground plane');
    if (role.includes('left')) assert.ok(x < 0, `${role} must sit on the negative-x side`);
    if (role.includes('right')) assert.ok(x > 0, `${role} must sit on the positive-x side`);
    if (role.startsWith('front')) assert.ok(z > 0, `${role} must sit ahead of the centreline`);
    if (role.startsWith('rear')) assert.ok(z < 0, `${role} must sit behind the centreline`);
    if (!/left|right/.test(role)) assert.equal(x, 0, `${role} is a centreline zone`);
  }
  // The four wheel zones form an axis-aligned rectangle about both vehicle axes.
  const lateral = ([a, b]) => {
    const pa = byId.get(a).xyz, pb = byId.get(b).xyz;
    assert.ok(Math.abs(pa[0] + pb[0]) < 1e-12, `${a}/${b} must mirror laterally`);
    assert.ok(Math.abs(pa[2] - pb[2]) < 1e-12, `${a}/${b} must share an axle`);
    assert.ok(Math.abs(pa[1] - pb[1]) < 1e-12, `${a}/${b} must share a height`);
  };
  const longitudinal = ([a, b]) => {
    const pa = byId.get(a).xyz, pb = byId.get(b).xyz;
    assert.ok(Math.abs(pa[0] - pb[0]) < 1e-12, `${a}/${b} must share a side`);
    assert.ok(Math.abs(pa[2] + pb[2]) < 1e-12, `${a}/${b} must mirror across the centreline`);
    assert.ok(Math.sign(pa[2]) !== Math.sign(pb[2]), `${a}/${b} must sit on opposite axles`);
    assert.ok(Math.abs(pa[1] - pb[1]) < 1e-12, `${a}/${b} must share a height`);
  };
  lateral(['front-left', 'front-right']);
  lateral(['rear-left', 'rear-right']);
  longitudinal(['front-left', 'rear-left']);
  longitudinal(['front-right', 'rear-right']);
  // The hub is the geometric centre of the wheel rectangle, i.e. it is not parked off-vehicle.
  const wheel = ['front-left', 'front-right', 'rear-left', 'rear-right'];
  const centre = [0, 1, 2].map((i) => wheel.reduce((s, id) => s + byId.get(id).xyz[i], 0) / wheel.length);
  assert.ok(Math.abs(centre[0]) < 1e-12 && Math.abs(centre[2]) < 1e-12, 'wheel rectangle is centred');
  assert.ok(Math.abs(hub.xyz[0]) < 1e-12 && Math.abs(hub.xyz[2]) < 1e-12, 'hub sits on the centreline');
  assert.ok(Math.abs(hub.xyz[1] - centre[1]) < 1e-12, 'hub sits at wheel height');
  // No two nodes collide.
  const seen = doc.ecus.map((e) => e.xyz.join(','));
  assert.equal(new Set(seen).size, seen.length, 'node placements must be distinct');
});

test('genesis reference carries the template inventory plus zone-scoped services', () => {
  const doc = reference();
  const baseline = createProject({name: 'baseline probe', kind: 'EV', architecture: 'zonal'});
  const templateIds = baseline.services.map((s) => s.id);
  const genesisIds = doc.services.map((s) => s.id);
  // The template services are retained, not invented fresh: same ids, same order, same signal.
  assert.deepEqual(genesisIds.slice(0, templateIds.length), templateIds,
    'reference must carry the zonal template service inventory in template order');
  assert.ok(doc.services.length > templateIds.length, 'reference declares zone services beyond the template');
  assert.equal(new Set(genesisIds).size, genesisIds.length, 'service identities must be unique');
  assert.equal(new Set(doc.services.map((s) => s.signal)).size, doc.services.length, 'signals must be unique');
  const ecuSet = new Set(ecuIds(doc));
  for (const service of doc.services) {
    assert.ok(ecuSet.has(service.ecu), `service ${service.id} points at no compute node`);
    assert.ok(Number.isSafeInteger(service.cpu) && service.cpu >= 0);
    assert.ok(typeof service.version === 'string' && service.version.length > 0);
  }
  // Zone scoping: a service whose id names a zone must live on that zone's node.
  let scoped = 0;
  for (const service of doc.services) {
    const owner = ZONE_ROLES.find((role) => service.id.startsWith(role + '-'));
    if (!owner) continue;
    scoped += 1;
    assert.equal(service.ecu, owner, `service ${service.id} is placed away from the zone it names`);
    // The side token the id claims must be the side the whole record claims: a left-zone service
    // carrying a right-side signal or label is an internally inconsistent allocation.
    const text = `${service.id} ${service.signal} ${service.name}`.toLowerCase();
    if (owner.endsWith('-left')) assert.equal(text.includes('right'), false, `${service.id} mixes vehicle sides`);
    if (owner.endsWith('-right')) assert.equal(text.includes('left '), false, `${service.id} mixes vehicle sides`);
    if (owner.startsWith('front')) assert.equal(/rear[-_ ]/.test(text), false, `${service.id} mixes axles`);
    if (owner.startsWith('rear')) assert.equal(/front[-_ ]/.test(text), false, `${service.id} mixes axles`);
  }
  assert.ok(scoped >= ZONE_ROLES.length, 'every capture zone is expected to own a named service');
  // Zone coverage and the hub coordinator.
  const hosts = new Set(doc.services.map((s) => s.ecu));
  for (const role of ZONE_ROLES) assert.ok(hosts.has(role), `zone ${role} hosts no service`);
  assert.ok(hosts.has(hubOf(doc)), 'the hub hosts at least one service');
});

test('genesis reference has no dangling zone, service or link reference', () => {
  const doc = reference();
  const services = serviceMap(doc);
  const hub = hubOf(doc);
  const pairs = linkPairs(doc);
  // Links: hub-and-spoke over the capture zones, endpoints real, no self-loop, no duplicates.
  assert.equal(doc.links.length, ZONE_ROLES.length, 'one spoke per capture zone');
  const ids = ecuIds(doc);
  assert.equal(new Set(doc.links.map((l) => [l.from, l.to].join('>'))).size, doc.links.length);
  for (const link of doc.links) {
    assert.ok(ids.includes(link.from) && ids.includes(link.to), 'link endpoint is dangling');
    assert.notEqual(link.from, link.to, 'self link');
    assert.ok(['network', 'power'].includes(link.kind));
    assert.ok([link.from, link.to].includes(hub), `link ${link.from}->${link.to} bypasses the hub`);
  }
  // Cross-node dependencies must be carried by a declared link, otherwise the allocation is a fiction.
  for (const service of doc.services) {
    const host = service.ecu;
    for (const dep of service.requires) {
      assert.ok(services.has(dep), `service ${service.id} requires an undeclared service ${dep}`);
      assert.notEqual(dep, service.id, `service ${service.id} requires itself`);
      const depHost = services.get(dep).ecu;
      if (depHost === host) continue;
      assert.ok(pairs.has([host, depHost].sort().join('|')),
        `service ${service.id} on ${host} depends on ${dep} on ${depHost} with no link between them`);
    }
    assert.equal(new Set(service.requires).size, service.requires.length, 'duplicate prerequisite');
  }
  // Reachability from the hub over the undirected link graph.
  const adjacency = new Map(ids.map((id) => [id, []]));
  for (const l of doc.links) { adjacency.get(l.from).push(l.to); adjacency.get(l.to).push(l.from); }
  const reached = new Set([hub]); const queue = [hub];
  while (queue.length) for (const next of adjacency.get(queue.shift())) if (!reached.has(next)) { reached.add(next); queue.push(next); }
  assert.equal(reached.size, ids.length, 'a compute node is unreachable from the hub');
  // Every node participates in the topology and the coordinator depends on the motion service.
  for (const id of ids) assert.ok(doc.links.some((l) => l.from === id || l.to === id), `${id} is unlinked`);
  const dependent = doc.services.filter((s) => s.ecu === hub && s.requires.length > 0);
  assert.ok(dependent.length > 0, 'the hub carries a service with prerequisites, so cross-zone traffic exists');
  for (const s of dependent) assert.notEqual(s.requires[0], s.id);
  // Coordination root: the one declared service that nothing else is a prerequisite of is required
  // by the rest. In a zonal partition that root must be the hub, or zones would coordinate sideways.
  const required = new Set(doc.services.flatMap((s) => s.requires));
  const roots = doc.services.filter((s) => s.requires.length === 0 && required.has(s.id));
  assert.equal(roots.length, 1, 'expected exactly one coordination root');
  assert.equal(roots[0].ecu, hub, 'the coordination root is not hosted by the link hub');
  for (const service of doc.services) {
    if (!ZONE_ROLES.some((role) => service.id.startsWith(role + '-'))) continue;
    assert.ok(service.requires.includes(roots[0].id),
      `zone service ${service.id} does not coordinate through the hub root`);
  }
});

test('genesis reference respects its own cpu budget per compute node', () => {
  const doc = reference();
  const load = new Map(doc.ecus.map((e) => [e.id, 0]));
  for (const service of doc.services) {
    const ecu = doc.ecus.find((e) => e.id === service.ecu);
    if (ecu.enabled) load.set(ecu.id, load.get(ecu.id) + service.cpu);
  }
  for (const ecu of doc.ecus) {
    const used = load.get(ecu.id);
    assert.ok(used <= ecu.cpu, `node ${ecu.id} is over its declared cpu budget (${used}/${ecu.cpu})`);
    assert.ok(used > 0, `node ${ecu.id} carries no work`);
  }
  // The allocation is not degenerate: no node swallows the whole vehicle.
  const busiest = Math.max(...[...load.values()]);
  const total = [...load.values()].reduce((a, b) => a + b, 0);
  assert.ok(busiest < total, 'work is spread across more than one compute node');
});

test('genesis reference survives the portable serialize and parse round-trip', () => {
  const doc = reference();
  // Nothing outside the admitted configuration surface may travel with the project.
  for (const key of Object.keys(doc)) {
    assert.ok(PROJECT_CONFIGURATION_FIELDS.includes(key), `undeclared project field ${key}`);
  }
  for (const required of ['version', 'name', 'kind', 'architecture', 'ecus', 'services', 'links']) {
    assert.ok(Object.hasOwn(doc, required), `admitted field ${required} is missing`);
  }
  const text = serializeProject(doc);
  assert.equal(typeof text, 'string');
  const restored = parseProject(text);
  assert.deepEqual(restored, doc, 'serialize/parse must be lossless for the Genesis reference');
  // The snapshot envelope admits it too, and re-admission is stable.
  const snapshot = exportArchitectureSnapshot(doc);
  assert.deepEqual(parseArchitectureSnapshot(snapshot), doc, 'architecture snapshot round-trip drifted');
  assert.equal(new TextEncoder().encode(text).length < MAX_PROJECT_BYTES, true, 'reference exceeds the portable byte cap');
  // A session-only field cannot smuggle itself through the codec.
  const tampered = {...structuredClone(doc), capture: {acceptance: 'PASS'}};
  const dropped = parseProject(serializeProject(tampered));
  assert.equal(Object.hasOwn(dropped, 'capture'), false, 'non-configuration state travelled with the project');
  // Restore staging refuses to pretend an unchanged reference is an edit worth reviewing.
  assert.throws(() => stageArchitectureRestore(doc, structuredClone(doc), 'project-1'), /already matches/i);
});

test('genesis reference is refused where the other project creators refuse', () => {
  // Name admission is shared with createProject, including the trim before the bound.
  assert.throws(() => reference({name: '   '}), /1-100 characters/);
  assert.throws(() => reference({name: ''}), /1-100 characters/);
  assert.throws(() => reference({name: 'x'.repeat(101)}), /1-100 characters/);
  assert.throws(() => reference({name: 42}), /1-100 characters/);
  assert.throws(() => reference({name: null}), /1-100 characters/);
  assert.equal(reference({name: 'x'.repeat(100)}).name.length, 100, 'the bound is inclusive');
  assert.equal(reference({name: '  Genesis trim  '}).name, 'Genesis trim', 'name is trimmed on admission');
  // The reference pins its own kind/architecture; caller options must not steer it elsewhere.
  const pinned = reference({name: 'pinned', kind: 'ICE', architecture: 'centralized'});
  assert.equal(pinned.kind, 'EV');
  assert.equal(pinned.architecture, 'zonal');
  // Invalid documents built FROM the reference are refused by the same gate.
  const doc = reference();
  assert.throws(() => parseProject(JSON.stringify({...structuredClone(doc), version: 2})), /Unsupported project version/);
  const orphan = structuredClone(doc);
  orphan.ecus = orphan.ecus.filter((e) => e.id !== ZONE_ROLES[0]);
  assert.throws(() => serializeProject(orphan), /Invalid project document/);
  const brokenLink = structuredClone(doc);
  brokenLink.links.push({from: ZONE_ROLES[0], to: 'nowhere', kind: 'network'});
  assert.throws(() => serializeProject(brokenLink), /Invalid project document/);
  // The byte cap is live for this document, not only for the others.
  const padded = structuredClone(doc);
  padded.scene = {...padded.scene, blob: 'u'.repeat(MAX_PROJECT_BYTES)};
  assert.throws(() => serializeProject(padded), /2,000,000-byte/);
});

test('genesis reference is an independent snapshot rather than shared module state', () => {
  const first = reference();
  const second = reference();
  assert.deepEqual(first, second, 'two calls must describe the same reference vehicle');
  assert.notEqual(first, second);
  assert.notEqual(first.ecus, second.ecus);
  first.ecus[0].cpu = 9999;
  first.services.push({id: 'ghost', name: 'ghost', signal: 'ghost', unit: 'x', ecu: 'hpc', cpu: 0, version: '1.0.0', requires: []});
  first.links.length = 0;
  assert.deepEqual(reference(), second, 'mutating one reference document leaked into the next');
  // Creating the reference must not disturb the plain template creator.
  const plain = createProject({name: 'plain', kind: 'EV', architecture: 'zonal'});
  assert.ok(plain.ecus.length !== first.ecus.length || plain.services.length !== first.services.length,
    'the Genesis reference is indistinguishable from the plain zonal template');
  assert.equal(plain.architecture, 'zonal');
});
