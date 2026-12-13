import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameIntervalWindow} from '../lab/renderer.mjs';

test('frame timing window preserves chronological order and isolation on wrap',()=>{
 const w=createFrameIntervalWindow(3);for(const n of [1,2,3,4,5])w.push(n);
 assert.deepEqual(w.samples(),[3,4,5]);assert.equal(w.stats().p50Ms,4);assert.equal(w.stats().p99Ms,5);
 const view=w.samples();view[0]=999;assert.deepEqual(w.samples(),[3,4,5]);
 w.reset();assert.deepEqual(w.samples(),[]);assert.equal(w.stats().p95Ms,null);
 w.push(9);assert.deepEqual(w.samples(),[9]);
 assert.throws(()=>w.push(0));assert.throws(()=>w.push(NaN));assert.throws(()=>createFrameIntervalWindow(0));
});
