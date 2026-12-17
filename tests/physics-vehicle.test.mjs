/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Dynamic vehicle provider tests (mission §16): bounded parameter resolution,
   terrain declaration parsing and identity, both fidelity tiers' published
   dynamics (planar 3-DOF and full 4-wheel), service/ECU gating, honesty
   labels on every snapshot, environment-fixture friction caps, terrain
   grade arithmetic and frozen metadata. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANAR_MODEL, FULL_MODEL, G, SUBSTEP_MS, TERRAIN_SCHEMA,
  resolvePhysicsParams, parseTerrainDeclaration, terrainIdentity,
  createDynamicVehicleProvider, PLANAR_METADATA, FULL_METADATA
} from '../lab/physics-vehicle.mjs';
import {TIRE_MODEL} from '../lab/physics-tires.mjs';
import {ENVIRONMENT_FIXTURES} from '../lab/environment-models.mjs';
import {createConditionState,simulationConditionContract,physicsWindInput} from '../lab/environment-conditions.mjs';
import {environmentDeclarationFromContract,contractSurfaceKey} from '../lab/de-environment-view.mjs';
import {Project} from '../lab/domain.mjs';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);
const proj = () => {
  const p = new Project().snapshot();
  p.parameters = {mass: 1500, drag: 0, traction: 2};
  return p;
};

test('resolvePhysicsParams merges bounded overrides over published defaults', () => {
  const d = resolvePhysicsParams(PLANAR_MODEL);
  assert.equal(d.wheelbaseM, 2.7);
  assert.equal(d.maxSpeedMps, 60); // published planar cap
  assert.equal(resolvePhysicsParams(FULL_MODEL).maxSpeedMps, 70);
  const o = resolvePhysicsParams(PLANAR_MODEL, {wheelbaseM: 3.0, tirePeakFriction: 1.2});
  assert.equal(o.wheelbaseM, 3.0);
  assert.equal(o.tirePeakFriction, 1.2);
  assert.equal(o.corneringStiffnessFrontNPerRad, 45000); // untouched default
  assert.throws(() => resolvePhysicsParams(PLANAR_MODEL, []), /plain object/);
  assert.throws(() => resolvePhysicsParams(PLANAR_MODEL, {bogusKey: 1}), /Unknown/);
  assert.throws(() => resolvePhysicsParams(PLANAR_MODEL, {wheelbaseM: 6}), /limits/);
  assert.throws(() => resolvePhysicsParams(PLANAR_MODEL, {wheelbaseM: 1.4}), /limits/);
});

test('parseTerrainDeclaration admits the published schema only', () => {
  const decl = {schema: TERRAIN_SCHEMA, columns: 3, rows: 2, cellSizeM: 1, originX: -1, originZ: 0, heights: [0, 0.1, 0.2, 0, 0.1, 0.2]};
  const f = parseTerrainDeclaration(decl);
  assert.equal(f.kind, 'heightfield');
  assert.equal(f.columns, 3); assert.equal(f.rows, 2);
  assert.throws(() => parseTerrainDeclaration({...decl, schema: 'zarc-studio.heightfield/2'}), /schema/);
  const {rows, ...missing} = decl;
  assert.throws(() => parseTerrainDeclaration(missing), /fields/);
  assert.throws(() => parseTerrainDeclaration({...decl, extra: 1}), /fields/);
  assert.throws(() => parseTerrainDeclaration([]), /plain object/);
  assert.throws(() => parseTerrainDeclaration({...decl, heights: [0, 1]}), /heights|length|Invalid/);
});

