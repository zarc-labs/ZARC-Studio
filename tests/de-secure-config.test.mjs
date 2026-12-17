/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S48-01: signed configuration store - signature integrity, key rotation,
   event auditing and bounded refusal behaviour. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createConfigStore,limits} from '../lab/security-store.mjs';
import {createEventLog} from '../lab/security-events.mjs';

const KEY='a'.repeat(64);
const OTHER='b'.repeat(64);

test('configuration records are signed and verify on read',async()=>{
 const store=createConfigStore({key:KEY});
 const receipt=await store.set('workspace.display',{theme:'dark',panels:{left:true,right:false}});
 assert.equal(receipt.algorithm,'HMAC-SHA-256');
 assert.match(receipt.signature,/^[0-9a-f]{64}$/);
 const record=await store.get('workspace.display');
 assert.deepEqual(record.config,{theme:'dark',panels:{left:true,right:false}});
 assert.equal(record.signature,receipt.signature);
});

test('signatures are key-bound and unknown names are refused',async()=>{
 const store=createConfigStore({key:KEY});
 const other=createConfigStore({key:OTHER});
 const a=await store.set('x',{v:1});
 const b=await other.set('x',{v:1});
 assert.notEqual(a.signature,b.signature);
 await assert.rejects(()=>store.get('missing'),/Unknown configuration/);
});

test('key rotation re-signs every stored record',async()=>{
 const store=createConfigStore({key:KEY});
 await store.set('one',{v:1});
 await store.set('two',{v:2});
 const result=await store.rotateKey(OTHER);
 assert.equal(result.rotated,2);
 const one=await store.get('one');
 assert.equal(one.keyId,OTHER.slice(0,8));
 assert.deepEqual(one.config,{v:1});
 const two=await store.get('two');
 assert.deepEqual(two.config,{v:2});
});

test('configuration events are audited through the security event log',async()=>{
 const events=createEventLog();
 const store=createConfigStore({key:KEY,events});
 await store.set('audited',{v:1},{actor:'reviewer-1'});
 try{await store.get('absent',{actor:'reviewer-1'})}catch{}
 const snap=events.snapshot();
 const kinds=snap.events.map(e=>[e.kind,e.subject,e.outcome]);
 assert.deepEqual(kinds,[['configuration','config:audited','permitted'],['configuration','config:absent','refused']]);
});

test('oversized configuration, bad names and bad keys are refused',async()=>{
 const store=createConfigStore({key:KEY});
 await assert.rejects(()=>store.set('ok',Object.fromEntries(Array.from({length:limits.MAX_CONFIG_BYTES},(_,i)=>['k'+i,'x'.repeat(2)]))),/size limit/);
 await assert.rejects(()=>store.set('../escape',{v:1}),/Invalid configuration name/);
 assert.throws(()=>createConfigStore({key:'nothex'}),/Invalid key material/);
 assert.throws(()=>createConfigStore({}),/Signing key required/);
 await assert.rejects(()=>store.set('big','not-an-object'),/plain object/);
});

test('canonical form is key-order independent',async()=>{
 const store=createConfigStore({key:KEY});
 const a=await store.set('canon',{x:1,y:{z:2,w:3}});
 const other=createConfigStore({key:KEY});
 const b=await other.set('canon',{y:{w:3,z:2},x:1});
 assert.equal(a.signature,b.signature);
});