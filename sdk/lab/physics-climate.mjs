/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Climate / HVAC simulation model (mission §11 S11-18, owner note: thermal
   model in the powertrain-energy scope).

   This is the owning simulation model behind the twin 'climate' function: a
   single-node cabin thermal model with a bounded HVAC actuator chain. The
   cabin temperature integrates on the admitted 'thermal' dynamics fixture
   (lab/simulation-fidelity.mjs first-order-lag/1); the HVAC side owns:

   - a setpoint with a bounded domain and a deadband heater/AC demand law
     (published on/off heuristic, not an OEM climate controller);
   - blower fan percentage bounding both airflow-driven heat delivery and a
     small published blower waste-heat contribution;
   - PTC heater and A/C evaporator power caps with an electrical-energy
     accounting (efficiency estimates, recorded as simulated semantics).

   Determinism: no clock, no randomness; identical inputs give byte-identical
   snapshots. Educational simulation model: uncalibrated, not physical
   validation, not a thermal-comfort qualification. */
import {evaluateDynamics} from './simulation-fidelity.mjs';

export const CLIMATE_MODEL = 'cabin-hvac/1';
/** Published reference temperature delta converting AC cooling conductance
 * into a thermal-power figure (educational heuristic, not a refrigerant spec). */
export const AC_REFERENCE_DELTA_K = 10;

export const CLIMATE_LIMITS = Object.freeze({
  setpointC: Object.freeze([15, 35]),
  blowerPct: Object.freeze([0, 100]),
  heaterMaxW: Object.freeze([0, 15000]),
  acMaxW: Object.freeze([0, 10000]),
  cabinCapacityJPerK: Object.freeze([100, 100000]),
  coolingWPerK: Object.freeze([0.1, 500]),
  ambientC: Object.freeze([-40, 85]),
  solarW: Object.freeze([0, 1500]),
  blowerWasteW: Object.freeze([0, 500]),
  dtMs: Object.freeze([10, 1000]),
  maxSteps: 100000,
  /** Ceiling of the admitted thermal fixture's coolingWPerK parameter. */
  fixtureCoolingWPerK: Object.freeze([0.1, 500])
});

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Create a deterministic cabin HVAC model.
 *
 * @param {object} options — bounded parameters (defaults published below).
 * @returns {object} frozen climate handle.
 */
export function createClimateModel(options = {}) {
  const D = Object.freeze({
    setpointC: 21,
    blowerPct: 40,
    heaterMaxW: 8000,
    acMaxW: 6000,
    cabinCapacityJPerK: 40000,
    coolingWPerK: 80,
    blowerWasteW: 120
  });
  const L = CLIMATE_LIMITS;
  const params = { ...D };
  for (const [k, v] of Object.entries(options)) {
    if (!Object.hasOwn(D, k)) fail('Unknown climate parameter: ' + k);
    if (!finite(v, ...L[k])) fail('Climate parameter outside published limits: ' + k);
    params[k] = v;
  }
  let power = false;
  let cabinC = 20;
  let timeMs = 0, steps = 0;
  let heaterW = 0, acW = 0, acConductanceWPerK = 0, blowerHeatW = 0;
  let energyWh = 0;

  function setPower(on) {
    if (typeof on !== 'boolean') fail('Climate power must be a boolean');
    power = on;
  }
  function setSetpoint(setpointC) {
    if (!finite(setpointC, ...L.setpointC)) fail('Climate setpoint outside published limits: ' + setpointC);
    params.setpointC = setpointC;
  }
  function setBlowerPct(blowerPct) {
    if (!finite(blowerPct, ...L.blowerPct)) fail('Blower percentage outside published limits: ' + blowerPct);
    params.blowerPct = blowerPct;
  }

  function step({dtMs, ambientC, solarW = 0} = {}) {
    if (!finite(dtMs, ...L.dtMs)) fail('Climate step duration outside published domain');
    if (!finite(ambientC, ...L.ambientC)) fail('Ambient temperature outside published domain');
    if (!finite(solarW, ...L.solarW)) fail('Solar load outside published domain');
    steps += 1;
    if (steps > L.maxSteps) fail('Climate step limit exceeded; a fresh model is required');
    if (!power) {
      // HVAC off: the cabin still exchanges heat with ambient + solar through
      // the admitted thermal fixture, with zero actuator power.
      heaterW = 0; acW = 0; acConductanceWPerK = 0; blowerHeatW = 0;
    } else {
      const error = params.setpointC - cabinC;
      const airflow = params.blowerPct / 100;
      // Published deadband demand law: heat above +1 K of undershoot, cool
      // beyond -1 K of overshoot; airflow scales the delivered capacity. This
      // is a bounded on/off heuristic, not an OEM climate controller.
      heaterW = error > 1 ? clamp(params.heaterMaxW * (0.3 + 0.7 * airflow), 0, params.heaterMaxW) : 0;
      // The admitted thermal fixture only admits non-negative heat input, so
      // AC cooling is modelled as additional cabin-to-ambient cooling
      // conductance; a published 10 K reference delta converts the conductance
      // into the thermal-power figure used for the energy accounting.
      // Published limitation: this conductance model cannot pull the cabin
      // below ambient temperature.
      acConductanceWPerK = error < -1
        ? clamp(params.acMaxW / AC_REFERENCE_DELTA_K * (0.3 + 0.7 * airflow), 0, CLIMATE_LIMITS.fixtureCoolingWPerK[1] - params.coolingWPerK)
        : 0;
      acW = acConductanceWPerK * AC_REFERENCE_DELTA_K;
      blowerHeatW = params.blowerWasteW * airflow * airflow;
      // Electrical accounting: PTC heat ~ 1:1; A/C cooling divided by a
      // published estimate COP of 2.5 (heuristic, recorded as simulated).
      energyWh += (heaterW + acW / 2.5) * (dtMs / 3.6e6);
    }
    const res = evaluateDynamics('thermal',
      {capacityJPerK: params.cabinCapacityJPerK, coolingWPerK: clamp(params.coolingWPerK + acConductanceWPerK, ...CLIMATE_LIMITS.fixtureCoolingWPerK)},
      {ambientC, currentC: cabinC, heatW: heaterW + solarW + blowerHeatW, dtMs});
    cabinC = res.temperatureC;
    timeMs += dtMs;
    return {temperatureC: cabinC, heaterW, acW, blowerHeatW, solarW, ambientC};
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({
      model: CLIMATE_MODEL,
      timeMs,
      power,
      setpointC: params.setpointC,
      blowerPct: params.blowerPct,
      cabinTemperatureC: cabinC,
      heaterW,
      acW,
      blowerHeatW,
      cumulativeElectricalWh: energyWh,
      sourceKind: 'simulated',
      energySemantics: 'cumulative HVAC electrical energy (Wh, simulated) from published heuristic efficiencies; not measured consumption',
      limitations: Object.freeze([
        'Single-node cabin thermal model on the admitted first-order-lag/1 fixture; uncalibrated, not physical validation',
        'Deadband demand law and COP are published heuristics, not an OEM climate controller',
        'No humidity, defog, zone or refrigerant-cycle semantics exist in this model'
      ])
    }));
  }

  return Object.freeze({model: CLIMATE_MODEL, params: Object.freeze({...params}), setPower, setSetpoint, setBlowerPct, step, snapshot});
}