// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {virtualRange} from '../studio/virtual-window.mjs';
import {batchStaticLinks} from '../lab/renderer.mjs';

test('continuous windows retain bounded DOM range across full data extent',()=>{
 for(const count of [0,1,100,20000])for(const height of [0,160,320,720])for(const top of [-1,0,44,999,1e9]){
  const v=virtualRange(count,top,height,44);
  assert.ok(v.start>=0&&v.end<=count&&v.start<=v.first&&v.last<=v.end);
  assert.ok(v.end-v.start<=Math.ceil(height/44)+11);
  assert.equal(v.totalHeight,count*44);assert.equal(v.offset,v.start*44);
 }
 assert.equal(virtualRange(20000,1e9,320,44).end,20000);
 for(const args of [[-1,0,10,44],[1,NaN,10,44],[1,0,10,0],[1,0,-1,44]])assert.throws(()=>virtualRange(...args));
});
test('static link batching preserves visibility groups and disposes only successfully merged inputs',()=>{
 const active={},offline={},root={},mesh=material=>({material,disposed:0,dispose(){this.disposed++;}});
 const arcs=Array.from({length:96},(_,i)=>({link:{kind:i%2?'network':'power'},mesh:mesh(i%4<2?active:offline)}));
 const calls=[],batches=batchStaticLinks(arcs,active,root,inputs=>{calls.push(inputs);return mesh(null);});
 assert.equal(batches.length,4);assert.equal(calls.length,4);
 assert.ok(arcs.every(a=>a.mesh.disposed===1));
 assert.ok(batches.every(b=>b.mesh.parent===root&&b.mesh.isPickable===false));
 assert.equal(batches.filter(b=>b.kind==='power').length,2);
 const separate=[{link:{kind:'power'},mesh:mesh(active)},{link:{kind:'power'},mesh:mesh(active)}];
 for(const merge of [null,()=>null,()=>{throw Error('unsupported');},items=>items[0]]){
  const fallback=batchStaticLinks(separate,active,root,merge);
  assert.equal(fallback.length,2);assert.ok(fallback.every(b=>b.mesh.disposed===0&&b.mesh.parent===root));
 }
});
