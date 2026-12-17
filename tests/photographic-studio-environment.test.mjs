// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {bundledStudioEnvironment,readBundledStudioEnvironment,decodeRadianceHdr,radianceCubeFaces} from '../lab/renderer.mjs';
const m=bundledStudioEnvironment,bytes=new Uint8Array(readFileSync(new URL('../lab/assets/'+m.file,import.meta.url)));
test('checked-in photo HDRI matches exact provenance and decodes to finite HDR cube faces',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../lab/assets/studio_small_03.manifest.json',import.meta.url),'utf8'));
 assert.equal(m.sha256,manifest.sha256);assert.equal(m.bytes,bytes.length);assert.equal(m.license,'CC0-1.0');assert.equal(createHash('sha256').update(bytes).digest('hex'),m.sha256);
 const image=decodeRadianceHdr(bytes);assert.equal(image.width,1024);assert.equal(image.height,512);assert.ok(image.rgb.some(n=>n>1));
 const cube=radianceCubeFaces(image,128);assert.equal(cube.length,6);assert.ok(cube.every(face=>face.length===128*128*4&&face.every(Number.isFinite)));
});
test('bundled HDRI loader checks exact local path, size, content digest and cancellation',async()=>{
 const fetcher=async(url,options)=>{assert.match(url.pathname,/\/lab\/assets\/studio_small_03_1k\.hdr$/);assert.equal(options.redirect,'error');return new Response(bytes);};
 const result=await readBundledStudioEnvironment({fetcher,subtle:webcrypto.subtle});assert.deepEqual(result.bytes,bytes);
 const corrupt=bytes.slice();corrupt[corrupt.length-1]^=1;
 await assert.rejects(readBundledStudioEnvironment({fetcher:async()=>new Response(corrupt),subtle:webcrypto.subtle}),/digest mismatch/);
 await assert.rejects(readBundledStudioEnvironment({fetcher:async()=>new Response(bytes.slice(0,-1)),subtle:webcrypto.subtle}),/length mismatch/);
 await assert.rejects(readBundledStudioEnvironment({fetcher:async()=>new Response(bytes,{headers:{'content-length':'3'}}),subtle:webcrypto.subtle}),/length mismatch/);
 const controller=new AbortController();controller.abort();await assert.rejects(readBundledStudioEnvironment({fetcher,signal:controller.signal,subtle:webcrypto.subtle}),{name:'AbortError'});
});
