// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Demo B harness (mission §52): ADAS virtual validation campaign — road
// scenario, ego vehicle, traffic actors, virtual sensors, a sample ADAS
// controller, execution, sensor feeds, detections, controller-behavior
// measurement, expected-vs-actual comparison, test evidence and replay.
// Reuses the existing simulation engine, replay and headless conventions.
//
// HONESTY: every artifact produced here is SIMULATED. Sample controllers are
// illustrative and never production-qualified; simulated outcomes are not
// measured vehicle performance and carry no physical qualification.
import {SimulationEngine, MAX_SCENARIO_STEPS} from './simulation-engine.mjs';
import {SIMotionProvider} from './si-motion.mjs';
import {Project} from './domain.mjs';
import {CODES, expect} from '../core/errors.mjs';
import {sha256Hex} from './adas-sha256.mjs';
import {createSensorSuite} from './sensor-models.mjs';
import {validateScene} from './sensor-scene.mjs';
import {createSensorRecorder, replaySensorRecording, alignSensorTimestamps} from './sensor-recording.mjs';
import {createAdasController, validateObservations} from './adas-controllers.mjs';
import {validateAdasAction, adasControllerDescriptor, evaluateCriteria, ADAS_BOUNDARY} from './adas-contract.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const round = (v, digits = 6) => Number.isFinite(v) ? Number(v.toFixed(digits)) : v;

/** Scripted lead-vehicle speed profile: constant, then linear deceleration to standstill. */
function leadProfile(tMs, {initialSpeedMps, decelStartMs, decelMps2}) {
  const t = tMs / 1000;
  const t0 = decelStartMs / 1000;
  if (decelMps2 <= 0 || initialSpeedMps <= 0) return {speedMps: initialSpeedMps, distance: initialSpeedMps * t};
  if (t <= t0) return {speedMps: initialSpeedMps, distance: initialSpeedMps * t};
  const brakeTime = Math.min(t - t0, initialSpeedMps / decelMps2);
  const speed = Math.max(0, initialSpeedMps - decelMps2 * brakeTime);
  const distance = initialSpeedMps * t0 + initialSpeedMps * brakeTime - 0.5 * decelMps2 * brakeTime * brakeTime;
  return {speedMps: speed, distance};
}

