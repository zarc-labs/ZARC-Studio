// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {processLocalAsset} from '../lab/asset-worker-client.mjs';

test('local worker client cancels, terminates and preserves caller bytes',async()=>{
 const previous=globalThis.Worker,workers=[];
 class FakeWorker{
  constructor(url,options){this.url=url;this.options=options;this.terminated=0;workers.push(this);}
  postMessage(message,transfer){this.message=message;this.transfer=transfer;}
  terminate(){this.terminated++;}
 }
 globalThis.Worker=FakeWorker;
 try{
  const bytes=new Uint8Array(64),controller=new AbortController(),pending=processLocalAsset(bytes,{signal:controller.signal});
  const w=workers[0];assert.match(w.url.href,/asset-worker\.mjs$/);assert.equal(w.options.type,'module');
  assert.notEqual(w.message.bytes.buffer,bytes.buffer);assert.deepEqual(w.transfer,[w.message.bytes.buffer]);controller.abort();
  await assert.rejects(pending,{name:'AbortError'});assert.equal(w.terminated,1);assert.equal(w.onmessage,null);
  const completed=processLocalAsset(bytes,{describeOnly:true}),w2=workers[1];assert.equal(w2.message.describeOnly,true);
  w2.onmessage({data:{kind:'result',output:{sha256:'a'.repeat(64),byteLength:64,value:{meshes:[]}}}});
  assert.equal((await completed).execution,'LOCAL_WORKER');assert.equal(w2.terminated,1);
  const bad=processLocalAsset(bytes),w3=workers[2];w3.onmessage({data:{kind:'result',output:{sha256:'bad',byteLength:64,value:{}}}});
  await assert.rejects(bad,/Invalid local asset worker result/);assert.equal(w3.terminated,1);
  const failed=processLocalAsset(bytes),w4=workers[3];w4.onerror();await assert.rejects(failed,/unavailable/);assert.equal(w4.terminated,1);
  const already=new AbortController();already.abort();await assert.rejects(processLocalAsset(bytes,{signal:already.signal}),{name:'AbortError'});assert.equal(workers.length,4);
 }finally{if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;}
});