test('terrainIdentity is a stable bounded checksum that changes with the grid', () => {
  const decl = {schema: TERRAIN_SCHEMA, columns: 3, rows: 2, cellSizeM: 1, originX: 0, originZ: 0, heights: [0, 0.1, 0.2, 0, 0.1, 0.2]};
  const id1 = terrainIdentity(parseTerrainDeclaration(decl));
  const id2 = terrainIdentity(parseTerrainDeclaration(decl));
  assert.deepEqual(id1, id2);
  assert.equal(id1.columns, 3); assert.equal(id1.rows, 2);
  assert.equal(id1.cellSizeM, 1);
  assert.equal(typeof id1.checksum, 'string');
  const changed = {...decl, heights: [0, 0.2, 0.2, 0, 0.1, 0.2]};
  assert.notEqual(terrainIdentity(parseTerrainDeclaration(changed)).checksum, id1.checksum);
});

test('createDynamicVehicleProvider rejects unknown models', () => {
  assert.throws(() => createDynamicVehicleProvider('bogus-model/1'), /Unknown dynamic vehicle model/);
  assert.equal(createDynamicVehicleProvider(PLANAR_MODEL).model, PLANAR_MODEL);
  assert.equal(createDynamicVehicleProvider(FULL_MODEL).model, FULL_MODEL);
});

test('planar acceleration follows the published traction arithmetic', () => {
  const v = createDynamicVehicleProvider(PLANAR_MODEL);
  const s = v.step(proj(), {throttle: 1, brake: 0, steering: 0});
  // 4 sub-steps at ~2 m/s^2 minus rolling resistance once |vx| > 0.05.
  assert.ok(s.speed > 0.15 && s.speed < 0.25, `speed ${s.speed}`);
  assert.ok(s.acceleration > 1.5 && s.acceleration <= 2.0 + 1e-9);
  assert.ok(s.energy > 0);
  assert.match(s.energySemantics, /traction work/);
  // The conditional-stability stiffness scaling at low speed is recorded,
  // never applied silently.
  assert.equal(s.fidelityClamped.corneringStiffnessLimited, true);
  assert.equal(s.model, PLANAR_MODEL);
  assert.equal(s.timeMs, 100);
});

test('planar braking decelerates to exactly zero', () => {
  const v = createDynamicVehicleProvider(PLANAR_MODEL);
  for (let i = 0; i < 50; i++) v.step(proj(), {throttle: 1, brake: 0, steering: 0});
  let s = null;
  for (let i = 0; i < 30; i++) {
    s = v.step(proj(), {throttle: 0, brake: 1, steering: 0});
    if (s.speed === 0) break;
  }
  assert.equal(s.speed, 0);
  assert.equal(s.brake, 1);
});

test('planar steering produces a left turn with positive yaw and lateral offset', () => {
  const v = createDynamicVehicleProvider(PLANAR_MODEL);
  for (let i = 0; i < 30; i++) v.step(proj(), {throttle: 1, brake: 0, steering: 0});
  const s = v.step(proj(), {throttle: 0.5, brake: 0, steering: 0.5});
  assert.ok(s.yawRate > 0, 'positive steering yaws left (counter-clockwise)');
  assert.ok(s.heading > 0);
  assert.ok(s.lateralVelocityMps > 0);
  assert.ok(s.y > 0);
});

test('both provider tiers are deterministic', () => {
  const run = model => {
    const v = createDynamicVehicleProvider(model);
    let s = null;
    for (let i = 0; i < 20; i++) s = v.step(proj(), {throttle: i % 2, brake: i % 3 === 0 ? 0.5 : 0, steering: Math.sin(i) * 0.4, friction: 1});
    return s;
  };
  assert.deepEqual(run(PLANAR_MODEL), run(PLANAR_MODEL));
  assert.deepEqual(run(FULL_MODEL), run(FULL_MODEL));
});