export const DEMO_B_SCENARIOS = Object.freeze({
  'acc-leading-deceleration': Object.freeze({
    id: 'acc-leading-deceleration',
    description: 'Ego at 8 m/s follows a lead vehicle that decelerates to a standstill; ACC must regulate the gap without collision.',
    ego: {initialSpeedMps: 8},
    steps: 400,
    actors: Object.freeze([{id: 'lead', kind: 'vehicle', lane: 0, startX: 34, size: [4.2, 1.5, 1.8], profile: Object.freeze({initialSpeedMps: 8, decelStartMs: 6000, decelMps2: 2})}]),
    controller: Object.freeze({id: 'acc', params: Object.freeze({setpointMps: 8, headwayS: 1.5, minGapM: 6, radarSensorId: 'front-radar'})}),
    sensors: Object.freeze([
      Object.freeze({id: 'front-radar', kind: 'radar', mount: Object.freeze({mountedOnEgo: true, egoOffset: [3, 1, 0]}), rangeM: 100, rateHz: 20, latencyTicks: 1, noise: Object.freeze({model: 'gaussian', stdDev: 0.4})}),
      Object.freeze({id: 'front-lidar', kind: 'lidar', mount: Object.freeze({mountedOnEgo: true, egoOffset: [3, 1.4, 0]}), channels: 16, samples: 48, rangeM: 60, rateHz: 10}),
      Object.freeze({id: 'gnss', kind: 'gnss', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 1.5, 0]}), rateHz: 5, noise: Object.freeze({model: 'gaussian', stdDev: 1.0})}),
      Object.freeze({id: 'imu', kind: 'imu', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.5, 0]}), rateHz: 50}),
      Object.freeze({id: 'wheel-speed', kind: 'wheel-speed', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.3, 0]}), rateHz: 50}),
      Object.freeze({id: 'steering-angle', kind: 'steering-angle', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.8, 0]}), rateHz: 50})
    ]),
    driverInputs: () => Object.freeze({steering: 0}),
    expected: Object.freeze({noCollision: true, gapRegulated: true, leadTracked: true}),
    criteria(m) {
      const gaps = m.gaps.filter(g => g !== null);
      const minGap = gaps.length ? Math.min(...gaps) : null;
      const regulated = m.regulatedGaps.length ? m.regulatedGaps.reduce((a, b) => a + b, 0) / m.regulatedGaps.length : null;
      return [
        {criterion: 'no collision with lead vehicle', expected: 'minimum gap >= 2 m', actual: minGap === null ? 'no lead observed' : minGap.toFixed(2) + ' m', verdict: minGap !== null && minGap >= 2 ? 'pass' : 'fail'},
        {criterion: 'gap regulated near target (mean |gap-target| <= 5 m in steady phase)', expected: '<= 5 m', actual: regulated === null ? 'n/a' : regulated.toFixed(2) + ' m', verdict: regulated !== null && regulated <= 5 ? 'pass' : 'fail'},
        {criterion: 'ACC intervention observed (brake or reduced throttle vs free drive)', expected: 'brake > 0 at least once', actual: m.maxBrake.toFixed(2), verdict: m.maxBrake > 0 ? 'pass' : 'fail'},
        {criterion: 'no emergency braking escalation', expected: 'AEB-level brake never required', actual: m.maxBrake.toFixed(2), verdict: m.maxBrake < 0.95 ? 'pass' : 'fail'}
      ];
    }
  }),
  'aeb-stationary-obstacle': Object.freeze({
    id: 'aeb-stationary-obstacle',
    description: 'Ego at 8 m/s approaches a stationary obstacle; AEB must warn (FCW observer) and brake to avoid collision.',
    ego: {initialSpeedMps: 8},
    steps: 250,
    actors: Object.freeze([{id: 'obstacle', kind: 'obstacle', lane: 0, startX: 40, size: [0.6, 1.2, 0.6], profile: Object.freeze({initialSpeedMps: 0, decelStartMs: 0, decelMps2: 0})}]),
    controller: Object.freeze({id: 'aeb', params: Object.freeze({radarSensorId: 'front-radar', emergencyTtcS: 1.6, maxRangeM: 30})}),
    sensors: Object.freeze([
      Object.freeze({id: 'front-radar', kind: 'radar', mount: Object.freeze({mountedOnEgo: true, egoOffset: [3, 1, 0]}), rangeM: 100, rateHz: 20, latencyTicks: 1}),
      Object.freeze({id: 'imu', kind: 'imu', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.5, 0]}), rateHz: 50}),
      Object.freeze({id: 'wheel-speed', kind: 'wheel-speed', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.3, 0]}), rateHz: 50})
    ]),
    driverInputs: () => Object.freeze({steering: 0}),
    expected: Object.freeze({collisionAvoided: true, fcwBeforeAeb: true, aebTriggered: true}),
    criteria(m) {
      const gaps = m.gaps.filter(g => g !== null);
      const minGap = gaps.length ? Math.min(...gaps) : null;
      return [
        {criterion: 'collision avoided', expected: 'minimum gap >= 2 m', actual: minGap === null ? 'obstacle never observed' : minGap.toFixed(2) + ' m', verdict: minGap !== null && minGap >= 2 ? 'pass' : 'fail'},
        {criterion: 'AEB triggered', expected: 'full brake observed', actual: m.aebTriggered ? 'yes (max brake ' + m.maxBrake.toFixed(2) + ')' : 'no', verdict: m.aebTriggered && m.maxBrake >= 0.95 ? 'pass' : 'fail'},
        {criterion: 'FCW warning precedes AEB braking', expected: 'FCW warning at or before first full brake', actual: m.fcwFirstMs !== null && m.brakeFirstMs !== null ? 'FCW ' + m.fcwFirstMs + ' ms, brake ' + m.brakeFirstMs + ' ms' : 'not observed', verdict: m.fcwFirstMs !== null && m.brakeFirstMs !== null && m.fcwFirstMs <= m.brakeFirstMs ? 'pass' : 'fail'},
        {criterion: 'ego comes to rest', expected: 'final speed <= 0.5 m/s', actual: m.finalSpeedMps.toFixed(2) + ' m/s', verdict: m.finalSpeedMps <= 0.5 ? 'pass' : 'fail'}
      ];
    }
  }),
  'ldw-lane-drift': Object.freeze({
    id: 'ldw-lane-drift',
    description: 'Open-loop driver steering drifts the ego toward the right lane marking; LDW must warn before the marking is crossed.',
    ego: {initialSpeedMps: 6},
    steps: 150,
    actors: Object.freeze([]),
    controller: Object.freeze({id: 'ldw', params: Object.freeze({cameraSensorId: 'front-segmentation', warnOffsetM: 0.45, persistenceMs: 400})}),
    sensors: Object.freeze([
      Object.freeze({id: 'front-segmentation', kind: 'segmentation-camera', mount: Object.freeze({mountedOnEgo: true, egoOffset: [2.5, 1.2, 0], orientationRad: [0, -0.35, 0]}), resolution: [64, 36], rangeM: 40, rateHz: 10, latencyTicks: 1}),
      Object.freeze({id: 'wheel-speed', kind: 'wheel-speed', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.3, 0]}), rateHz: 50}),
      Object.freeze({id: 'steering-angle', kind: 'steering-angle', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.8, 0]}), rateHz: 50}),
      Object.freeze({id: 'imu', kind: 'imu', mount: Object.freeze({mountedOnEgo: true, egoOffset: [0, 0.5, 0]}), rateHz: 50})
    ]),
    driverInputs: tMs => Object.freeze({steering: tMs < 3000 ? 0 : Math.min(0.08, (tMs - 3000) / 1000 * 0.02)}),
    expected: Object.freeze({warningIssued: true, warningBeforeMarkingCrossed: true}),
    criteria(m) {
      return [
        {criterion: 'lane departure warning issued', expected: 'at least one warning', actual: m.warningCount + ' warnings', verdict: m.warningCount > 0 ? 'pass' : 'fail'},
        {criterion: 'warning precedes marking crossing (ground truth |lateral offset| >= 1.75 m)', expected: 'first warning before first crossing', actual: m.firstWarningMs !== null && m.firstCrossingMs !== null ? 'warning ' + m.firstWarningMs + ' ms, crossing ' + m.firstCrossingMs + ' ms' : 'not observed', verdict: m.firstWarningMs !== null && m.firstCrossingMs !== null && m.firstWarningMs < m.firstCrossingMs ? 'pass' : 'fail'},
        {criterion: 'lane perception available', expected: 'lane-marking observations in most steps', actual: m.laneVisibleSteps + '/' + m.steps + ' steps', verdict: m.laneVisibleSteps > m.steps * 0.5 ? 'pass' : 'fail'}
      ];
    }
  })
});

