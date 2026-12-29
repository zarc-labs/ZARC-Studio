// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,createDemo,scenarios,filterRecords,replay,importDemoRecording,exportDemoRecording,MAX_RECORDING_BYTES} from '../studio/synthetic-observability.mjs';

test('catalog includes ZARC and non-ZARC synthetic sources and explicit unavailable source',()=>{
 const c=catalog(); assert.ok(c.some(x=>x.runtime==='ZARC')); assert.ok(c.some(x=>x.runtime==='not ZARC'));
 assert.equal(c.find(x=>x.id==='legacy').coverage,'unavailable');
 c[0].formats.push('fake'); assert.ok(!catalog()[0].formats.includes('fake'));
});
test('all scripted scenarios preserve source, format, provenance and logical order',()=>{
 const demo=createDemo(); for(const phase of scenarios) demo.run(phase);
 const r=demo.snapshot(); assert.equal(r.events.length,10);
 assert.deepEqual(r.events.map(e=>e.sequence),Array.from({length:10},(_,i)=>i));
 for(const e of r.events){assert.equal(e.origin,'synthetic');assert.equal(e.logicalTick,e.sequence);assert.ok(r.sourceCatalog.find(s=>s.id===e.sourceId).formats.includes(e.format));}
 assert.equal(r.events.filter(e=>e.sourceId==='front').length,4);
 assert.deepEqual(r.events.filter(e=>e.sourceId==='rear').map(e=>e.sourceSequence),[0,1,2]);
});
test('filter source, severity and message without changing recorded data',()=>{
 const demo=createDemo(); for(const phase of scenarios)demo.run(phase);
 const r=demo.snapshot(); const matches=filterRecords(r,{sourceId:'front',severity:'WARN',query:'temperature'});
 assert.equal(matches.length,1); matches[0].message='changed';
 assert.notEqual(demo.snapshot().events[8].message,'changed');
});
test('bounded retention and explicit dropped count',()=>{
 const demo=createDemo(3); for(const phase of scenarios)demo.run(phase);
 const r=demo.snapshot(); assert.equal(r.dropped,7);assert.deepEqual(r.events.map(e=>e.sequence),[7,8,9]);
});
test('replay returns only retained prefix without executing scenario',()=>{
 const demo=createDemo(3);demo.run('boot'); const r=demo.snapshot();
 assert.equal(replay(r,0).events.length,0); assert.equal(replay(r,2).events.length,2);
 assert.equal(replay(r,2).dropped,1); assert.equal(demo.snapshot().events.length,3);
 assert.throws(()=>replay(r,4));
});
test('invalid phase and retention are rejected',()=>{
 assert.throws(()=>createDemo(0));assert.throws(()=>createDemo(1001));
 const demo=createDemo();assert.throws(()=>demo.run('unknown'));assert.equal(demo.snapshot().events.length,0);
});
test('recorded JSON round trip retains exact observation data',()=>{
 const demo=createDemo();demo.run('boot'); const r=demo.snapshot();assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
});

test('validated recording export and import preserve bounded retained suffix',()=>{
 const demo=createDemo(3); for(const phase of scenarios)demo.run(phase);
 const r=demo.snapshot(); assert.deepEqual(importDemoRecording(exportDemoRecording(r)),r);
});
test('recorded scenario imports refuse unrecognized content and false provenance',()=>{
 const demo=createDemo();demo.run('boot');
 for(const change of [r=>r.events[0].message='unrecognized',r=>r.events[0].origin='native',r=>r.events[0].sourceId='other',r=>r.events[0].sequence=2,r=>r.events[0].sourceSequence=1,r=>r.sourceCatalog[0].formats.push('other'),r=>r.dropped=1,r=>r.extra=1]){
  const r=demo.snapshot();change(r);assert.throws(()=>importDemoRecording(JSON.stringify(r)));
 }
 assert.throws(()=>importDemoRecording('x'.repeat(MAX_RECORDING_BYTES+1)));
});
