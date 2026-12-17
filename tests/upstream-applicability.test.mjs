// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {buildApplicability} from '../requirements/upstream-applicability.mjs';
const bytes=x=>new TextEncoder().encode(JSON.stringify(x));
const blob=x=>createHash('sha1').update('blob '+x.length+'\0').update(x).digest('hex');
const s=bytes({source:{commit:'a'.repeat(40)},ids:{requirements:['R'],clauses:['R.1']}});
const r=bytes({requirements:[{id:'S'}]});
const ledger={schema:'studio.upstream-applicability/1',status:'CANDIDATE_REVIEW',basis:{upstream_commit:'a'.repeat(40),upstream_snapshot_blob:blob(s),studio_register_blob:blob(r)},records:[{id:'R',kind:'requirement',disposition:'PARTIAL',studio_requirement_ids:['S'],rationale:'partial scope',reviewer:'candidate'},{id:'R.1',kind:'clause',disposition:'PENDING',studio_requirement_ids:[],rationale:null,reviewer:null}]};
test('candidate direct links and separate clauses',async()=>{
 const report=await buildApplicability(s,r,ledger,webcrypto);
 assert.deepEqual(report.reverse.get('S'),['R']);
 assert.equal(report.counts.PENDING,1);
 assert.equal(report.authority,'CANDIDATE ONLY');
});
test('refuse stale and malformed ledgers',async()=>{
 await assert.rejects(buildApplicability(s,bytes({requirements:[{id:'S',changed:true}]}),ledger,webcrypto),/Stale/);
 const missing=structuredClone(ledger);missing.records.pop();
 await assert.rejects(buildApplicability(s,r,missing,webcrypto),/Missing/);
 const dangling=structuredClone(ledger);dangling.records[0].studio_requirement_ids=['unknown'];
 await assert.rejects(buildApplicability(s,r,dangling,webcrypto),/Invalid/);
});

test('tracked upstream applicability artifacts form a complete exact-byte candidate set',async()=>{
 const load=name=>readFile(new URL('../requirements/'+name,import.meta.url));
 const [snapshotBytes,registerBytes,ledgerBytes]=await Promise.all([
  load('upstream-baseline.json'),load('register.json'),load('upstream-applicability.json')
 ]);
 const snapshot=JSON.parse(snapshotBytes),actualLedger=JSON.parse(ledgerBytes);
 const report=await buildApplicability(snapshotBytes,registerBytes,actualLedger,webcrypto);
 assert.equal(report.byId.size,snapshot.ids.requirements.length+snapshot.ids.clauses.length);
 assert.equal(report.reverse.size,JSON.parse(registerBytes).requirements.length);
 assert.equal(report.authority,'CANDIDATE ONLY');
 assert.equal(report.counts.PENDING,actualLedger.records.filter(row=>row.disposition==='PENDING').length);
 await assert.rejects(buildApplicability(snapshotBytes,Buffer.concat([registerBytes,Buffer.from(' ')]),actualLedger,webcrypto),/Stale/);
});
