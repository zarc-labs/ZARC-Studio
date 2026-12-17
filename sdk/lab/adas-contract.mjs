// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// ADAS sample-controller contract (mission §22). Every controller in this
// programme is an explicitly SIMULATION-ONLY SAMPLE: illustrative algorithms
// with stated validity ranges, for educational virtual validation inside
// ZARC-Studio. Nothing here is production-qualified, and no output of any
// controller may command physical hardware — actions are bounded ratio tuples
// (throttle/brake/steering) admitted only by the simulation engine's input
// validation, which rejects anything outside the documented domains.
import {CODES, expect} from '../core/errors.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Hard boundary carried by every controller and every controller output. */
export const ADAS_BOUNDARY = Object.freeze({
  classification: 'SIMULATION_ONLY_SAMPLE',
  productionQualified: false,
  physicalQualification: 'NOT CLAIMED',
  physicalVehicleControlAuthority: false,
  note: 'Illustrative sample controller for virtual validation only. Never a production-qualified ADAS implementation; must never control a physical vehicle.'
});

/** Bounded simulation actuation domain (matches the reference motion inputs). */
export const ADAS_ACTION_DOMAIN = Object.freeze({throttle: [0, 1], brake: [0, 1], steering: [-1, 1]});

/** Strict validation of a controller action before it may enter the engine. */
export function validateAdasAction(action) {
  check(action !== null && typeof action === 'object' && !Array.isArray(action), 'Action must be an object');
  check(Object.keys(action).every(k => ['throttle', 'brake', 'steering', 'boundary'].includes(k)), 'Unknown action field');
  const throttle = action.throttle ?? 0, brake = action.brake ?? 0, steering = action.steering ?? 0;
  check(finite(throttle, ...ADAS_ACTION_DOMAIN.throttle), 'Throttle outside simulation domain');
  check(finite(brake, ...ADAS_ACTION_DOMAIN.brake), 'Brake outside simulation domain');
  check(finite(steering, ...ADAS_ACTION_DOMAIN.steering), 'Steering outside simulation domain');
  return Object.freeze({throttle, brake, steering, boundary: ADAS_BOUNDARY});
}

/**
 * Frozen read-only boundary descriptor for the ADAS sample workflow, in the
 * style of the physical-adapter boundary declarations: the workflow can only
 * observe, simulate and record; transmit/write/live authority is never
 * representable.
 */
export function declareAdasSampleBoundary(declaration) {
  check(declaration && typeof declaration === 'object', 'Invalid boundary declaration');
  check(declaration.schema === 'zarc-studio.adas-sample-boundary/1', 'Unknown boundary schema');
  check(typeof declaration.controllerId === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(declaration.controllerId), 'Invalid controller id');
  check(declaration.classification === 'SIMULATION_ONLY_SAMPLE', 'Only simulation-only sample controllers are admitted');
  check(declaration.physicalCompatibility === undefined || declaration.physicalCompatibility === 'NOT CLAIMED', 'Physical compatibility is never claimed');
  const boundary = Object.freeze({
    schema: 'zarc-studio.adas-sample-boundary/1',
    controllerId: declaration.controllerId,
    classification: 'SIMULATION_ONLY_SAMPLE',
    productionQualified: false,
    physicalCompatibility: 'NOT CLAIMED',
    physicalQualification: 'NOT CLAIMED',
    liveAccess: false,
    transmitAuthority: false,
    writeAuthority: false,
    physicalVehicleControlAuthority: false,
    capabilities: Object.freeze(['observe-simulated-sensors', 'compute-sample-action', 'record-simulated-evidence', 'replay-simulated-evidence']),
    validityRange: declaration.validityRange ?? Object.freeze({note: 'See controller documentation; educational validity only'}),
    acceptance: 'NOT RUN'
  });
  return boundary;
}

