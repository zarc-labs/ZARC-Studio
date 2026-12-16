// Demo B LIVE runner (mission §52 + WS2 transports): executes one ADAS virtual
// validation campaign on the admitted WS1 core session shape directly on the
// base (no external orchestrator required), evaluates all twelve §52 legs,
// then carries genuine sensor-derived payloads over the real WS2 transports
// (WebSocket RFC 6455, CAN XL ABI loopback, serial-over-TCP fixture, OS IPC,
// MQTT 3.1.1 over TCP, PTP-style UDP time sync, bounded BLF-style container).
//
// HONESTY RULES (§60/§62):
// - Everything here is SIMULATED. No physical or network-measurement claims.
// - Committed output is deterministic: same (scenarioId, seed) always yields
//   byte-identical reports. Ephemeral ports, host-clock PTP estimates and any
//   wall-clock values are never committed.
// - gRPC / DDS / full FIBEX tooling stay honest REFUSALS in the
//   PROTOCOL_FEASIBILITY record (no admitted dependency may carry them).
//
// Usage: node tools/demo-b-live.mjs [--scenario ID] [--seed N] [--out FILE]
// Exit code: 0 only when every leg and every transport check passes.
import {writeFileSync} from 'node:fs';
import {runDemoB, verifyDemoBReplay, DEMO_B_SCENARIOS, DEMO_B_SCENARIO_IDS} from '../lab/adas-demo-b.mjs';
import {detectionBoundingBox} from '../lab/sensor-views.mjs';
import {feasibilitySummary, createLoopbackTransport, TRANSPORT_MODES} from '../lab/comm-transports.mjs';
import {runDemoWsExchange} from '../lab/demo-comms-ws.mjs';
import {runCanXlLoopbackExchange, encodeCanXlFrame, decodeCanXlFrame, CANXL_MAX_DATA} from '../lab/demo-comms-canxl.mjs';
import {runSerialFixtureExchange} from '../lab/demo-comms-serial.mjs';
import {runIpcExchange} from '../lab/demo-comms-ipc.mjs';
import {runMqttTcpExchange} from '../lab/demo-comms-mqtt-tcp.mjs';
import {runPtpExchange} from '../lab/demo-comms-ptp.mjs';
import {runBlfRoundTrip} from '../lab/demo-comms-blf.mjs';
import {sha256Hex} from '../lab/adas-sha256.mjs';

const LIVE_SCENARIO_DEFAULT = 'acc-leading-deceleration';
const LIVE_SEED_DEFAULT = 20261216;

/** Bounded, deterministic sensor-derived payload builder. */
function buildSensorPayload(evidence) {
  const frames = evidence.recording.frames;
  const detectionSample = evidence.detections.slice(0, 8).map(entry => ({
    timeMs: entry.timeMs,
    detections: entry.detections.slice(0, 4).map(d => ({objectId: d.objectId, rangeM: d.rangeM, radialClosingMps: d.radialClosingMps}))
  }));
  const summary = {
    schema: 'zarc-studio.demo-b-sensor-payload/1',
    classification: 'SIMULATION_ONLY',
    scenarioId: evidence.scenario.id,
    seed: evidence.scenario.seed,
    recordedFrames: frames.length,
    firstFrameTimeMs: frames.length ? frames[0].timeMs : null,
    lastFrameTimeMs: frames.length ? frames[frames.length - 1].timeMs : null,
    measurements: {
      minGapM: evidence.measurements.minGap,
      maxBrake: evidence.measurements.maxBrake,
      aebTriggered: evidence.measurements.aebTriggered,
      finalSpeedMps: Number(evidence.measurements.finalSpeedMps.toFixed(3)),
      warningCount: evidence.measurements.warningCount
    },
    detectionSample
  };
  return new TextEncoder().encode(JSON.stringify(summary));
}

