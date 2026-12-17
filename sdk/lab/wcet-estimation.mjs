/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* TIM-017 / owner decision 8 (docs/governance/owner-decisions-2026-12-17.md):
   no qualified external WCET provider exists or is admitted. This module
   implements a bounded virtual WCET estimation surface: path and loop bound
   analysis over the virtual execution model with documented conservative
   formulas. It makes NO qualified-timing claim — results are synthetic planning
   estimates over the virtual model, deterministic and fail-closed: a task with
   an unbounded loop is INCONCLUSIVE, never silently bounded. */

export const WCET_SCHEMA = 'zarc-studio.virtual-wcet-estimation/1';
export const WCET_LIMITS = Object.freeze({
  tasks: 32, blocksPerTask: 64, costTicks: [1, 1000000], loopBound: [1, 65536],
  callDepthLimit: [1, 256], callOverheadTicks: [0, 100000], budgetTicks: [1, 10000000],
});

const check = (ok, message) => { if (!ok) throw new TypeError('Virtual WCET estimation: ' + message); };
const ident = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._-]{0,63}$/.test(value);
const uint = (value, [lo, hi]) => Number.isSafeInteger(value) && value >= lo && value <= hi;
const copy = value => JSON.parse(JSON.stringify(value));

/* Documented conservative WCET formula over the virtual execution model:

     WCET(task) = callDepthLimit
                * ( callOverheadTicks + sum over blocks( costTicks * iterations ) )

   where iterations is the block's declared loop bound, or 1 for a straight
   line. Every factor is an upper bound by declaration, so the sum is a
   conservative upper estimate of the virtual path cost — provided every loop
   carries a declared bound. A block without a loop bound (loopBound: null)
   makes the whole task INCONCLUSIVE: an unbounded loop cannot be estimated and
   is never guessed. */
export function analyseVirtualWcet({ tasks } = {}) {
  check(Array.isArray(tasks) && tasks.length > 0 && tasks.length <= WCET_LIMITS.tasks, 'Task count must be 1-' + WCET_LIMITS.tasks);
  const rows = [];
  const seen = new Set();
  for (const task of tasks) {
    check(task && typeof task === 'object', 'Invalid task entry');
    check(ident(task.id), 'Invalid task id');
    check(!seen.has(task.id), 'Duplicate task id'); seen.add(task.id);
    check(uint(task.callDepthLimit, WCET_LIMITS.callDepthLimit), 'Call depth limit outside bounds');
    check(uint(task.callOverheadTicks ?? 0, WCET_LIMITS.callOverheadTicks), 'Call overhead outside bounds');
    check(Array.isArray(task.blocks) && task.blocks.length > 0 && task.blocks.length <= WCET_LIMITS.blocksPerTask, 'Block inventory must be 1-' + WCET_LIMITS.blocksPerTask);
    let straightTicks = 0, unbounded = false;
    for (const block of task.blocks) {
      check(block && typeof block === 'object', 'Invalid block entry');
      check(uint(block.costTicks, WCET_LIMITS.costTicks), 'Block cost outside bounds');
      if (block.loopBound === null || block.loopBound === undefined) { unbounded = true; continue; }
      check(uint(block.loopBound, WCET_LIMITS.loopBound), 'Loop bound outside bounds');
      straightTicks += block.costTicks * block.loopBound;
    }
    const wcetTicks = task.callDepthLimit * ((task.callOverheadTicks ?? 0) + straightTicks);
    const result = unbounded ? 'INCONCLUSIVE' : uint(task.budgetTicks, WCET_LIMITS.budgetTicks) ? (wcetTicks <= task.budgetTicks ? 'WITHIN_BUDGET' : 'EXCEEDED_BUDGET') : 'NO_BUDGET_DECLARED';
    rows.push({ taskId: task.id, blocks: task.blocks.length, unboundedLoops: unbounded, straightTicks, callDepthLimit: task.callDepthLimit, wcetTicks, budgetTicks: task.budgetTicks ?? null, result });
  }
  const verdict = rows.some(row => row.result === 'INCONCLUSIVE') ? 'INCONCLUSIVE'
    : rows.some(row => row.result === 'EXCEEDED_BUDGET') ? 'EXCEEDED_BUDGET'
    : rows.every(row => row.result === 'NO_BUDGET_DECLARED') ? 'NO_BUDGET_DECLARED' : 'WITHIN_BUDGET';
  return copy({
    schema: WCET_SCHEMA,
    basis: 'SYNTHETIC_VIRTUAL_EXECUTION_MODEL',
    conformance: 'NONE — per owner decision 8 no qualified external WCET provider exists or is admitted; no qualified-timing claim is made',
    formula: 'WCET(task) = callDepthLimit * (callOverheadTicks + sum(costTicks * loopBound)); unbounded loops are INCONCLUSIVE',
    rows, verdict,
    acceptance: 'NOT RUN',
  });
}

/* Honest applicability boundary record for the register and evidence. */
export function describeWcetBoundary() {
  return copy({
    schema: 'zarc-studio.virtual-wcet-boundary/1',
    decision: 'owner decision 8 (2026-12-17): no qualified external WCET provider exists or is admitted',
    covered: 'bounded path/loop bound estimation over the virtual execution model with documented conservative formulas',
    notCovered: [
      'no qualified external WCET provider integration (none exists)',
      'no compiled binary analysis, cache modelling, interrupt latency or path coverage',
      'no qualified-timing, ISO 26262 or physical deadline claim',
    ],
    acceptance: 'NOT RUN',
  });
}