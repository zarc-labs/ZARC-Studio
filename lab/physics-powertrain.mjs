// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Configurable powertrain and energy models for mission §17 (S17-01..15).

   EV, ICE and rule-based hybrid powertrains with transmission, regenerative
   braking, battery state of charge / state of health, voltage-current,
   consumption, charging, thermal behaviour, auxiliary loads, efficiency,
   range estimation and power distribution.

   Honesty rules (absolute, published in every result):
   - Every emitted quantity is sourceKind:'simulated'. Range estimates and
     state-of-health are additionally tagged 'estimated'. Nothing is ever
     tagged 'measured': no measured data exists in this repository.
   - The model wires the admitted declarative fidelity fixtures
     (simulation-fidelity.mjs) into the run loop: 'powertrain'
     (efficiency-map/1) converts motor mechanical power to electrical draw,
     'energy' (battery-bounds/1) bounds the discharge against the SoC band and
     'thermal' (first-order-lag/1) integrates powertrain temperature. Inputs
     outside a fixture's published range are clamped and the clamp is recorded;
     fixtures are never bypassed silently.
   - The hybrid split is a published rule (electric below the motor peak,
     engine assist above), not an optimised energy management strategy.
   - ICE fuel use uses published lower-heating-value constants (gasoline
     32 MJ/l, diesel 35.8 MJ/l); these are educational constants, not fuel
     measurements.
   - SoH is a linear empirical fade model (cycle throughput + calendar hours);
     it is an estimate, never a measurement. */

import { evaluateDynamics } from './simulation-fidelity.mjs';

export const POWERTRAIN_TYPES = Object.freeze(['ev', 'ice', 'hybrid']);
export const FUEL_LHV = Object.freeze({ gasoline: 32e6, diesel: 35.8e6 }); // J per litre, published constants

export const POWERTRAIN_LIMITS = Object.freeze({
  capacityKwh: [1, 200],
  nominalVoltageV: [12, 1000],
  soc: [0, 1],
  socFloor: [0, 0.4],
  socCeiling: [0.6, 1],
  dischargeC: [0.5, 20],
  chargeC: [0.1, 10],
  internalResistanceOhm: [0, 2],
  motorPeakPowerKw: [1, 2000],
  // Motor torque/rpm bounds keep the efficiency-map/1 fixture admissible
  // (its published parameter ranges are torque 20..1000 Nm, speed 1000..20000 rpm).
  motorPeakTorqueNm: [20, 1000],
  motorMaxRpm: [1000, 20000],
  peakEfficiency: [0.2, 0.99],
  enginePeakPowerKw: [1, 500],
  enginePeakTorqueNm: [10, 1000],
  engineEfficiency: [0.15, 0.5],
  engineRpm: [500, 12000],
  idleFuelLitresPerHour: [0, 10],
  gearRatio: [0.5, 15],
  gearCount: [1, 8],
  finalDrive: [0.5, 10],
  transmissionEfficiency: [0.7, 0.99],
  regenPowerKw: [0, 2000],
  regenEfficiency: [0.3, 0.99],
  regenMinSpeedMps: [0, 20],
  auxiliaryPowerW: [0, 5000],
  thermalCapacityJPerK: [100, 100000],
  thermalCoolingWPerK: [0.1, 500],
  ambientC: [-40, 85],
  wheelRadiusM: [0.15, 0.6],
  cycleFadePerKwh: [0, 1e-3],
  calendarFadePerHour: [0, 1e-4],
  minSoh: [0.5, 1],
  fuelLitres: [0, 200],
  // Step torque bounds cover heavy-vehicle demand (e.g. 15 m/s^2 on a
  // 50,000 kg mass through a 0.33 m wheel radius is ~250,000 Nm at the wheels).
  stepDriveTorqueNm: [0, 200000],
  stepBrakeTorqueNm: [0, 200000],
  stepWheelSpeedRpm: [0, 3000],
  stepVehicleSpeedMps: [0, 90],
  stepDtMs: [10, 250],
  chargingPowerKw: [0, 500],
  chargingMaxSpeedMps: 0.5
});

