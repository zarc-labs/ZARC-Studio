// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Studio first-load transfer guard (PERF-W3).

   Two serving-path behaviours of the workspace server in desktop/main.mjs are
   load-bearing and had no test when this suite landed:

   1. Content-Encoding negotiation. The whole browser module graph used to
      cross the loopback socket as identity. encodeStatic() must honour
      Accept-Encoding, prefer brotli, and never corrupt a response: an encoded
      body has to decompress to exactly the bytes on disk, and a client that
      sends no Accept-Encoding must receive identity.
   2. Static asset revalidation. The served module graph is not content
      addressed, so it is 'private, no-cache' plus a content-digest ETag rather
      than 'immutable'. A conditional GET must answer 304 with no body, and a
      stale or bogus validator must not suppress a real body.

   Live state stays uncacheable: every /api/v1 response and every refusal must
   still say no-store. That is asserted here so a future widening of the static
   policy cannot silently leak onto the mutable surfaces.

   Raw node:http is used instead of fetch because fetch owns its own
   Accept-Encoding and transparently decodes the response, which would hide the
   very header this suite exists to pin. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {createRuntimeRouter} from '../desktop/ipc.mjs';

const repo=fileURLToPath(new URL('..',import.meta.url));
const commit='a'.repeat(40),token='b'.repeat(64);
const scope={workspaceId:'workspace-1',projectId:'reference-1',sessionGeneration:1};
const descriptor={id:'native-service',version:'1.0.0',health:'unknown',authorization:{state:'not-requested',grantId:null},capabilities:['run-batch','observe'],unsupported:[]};

async function host(){
 const router=await createRuntimeRouter(
  {configuration:{source:'/trusted/source',commit},profiles:[{id:'native-service'}],outputRoot:'/trusted/output',activeSession:()=>scope,authorize:()=>'host-grant-01'},
  {resolveOutputRoot:async path=>path,discover:async()=>({source_revision:commit,descriptors:[descriptor]}),newId:()=>'1',makeSession:()=>{throw Error('no session may start')}});
 return createWorkspaceServer({router,scope,token});
}
// One connection per request: the host caps concurrent connections, so a pooled
// keep-alive agent would make a failure depend on socket timing.
function request(origin,path,headers={}){
 return new Promise((resolveRequest,rejectRequest)=>{
  const req=http.get(origin+path,{agent:false,headers:{host:new URL(origin).host,...headers}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));
   res.on('end',()=>resolveRequest({status:res.statusCode,headers:res.headers,value:Buffer.concat(chunks)}));});
  req.on('error',rejectRequest);
 });
}
const disk=path=>readFileSync(resolve(repo,path));
// The allowlisted served paths exercised below, keyed by their URL.
const TEXT_ASSETS={'/studio/i18n-catalogs.mjs':'studio/i18n-catalogs.mjs','/studio/app.mjs':'studio/app.mjs','/index.html':'index.html','/studio/style.css':'studio/style.css'};

test('encoded static responses decompress to exactly the served file bytes',async()=>{
 const h=await host();
 try{
  for(const [url,path] of Object.entries(TEXT_ASSETS)){
   const expected=disk(path);
   for(const [encoding,decoder,needle] of [['br',brotliDecompressSync,'br'],['gzip',gunzipSync,'gzip']]){
    const response=await request(h.origin,url,{'accept-encoding':encoding});
    assert.equal(response.status,200,url+' '+encoding);
    assert.equal(response.headers['content-encoding'],needle,url+' must negotiate '+encoding);
    assert.equal(response.headers['vary'],'Accept-Encoding',url+' must vary on Accept-Encoding');
    assert.equal(Number(response.headers['content-length']),response.value.length,url+' content-length must describe the encoded body');
    assert.ok(response.value.length<expected.length,url+' encoded body must be smaller than the file');
    assert.deepEqual(decoder(response.value),expected,url+': '+encoding+' body must round-trip to the file bytes');
   }
   assert.deepEqual(brotliDecompressSync((await request(h.origin,url,{'accept-encoding':'br, gzip'})).value),expected,url+': brotli is preferred when both are offered');
  }
 }finally{await h.close();}
});

