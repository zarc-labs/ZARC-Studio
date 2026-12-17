/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-009 Linux vehicle-computer integration (virtual). A Linux vehicle
 * computer is modelled as a process/container-backed virtual target lifecycle
 * in the house pattern of the bounded, caller-driven fixed-step modules
 * (lab/w3-devws-virtual-ecu.mjs): the caller drives ticks and supplies
 * stimuli; there is no wall clock, no process spawn, no container runtime, no
 * sockets and no host I/O. Only virtual targets are admitted — physical
 * vehicle computers are refused with the owner-decision reason (decision 12,
 * docs/governance/owner-decisions-2026-12-17.md). Containers are labelled
 * virtual simulation; no Docker, LXC or systemd claim follows. */
import {CODES, expect} from '../core/errors.mjs';
import {lookupBoard} from './hw-board-registry.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const LINUX_COMPUTER_LIMITS = Object.freeze({computers: 4, processes: 8, logEvents: 64, faultsPerTick: 4, cyclesPerTick: 1000});
export const MODEL_KIND = 'synthetic-process-model';
export const LIFECYCLES = Object.freeze(['STOPPED', 'RUNNING', 'FAULTED']);
export const PROCESS_KINDS = Object.freeze(['service', 'container-like', 'scenario-runner']);
export const RESTART_POLICIES = Object.freeze(['never', 'bounded']);
export const CONTAINER_STATEMENT = 'virtual-simulation: container-like processes are declarative fixtures; no container runtime is used, installed or claimed';

// MMU-backed synthetic SoC classes only: a Linux-class target needs an MMU,
// so MCU-class boards are refused for this surface.
const LINUX_CLASS_ISAS = Object.freeze(['arm-a', 'x86-64']);

/** Declare one virtual Linux vehicle computer bound to a registered board.
 * Physical vehicle computers, non-MMU boards, unknown process kinds and
 * overruns are refused with distinct reasons. */
export function createVirtualLinuxVehicleComputer(spec, registry) {
  check(shape(spec, ['id', 'boardId', 'processes', 'targetKind'], ['id', 'boardId', 'processes']), 'Invalid virtual Linux vehicle-computer specification');
  check(idOK(spec.id), 'Invalid vehicle-computer identifier');
  check(spec.targetKind === undefined || spec.targetKind === 'virtual',
    'Physical vehicle computers are refused: physical hardware is excluded by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md); no Linux vehicle-computer integration touches real hardware');
  check(registry && plain(registry.boards), 'Board binding requires a board registry (HW-019)');
  const board = lookupBoard(registry, spec.boardId).description;
  check(LINUX_CLASS_ISAS.includes(board.socClass.isa) && board.socClass.mmu,
    `Board '${board.id}' is not an MMU-backed Linux-class SoC; Linux vehicle-computer integration refuses non-MMU targets`);
  check(Array.isArray(spec.processes) && spec.processes.length > 0 && spec.processes.length <= LINUX_COMPUTER_LIMITS.processes, 'Process limit exceeded');
  const seen = new Set();
  const processes = spec.processes.map(p => {
    check(shape(p, ['id', 'kind', 'restart', 'maxRestarts'], ['id', 'kind', 'restart']), 'Invalid process entry');
    check(idOK(p.id) && !seen.has(p.id), 'Invalid or duplicate process identifier');
    seen.add(p.id);
    check(PROCESS_KINDS.includes(p.kind), 'Unknown process kind');
    check(RESTART_POLICIES.includes(p.restart), 'Unknown restart policy');
    const maxRestarts = p.maxRestarts ?? 0;
    check(Number.isSafeInteger(maxRestarts) && maxRestarts >= 0 && maxRestarts <= 8, 'Invalid restart budget');
    check(p.restart === 'bounded' ? maxRestarts > 0 : true, 'Bounded restart policy requires a positive restart budget');
    return Object.freeze({id: p.id, kind: p.kind, restart: p.restart, maxRestarts});
  });
  return Object.freeze({
    id: spec.id, boardId: board.id, boardSha256: lookupBoard(registry, spec.boardId).descriptionSha256,
    socClass: board.socClass.isa, processes: Object.freeze(processes),
    modelKind: MODEL_KIND, containerization: CONTAINER_STATEMENT,
    execution: 'NOT RUN', acceptance: 'NOT RUN', targetKind: 'virtual',
  });
}

/** Initial lifecycle state: stopped, no cycles, empty bounded log. */
export function initialLinuxComputerState(computer) {
  check(computer && Array.isArray(computer.processes), 'Invalid virtual Linux vehicle computer');
  return Object.freeze({
    tick: 0, lifecycle: 'STOPPED',
    processes: Object.freeze(Object.fromEntries(computer.processes.map(p => [p.id,
      Object.freeze({kind: p.kind, restart: p.restart, restartsUsed: 0, cycles: 0, faults: []})]))),
    log: Object.freeze([]), modelKind: MODEL_KIND, execution: 'NOT RUN',
  });
}

function log(state, entry) {
  const events = [...state.log, {tick: state.tick, ...entry}];
  return events.length > LINUX_COMPUTER_LIMITS.logEvents ? events.slice(events.length - LINUX_COMPUTER_LIMITS.logEvents) : events;
}

/** Lifecycle control with an explicit transition table; anything else is
 * refused. Start requires STOPPED; stop returns to STOPPED; a faulted
 * computer must be stopped before restarting. */