export const DEMO_B_SCENARIO_IDS = Object.freeze(Object.keys(DEMO_B_SCENARIOS));

/** Build the raycast scene for one Demo B step from scripted actors. */
export function demoBScene(scenario, actorStates) {
  return validateScene({
    ground: {elevationM: 0}, laneWidthM: 3.5, laneMarkingOffsetM: 1.75,
    objects: actorStates.map(actor => ({
      id: actor.id, kind: actor.kind, position: [actor.x, actor.size[1] / 2, actor.lane * 3.5],
      size: actor.size, heading: 0, velocity: [actor.speedMps, 0]
    }))
  });
}

/**
 * Run one Demo B campaign. Deterministic: same seed and scenario always
 * produce byte-identical measurements and evidence digests.
 *
 * Injection seam (issue #694): `session` admits a read-only live orchestrator
 * session created by lab/demo-environment-core.mjs createDemoEnvironmentSession.
 * When provided, the campaign executes over the ONE live vehicle, the session
 * actor/traffic model and the session sensor suite instead of the internally
 * constructed base-stack provider/suite. The session surface is read-only: this
 * campaign only executes over it and never reconfigures it. Without a session the
 * admitted base-stack campaign runs unchanged (explicitly recorded as
 * execution.mode 'base-stack' in the evidence).
 */
