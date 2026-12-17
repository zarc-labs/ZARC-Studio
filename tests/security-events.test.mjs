// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEventLog} from '../lab/security-events.mjs';

const event=(over={})=>({at:1000,kind:'security',actor:'operator-1',subject:'configuration/write ecus',outcome:'permitted',...over});
// Patterns mirroring core/assistant-policy.mjs redaction fixtures.
const secrets=[
 'api_key = "AKIA1234567890ABCDEF"',
 'ghp_1234567890abcdef1234567890abcdef1234',
 '-----BEGIN RSA PRIVATE KEY-----',
 'authorization: Bearer abcdef0123456789',
 'password: hunter2-fixture-only'
];

test('records security and configuration events with sequence, time and honest outcome',()=>{
 const log=createEventLog();
 const a=log.record(event());
 const b=log.record(event({at:2000,kind:'configuration',actor:'engineer-2',subject:'retention/rule-3',outcome:'refused'}));
 assert.equal(a.sequence,1);
 assert.equal(b.sequence,2);
 assert.equal(a.at,1000);
 assert.equal(b.kind,'configuration');
 assert.equal(b.outcome,'refused');
 const out=log.snapshot();
 assert.equal(out.version,1);
 assert.equal(out.events.length,2);
 assert.equal(out.dropped,0);
 assert.deepEqual(out.events,[a,b]);
 assert.equal(log.latest().sequence,2);
});

test('secrets are refused in identity fields and never appear in exported records',()=>{
 const log=createEventLog();
 for(const s of secrets){
  assert.throws(()=>log.record(event({actor:s})),/sensitive|Invalid/);
  assert.throws(()=>log.record(event({subject:s})),/sensitive|Invalid/);
 }
 assert.equal(log.snapshot().events.length,0);
 // Detail values are redacted, not exported verbatim.
 log.record(event({detail:{reason:secrets[0],reference:'review/security-7'}}));
 log.record(event({detail:{reason:'bounded note',reference:secrets[3]}}));
 const json=JSON.stringify(log.snapshot());
 for(const s of secrets)assert.equal(json.includes(s),false,'secret leaked: '+s);
 const exported=log.snapshot().events;
 assert.equal(exported[0].detail.reference,'review/security-7');
 assert.match(exported[0].detail.reason,/REDACTED/);
 assert.match(exported[1].detail.reference,/REDACTED/);
});

test('detail is limited to short reference strings; oversized or unknown fields refused',()=>{
 const log=createEventLog();
 assert.throws(()=>log.record(event({detail:{reason:'x'.repeat(513)}})),/Oversized/);
 assert.throws(()=>log.record(event({detail:{payload:'secret algorithm body fixture'}})),/Invalid/);
 assert.throws(()=>log.record(event({detail:{reason:42}})),/Oversized/);
 assert.throws(()=>log.record({...event(),token:'extra'}),/Invalid/);
});

test('capacity eviction is bounded and reported through dropped count',()=>{
 const log=createEventLog({limit:2});
 log.record(event({at:1}));
 log.record(event({at:2}));
 log.record(event({at:3}));
 const out=log.snapshot();
 assert.equal(out.events.length,2);
 assert.equal(out.dropped,1);
 assert.deepEqual(out.events.map(e=>e.at),[2,3]);
});

test('invalid kinds, outcomes, times and shapes are refused',()=>{
 const log=createEventLog();
 assert.throws(()=>log.record(event({kind:'destructive'})),/Invalid/);
 assert.throws(()=>log.record(event({outcome:'approved'})),/Invalid/);
 assert.throws(()=>log.record(event({at:-1})),/Invalid/);
 assert.throws(()=>log.record(event({at:1.5})),/Invalid/);
 assert.throws(()=>log.record(null),/Invalid/);
 assert.throws(()=>log.record({kind:'security'}),/Invalid/);
 assert.throws(()=>createEventLog({limit:0}),/Invalid/);
});

test('exported records are detached copies of the internal log',()=>{
 const log=createEventLog();
 log.record(event());
 const out=log.snapshot();
 out.events[0].actor='mutated';
 out.events.push(event());
 assert.equal(log.snapshot().events.length,1);
 assert.equal(log.snapshot().events[0].actor,'operator-1');
});