test('a client with no Accept-Encoding still receives the identity bytes',async()=>{
 const h=await host();
 try{
  for(const [url,path] of Object.entries(TEXT_ASSETS)){
   const expected=disk(path);
   for(const headers of [{},{'accept-encoding':''},{'accept-encoding':'zstd'},{'accept-encoding':'gzip;q=0, br;q=0'}]){
    const response=await request(h.origin,url,headers);
    assert.equal(response.status,200,url+' '+JSON.stringify(headers));
    assert.equal(response.headers['content-encoding'],undefined,url+' must stay identity for '+JSON.stringify(headers));
    assert.equal(response.headers['vary'],'Accept-Encoding',url+' varies even on the identity path');
    assert.equal(Number(response.headers['content-length']),expected.length,url+' identity content-length is the file length');
    assert.deepEqual(response.value,expected,url+' identity body is the file');
   }
  }
  // Sub-floor text and binary never get an encoding: renderer.mjs compares the
  // HDRI response length against a pinned byte count and reads the raw stream.
  const small=await request(h.origin,'/lab/asset-worker.mjs',{'accept-encoding':'br'});
  assert.equal(small.status,200);assert.equal(small.headers['content-encoding'],undefined);
  assert.deepEqual(small.value,disk('lab/asset-worker.mjs'));
  const hdr=await request(h.origin,'/lab/assets/studio_small_03_1k.hdr',{'accept-encoding':'br'});
  assert.equal(hdr.status,200);assert.equal(hdr.headers['content-encoding'],undefined);
  assert.deepEqual(hdr.value,disk('lab/assets/studio_small_03_1k.hdr'));
 }finally{await h.close();}
});

test('compression effort stays bounded so the first load does not regress',async()=>{
 const h=await host();
 try{
  // Quality is a performance guard, not a style choice: brotli's default
  // (quality 11) costs about 1.8 s of synchronous core time for the i18n
  // catalogue alone, which is slower than simply not compressing. The ceiling
  // here is the measured quality-6 size plus headroom, and it fails loudly if
  // anyone reintroduces an unbounded encoder pass on the request path.
  const url='/studio/i18n-catalogs.mjs',expected=disk('studio/i18n-catalogs.mjs');
  const started=performance.now();
  const response=await request(h.origin,url,{'accept-encoding':'br'});
  const elapsed=performance.now()-started;
  assert.equal(response.headers['content-encoding'],'br');
  assert.ok(expected.length>1_000_000,'the pinned budget assumes a multi-megabyte catalogue');
  assert.ok(response.value.length<expected.length*0.16,url+' br keeps at least 84% off the wire');
  // Wall clock, so this stays a smoke bound rather than a precise benchmark:
  // a re-based quality that blocks the loop is caught by the ratio check above.
  assert.ok(elapsed<1000,url+' single-request wall clock was '+elapsed.toFixed(0)+' ms');
  assert.deepEqual(brotliDecompressSync(response.value),expected);
 }finally{await h.close();}
});

test('static assets are revalidatable and a matching validator answers 304',async()=>{
 const h=await host();
 try{
  for(const [url,path] of Object.entries(TEXT_ASSETS)){
   const first=await request(h.origin,url,{'accept-encoding':'br'});
   assert.equal(first.status,200,url);
   assert.equal(first.headers['cache-control'],'private, no-cache',url+' must revalidate, never reuse silently');
   assert.match(first.headers.etag,/^"[A-Za-z0-9_-]{43}"$/,url+' ETag is a strong opaque validator');
   assert.equal(typeof first.headers['last-modified'],'string',url+' carries Last-Modified');
   const conditional=await request(h.origin,url,{'accept-encoding':'br','if-none-match':first.headers.etag});
   assert.equal(conditional.status,304,url+' fresh validator must answer 304');
   assert.equal(conditional.value.length,0,url+' 304 carries no body');
   assert.equal(conditional.headers['content-encoding'],undefined,url+' 304 carries no encoding');
   assert.equal(conditional.headers.etag,first.headers.etag,url+' 304 repeats the validator');
   assert.equal(conditional.headers.vary,'Accept-Encoding',url+' 304 still varies on the negotiated representation');
   // The validator is content-derived: it must equal the digest of the bytes on
   // disk, so an edit to a served module cannot be answered from a stale entry.
   assert.equal(first.headers.etag,'"'+createHash('sha256').update(disk(path)).digest('base64url')+'"',url+' ETag is the content digest');
   for(const bogus of ['"zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"','W/"wrong"','"a", "b"','*NOT-A-VALIDATOR*']){
    const response=await request(h.origin,url,{'accept-encoding':'br','if-none-match':bogus});
    assert.equal(response.status,200,url+' '+bogus+' must not suppress the body');
    assert.deepEqual(brotliDecompressSync(response.value),disk(path),url+' body is intact after a failed precondition');
   }
   // A wildcard conditional always matches, per RFC 9110 §8.8.3.4.
   assert.equal((await request(h.origin,url,{'if-none-match':'*'})).status,304,url+' * matches any representation');
  }
 }finally{await h.close();}
});

