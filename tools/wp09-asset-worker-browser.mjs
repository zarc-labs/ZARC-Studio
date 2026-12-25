// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Run with the local static server and Playwright installed: the documented loopback origin
   http://127.0.0.1:8760 by default, or ZARC_STUDIO_ORIGIN / ZARC_STUDIO_PORT for a server on another port. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {parseAsset,describeAsset} from '../lab/gltf.mjs';
// LEAD-045: environment-driven origin, the same knobs and validating throw as tools/browser-smoke.mjs:35-38,
// so a concurrent run on a different port drives THIS checkout instead of reading a foreign tree. The
// DEFAULT stays the documented loopback origin because that is the origin `npm start` and every CI browser
// leg serve; `node tools/serve.mjs 0` prints the port it actually bound.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin();
// LEAD-045: answer an unreachable or foreign server with the origin and the remedy, before any browser
// process is launched, instead of with a navigation timeout.
{const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');}
const browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined});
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
 console.log(JSON.stringify({status:'PASS',origin,scope:'real browser worker parser and cancellation; single elapsed observation, not benchmark qualification',elapsedMs:result.elapsedMs,bytes:bytes.length,sha256,acceptance:'NOT RUN'}));
}finally{await context.close();await browser.close();}
