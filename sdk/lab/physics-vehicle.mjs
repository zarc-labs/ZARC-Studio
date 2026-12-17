/* Vehicle dynamics models for mission §16 (S16-01..19), wired into the
   existing deterministic provider contract.

   Two new fidelity tiers sit beside the retained educational tiers:

   - 'legacy' and 'si-motion/1' (lab/domain.mjs, lab/si-motion.mjs): retained
     unchanged point-mass / kinematic-bicycle fixtures.
   - 'planar-dynamic/1': 3-DOF planar body (vx, vy, yaw) with per-axle slip
     angles, admitted-declarative tire force (simulation-fidelity.mjs
     'tire' linear-slip-tire/1, saturated by the friction cap), static plus
     longitudinal weight transfer, aerodynamic drag, rolling resistance, road
     gradient and steering. Fixed 25 ms sub-steps inside each 100 ms provider
     tick (semi-implicit Euler).
   - 'full-dynamic/1': 4-wheel model adding per-wheel longitudinal dynamics
     (wheel speed, slip ratio, magic-formula-lite/1 tire force, friction-circle
     combination), per-corner quarter-car suspension driven by the admitted
     'suspension' fixture, heave/pitch/roll states derived from the corner
     accelerations, a configurable powertrain (lab/physics-powertrain.mjs,
     which itself wires the 'powertrain', 'energy' and 'thermal' fixtures),
     regenerative braking and heightfield terrain contact.

   Coordinate conventions (published):
   - Vehicle ground plane is the kernel x-z plane; vehicle heading 0 is +x,
     yaw positive is counter-clockwise (left turn), vehicle altitude is +y in
     kernel terms but reported as 'z' here.
   - Body frame: x forward, y left. Positive slip-angle feed is left turn.
   - Pitch positive = nose up; roll positive = left side up.

   Validity and tolerances (published, uncalibrated, not physical validation):
   - Sub-step 25 ms; the planar tire saturation and the friction circle keep
     forces bounded, but explicit integration is only conditionally stable:
     cornering stiffness above ~120 kN/rad at 250 ms steps can oscillate.
     Callers must keep dtMs <= 100 for the higher stiffness ranges.
   - Tire validity: slip angle |α| <= 0.35 rad (fixture cap), slip ratio
     |κ| <= 1, vertical load <= 20 kN, friction 0.05..1.5.
   - Speed caps: planar 60 m/s, full 70 m/s; these are published model caps,
     not measured vehicle envelopes.
   - Yaw inertia Iz = m (L² + T²)/12 and pitch/roll inertias m L²/12, m T²/12
     are published educational estimates, not measured inertias.
   - All fidelity fixture inputs are clamped into the fixtures' published
     ranges and every clamp is recorded in state.fidelityClamped; a fixture
     is never bypassed silently while the wheel is in contact.
   - Energy semantics differ per tier and are stated in each metadata block. */

import { availability } from './domain.mjs';
import { evaluateDynamics } from './simulation-fidelity.mjs';
import { deriveEnvironmentEffects, validateEnvironment } from './environment-models.mjs';
import { createHeightfield, heightfieldSample, KERNEL_LIMITS } from './physics-kernel.mjs';
import { TIRE_MODEL, TIRE_LIMITS, magicFormulaForce, combineFrictionCircle } from './physics-tires.mjs';
import { createPowertrainModel, DEFAULT_POWERTRAIN_CONFIG } from './physics-powertrain.mjs';

export const PLANAR_MODEL = 'planar-dynamic/1';
export const FULL_MODEL = 'full-dynamic/1';
export const G = 9.80665;
export const SUBSTEP_MS = 25;
export const TERRAIN_SCHEMA = 'zarc-studio.heightfield/1';

export const VEHICLE_LIMITS = Object.freeze({
  wheelbaseM: [1.5, 5],
  trackWidthM: [1, 3],
  cogHeightM: [0.2, 1.2],
  cogToFrontRatio: [0.3, 0.7],
  corneringStiffnessNPerRad: [1000, 200000],
  tirePeakFriction: [0.1, 1.5],
  rollingResistanceCoefficient: [0.005, 0.03],
  airDensityKgM3: [0.9, 1.5],
  maxSteeringRad: [0.2, 0.7],
  brakeDecelerationMps2: [2, 12],
  maxSpeedMps: [10, 80],
  wheelRadiusM: [0.15, 0.6],
  wheelInertiaKgM2: [0.2, 10],
  suspensionSpringRateNPerM: [5000, 200000],
  suspensionDampingNsPerM: [100, 20000],
  unsprungMassKg: [20, 400],
  suspensionTravelM: [0.05, 0.5],
  staticRideHeightM: [0.05, 0.6],
  maxPitchRollRad: 0.35,
  maxHeaveM: 1.5,
  substepMs: SUBSTEP_MS,
  maxStepMs: 250
});

export const VEHICLE_PHYSICS_DEFAULTS = Object.freeze({
  wheelbaseM: 2.7,
  trackWidthM: 1.6,
  cogHeightM: 0.5,
  cogToFrontRatio: 0.5,
  corneringStiffnessFrontNPerRad: 45000,
  corneringStiffnessRearNPerRad: 50000,
  tirePeakFriction: 1.0,
  rollingResistanceCoefficient: 0.012,
  airDensityKgM3: 1.225,
  maxSteeringRad: 0.5,
  brakeDecelerationMps2: 8,
  wheelRadiusM: 0.33,
  wheelInertiaKgM2: 1.2,
  suspensionSpringRateNPerM: 35000,
  suspensionDampingNsPerM: 4000,
  unsprungMassKg: 40,
  suspensionTravelM: 0.25,
  staticRideHeightM: 0.43,
  planarMaxSpeedMps: 60,
  fullMaxSpeedMps: 70
});

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && [Object.prototype, null].includes(Object.getPrototypeOf(x));