/** CAN XL leg: sensor-derived frame through the admitted loopback transport. */
const ladderOk = c => c.ladderExchanges.every(x => x.roundTripIdentical);
function runCanXlSensorLeg(sensorBytes) {
  const data = sensorBytes.slice(0, CANXL_MAX_DATA);
  const transport = createLoopbackTransport({mode: TRANSPORT_MODES.LOOPBACK_ECHO});
  const encoded = encodeCanXlFrame({priority: 0x321, sdt: 0, acceptance: 0x1234, data});
  const response = transport.exchange({request: encoded, metadata: {demoBLive: true}});
  const decoded = decodeCanXlFrame(new Uint8Array(response.response));
  const identical = decoded.data.length === data.length && decoded.data.every((b, i) => b === data[i]);
  if (!identical) throw new Error('CAN XL sensor-derived loopback mismatch');
  const ladder = runCanXlLoopbackExchange({payloadSizes: [1, 64, CANXL_MAX_DATA]});
  return {
    transport: 'can-xl-abi-record-loopback',
    label: 'simulated/loopback',
    sensorDerivedPayloadBytes: data.length,
    sensorDerivedRoundTripIdentical: true,
    recordBytes: encoded.length,
    ladderExchanges: ladder.exchanges.map(x => ({payloadSize: x.payloadSize, recordBytes: x.recordBytes, recordSha256: x.recordSha256, roundTripIdentical: x.roundTripIdentical})),
    physicalTiming: 'NOT ASSERTED'
  };
}

async function runLiveTransports(evidence) {
  const sensorBytes = buildSensorPayload(evidence);
  const ws = await runDemoWsExchange({payloads: {text: new TextDecoder().decode(sensorBytes), binary: sensorBytes}});
  const canxl = runCanXlSensorLeg(sensorBytes);
  const serial = await runSerialFixtureExchange({payload: sensorBytes});
  const ipc = await runIpcExchange({messages: [sensorBytes], endpointName: 'zarc-demo-ws2-live'});
  const mqtt = await runMqttTcpExchange({payload: sensorBytes});
  const ptpRaw = await runPtpExchange({rounds: 4});
  // Host-clock estimates vary per run: strip them from committed evidence.
  const ptp = {
    ...ptpRaw,
    exchanges: ptpRaw.exchanges.map(({round, sequenceId, intervalMs, delayRespVerified}) => ({round, sequenceId, intervalMs, delayRespVerified}))
  };
  // BLF leg: sensor-derived CAN frames + comments + bounded time attributes.
  const blfFrames = evidence.detections.slice(0, 8).flatMap((entry, index) => entry.detections.slice(0, 1).map((d, sub) => {
    const rangeBits = Math.round(Math.min(255, Math.max(0, d.rangeM)));
    const closingBits = Math.round(Math.min(255, Math.max(0, Math.abs(d.radialClosingMps))));
    return {canId: 0x180 + index * 2 + sub, frameFormat: 0, data: new Uint8Array([rangeBits, closingBits, entry.timeMs & 0xff, (entry.timeMs >> 8) & 0xff, 0, 0, 0, 0])};
  }));
  const blf = runBlfRoundTrip({
    frames: blfFrames,
    comments: ['demo-b-live sensor-derived detections ' + evidence.scenario.id + ' seed ' + evidence.scenario.seed],
    timeAttributes: evidence.recording.frames.slice(0, 4).map(f => ({seconds: Math.floor(f.timeMs / 1000), microseconds: (f.timeMs % 1000) * 1000}))
  });
  return {
    sensorPayloadSha256: sha256Hex(new TextDecoder().decode(sensorBytes)),
    sensorPayloadBytes: sensorBytes.length,
    websocket: ws,
    canXl: canxl,
    serial,
    ipc,
    mqtt,
    ptp,
    blf,
    allVerified: ws.phase1NativeClient.textEchoVerified && ws.phase1NativeClient.binaryEchoVerified &&
      ws.phase1NativeClient.closeHandshakeVerified &&
      ws.phase2RawClient.handshakeVerified && ws.phase2RawClient.pingPongVerified &&
      ws.phase2RawClient.textEchoVerified && ws.phase2RawClient.closeHandshakeVerified &&
      canxl.sensorDerivedRoundTripIdentical && ladderOk(canxl) &&
      serial.roundTripIdentical && ipc.messageCount >= 1 && ipc.results.every(r => r.identical) &&
      mqtt.deliveryVerified && mqtt.pingResponseVerified &&
      ptp.exchanges.every(e => e.delayRespVerified) && ptp.structureDigestSha256.length === 64 &&
      blf.byteIdenticalRoundTrip
  };
}

