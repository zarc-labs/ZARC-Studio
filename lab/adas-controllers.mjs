// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// ADAS sample controllers (mission §22): fifteen explicitly SIMULATION-ONLY
// sample workflows over the virtual sensor framework. Every algorithm here is
// an illustrative educational implementation with a stated validity range;
// none is production-qualified and none may command physical hardware.
// Controller outputs are bounded ratio actions admitted only by the
// simulation engine's input validation (validateAdasAction + provider checks).
//
// Observations contract handed to every controller each tick:
//   {timeMs, readings: [...released sensor readings...],
//    vehicleSignals: {speedMps, steeringRatio, yawRateRps, accelerationMps2,
//                     headingRad, xM, zM}}  — simulated vehicle-bus signals.
// Controllers consume sensor readings and (where documented) vehicle-bus
// signals; they never receive scene ground truth, which the harness keeps
// separate for scoring only.
import {CODES, expect} from '../core/errors.mjs';
import {ADAS_BOUNDARY, validateAdasAction, adasControllerDescriptor} from './adas-contract.mjs';
import {buildOccupancyGrid, buildFusedView} from './sensor-views.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEFAULT_PARAMS = Object.freeze({});

/** Validate the observations contract handed to controllers. */
export function validateObservations(observations) {
  check(observations && typeof observations === 'object', 'Observations must be an object');
  check(Number.isSafeInteger(observations.timeMs) && observations.timeMs >= 0, 'Invalid observation time');
  check(Array.isArray(observations.readings), 'Readings must be an array');
  const signals = observations.vehicleSignals;
  check(signals && typeof signals === 'object', 'Vehicle signals required');
  check(finite(signals.speedMps, 0, 120) && finite(signals.steeringRatio, -1, 1) && finite(signals.yawRateRps, -10, 10), 'Invalid vehicle motion signals');
  check(finite(signals.accelerationMps2, -50, 50) && finite(signals.headingRad, -1e6, 1e6) && finite(signals.xM, -1e6, 1e6) && finite(signals.zM, -1e6, 1e6), 'Invalid vehicle pose signals');
  return true;
}

const validReadings = readings => readings.filter(reading => reading.quality === 'valid' && reading.values !== null);
const bySensor = (readings, sensorId) => validReadings(readings).find(reading => reading.sensorId === sensorId) ?? null;
const byKind = (readings, kind) => validReadings(readings).filter(reading => reading.kind === kind);

/** Nearest plausible forward lead from a front radar reading. */
function frontLead(readings, sensorId) {
  const reading = bySensor(readings, sensorId);
  if (!reading) return null;
  const candidates = reading.values.detections.filter(d => Math.abs(d.azimuthRad) < 0.25 && d.rangeM > 0.1);
  if (candidates.length === 0) return null;
  return candidates.reduce((best, d) => (d.rangeM < best.rangeM ? d : best));
}

function result(id, timeMs, extra) {
  return Object.freeze({controllerId: id, timeMs, boundary: ADAS_BOUNDARY, sourceKind: 'simulated', warnings: [], ...extra});
}

function createAcc(params = {}) {
  const p = {setpointMps: 8, headwayS: 1.5, minGapM: 6, radarSensorId: 'front-radar', ...params};
  check(finite(p.setpointMps, 0, 15) && finite(p.headwayS, 0.5, 4) && finite(p.minGapM, 3, 20), 'ACC parameters outside validity range');
  return Object.freeze({
    id: 'acc', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('acc'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const {vehicleSignals: signals} = observations;
      const lead = frontLead(observations.readings, p.radarSensorId);
      let throttle = 0, brake = 0, gapM = null, gapErrorM = null;
      if (lead) {
        gapM = lead.rangeM;
        const targetGap = p.minGapM + p.headwayS * signals.speedMps;
        gapErrorM = gapM - targetGap;
        const desiredAccel = clamp(0.6 * gapErrorM, -4, 2);
        if (desiredAccel < 0) brake = clamp(-desiredAccel / 7, 0, 1); else throttle = clamp(desiredAccel / 3, 0, 1);
      } else {
        throttle = clamp(0.5 * (p.setpointMps - signals.speedMps) / 3, 0, 1);
      }
      return result('acc', observations.timeMs, {action: validateAdasAction({throttle, brake, steering: 0}), leadPresent: lead !== null, gapM, gapErrorM, targetSpeedMps: p.setpointMps});
    }
  });
}

