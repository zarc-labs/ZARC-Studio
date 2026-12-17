/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Bounded deterministic physics kernel tests (mission §15). Every assertion is
   against the kernel's own published arithmetic (semi-implicit Euler, fixed
   iteration order, published combination rules); no tolerance is widened to
   hide behaviour. Regression coverage includes the orchestrator takeover
   fixes: quaternion validation/integration (4-component), static-contact
   normal direction and heightfield raycast refinement. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  PHYSICS_KERNEL, GRAVITY_DEFAULT, KERNEL_LIMITS, createMaterial, createBody,
  createHeightfield, heightfieldSample, createStaticPlane, createStaticBox,
  createTrigger, triggerContains, createJoint, createWorld
} from '../lab/physics-kernel.mjs';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);
const zeroGravity = {gravity: [0, 0, 0]};
const sphere = {kind: 'sphere', radiusM: 0.5};
const ball = (id, over = {}) => createBody({id, shape: sphere, mass: 1, ...over});

test('material validates published limits and is immutable', () => {
  const m = createMaterial({id: 'rubber', friction: 0.9, restitution: 0.4});
  assert.deepEqual(m, {id: 'rubber', friction: 0.9, restitution: 0.4});
  assert.ok(Object.isFrozen(m));
  assert.throws(() => createMaterial({id: 'x', friction: -0.1}));
  assert.throws(() => createMaterial({id: 'x', friction: 2.1}));
  assert.throws(() => createMaterial({id: 'x', restitution: 0.96}));
  assert.throws(() => createMaterial({id: 'has space'}));
  assert.deepEqual(createMaterial({}), {id: 'default', friction: 0.8, restitution: 0});
});

test('body admits spherical shapes only with validated mass and unit quaternion', () => {
  const b = ball('b1');
  assert.equal(b.kind, 'dynamic');
  close(b.inertiaDiagonal[0], 0.4 * 1 * 0.25);
  assert.deepEqual(b.quaternion, [0, 0, 0, 1]);
  assert.throws(() => createBody({id: 'x', shape: {kind: 'box', radiusM: 0.5}, mass: 1}), /spherical/);
  assert.throws(() => createBody({id: 'x', shape: sphere, mass: 0.05}), /mass/);
  assert.throws(() => createBody({id: 'x', shape: sphere, mass: 60000}), /mass/);
  // Regression: the 4-component quaternion must pass unit validation (a
  // 3-component vector check rejected every identity quaternion).
  assert.throws(() => createBody({id: 'x', shape: sphere, mass: 1, quaternion: [0, 0, 2, 0]}), /unit length/);
  assert.throws(() => createBody({id: 'x', shape: sphere, mass: 1, quaternion: [0, 0, 1]}), /Invalid vector/);
  assert.throws(() => createBody({id: 'x', shape: sphere, mass: 1, inertia: [0, 1, 1]}), /inertia/);
  const custom = createBody({id: 'b2', shape: sphere, mass: 2, inertia: [0.5, 0.6, 0.7]});
  assert.deepEqual(custom.inertiaDiagonal, [0.5, 0.6, 0.7]);
});

test('heightfield validates grid bounds, lengths and heights', () => {
  const heights = new Array(4 * 4).fill(0);
  const f = createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 1, heights});
  assert.equal(f.kind, 'heightfield');
  assert.ok(Object.isFrozen(f.heights));
  assert.throws(() => createHeightfield({id: 't', columns: 1, rows: 4, cellSizeM: 1, heights: new Array(4).fill(0)}));
  assert.throws(() => createHeightfield({id: 't', columns: 257, rows: 2, cellSizeM: 1, heights: new Array(514).fill(0)}));
  assert.throws(() => createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 0.01, heights}));
  assert.throws(() => createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 1, heights: new Array(15).fill(0)}));
  assert.throws(() => createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 1, heights: new Array(16).fill(51)}));
});