/** Validate and merge optional physics overrides over the published defaults. */
export function resolvePhysicsParams(model, overrides = {}) {
  if (!plain(overrides)) fail('Vehicle physics overrides must be a plain object');
  const L = VEHICLE_LIMITS, D = VEHICLE_PHYSICS_DEFAULTS;
  const ranges = {
    wheelbaseM: L.wheelbaseM, trackWidthM: L.trackWidthM, cogHeightM: L.cogHeightM, cogToFrontRatio: L.cogToFrontRatio,
    corneringStiffnessFrontNPerRad: L.corneringStiffnessNPerRad, corneringStiffnessRearNPerRad: L.corneringStiffnessNPerRad,
    tirePeakFriction: L.tirePeakFriction, rollingResistanceCoefficient: L.rollingResistanceCoefficient,
    airDensityKgM3: L.airDensityKgM3, maxSteeringRad: L.maxSteeringRad, brakeDecelerationMps2: L.brakeDecelerationMps2,
    wheelRadiusM: L.wheelRadiusM, wheelInertiaKgM2: L.wheelInertiaKgM2,
    suspensionSpringRateNPerM: L.suspensionSpringRateNPerM, suspensionDampingNsPerM: L.suspensionDampingNsPerM,
    unsprungMassKg: L.unsprungMassKg, suspensionTravelM: L.suspensionTravelM, staticRideHeightM: L.staticRideHeightM
  };
  const params = { ...D };
  for (const [k, v] of Object.entries(overrides)) {
    if (!Object.hasOwn(ranges, k)) fail('Unknown vehicle physics override: ' + k);
    if (!finite(v, ...ranges[k])) fail('Vehicle physics override outside published limits: ' + k);
    params[k] = v;
  }
  params.maxSpeedMps = model === FULL_MODEL ? D.fullMaxSpeedMps : D.planarMaxSpeedMps;
  return params;
}

/** Parse a bounded heightfield declaration into a kernel heightfield. */
export function parseTerrainDeclaration(decl) {
  if (!plain(decl)) fail('Terrain declaration must be a plain object');
  const keys = ['schema', 'columns', 'rows', 'cellSizeM', 'originX', 'originZ', 'heights'];
  if (!keys.every(k => Object.hasOwn(decl, k)) || Object.keys(decl).length !== keys.length) fail('Invalid terrain declaration fields');
  if (decl.schema !== TERRAIN_SCHEMA) fail('Invalid terrain schema');
  return createHeightfield({
    id: 'terrain', originX: decl.originX, originZ: decl.originZ, cellSizeM: decl.cellSizeM,
    columns: decl.columns, rows: decl.rows, heights: decl.heights
  });
}

/** Bounded identity metadata for a heightfield (checkpoint identity; the raw
 * grid is summarised by an FNV-1a checksum so the identity stays small). */
export function terrainIdentity(field) {
  let h = 0x811c9dc5;
  for (const v of field.heights) {
    h ^= Math.round(v * 1e6);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return { columns: field.columns, rows: field.rows, cellSizeM: field.cellSizeM, originX: field.originX, originZ: field.originZ, checksum: h.toString(16) };
}

/** Clamp one fidelity input into its published range, recording the clamp. */
function clampInput(flags, name, value, range) {
  const clamped = clamp(value, range[0], range[1]);
  if (clamped !== value) flags[name] = true;
  return clamped;
}

/** Published conditional-stability limit for the explicit lateral feedback.
 * The linear-slip yaw/lateral modes are only stable while
 * dt <= 0.5*m*v/(Calpha_f+Calpha_r) (a quarter of the naive 2*m*v/sum bound).
 * Above the 0.5 m/s feed floor the cornering stiffnesses are scaled to respect
 * the bound at the current sub-step; the scaling is recorded as a flag. */
function stabilityLimitedStiffness(flags, par, mass, vx, dt) {
  const sum = par.corneringStiffnessFrontNPerRad + par.corneringStiffnessRearNPerRad;
  const max = 0.5 * mass * Math.max(vx, 0.5) / dt;
  const scale = Math.min(1, max / sum);
  if (scale < 1) flags.corneringStiffnessLimited = true;
  return {
    front: par.corneringStiffnessFrontNPerRad * scale,
    rear: par.corneringStiffnessRearNPerRad * scale
  };
}

/** Deep-merge a partial powertrain override over the published defaults.
 * Every key not overridden keeps its default, so callers may pass e.g.
 * {type:'ice'} or {battery:{capacityKwh:100}} alone. */
function mergePowertrainConfig(override) {
  const merge = (a, b) => {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) {
      out[k] = plain(v) && plain(a[k]) && !Array.isArray(v) && !Array.isArray(a[k]) ? merge(a[k], v) : v;
    }
    return out;
  };
  return merge(DEFAULT_POWERTRAIN_CONFIG, override);
}

class DynamicVehicleProviderBase {
  constructor(model, { physics = {}, terrain = null, environment = null, wind = null, powertrainConfig = null, chargingPowerKw = 0 } = {}) {
    if (![PLANAR_MODEL, FULL_MODEL].includes(model)) fail('Unknown dynamic vehicle model');
    this.model = model;
    this.params = resolvePhysicsParams(model, physics);
    this.terrain = terrain; // kernel heightfield or null
    this.environment = environment;
    // §13 wind input (environmental conditions -> physics aerodynamics). The
    // wind is declared in the studio world frame: directionDeg is the compass
    // bearing the wind blows TOWARD (0 deg = +y/north, 90 deg = +x/east) and
    // speedMps is bounded like the §13 condition contract. Zero wind keeps the
    // still-air behaviour of the model unchanged.
    if (wind !== null) {
      if (!plain(wind) || !finite(wind.speedMps, 0, 60) || !finite(wind.directionDeg, 0, 360)) fail('Wind outside published limits');
      this.envWind = {speedMps: wind.speedMps, directionDeg: wind.directionDeg};
    } else {
      this.envWind = {speedMps: 0, directionDeg: 0};
    }
    if (environment !== null) {
      const validated = validateEnvironment(environment);
      const effects = deriveEnvironmentEffects(validated);
      this.envEffects = effects;
      this.envMu = effects.friction ? effects.friction.effectiveMu : null;
      this.envGrade = effects.road ? effects.road.gradeAccelerationMps2 : 0;
      this.envAmbientC = effects.weather ? effects.weather.ambientC : 20;
    } else {
      this.envEffects = null; this.envMu = null; this.envGrade = 0; this.envAmbientC = 20;
    }
    if (!finite(chargingPowerKw, 0, 500)) fail('Charging power outside published limits');
    this.chargingPowerKw = chargingPowerKw;
    this.powertrain = model === FULL_MODEL
      ? createPowertrainModel(powertrainConfig === null || powertrainConfig === undefined ? DEFAULT_POWERTRAIN_CONFIG : mergePowertrainConfig(powertrainConfig))
      : null;
    this.reset();
  }

