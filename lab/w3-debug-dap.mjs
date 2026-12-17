/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-001 Debug Adapter Protocol support for virtual ECU targets. A bounded,
 * deterministic DAP request state machine (Debug Adapter Protocol v1 framing
 * lives in the transport layer, tools/w3-dap-server.mjs). The target surface
 * is the synthetic virtual ECU model: breakpoints bind declared (ecuId, tick)
 * pairs — an ECU "line" is a deterministic tick — with optional conditions
 * evaluated over simulated internals using the workspace watch-expression
 * evaluator; stack traces are dataflow provenance over the declared connection
 * graph; variables and registers are simulated projections. This is never
 * firmware debugging, never physical qualification, and every response is
 * tagged with acceptance NOT RUN. No files, no processes, no sockets, no wall
 * clock in this module. */
import {CODES, expect} from '../core/errors.mjs';
import {initialVirtualEcuState, deployApplication, lifecycleAction, inspectVirtualEcu,
  readCallStack, debugStep, normalizeVirtualEcuConfig, WATCH_FIELDS, MODEL_KIND} from './w3-devws-virtual-ecu.mjs';
import {evaluateWatchExpression} from './w3-devws-workspace.mjs';
import {readVirtualRegisters} from './w3-debug-registers.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const limit = m => expect(false, CODES.LIMIT_EXCEEDED, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

export const DAP_LIMITS = Object.freeze({
  maxRequests: 512, maxBreakpoints: 16, maxContinueTicks: 256, maxStepOutTicks: 32,
  conditionLength: 256, threadId: 1,
});

const VARIABLE_SCOPE = Object.freeze({internals: 1, registers: 2});
const CONDITION_SCOPE = Object.freeze({lastInput: 0, output: 0, accumulator: 0, cpuTicks: 0, overrun: false});

/** Validate a break condition against the bounded watch-expression grammar
 * over a fully numeric/boolean validation scope. Fail closed on anything that
 * does not parse as a pure expression. */
export function validateBreakCondition(condition) {
  check(typeof condition === 'string', 'Break condition must be a string');
  check(condition.length > 0, 'Break condition must be non-empty');
  if (condition.length > DAP_LIMITS.conditionLength) limit('Break condition length limit exceeded');
  const evaluated = evaluateWatchExpression(condition, CONDITION_SCOPE);
  check(evaluated && (typeof evaluated.value === 'number' || typeof evaluated.value === 'boolean'),
    'Break condition must evaluate to a number or boolean');
  return condition;
}

function conditionScope(state, ecuId) {
  const s = state.ecus[ecuId];
  return {lastInput: Number.isFinite(s.lastInput) ? s.lastInput : 0,
    output: Number.isFinite(s.output) ? s.output : 0,
    accumulator: Number.isFinite(s.accumulator) ? s.accumulator : 0,
    cpuTicks: s.cpuTicks, overrun: s.overrun};
}

function conditionHit(state, ecuId, condition) {
  const value = evaluateWatchExpression(condition, conditionScope(state, ecuId)).value;
  return typeof value === 'boolean' ? value : value !== 0;
}

/** Create one DAP session state machine. `handle(message)` accepts a DAP
 * protocol message and returns {messages, done}: the protocol responses and
 * events to emit, and whether the session terminated (disconnect). */