/* The cockpit's corpus surface (studio/app.mjs loadCorpus) pulls
   evidence/test-manifest.json — a 354 KB declared-corpus document — on demand.
   It is admitted to the static allowlist (desktop/main.mjs), so it is served
   with the same validators as every other static asset; the client must not ask
   for it with `cache:'no-store'`, because a request-level no-store bypasses the
   conditional path and retransfers the whole document on every reload. This
   proves both halves: the host answers a corpus revalidation with a bodyless
   304, and the client source no longer suppresses that path. */
test('the corpus manifest revalidates instead of retransferring, and the client keeps that path',async()=>{
 const h=await host();
 const url='/evidence/test-manifest.json',path='evidence/test-manifest.json';
 try{
  const file=disk(path);
  assert.ok(file.length>300_000,'this guard assumes a large corpus document; measured '+file.length+' bytes');
  const first=await request(h.origin,url,{'accept-encoding':'br'});
  assert.equal(first.status,200,'the corpus manifest must be admitted to the static allowlist');
  assert.equal(first.headers['cache-control'],'private, no-cache','the corpus must revalidate, never reuse silently');
  assert.equal(first.headers['content-encoding'],'br','the corpus is text above the encode floor');
  assert.deepEqual(brotliDecompressSync(first.value),file,'the encoded corpus round-trips to the committed bytes');
  assert.equal(first.headers.etag,'"'+createHash('sha256').update(file).digest('base64url')+'"','the corpus ETag is the content digest');
  const conditional=await request(h.origin,url,{'accept-encoding':'br','if-none-match':first.headers.etag});
  assert.equal(conditional.status,304,'a fresh corpus validator must answer 304');
  assert.equal(conditional.value.length,0,'the reload transfers no corpus bytes');
  assert.equal(conditional.headers['content-encoding'],undefined,'304 carries no encoding');
  // The client half: exactly one corpus fetch, and it must not opt out of the cache.
  const source=readFileSync(resolve(repo,'studio/app.mjs'),'utf8');
  const fetches=[...source.matchAll(/fetch\('\/evidence\/test-manifest\.json'[^\n]*/g)].map(match=>match[0]);
  assert.equal(fetches.length,1,'the corpus surface must have exactly one fetch site');
  for(const site of fetches)assert.doesNotMatch(site,/cache:\s*['"]no-store['"]/,
   'a request-level no-store would defeat the ETag path proved above: '+site);
 }finally{await h.close();}
});

test('live state refuses to be cached: api and refusal surfaces stay no-store',async()=>{
 const h=await host();

 try{
  const session=await fetch(h.origin+'/api/v1/session',{headers:{Authorization:'Bearer '+token}});
  assert.equal(session.status,200);
  assert.equal(session.headers.get('cache-control'),'no-store','/api/v1/session is live workspace state');
  const workspace=await fetch(h.origin+'/api/v1/workspace',{headers:{Authorization:'Bearer '+token}});
  assert.equal(workspace.status,404);
  assert.equal(workspace.headers.get('cache-control'),'no-store','a refusal must never become cacheable');
  const unknown=await fetch(h.origin+'/no-such-resource');
  assert.equal(unknown.status,404);
  assert.equal(unknown.headers.get('cache-control'),'no-store','an unlisted resource stays no-store');
  // Security headers are unchanged by the transfer work.
  const page=await request(h.origin,'/',{});
  assert.match(page.headers['content-security-policy'],/script-src 'self'/);
  assert.equal(page.headers['x-content-type-options'],'nosniff');
  assert.equal(page.headers['cross-origin-resource-policy'],'same-origin');
 }finally{await h.close();}
});