function createLdw(params = {}) {
  const p = {cameraSensorId: 'front-segmentation', warnOffsetM: 0.45, persistenceMs: 400, emaAlpha: 0.3, ...params};
  check(finite(p.warnOffsetM, 0.1, 1.5) && finite(p.persistenceMs, 0, 5000) && finite(p.emaAlpha, 0.05, 1), 'LDW parameters outside validity range');
  let breachStartMs = null, smoothed = null;
  return Object.freeze({
    id: 'ldw', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('ldw'), params: Object.freeze(p),
    reset() { breachStartMs = null; smoothed = null; },
    update(observations) {
      validateObservations(observations);
      const reading = bySensor(observations.readings, p.cameraSensorId);
      const lane = reading?.values?.lanePerception;
      const raw = lane?.centerOffsetEstimateM;
      const warnings = [];
      let offset = null;
      if (raw !== null && raw !== undefined) {
        // Exponential moving average suppresses single-sample perception jumps;
        // documented illustrative smoothing, not a calibrated filter.
        smoothed = smoothed === null ? raw : p.emaAlpha * raw + (1 - p.emaAlpha) * smoothed;
        offset = smoothed;
        if (Math.abs(offset) > p.warnOffsetM) {
          if (breachStartMs === null) breachStartMs = observations.timeMs;
          if (observations.timeMs - breachStartMs >= p.persistenceMs) warnings.push({code: 'lane-departure', message: 'Illustrative lane departure warning: sustained lateral offset ' + offset.toFixed(2) + ' m'});
        } else breachStartMs = null;
      } else { smoothed = null; breachStartMs = null; }
      return result('ldw', observations.timeMs, {action: validateAdasAction({}), warnings, laneOffsetM: offset, laneVisible: Boolean(lane)});
    }
  });
}

function createLka(params = {}) {
  const p = {cameraSensorId: 'front-segmentation', kp: 1.2, kd: 0.5, maxSteering: 0.35, cruiseThrottle: 0, ...params};
  check(finite(p.kp, 0, 5) && finite(p.kd, 0, 5) && finite(p.maxSteering, 0.05, 0.42), 'LKA parameters outside validity range');
  let prevOffset = null, prevTimeMs = null;
  return Object.freeze({
    id: 'lka', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('lka'), params: Object.freeze(p),
    reset() { prevOffset = null; prevTimeMs = null; },
    update(observations) {
      validateObservations(observations);
      const reading = bySensor(observations.readings, p.cameraSensorId);
      const offset = reading?.values?.lanePerception?.centerOffsetEstimateM;
      let steering = 0;
      if (offset !== null && offset !== undefined) {
        const rate = prevOffset !== null && prevTimeMs !== null && observations.timeMs > prevTimeMs ? (offset - prevOffset) / ((observations.timeMs - prevTimeMs) / 1000) : 0;
        steering = clamp(-p.kp * offset - p.kd * rate, -p.maxSteering, p.maxSteering);
        prevOffset = offset; prevTimeMs = observations.timeMs;
      }
      return result('lka', observations.timeMs, {action: validateAdasAction({throttle: p.cruiseThrottle, brake: 0, steering}), laneOffsetM: offset ?? null});
    }
  });
}

function createBsm(params = {}) {
  const p = {sensorIds: ['left-radar', 'right-radar'], ...params};
  check(Array.isArray(p.sensorIds) && p.sensorIds.length > 0 && p.sensorIds.length <= 4, 'BSM sensor list invalid');
  return Object.freeze({
    id: 'bsm', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('bsm'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const warnings = [], zones = {};
      for (const sensorId of p.sensorIds) {
        const reading = bySensor(observations.readings, sensorId);
        const count = reading ? reading.values.detections.length : 0;
        zones[sensorId] = {detections: count, occupied: count > 0};
        if (count > 0) warnings.push({code: 'blind-spot', message: 'Illustrative blind-spot warning from ' + sensorId + ': ' + count + ' target(s)'});
      }
      return result('bsm', observations.timeMs, {action: validateAdasAction({}), warnings, zones});
    }
  });
}

