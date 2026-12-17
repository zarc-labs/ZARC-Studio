/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * W3-DEVWS §35 Virtual ECU development: a bounded, deterministic, synthetic
 * behavioural model of virtual ECUs. There is no firmware execution, no host
 * I/O, no sockets and no wall clock: the caller drives fixed steps and supplies
 * stimuli. Every computed signal is tagged sourceKind 'simulated'; external
 * values injected through the bridge surface are tagged 'external' and only
 * represent what a supported interface delivered — this module never performs
 * that transport itself (real external integration belongs to the trusted
 * runtime bridge). Faults, diagnostics, budgets and resets are simulated
 * planning surfaces, never physical qualification. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const limit = m => expect(false, CODES.LIMIT_EXCEEDED, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const safeInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const VECU_LIMITS = Object.freeze({
  ecus: 8, portsPerEcu: 8, connections: 16, applications: 16, faultsPerTick: 8,
  logEvents: 64, injectionPorts: 32, latencyTicks: 8, messageQueue: 64,
  gain: [0.001, 1000], budgetTicks: [1, 10_000], memoryKib: [16, 262_144],
  clamp: [-1e6, 1e6],
});
export const MODEL_KIND = 'synthetic-behavioural';
export const BEHAVIOURS = Object.freeze(['passthrough', 'gain', 'limit', 'integrator']);
export const LIFECYCLES = Object.freeze(['STOPPED', 'RUNNING', 'PAUSED']);
export const DTC_TABLE = Object.freeze({
  shutdown: '0x1001', dropout: '0x2001', stuck: '0x2002', overrun: '0x3001', undeployed: '0x3002',
});
const BEHAVIOUR_COST = Object.freeze({passthrough: 1, gain: 1, limit: 2, integrator: 3});

export function normalizeVirtualEcuConfig(config) {
  check(shape(config, ['ecus', 'connections', 'applications', 'breakpoints', 'modelKind'], ['ecus']), 'Invalid virtual ECU configuration');
  check(Array.isArray(config.ecus) && config.ecus.length > 0 && config.ecus.length <= VECU_LIMITS.ecus, 'ECU limit exceeded');
  const ecus = config.ecus.map(e => {
    check(shape(e, ['id', 'behaviour', 'gain', 'min', 'max', 'input', 'output', 'memoryKib', 'cpuBudgetTicks', 'cost'], ['id', 'behaviour', 'input', 'output']), 'Invalid ECU entry');
    check(idOK(e.id), 'Invalid ECU identifier');
    check(BEHAVIOURS.includes(e.behaviour), 'Unknown behaviour');
    check(idOK(e.input) && idOK(e.output) && e.input !== e.output, 'Invalid ECU port identifiers');
    if (e.memoryKib !== undefined) check(safeInt(e.memoryKib, ...VECU_LIMITS.memoryKib), 'Invalid memory budget');
    if (e.cpuBudgetTicks !== undefined) check(safeInt(e.cpuBudgetTicks, ...VECU_LIMITS.budgetTicks), 'Invalid CPU budget');
    if (e.behaviour === 'gain') check(finite(e.gain, ...VECU_LIMITS.gain), 'Invalid gain');
    if (e.behaviour === 'limit' || e.behaviour === 'integrator')
      check(Number.isFinite(e.min) && Number.isFinite(e.max) && e.min < e.max && e.min >= VECU_LIMITS.clamp[0] && e.max <= VECU_LIMITS.clamp[1], 'limit/integrator need an ordered finite min/max');
    return {
      id: e.id, behaviour: e.behaviour, gain: e.gain ?? null, min: e.min ?? null, max: e.max ?? null,
      input: e.input, output: e.output, memoryKib: e.memoryKib ?? 1024, cpuBudgetTicks: e.cpuBudgetTicks ?? 100,
      cost: BEHAVIOUR_COST[e.behaviour],
    };
  });
  check(new Set(ecus.map(e => e.id)).size === ecus.length, 'Duplicate ECU identifier');
  const ecuById = new Map(ecus.map(e => [e.id, e]));
  const connections = (config.connections ?? []).map(c => {
    check(shape(c, ['id', 'from', 'to', 'latencyTicks'], ['id', 'from', 'to']), 'Invalid connection entry');
    check(idOK(c.id), 'Invalid connection identifier');
    check(shape(c.from, ['ecu', 'port'], ['ecu', 'port']) && shape(c.to, ['ecu', 'port'], ['ecu', 'port']), 'Invalid connection endpoints');
    const a = ecuById.get(c.from.ecu), b = ecuById.get(c.to.ecu);
    check(a && b, 'Connection references an unknown ECU');
    check(a.output === c.from.port && b.input === c.to.port, 'Connection endpoints do not match the declared ECU ports');
    check(c.latencyTicks === undefined || safeInt(c.latencyTicks, 0, VECU_LIMITS.latencyTicks), 'Invalid connection latency');
    return {id: c.id, from: {ecu: c.from.ecu, port: c.from.port}, to: {ecu: c.to.ecu, port: c.to.port}, latencyTicks: c.latencyTicks ?? 1};
  });
  check(connections.length <= VECU_LIMITS.connections, 'Connection limit exceeded');
  check(new Set(connections.map(c => c.id)).size === connections.length, 'Duplicate connection identifier');
  const applications = (config.applications ?? []).map(app => {
    check(shape(app, ['id', 'ecuId', 'artifact'], ['id', 'ecuId', 'artifact']), 'Invalid application entry');
    check(idOK(app.id) && ecuById.has(app.ecuId), 'Invalid application identity');
    check(shape(app.artifact, ['name', 'sizeBytes'], ['name', 'sizeBytes']), 'Invalid application artifact');
    check(typeof app.artifact.name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(app.artifact.name), 'Invalid artifact name');
    check(safeInt(app.artifact.sizeBytes, 1, 64 * 1024 * 1024), 'Invalid artifact size');
    return {id: app.id, ecuId: app.ecuId, artifact: {name: app.artifact.name, sizeBytes: app.artifact.sizeBytes}};
  });
  check(applications.length <= VECU_LIMITS.applications, 'Application limit exceeded');
  check(new Set(applications.map(a => a.id)).size === applications.length, 'Duplicate application identifier');
  const breakpoints = (config.breakpoints ?? []).map(bp => {
    check(shape(bp, ['ecuId', 'tick'], ['ecuId', 'tick']) && ecuById.has(bp.ecuId) && safeInt(bp.tick, 1, 2 ** 31), 'Invalid breakpoint');
    return {ecuId: bp.ecuId, tick: bp.tick};
  });
  check(breakpoints.length <= VECU_LIMITS.ecus * 2, 'Breakpoint limit exceeded');
  return Object.freeze({
    ecus: Object.freeze(ecus), connections: Object.freeze(connections),
    applications: Object.freeze(applications), breakpoints: Object.freeze(breakpoints),
    modelKind: MODEL_KIND,
  });
}

function initialEcuState(ecu) {
  return {
    lifecycle: 'STOPPED', deployed: false, applicationId: null, deployedAtTick: null, resetCount: 0,
    accumulator: 0, lastInput: 0, output: 0, outputQuality: 'unavailable',
    cpuTicks: 0, overrun: false, log: [], pendingInbound: 0,
  };
}
export function initialVirtualEcuState(config) {
  const normalized = normalizeVirtualEcuConfig(config);
  const ecus = Object.fromEntries(normalized.ecus.map(e => [e.id, initialEcuState(e)]));
  return Object.freeze({
    tick: 0, ecus, queues: Object.freeze({}), measurements: Object.freeze({}),
    dtcs: Object.freeze({}), faults: Object.freeze([]),
    modelKind: MODEL_KIND, execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}

function log(ecuState, tick, level, code, message) {
  const events = [...ecuState.log, {tick, level, code, message}];
  return events.length > VECU_LIMITS.logEvents ? events.slice(events.length - VECU_LIMITS.logEvents) : events;
}

/* §35-04 Runtime lifecycle with an explicit transition table; anything else is
 * refused. §35-12 Virtual reset returns an ECU to its initial internal state
 * while keeping configuration and deployment history. */
const TRANSITIONS = Object.freeze({
  start: {STOPPED: 'RUNNING', RUNNING: 'RUNNING', PAUSED: null},
  stop: {STOPPED: 'STOPPED', RUNNING: 'STOPPED', PAUSED: 'STOPPED'},
  pause: {STOPPED: null, RUNNING: 'PAUSED', PAUSED: 'PAUSED'},
  resume: {STOPPED: null, RUNNING: null, PAUSED: 'RUNNING'},
  reset: {STOPPED: 'STOPPED', RUNNING: 'STOPPED', PAUSED: 'STOPPED'},
});
export function lifecycleAction(state, config, action, ecuId = null) {
  check(state && plain(state.ecus), 'Invalid virtual ECU state');
  const normalized = normalizeVirtualEcuConfig(config);
  check(Object.hasOwn(TRANSITIONS, action), 'Unknown lifecycle action');
  const targets = ecuId === null ? normalized.ecus.map(e => e.id) : [ecuId];
  check(targets.every(id => Object.hasOwn(state.ecus, id)), 'Unknown ECU');
  const ecus = {...state.ecus};
  for (const id of targets) {
    const ecuState = ecus[id];
    const next = TRANSITIONS[action][ecuState.lifecycle];
    check(next !== null, `Lifecycle action ${action} refused from ${ecuState.lifecycle} on ${id}`);
    if (action === 'reset') {
      const ecu = normalized.ecus.find(e => e.id === id);
      const fresh = initialEcuState(ecu);
      ecus[id] = {...fresh, lifecycle: 'STOPPED', deployed: ecuState.deployed, applicationId: ecuState.applicationId, deployedAtTick: ecuState.deployedAtTick, resetCount: ecuState.resetCount + 1, log: log(ecuState, state.tick, 'info', 'reset', `Virtual reset #${ecuState.resetCount + 1}; deployment retained, internals reinitialised.`)};
    } else if (action === 'start' && !ecuState.deployed) {
      ecus[id] = {...ecuState, lifecycle: next, log: log(ecuState, state.tick, 'warn', DTC_TABLE.undeployed, 'Started without a deployed application; behaviour stays inert.')};
    } else {
      ecus[id] = {...ecuState, lifecycle: next};
    }
  }
  const queues = action === 'stop' ? Object.fromEntries(Object.keys(state.queues).map(k => [k, []])) : state.queues;
  return Object.freeze({...state, ecus: Object.freeze(ecus), queues: Object.freeze(queues)});
}

/* §35-02 Application deployment: only declared artifacts onto stopped ECUs. */
export function deployApplication(state, config, applicationId) {
  check(state && plain(state.ecus), 'Invalid virtual ECU state');
  const normalized = normalizeVirtualEcuConfig(config);
  const app = normalized.applications.find(a => a.id === applicationId);
  check(app, 'Unknown application in the configuration');
  const ecuState = state.ecus[app.ecuId];
  check(ecuState, 'Unknown ECU');
  check(ecuState.lifecycle === 'STOPPED', 'Deployment requires the target ECU to be STOPPED');
  check(!ecuState.deployed || ecuState.applicationId === applicationId, 'ECU already carries a different application');
  const ecus = {...state.ecus, [app.ecuId]: {...ecuState, deployed: true, applicationId: app.id, deployedAtTick: state.tick,
    log: log(ecuState, state.tick, 'info', 'deploy', `Deployed ${app.artifact.name} (${app.artifact.sizeBytes} bytes, simulated artifact; execution NOT RUN).`)}};
  return Object.freeze({...state, ecus: Object.freeze(ecus)});
}

/* §35-13 Fault injection: bounded per-tick fault stimuli against ECUs,
 * connections and input ports. */
export function normalizeFaultStimuli(faults) {
  check(Array.isArray(faults), 'Faults must be a list');
  if (faults.length > VECU_LIMITS.faultsPerTick) limit('Fault limit exceeded');
  const seen = new Set();
  return Object.freeze(faults.map(f => {
    check(shape(f, ['target', 'kind', 'durationTicks'], ['target', 'kind', 'durationTicks']), 'Invalid fault entry');
    check(['shutdown', 'dropout', 'stuck'].includes(f.kind), 'Unknown fault kind');
    check(typeof f.target === 'string' && f.target.length <= 96 && !seen.has(f.target), 'Invalid or duplicate fault target');
    seen.add(f.target);
    check(safeInt(f.durationTicks, 1, 1000), 'Invalid fault duration');
    return {target: f.target, kind: f.kind, durationTicks: f.durationTicks};
  }));
}

function measure(store, key, value, quality) {
  if (quality !== 'valid' && quality !== 'external') return store;
  const prior = store[key] ?? {count: 0, sum: 0, min: value, max: value, last: value, sourceKind: 'simulated'};
  return {...store, [key]: {count: prior.count + 1, sum: prior.sum + value, min: Math.min(prior.min, value), max: Math.max(prior.max, value), last: value, sourceKind: prior.sourceKind}};
}

/** One deterministic fixed step over the whole scenario.
 * stimuli: {sensor?:{'ecuId.port':number}, external?:{'ecuId.port':number}, faults?:[...]}
 * All values are synthetic or explicitly external-tagged; nothing is measured
 * from hardware and no time source is consulted. */
export function virtualEcuTick(state, config, stimuli = {}) {
  check(state && plain(state.ecus) && safeInt(state.tick, 0, 2 ** 31), 'Invalid virtual ECU state');
  const normalized = normalizeVirtualEcuConfig(config);
  check(shape(stimuli, ['sensor', 'external', 'faults'], []), 'Invalid tick stimuli');
  const tick = state.tick + 1;
  const faults = new Map(state.faults.filter(f => f.until >= tick).map(f => [`${f.target}:${f.kind}`, f]));
  for (const f of normalizeFaultStimuli(stimuli.faults ?? [])) faults.set(`${f.target}:${f.kind}`, {...f, until: tick + f.durationTicks - 1});
  const ecuIds = new Set(normalized.ecus.map(e => e.id));
  const connectionIds = new Set(normalized.connections.map(c => c.id));
  const portKeys = new Set(normalized.ecus.map(e => `${e.id}.${e.input}`));
  for (const f of faults.values())
    check((f.kind === 'shutdown' && ecuIds.has(f.target)) || (f.kind === 'dropout' && connectionIds.has(f.target)) || (f.kind === 'stuck' && portKeys.has(f.target)),
      `Fault target ${f.target} does not match kind ${f.kind}`);
  const faulted = kind => id => faults.get(`${id}:${kind}`);
  check(Object.keys(stimuli.sensor ?? {}).length + Object.keys(stimuli.external ?? {}).length <= VECU_LIMITS.injectionPorts, 'Stimulus port limit exceeded');
  for (const [key, value] of Object.entries(stimuli.sensor ?? {})) {
    const [ecuId, port] = key.split('.');
    const ecu = normalized.ecus.find(e => e.id === ecuId);
    check(ecu && ecu.input === port && finite(value, VECU_LIMITS.clamp[0], VECU_LIMITS.clamp[1]), `Unknown or unbounded sensor stimulus ${key}`);
  }
  for (const [key, value] of Object.entries(stimuli.external ?? {})) {
    const [ecuId, port] = key.split('.');
    const ecu = normalized.ecus.find(e => e.id === ecuId);
    check(ecu && ecu.input === port && finite(value, VECU_LIMITS.clamp[0], VECU_LIMITS.clamp[1]), `Unknown or unbounded external stimulus ${key}`);
  }

  // Deliver queued messages that arrive this tick.
  const queues = {};
  const inbound = new Map();
  for (const [key, entries] of Object.entries(state.queues)) {
    const arriving = [], holding = [];
    for (const m of entries) (m.arrivalTick <= tick ? arriving : holding).push(m);
    if (arriving.length) {
      const [ecuId, port] = key.split('.');
      for (const m of arriving) inbound.set(`${ecuId}.${port}`, m);
    }
    if (holding.length) queues[key] = holding;
  }

  const ecus = {...state.ecus};
  let measurements = {...state.measurements};
  const dtcs = {};
  for (const ecu of normalized.ecus) {
    let ecuState = ecus[ecu.id];
    const ecuFaults = [];
    if (faulted('shutdown')(ecu.id)) { ecuFaults.push({code: DTC_TABLE.shutdown, kind: 'shutdown', active: true, sinceTick: tick}); }
    if (!ecuState.deployed && ecuState.lifecycle === 'RUNNING') ecuFaults.push({code: DTC_TABLE.undeployed, kind: 'undeployed', active: true, sinceTick: ecuState.deployedAtTick ?? null});
    const breakpoint = normalized.breakpoints.find(bp => bp.ecuId === ecu.id && bp.tick === tick);
    let lifecycle = ecuState.lifecycle;
    if (breakpoint && lifecycle === 'RUNNING') {
      lifecycle = 'PAUSED';
      ecuState = {...ecuState, lifecycle, log: log(ecuState, tick, 'info', 'breakpoint', `Breakpoint hit at tick ${tick}; ECU paused for inspection.`)};
    }
    let output = ecuState.output, quality = ecuState.outputQuality, accumulator = ecuState.accumulator, cpuTicks = ecuState.cpuTicks, lastInput = ecuState.lastInput, overrun = ecuState.overrun;
    if (lifecycle === 'RUNNING' && ecuState.deployed && !faulted('shutdown')(ecu.id)) {
      const stuck = faulted('stuck')(`${ecu.id}.${ecu.input}`);
      let input = null, inputQuality = 'unavailable';
      const external = stimuli.external?.[`${ecu.id}.${ecu.input}`];
      const sensor = stimuli.sensor?.[`${ecu.id}.${ecu.input}`];
      const queued = inbound.get(`${ecu.id}.${ecu.input}`);
      if (stuck) { input = ecuState.lastInput; inputQuality = 'stale'; }
      else if (external !== undefined) { input = external; inputQuality = 'external'; }
      else if (sensor !== undefined) { input = sensor; inputQuality = 'valid'; }
      else if (queued) { input = queued.value; inputQuality = queued.quality; }
      if (input !== null) {
        lastInput = input;
        switch (ecu.behaviour) {
          case 'passthrough': output = input; break;
          case 'gain': output = input * ecu.gain; break;
          case 'limit': output = Math.min(ecu.max, Math.max(ecu.min, input)); break;
          case 'integrator': accumulator = Math.min(ecu.max, Math.max(ecu.min, accumulator + input)); output = accumulator; break;
        }
        output = Math.min(VECU_LIMITS.clamp[1], Math.max(VECU_LIMITS.clamp[0], output));
        quality = inputQuality === 'stale' ? 'stale' : inputQuality === 'external' ? 'external' : 'valid';
        cpuTicks += ecu.cost;
        overrun = cpuTicks > ecu.cpuBudgetTicks;
        if (overrun) { ecuFaults.push({code: DTC_TABLE.overrun, kind: 'overrun', active: true, sinceTick: tick}); ecuState = {...ecuState, log: log(ecuState, tick, 'error', DTC_TABLE.overrun, `CPU budget overrun: ${cpuTicks} > ${ecu.cpuBudgetTicks} ticks (simulated accounting).`)}; }
        measurements = measure(measurements, `ecu:${ecu.id}:${ecu.output}`, output, quality === 'external' ? 'external' : 'valid');
        for (const c of normalized.connections.filter(c => c.from.ecu === ecu.id && c.from.port === ecu.output)) {
          if (faults.get(`${c.id}:dropout`)) {
            ecuFaults.push({code: DTC_TABLE.dropout, kind: 'dropout', active: true, sinceTick: tick});
            ecuState = {...ecuState, log: log(ecuState, tick, 'error', DTC_TABLE.dropout, `Connection ${c.id} injected dropout; message withheld.`)};
            continue;
          }
          const key = `${c.to.ecu}.${c.to.port}`;
          const pending = [...(queues[key] ?? []), {value: output, quality, arrivalTick: tick + c.latencyTicks, from: ecu.id}];
          if (pending.length > VECU_LIMITS.messageQueue) limit('Message queue limit exceeded');
          queues[key] = pending;
        }
      } else {
        quality = 'unavailable';
        ecuState = {...ecuState, log: log(ecuState, tick, 'warn', 'no-input', 'No valid input this tick; output held at last quality.')};
      }
    } else if (lifecycle !== 'RUNNING' || !ecuState.deployed || faulted('shutdown')(ecu.id)) {
      quality = 'unavailable';
    }
    const stuckEntry = faulted('stuck')(`${ecu.id}.${ecu.input}`);
    if (stuckEntry) ecuFaults.push({code: DTC_TABLE.stuck, kind: 'stuck', active: true, sinceTick: tick});
    if (ecuFaults.length) dtcs[ecu.id] = [...(dtcs[ecu.id] ?? []).filter(d => !ecuFaults.some(n => n.kind === d.kind)), ...ecuFaults];
    ecus[ecu.id] = {...ecuState, lifecycle, output, outputQuality: quality, accumulator, cpuTicks, overrun, lastInput};
  }
  return Object.freeze({
    tick, ecus: Object.freeze(ecus), queues: Object.freeze(Object.fromEntries(Object.entries(queues).map(([k, v]) => [k, Object.freeze(v)]))),
    measurements: Object.freeze(measurements), dtcs: Object.freeze(dtcs),
    faults: Object.freeze([...faults.values()]), modelKind: MODEL_KIND, execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}

/* §35-09 Measurement surface: derived statistics over tapped signals. */
export function readMeasurements(state) {
  check(state && plain(state.measurements), 'Invalid virtual ECU state');
  return Object.freeze(Object.entries(state.measurements).map(([key, m]) => ({signal: key, ...m, mean: m.count ? m.sum / m.count : null, quality: 'simulated'})));
}

/* §35-10 Diagnostics surface: active DTC-like codes with honest simulated
 * status; no UDS transport is implied. */
export function readDiagnostics(state) {
  check(state && plain(state.dtcs), 'Invalid virtual ECU state');
  return Object.freeze(Object.entries(state.dtcs).map(([ecuId, codes]) => ({ecuId, codes: Object.freeze(codes.map(c => ({...c, status: 'simulated'}))), acceptance: 'NOT RUN'})));
}

/* §35-07/§35-14 Software debugging and inspection over simulated internals. */
export function inspectVirtualEcu(state, ecuId) {
  check(state && plain(state.ecus) && Object.hasOwn(state.ecus, ecuId), 'Unknown ECU');
  const s = state.ecus[ecuId];
  return Object.freeze({ecuId, lifecycle: s.lifecycle, deployed: s.deployed, applicationId: s.applicationId,
    lastInput: s.lastInput, output: s.output, outputQuality: s.outputQuality, accumulator: s.accumulator,
    cpuTicks: s.cpuTicks, overrun: s.overrun, resetCount: s.resetCount, tick: state.tick, quality: 'simulated', acceptance: 'NOT RUN'});
}

/* §35-07 Software debugging over simulated internals. The debug surface is
 * deterministic and synthetic: single-stepping runs exactly one fixed tick,
 * watchpoints snapshot declared internals, and the "call stack" is the
 * dataflow provenance over the declared connection graph — never a firmware
 * stack and never firmware execution. */
export const WATCH_FIELDS = Object.freeze(['lastInput', 'output', 'outputQuality', 'accumulator', 'cpuTicks', 'overrun', 'lifecycle']);

/** Single-step: advance exactly one tick and report which ECUs entered the
 * paused state during that step (breakpoint hits pause the ECU before it
 * consumes the step's stimulus). */
export function debugStep(state, config, stimuli = {}) {
  check(state && plain(state.ecus) && safeInt(state.tick, 0, 2 ** 31), 'Invalid virtual ECU state');
  const before = state.ecus;
  const next = virtualEcuTick(state, config, stimuli);
  const pausedEcuIds = Object.freeze(Object.keys(next.ecus).filter(id => next.ecus[id].lifecycle === 'PAUSED' && before[id].lifecycle !== 'PAUSED'));
  return Object.freeze({state: next, tick: next.tick, pausedEcuIds, modelKind: MODEL_KIND, quality: 'simulated',
    interpretation: 'Deterministic single step over simulated internals; breakpoint hits pause before stimulus consumption', acceptance: 'NOT RUN'});
}

/** Watchpoint snapshot: bounded list of declared internals read at the current
 * tick, each tagged simulated. */
export function readWatchpoints(state, config, watchpoints) {
  check(state && plain(state.ecus), 'Invalid virtual ECU state');
  check(Array.isArray(watchpoints) && watchpoints.length > 0 && watchpoints.length <= VECU_LIMITS.ecus * 4, 'Watchpoint list must hold 1..32 entries');
  return Object.freeze(watchpoints.map((w, index) => {
    check(shape(w, ['ecuId', 'field', 'label'], ['ecuId', 'field']) && Object.hasOwn(state.ecus, w.ecuId) && WATCH_FIELDS.includes(w.field), 'Invalid watchpoint');
    if (w.label !== undefined) check(typeof w.label === 'string' && w.label.length > 0 && w.label.length <= 64, 'Invalid watchpoint label');
    const ecuState = state.ecus[w.ecuId];
    return Object.freeze({index, label: w.label ?? `${w.ecuId}.${w.field}`, ecuId: w.ecuId, field: w.field,
      value: ecuState[w.field], tick: state.tick, quality: 'simulated', acceptance: 'NOT RUN'});
  }));
}

/** Dataflow provenance "call stack": walk upstream through the declared
 * connections into the target ECU's input. The frames are graph producers, not
 * firmware frames; branching producers are all listed, never hidden. */
export function readCallStack(state, config, ecuId) {
  check(state && plain(state.ecus) && Object.hasOwn(state.ecus, ecuId), 'Unknown ECU');
  const normalized = normalizeVirtualEcuConfig(config);
  const frames = [];
  const seen = new Set([ecuId]);
  let current = ecuId;
  while (true) {
    const ecuState = state.ecus[current];
    const producers = normalized.connections.filter(c => c.to.ecu === current);
    frames.push(Object.freeze({depth: frames.length, ecuId: current, lifecycle: ecuState.lifecycle,
      deployed: ecuState.deployed, applicationId: ecuState.applicationId,
      fedBy: Object.freeze(producers.map(c => Object.freeze({connectionId: c.id, fromEcu: c.from.ecu, fromPort: c.from.port, latencyTicks: c.latencyTicks})))}));
    if (!producers.length) break;
    const nextId = producers[0].from.ecu;
    if (seen.has(nextId)) break;
    seen.add(nextId);
    current = nextId;
  }
  return Object.freeze({ecuId, frames: Object.freeze(frames), tick: state.tick, quality: 'simulated',
    interpretation: 'Dataflow provenance over the declared connection graph; not a firmware call stack and never firmware execution', acceptance: 'NOT RUN'});
}

/** Breakpoint management over the declared configuration: add or remove a
 * deterministic (ecuId, tick) breakpoint and return the revalidated config. */
export function toggleBreakpoint(config, ecuId, tick) {
  const normalized = normalizeVirtualEcuConfig(config);
  check(typeof ecuId === 'string' && normalized.ecus.some(e => e.id === ecuId), 'Unknown ECU');
  check(safeInt(tick, 1, 2 ** 31), 'Invalid breakpoint tick');
  const existing = normalized.breakpoints.findIndex(bp => bp.ecuId === ecuId && bp.tick === tick);
  const breakpoints = existing >= 0
    ? normalized.breakpoints.filter((_, index) => index !== existing)
    : [...normalized.breakpoints, {ecuId, tick}];
  return normalizeVirtualEcuConfig({...config, breakpoints});
}

/* §35-08 Logging surface: bounded ring of the most recent events per ECU. */
export function readVirtualEcuLog(state, ecuId) {
  check(state && plain(state.ecus) && Object.hasOwn(state.ecus, ecuId), 'Unknown ECU');
  return Object.freeze([...state.ecus[ecuId].log]);
}

/* §35-11 Resource monitoring: declared budgets with simulated accounting. */
export function readResourceMonitoring(state, config) {
  const normalized = normalizeVirtualEcuConfig(config);
  check(state && plain(state.ecus), 'Invalid virtual ECU state');
  return Object.freeze(normalized.ecus.map(e => {
    const s = state.ecus[e.id];
    return {ecuId: e.id, memoryKibDeclared: e.memoryKib, memoryKibUsed: s.deployed ? Math.min(e.memoryKib, 64) : 0,
      cpuBudgetTicks: e.cpuBudgetTicks, cpuTicksUsed: s.cpuTicks, utilizationRatio: s.cpuTicks / e.cpuBudgetTicks,
      overrun: s.overrun, quality: 'simulated', acceptance: 'NOT RUN'};
  }));
}

/* §35-15 Mixed virtual and external integration. External values enter only
 * through the explicit external stimulus surface with quality 'external'; the
 * real transport behind a supported interface belongs to the trusted runtime
 * bridge and is never claimed here. */
export const MIXED_INTEGRATION_NOTE = Object.freeze({
  schema: 'zarc-studio.mixed-virtual-external-note/1',
  virtualSurface: 'simulated ECUs execute synthetic behaviours on caller-driven fixed steps',
  externalSurface: 'values tagged quality=external represent stimuli delivered through a supported interface',
  transport: 'delegated-to-trusted-runtime-bridge; this module performs no I/O',
  qualification: 'simulated evidence only; never physical or HIL qualification',
});