  // Shared sub-step scaffolding. Subclasses implement substepImpl().
  reset() {
    this.timeMs = 0;
    this.x = 0; this.y = 0;
    this.vx = 0; this.vy = 0; this.yawRate = 0;
    this.heading = 0; this.position = 0;
    this.speed = 0; this.acceleration = 0;
    this.steering = 0; this.brake = 0;
    this.energy = 0;
    this.gradeAccelMps2 = 0;
    this.tireResults = null;
    this.axleLoads = null;
    this.fidelityClamped = {};
    if (this.powertrain) this.powertrain.reset();
    return this.snapshot();
  }

  gradeAlongHeading() {
    // Terrain gradient along the travel direction (kernel x-z plane), or the
    // declared environment grade when no heightfield is set. Terrain wins.
    if (this.terrain) {
      const dirX = Math.cos(this.heading), dirZ = Math.sin(this.heading);
      const probe = 0.5;
      const here = heightfieldSample(this.terrain, this.x, this.y);
      const ahead = heightfieldSample(this.terrain, this.x + dirX * probe, this.y + dirZ * probe);
      const slope = (ahead.height - here.height) / probe;
      return G * slope;
    }
    return this.envGrade;
  }

  // Signed §13 wind component along the travel direction (m/s): positive when
  // the wind blows toward the way the vehicle points (a tailwind). Vehicle
  // heading is CCW from +x (east); the wind bearing is CW from north (+y), so
  // the projection onto the travel direction reduces to speed*sin(bearing+heading).
  windAlongHeadingMps() {
    const {speedMps, directionDeg} = this.envWind;
    if (speedMps === 0) return 0;
    return speedMps * Math.sin((directionDeg + this.heading * 180 / Math.PI) * Math.PI / 180);
  }

  step(p, input) {
    const { throttle, brake, steering, friction = 1 } = input ?? {};
    if (!finite(throttle, 0, 1) || !finite(brake, 0, 1) || !finite(steering, -1, 1) || !finite(friction, 0.1, 1)) fail('Dynamic vehicle input outside published domain');
    const { mass, drag, traction } = p.parameters;
    if (!finite(mass, 100, 50000) || !finite(drag, 0, 2) || !finite(traction, 0, 15)) fail('Vehicle parameters outside published domain');
    const a = availability(p);
    const t = a.drive ? throttle : 0, b = a.brake ? brake : 0, steer = a.steer ? steering : 0;
    // Effective friction: input multiplier, tire peak and environment band.
    let mu = Math.min(friction, this.params.tirePeakFriction);
    if (this.envMu !== null) mu = Math.min(mu, this.envMu);
    this.fidelityClamped = {};
    const dtMs = 100;
    const n = Math.round(dtMs / SUBSTEP_MS);
    for (let i = 0; i < n; i++) this.substepImpl(p, { mass, drag, traction }, { t, b, steer, mu }, SUBSTEP_MS / 1000);
    this.timeMs += dtMs;
    return this.snapshot();
  }

  snapshot() { throw new Error('subclass'); }
  substepImpl() { throw new Error('subclass'); }
}

/* ------------------------------------------------------------------ */
/* planar-dynamic/1: 3-DOF planar bicycle dynamics                    */
/* ------------------------------------------------------------------ */

export class PlanarDynamicProvider extends DynamicVehicleProviderBase {
  constructor(options = {}) { super(PLANAR_MODEL, options); }