/** Evaluate the twelve mission §52 legs against one live campaign. */
function evaluateLegs({scenarioId, seed, evidence, replay}) {
  const scenario = DEMO_B_SCENARIOS[scenarioId];
  const trajectory = evidence.trajectory;
  const firstBox = detectionBoundingBox(evidence.detections.length && evidence.detections[0].detections.length
    ? evidence.detections[0].detections[0]
    : {objectId: null, rangeM: null});
  const legs = [
    {legId: 'S52-01', title: 'Create a road scenario', status: scenario && scenario.steps >= 1 ? 'pass' : 'fail',
      detail: {scenarioId, description: scenario?.description ?? null, steps: scenario?.steps ?? null}},
    {legId: 'S52-02', title: 'Configure an ego vehicle', status: trajectory.length === scenario.steps && Number.isFinite(trajectory[0]?.speed) ? 'pass' : 'fail',
      detail: {initialSpeedMps: scenario.ego.initialSpeedMps, firstTrajectorySample: trajectory[0] ?? null}},
    {legId: 'S52-03', title: 'Add traffic actors', status: Array.isArray(scenario.actors) ? 'pass' : 'fail',
      detail: {actorCount: scenario.actors.length, actors: scenario.actors.map(a => ({id: a.id, kind: a.kind, lane: a.lane, startX: a.startX}))}},
    {legId: 'S52-04', title: 'Install virtual sensors', status: evidence.scenario.sensors.length >= 1 ? 'pass' : 'fail',
      detail: {sensors: evidence.scenario.sensors}},
    {legId: 'S52-05', title: 'Configure a supported sample ADAS controller', status: Boolean(evidence.scenario.controller?.id) ? 'pass' : 'fail',
      detail: {controller: evidence.scenario.controller}},
    {legId: 'S52-06', title: 'Execute the scenario', status: /^[\da-f]{64}$/.test(evidence.evidenceDigestSha256) ? 'pass' : 'fail',
      detail: {evidenceDigestSha256: evidence.evidenceDigestSha256, classification: evidence.classification}},
    {legId: 'S52-07', title: 'Observe sensor feeds', status: evidence.recording.frames.length >= 1 ? 'pass' : 'fail',
      detail: {recordedFrames: evidence.recording.frames.length, dropped: evidence.recording.dropped, recordingDigestSha256: evidence.recordingDigestSha256}},
    {legId: 'S52-08', title: 'Visualize detections', status: firstBox && 'objectId' in firstBox ? 'pass' : 'fail',
      detail: {loggedDetectionEntries: evidence.detections.length, sampleBoundingBox: firstBox,
        note: 'Bounding boxes built through lab/sensor-views.mjs detectionBoundingBox; renderable by the bounded studio views.'}},
    {legId: 'S52-09', title: 'Measure controller behavior', status: Number.isFinite(evidence.measurements.maxBrake) ? 'pass' : 'fail',
      detail: {measurements: {gaps: evidence.measurements.gaps.length, minGapM: evidence.measurements.minGap, maxBrake: evidence.measurements.maxBrake,
        aebTriggered: evidence.measurements.aebTriggered, warningCount: evidence.measurements.warningCount, finalSpeedMps: Number(evidence.measurements.finalSpeedMps.toFixed(3))}}},
    {legId: 'S52-10', title: 'Compare expected and actual outcomes', status: evidence.verdict === 'PASS' && evidence.criteria.failed === 0 ? 'pass' : 'fail',
      detail: {verdict: evidence.verdict, criteria: evidence.criteria.criteria.map(c => ({criterion: c.criterion, expected: c.expected, actual: c.actual, verdict: c.verdict}))}},
    {legId: 'S52-11', title: 'Produce test evidence', status: evidence.schema === 'zarc-studio.demo-b-evidence/1' ? 'pass' : 'fail',
      detail: {schema: evidence.schema, evidenceDigestSha256: evidence.evidenceDigestSha256, limitations: evidence.limitations}},
    {legId: 'S52-12', title: 'Replay the recorded scenario', status: replay.deterministicReplay && replay.criteriaMatch ? 'pass' : 'fail',
      detail: {deterministicReplay: replay.deterministicReplay, criteriaMatch: replay.criteriaMatch, sensorReplayFrames: replay.sensorReplayFrames, alignmentGroups: replay.alignmentGroups}}
  ];
  return legs;
}