/** Criteria evaluation: expected vs actual with explicit pass/fail. */
export function evaluateCriteria(results) {
  check(Array.isArray(results) && results.length > 0, 'No criteria supplied');
  let passed = 0;
  const evaluated = results.map(result => {
    check(result && typeof result.criterion === 'string' && result.criterion.length > 0, 'Invalid criterion');
    check(['pass', 'fail'].includes(result.verdict), 'Invalid criterion verdict');
    if (result.verdict === 'pass') passed++;
    return Object.freeze({criterion: result.criterion, expected: result.expected ?? null, actual: result.actual ?? null, verdict: result.verdict, note: result.note ?? null});
  });
  return Object.freeze({passed, failed: evaluated.length - passed, total: evaluated.length, verdict: passed === evaluated.length ? 'PASS' : 'FAIL', criteria: evaluated});
}

/** Registry metadata for every §22 sample controller. */
export const ADAS_CONTROLLERS = Object.freeze([
  {id: 'acc', name: 'Adaptive cruise control', algorithm: 'constant-headway gap controller with bounded proportional speed correction', validityRange: 'straight level road, 0-15 m/s ego speed, gaps 5-80 m, single leading target'},
  {id: 'ldw', name: 'Lane departure warning', algorithm: 'lane-marking pixel centroid lateral offset with persistence threshold', validityRange: 'marked straight lanes, offsets within camera FOV, warning-only (no steering authority)'},
  {id: 'lka', name: 'Lane keeping assistance', algorithm: 'lateral offset + marking-direction proportional steering correction', validityRange: 'marked straight lanes below 15 m/s; illustrative gains only'},
  {id: 'bsm', name: 'Blind-spot monitoring', algorithm: 'side/rear radar zone occupancy check', validityRange: 'two side radars, zones |lateral| 1.5-4 m, longitudinal -8..3 m'},
  {id: 'fcw', name: 'Forward collision warning', algorithm: 'time-to-collision threshold from front radar closing rate', validityRange: 'front radar detections, closing scenarios only'},
  {id: 'aeb', name: 'Automatic emergency braking', algorithm: 'emergency TTC threshold triggering bounded full brake', validityRange: 'straight road, stationary or slower lead, simulation actuation only'},
  {id: 'tsr', name: 'Traffic sign recognition', algorithm: 'semantic-sign pixel area ranking to nearest sign class', validityRange: 'segmentation camera with sign objects inside FOV; class vocabulary from scene'},
  {id: 'parking', name: 'Parking assistance', algorithm: 'front/rear ultrasonic minimum distance with stop threshold', validityRange: 'low speed (<2 m/s) manoeuvres, obstacles within 5 m'},
  {id: 'surround', name: 'Surround-view visualization', algorithm: 'four-body camera coverage composite with nearest-obstacle-per-side', validityRange: 'four calibrated cameras around the ego vehicle'},
  {id: 'driver-monitoring', name: 'Driver monitoring', algorithm: 'steering-activity variance over a sliding window as an engagement proxy', validityRange: 'illustrative heuristic only; not a physiological driver-state model'},
  {id: 'localization', name: 'Vehicle localization', algorithm: 'dead-reckoning IMU integration fused with GNSS by fixed weights', validityRange: 'planar road, GNSS available; complementary-filter weights illustrative'},
  {id: 'path-planning', name: 'Path planning', algorithm: 'bounded A* over an occupancy grid from fused detections to a goal waypoint', validityRange: 'grid <= 200x200 cells, static obstacles only'},
  {id: 'trajectory-tracking', name: 'Trajectory tracking', algorithm: 'pure-pursuit style lateral/heading error steering', validityRange: 'below 15 m/s, curvature limited by reference motion domain'},
  {id: 'obstacle-detection', name: 'Obstacle detection', algorithm: 'LiDAR point clustering into ego-frame cells with nearest-cluster extraction', validityRange: 'single front LiDAR, cells within 60 m forward'},
  {id: 'sensor-fusion', name: 'Sensor fusion', algorithm: 'range/azimuth gated radar-LiDAR association with fixed confidence weights', validityRange: 'front radar + front LiDAR only; documented fixed weights, not a Bayes filter'}
].map(Object.freeze));

/** Look up one controller descriptor; throws on unknown ids. */
export function adasControllerDescriptor(id) {
  const found = ADAS_CONTROLLERS.find(controller => controller.id === id);
  check(found, 'Unknown ADAS sample controller: ' + String(id));
  return Object.freeze({...found, boundary: ADAS_BOUNDARY, productionQualified: false});
}