// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitTimingDocument, evaluateTimingValueCase } from "../../core/oaif-timing.mjs";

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


test("timing declaration semantics after structural validation", () => {
  // Minimal fixture isolates semantic behavior; paired runner uses released schema.
  const schema = {type:"object",required:["clocks","observations","budgets"]};
  const document = {
    clocks:[{id:"a",tickNs:ratio(3,2)}],
    observations:[{id:"s",clock:"a",ticks:"-1",uncertaintyNs:"1"}],
    budgets:[{id:"b",clock:"a",freshnessNs:"1",deadlineNs:"4",
      uncertaintyNs:"1",stages:[{id:"stage",durationNs:"3"}]}],
  };
  assert.equal(admitTimingDocument(document,schema),"ADMIT");
  assert.equal(admitTimingDocument({},schema),"SCHEMA");
  document.budgets[0].deadlineNs = "3";
  assert.equal(admitTimingDocument(document,schema),"TIME_DEADLINE");
  document.budgets[0].deadlineNs = "4";
  document.observations[0].clock = "unknown";
  assert.equal(admitTimingDocument(document,schema),"TIME_CLOCK");
  document.observations[0].clock = "a";
  document.clocks.push({...document.clocks[0]});
  assert.equal(admitTimingDocument(document,schema),"TIME_DUPLICATE");
});