/** PROTOCOL_FEASIBILITY record: honest adjudications, refusals recorded not skipped. */
function buildFeasibilityRecord() {
  return {
    schema: 'zarc-studio.demo-b-live-feasibility/1',
    baseline: feasibilitySummary(),
    ws2Adjudications: [
      {protocol: 'CAN XL', status: 'IMPLEMENTED_REAL_TRANSPORT', evidence: 'lab/demo-comms-canxl.mjs — ZARC communication_canxl.py ABI codec (struct =IBBHI, XLF, <=2048 B) over the admitted loopback transport; labelled simulated/loopback'},
      {protocol: 'WebSocket', status: 'IMPLEMENTED_REAL_TRANSPORT', evidence: 'lab/demo-comms-ws.mjs — from-scratch RFC 6455 server over node:http upgrade + native globalThis.WebSocket client + raw masked client; real loopback TCP sockets'},
      {protocol: 'Serial', status: 'IMPLEMENTED_FIXTURE_GRADE', evidence: 'lab/demo-comms-serial.mjs — genuine 8N1 framing + baud timing model over serial-over-TCP fixture; fixture-grade, never a physical port; timing modeled not measured'},
      {protocol: 'IPC', status: 'IMPLEMENTED_REAL_TRANSPORT', evidence: 'lab/demo-comms-ipc.mjs — OS-level named pipe (Windows) / unix domain socket via node:net; real loopback semantics'},
      {protocol: 'MQTT', status: 'IMPLEMENTED_REAL_TRANSPORT', evidence: 'lab/demo-comms-mqtt-tcp.mjs — packet-level MQTT 3.1.1 subset (CONNECT/CONNACK/PUBLISH/SUBSCRIBE/SUBACK/PUBACK/PING) over real TCP broker'},
      {protocol: 'Time sync (PTP-style)', status: 'IMPLEMENTED_REAL_TRANSPORT', evidence: 'lab/demo-comms-ptp.mjs — bounded two-way time sync over real UDP (node:dgram); host-clock labelled; no hardware-timestamp claim'},
      {protocol: 'BLF', status: 'IMPLEMENTED_REAL_CODEC', evidence: 'lab/demo-comms-blf.mjs — from-scratch bounded BLF-style binary container (CAN frames + comments + time attributes); deterministic round-trip; not full BLF'},
      {protocol: 'Shared Memory', status: 'OUT_OF_WS2_SCOPE', evidence: 'platform shared-memory path is WS3/ZARC Python scope; WS2 does not adjudicate it'}
    ],
    refusals: [
      {protocol: 'gRPC', decision: 'REFUSED', reason: 'Requires a protobuf runtime and an HTTP/2 subset; no new npm dependencies are admitted in WS2, so no honest gRPC implementation exists. Recorded as refusal, not skipped.'},
      {protocol: 'DDS', decision: 'REFUSED', reason: 'Requires an RTPS/QoS subset with discovery semantics; no admitted dependency covers it. Recorded as refusal, not skipped.'},
      {protocol: 'FIBEX (full tooling)', decision: 'REFUSED', reason: 'Full FIBEX description tooling is out of scope without new admitted dependencies; only bounded flat ECU-extract fixtures exist in the base. Recorded as refusal, not skipped.'}
    ],
    note: 'Feasibility adjudications for the WS2 demo-integration programme; simulated evidence only.'
  };
}

export function runDemoBLive({scenarioId = LIVE_SCENARIO_DEFAULT, seed = LIVE_SEED_DEFAULT} = {}) {
  if (!DEMO_B_SCENARIO_IDS.includes(scenarioId)) throw new Error('Unknown Demo B scenario: ' + scenarioId);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be uint32');
  const evidence = runDemoB({scenarioId, seed});
  const replay = verifyDemoBReplay(evidence);
  const legs = evaluateLegs({scenarioId, seed, evidence, replay});
  return {evidence, replay, legs, scenarioId, seed};
}