  substepImpl(p, v, cmd, dt) {
    const { mass, drag, traction } = v;
    const par = this.params;
    const L = par.wheelbaseM, T = par.trackWidthM, h = par.cogHeightM;
    const Lf = L * par.cogToFrontRatio, Lr = L - Lf;
    const Iz = mass * (L * L + T * T) / 12; // published educational estimate
    // Longitudinal accelerations in force terms.
    const fDrive = cmd.t * traction * mass * cmd.mu; // traction is a published max-acceleration parameter
    const fBrake = cmd.b * par.brakeDecelerationMps2 * mass * Math.min(cmd.mu, 1);
    const airSpeed = this.vx - this.windAlongHeadingMps();
    const fAero = 0.5 * par.airDensityKgM3 * drag * airSpeed * Math.abs(airSpeed);
    const fRoll = Math.abs(this.vx) > 0.05 ? par.rollingResistanceCoefficient * mass * G * Math.sign(this.vx) : 0;
    const gradeAccel = this.gradeAlongHeading();
    const fGrade = -mass * gradeAccel;
    const ax = (fDrive - fBrake - fAero - fRoll + fGrade) / mass;
    // Vertical loads with longitudinal weight transfer (static + transfer).
    let fzFront = mass * G * (1 - par.cogToFrontRatio) - mass * ax * h / L;
    let fzRear = mass * G * par.cogToFrontRatio + mass * ax * h / L;
    fzFront = Math.max(0, fzFront); fzRear = Math.max(0, fzRear);
    // Slip-angle feed (positive = left turn) per axle.
    const delta = cmd.steer * par.maxSteeringRad;
    const lowSpeed = this.vx < 0.5;
    const feedFront = lowSpeed ? 0 : delta - Math.atan((this.vy + this.yawRate * Lf) / this.vx);
    const feedRear = lowSpeed ? 0 : -Math.atan((this.vy - this.yawRate * Lr) / this.vx);
    // Admitted linear-slip tire per axle, clamped into the fixture's range.
    const ca = stabilityLimitedStiffness(this.fidelityClamped, par, mass, this.vx, dt);
    const tireParams = { corneringStiffness: ca.front, peakFriction: clamp(cmd.mu, 0.1, 1.5), ratedLoad: clampInput(this.fidelityClamped, 'ratedLoadFront', fzFront, [500, 20000]) };
    const tireParamsR = { corneringStiffness: ca.rear, peakFriction: clamp(cmd.mu, 0.1, 1.5), ratedLoad: clampInput(this.fidelityClamped, 'ratedLoadRear', fzRear, [500, 20000]) };
    const slipFront = clampInput(this.fidelityClamped, 'slipAngleFront', feedFront, TIRE_LIMITS.slipAngleRad);
    const slipRear = clampInput(this.fidelityClamped, 'slipAngleRear', feedRear, TIRE_LIMITS.slipAngleRad);
    const loadFront = clampInput(this.fidelityClamped, 'verticalLoadFront', fzFront, TIRE_LIMITS.verticalLoadN);
    const loadRear = clampInput(this.fidelityClamped, 'verticalLoadRear', fzRear, TIRE_LIMITS.verticalLoadN);
    const tireFront = evaluateDynamics('tire', tireParams, { slipAngle: slipFront, verticalLoad: loadFront });
    const tireRear = evaluateDynamics('tire', tireParamsR, { slipAngle: slipRear, verticalLoad: loadRear });
    const fyFront = tireFront.lateralForceN, fyRear = tireRear.lateralForceN;
    this.tireResults = { front: { ...tireFront, slipAngleFeedRad: feedFront }, rear: { ...tireRear, slipAngleFeedRad: feedRear } };
    this.axleLoads = { frontN: fzFront, rearN: fzRear, weightTransferN: mass * ax * h / L };
    // Integrate (semi-implicit Euler).
    this.vx = clamp(this.vx + ax * dt, 0, par.maxSpeedMps);
    this.vy += ((fyFront * Math.cos(delta) + fyRear) / mass - this.vx * this.yawRate) * dt;
    this.yawRate += (Lf * fyFront * Math.cos(delta) - Lr * fyRear) / Iz * dt;
    this.heading += this.yawRate * dt;
    const speed = Math.hypot(this.vx, this.vy);
    const distance = speed * dt;
    this.x += (this.vx * Math.cos(this.heading) - this.vy * Math.sin(this.heading)) * dt;
    this.y += (this.vx * Math.sin(this.heading) + this.vy * Math.cos(this.heading)) * dt;
    this.position += distance;
    this.acceleration = ax;
    this.speed = speed;
    this.steering = cmd.steer; this.brake = cmd.b;
    // Energy: positive mechanical traction work (kWh, estimate), same semantics
    // as the retained si-motion tier; the full tier reports battery energy.
    this.energy = (this.energy ?? 0) + fDrive * distance / 3.6e6;
    this.gradeAccelMps2 = gradeAccel;
    if (![this.vx, this.vy, this.yawRate, this.heading, this.x, this.y, this.energy].every(Number.isFinite)) fail('Nonfinite planar dynamic state');
  }

  snapshot() {
    return JSON.parse(JSON.stringify({
      model: this.model, timeMs: this.timeMs,
      speed: this.speed ?? 0, acceleration: this.acceleration ?? 0,
      steering: this.steering ?? 0, brake: this.brake ?? 0,
      position: this.position ?? 0, heading: this.heading ?? 0,
      energy: this.energy ?? 0,
      x: this.x, y: this.y, z: 0, pitch: 0, roll: 0,
      lateralVelocityMps: this.vy ?? 0, yawRate: this.yawRate ?? 0,
      axleLoads: this.axleLoads ?? null, tire: this.tireResults ?? null,
      gradeAccelMps2: this.gradeAccelMps2 ?? 0,
      energySemantics: 'positive mechanical traction work (kWh, estimate); not battery or fuel consumption',
      fidelityClamped: this.fidelityClamped
    }));
  }
}

/* ------------------------------------------------------------------ */
/* full-dynamic/1: 4-wheel dynamics with suspension and powertrain    */
/* ------------------------------------------------------------------ */

const WHEEL_ORDER = Object.freeze(['front-left', 'front-right', 'rear-left', 'rear-right']);

export class FullDynamicProvider extends DynamicVehicleProviderBase {
  constructor(options = {}) {
    super(FULL_MODEL, options);
    // Per-corner suspension states (deviation coordinates: static sag absorbed).
    this.suspension = WHEEL_ORDER.map(() => ({ velocity: 0, displacement: 0 }));
    this.wheelSpeeds = [0, 0, 0, 0]; // rad/s
    this.z = 0; this.vz = 0;               // heave deviation and velocity
    this.pitch = 0; this.pitchRate = 0;    // + nose up
    this.roll = 0; this.rollRate = 0;      // + left side up
    this.wheelForces = null; this.suspensionResults = null; this.powertrainResult = null;
  }

  reset() {
    super.reset();
    this.suspension = WHEEL_ORDER.map(() => ({ velocity: 0, displacement: 0 }));
    this.wheelSpeeds = [0, 0, 0, 0];
    this.z = 0; this.vz = 0; this.pitch = 0; this.pitchRate = 0; this.roll = 0; this.rollRate = 0;
    this.wheelForces = null; this.suspensionResults = null; this.powertrainResult = null;
  }