export const DEFAULT_POWERTRAIN_CONFIG = Object.freeze({
  type: 'ev',
  battery: { capacityKwh: 60, nominalVoltageV: 400, initialSoc: 0.8, socFloor: 0.05, socCeiling: 1, maxDischargeC: 4, maxChargeC: 2, internalResistanceOhm: 0.05 },
  motor: { peakPowerKw: 150, peakTorqueNm: 320, maxRpm: 16000, peakEfficiency: 0.92 },
  engine: { maxPowerKw: 100, maxTorqueNm: 220, peakEfficiency: 0.34, idleFuelLitresPerHour: 0.8, fuel: 'gasoline', minRpm: 800, maxRpm: 6000 },
  transmission: { gearRatios: [3.5, 2.1, 1.2, 0.9], finalDrive: 3.7, efficiency: 0.95 },
  regen: { maxPowerKw: 80, efficiency: 0.6, minSpeedMps: 2 },
  auxiliary: { powerW: 800 },
  thermal: { capacityJPerK: 40000, coolingWPerK: 80, initialC: 25 },
  wheel: { radiusM: 0.33 },
  soh: { cycleFadePerKwh: 2e-5, calendarFadePerHour: 1e-6, minSoh: 0.6 },
  fuelTank: { initialLitres: 50 }
});

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && [Object.prototype, null].includes(Object.getPrototypeOf(x));

function validateConfig(config) {
  if (!plain(config)) fail('Powertrain config must be a plain object');
  const L = POWERTRAIN_LIMITS;
  if (!POWERTRAIN_TYPES.includes(config.type)) fail('Unknown powertrain type');
  const b = config.battery, m = config.motor, e = config.engine, t = config.transmission;
  if (config.type !== 'ice') {
    if (!b || !finite(b.capacityKwh, ...L.capacityKwh) || !finite(b.nominalVoltageV, ...L.nominalVoltageV) ||
        !finite(b.initialSoc, ...L.soc) || !finite(b.socFloor, ...L.socFloor) || !finite(b.socCeiling, ...L.socCeiling) ||
        b.socFloor >= b.socCeiling || b.initialSoc < b.socFloor || b.initialSoc > b.socCeiling ||
        !finite(b.maxDischargeC, ...L.dischargeC) || !finite(b.maxChargeC, ...L.chargeC) || !finite(b.internalResistanceOhm, ...L.internalResistanceOhm)) fail('Invalid battery configuration');
    if (!m || !finite(m.peakPowerKw, ...L.motorPeakPowerKw) || !finite(m.peakTorqueNm, ...L.motorPeakTorqueNm) ||
        !finite(m.maxRpm, ...L.motorMaxRpm) || !finite(m.peakEfficiency, ...L.peakEfficiency)) fail('Invalid motor configuration');
    const r = config.regen;
    if (!r || !finite(r.maxPowerKw, ...L.regenPowerKw) || !finite(r.efficiency, ...L.regenEfficiency) || !finite(r.minSpeedMps, ...L.regenMinSpeedMps)) fail('Invalid regenerative braking configuration');
  }
  if (config.type !== 'ev') {
    if (!e || !finite(e.maxPowerKw, ...L.enginePeakPowerKw) || !finite(e.maxTorqueNm, ...L.enginePeakTorqueNm) ||
        !finite(e.peakEfficiency, ...L.engineEfficiency) || !finite(e.idleFuelLitresPerHour, ...L.idleFuelLitresPerHour) ||
        !['gasoline', 'diesel'].includes(e.fuel) || !finite(e.minRpm, ...L.engineRpm) || !finite(e.maxRpm, ...L.engineRpm) ||
        e.minRpm >= e.maxRpm) fail('Invalid engine configuration');
    if (!plain(config.fuelTank) || !finite(config.fuelTank.initialLitres, ...L.fuelLitres)) fail('Invalid fuel tank configuration');
  }
  if (!t || !Array.isArray(t.gearRatios) || t.gearRatios.length < 1 || t.gearRatios.length > L.gearCount[1] ||
      !t.gearRatios.every(r => finite(r, ...L.gearRatio)) || !finite(t.finalDrive, ...L.finalDrive) || !finite(t.efficiency, ...L.transmissionEfficiency)) fail('Invalid transmission configuration');
  if (!plain(config.auxiliary) || !finite(config.auxiliary.powerW, ...L.auxiliaryPowerW)) fail('Invalid auxiliary load configuration');
  const th = config.thermal;
  if (!th || !finite(th.capacityJPerK, ...L.thermalCapacityJPerK) || !finite(th.coolingWPerK, ...L.thermalCoolingWPerK) || !finite(th.initialC, ...L.ambientC)) fail('Invalid thermal configuration');
  if (!plain(config.wheel) || !finite(config.wheel.radiusM, ...L.wheelRadiusM)) fail('Invalid wheel configuration');
  const s = config.soh;
  if (!s || !finite(s.cycleFadePerKwh, ...L.cycleFadePerKwh) || !finite(s.calendarFadePerHour, ...L.calendarFadePerHour) || !finite(s.minSoh, ...L.minSoh)) fail('Invalid state-of-health configuration');
  return true;
}