export function runDemoB({scenarioId, seed = 20261216, captureLimit = 0, session = null} = {}) {
  check(Object.hasOwn(DEMO_B_SCENARIOS, scenarioId), 'Unknown Demo B scenario: ' + String(scenarioId));
  check(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Seed must be uint32');
  const scenario = DEMO_B_SCENARIOS[scenarioId];
  check(scenario.steps >= 1 && scenario.steps <= MAX_SCENARIO_STEPS, 'Scenario step count outside published limits');
  const usingSession = session !== null && session !== undefined;
  let engine;
  let suite;
  let execution;
  if (usingSession) {
    check(session.schema === 'zarc-studio.demo-environment-session/1', 'Invalid demo-environment session');
    check(session.seed === seed, 'Session seed must equal the campaign seed');
    check(session.ego?.initialSpeedMps === scenario.ego.initialSpeedMps, 'Session ego initial speed must equal the scenario ego initial speed');
    check(JSON.stringify(session.actorScript) === JSON.stringify(scenario.actors), 'Session actor script must equal the scenario traffic actors');
    const sessionSensorIds = new Set(session.sensorConfigs.map(s => s.id));
    check(scenario.sensors.every(s => sessionSensorIds.has(s.id)), 'Session sensor suite must cover the scenario sensors');
    if (scenario.controller.params.radarSensorId !== undefined) check(sessionSensorIds.has(scenario.controller.params.radarSensorId), 'Session sensor suite must cover the controller radar sensor');
    engine = session.engine;
    suite = session.createSensorSuite();
    execution = Object.freeze({mode: 'kernel-session', sessionId: session.sessionId, providerId: session.vehicle.providerId, vehicleModel: session.vehicle.model, sensorSource: 'kernel-session'});
  } else {
    execution = Object.freeze({mode: 'base-stack'});
  }
  const project = new Project().snapshot();
  const ego = new SIMotionProvider();
  ego.state.speed = scenario.ego.initialSpeedMps;

  class DemoBProvider {
    #actors; #timeMs = 0; #closed = false;
    constructor() { this.#actors = scenario.actors.map(actor => ({...actor, x: actor.startX, speedMps: actor.profile.initialSpeedMps})); }
    initialize(config, runSeed) { check(config && typeof config === 'object', 'Invalid Demo B configuration'); check(Number.isSafeInteger(runSeed), 'Invalid seed'); }
    reset() { this.#timeMs = 0; this.#actors = scenario.actors.map(actor => ({...actor, x: actor.startX, speedMps: actor.profile.initialSpeedMps})); return this.snapshot(); }
    validateInput(input) { validateAdasAction(input); }
    step(dtMs, input) {
      check(dtMs === 100, 'Demo B requires a 100 ms logical step');
      const action = validateAdasAction(input);
      ego.step(project, {throttle: action.throttle, brake: action.brake, steering: action.steering, friction: 1});
      for (const actor of this.#actors) {
        const profile = leadProfile(this.#timeMs, actor.profile);
        actor.x = actor.startX + profile.distance;
        actor.speedMps = profile.speedMps;
      }
      this.#timeMs += dtMs;
      return this.snapshot();
    }
    snapshot() {
      return {timeMs: this.#timeMs, vehicle: structuredClone(ego.state), actors: this.#actors.map(a => ({id: a.id, kind: a.kind, lane: a.lane, x: a.x, speedMps: a.speedMps, size: a.size}))};
    }
    close() { this.#closed = true; }
  }

  if (!usingSession) {
    const provider = new DemoBProvider();
    engine = new SimulationEngine(provider, {scenario: scenarioId, seed}, {seed, stepMs: 100});
    suite = createSensorSuite(scenario.sensors, {seed: seed ^ 0x5a5a});
  }
  const controller = createAdasController(scenario.controller.id, scenario.controller.params);
  const fcwObserver = scenarioId === 'aeb-stationary-obstacle' ? createAdasController('fcw', {radarSensorId: 'front-radar'}) : null;
  const recorder = createSensorRecorder(Math.min(512, scenario.steps));
  const trajectory = [];
  const measurements = {gaps: [], regulatedGaps: [], maxBrake: 0, aebTriggered: false, fcwFirstMs: null, brakeFirstMs: null, finalSpeedMps: 0,
    warningCount: 0, firstWarningMs: null, firstCrossingMs: null, laneVisibleSteps: 0, steps: scenario.steps, minGap: null};
  const recordedInputs = [];
  const warningsLog = [];
  const detectionLog = [];
  let input = validateAdasAction({throttle: 0.5, brake: 0, steering: 0});

  try {
    engine.reset();
    engine.start();
    for (let stepIndex = 0; stepIndex < scenario.steps; stepIndex++) {
      const frame = engine.step(input);
      const model = frame.model;
      recordedInputs.push(input);
      const scene = demoBScene(scenario, model.actors);
      const vehicle = model.vehicle;
      const sensorOut = suite.step({timeMs: vehicle.timeMs, x: vehicle.x, z: vehicle.y, heading: vehicle.heading, speed: vehicle.speed,
        acceleration: vehicle.acceleration, yawRate: vehicle.yawRate, steering: vehicle.steering, brake: vehicle.brake, throttle: 0}, scene);
      recorder.add(sensorOut);
      const observations = {timeMs: vehicle.timeMs, readings: sensorOut.readings,
        vehicleSignals: {speedMps: vehicle.speed, steeringRatio: vehicle.steering, yawRateRps: vehicle.yawRate, accelerationMps2: vehicle.acceleration, headingRad: vehicle.heading, xM: vehicle.x, zM: vehicle.y}};
      validateObservations(observations);
      const controllerOut = controller.update(observations);
      const fcwOut = fcwObserver ? fcwObserver.update(observations) : null;
      for (const warning of controllerOut.warnings) warningsLog.push({timeMs: vehicle.timeMs, code: warning.code, message: warning.message});
      if (fcwOut) for (const warning of fcwOut.warnings) if (measurements.fcwFirstMs === null) measurements.fcwFirstMs = vehicle.timeMs;
      const radarReading = sensorOut.readings.find(r => r.sensorId === scenario.controller.params.radarSensorId && r.quality === 'valid');
      if (radarReading && radarReading.values.detections.length) detectionLog.push({timeMs: vehicle.timeMs, detections: radarReading.values.detections.map(d => ({objectId: d.objectId, rangeM: round(d.rangeM, 2), radialClosingMps: round(d.radialClosingMps, 2)}))});
      // Ground-truth measurement (harness-only; never given to controllers).
      const lead = model.actors[0];
      const gap = lead ? lead.x - vehicle.x : null;
      if (gap !== null && gap < 90) measurements.gaps.push(round(gap, 3));
      if (gap !== null && stepIndex >= scenario.steps / 2 && gap < 90) measurements.regulatedGaps.push(round(Math.abs(gap - (6 + 1.5 * vehicle.speed)), 3));
      measurements.maxBrake = Math.max(measurements.maxBrake, controllerOut.action.brake);
      if (controllerOut.triggered) measurements.aebTriggered = true;
      if (controllerOut.action.brake >= 0.95 && measurements.brakeFirstMs === null) measurements.brakeFirstMs = vehicle.timeMs;
      for (const warning of controllerOut.warnings) if (measurements.firstWarningMs === null) measurements.firstWarningMs = vehicle.timeMs;
      // Ground-truth marking crossing (harness measurement, never given to controllers).
      if (scenarioId === 'ldw-lane-drift' && measurements.firstCrossingMs === null && vehicle.y >= 1.75) measurements.firstCrossingMs = vehicle.timeMs;
      if (controllerOut.laneVisible) measurements.laneVisibleSteps++;
      measurements.warningCount += controllerOut.warnings.length;
      trajectory.push({timeMs: vehicle.timeMs, x: round(vehicle.x, 3), z: round(vehicle.y, 3), speed: round(vehicle.speed, 3)});
      input = controllerOut.action ?? validateAdasAction(scenario.driverInputs(vehicle.timeMs));
      // Open-loop driver override for warning-only controllers.
      if (['ldw', 'bsm', 'tsr', 'surround', 'driver-monitoring'].includes(scenario.controller.id)) input = validateAdasAction(scenario.driverInputs(vehicle.timeMs));
    }
    if (engine.status === 'running') engine.stop();
    const finalVehicle = engine.snapshot().model.vehicle;
    measurements.finalSpeedMps = finalVehicle.speed;
    measurements.minGap = measurements.gaps.length ? Math.min(...measurements.gaps) : null;
    const criteria = evaluateCriteria(scenario.criteria(measurements));
    const recording = recorder.export();
    const digestSource = JSON.stringify({scenarioId, seed, steps: scenario.steps, measurements, criteria, inputs: recordedInputs.map(i => [i.throttle, i.brake, i.steering]), execution});
    const digest = sha256Hex(digestSource);
    return Object.freeze({
      schema: 'zarc-studio.demo-b-evidence/1',
      classification: 'SIMULATION_ONLY',
      sourceKind: 'simulated',
      boundary: ADAS_BOUNDARY,
      execution,
      scenario: Object.freeze({id: scenario.id, description: scenario.description, steps: scenario.steps, seed,
        controller: adasControllerDescriptor(scenario.controller.id), sensors: scenario.sensors.map(s => ({id: s.id, kind: s.kind}))}),
      measurements: Object.freeze(measurements),
      criteria,
      verdict: criteria.verdict,
      evidenceDigestSha256: digest,
      recording: recording,
      recordingDigestSha256: sha256Hex(JSON.stringify(recording)),
      trajectory: Object.freeze(trajectory),
      warnings: Object.freeze(warningsLog),
      detections: Object.freeze(detectionLog.slice(0, 64)),
      limitations: Object.freeze([
        'Fully simulated educational campaign; not measured vehicle performance.',
        'Sample controllers are illustrative and never production-qualified.',
        'Sensor models are bounded analytic fixtures with documented approximations.',
        'Rounded measurements are deterministic evidence, not calibration data.'
      ])
    });
  } finally {
    // A session-provided engine belongs to the orchestrator session lifetime;
    // only an internally constructed engine is closed here.
    if (!usingSession) engine.close();
  }
}

/**
 * Replay verification: re-run the identical campaign and compare evidence
 * digests, then replay the recorded sensor stream deterministically. When the
 * evidence was produced over a kernel session, the same session must be passed
 * so the replay runs through the ONE orchestrator simulation-engine session
 * (issue #694 leg B-12); a mode mismatch is refused, never silently mixed.
 */
export function verifyDemoBReplay(evidence, {replayFrames = 0, session = null} = {}) {
  check(evidence && evidence.schema === 'zarc-studio.demo-b-evidence/1', 'Invalid Demo B evidence');
  check(evidence.classification === 'SIMULATION_ONLY' && evidence.sourceKind === 'simulated', 'Demo B evidence must be simulated');
  const kernelMode = evidence.execution?.mode === 'kernel-session';
  check(kernelMode === Boolean(session), 'Replay mode must match the evidence execution mode (kernel-session evidence requires the session)');
  const rerun = runDemoB({scenarioId: evidence.scenario.id, seed: evidence.scenario.seed, session});
  const digestMatch = rerun.evidenceDigestSha256 === evidence.evidenceDigestSha256;
  const sensorReplay = replaySensorRecording(evidence.recording, {fromFrame: 0, toFrame: replayFrames || evidence.recording.frames.length});
  const alignment = alignSensorTimestamps(evidence.recording);
  return Object.freeze({
    schema: 'zarc-studio.demo-b-replay/1', classification: 'SIMULATION_ONLY', sourceKind: 'simulated',
    deterministicReplay: digestMatch, evidenceDigest: evidence.evidenceDigestSha256, rerunDigest: rerun.evidenceDigestSha256,
    executionMode: evidence.execution?.mode ?? 'base-stack', replayEngine: kernelMode ? 'orchestrator simulation-engine session' : 'internal campaign engine',
    criteriaVerdict: rerun.verdict, criteriaMatch: rerun.verdict === evidence.verdict,
    sensorReplayFrames: sensorReplay.replayedFrames, alignmentGroups: alignment.groups.length,
    note: 'Deterministic re-execution and recorded sensor-stream replay; simulated evidence only.'
  });
}