function createFcw(params = {}) {
  const p = {radarSensorId: 'front-radar', warningTtcS: 2.5, closingThresholdMps: 0.3, ...params};
  check(finite(p.warningTtcS, 0.5, 5), 'FCW parameters outside validity range');
  return Object.freeze({
    id: 'fcw', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('fcw'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const lead = frontLead(observations.readings, p.radarSensorId);
      const warnings = [];
      let ttcS = null;
      if (lead && lead.radialClosingMps > p.closingThresholdMps) {
        ttcS = lead.rangeM / lead.radialClosingMps;
        if (ttcS < p.warningTtcS) warnings.push({code: 'forward-collision', message: 'Illustrative forward collision warning: TTC ' + ttcS.toFixed(1) + ' s', level: ttcS < 1.6 ? 'urgent' : 'warning'});
      }
      return result('fcw', observations.timeMs, {action: validateAdasAction({}), warnings, ttcS, leadRangeM: lead?.rangeM ?? null});
    }
  });
}

function createAeb(params = {}) {
  const p = {radarSensorId: 'front-radar', emergencyTtcS: 1.6, maxRangeM: 30, ...params};
  check(finite(p.emergencyTtcS, 0.3, 3) && finite(p.maxRangeM, 5, 60), 'AEB parameters outside validity range');
  let triggered = false;
  return Object.freeze({
    id: 'aeb', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('aeb'), params: Object.freeze(p),
    reset() { triggered = false; },
    update(observations) {
      validateObservations(observations);
      const lead = frontLead(observations.readings, p.radarSensorId);
      const warnings = [];
      let ttcS = null, brake = 0;
      if (lead && lead.radialClosingMps > 0.3 && lead.rangeM < p.maxRangeM) {
        ttcS = lead.rangeM / lead.radialClosingMps;
        if (ttcS < p.emergencyTtcS) {
          brake = 1;
          if (!triggered) { triggered = true; }
          warnings.push({code: 'automatic-emergency-braking', message: 'Illustrative AEB intervention: full simulated brake at TTC ' + ttcS.toFixed(1) + ' s'});
        }
      }
      return result('aeb', observations.timeMs, {action: validateAdasAction({throttle: 0, brake, steering: 0}), warnings, ttcS, triggered, leadRangeM: lead?.rangeM ?? null});
    }
  });
}

function createTsr(params = {}) {
  const p = {cameraSensorId: 'front-segmentation', minPixelCount: 4, ...params};
  check(integerOk(p.minPixelCount), 'TSR parameters outside validity range');
  return Object.freeze({
    id: 'tsr', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('tsr'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const reading = bySensor(observations.readings, p.cameraSensorId);
      const signs = reading?.values?.signDetections ?? [];
      const eligible = signs.filter(s => s.signType && s.pixelCount >= p.minPixelCount);
      const nearest = eligible.length ? eligible.reduce((best, s) => (s.pixelCount > best.pixelCount ? s : best)) : null;
      return result('tsr', observations.timeMs, {
        action: validateAdasAction({}), recognizedSign: nearest ? {signType: nearest.signType, pixelCount: nearest.pixelCount, confidence: 'illustrative mask-area proxy'} : null,
        allSigns: signs
      });
    }
  });
}
const integerOk = v => Number.isSafeInteger(v) && v >= 1 && v <= 1000;

