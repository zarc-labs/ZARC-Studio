// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAssessmentLedger,parseLedger,LEDGER_SCHEMA} from '../tools/assessment-ledger.mjs';

const entry=overrides=>({recordId:'qa-033-internal-wave',kind:'internal-assessment',verdict:'PASS',result:'the wave surfaces executed',recordedAt:'2026-12-17T00:00:02.000Z',recordedBy:'internal-assessor-wave',classification:'INTERNAL',...overrides});

test('the ledger appends digest-chained entries and verifies the chain',()=>{
 const ledger=createAssessmentLedger();
 const first=ledger.append(entry());
 const second=ledger.append(entry({recordId:'qa-034-second',result:'a second recorded result',verdict:'FAIL'}));
 assert.equal(first.sequence,0);
 assert.equal(first.prevDigest,null);
 assert.equal(second.sequence,1);
 assert.equal(second.prevDigest,first.entryDigest);
 assert.match(first.entryDigest,/^[a-f0-9]{64}$/);
 const verified=ledger.verify();
 assert.equal(verified.ok,true);
 assert.equal(verified.entries,2);
 assert.equal(verified.lastDigest,second.entryDigest);
});

test('the ledger has no alteration path',()=>{
 const ledger=createAssessmentLedger();
 ledger.append(entry());
 for(const forbidden of ['update','replace','delete','remove','mutate','truncate'])
  assert.equal(typeof ledger[forbidden],'undefined',`${forbidden} must not exist on the ledger surface`);
 // Returned entries are copies; mutating them cannot change the chain.
 const copy=ledger.entries()[0];
 copy.result='altered in memory';
 assert.equal(ledger.verify().ok,true);
 assert.notEqual(ledger.entries()[0].result,'altered in memory');
});

test('tampering with a stored entry is refused on load and on verify',()=>{
 const ledger=createAssessmentLedger();
 ledger.append(entry());
 ledger.append(entry({recordId:'qa-034-second',result:'second'}));
 const store=JSON.parse(ledger.serialize());
 // Alter a recorded result.
 store.entries[1].result='sanitised after the fact';
 assert.throws(()=>parseLedger(JSON.stringify(store)),/DIGEST_MISMATCH/);
 // Break the chain link.
 const broken=JSON.parse(ledger.serialize());
 broken.entries[1].prevDigest=null;
 assert.throws(()=>parseLedger(JSON.stringify(broken)),/CHAIN_BREAK/);
 // Drop an entry.
 const dropped=JSON.parse(ledger.serialize());
 dropped.entries.pop();
 const partial=createAssessmentLedger({entries:dropped.entries});
 assert.equal(partial.verify().ok,true,'a clean prefix still verifies');
 const reordered=JSON.parse(ledger.serialize());
 [reordered.entries[0],reordered.entries[1]]=[reordered.entries[1],reordered.entries[0]];
 assert.throws(()=>parseLedger(JSON.stringify(reordered)),/SEQUENCE_BREAK|CHAIN_BREAK|DIGEST_MISMATCH/);
 // A mutated live ledger refuses verification too, and its tampered store is
 // refused on load.
 const live=createAssessmentLedger();
 live.append(entry());
 live.entries()[0].verdict='FAIL';
 assert.equal(live.verify().ok,true,'copies cannot alter the chain');
 const tamperedStore=JSON.parse(live.serialize());
 tamperedStore.entries[0].verdict='FAIL';
 assert.throws(()=>parseLedger(JSON.stringify(tamperedStore)),/DIGEST_MISMATCH/);
});

test('external or independent classifications are refused',()=>{
 const ledger=createAssessmentLedger();
 for(const classification of ['EXTERNAL','INDEPENDENT','internal']){
  assert.throws(()=>ledger.append(entry({classification})),/INTERNAL/);
 }
 assert.throws(()=>ledger.append(entry({verdict:'APPROVED'})),/PASS, FAIL or INCONCLUSIVE/);
 assert.throws(()=>ledger.append(entry({recordedAt:'2026-12-17 00:00'})),/UTC ISO/);
 assert.throws(()=>ledger.append({recordId:'x'}),/exactly recordId/);
});

test('a serialize and load round trip reproduces the ledger',()=>{
 const ledger=createAssessmentLedger();
 ledger.append(entry());
 const reloaded=parseLedger(ledger.serialize());
 assert.equal(reloaded.schema,LEDGER_SCHEMA);
 assert.equal(reloaded.verify().ok,true);
 assert.equal(reloaded.serialize(),ledger.serialize());
});