export function linuxComputerLifecycle(state, computer, action) {
  check(state && plain(state.processes), 'Invalid virtual Linux vehicle-computer state');
  check(computer && Array.isArray(computer.processes), 'Invalid virtual Linux vehicle computer');
  const transitions = Object.freeze({start: {STOPPED: 'RUNNING', RUNNING: null, FAULTED: null},
    stop: {STOPPED: 'STOPPED', RUNNING: 'STOPPED', FAULTED: 'STOPPED'},
    clearFault: {STOPPED: null, RUNNING: null, FAULTED: 'STOPPED'}});
  check(Object.hasOwn(transitions, action), 'Unknown lifecycle action');
  const next = transitions[action][state.lifecycle];
  check(next !== null, `Lifecycle action ${action} refused from ${state.lifecycle}`);
  if (action === 'clearFault')
    return Object.freeze({...state, lifecycle: next,
      processes: Object.freeze(Object.fromEntries(Object.entries(state.processes).map(([id, p]) => [id, Object.freeze({...p, faults: []})]))),
      log: Object.freeze(log(state, {level: 'info', code: 'fault-cleared', message: 'Fault state cleared by explicit operator action.'}))});
  return Object.freeze({...state, lifecycle: next,
    log: Object.freeze(log(state, {level: 'info', code: action, message: `Lifecycle action ${action}: ${state.lifecycle} -> ${next} (simulated; no process is spawned).`}))});
}

/** One deterministic fixed step over the virtual computer. stimuli:
 * {faults?: [{processId, kind: 'crash'|'hang', durationTicks}]} — isolated
 * fault stimuli only. Bounded restarts consume the declared budget; a crash
 * without restart budget faults the whole computer. No time source is
 * consulted and no process executes. */
export function linuxComputerTick(state, computer, stimuli = {}) {
  check(state && plain(state.processes) && Number.isSafeInteger(state.tick) && state.tick >= 0, 'Invalid virtual Linux vehicle-computer state');
  check(computer && Array.isArray(computer.processes), 'Invalid virtual Linux vehicle computer');
  check(shape(stimuli, ['faults'], []), 'Invalid tick stimuli');
  check(Array.isArray(stimuli.faults ?? []) && (stimuli.faults ?? []).length <= LINUX_COMPUTER_LIMITS.faultsPerTick, 'Fault limit exceeded');
  if (state.lifecycle !== 'RUNNING')
    return Object.freeze({...state, log: Object.freeze(log(state, {level: 'warn', code: 'inert', message: 'Tick consumed while not RUNNING; the virtual computer stays inert.'}))});
  const tick = state.tick + 1;
  const faults = new Map();
  for (const f of stimuli.faults ?? []) {
    check(shape(f, ['processId', 'kind', 'durationTicks'], ['processId', 'kind', 'durationTicks']), 'Invalid fault entry');
    check(Object.hasOwn(state.processes, f.processId), 'Unknown fault target process');
    check(['crash', 'hang'].includes(f.kind), 'Unknown fault kind');
    check(Number.isSafeInteger(f.durationTicks) && f.durationTicks >= 1 && f.durationTicks <= 1000, 'Invalid fault duration');
    faults.set(f.processId, {...f, until: tick + f.durationTicks - 1});
  }
  let lifecycle = 'RUNNING';
  let entries = [];
  const processes = {};
  for (const [id, prior] of Object.entries(state.processes)) {
    const declared = computer.processes.find(p => p.id === id);
    const active = [...prior.faults.filter(f => f.until >= tick), ...(faults.has(id) ? [faults.get(id)] : [])];
    const crashed = active.some(f => f.kind === 'crash');
    let {cycles, restartsUsed} = prior;
    let logLevel = 'info', code = 'tick', message = null;
    if (crashed) {
      if (declared.restart === 'bounded' && restartsUsed < declared.maxRestarts) {
        restartsUsed += 1; cycles = 0;
        logLevel = 'warn'; code = 'restart';
        message = `Process ${id} crashed and restarted within its bounded budget (${restartsUsed}/${declared.maxRestarts}).`;
      } else {
        lifecycle = 'FAULTED';
        logLevel = 'error'; code = 'faulted';
        message = `Process ${id} crashed without restart budget; the virtual computer entered FAULTED.`;
      }
    } else if (active.some(f => f.kind === 'hang')) {
      logLevel = 'warn'; code = 'hang';
      message = `Process ${id} is hung for this tick; no cycles advanced.`;
    } else {
      cycles = Math.min(LINUX_COMPUTER_LIMITS.cyclesPerTick, cycles + 1);
    }
    processes[id] = Object.freeze({...prior, cycles, restartsUsed, faults: active.map(f => Object.freeze({processId: f.processId, kind: f.kind, until: f.until}))});
    if (message) entries.push({level: logLevel, code, message});
  }
  let next = {tick, lifecycle, processes: Object.freeze(processes), log: state.log, modelKind: MODEL_KIND, execution: 'NOT RUN'};
  for (const entry of entries) next = {...next, log: log(next, entry)};
  return Object.freeze(next);
}

/** Read the bounded lifecycle log. */
export function readLinuxComputerLog(state) {
  check(state && Array.isArray(state.log), 'Invalid virtual Linux vehicle-computer state');
  return Object.freeze([...state.log]);
}