function createParking(params = {}) {
  const p = {frontSensorId: 'front-ultrasonic', rearSensorId: 'rear-ultrasonic', stopDistanceM: 0.5, cautionDistanceM: 1.2, maxSpeedMps: 2, ...params};
  check(finite(p.stopDistanceM, 0.2, 2) && finite(p.cautionDistanceM, p.stopDistanceM, 5), 'Parking parameters outside validity range');
  return Object.freeze({
    id: 'parking', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('parking'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const {vehicleSignals: signals} = observations;
      const minRange = sensorId => {
        const reading = bySensor(observations.readings, sensorId);
        if (!reading) return null;
        const ranges = reading.values.beams.map(b => b.rangeM).filter(r => r > 0);
        return ranges.length ? Math.min(...ranges) : null;
      };
      const front = minRange(p.frontSensorId), rear = minRange(p.rearSensorId);
      const nearest = [front, rear].filter(v => v !== null).length ? Math.min(...[front, rear].filter(v => v !== null)) : null;
      const lowSpeed = signals.speedMps < p.maxSpeedMps;
      let brake = 0, guidance = 'clear';
      if (lowSpeed && nearest !== null && nearest < p.stopDistanceM) { brake = 1; guidance = 'stop'; }
      else if (lowSpeed && nearest !== null && nearest < p.cautionDistanceM) guidance = 'caution';
      return result('parking', observations.timeMs, {action: validateAdasAction({throttle: 0, brake, steering: 0}), guidance, frontRangeM: front, rearRangeM: rear});
    }
  });
}

function createSurroundView(params = {}) {
  const p = {sensorIds: ['cam-front', 'cam-rear', 'cam-left', 'cam-right'], ...params};
  check(Array.isArray(p.sensorIds) && p.sensorIds.length >= 2 && p.sensorIds.length <= 4, 'Surround view needs 2-4 cameras');
  return Object.freeze({
    id: 'surround', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('surround'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const sides = {};
      for (const sensorId of p.sensorIds) {
        const reading = bySensor(observations.readings, sensorId);
        let nearestM = null;
        if (reading) {
          const values = reading.values;
          const distances = values.depthM ? [...values.depthM].filter(d => d > 0) : [];
          if (values.labelIndices) {
            const sky = values.labelClasses.indexOf('sky');
            for (let i = 0; i < values.labelIndices.length; i++) {
              if (values.labelIndices[i] !== sky && values.depthM && values.depthM[i] > 0) distances.push(values.depthM[i]);
            }
          }
          if (distances.length) nearestM = Math.min(...distances);
        }
        sides[sensorId] = {nearestObstacleM: nearestM};
      }
      return result('surround', observations.timeMs, {action: validateAdasAction({}), sides, visualization: 'coverage composite data for studio rendering', note: 'Visualization workflow; no actuation.'});
    }
  });
}

function createDriverMonitoring(params = {}) {
  const p = {sensorId: 'steering-sensor', windowSamples: 40, lowActivityThreshold: 0.02, ...params};
  check(integerOk(p.windowSamples) && finite(p.lowActivityThreshold, 0, 1), 'Driver monitoring parameters outside validity range');
  const activity = [];
  return Object.freeze({
    id: 'driver-monitoring', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('driver-monitoring'), params: Object.freeze(p),
    reset() { activity.length = 0; },
    update(observations) {
      validateObservations(observations);
      const reading = bySensor(observations.readings, p.sensorId);
      const warnings = [];
      let variance = null;
      if (reading) {
        activity.push(reading.values.steeringDeg);
        if (activity.length > p.windowSamples) activity.shift();
        if (activity.length >= Math.min(10, p.windowSamples)) {
          const mean = activity.reduce((a, b) => a + b, 0) / activity.length;
          variance = activity.reduce((a, b) => a + (b - mean) * (b - mean), 0) / activity.length;
          if (variance < p.lowActivityThreshold) warnings.push({code: 'driver-attention-low', message: 'Illustrative engagement proxy: low steering activity variance ' + variance.toFixed(3) + ' (heuristic only, not a physiological model)'});
        }
      }
      return result('driver-monitoring', observations.timeMs, {action: validateAdasAction({}), warnings, steeringVariance: variance, samples: activity.length});
    }
  });
}

