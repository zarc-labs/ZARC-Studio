// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded tire models for mission §16 (S16-10, S16-11, S16-15).

   Two published models, both educational and uncalibrated:

   1. magic-formula-lite/1 — a reduced Pacejka "magic formula"
        F = D * sin(C * atan(B*s - E*(B*s - atan(B*s))))
      with D = mu * Fz (the friction-capped peak), dimensionless slip s
      (slip ratio kappa or slip angle in rad), and coefficients B (stiffness),
      C (shape), E (curvature). The default coefficient set is a rounded
      passenger-car tyre family (B=10, C=1.9, E=0.97); it is a published
      educational default, not a measured tyre characterisation.
      Validity range: |s| <= 1 (slip ratio) or |s| <= 0.35 rad (slip angle),
      Fz in [0, 20000] N, mu in [0.05, 1.5]. Outside the range the function
      refuses to evaluate; callers must clamp and record the clamp.

   2. The admitted declarative linear-slip tire (simulation-fidelity.mjs
      'tire' / linear-slip-tire/1) is used by the vehicle dynamics providers
      for axle lateral force; this module does not duplicate it.

   Combined-slip handling is a published friction-circle (ellipse) projection:
   the (Fx, Fy) pair is scaled uniformly so that (Fx/capX)^2 + (Fy/capY)^2 <= 1
   with capX = capY = mu*Fz. This is a conservative educational approximation,
   not a validated combined-slip friction model. */

export const TIRE_MODEL = 'magic-formula-lite/1';
export const TIRE_LIMITS = Object.freeze({
  slip: [-1, 1],
  slipAngleRad: [-0.35, 0.35],
  verticalLoadN: [0, 20000],
  friction: [0.05, 1.5],
  coefficientB: [1, 40],
  coefficientC: [1, 3],
  coefficientE: [-2, 2],
  maxSpeedMpsForSlipRatio: 80
});
export const TIRE_DEFAULT_COEFFICIENTS = Object.freeze({ B: 10, C: 1.9, E: 0.97 });
export const TIRE_INTERPRETATION = 'Educational reduced Pacejka model; uncalibrated, not a tyre qualification and not physical validation';

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Magic-formula-lite lateral/longitudinal force in newtons (signed). */
export function magicFormulaForce({ friction, verticalLoadN, slip, coefficients = TIRE_DEFAULT_COEFFICIENTS }) {
  if (!finite(friction, ...TIRE_LIMITS.friction)) fail('Tire friction outside published limits');
  if (!finite(verticalLoadN, ...TIRE_LIMITS.verticalLoadN)) fail('Tire vertical load outside published limits');
  if (!finite(slip, ...TIRE_LIMITS.slip)) fail('Tire slip outside published validity range');
  for (const [k, range] of [['B', TIRE_LIMITS.coefficientB], ['C', TIRE_LIMITS.coefficientC], ['E', TIRE_LIMITS.coefficientE]]) {
    if (!finite(coefficients?.[k], ...range)) fail('Tire coefficient outside published limits: ' + k);
  }
  const { B, C, E } = coefficients;
  const D = friction * verticalLoadN;
  const inner = B * slip - E * (B * slip - Math.atan(B * slip));
  return D * Math.sin(C * Math.atan(inner));
}

/** Slip ratio kappa = (omega*R - v) / max(|v|, vFloor); the published floor
 * avoids division blow-up near standstill (vFloor = 0.5 m/s). */
export function slipRatio(wheelSpeedMps, vehicleSpeedMps, vFloor = 0.5) {
  if (!finite(wheelSpeedMps, -200, 200) || !finite(vehicleSpeedMps, -200, 200)) fail('Slip ratio speeds outside published limits');
  return (wheelSpeedMps - vehicleSpeedMps) / Math.max(Math.abs(vehicleSpeedMps), vFloor);
}

/** Single-track slip angle for an axle: alpha = atan((vy + r*d)/|vx|) - steer,
 * with d the signed distance from the centre of gravity to the axle
 * (positive forward). Returns 0 below the published low-speed floor. */
export function axleSlipAngle({ vx, vy, yawRate, axleDistanceM, steerRad = 0, vFloor = 0.5 }) {
  if (!finite(vx, 0.1, TIRE_LIMITS.maxSpeedMpsForSlipRatio) || !finite(vy, -50, 50) || !finite(yawRate, -20, 20)) fail('Slip angle state outside published limits');
  if (!finite(axleDistanceM, -10, 10) || !finite(steerRad, -1.2, 1.2)) fail('Slip angle geometry outside published limits');
  if (vx < vFloor) return 0;
  return Math.atan((vy + yawRate * axleDistanceM) / vx) - steerRad;
}

/** Friction-circle (equal-axis ellipse) combination: scale (Fx, Fy) uniformly
 * until the pair lies on or inside the circle of radius capacityN. */
export function combineFrictionCircle({ longitudinalN, lateralN, capacityN }) {
  if (!finite(longitudinalN, -1e6, 1e6) || !finite(lateralN, -1e6, 1e6)) fail('Tire force outside published limits');
  if (!finite(capacityN, 0, 1e6)) fail('Friction capacity outside published limits');
  const magnitude = Math.hypot(longitudinalN, lateralN);
  if (magnitude <= capacityN || magnitude < 1e-12) return { longitudinalN, lateralN, saturated: false, scale: 1 };
  const scale = capacityN / magnitude;
  return { longitudinalN: longitudinalN * scale, lateralN: lateralN * scale, saturated: true, scale };
}

/** Traction/braking utilization of the available grip (published ratio). */
export function tractionUtilization({ longitudinalN, lateralN, capacityN }) {
  if (!finite(capacityN, 0, 1e6)) fail('Friction capacity outside published limits');
  return capacityN > 1e-9 ? Math.min(1, Math.hypot(longitudinalN, lateralN) / capacityN) : 0;
}