test('provider step refuses inputs and parameters outside the published domain', () => {
  const v = createDynamicVehicleProvider(PLANAR_MODEL);
  assert.throws(() => v.step(proj(), {throttle: 1.5, brake: 0, steering: 0}), /domain/);
  assert.throws(() => v.step(proj(), {throttle: 1, brake: -0.1, steering: 0}), /domain/);
  assert.throws(() => v.step(proj(), {throttle: 1, brake: 0, steering: 2}), /domain/);
  assert.throws(() => v.step(proj(), {throttle: 1, brake: 0, steering: 0, friction: 0.05}), /domain/);
  const badMass = proj(); badMass.parameters = {mass: 50, drag: 0, traction: 2};
  assert.throws(() => v.step(badMass, {throttle: 1, brake: 0, steering: 0}), /parameters/);
  const badDrag = proj(); badDrag.parameters = {mass: 1500, drag: 3, traction: 2};
  assert.throws(() => v.step(badDrag, {throttle: 1, brake: 0, steering: 0}), /parameters/);
  const badTraction = proj(); badTraction.parameters = {mass: 1500, drag: 0, traction: 20};
  assert.throws(() => v.step(badTraction, {throttle: 1, brake: 0, steering: 0}), /parameters/);
});

test('service gating: removing drive, steer or brake disables that command', () => {
  const p = proj();
  p.services = p.services.filter(s => s.id !== 'drive');
  const v = createDynamicVehicleProvider(PLANAR_MODEL);
  const s = v.step(p, {throttle: 1, brake: 0, steering: 0});
  assert.equal(s.speed, 0);
  const p2 = proj();
  p2.services = p2.services.filter(x => x.id !== 'steer');
  const v2 = createDynamicVehicleProvider(PLANAR_MODEL);
  for (let i = 0; i < 20; i++) v2.step(p2, {throttle: 1, brake: 0, steering: 0});
  const s2 = v2.step(p2, {throttle: 0.5, brake: 0, steering: 0.5});
  assert.equal(s2.heading, 0); // steering ignored without the steer service
  const p3 = proj();
  p3.services = p3.services.filter(x => x.id !== 'brake');
  const va = createDynamicVehicleProvider(PLANAR_MODEL);
  const vb = createDynamicVehicleProvider(PLANAR_MODEL);
  for (let i = 0; i < 21; i++) {
    va.step(p3, {throttle: i < 20 ? 1 : 0, brake: i < 20 ? 0 : 1, steering: 0});
    vb.step(p3, {throttle: i < 20 ? 1 : 0, brake: 0, steering: 0});
  }
  // The brake command is ignored without the brake service: identical runs.
  assert.equal(va.snapshot().speed, vb.snapshot().speed);
});

test('all ECUs disabled leaves the vehicle inert', () => {
  const p = proj();
  p.ecus.forEach(e => { e.enabled = false; });
  const v = createDynamicVehicleProvider(PLANAR_MODEL);
  const s = v.step(p, {throttle: 1, brake: 1, steering: 0.5});
  assert.equal(s.speed, 0);
  assert.equal(s.heading, 0);
});

test('full tier accelerates with simulated powertrain honesty labels', () => {
  const p = proj();
  p.parameters = {mass: 1500, drag: 0.3, traction: 2};
  const v = createDynamicVehicleProvider(FULL_MODEL);
  let s = null;
  for (let i = 0; i < 10; i++) s = v.step(p, {throttle: 1, brake: 0, steering: 0});
  assert.ok(s.speed > 1, `speed ${s.speed}`);
  assert.equal(s.model, FULL_MODEL);
  assert.equal(s.powertrain.sourceKind, 'simulated');
  assert.match(s.energySemantics, /battery/);
  assert.ok(s.energy > 0);
  assert.ok(s.powertrain.stateOfCharge < 0.8 && s.powertrain.stateOfCharge > 0);
  assert.equal(s.wheelForces.length, 4);
  assert.ok(s.wheelForces.every(w => Number.isFinite(w.longitudinalN) && Number.isFinite(w.verticalLoadN)));
  assert.ok(s.wheelForces.every(w => w.grounded));
  assert.equal(s.suspension.length, 4);
  assert.ok(s.suspension.every(x => x.grounded));
  assert.deepEqual(s.wheelForces.map(w => w.id), ['front-left', 'front-right', 'rear-left', 'rear-right']);
});