function createLocalization(params = {}) {
  const p = {gnssSensorId: 'gnss', imuSensorId: 'imu', wheelSpeedSensorId: 'wheel-speed', gnssWeight: 0.3, ...params};
  check(finite(p.gnssWeight, 0, 1), 'Localization weights outside validity range');
  let x = 0, z = 0, heading = 0, prevTimeMs = null, initialized = false;
  return Object.freeze({
    id: 'localization', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('localization'), params: Object.freeze(p),
    reset() { x = 0; z = 0; heading = 0; prevTimeMs = null; initialized = false; },
    update(observations) {
      validateObservations(observations);
      const {vehicleSignals: signals} = observations;
      const dtS = prevTimeMs === null ? 0 : (observations.timeMs - prevTimeMs) / 1000;
      prevTimeMs = observations.timeMs;
      const wheel = bySensor(observations.readings, p.wheelSpeedSensorId);
      const imu = bySensor(observations.readings, p.imuSensorId);
      const gnss = bySensor(observations.readings, p.gnssSensorId);
      const speed = wheel ? wheel.values.wheelsMps.reduce((a, b) => a + b, 0) / 4 : signals.speedMps;
      const yawRate = imu ? imu.values.gyroYawRps : signals.yawRateRps;
      heading += yawRate * dtS;
      x += speed * Math.cos(heading) * dtS;
      z += speed * Math.sin(heading) * dtS;
      if (!initialized) { x = signals.xM; z = signals.zM; heading = signals.headingRad; initialized = true; }
      let ex = x, ez = z, fused = false;
      if (gnss) {
        ex = p.gnssWeight * gnss.values.xM + (1 - p.gnssWeight) * x;
        ez = p.gnssWeight * gnss.values.zM + (1 - p.gnssWeight) * z;
        fused = true;
      }
      return result('localization', observations.timeMs, {action: validateAdasAction({}), estimate: {xM: ex, zM: ez, headingRad: heading, fused, model: 'dead reckoning fused with GNSS by fixed weights; illustrative complementary filter'}});
    }
  });
}

function createPathPlanning(params = {}) {
  const p = {lidarSensorId: 'front-lidar', goalForwardM: 40, cellSizeM: 1, forwardCells: 60, lateralCells: 20, ...params};
  check(finite(p.goalForwardM, 5, p.forwardCells * p.cellSizeM) && finite(p.cellSizeM, 0.5, 5), 'Path planning parameters outside validity range');
  return Object.freeze({
    id: 'path-planning', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('path-planning'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const {vehicleSignals: signals} = observations;
      const reading = bySensor(observations.readings, p.lidarSensorId);
      // Transform world points into the ego frame using odometry signals.
      const egoPoints = [];
      if (reading) {
        const cos = Math.cos(-signals.headingRad), sin = Math.sin(-signals.headingRad);
        for (let i = 0; i + 2 < reading.values.pointsWorld.length; i += 3) {
          const dx = reading.values.pointsWorld[i] - signals.xM, dz = reading.values.pointsWorld[i + 2] - signals.zM;
          egoPoints.push([dx * cos - dz * sin, dx * sin + dz * cos]);
        }
      }
      const grid = buildOccupancyGrid(egoPoints, {cols: p.forwardCells, rows: p.lateralCells, cellSizeM: p.cellSizeM});
      // Bounded A* over the counter grid; occupied cells are avoided.
      const occupied = (col, row) => grid.cells[row * grid.cols + col] > 0;
      const goalCol = Math.min(grid.cols - 1, Math.round(p.goalForwardM / p.cellSizeM));
      const start = [0, Math.floor(grid.rows / 2)];
      const goal = [goalCol, Math.floor(grid.rows / 2)];
      const open = [start], cameFrom = new Map(), cost = new Map([[start.join(), 0]]);
      let found = null, expansions = 0;
      while (open.length && expansions < 4000) {
        expansions++;
        open.sort((a, b) => (cost.get(a.join()) + Math.hypot(a[0] - goal[0], a[1] - goal[1])) - (cost.get(b.join()) + Math.hypot(b[0] - goal[0], b[1] - goal[1])));
        const current = open.shift();
        if (current[0] === goal[0] && current[1] === goal[1]) { found = current; break; }
        for (const [dc, dr] of [[1, 0], [1, 1], [1, -1], [0, 1], [0, -1]]) {
          const next = [current[0] + dc, current[1] + dr];
          if (next[0] < 0 || next[0] >= grid.cols || next[1] < 0 || next[1] >= grid.rows || occupied(next[0], next[1])) continue;
          const nextCost = (cost.get(current.join()) ?? 0) + Math.hypot(dc, dr);
          if (nextCost < (cost.get(next.join()) ?? Infinity)) {
            cost.set(next.join(), nextCost); cameFrom.set(next.join(), current); open.push(next);
          }
        }
      }
      const waypoints = [];
      if (found) {
        let node = found;
        while (node) { waypoints.unshift({x: node[0] * p.cellSizeM, z: (node[1] - Math.floor(grid.rows / 2)) * p.cellSizeM}); node = cameFrom.get(node.join()); }
      }
      return result('path-planning', observations.timeMs, {action: validateAdasAction({}), waypoints, planFound: found !== null, occupiedCells: grid.cells.filter(c => c > 0).length, expansions, model: 'bounded A* over LiDAR occupancy grid; static obstacles only'});
    }
  });
}

