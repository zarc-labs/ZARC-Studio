/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readResponseText} from '../ui/response-text.mjs';
const bytes=text=>new TextEncoder().encode(text);
function fixture(chunks,{length,close=false}={}){
 let cancelled=0;
 const stream=new ReadableStream({start(controller){for(const chunk of chunks)controller.enqueue(chunk);if(close)controller.close();},cancel(){cancelled++;}});
 const response=new Response(stream,{headers:length===undefined?{}:{'content-length':length}});
 return {response,stream,cancelled:()=>cancelled};
}
test('bounded reader decodes split UTF-8 and accepts the exact byte limit',async()=>{
 const b=bytes('"ä"');const f=fixture([b.slice(0,2),b.slice(2)],{length:String(b.length),close:true});
 assert.equal(await readResponseText(f.response,b.length),'"ä"');assert.equal(f.stream.locked,false);assert.equal(f.cancelled(),0);
});
test('invalid or oversized declared lengths cancel the unused body',async()=>{
 for(const length of ['9','-1','not a number']){
  const f=fixture([bytes('abc')],{length});await assert.rejects(readResponseText(f.response,4),/exceeds contract limit/);
  assert.equal(f.cancelled(),1);assert.equal(f.stream.locked,false);
 }
});
test('stream overflow cancels the source and releases its lock',async()=>{
 const f=fixture([bytes('abc'),bytes('de')]);await assert.rejects(readResponseText(f.response,4,'Development result exceeds bound'),/Development result exceeds bound/);
 assert.equal(f.cancelled(),1);assert.equal(f.stream.locked,false);
});
test('invalid UTF-8 cancels the source and releases its lock',async()=>{
 const f=fixture([Uint8Array.of(0xff)]);await assert.rejects(readResponseText(f.response,4),TypeError);
 assert.equal(f.cancelled(),1);assert.equal(f.stream.locked,false);
});