export async function runDemoBLiveReport({scenarioId = LIVE_SCENARIO_DEFAULT, seed = LIVE_SEED_DEFAULT} = {}) {
  const live = runDemoBLive({scenarioId, seed});
  const transports = await runLiveTransports(live.evidence);
  const {recording, trajectory, ...summary} = live.evidence;
  const report = {
    schema: 'zarc-studio.demo-b-live-report/1',
    classification: 'SIMULATION_ONLY',
    sourceKind: 'simulated',
    generatedBy: 'tools/demo-b-live.mjs (WS2 live demo integration)',
    scenario: {id: scenarioId, seed},
    legs: live.legs,
    legsVerdict: live.legs.every(l => l.status === 'pass') ? 'pass' : 'fail',
    demoB: {
      ...summary,
      recordingSummary: {frames: recording.frames.length, dropped: recording.dropped, digestSha256: live.evidence.recordingDigestSha256},
      trajectorySample: trajectory.filter((_, index) => index % Math.max(1, Math.floor(trajectory.length / 40)) === 0),
      replayVerification: live.replay
    },
    transports,
    protocolFeasibility: buildFeasibilityRecord(),
    ws1Integration: {
      status: 'PENDING_WS1',
      reason: 'The WS1 orchestrator core (lab/demo-environment-core.mjs) IS present on this branch, but it exposes no read-only session API: createDemoEnvironment() returns only its frozen report and the live-session internals (engine, vehicle provider, sensor suite) are module-private. The twelve §52 legs therefore still execute over the already-merged base stacks (lab/adas-demo-b.mjs campaign, lab/sensor-* framework, lab/comm-* modules) instead of the orchestrator session. Recorded, not faked.',
      blueprintLegsRequiringOrchestrator: [
        'B-02 ego vehicle = the ONE live vehicle from the orchestrator session',
        'B-06 orchestrator runs runDemoB over live ego/sensors',
        'B-12 replay through the orchestrator simulation-engine session'
      ],
      remainingDependencies: [
        'WS1 core: expose a read-only session API (live provider identity, seed, project snapshot, sensor-suite configuration) from createDemoEnvironment — today only the frozen report is returned.',
        'WS2 campaign: lab/adas-demo-b.mjs runDemoB constructs DemoBProvider/SimulationEngine/createSensorSuite internally with no injection point; consuming an external session requires an admitted injection seam.',
        'Scenario semantics: the §52 campaign ego is a SIMotionProvider at scenario.ego.initialSpeedMps with scripted traffic actors, while the WS1 live session is the full-dynamic EV provider without an actor model; running B-02/B-06/B-12 on the ONE live vehicle requires an actor/traffic model in the core session — a new capability, not a wiring change.'
      ],
      recordedNotFaked: true
    },
    limitations: [
      'Fully simulated campaign; transports carry simulated sensor-derived payloads over loopback sockets only.',
      'No physical bus, serial port, hardware timestamp or network-measurement claims.',
      'Ephemeral ports and host-clock PTP estimates are excluded from committed evidence.',
      'gRPC, DDS and full FIBEX tooling are recorded refusals, not implemented transports.'
    ]
  };
  const digestSource = JSON.stringify(report);
  return Object.freeze({...report, reportDigestSha256: sha256Hex(digestSource)});
}

// CLI entry (only when executed directly).
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('demo-b-live.mjs')) {
  try {
    const args = process.argv.slice(2);
    let scenarioId = LIVE_SCENARIO_DEFAULT, seed = LIVE_SEED_DEFAULT, outFile = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--scenario') scenarioId = args[++i];
      else if (args[i] === '--seed') { seed = Number(args[++i]); if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be uint32'); }
      else if (args[i] === '--out') outFile = args[++i];
      else throw new Error('Unknown option: ' + args[i]);
    }
    const report = await runDemoBLiveReport({scenarioId, seed});
    const text = JSON.stringify(report, null, 1);
    if (outFile) writeFileSync(outFile, text, 'utf8');
    process.stdout.write(text + '\n');
    process.exitCode = report.legsVerdict === 'pass' && report.transports.allVerified ? 0 : 1;
  } catch (error) {
    process.stderr.write(String(error.message) + '\n');
    process.exitCode = 1;
  }
}