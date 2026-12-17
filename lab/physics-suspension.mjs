/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Suspension owning model (mission §16 vehicle-dynamics depth and §11 S11-10).

   This is the owning simulation model behind the twin 'suspension' function.
   It is a four-corner quarter-car suspension built on the admitted
   'suspension' dynamics fixture (lab/simulation-fidelity.mjs
   quarter-car-step/1): every corner step runs the admitted fixture, never a
   private force law. On top of the fixture it owns:

   - damping-mode selection (comfort / standard / sport) as a published,
     bounded multiplier on the fixture damping parameter (a heuristic mode
     map, not measured damper curves);
   - a bounded ride-height command with a deterministic slew limit, applied
     as an equilibrium offset so the corner spring force follows it;
   - per-corner road-input admission with published clamps and recorded flags.

   Determinism: no clock, no randomness. Every step is synchronous and the
   same inputs produce byte-identical snapshots. This is an educational
   simulation model: uncalibrated, not physical validation and not a safety
   qualification. */
import {evaluateDynamics} from './simulation-fidelity.mjs';

export const SUSPENSION_MODEL = 'suspension-quarter-car/1';
export const CORNERS = Object.freeze(['front-left', 'front-right', 'rear-left', 'rear-right']);
export const DAMPING_MODES = Object.freeze({comfort: 0.7, standard: 1.0, sport: 1.4});

export const SUSPENSION_LIMITS = Object.freeze({
  springRateNPerM: Object.freeze([5000, 200000]),
  dampingNsPerM: Object.freeze([100, 20000]),
  sprungMassKg: Object.freeze([100, 2000]),
  unsprungMassKg: Object.freeze([20, 400]),
  staticRideHeightM: Object.freeze([0.05, 0.6]),
  travelM: Object.freeze([0.05, 0.5]),
  rideHeightCommandM: Object.freeze([-0.05, 0.05]),
  roadDisplacementM: Object.freeze([-0.5, 0.5]),
  slewMMPerS: 100,
  dtMs: Object.freeze([10, 250]),
  maxSteps: 100000
});

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Clamp one road input into the fixture's published range, recording it. */
function clampRoad(flags, corner, value) {
  const clamped = clamp(value, ...SUSPENSION_LIMITS.roadDisplacementM);
  if (clamped !== value) flags['road' + corner] = true;
  return clamped;
}

/**
 * Create a deterministic four-corner quarter-car suspension model.
 *
 * @param {object} options — bounded parameters (defaults published below).
 * @returns {object} frozen suspension handle.
 */
export function createSuspensionModel(options = {}) {
  const D = Object.freeze({
    springRateNPerM: 35000,
    dampingNsPerM: 4000,
    sprungMassKg: 400,
    unsprungMassKg: 40,
    staticRideHeightM: 0.43,
    travelM: 0.25
  });
  const L = SUSPENSION_LIMITS;
  const params = { ...D };
  for (const [k, v] of Object.entries(options)) {
    if (!Object.hasOwn(D, k)) fail('Unknown suspension parameter: ' + k);
    if (!finite(v, ...L[k])) fail('Suspension parameter outside published limits: ' + k);
    params[k] = v;
  }
  const modeMultiplier = Object.fromEntries(
    Object.entries(DAMPING_MODES).map(([m, k]) => {
      const d = clamp(params.dampingNsPerM * k, ...L.dampingNsPerM);
      return [m, d];
    })
  );

  let timeMs = 0, steps = 0;
  let mode = 'standard';
  let rideHeightOffsetM = 0, targetRideHeightOffsetM = 0;
  const corners = new Map(CORNERS.map(id => [id, {displacementM: 0, velocityMps: 0, accelerationMps2: 0, dampingRatio: null, clamped: false}]));
  let lastClamped = {};

  function setMode(next) {
    if (!Object.hasOwn(DAMPING_MODES, next)) fail('Unknown damping mode: ' + JSON.stringify(next));
    mode = next;
  }

  function setRideHeightCommand(offsetM) {
    if (!finite(offsetM, ...L.rideHeightCommandM)) fail('Ride-height command outside published limits: ' + offsetM);
    targetRideHeightOffsetM = offsetM;
  }

  function step({dtMs, roadDisplacementM = {}} = {}) {
    if (!finite(dtMs, ...L.dtMs)) fail('Suspension step duration outside published domain');
    steps += 1;
    if (steps > L.maxSteps) fail('Suspension step limit exceeded; a fresh model is required');
    // Deterministic slew: the equilibrium offset moves toward the command by at
    // most slewMMPerS * dt each step, so a command can never teleport the body.
    const maxSlewM = L.slewMMPerS / 1000 * (dtMs / 1000);
    const delta = clamp(targetRideHeightOffsetM - rideHeightOffsetM, -maxSlewM, maxSlewM);
    rideHeightOffsetM += delta;
    const damping = modeMultiplier[mode];
    const flags = {};
    const results = [];
    for (const id of CORNERS) {
      const raw = Object.hasOwn(roadDisplacementM, id) ? roadDisplacementM[id] : 0;
      if (typeof raw !== 'number' || !Number.isFinite(raw)) fail('Road displacement for ' + id + ' must be a finite number');
      const road = clampRoad(flags, id, raw);
      const state = corners.get(id);
      const res = evaluateDynamics('suspension',
        {springRate: params.springRateNPerM, damping, sprungMass: params.sprungMassKg, unsprungMass: params.unsprungMassKg},
        {
          // The ride-height equilibrium offset acts on the spring deflection as
          // a bounded road-equivalent displacement.
          roadDisplacement: clamp(road + rideHeightOffsetM, ...SUSPENSION_LIMITS.roadDisplacementM),
          bodyVelocity: state.velocityMps,
          bodyDisplacement: state.displacementM,
          dtMs
        });
      state.velocityMps = res.bodyVelocityMps;
      state.displacementM = res.bodyDisplacementM;
      state.accelerationMps2 = res.accelerationMps2;
      state.dampingRatio = res.dampingRatio;
      state.clamped = Object.hasOwn(flags, 'road' + id);
      results.push({id, ...res});
    }
    lastClamped = flags;
    timeMs += dtMs;
    return results;
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({
      model: SUSPENSION_MODEL,
      timeMs,
      mode,
      dampingNsPerMEffective: modeMultiplier[mode],
      rideHeightOffsetM,
      targetRideHeightOffsetM,
      corners: CORNERS.map(id => ({id, ...corners.get(id)})),
      clampedInputs: lastClamped,
      sourceKind: 'simulated',
      limitations: Object.freeze([
        'Educational quarter-car model on the admitted quarter-car-step/1 fixture; uncalibrated, not physical validation',
        'Damping modes are published heuristic multipliers, not measured damper characteristics',
        'Ride-height command is an equilibrium offset with a deterministic slew limit, not a real height-control valve model'
      ])
    }));
  }

  return Object.freeze({model: SUSPENSION_MODEL, params: Object.freeze(params), setMode, setRideHeightCommand, step, snapshot});
}