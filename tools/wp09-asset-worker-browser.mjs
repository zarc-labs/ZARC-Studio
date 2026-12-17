// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Run with the local static server on 8760 and Playwright installed. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseAsset,describeAsset} from '../lab/gltf.mjs';
const origin='http://127.0.0.1:8760',browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined});
const context=await browser.newContext(),page=await context.newPage(),external=[];
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return route.continue();external.push(u.origin);return route.abort();});
try{
 await page.goto(origin+'/#workspace=software');await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0);
 const bytes=new Uint8Array(readFileSync('examples/lab-asset.glb')),sha256=createHash('sha256').update(bytes).digest('hex'),expected=describeAsset(parseAsset(bytes));
 const result=await page.evaluate(async data=>{const {processLocalAsset}=await import('/lab/asset-worker-client.mjs'),bytes=new Uint8Array(data);
  const started=performance.now(),output=await processLocalAsset(bytes,{describeOnly:true}),elapsedMs=performance.now()-started;
  const controller=new AbortController(),pending=processLocalAsset(bytes,{signal:controller.signal});controller.abort();
  let cancellation=null;try{await pending;}catch(e){cancellation=e.name;}
  return {output,elapsedMs,cancellation,retainedInputBytes:bytes.length};
 },[...bytes]);
 assert.equal(result.output.execution,'LOCAL_WORKER');assert.equal(result.output.sha256,sha256);assert.deepEqual(result.output.value,expected);assert.equal(result.cancellation,'AbortError');assert.equal(result.retainedInputBytes,bytes.length);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',scope:'real browser worker parser and cancellation; single elapsed observation, not benchmark qualification',elapsedMs:result.elapsedMs,bytes:bytes.length,sha256,acceptance:'NOT RUN'}));
}finally{await context.close();await browser.close();}
