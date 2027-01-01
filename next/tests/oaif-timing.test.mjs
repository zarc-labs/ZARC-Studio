// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { evaluateTimingValueCase } from "../src/oaif-timing.mjs";

const ratio = (n,d=1) => ({ numerator:String(n), denominator:String(d) });

test("exact elapsed, freshness and explicitly directed timing mapping", () => {
  const document = {
    clocks: [{id:"a",tickNs:ratio(3,2)},{id:"b",tickNs:ratio(1,2)}],
    observations: [
      {id:"s",clock:"a",ticks:"1",uncertaintyNs:"1"},
      {id:"f",clock:"a",ticks:"3",uncertaintyNs:"2"},
      {id:"b",clock:"b",ticks:"1",uncertaintyNs:"0"},
    ],
    budgets: [{id:"budget",clock:"a",freshnessNs:"6"}],
    correspondences: [{id:"map",sourceClock:"a",targetClock:"b",
      rate:ratio(2),offsetNs:ratio(-1,2),minimumSourceTick:"1",maximumSourceTick:"2",
      uncertaintyNs:"3"}],
  };
  const evaluate = (kind, fields) => evaluateTimingValueCase(document,{kind,...fields});
  assert.deepEqual(evaluate("elapsed",{from:"s",to:"f"}),ratio(3));
  assert.deepEqual(evaluate("elapsed",{from:"f",to:"s"}),ratio(-3));
  assert.equal(evaluate("elapsed",{from:"s",to:"b"}),"TIME_CROSS_CLOCK");
  assert.deepEqual(evaluate("time-from-epoch",{observation:"b"}),ratio(1,2));
  assert.equal(evaluate("freshness",{from:"s",to:"f",budget:"budget"}),"ADMIT");
  assert.equal(evaluate("freshness",{from:"s",to:"f",budget:"budget",freshnessNs:"5"}),"TIME_STALE");
  assert.deepEqual(evaluate("correspondence",{observation:"s",correspondence:"map"}),
    {targetTicks:ratio(5),uncertaintyNs:ratio(5)});
  assert.equal(evaluate("correspondence",{observation:"f",correspondence:"map"}),"TIME_INTERVAL");
});