/** Create a bounded deterministic powertrain model. The returned object is a
 * pure state machine: reset() + step(inputs) + snapshot(). */
export function createPowertrainModel(config = DEFAULT_POWERTRAIN_CONFIG) {
  validateConfig(config);
  const cfg = JSON.parse(JSON.stringify(config));
  const L = POWERTRAIN_LIMITS;
  const hasBattery = cfg.type !== 'ice';
  const hasEngine = cfg.type !== 'ev';
  const gearTotals = cfg.transmission.gearRatios.map(r => r * cfg.transmission.finalDrive);

  let state;
  const initialState = () => ({
    soc: hasBattery ? cfg.battery.initialSoc : null,
    fuelLitres: hasEngine ? cfg.fuelTank.initialLitres : null,
    temperatureC: cfg.thermal.initialC,
    throughputKwh: 0,
    hours: 0,
    distanceKm: 0,
    cumulativeElectricalKwh: 0,
    cumulativeFuelLitres: 0,
    cumulativeMechanicalKwh: 0,
    avgConsumptionKwhPerKm: null,
    avgFuelLitresPerKm: null,
    soh: 1,
    lastResult: null
  });

  // Deterministic gear selection: the tallest ratio whose motor/engine rpm stays
  // under 90 % of its limit, otherwise the shortest (published rule).
  function selectGear(wheelSpeedRpm, rpmLimit) {
    const limit = 0.9 * rpmLimit;
    for (let i = 0; i < gearTotals.length; i++) {
      if (wheelSpeedRpm * gearTotals[i] <= limit) return i; // tallest fitting ratio
    }
    return gearTotals.length - 1; // nothing fits: shortest ratio keeps rpm lowest
  }

  function reset() { state = initialState(); return snapshot(); }

  function step({ driveTorqueNm = 0, brakeTorqueNm = 0, wheelSpeedRpm = 0, vehicleSpeedMps = 0, dtMs = 100, ambientC = 20, chargingPowerKw = 0 } = {}) {
    if (!finite(driveTorqueNm, ...L.stepDriveTorqueNm) || !finite(brakeTorqueNm, ...L.stepBrakeTorqueNm) ||
        !finite(wheelSpeedRpm, ...L.stepWheelSpeedRpm) || !finite(vehicleSpeedMps, ...L.stepVehicleSpeedMps) ||
        !finite(dtMs, ...L.stepDtMs) || !Number.isSafeInteger(dtMs) || !finite(ambientC, ...L.ambientC) ||
        !finite(chargingPowerKw, ...L.chargingPowerKw)) fail('Powertrain step input outside published limits');
    const clamped = {};
    const dtS = dtMs / 1000;
    const wheelOmega = wheelSpeedRpm * 2 * Math.PI / 60;
    const wheelMechanicalW = driveTorqueNm * wheelOmega;

    const rpmLimit = hasBattery ? cfg.motor.maxRpm : cfg.engine.maxRpm;
    const gear = selectGear(wheelSpeedRpm, rpmLimit);
    const gearTotal = gearTotals[gear];
    const engineOn = hasEngine && (vehicleSpeedMps > 0.05 || driveTorqueNm > 0);

    // ---- delivered wheel torque after source limits --------------------------
    let demandedWheelTorque = driveTorqueNm;
    let motorShaftCapW = Infinity;
    if (hasBattery) {
      const socHeadroom = clamp((state.soc - cfg.battery.socFloor) / Math.max(cfg.battery.socCeiling - cfg.battery.socFloor, 1e-9), 0, 1);
      const batteryLimitW = cfg.battery.maxDischargeC * cfg.battery.capacityKwh * 1000 * (socHeadroom > 0 ? 1 : 0);
      motorShaftCapW = Math.min(cfg.motor.peakPowerKw * 1000, batteryLimitW);
      const motorPowerLimitNm = wheelOmega > 1e-6 ? motorShaftCapW * cfg.transmission.efficiency / wheelOmega : Infinity;
      const availableNm = Math.min(cfg.motor.peakTorqueNm * gearTotal * cfg.transmission.efficiency, motorPowerLimitNm);
      if (cfg.type === 'hybrid') {
        // Published rule-based split: when wheel demand exceeds the motor's
        // wheel-level capacity the engine assists, up to the combined
        // motor+engine wheel capacity; beyond that the demand is limited.
        const motorWheelCapW = motorShaftCapW * cfg.transmission.efficiency;
        const engineWheelCapW = cfg.engine.maxPowerKw * 1000 * cfg.transmission.efficiency;
        const hybridWheelCapW = motorWheelCapW + engineWheelCapW;
        const wheelDemandW = driveTorqueNm * wheelOmega;
        if (wheelDemandW > hybridWheelCapW + 1e-9) {
          clamped.torqueLimited = true;
          demandedWheelTorque = hybridWheelCapW / Math.max(wheelOmega, 1e-9);
        }
      } else if (driveTorqueNm > availableNm + 1e-9) {
        clamped.torqueLimited = true;
        demandedWheelTorque = Math.min(driveTorqueNm, availableNm);
      }
    }
    if (hasEngine && state.fuelLitres <= 0 && demandedWheelTorque > 0) {
      clamped.fuelDepleted = true;
      demandedWheelTorque = 0;
    }
    if (cfg.type === 'ice' && !engineOn) demandedWheelTorque = 0;

    const wheelPowerW = demandedWheelTorque * wheelOmega;
    let electricalDrawW = 0, mechanicalSuppliedW = 0, fuelLitresUsed = 0, fidelityPowertrain = null;
    const motorRpm = wheelSpeedRpm * gearTotal;

    const motorPoint = (torqueNm, rpm) => {
      // efficiency-map/1 accepts requestedTorque 0..2000 Nm and speedRpm
      // 0..maxSpeedRpm; clamp into the published input range and record.
      const reqTorque = clamp(torqueNm, 0, 2000), speedRpm = clamp(rpm, 0, cfg.motor.maxRpm);
      if (torqueNm > 2000 || rpm > cfg.motor.maxRpm) clamped.powertrainFixtureInput = true;
      return evaluateDynamics('powertrain',
        { peakEfficiency: cfg.motor.peakEfficiency, maxTorque: cfg.motor.peakTorqueNm, maxSpeedRpm: cfg.motor.maxRpm },
        { requestedTorque: reqTorque, speedRpm });
    };

    if (hasBattery && demandedWheelTorque > 0) {
      const motorTorqueNm = demandedWheelTorque / (gearTotal * cfg.transmission.efficiency);
      if (cfg.type === 'hybrid' && wheelPowerW > motorShaftCapW * cfg.transmission.efficiency + 1e-9) {
        // Published rule-based hybrid split: the motor supplies its wheel-level
        // capacity at its peak power point; the engine crank covers the
        // remaining wheel power through the transmission.
        const motorWheelW = motorShaftCapW * cfg.transmission.efficiency;
        fidelityPowertrain = motorPoint(motorShaftCapW / Math.max(motorRpm * 2 * Math.PI / 60, 1e-9), motorRpm);
        electricalDrawW += fidelityPowertrain.electricalDrawW;
        const engineCrankW = (wheelPowerW - motorWheelW) / cfg.transmission.efficiency;
        const lhv = FUEL_LHV[cfg.engine.fuel];
        fuelLitresUsed += engineCrankW / (cfg.engine.peakEfficiency * lhv) * dtS / 3600;
        mechanicalSuppliedW += motorShaftCapW + engineCrankW;
      } else {
        fidelityPowertrain = motorPoint(motorTorqueNm, motorRpm);
        electricalDrawW += fidelityPowertrain.electricalDrawW;
        mechanicalSuppliedW += fidelityPowertrain.mechanicalPowerW;
      }
    }
    if (cfg.type === 'ice' && demandedWheelTorque > 0) {
      const enginePowerW = wheelPowerW / cfg.transmission.efficiency;
      const lhv = FUEL_LHV[cfg.engine.fuel];
      fuelLitresUsed += enginePowerW / (cfg.engine.peakEfficiency * lhv) * dtS / 3600;
      mechanicalSuppliedW += enginePowerW;
    }
    if (engineOn) fuelLitresUsed += cfg.engine.idleFuelLitresPerHour * dtS / 3600;
    if (hasEngine && fuelLitresUsed > 0) {
      const used = Math.min(fuelLitresUsed, state.fuelLitres);
      if (used < fuelLitresUsed - 1e-15) clamped.fuelDepleted = true;
      state.fuelLitres -= used;
      state.cumulativeFuelLitres += used;
      fuelLitresUsed = used;
    } else {
      fuelLitresUsed = 0;
    }
    const fuelRateLPerH = fuelLitresUsed > 0 ? fuelLitresUsed / dtS * 3600 : 0;

    // ---- regenerative braking -------------------------------------------------
    let regenChargeW = 0;
    if (hasBattery && brakeTorqueNm > 0 && vehicleSpeedMps >= cfg.regen.minSpeedMps) {
      const brakePowerW = brakeTorqueNm * wheelOmega;
      const chargeLimitW = Math.min(cfg.regen.maxPowerKw * 1000,
        cfg.battery.maxChargeC * cfg.battery.capacityKwh * 1000 * clamp((cfg.battery.socCeiling - state.soc) / 0.05, 0, 1));
      regenChargeW = Math.min(brakePowerW * cfg.regen.efficiency, chargeLimitW);
      if (brakePowerW * cfg.regen.efficiency > chargeLimitW + 1e-9) clamped.regenLimited = true;
    }
    const frictionBrakeW = Math.max(0, brakeTorqueNm * wheelOmega - regenChargeW);

    // ---- charging (static only, published rule) -------------------------------
    let chargeW = 0;
    if (hasBattery && chargingPowerKw > 0) {
      if (vehicleSpeedMps > L.chargingMaxSpeedMps) { clamped.chargingRejectedMoving = true; }
      else {
        const taper = clamp((cfg.battery.socCeiling - state.soc) / 0.05, 0, 1);
        chargeW = Math.min(chargingPowerKw * 1000, cfg.battery.maxChargeC * cfg.battery.capacityKwh * 1000 * taper);
        if (chargingPowerKw * 1000 > chargeW + 1e-9) clamped.chargingLimited = true;
      }
    }

    // ---- battery bookkeeping via the admitted energy fixture ------------------
    const auxW = hasBattery ? cfg.auxiliary.powerW : 0;
    const netDischargeKwh = Math.max(0, (electricalDrawW + auxW - regenChargeW) * dtS / 3.6e6);
    const netChargeKwh = chargeW * dtS / 3.6e6;
    let fidelityEnergy = null, socDelta = 0;
    if (hasBattery) {
      const currentSoc = clamp(state.soc, cfg.battery.socFloor, cfg.battery.socCeiling);
      fidelityEnergy = evaluateDynamics('energy',
        { capacityKwh: cfg.battery.capacityKwh, socFloor: cfg.battery.socFloor, socCeiling: cfg.battery.socCeiling },
        { demandedKwh: clamp(netDischargeKwh, 0, 50), currentSoc });
      if (fidelityEnergy.unmetKwh > 1e-12) clamped.batteryDepleted = true;
      const effectiveCapacityKwh = cfg.battery.capacityKwh * state.soh;
      socDelta = (-fidelityEnergy.deliveredKwh + netChargeKwh) / effectiveCapacityKwh;
      const nextSoc = state.soc + socDelta;
      if (nextSoc < cfg.battery.socFloor || nextSoc > cfg.battery.socCeiling) clamped.socBand = true;
      state.soc = clamp(nextSoc, cfg.battery.socFloor, cfg.battery.socCeiling);
    }

    // ---- ageing, consumption averages, distance --------------------------------
    if (hasBattery) {
      state.throughputKwh += Math.abs(socDelta) * cfg.battery.capacityKwh * state.soh;
      state.cumulativeElectricalKwh += (electricalDrawW + auxW - regenChargeW + chargeW) * dtS / 3.6e6;
    }
    state.hours += dtS / 3600;
    state.distanceKm += vehicleSpeedMps * dtS / 1000;
    state.cumulativeMechanicalKwh += (mechanicalSuppliedW - frictionBrakeW) * dtS / 3.6e6;
    if (state.distanceKm > 1e-6) {
      state.avgConsumptionKwhPerKm = state.cumulativeElectricalKwh / state.distanceKm;
      state.avgFuelLitresPerKm = state.cumulativeFuelLitres / state.distanceKm;
    }
    const sohRaw = 1 - cfg.soh.cycleFadePerKwh * state.throughputKwh - cfg.soh.calendarFadePerHour * state.hours;
    state.soh = clamp(sohRaw, cfg.soh.minSoh, 1);
    if (sohRaw < cfg.soh.minSoh) clamped.sohFloor = true;

    // ---- voltage / current (first-order published approximation) --------------
    const busW = electricalDrawW + auxW - regenChargeW - chargeW;
    let voltageV = null, currentA = null;
    if (hasBattery) {
      currentA = busW / cfg.battery.nominalVoltageV;
      voltageV = clamp(cfg.battery.nominalVoltageV - (busW > 0 ? 1 : -1) * currentA * cfg.battery.internalResistanceOhm,
        1, cfg.battery.nominalVoltageV * 1.2);
    }

    // ---- thermal via the admitted first-order fixture --------------------------
    const heatW = Math.max(0, electricalDrawW - mechanicalSuppliedW) + auxW * 0.3 + regenChargeW * 0.1;
    if (heatW > 50000) clamped.thermalHeat = true;
    const thermal = evaluateDynamics('thermal',
      { capacityJPerK: cfg.thermal.capacityJPerK, coolingWPerK: cfg.thermal.coolingWPerK },
      { ambientC: clamp(ambientC, -40, 85), currentC: clamp(state.temperatureC, -40, 150), heatW: clamp(heatW, 0, 50000), dtMs });
    state.temperatureC = thermal.temperatureC;

    // ---- range estimation (estimated, never measured) ---------------------------
    let rangeEstimateKm = null;
    if (hasBattery && state.avgConsumptionKwhPerKm > 1e-9) {
      const usableKwh = cfg.battery.capacityKwh * state.soh * Math.max(0, state.soc - cfg.battery.socFloor);
      rangeEstimateKm = usableKwh / state.avgConsumptionKwhPerKm;
    } else if (hasEngine && state.avgFuelLitresPerKm > 1e-9 && state.fuelLitres > 0) {
      rangeEstimateKm = state.fuelLitres / state.avgFuelLitresPerKm;
    }

    const result = {
      schema: 'zarc-studio.powertrain-result/1',
      sourceKind: 'simulated',
      interpretation: 'Educational uncalibrated powertrain model; not a physical qualification and not measured data',
      type: cfg.type,
      gear: gear + 1,
      gearRatio: gearTotal,
      engineOn,
      driveTorqueNm: demandedWheelTorque,
      mechanicalPowerW: wheelMechanicalW,
      suppliedMechanicalPowerW: mechanicalSuppliedW,
      electricalDrawW,
      auxiliaryPowerW: auxW,
      regenerativeChargeW: regenChargeW,
      frictionBrakeW,
      chargingPowerW: chargeW,
      netBusPowerW: busW,
      fuelRateLitresPerHour: fuelRateLPerH,
      fuelLitres: state.fuelLitres,
      stateOfCharge: state.soc,
      stateOfHealth: state.soh,
      voltageV, currentA,
      temperatureC: state.temperatureC,
      rangeEstimateKm,
      distanceKm: state.distanceKm,
      powerDistribution: {
        tractionW: mechanicalSuppliedW,
        auxiliaryW: auxW,
        regenerativeW: regenChargeW,
        chargingW: chargeW,
        frictionBrakeW,
        netBusW: busW
      },
      estimates: Object.freeze({ rangeEstimateKm: 'estimated', stateOfHealth: 'estimated', voltageV: 'estimated', currentA: 'estimated' }),
      fidelity: { powertrain: fidelityPowertrain, energy: fidelityEnergy, thermal },
      clamped
    };
    state.lastResult = result;
    return result;
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({
      type: cfg.type, soc: state.soc, soh: state.soh, fuelLitres: state.fuelLitres,
      temperatureC: state.temperatureC, throughputKwh: state.throughputKwh, hours: state.hours,
      distanceKm: state.distanceKm, cumulativeElectricalKwh: state.cumulativeElectricalKwh,
      cumulativeFuelLitres: state.cumulativeFuelLitres, lastResult: state.lastResult
    }));
  }

  reset();
  return Object.freeze({ reset, step, snapshot, get config() { return JSON.parse(JSON.stringify(cfg)); } });
}