function createTrajectoryTracking(params = {}) {
  const p = {waypoints: [], lookaheadM: 6, kp: 0.8, kpsi: 1.5, maxSteering: 0.35, ...params};
  check(Array.isArray(p.waypoints) && p.waypoints.length <= 200 && finite(p.lookaheadM, 1, 20), 'Trajectory tracking parameters outside validity range');
  return Object.freeze({
    id: 'trajectory-tracking', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('trajectory-tracking'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const {vehicleSignals: signals} = observations;
      let steering = 0, target = null, crossTrackM = null, headingErrorRad = null;
      if (p.waypoints.length) {
        // Nearest waypoint ahead in the ego frame.
        let best = null;
        for (const wp of p.waypoints) {
          if (wp.x < -0.5) continue;
          const distance = Math.hypot(wp.x, wp.z);
          if (distance <= p.lookaheadM && (!best || distance < best.distance)) best = {...wp, distance};
        }
        target = best;
        if (best) {
          crossTrackM = best.z;
          // Waypoints are expressed in the ego frame each tick, so the path
          // direction to the lookahead point is the heading error proxy.
          headingErrorRad = Math.atan2(best.z, Math.max(0.1, best.x));
          steering = clamp(p.kp * crossTrackM + p.kpsi * headingErrorRad, -p.maxSteering, p.maxSteering);
        }
      }
      return result('trajectory-tracking', observations.timeMs, {action: validateAdasAction({throttle: 0, brake: 0, steering}), target, crossTrackM, headingErrorRad});
    }
  });
}

function createObstacleDetection(params = {}) {
  const p = {lidarSensorId: 'front-lidar', binDeg: 5, maxRangeM: 60, minPoints: 2, ...params};
  check(finite(p.binDeg, 1, 30) && finite(p.maxRangeM, 5, 200), 'Obstacle detection parameters outside validity range');
  return Object.freeze({
    id: 'obstacle-detection', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('obstacle-detection'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const reading = bySensor(observations.readings, p.lidarSensorId);
      const clusters = [];
      if (reading) {
        const bins = new Map();
        const cos = Math.cos(reading.pose.headingRad), sin = Math.sin(reading.pose.headingRad);
        for (let i = 0; i + 2 < reading.values.pointsWorld.length; i += 3) {
          const dx = reading.values.pointsWorld[i] - reading.pose.position[0], dz = reading.values.pointsWorld[i + 2] - reading.pose.position[2];
          const forward = dx * cos + dz * sin, lateral = -dx * sin + dz * cos;
          if (forward <= 0 || forward > p.maxRangeM) continue;
          const azimuth = Math.atan2(lateral, forward);
          const bin = Math.round(azimuth / (p.binDeg * Math.PI / 180));
          const entry = bins.get(bin) ?? {azimuthBin: bin, points: 0, minRangeM: Infinity};
          entry.points++; entry.minRangeM = Math.min(entry.minRangeM, Math.hypot(forward, lateral));
          bins.set(bin, entry);
        }
        for (const entry of bins.values()) if (entry.points >= p.minPoints) clusters.push({azimuthRad: entry.azimuthBin * p.binDeg * Math.PI / 180, rangeM: entry.minRangeM, pointCount: entry.points});
        clusters.sort((a, b) => a.rangeM - b.rangeM);
      }
      return result('obstacle-detection', observations.timeMs, {action: validateAdasAction({}), clusters, nearest: clusters[0] ?? null, model: 'azimuth-bin point clustering over LiDAR returns'});
    }
  });
}