  #wheelPositions() {
    const par = this.params;
    const Lf = par.wheelbaseM * par.cogToFrontRatio, Lr = par.wheelbaseM - Lf, halfT = par.trackWidthM / 2;
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    // Kernel mapping: vehicle x -> kernel x, vehicle y (north) -> kernel z.
    return [
      { x: this.x + cos * Lf - sin * halfT, z: this.y + sin * Lf + cos * halfT }, // front-left
      { x: this.x + cos * Lf + sin * halfT, z: this.y + sin * Lf - cos * halfT }, // front-right
      { x: this.x - cos * Lr - sin * halfT, z: this.y - sin * Lr + cos * halfT }, // rear-left
      { x: this.x - cos * Lr + sin * halfT, z: this.y - sin * Lr - cos * halfT }  // rear-right
    ];
  }

  substepImpl(p, v, cmd, dt) {
    const { mass, drag, traction } = v;
    const par = this.params;
    const L = par.wheelbaseM, T = par.trackWidthM, h = par.cogHeightM;
    const Lf = L * par.cogToFrontRatio, Lr = L - Lf, halfT = T / 2;
    const R = par.wheelRadiusM, Iw = par.wheelInertiaKgM2;
    // Wheel surface speed is bounded by the tire model's published slip-ratio
    // speed domain (TIRE_LIMITS.maxSpeedMpsForSlipRatio); beyond it the model
    // refuses to evaluate, so the wheel speed is clamped and flagged there.
    const omegaMax = TIRE_LIMITS.maxSpeedMpsForSlipRatio / R;
    const Iz = mass * (L * L + T * T) / 12;
    const Ipitch = mass * L * L / 12, Iroll = mass * T * T / 12; // published estimates
    const flags = this.fidelityClamped;
    const sprungPerCorner = clampInput(flags, 'suspensionSprungMass', mass / 4, [100, 2000]);
    const wheels = this.#wheelPositions();
    const delta = cmd.steer * par.maxSteeringRad;
    const lowSpeed = this.vx < 0.5;

    // ---- per-corner suspension (admitted quarter-car fixture) ----------------
    const leverF = [Lf, Lf, -Lr, -Lr];        // + front
    const leverR = [halfT, -halfT, halfT, -halfT]; // + left
    const ground = wheels.map(w => this.terrain ? heightfieldSample(this.terrain, w.x, w.z) : { height: 0, normal: [0, 1, 0] });
    const ride = par.staticRideHeightM + this.z;
    const suspensionResults = [];
    const cornerAccel = [0, 0, 0, 0];
    const grounded = [false, false, false, false];
    for (let i = 0; i < 4; i++) {
      const gap = ride - ground[i].height; // wheel-centre height above ground
      grounded[i] = gap <= R + par.suspensionTravelM && gap >= -R;
      const st = this.suspension[i];
      if (!grounded[i]) {
        // Airborne: published exception — the contact fixture is not evaluated;
        // the corner falls freely under gravity.
        st.velocity -= G * dt;
        st.displacement = clamp(st.displacement + st.velocity * dt, -1, 1);
        cornerAccel[i] = -G;
        suspensionResults.push({ model: 'quarter-car-step/1', grounded: false, accelerationMps2: cornerAccel[i] });
        continue;
      }
      // Damper velocity at the corner: body vertical velocity plus attitude-rate
      // contributions at the corner offsets (front lever, left lever).
      const bodyVelocity = clampInput(flags, 'suspensionBodyVelocity' + i, this.vz + this.pitchRate * leverF[i] + this.rollRate * leverR[i], [-5, 5]);
      const bodyDisplacement = clampInput(flags, 'suspensionBodyDisplacement' + i, clamp(this.z + this.pitch * leverF[i] + this.roll * leverR[i], -1, 1), [-1, 1]);
      const roadDisplacement = clampInput(flags, 'suspensionRoadDisplacement' + i, clamp(ground[i].height, -0.5, 0.5), [-0.5, 0.5]);
      const res = evaluateDynamics('suspension',
        { springRate: par.suspensionSpringRateNPerM, damping: par.suspensionDampingNsPerM, sprungMass: sprungPerCorner, unsprungMass: par.unsprungMassKg },
        { roadDisplacement, bodyVelocity, bodyDisplacement, dtMs: SUBSTEP_MS });
      st.velocity = res.bodyVelocityMps;
      st.displacement = res.bodyDisplacementM;
      cornerAccel[i] = res.accelerationMps2;
      suspensionResults.push({ ...res, grounded: true });
    }
    this.suspensionResults = suspensionResults;

    // ---- heave / pitch / roll from the corner accelerations -------------------
    const az = cornerAccel.reduce((s, a) => s + a, 0) / 4;
    const pitchAccel = cornerAccel.reduce((s, a, i) => s + a * sprungPerCorner * leverF[i], 0) / Ipitch;
    const rollAccel = cornerAccel.reduce((s, a, i) => s + a * sprungPerCorner * leverR[i], 0) / Iroll;
    this.vz += az * dt; this.z = clamp(this.z + this.vz * dt, -VEHICLE_LIMITS.maxHeaveM, VEHICLE_LIMITS.maxHeaveM);
    this.pitchRate += pitchAccel * dt; this.pitch = clamp(this.pitch + this.pitchRate * dt, -VEHICLE_LIMITS.maxPitchRollRad, VEHICLE_LIMITS.maxPitchRollRad);
    this.rollRate += rollAccel * dt; this.roll = clamp(this.roll + this.rollRate * dt, -VEHICLE_LIMITS.maxPitchRollRad, VEHICLE_LIMITS.maxPitchRollRad);
    if (Math.abs(this.pitch) >= VEHICLE_LIMITS.maxPitchRollRad || Math.abs(this.roll) >= VEHICLE_LIMITS.maxPitchRollRad) flags.attitudeLimit = true;

    // ---- powertrain (wires the powertrain/energy/thermal fixtures) ------------
    const gradeAccel = this.gradeAlongHeading();
    const meanWheelRpm = this.wheelSpeeds.reduce((s, w) => s + w, 0) / 4 * 60 / (2 * Math.PI);
    const demandedDriveTorque = cmd.t * this.#maxDriveTorque(mass, traction);
    const demandedBrakeTorque = cmd.b * par.brakeDecelerationMps2 * mass * Math.min(cmd.mu, 1) * R;
    if (demandedDriveTorque > 200000) flags.powertrainTorqueDemand = true;
    this.powertrainResult = this.powertrain.step({
      driveTorqueNm: Math.min(demandedDriveTorque, 200000),
      brakeTorqueNm: Math.min(demandedBrakeTorque, 200000),
      wheelSpeedRpm: clampInput(flags, 'powertrainWheelSpeedRpm', meanWheelRpm, [0, 3000]),
      vehicleSpeedMps: clamp(this.vx, 0, 90),
      dtMs: SUBSTEP_MS,
      ambientC: this.envAmbientC,
      chargingPowerKw: this.chargingPowerKw
    });

    // ---- provisional longitudinal acceleration for the load-transfer split ----
    const fDriveProv = cmd.t * traction * mass * cmd.mu;
    const fBrakeProv = cmd.b * par.brakeDecelerationMps2 * mass * Math.min(cmd.mu, 1);
    const airSpeedProv = this.vx - this.windAlongHeadingMps();
    const fAeroProv = 0.5 * par.airDensityKgM3 * drag * airSpeedProv * Math.abs(airSpeedProv);
    const fRollProv = Math.abs(this.vx) > 0.05 ? par.rollingResistanceCoefficient * mass * G * Math.sign(this.vx) : 0;
    const axEst = (fDriveProv - fBrakeProv - fAeroProv - fRollProv - mass * gradeAccel) / mass;
    const ayEst = lowSpeed ? 0 : this.vx * this.yawRate;
    const staticFront = mass * G * (1 - par.cogToFrontRatio), staticRear = mass * G * par.cogToFrontRatio;
    const transferX = mass * axEst * h / L, transferY = mass * ayEst * h / T;
    const fz = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = i % 2 === 0;
      let load = (front ? staticFront : staticRear) / 2
        + (front ? -transferX : transferX) / 2
        + (left ? -transferY : transferY) / 2
        + sprungPerCorner * cornerAccel[i];
      load = clampInput(flags, 'verticalLoad' + i, load, TIRE_LIMITS.verticalLoadN);
      fz[i] = Math.max(0, load);
    }

    // ---- per-wheel longitudinal forces (magic-formula-lite) -------------------
    const driveTorquePerWheel = this.powertrainResult.driveTorqueNm / 2; // published AWD 50/50 split
    const brakeForcePerWheel = cmd.b * par.brakeDecelerationMps2 * mass * Math.min(cmd.mu, 1) / 4;
    const brakeTorquePerWheel = brakeForcePerWheel * R;
    const fx = [0, 0, 0, 0], fy = [0, 0, 0, 0];
    const slipKappas = [0, 0, 0, 0];
    // Published low-speed exception: below the slip-ratio speed floor (0.5 m/s)
    // the wheel is kinematically rolled and the longitudinal force is the
    // applied wheel torque limited by the friction capacity. The slip-ratio
    // curve is not evaluated there because its floor would otherwise amplify
    // tiny wheel/vehicle speed differences into large spurious forces. Above
    // the floor the body force is evaluated at the SOLVED slip state (see the
    // friction-circle loop below), never at a stale pre-solve slip, so a mode
    // transition cannot kick the body with a spurious force.
    const lowSpeedLongitudinal = Math.abs(this.vx) < 0.5;
    for (let i = 0; i < 4; i++) {
      if (!grounded[i] || !lowSpeedLongitudinal) continue;
      this.wheelSpeeds[i] = Math.max(0, this.vx / R);
      const capacityN = cmd.mu * fz[i];
      const appliedN = (driveTorquePerWheel - (cmd.b > 0 ? brakeTorquePerWheel : 0)) / R;
      fx[i] = clamp(appliedN, -capacityN, capacityN);
      slipKappas[i] = 0;
    }

    // ---- per-axle lateral forces (admitted linear-slip fixture) ----------------
    const feedFront = lowSpeed ? 0 : delta - Math.atan((this.vy + this.yawRate * Lf) / this.vx);
    const feedRear = lowSpeed ? 0 : -Math.atan((this.vy - this.yawRate * Lr) / this.vx);
    const slipFront = clampInput(flags, 'slipAngleFront', feedFront, TIRE_LIMITS.slipAngleRad);
    const slipRear = clampInput(flags, 'slipAngleRear', feedRear, TIRE_LIMITS.slipAngleRad);
    const ca = stabilityLimitedStiffness(flags, par, mass, this.vx, dt);
    const tireFront = evaluateDynamics('tire',
      { corneringStiffness: ca.front, peakFriction: clamp(cmd.mu, 0.1, 1.5), ratedLoad: clampInput(flags, 'ratedLoadFront', fz[0] + fz[1], [500, 20000]) },
      { slipAngle: slipFront, verticalLoad: clampInput(flags, 'lateralLoadFront', fz[0] + fz[1], TIRE_LIMITS.verticalLoadN) });
    const tireRear = evaluateDynamics('tire',
      { corneringStiffness: ca.rear, peakFriction: clamp(cmd.mu, 0.1, 1.5), ratedLoad: clampInput(flags, 'ratedLoadRear', fz[2] + fz[3], [500, 20000]) },
      { slipAngle: slipRear, verticalLoad: clampInput(flags, 'lateralLoadRear', fz[2] + fz[3], TIRE_LIMITS.verticalLoadN) });
    this.tireResults = { front: { ...tireFront, slipAngleFeedRad: feedFront }, rear: { ...tireRear, slipAngleFeedRad: feedRear } };
    for (let i = 0; i < 4; i++) fy[i] = (i < 2 ? tireFront.lateralForceN : tireRear.lateralForceN) / 2;

    // ---- friction-circle combination and wheel-speed dynamics ------------------
    const combined = [];
    for (let i = 0; i < 4; i++) {
      if (!grounded[i]) { combined.push({ longitudinalN: 0, lateralN: 0, saturated: false }); continue; }
      if (lowSpeedLongitudinal) {
        const circleLow = combineFrictionCircle({ longitudinalN: fx[i], lateralN: fy[i], capacityN: cmd.mu * fz[i] });
        if (circleLow.saturated) flags.frictionCircle = true;
        combined.push(circleLow);
        fx[i] = circleLow.longitudinalN; fy[i] = circleLow.lateralN;
        continue;
      }
      // Published traction-control heuristic: per-wheel drive torque is capped
      // at the tire's friction capacity mu*Fz*R. The cap is recorded as a flag.
      const capacityNm = cmd.mu * fz[i] * R;
      const drive = Math.min(driveTorquePerWheel, capacityNm);
      if (driveTorquePerWheel > capacityNm + 1e-9) flags.tractionControl = true;
      const brake = cmd.b > 0 ? brakeTorquePerWheel : 0;
      const fyI = fy[i];
      const muI = clamp(cmd.mu, TIRE_LIMITS.friction[0], TIRE_LIMITS.friction[1]);
      // Backward-Euler wheel update solved in slip-ratio space. With v fixed
      // over the sub-step, omega = (v + kappa*K)/R is an exact inversion of
      // the published slip ratio (K = max(|v|, vFloor)), so the stiff wheel
      // ODE becomes the scalar equation
      //   H(kappa) = kappa*K/R + (dt*R/Iw)*f(kappa)
      //             - (omega_old - v/R + dt*(drive - brake)/Iw) = 0,
      // which correctly carries the vehicle-speed change across sub-steps.
      // H is scanned on a bounded grid for the sign-change bracket nearest
      // the previous slip state and refined by bisection — deterministic,
      // derivative-free, no iteration traps. With no interior bracket the
      // state saturates: H > 0 everywhere is a wheel lock (kappa = -1),
      // H < 0 everywhere is unlimited spin (kappa = +1).
      const v = this.vx;
      const K = Math.max(Math.abs(v), 0.5);
      const wOld = this.wheelSpeeds[i];
      const kappaOld = clamp((wOld * R - v) / K, -1, 1);
      const forceAt = kappa => {
        const f = magicFormulaForce({ friction: muI, verticalLoadN: fz[i], slip: clamp(kappa, -1, 1) });
        return combineFrictionCircle({ longitudinalN: f, lateralN: fyI, capacityN: cmd.mu * fz[i] }).longitudinalN;
      };
      const A = wOld - v / R + dt * (drive - brake) / Iw;
      const H = kappa => kappa * K / R + dt * R * forceAt(kappa) / Iw - A;
      const GRID = 41, STEP = 2 / (GRID - 1);
      let bracket = null, bestDist = Infinity;
      let prevK = -1, prevH = H(prevK);
      for (let gi = 1; gi < GRID; gi++) {
        const k = -1 + STEP * gi;
        const h = H(k);
        if ((prevH <= 0 && h >= 0) || (prevH >= 0 && h <= 0)) {
          const dist = Math.abs((prevK + k) / 2 - kappaOld);
          if (dist < bestDist) { bestDist = dist; bracket = [prevK, k]; }
        }
        prevK = k; prevH = h;
      }
      let kappa;
      if (bracket === null) {
        kappa = H(-1) >= 0 ? -1 : 1; // saturated lock or spin boundary
      } else {
        let a = bracket[0], b = bracket[1], ha = H(a);
        for (let it = 0; it < 40; it++) {
          const m = (a + b) / 2, hm = H(m);
          if (hm === 0) { a = m; b = m; break; }
          if ((ha <= 0) === (hm <= 0)) { a = m; ha = hm; } else { b = m; }
        }
        kappa = (a + b) / 2;
      }
      let w = (v + kappa * K) / R;
      // A braked wheel may not spin backwards while the vehicle moves forward.
      if (w < 0) { w = 0; if (cmd.b > 0) flags.wheelLock = true; }
      if (w >= omegaMax) flags.wheelSpeedLimit = true;
      this.wheelSpeeds[i] = clamp(w, 0, omegaMax);
      // The body's longitudinal force is evaluated at the SOLVED slip state
      // so body and wheel states stay consistent within the sub-step; a mode
      // transition can never kick the body with a stale-slip force.
      slipKappas[i] = clamp(kappa, TIRE_LIMITS.slip[0], TIRE_LIMITS.slip[1]);
      const fSolved = magicFormulaForce({ friction: muI, verticalLoadN: fz[i], slip: slipKappas[i] });
      const circle = combineFrictionCircle({ longitudinalN: fSolved, lateralN: fyI, capacityN: cmd.mu * fz[i] });
      if (circle.saturated) flags.frictionCircle = true;
      combined.push(circle);
      fx[i] = circle.longitudinalN; fy[i] = circle.lateralN;
    }
    this.wheelForces = WHEEL_ORDER.map((id, i) => ({
      id, grounded: grounded[i], verticalLoadN: fz[i], longitudinalN: fx[i], lateralN: fy[i],
      slipRatio: slipKappas[i], wheelSpeedRadPerS: this.wheelSpeeds[i],
      frictionCircleSaturated: combined[i].saturated
    }));

    // ---- body integration -------------------------------------------------------
    const airSpeed = this.vx - this.windAlongHeadingMps();
    const fAero = 0.5 * par.airDensityKgM3 * drag * airSpeed * Math.abs(airSpeed);
    const fRoll = Math.abs(this.vx) > 0.05 ? par.rollingResistanceCoefficient * mass * G * Math.sign(this.vx) : 0;
    const frontFx = fx[0] + fx[1], frontFy = fy[0] + fy[1], rearFx = fx[2] + fx[3], rearFy = fy[2] + fy[3];
    // Front-wheel steer projection: front forces are rotated by delta into the
    // body frame; rear wheels are unswept and contribute their full forces.
    const ax = (frontFx * Math.cos(delta) - frontFy * Math.sin(delta) + rearFx - fAero - fRoll - mass * gradeAccel) / mass;
    const ay = (frontFy * Math.cos(delta) - frontFx * Math.sin(delta) + rearFy) / mass - this.vx * this.yawRate;
    const yawMoment = Lf * (frontFy * Math.cos(delta)) - Lr * rearFy + halfT * ((fx[2] + fx[3]) - (fx[0] + fx[1]));
    this.vx = clamp(this.vx + ax * dt, 0, par.maxSpeedMps);
    if (lowSpeedLongitudinal) this.wheelSpeeds = this.wheelSpeeds.map(() => Math.max(0, this.vx / R));
    this.vy += ay * dt;
    this.yawRate += yawMoment / Iz * dt;
    this.heading += this.yawRate * dt;
    const speed = Math.hypot(this.vx, this.vy);
    const distance = speed * dt;
    this.x += (this.vx * Math.cos(this.heading) - this.vy * Math.sin(this.heading)) * dt;
    this.y += (this.vx * Math.sin(this.heading) + this.vy * Math.cos(this.heading)) * dt;
    this.position += distance;
    this.acceleration = ax; this.speed = speed;
    this.steering = cmd.steer; this.brake = cmd.b;
    this.gradeAccelMps2 = gradeAccel;
    // Energy semantics: net battery electrical energy (kWh, simulated) from the
    // powertrain bookkeeping; ICE/hybrid also carry fuel in state.fuelLitres.
    const pt = this.powertrain.snapshot();
    this.energy = pt.cumulativeElectricalKwh;
    this.stateOfCharge = pt.soc; this.stateOfHealth = pt.soh; this.fuelLitres = pt.fuelLitres;
    if (![this.vx, this.vy, this.yawRate, this.heading, this.x, this.y, this.z, this.pitch, this.roll, this.energy].every(Number.isFinite)) fail('Nonfinite full dynamic state');
  }

  #maxDriveTorque(mass, traction) {
    // Map the project traction parameter (a published max-acceleration value)
    // to a wheel torque at the published wheel radius.
    return traction * mass * this.params.wheelRadiusM;
  }

  snapshot() {
    const pt = this.powertrain.snapshot();
    return JSON.parse(JSON.stringify({
      model: this.model, timeMs: this.timeMs,
      speed: this.speed ?? 0, acceleration: this.acceleration ?? 0,
      steering: this.steering ?? 0, brake: this.brake ?? 0,
      position: this.position ?? 0, heading: this.heading ?? 0,
      energy: this.energy ?? 0,
      x: this.x, y: this.y, z: this.z ?? 0, pitch: this.pitch ?? 0, roll: this.roll ?? 0,
      lateralVelocityMps: this.vy ?? 0, yawRate: this.yawRate ?? 0,
      verticalVelocityMps: this.vz ?? 0, pitchRate: this.pitchRate ?? 0, rollRate: this.rollRate ?? 0,
      wheelForces: this.wheelForces, suspension: this.suspensionResults, tire: this.tireResults ?? null,
      gradeAccelMps2: this.gradeAccelMps2 ?? 0,
      powertrain: {
        type: pt.type, gear: pt.lastResult?.gear ?? null, engineOn: pt.lastResult?.engineOn ?? false,
        stateOfCharge: pt.soc, stateOfHealth: pt.soh, fuelLitres: pt.fuelLitres,
        temperatureC: pt.temperatureC, rangeEstimateKm: pt.lastResult?.rangeEstimateKm ?? null,
        electricalDrawW: pt.lastResult?.electricalDrawW ?? 0,
        regenerativeChargeW: pt.lastResult?.regenerativeChargeW ?? 0,
        sourceKind: 'simulated'
      },
      energySemantics: 'net battery electrical energy (kWh, simulated); ICE/hybrid fuel use is tracked separately and is never measured data',
      fidelityClamped: this.fidelityClamped
    }));
  }
}

