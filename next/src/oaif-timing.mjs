// SPDX-License-Identifier: Apache-2.0
// Exact arithmetic on already-admitted OAIF timing declarations.
// This module provides no device timing or synchronization functionality.
import { OAIFValueError } from "./oaif-values.mjs";

function fail(code, message) { throw new OAIFValueError(code, message); }
function number(value, signed = false, positive = false) {
  if (typeof value !== "string" || !/^(?:0|-?[1-9][0-9]*)(?![\s\S])/.test(value)) {
    fail("TIME_BOUND", "Expected canonical decimal integer");
  }
  const n = BigInt(value);
  const low = signed ? -(1n << 63n) : positive ? 1n : 0n;
  const high = (1n << (signed ? 63n : 64n)) - 1n;
  if (n < low || n > high) fail("TIME_BOUND", "Timing integer outside declared domain");
  return n;
}
function fraction(n, d = 1n) {
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n, b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return [n / a, d / a];
}
function readRatio(value, signed = false) {
  const n = number(value.numerator, signed, !signed), d = number(value.denominator, false, true);
  const result = fraction(n, d);
  if (result[0] !== n || result[1] !== d) fail("TIME_RATIONAL", "Expected reduced rational");
  return result;
}
const add = ([a, b], [c, d]) => fraction(a*d+c*b,b*d);
const subtract = ([a, b], [c,d]) => fraction(a*d-c*b,b*d);
const multiply = ([a,b],[c,d]) => fraction(a*c,b*d);
const divide = ([a,b],[c,d]) => fraction(a*d,b*c);
const wire = ([n,d]) => ({ numerator:n.toString(), denominator:d.toString() });

function resolve(document, table, id, code = "TIME_CLOCK") {
  const matches = (document[table] ?? []).filter(item => item.id === id);
  if (matches.length !== 1) fail(code, "Expected unique declared identity");
  return matches[0];
}
function clock(document, observation) { return resolve(document,"clocks",observation.clock); }
function epoch(document, observation) {
  return multiply([number(observation.ticks,true),1n],readRatio(clock(document,observation).tickNs));
}
function elapsed(document,start,finish) {
  clock(document,start); clock(document,finish);
  if (start.clock !== finish.clock) fail("TIME_CROSS_CLOCK","Elapsed time requires the same declared clock");
  return subtract(epoch(document,finish),epoch(document,start));
}

export function evaluateTimingValueCase(document, testCase) {
  try {
    const kind = testCase.kind;
    if (kind === "time-from-epoch") return wire(epoch(document,resolve(document,"observations",testCase.observation)));
    if (kind === "elapsed" || kind === "freshness") {
      const start = resolve(document,"observations",testCase.from);
      const finish = resolve(document,"observations",testCase.to);
      const duration = elapsed(document,start,finish);
      if (kind === "elapsed") return wire(duration);
      const budget = resolve(document,"budgets",testCase.budget);
      resolve(document,"clocks",budget.clock);
      if (budget.clock !== start.clock) fail("TIME_CROSS_CLOCK","Freshness requires a common clock");
      if (duration[0] < 0n) fail("TIME_NEGATIVE_AGE","Freshness cannot use negative age");
      const limit = number(testCase.freshnessNs ?? budget.freshnessNs,false,true);
      const [n,d] = add(duration,[number(start.uncertaintyNs)+number(finish.uncertaintyNs),1n]);
      return n <= limit*d ? "ADMIT" : "TIME_STALE";
    }
    if (kind === "correspondence") {
      const alignment = resolve(document,"correspondences",testCase.correspondence,"TIME_CORRESPONDENCE");
      const observation = resolve(document,"observations",testCase.observation);
      const source = resolve(document,"clocks",alignment.sourceClock);
      const target = resolve(document,"clocks",alignment.targetClock);
      if (observation.clock !== source.id) fail("TIME_CROSS_CLOCK","Observation must use correspondence source");
      const ticks = number(observation.ticks,true);
      if (ticks < number(alignment.minimumSourceTick,true) || ticks > number(alignment.maximumSourceTick,true)) {
        fail("TIME_INTERVAL","Observation outside declared interval");
      }
      const rate = readRatio(alignment.rate);
      const offset = readRatio(alignment.offsetNs,true);
      const targetTicks = divide(add(multiply(multiply([ticks,1n],readRatio(source.tickNs)),rate),offset),readRatio(target.tickNs));
      const uncertainty = add(multiply([number(observation.uncertaintyNs),1n],rate),[number(alignment.uncertaintyNs),1n]);
      return { targetTicks:wire(targetTicks), uncertaintyNs:wire(uncertainty) };
    }
    return "UNSUPPORTED_CASE";
  } catch (error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
