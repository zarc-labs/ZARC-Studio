/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* TIM-010: a virtual stack-usage analysis surface. It estimates task stack
   high-water marks from the synthetic virtual ECU runtime observation surface
   (the lab/w3-devws-virtual-ecu behavioural model and bounded caller-supplied
   depth observations), extending the studio/runtime-observation.mjs pattern of
   read-only projection over admitted reports. Deterministic and bounded; the
   estimates are synthetic planning figures over the virtual execution model —
   never measured ECU memory, never physical qualification. Inputs outside the
   admitted bounds are refused with stated reasons. */

export const STACK_SCHEMA = 'zarc-studio.virtual-stack-analysis/1';
export const STACK_LIMITS = Object.freeze({
  tasks: 32, observationsPerTask: 1024, depthLimit: 256,
  frameBytes: [1, 4096], baseBytes: [0, 262144], declaredBytes: [1, 16777216],
});

const check = (ok, message) => { if (!ok) throw new TypeError('Virtual stack analysis: ' + message); };
const ident = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._-]{0,63}$/.test(value);
const uint = (value, lo, hi) => Number.isSafeInteger(value) && value >= lo && value <= hi;
const copy = value => JSON.parse(JSON.stringify(value));

// Documented conservative frame model for the virtual ECU behavioural kinds
// (lab/w3-devws-virtual-ecu.mjs BEHAVIOURS): one call frame per nesting level.
export const BEHAVIOUR_FRAME_BYTES = Object.freeze({ passthrough: 64, gain: 96, limit: 128, integrator: 160 });

/* Project a bounded task stack model from virtual ECU applications. Each
   application contributes one task with a declared frame size derived from its
   behavioural kind, a static base and an admitted call-depth limit. */
export function projectTaskStackModel({ applications } = {}) {
  check(Array.isArray(applications) && applications.length > 0 && applications.length <= STACK_LIMITS.tasks, 'Application count must be 1-' + STACK_LIMITS.tasks);
  const tasks = applications.map(application => {
    check(application && typeof application === 'object', 'Invalid application entry');
    check(ident(application.id), 'Invalid application id');
    check(Object.hasOwn(BEHAVIOUR_FRAME_BYTES, application.behaviour), 'Unsupported virtual ECU behaviour: ' + String(application.behaviour));
    check(uint(application.callDepthLimit, 1, STACK_LIMITS.depthLimit), 'Call depth limit must be 1-' + STACK_LIMITS.depthLimit);
    check(uint(application.declaredStackBytes, ...STACK_LIMITS.declaredBytes), 'Declared stack budget outside bounds');
    const frameBytes = BEHAVIOUR_FRAME_BYTES[application.behaviour];
    const staticBytes = uint(application.staticBytes, ...STACK_LIMITS.baseBytes) ? application.staticBytes : frameBytes * application.callDepthLimit;
    return { id: application.id, behaviour: application.behaviour, frameBytes, callDepthLimit: application.callDepthLimit, staticBytes, declaredStackBytes: application.declaredStackBytes };
  });
  check(new Set(tasks.map(task => task.id)).size === tasks.length, 'Duplicate task id');
  return { schema: STACK_SCHEMA + '-model/1', basis: 'SYNTHETIC_VIRTUAL_RUNTIME', tasks };
}

/* Estimate high-water stack usage per task from bounded depth observations.
   High-water = staticBytes + frameBytes * max observed nesting depth. A depth
   above the declared call-depth limit makes the estimate INCONCLUSIVE (the
   observation escaped the modelled bound); exceeding the declared stack budget
   is reported as OVER_BUDGET, never trimmed to fit. */
export function analyseStackUsage({ model, observations } = {}) {
  check(model && model.schema === STACK_SCHEMA + '-model/1' && Array.isArray(model.tasks), 'Invalid stack model');
  check(observations && typeof observations === 'object' && !Array.isArray(observations), 'Observations must be keyed by task id');
  const byId = new Map(model.tasks.map(task => [task.id, task]));
  const rows = [];
  for (const [taskId, observation] of Object.entries(observations)) {
    const task = byId.get(taskId);
    check(task, 'Observation for unknown task: ' + taskId);
    check(observation && Array.isArray(observation.depthSamples), 'Invalid observation for ' + taskId);
    check(observation.depthSamples.length <= STACK_LIMITS.observationsPerTask, 'Depth sample budget exceeded for ' + taskId);
    for (const depth of observation.depthSamples) check(uint(depth, 0, STACK_LIMITS.depthLimit), 'Depth sample outside 0-' + STACK_LIMITS.depthLimit + ' for ' + taskId);
    const maxDepth = observation.depthSamples.length ? Math.max(...observation.depthSamples) : 0;
    const highWaterBytes = task.staticBytes + task.frameBytes * maxDepth;
    const result = maxDepth > task.callDepthLimit ? 'INCONCLUSIVE' : highWaterBytes > task.declaredStackBytes ? 'OVER_BUDGET' : 'WITHIN_BUDGET';
    rows.push({ taskId, behaviour: task.behaviour, maxObservedDepth: maxDepth, callDepthLimit: task.callDepthLimit, highWaterBytes, declaredStackBytes: task.declaredStackBytes, utilization: highWaterBytes / task.declaredStackBytes, result });
  }
  const verdict = rows.some(row => row.result === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : rows.some(row => row.result === 'OVER_BUDGET') ? 'OVER_BUDGET' : rows.length ? 'WITHIN_BUDGET' : 'NO_OBSERVATIONS';
  return copy({
    schema: STACK_SCHEMA,
    basis: 'SYNTHETIC_VIRTUAL_RUNTIME',
    conformance: 'NONE — synthetic high-water estimates over the virtual execution model; not measured ECU memory or physical qualification',
    method: 'highWaterBytes = staticBytes + frameBytes * maxObservedDepth, with the declared frame model in BEHAVIOUR_FRAME_BYTES',
    rows, verdict,
    acceptance: 'NOT RUN',
  });
}

/* Honest applicability boundary record. */
export function describeStackAnalysisBoundary() {
  return copy({
    schema: 'zarc-studio.virtual-stack-analysis-boundary/1',
    covered: 'deterministic high-water estimation from bounded depth observations over the virtual ECU behavioural model',
    notCovered: [
      'no compiled firmware stack analysis, no linker map consumption and no physical ECU memory observation',
      'no dynamic call-graph extraction; depths are caller-supplied bounded observations',
      'no hardware qualification claim of any kind',
    ],
    acceptance: 'NOT RUN',
  });
}