test('full tier with an ICE powertrain burns fuel and reports no state of charge', () => {
  const p = proj();
  p.parameters = {mass: 1500, drag: 0.3, traction: 2};
  const v = createDynamicVehicleProvider(FULL_MODEL, {powertrainConfig: {type: 'ice'}});
  let s = null;
  for (let i = 0; i < 10; i++) s = v.step(p, {throttle: 1, brake: 0, steering: 0});
  assert.equal(s.powertrain.type, 'ice');
  assert.equal(s.powertrain.engineOn, true);
  assert.ok(s.powertrain.fuelLitres > 0 && s.powertrain.fuelLitres < 50);
  assert.equal(s.powertrain.stateOfCharge, null);
  assert.ok(s.speed > 1);
});

test('full tier regenerative braking charges above the published minimum speed', () => {
  const p = proj();
  p.parameters = {mass: 1500, drag: 0.3, traction: 4};
  const v = createDynamicVehicleProvider(FULL_MODEL);
  let s = null;
  for (let i = 0; i < 15; i++) s = v.step(p, {throttle: 1, brake: 0, steering: 0});
  assert.ok(s.speed >= 2, `pre-brake speed ${s.speed}`);
  s = v.step(p, {throttle: 0, brake: 1, steering: 0});
  assert.ok(s.powertrain.regenerativeChargeW > 0);
});

test('static charging raises the state of charge and out-of-range power is refused', () => {
  assert.throws(() => createDynamicVehicleProvider(FULL_MODEL, {chargingPowerKw: 600}), /limits/);
  const v = createDynamicVehicleProvider(FULL_MODEL, {chargingPowerKw: 50});
  const s = v.step(proj(), {throttle: 0, brake: 0, steering: 0});
  assert.ok(s.powertrain.stateOfCharge > 0.8);
});

test('the ice-lane environment fixture caps friction and adds grade acceleration', () => {
  const fixture = ENVIRONMENT_FIXTURES['fixture-ice-lane'];
  const vIce = createDynamicVehicleProvider(PLANAR_MODEL, {environment: fixture});
  close(vIce.envMu, 0.0975, 1e-12); // band mid 0.1 pulled down by 5 mm/h precipitation
  const vDry = createDynamicVehicleProvider(PLANAR_MODEL);
  const p = proj();
  let sd = null, si = null;
  for (let i = 0; i < 10; i++) {
    sd = vDry.step(p, {throttle: 1, brake: 0, steering: 0});
    si = vIce.step(p, {throttle: 1, brake: 0, steering: 0});
  }
  assert.ok(si.speed > 0 && si.speed < sd.speed, `ice ${si.speed} must sit below dry ${sd.speed}`);
  close(si.gradeAccelMps2, G * -0.03, 1e-12); // published -3 % grade
});

test('§13 wind is consumed by the aerodynamic model (tailwind helps, headwind resists)', () => {
  const p = proj();
  p.parameters = {mass: 1500, drag: 0.6, traction: 2}; // drag enabled for the aero comparison
  const coast = wind => {
    const v = createDynamicVehicleProvider(PLANAR_MODEL, wind ? {wind} : {});
    v.vx = 20; v.speed = 20; // preset the travel state; heading stays 0 (east)
    let s = null;
    for (let i = 0; i < 8; i++) s = v.step(p, {throttle: 0, brake: 0, steering: 0});
    return s.speed;
  };
  const still = coast(null);
  const tail = coast({speedMps: 10, directionDeg: 90});  // blowing toward east: tailwind
  const head = coast({speedMps: 10, directionDeg: 270}); // blowing toward west: headwind
  assert.ok(tail > still && still > head, `tail ${tail} > still ${still} > head ${head}`);
  // still-air behaviour is unchanged when no wind is declared
  close(coast({speedMps: 0, directionDeg: 0}), still, 1e-12);
  assert.throws(() => createDynamicVehicleProvider(PLANAR_MODEL, {wind: {speedMps: 80, directionDeg: 0}}), /limits/);
  assert.throws(() => createDynamicVehicleProvider(PLANAR_MODEL, {wind: {speedMps: 5}}), /limits/);
  assert.throws(() => createDynamicVehicleProvider(PLANAR_MODEL, {wind: []}), /limits/);
});