test('heightfield sampling is bilinear with edge extrapolation and slope normals', () => {
  const f = createHeightfield({id: 't', columns: 2, rows: 2, cellSizeM: 1, heights: [0, 2, 4, 6]});
  const mid = heightfieldSample(f, 0.5, 0.5);
  close(mid.height, 3);
  const corner = heightfieldSample(f, 0, 0);
  close(corner.height, 0);
  // Outside the grid the sample clamps to the edge cell (published behaviour).
  close(heightfieldSample(f, -100, 100).height, 4);
  close(heightfieldSample(f, -100, -100).height, 0);
  // Asymmetric sample point: the z-gradient weights must be (1-tx)/tx so the
  // normal is norm([-2,1,-4]) (a (1-tx) weighting would give norm([-2,1,-6])).
  const asym = heightfieldSample(f, 0.25, 0.5);
  close(asym.height, 2.5);
  const inv = Math.sqrt(21);
  close(asym.normal[0], -2 / inv, 1e-12); close(asym.normal[1], 1 / inv, 1e-12); close(asym.normal[2], -4 / inv, 1e-12);
  // A field rising 1 m per metre in x only has normal norm([-1,1,0]).
  const ramp = createHeightfield({id: 'r', columns: 2, rows: 2, cellSizeM: 1, heights: [0, 1, 0, 1]});
  const n = heightfieldSample(ramp, 0.5, 0.5).normal;
  close(n[0], -Math.SQRT1_2, 1e-12); close(n[1], Math.SQRT1_2, 1e-12); close(n[2], 0, 1e-12);
});

test('static box refuses inverted extents', () => {
  assert.throws(() => createStaticBox({id: 'b', min: [1, 0, 0], max: [0, 1, 1]}), /min must not exceed max/);
  const box = createStaticBox({id: 'b', min: [-1, -1, -1], max: [1, 1, 1]});
  assert.equal(box.kind, 'box');
  assert.ok(Object.isFrozen(box));
});

test('triggers validate kinds and contain by published rules', () => {
  const s = createTrigger({id: 't', kind: 'sphere', center: [0, 0, 0], radiusM: 1});
  assert.ok(triggerContains(s, [1, 0, 0])); // boundary inclusive
  assert.ok(!triggerContains(s, [1.001, 0, 0]));
  const a = createTrigger({id: 'a', kind: 'aabb', center: [0, 0, 0], halfExtentsM: [1, 2, 3]});
  assert.ok(triggerContains(a, [1, 2, 3]));
  assert.ok(!triggerContains(a, [1, 2, 3.01]));
  assert.throws(() => createTrigger({id: 'x', kind: 'sphere', radiusM: 0}));
  assert.throws(() => createTrigger({id: 'x', kind: 'capsule'}));
  assert.throws(() => createTrigger({id: 'x', kind: 'aabb', halfExtentsM: [0]}));
});

test('joints validate kinds and require two distinct world bodies', () => {
  const w = createWorld(zeroGravity);
  w.addBody(ball('a')); w.addBody(ball('b'));
  const j = createJoint({id: 'j', kind: 'distance', bodyA: 'a', bodyB: 'b', lengthM: 2});
  assert.equal(j.kind, 'distance');
  assert.throws(() => createJoint({id: 'j', kind: 'weld', bodyA: 'a', bodyB: 'b'}));
  assert.throws(() => createJoint({id: 'j', kind: 'distance', bodyA: 'a', bodyB: 'b', lengthM: 0}));
  assert.throws(() => w.addJoint({...j, bodyA: 'a', bodyB: 'a'}), /distinct/);
  assert.throws(() => w.addJoint({...j, bodyB: 'ghost'}), /distinct/);
  w.addJoint(createJoint({id: 'j1', kind: 'hinge', bodyA: 'a', bodyB: 'b'}));
  assert.throws(() => w.addJoint(createJoint({id: 'j1', kind: 'distance', bodyA: 'a', bodyB: 'b'})), /duplicate/);
});