export function createDapSession() {
  let seq = 0, requestCount = 0, config = null, state = null, ecuId = null;
  let launched = false, done = false;
  const conditionalBreakpoints = new Map(); // key `${ecuId}:${tick}` -> condition

  const nextSeq = () => ++seq;
  const response = (request, command, ok, body, message) => Object.freeze({
    seq: nextSeq(), type: 'response', command, request_seq: request.seq, success: ok,
    ...(ok ? {body: body ?? {}} : {message: message ?? 'refused'}),
  });
  const event = (name, body) => Object.freeze({seq: nextSeq(), type: 'event', event: name, body});
  const fail = (request, command, message) => response(request, command, false, undefined, message);

  const requireLaunched = (request, command) => {
    if (!launched) {
      const reply = fail(request, command, 'Session is not launched; a virtual ECU target must be launched first');
      return reply;
    }
    return null;
  };
  const requireThread = (request, command, args) => {
    if (args.threadId !== undefined && args.threadId !== DAP_LIMITS.threadId)
      return fail(request, command, `Unknown thread ${args.threadId}; the virtual target exposes exactly one thread`);
    return null;
  };

  const commands = Object.freeze({
    initialize: request => response(request, 'initialize', true, {
      adapterID: 'zarc-virtual-dap',
      supportsConfigurationDoneRequest: false,
      supportsConditionalBreakpoints: true,
      supportsStepInTargetsRequest: false,
      supportsTerminateRequest: true,
      scope: 'Virtual ECU targets only; synthetic debugging surface, acceptance NOT RUN',
    }),
    configurations: request => response(request, 'configurations', true, {
      configurations: [{label: 'ZARC virtual ECU target', debugType: 'zarc-virtual-ecu',
        description: 'Deterministic synthetic virtual ECU debug session; no firmware execution'}],
    }),
    launch: (request, args) => {
      check(plain(args), 'Invalid launch arguments');
      check(args.config && Array.isArray(args.config.ecus), 'Launch requires a virtual ECU configuration');
      const normalized = normalizeVirtualEcuConfig(args.config);
      check(typeof args.ecuId === 'string' && normalized.ecus.some(e => e.id === args.ecuId), 'Unknown launch target ECU');
      config = normalized;
      ecuId = args.ecuId;
      state = initialVirtualEcuState(config);
      const application = config.applications.find(a => a.ecuId === ecuId);
      if (application) state = deployApplication(state, config, application.id);
      state = lifecycleAction(state, config, 'start', ecuId);
      conditionalBreakpoints.clear();
      launched = true;
      return {reply: response(request, 'launch', true, {ecuId}),
        events: [event('output', {category: 'console', data: `Virtual ECU target ${ecuId} launched on the synthetic surface (model ${MODEL_KIND}).`})]};
    },
    setBreakpoints: (request, args) => {
      const gate = requireLaunched(request, 'setBreakpoints');
      if (gate) return {reply: gate};
      check(plain(args) && Array.isArray(args.breakpoints), 'Invalid setBreakpoints arguments');
      if (args.breakpoints.length > DAP_LIMITS.maxBreakpoints) limit('Breakpoint limit exceeded');
      // An ECU "line" is a deterministic tick in the virtual model.
      const unconditional = [];
      const next = new Map([...conditionalBreakpoints].filter(([key]) => !key.startsWith(`${ecuId}:`)));
      for (const bp of args.breakpoints) {
        check(plain(bp) && safeInt(bp.line, 1, 2 ** 31), 'Invalid breakpoint entry (line is a virtual tick)');
        if (bp.condition !== undefined && bp.condition !== null) {
          validateBreakCondition(bp.condition);
          next.set(`${ecuId}:${bp.line}`, bp.condition);
        } else {
          unconditional.push(bp.line);
        }
      }
      config = normalizeVirtualEcuConfig({...config,
        breakpoints: [...config.breakpoints.filter(bp => bp.ecuId !== ecuId),
          ...unconditional.map(tick => ({ecuId, tick}))]});
      conditionalBreakpoints.clear();
      for (const [key, condition] of next) conditionalBreakpoints.set(key, condition);
      return {reply: response(request, 'setBreakpoints', true, {
        breakpoints: args.breakpoints.map(bp => ({path: ecuId, line: bp.line, verified: true,
          condition: bp.condition ?? null})),
      })};
    },
    threads: request => {
      const gate = requireLaunched(request, 'threads');
      if (gate) return {reply: gate};
      return {reply: response(request, 'threads', true, {threads: [{id: DAP_LIMITS.threadId, name: ecuId}]})};
    },
    continue: (request, args) => {
      const gate = requireLaunched(request, 'continue') ?? requireThread(request, 'continue', plain(args) ? args : {});
      if (gate) return {reply: gate};
      const stimuli = args?.stimuli ?? {};
      for (let tick = 0; tick < DAP_LIMITS.maxContinueTicks; tick++) {
        const before = state.ecus[ecuId].lifecycle;
        const stepped = debugStep(state, config, stimuli);
        state = stepped.state;
        const ecuState = state.ecus[ecuId];
        if (ecuState.lifecycle === 'PAUSED' && before !== 'PAUSED')
          return {reply: response(request, 'continue', true, {allThreadsContinued: true}),
            events: [event('stopped', {reason: 'breakpoint', threadId: DAP_LIMITS.threadId, tick: state.tick})]};
        for (const [key, condition] of conditionalBreakpoints) {
          if (!key.startsWith(`${ecuId}:`) || ecuState.lifecycle !== 'RUNNING') continue;
          if (conditionHit(state, ecuId, condition)) {
            state = lifecycleAction(state, config, 'pause', ecuId);
            return {reply: response(request, 'continue', true, {allThreadsContinued: true}),
              events: [event('stopped', {reason: 'breakpoint', threadId: DAP_LIMITS.threadId, tick: state.tick,
                condition: conditionalBreakpoints.get(key)})]};
          }
        }
      }
      return {reply: fail(request, 'continue',
        `Continue limit exceeded: no breakpoint hit within ${DAP_LIMITS.maxContinueTicks} bounded ticks; the target remains RUNNING`)};
    },
    stepIn: (request, args) => {
      const gate = requireLaunched(request, 'stepIn') ?? requireThread(request, 'stepIn', plain(args) ? args : {});
      if (gate) return {reply: gate};
      const stepped = debugStep(state, config, args?.stimuli ?? {});
      state = stepped.state;
      return {reply: response(request, 'stepIn', true, {tick: state.tick}),
        events: [event('stopped', {reason: 'step', threadId: DAP_LIMITS.threadId, tick: state.tick})]};
    },
    stepOut: (request, args) => {
      const gate = requireLaunched(request, 'stepOut') ?? requireThread(request, 'stepOut', plain(args) ? args : {});
      if (gate) return {reply: gate};
      const baseline = state.ecus[ecuId].lastInput;
      for (let tick = 0; tick < DAP_LIMITS.maxStepOutTicks; tick++) {
        const stepped = debugStep(state, config, args?.stimuli ?? {});
        state = stepped.state;
        const ecuState = state.ecus[ecuId];
        if (ecuState.lifecycle === 'PAUSED' || ecuState.lastInput !== baseline)
          return {reply: response(request, 'stepOut', true, {tick: state.tick}),
            events: [event('stopped', {reason: 'step', threadId: DAP_LIMITS.threadId, tick: state.tick})]};
      }
      return {reply: fail(request, 'stepOut',
        `Step-out did not observe new input consumption within ${DAP_LIMITS.maxStepOutTicks} bounded ticks`)};
    },
    stackTrace: (request, args) => {
      const gate = requireLaunched(request, 'stackTrace') ?? requireThread(request, 'stackTrace', plain(args) ? args : {});
      if (gate) return {reply: gate};
      const provenance = readCallStack(state, config, ecuId);
      const frames = provenance.frames.map(f => Object.freeze({
        id: f.depth, name: `ecu:${f.ecuId}`, line: state.tick,
        source: Object.freeze({name: 'virtual-dataflow', path: `virtual://${f.ecuId}`}),
      }));
      return {reply: response(request, 'stackTrace', true, {stackFrames: frames, totalFrames: frames.length})};
    },
    scopes: request => {
      const gate = requireLaunched(request, 'scopes');
      if (gate) return {reply: gate};
      return {reply: response(request, 'scopes', true, {scopes: [
        {name: 'Virtual internals', variablesReference: VARIABLE_SCOPE.internals, expensive: false},
        {name: 'Virtual CPU registers', variablesReference: VARIABLE_SCOPE.registers, expensive: false},
      ]})};
    },
    variables: (request, args) => {
      const gate = requireLaunched(request, 'variables');
      if (gate) return {reply: gate};
      check(plain(args), 'Invalid variables arguments');
      if (args.variablesReference === VARIABLE_SCOPE.internals) {
        const internals = inspectVirtualEcu(state, ecuId);
        const variables = WATCH_FIELDS.map(field => ({name: field, value: String(internals[field]), variablesReference: 0}));
        variables.push({name: 'deployed', value: String(internals.deployed), variablesReference: 0},
          {name: 'applicationId', value: String(internals.applicationId ?? ''), variablesReference: 0},
          {name: 'tick', value: String(internals.tick), variablesReference: 0});
        return {reply: response(request, 'variables', true, {variables})};
      }
      if (args.variablesReference === VARIABLE_SCOPE.registers) {
        const registers = readVirtualRegisters(state, config, ecuId);
        return {reply: response(request, 'variables', true, {
          variables: registers.registers.map(r => ({name: r.name, value: `0x${(r.value >>> 0).toString(16)}`, variablesReference: 0}))})};
      }
      return {reply: fail(request, 'variables', `Unknown variablesReference ${args.variablesReference}`)};
    },
    disconnect: request => {
      done = true;
      launched = false;
      return {reply: response(request, 'disconnect', true, {})};
    },
  });

  return Object.freeze({
    handle(message) {
      check(!done, 'Session is disconnected');
      check(plain(message) && message.type === 'request', 'Only DAP request messages are admitted');
      check(safeInt(message.seq, 1, 2 ** 31), 'Invalid DAP sequence number');
      check(typeof message.command === 'string', 'Invalid DAP command');
      if (++requestCount > DAP_LIMITS.maxRequests)
        expect(false, CODES.LIMIT_EXCEEDED, 'DAP request limit exceeded');
      const command = message.command;
      if (!Object.hasOwn(commands, command))
        return {messages: [fail(message, command, `Unsupported DAP command: ${command} (refused)`)], done: false};
      let outcome;
      try {
        outcome = commands[command](message, plain(message.arguments) ? message.arguments : {});
      } catch (error) {
        // Client-side refusals (typed errors and bounded watch-expression
        // parse failures) become failed DAP responses with a stated reason;
        // anything else is an internal fault and propagates (fail closed).
        const clientFault = error && (error.code || (error instanceof Error && error.message.startsWith('Watch expression')));
        if (clientFault) return {messages: [fail(message, command, `${error.message}`)], done: false};
        throw error;
      }
      const reply = outcome.reply ?? outcome;
      return {messages: [reply, ...(outcome.events ?? [])], done};
    },
    get requestCount() { return requestCount; },
    get terminated() { return done; },
  });
}