test('a §13 contract projects temperature, surface state and wind onto the physics environment', () => {
  const conditions = createConditionState({weather: 'rain', temperatureC: -3, precipitationMmPerH: 6});
  const contract = simulationConditionContract(conditions);
  assert.equal(contract.surfaceState, 'ice'); // freezing rain derives ice
  const declaration = environmentDeclarationFromContract(contract, {surface: contractSurfaceKey(contract.surfaceState)});
  assert.equal(declaration.weather.ambientC, -3);
  assert.equal(declaration.weather.precipitationIntensityMmPerH, 6);
  const v = createDynamicVehicleProvider(PLANAR_MODEL, {environment: declaration});
  close(v.envAmbientC, -3, 1e-12); // temperature reaches the powertrain thermal input
  assert.ok(v.envMu !== null && v.envMu <= 0.15, `ice band caps mu, got ${v.envMu}`);
  const windInput = physicsWindInput(createConditionState({windMps: 8, windDirectionDeg: 90}));
  const vw = createDynamicVehicleProvider(PLANAR_MODEL, {wind: windInput});
  close(vw.envWind.speedMps, 8, 1e-12);
  assert.equal(vw.envWind.directionDeg, 90);
  assert.match(windInput.interpretation, /never a measured wind/);
  assert.match(windInput.convention, /blows toward/);
  assert.throws(() => environmentDeclarationFromContract(null), /requires a condition contract/);
  assert.throws(() => contractSurfaceKey('slushy'), /Unknown surface state/);
});

test('sloped terrain grade follows the published G*slope arithmetic', () => {
  const field = parseTerrainDeclaration({
    schema: TERRAIN_SCHEMA, columns: 4, rows: 2, cellSizeM: 1, originX: -1, originZ: -1,
    heights: [0, 0.1, 0.2, 0.3, 0, 0.1, 0.2, 0.3]
  });
  const v = createDynamicVehicleProvider(PLANAR_MODEL, {terrain: field});
  v.vx = 5; v.speed = 5; // preset the rolling state on the slope
  const s = v.step(proj(), {throttle: 0, brake: 0, steering: 0});
  close(s.gradeAccelMps2, G * 0.1, 1e-9);
  assert.ok(s.speed < 5, 'uphill coasting decelerates');
});

test('metadata blocks are frozen, honest and complete', () => {
  assert.ok(Object.isFrozen(PLANAR_METADATA));
  assert.equal(PLANAR_METADATA.vehicleModel, PLANAR_MODEL);
  assert.equal(PLANAR_METADATA.motionLimits.maxSpeedMps, 60);
  assert.equal(PLANAR_METADATA.motionLimits.substepMs, SUBSTEP_MS);
  assert.ok(PLANAR_METADATA.limitations.length >= 3);
  assert.ok(PLANAR_METADATA.limitations.every(l => typeof l === 'string'));
  assert.ok(Object.isFrozen(FULL_METADATA));
  assert.equal(FULL_METADATA.vehicleModel, FULL_MODEL);
  assert.equal(FULL_METADATA.motionLimits.maxSpeedMps, 70);
  assert.deepEqual(FULL_METADATA.powertrainTypes, ['ev', 'ice', 'hybrid']);
  assert.equal(FULL_METADATA.tireModel, TIRE_MODEL);
  assert.ok(FULL_METADATA.limitations.some(l => /not physical validation|not measured/i.test(l)));
});