export function createDynamicVehicleProvider(model, options = {}) {
  // Regression: the factory used to fall through to the planar tier for any
  // unknown model string instead of refusing it.
  if (![PLANAR_MODEL, FULL_MODEL].includes(model)) fail('Unknown dynamic vehicle model');
  return model === FULL_MODEL ? new FullDynamicProvider(options) : new PlanarDynamicProvider(options);
}

/* ------------------------------------------------------------------ */
/* metadata for the reference provider wiring                         */
/* ------------------------------------------------------------------ */

const BASE_LIMITATIONS = Object.freeze([
  'Uncalibrated educational dynamics model; not physical validation or a safety qualification',
  'Explicit integration with published sub-steps; conditional stability at high cornering stiffness',
  'All fidelity fixture inputs are clamped into published ranges and clamps are recorded'
]);

export const PLANAR_METADATA = Object.freeze({
  vehicleModel: PLANAR_MODEL,
  fidelity: 'Planar 3-DOF dynamic bicycle model with admitted linear-slip tire force and weight transfer',
  limitations: Object.freeze([...BASE_LIMITATIONS,
    'Yaw inertia is a published estimate, not a measured inertia',
    'No wheel-speed, suspension or powertrain states in this tier; energy is mechanical traction work']),
  motionLimits: Object.freeze({ maxSpeedMps: VEHICLE_PHYSICS_DEFAULTS.planarMaxSpeedMps, substepMs: SUBSTEP_MS, ...VEHICLE_PHYSICS_DEFAULTS })
});

export const FULL_METADATA = Object.freeze({
  vehicleModel: FULL_MODEL,
  fidelity: '4-wheel dynamic model: per-wheel slip and magic-formula-lite tire force, quarter-car suspension, heave/pitch/roll, configurable powertrain with regenerative braking',
  limitations: Object.freeze([...BASE_LIMITATIONS,
    'Tire model is magic-formula-lite/1 with published educational coefficient defaults, not measured tyre data',
    'Suspension, powertrain, energy and thermal fixtures run per sub-step in contact; airborne corners fall freely (published exception)',
    'Powertrain split rules are published heuristics, not optimised energy management',
    'Heightfield terrain is bilinear; no vehicle-body collision with terrain, only wheel contact']),
  motionLimits: Object.freeze({ maxSpeedMps: VEHICLE_PHYSICS_DEFAULTS.fullMaxSpeedMps, substepMs: SUBSTEP_MS, ...VEHICLE_PHYSICS_DEFAULTS }),
  powertrainTypes: Object.freeze(['ev', 'ice', 'hybrid']),
  tireModel: TIRE_MODEL
});