test('world enforces limits, unique ids and published step/gravity domains', () => {
  const w = createWorld();
  assert.throws(() => createWorld({gravity: [0, -31, 0]}), /Gravity/);
  w.addBody(ball('a'));
  assert.throws(() => w.addBody(ball('a')), /Duplicate/);
  for (let i = 1; i < KERNEL_LIMITS.maxBodies; i++) w.addBody(ball('n' + i));
  assert.throws(() => w.addBody(ball('overflow')), /Body limit/);
  const w2 = createWorld();
  for (let i = 0; i < KERNEL_LIMITS.maxStaticColliders; i++) w2.addStaticCollider(createStaticPlane({id: 'p' + i}));
  assert.throws(() => w2.addStaticCollider(createStaticPlane({id: 'pX'})), /Static collider limit/);
  assert.throws(() => w2.setHeightfield({kind: 'mesh'}), /Invalid heightfield/);
  const w3 = createWorld();
  assert.throws(() => w3.step(0), /step/);
  assert.throws(() => w3.step(251), /step/);
  assert.throws(() => w3.step(10.5), /step/);
  w3.step(10); // integer ms inside the domain is admitted
});

test('simulation is deterministic: identical setups produce identical states', () => {
  const build = () => {
    const w = createWorld();
    w.addBody(ball('drop', {position: [0, 2, 0]}));
    w.addBody(ball('pairA', {position: [-2, 0.5, 0], velocity: [3, 0, 0]}));
    w.addBody(ball('pairB', {position: [0, 0.5, 0]}));
    w.addStaticCollider(createStaticPlane({id: 'g'}));
    w.setHeightfield(createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 2, heights: new Array(16).fill(0)}));
    for (let i = 0; i < 100; i++) w.step(10);
    return w.state();
  };
  assert.deepEqual(build(), build());
  assert.equal(build().kernel, PHYSICS_KERNEL);
});

test('free fall follows the published semi-implicit Euler arithmetic exactly', () => {
  const w = createWorld();
  w.addBody(ball('ff', {position: [0, 100, 0]}));
  const n = 50, dt = 0.01;
  for (let i = 0; i < n; i++) w.step(10);
  const s = w.state().bodies[0];
  close(s.velocity[1], -GRAVITY_DEFAULT * n * dt);
  close(s.position[1], 100 - GRAVITY_DEFAULT * dt * dt * (n * (n + 1) / 2));
});

test('quaternion integration preserves unit norm and rotates about +y', () => {
  // Regression: a 3-component scale() truncated the renormalised quaternion
  // (dropping w), turning every subsequent rotation into NaN.
  const w = createWorld(zeroGravity);
  w.addBody(ball('spin', {angularVelocity: [0, 1, 0]}));
  for (let i = 0; i < 100; i++) w.step(10);
  const q = w.state().bodies[0].quaternion;
  close(Math.hypot(q[0], q[1], q[2], q[3]), 1, 1e-12);
  close(q[1], Math.sin(0.5), 5e-3); // first-order integration error over 1 s
  close(q[3], Math.cos(0.5), 5e-3);
  close(q[0], 0, 1e-12); close(q[2], 0, 1e-12);
});

test('a ball settles on a static plane at radius height', () => {
  // Regression: static contact normals pointed the wrong way, so the ball fell
  // through the plane and accelerated forever.
  const w = createWorld();
  w.addBody(ball('rest', {position: [0, 2, 0]}));
  w.addStaticCollider(createStaticPlane({id: 'g'}));
  for (let i = 0; i < 300; i++) w.step(10);
  const s = w.state().bodies[0];
  close(s.position[1], 0.5, 1e-3);
  close(s.velocity[1], 0, 1e-6);
});

