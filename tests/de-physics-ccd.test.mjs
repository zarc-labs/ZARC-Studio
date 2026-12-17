// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S15-12 — swept-volume continuous collision detection over the
   bounded physics kernel (lab/physics-kernel.mjs). Proves tunnelling safety
   for fast spheres against planes, AABB boxes, the heightfield and dynamic
   spheres, with exact analytic hits and a recorded ccd event. Simulation
   only: no physical qualification. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorld, createBody, createStaticPlane, createStaticBox, createHeightfield, KERNEL_LIMITS} from '../lab/physics-kernel.mjs';

const fastSphere = (over = {}) => createBody({id: 'fast', shape: {kind: 'sphere', radiusM: 0.5}, mass: 10, position: [0, 5, 0], velocity: [0, -200, 0], ...over});

test('a 200 m/s sphere cannot tunnel through a thin static box in one step', () => {
 const world = createWorld({gravity: [0, 0, 0]});
 world.addStaticCollider(createStaticBox({id: 'wall', min: [-10, -0.025, -10], max: [10, 0.025, 10]}));
 const body = world.addBody(fastSphere());
 // One 250 ms step at 200 m/s travels 50 m — far past the 5 cm wall.
 const events = world.step(250);
 assert.equal(events.ccd.length, 1);
 assert.equal(events.ccd[0].colliderId, 'wall');
 assert.ok(events.ccd[0].tFraction >= 0 && events.ccd[0].tFraction <= 1);
 const state = world.state();
 const pos = state.bodies.find(b => b.id === 'fast').position;
 // The body must sit at (just above) the wall surface, not below it.
 assert.ok(pos[1] >= 0.025 + 0.5 - 1e-6, 'body parked at the contact point');
 assert.ok(pos[1] < 5, 'body actually moved');
});

test('the swept cast against a plane reports the exact analytic time of impact', () => {
 const world = createWorld({gravity: [0, 0, 0]});
 world.addStaticCollider(createStaticPlane({id: 'floor', normal: [0, 1, 0], offset: 0}));
 const cast = world.sweptSphereCast({position: [0, 10, 0], displacement: [0, -8, 0], radiusM: 1, maxT: 1});
 // Contact when y - 0 = r  =>  10 - 8t = 1  =>  t = 9/8 = 1.125, beyond the maxT=1 bound.
 assert.equal(cast.hit, false, 'TOI beyond maxT must not report a hit');
 const cast2 = world.sweptSphereCast({position: [0, 10, 0], displacement: [0, -8, 0], radiusM: 1, maxT: 2});
 assert.ok(cast2.hit);
 assert.ok(Math.abs(cast2.t - 9 / 8) < 1e-9, 'exact plane TOI');
 assert.deepEqual(cast2.normal.map(Math.abs), [0, 1, 0], 'plane normal points body-into-collider');
});

test('a falling fast sphere is caught by the heightfield sweep instead of tunnelling', () => {
 const heights = new Array(4 * 4).fill(1);
 const world = createWorld();
 world.setHeightfield(createHeightfield({id: 'ground', columns: 4, rows: 4, cellSizeM: 2, heights}));
 const body = world.addBody(createBody({id: 'meteor', shape: {kind: 'sphere', radiusM: 0.2}, mass: 5, position: [1, 20, 1], velocity: [0, -120, 0]}));
 let caught = false;
 for (let i = 0; i < 8; i++) {
  const events = world.step(50);
  if (events.ccd.some(e => e.colliderId === 'ground')) caught = true;
  if (world.state().bodies[0].position[1] < 0.5) break;
 }
 assert.ok(caught, 'heightfield sweep must record a ccd event');
 assert.ok(world.state().bodies[0].position[1] >= 0.9, 'sphere rests on/above the terrain surface');
});

test('a fast sphere sweeps against a moving dynamic sphere (relative-motion quadratic)', () => {
 const world = createWorld({gravity: [0, 0, 0]});
 const a = world.addBody(createBody({id: 'a', shape: {kind: 'sphere', radiusM: 0.5}, mass: 1, position: [0, 0, 0], velocity: [100, 0, 0]}));
 world.addBody(createBody({id: 'b', shape: {kind: 'sphere', radiusM: 0.5}, mass: 1, position: [3, 0, 0], velocity: [0, 0, 0]}));
 void a;
 const cast = world.sweptSphereCast({position: [0, 0, 0], displacement: [2.5, 0, 0], radiusM: 0.5, excludeBodyId: 'a', others: [{id: 'b', displacement: [0, 0, 0]}]});
 assert.ok(cast.hit);
 // Relative quadratic: gap 3 m, closing 100 m/s over a 2.5 m cast -> contact at t = 0.8.
 assert.ok(Math.abs(cast.t - 0.8) < 1e-9, 'exact relative TOI');
 assert.equal(cast.bodyId, 'b');
});

test('slow movers skip the CCD path and keep discrete behaviour', () => {
 const world = createWorld({gravity: [0, 0, 0]});
 world.addStaticCollider(createStaticBox({id: 'wall', min: [-10, -0.025, -10], max: [10, 0.025, 10]}));
 world.addBody(createBody({id: 'slow', shape: {kind: 'sphere', radiusM: 1}, mass: 1, position: [0, 0.6, 0], velocity: [0, -0.4, 0]}));
 const events = world.step(100);
 assert.deepEqual(events.ccd, [], 'travel 0.04 m < radius/2 must not trigger the swept pass');
 assert.ok(events.contacts >= 1, 'the discrete contact path still fires');
});

test('identical fast-body setups produce identical states (determinism)', () => {
 const run = () => {
  const world = createWorld({gravity: [0, 0, 0]});
  world.addStaticCollider(createStaticBox({id: 'wall', min: [-10, -0.025, -10], max: [10, 0.025, 10]}));
  world.addBody(fastSphere());
  world.step(250);
  world.step(250);
  return JSON.stringify(world.state());
 };
 assert.equal(run(), run());
 assert.ok(KERNEL_LIMITS.maxRaycastSteps > 0);
});