function createSensorFusion(params = {}) {
  const p = {radarSensorId: 'front-radar', lidarSensorId: 'front-lidar', azimuthGateRad: 0.15, rangeGateM: 4, lidarWeight: 0.6, ...params};
  check(finite(p.lidarWeight, 0, 1) && finite(p.azimuthGateRad, 0.01, 0.5), 'Fusion parameters outside validity range');
  return Object.freeze({
    id: 'sensor-fusion', boundary: ADAS_BOUNDARY, descriptor: adasControllerDescriptor('sensor-fusion'), params: Object.freeze(p),
    update(observations) {
      validateObservations(observations);
      const radar = bySensor(observations.readings, p.radarSensorId);
      const lidar = bySensor(observations.readings, p.lidarSensorId);
      const radarDetections = radar ? radar.values.detections : [];
      const lidarClusters = [];
      if (lidar) {
        const bins = new Map();
        const cos = Math.cos(lidar.pose.headingRad), sin = Math.sin(lidar.pose.headingRad);
        for (let i = 0; i + 2 < lidar.values.pointsWorld.length; i += 3) {
          const dx = lidar.values.pointsWorld[i] - lidar.pose.position[0], dz = lidar.values.pointsWorld[i + 2] - lidar.pose.position[2];
          const forward = dx * cos + dz * sin, lateral = -dx * sin + dz * cos;
          if (forward <= 0) continue;
          const azimuth = Math.atan2(lateral, forward);
          const bin = Math.round(azimuth / p.azimuthGateRad);
          const entry = bins.get(bin) ?? {bin, points: 0, minRangeM: Infinity};
          entry.points++; entry.minRangeM = Math.min(entry.minRangeM, Math.hypot(forward, lateral));
          bins.set(bin, entry);
        }
        for (const entry of bins.values()) if (entry.points >= 3) lidarClusters.push({azimuthRad: entry.bin * p.azimuthGateRad, rangeM: entry.minRangeM, pointCount: entry.points});
      }
      const objects = [];
      const usedRadar = new Set();
      for (const cluster of lidarClusters) {
        const match = radarDetections.find((d, index) => !usedRadar.has(index) && Math.abs(d.azimuthRad - cluster.azimuthRad) < p.azimuthGateRad && Math.abs(d.rangeM - cluster.rangeM) < p.rangeGateM);
        if (match) {
          usedRadar.add(radarDetections.indexOf(match));
          objects.push({rangeM: p.lidarWeight * cluster.rangeM + (1 - p.lidarWeight) * match.rangeM, azimuthRad: cluster.azimuthRad, radialClosingMps: match.radialClosingMps, confidence: 'high', sources: ['radar', 'lidar']});
        } else {
          objects.push({rangeM: cluster.rangeM, azimuthRad: cluster.azimuthRad, radialClosingMps: null, confidence: 'medium', sources: ['lidar']});
        }
      }
      radarDetections.forEach((d, index) => { if (!usedRadar.has(index)) objects.push({rangeM: d.rangeM, azimuthRad: d.azimuthRad, radialClosingMps: d.radialClosingMps, confidence: 'medium', sources: ['radar']}); });
      objects.sort((a, b) => a.rangeM - b.rangeM);
      return result('sensor-fusion', observations.timeMs, {action: validateAdasAction({}), objects, fusedView: buildFusedView(objects), model: 'range/azimuth gated association with fixed weights; not a Bayes filter'});
    }
  });
}

const FACTORIES = Object.freeze({
  acc: createAcc, ldw: createLdw, lka: createLka, bsm: createBsm, fcw: createFcw, aeb: createAeb,
  tsr: createTsr, parking: createParking, surround: createSurroundView, 'driver-monitoring': createDriverMonitoring,
  localization: createLocalization, 'path-planning': createPathPlanning, 'trajectory-tracking': createTrajectoryTracking,
  'obstacle-detection': createObstacleDetection, 'sensor-fusion': createSensorFusion
});

/** Create one sample ADAS controller by registry id. */
export function createAdasController(id, params = DEFAULT_PARAMS) {
  check(Object.hasOwn(FACTORIES, id), 'Unknown ADAS sample controller: ' + String(id));
  return FACTORIES[id](params);
}

export const ADAS_CONTROLLER_IDS = Object.freeze(Object.keys(FACTORIES));