test('a ball settles on a static box top and on a heightfield', () => {
  const wb = createWorld();
  wb.addBody(ball('rest', {position: [0, 2, 0]}));
  wb.addStaticCollider(createStaticBox({id: 'b', min: [-5, -5, -5], max: [5, 0, 5]}));
  for (let i = 0; i < 300; i++) wb.step(10);
  close(wb.state().bodies[0].position[1], 0.5, 1e-3);
  const wh = createWorld();
  wh.addBody(ball('rest', {position: [0, 2, 0]}));
  wh.setHeightfield(createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 2, heights: new Array(16).fill(0)}));
  for (let i = 0; i < 300; i++) wh.step(10);
  close(wh.state().bodies[0].position[1], 0.5, 1e-3);
});

test('restitution bounces below the drop height and the ball still settles', () => {
  const w = createWorld();
  const mat = {id: 'm', friction: 0.8, restitution: 0.6};
  w.addBody(ball('bounce', {position: [0, 2, 0], material: createMaterial(mat)}));
  w.addStaticCollider(createStaticPlane({id: 'g', material: createMaterial(mat)}));
  let firstContact = false, peakAfter = -Infinity;
  for (let i = 0; i < 400; i++) {
    const ev = w.step(10);
    if (ev.contacts > 0) firstContact = true;
    if (firstContact) peakAfter = Math.max(peakAfter, w.state().bodies[0].position[1]);
  }
  assert.ok(firstContact);
  assert.ok(peakAfter < 2 - 0.1, 'bounce peak must stay below the drop height');
  assert.ok(peakAfter > 0.6, 'a restitution-0.6 impact must visibly rebound');
  const s = w.state().bodies[0];
  close(s.position[1], 0.5, 1e-3);
  close(s.velocity[1], 0, 1e-6);
});

test('sphere-sphere collisions conserve momentum (equal masses, e=0)', () => {
  const w = createWorld();
  w.addBody(ball('a', {position: [-2, 0, 0], velocity: [3, 0, 0]}));
  w.addBody(ball('b', {position: [0, 0, 0]}));
  for (let i = 0; i < 60; i++) w.step(10);
  const [a, b] = w.state().bodies;
  close(a.velocity[0] + b.velocity[0], 3, 1e-9);
  close(a.velocity[0], 1.5, 1e-9);
  close(b.velocity[0], 1.5, 1e-9);
  assert.ok(b.position[0] > 0, 'the struck ball moves forward');
});

test('Coulomb friction brings a sliding ball to rest', () => {
  const w = createWorld();
  w.addBody(ball('slide', {position: [0, 0.5, 0], velocity: [5, 0, 0]}));
  w.addStaticCollider(createStaticPlane({id: 'g', material: createMaterial({id: 'm', friction: 0.5, restitution: 0})}));
  for (let i = 0; i < 300; i++) w.step(10);
  const s = w.state().bodies[0];
  close(s.velocity[0], 0, 1e-6);
  assert.ok(s.position[0] > 0 && Number.isFinite(s.position[0]));
});

test('contact count above the published limit refuses the step', () => {
  const w = createWorld();
  for (let i = 0; i < 24; i++) w.addBody(ball('c' + i, {position: [i * 0.01, 0, 0]}));
  // 24 mutually overlapping spheres = 276 pairs > maxContactsPerStep (256).
  assert.throws(() => w.step(10), /Contact limit/);
});

test('trigger enter and exit events fire in declaration order', () => {
  const w = createWorld(zeroGravity);
  w.addBody(ball('mover', {position: [-3, 0, 0], velocity: [10, 0, 0]}));
  w.addTrigger(createTrigger({id: 'zone', kind: 'sphere', center: [0, 0, 0], radiusM: 1}));
  const events = [];
  for (let i = 0; i < 100; i++) events.push(...w.step(10).triggerEvents);
  assert.deepEqual(events, [{id: 'zone', kind: 'enter'}, {id: 'zone', kind: 'exit'}]);
  assert.deepEqual(w.state().triggers, [{id: 'zone', inside: false}]);
});

