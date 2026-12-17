/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-04: bounded byte-accounted memory ledger. Structural byte
   accounting over caller-declared sizes is the honest JS maximum; the ledger
   refuses rather than silently shedding, and measures nothing itself. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryLedger} from '../lab/w3-perf-stream.mjs';

test('memory ledger charges, replaces, releases and refuses beyond the budget',()=>{
  const ledger=createMemoryLedger({maxBytes:1000,maxKeys:3});
  assert.equal(ledger.record('alpha',400).totalBytes,400);
  assert.equal(ledger.record('beta',500).totalBytes,900);
  // A new charge that would exceed the budget refuses loudly.
  assert.throws(()=>ledger.record('gamma',200),/budget exceeded/);
  assert.equal(ledger.snapshot().refused,1);
  // Releasing refunds the charge.
  assert.equal(ledger.release('beta').totalBytes,400);
  // Re-charging an existing key replaces its charge instead of doubling it.
  assert.equal(ledger.record('alpha',600).totalBytes,600);
  assert.equal(ledger.record('gamma',300).totalBytes,900);
  const snapshot=ledger.snapshot();
  assert.equal(snapshot.totalBytes,900);
  assert.equal(snapshot.keys,2);
  assert.equal(snapshot.refused,1);
  assert.equal(snapshot.released,1);
  assert.equal(snapshot.basis,'recorded-declarations');
  assert.equal(snapshot.measuredHere,false);
});

test('memory ledger enforces the key budget and validates every bound',()=>{
  const keyed=createMemoryLedger({maxBytes:10_000,maxKeys:2});
  keyed.record('a',10);keyed.record('b',10);
  assert.throws(()=>keyed.record('c',10),/key budget exhausted/);
  assert.throws(()=>createMemoryLedger({maxBytes:0}),/byte budget/);
  assert.throws(()=>createMemoryLedger({maxBytes:1_073_741_825}),/byte budget/);
  assert.throws(()=>createMemoryLedger({maxBytes:10,maxKeys:0}),/key budget/);
  const ledger=createMemoryLedger({maxBytes:100});
  assert.throws(()=>ledger.record('a',-1),/invalid byte length/);
  assert.throws(()=>ledger.record('a',101),/invalid byte length/);
  assert.throws(()=>ledger.record('',10),/invalid identifier/);
  assert.throws(()=>ledger.release('missing'),/uncharged key/);
});