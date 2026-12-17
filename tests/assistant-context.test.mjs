// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createEngineeringCorpus,admitMetadataChange} from '../core/assistant-context.mjs';
const hash=async s=>createHash('sha256').update(s).digest('hex');
test('explicit corpus, bounded retrieval, provenance, isolation',async()=>{
 const c=createEngineeringCorpus({hash});
 assert.equal(await c.add('requirements.txt','The ECU must report temperature. '.repeat(200)),true);
 assert.equal(await c.add('duplicate.txt','The ECU must report temperature. '.repeat(200)),false);
 const r=c.search('temperature',{limit:3});assert.equal(r.length,3);assert.match(r[0].revision,/^sha256:[a-f0-9]{64}$/);assert.match(r[0].text,/temperature/);
 assert.equal(c.search('unrelated').length,0);
 await assert.rejects(c.add('private.txt','password=example'));assert.equal(c.list().length,1);
 c.clear();assert.deepEqual(c.search('temperature'),[]);
});
test('pending import is invalidated on project switch',async()=>{
 let finish;const c=createEngineeringCorpus({hash:()=>new Promise(r=>finish=r)});
 const pending=c.add('a.txt','test');c.clear();finish('a'.repeat(64));await assert.rejects(pending);assert.deepEqual(c.list(),[]);
});
test('metadata transactions cannot change engineering fields',()=>{
 const a=JSON.stringify({name:'Old',ecus:[{enabled:true}]});
 const b=JSON.stringify({name:'New',ecus:[{enabled:true}]});
 assert.equal(admitMetadataChange(a,b,JSON.parse).name,'New');
 assert.throws(()=>admitMetadataChange(a,JSON.stringify({name:'New',ecus:[{enabled:false}]}),JSON.parse));
 assert.throws(()=>admitMetadataChange(a,a,JSON.parse));
});