test('raycast hits planes, boxes, spheres and heightfields within range', () => {
  const w = createWorld(zeroGravity);
  w.addStaticCollider(createStaticPlane({id: 'g'}));
  w.addStaticCollider(createStaticBox({id: 'b', min: [3, -1, -1], max: [5, 1, 1]}));
  w.addBody(ball('s', {position: [3, 0, 0]}));
  const down = w.raycast({origin: [0, 5, 0], direction: [0, -1, 0]});
  assert.equal(down.hit, true); close(down.distanceM, 5); assert.equal(down.colliderId, 'g');
  const box = w.raycast({origin: [4, 0, 5], direction: [0, 0, -1]});
  assert.equal(box.hit, true); close(box.distanceM, 4); close(box.point[2], 1);
  const sph = w.raycast({origin: [0, 0, 0], direction: [1, 0, 0], maxDistanceM: 10});
  assert.equal(sph.hit, true); close(sph.distanceM, 2.5); assert.equal(sph.bodyId, 's');
  const miss = w.raycast({origin: [0, 5, 0], direction: [0, 1, 0]});
  assert.equal(miss.hit, false);
  assert.throws(() => w.raycast({origin: [0, 5, 0], direction: [0, -1, 0], maxDistanceM: 0}), /Raycast/);
  // Heightfield raycast: flat ground at y=0 hit exactly at the crossing point
  // (regression: the refinement clearance had a flipped sign).
  const wh = createWorld();
  wh.setHeightfield(createHeightfield({id: 't', columns: 4, rows: 4, cellSizeM: 1, heights: new Array(16).fill(0)}));
  const hf = wh.raycast({origin: [0, 5, 0], direction: [0, -1, 0]});
  assert.equal(hf.hit, true); close(hf.distanceM, 5, 1e-9); assert.equal(hf.colliderId, 't');
});

test('distance joints converge to the published rest length', () => {
  const w = createWorld(zeroGravity);
  w.addBody(ball('a')); w.addBody(ball('b', {position: [3, 0, 0]}));
  w.addJoint(createJoint({id: 'j', kind: 'distance', bodyA: 'a', bodyB: 'b', lengthM: 1}));
  for (let i = 0; i < 30; i++) w.step(10);
  const [a, b] = w.state().bodies;
  const d = Math.hypot(b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]);
  close(d, 1, 1e-3);
});

test('hinge joints lock the anchor pair together', () => {
  const w = createWorld(zeroGravity);
  // Non-overlapping spheres with coincident anchor points on their surfaces:
  // the hinge must converge the centres to exactly the anchor offset (1 m),
  // with no residual contact (d == rsum is not a contact).
  w.addBody(ball('a')); w.addBody(ball('b', {position: [2, 0, 0]}));
  w.addJoint(createJoint({id: 'h', kind: 'hinge', bodyA: 'a', bodyB: 'b', anchorA: [0.5, 0, 0], anchorB: [-0.5, 0, 0]}));
  for (let i = 0; i < 5; i++) w.step(10);
  const [a, b] = w.state().bodies;
  const d = Math.hypot(b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]);
  close(d, 1, 1e-3);
});

test('state exposes the kernel identity, gravity copy and trigger occupancy', () => {
  const w = createWorld();
  w.addBody(ball('a', {position: [0, 1, 0]}));
  w.addTrigger(createTrigger({id: 'z', kind: 'sphere', radiusM: 5}));
  w.setHeightfield(createHeightfield({id: 't', columns: 2, rows: 2, cellSizeM: 1, heights: [0, 0, 0, 0]}));
  w.step(10); // trigger occupancy is evaluated during steps
  const s = w.state();
  assert.equal(s.kernel, PHYSICS_KERNEL);
  assert.deepEqual(s.gravity, [0, -GRAVITY_DEFAULT, 0]);
  assert.equal(s.bodies[0].id, 'a');
  assert.deepEqual(s.heightfield, {id: 't', columns: 2, rows: 2, cellSizeM: 1});
  assert.deepEqual(s.triggers, [{id: 'z', inside: true}]);
  s.gravity[1] = 0;
  assert.deepEqual(w.state().gravity, [0, -GRAVITY_DEFAULT, 0]); // copies, not references
});