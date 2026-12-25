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
import {readFileSync,existsSync,statSync} from 'node:fs';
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
/* The allowlisted served paths exercised below, keyed by their URL. The thirteen-locale catalog
   aggregate was one of them until 2026-12-25: studio/i18n-catalogs.mjs is now a 1,846-byte Node-side
   entry point that no page imports, so it left the served set with its route (see the reason-table
   comment in desktop/main.mjs) and the source locale's module took its place here — the largest
   eagerly-fetched text asset a cold page load pulls. */
const TEXT_ASSETS={'/studio/i18n-en.mjs':'studio/i18n-en.mjs','/studio/app.mjs':'studio/app.mjs','/index.html':'index.html','/studio/style.css':'studio/style.css'};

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

/* The five largest text assets the trusted host serves, with the brotli quality-6 compression
   ratio measured for each on 2026-12-25 on this host (node v26.13.0). A ceiling per asset rather
   than one blanket ratio: JSON digests and minified source compress differently, and a single
   loose ratio would stop noticing a regression on the small ones. Each recorded ratio carries 15%
   headroom for ordinary content drift, which is why the bound below is ratio*1.15. */
const EFFORT_BAND=[
 ['/evidence/test-manifest.json','evidence/test-manifest.json',0.306],
 ['/studio/app.mjs','studio/app.mjs',0.259],
 ['/index.html','index.html',0.215],
 ['/studio/i18n-ml.mjs','studio/i18n-ml.mjs',0.204],
 ['/studio/i18n-en.mjs','studio/i18n-en.mjs',0.277]
];

test('compression effort stays bounded so the first load does not regress',async()=>{
 const h=await host();
 try{
  // Quality is a performance guard, not a style choice. Re-measured 2026-12-25 at this revision:
  // quality 11 costs 762 ms for evidence/test-manifest.json (373,230 B) against 42 ms at quality 6,
  // and 575 ms against 15 ms for studio/app.mjs (314,123 B), while the browser requests the whole
  // graph at once. The figure this comment used to carry -- 1.8 s for the i18n catalogue -- was a
  // 1,107,827 B aggregate that left the served set on 2026-12-25 when the catalog became one module
  // per locale, so the worst payload the host now encodes is a third of that size. The guard is
  // unchanged in kind; only its fixture population and its measured ratios moved.
  for(const [url,path,ratio] of EFFORT_BAND){
   const expected=disk(path);
   const started=performance.now();
   const response=await request(h.origin,url,{'accept-encoding':'br'});
   const elapsed=performance.now()-started;
   assert.equal(response.status,200,url+' is on the served allowlist');
   assert.equal(response.headers['content-encoding'],'br',url+' is text above the encode floor');
   assert.ok(expected.length>60_000,url+' is pinned as an above-floor asset; measured '+expected.length+' bytes');
   const budget=ratio*1.15;
   assert.ok(response.value.length<expected.length*budget,url+' br kept '
    +(100-100*response.value.length/expected.length).toFixed(1)+'% off the wire against the '
    +(100-100*ratio).toFixed(1)+'% measured budget');
   // Wall clock, so this stays a smoke bound rather than a precise benchmark:
   // a re-based quality that blocks the loop is caught by the ratio check above.
   assert.ok(elapsed<1000,url+' single-request wall clock was '+elapsed.toFixed(0)+' ms');
   assert.deepEqual(brotliDecompressSync(response.value),expected,url+' body round-trips');
  }
 }finally{await h.close();}
});

/* S1-016 / S2-014 (register 2026-12-24, landed 2026-12-25): a first load could pull 1,113,038 B of
   i18n because ONE served asset grew to a megabyte and the page imported it eagerly, and nothing
   bounded that. This ratchet does. The largest text asset the host serves is pinned to the measured
   373,230 B with rounding headroom, and it may only fall. A regression that re-ships the whole-catalog
   aggregate -- or folds the twelve fetched locales back into one eagerly-served file -- trips here on
   size alone, without needing the page graph to change. */
test('no served text asset is allowed to grow past the measured maximum',async()=>{
 const src=readFileSync(resolve(repo,'desktop/main.mjs'),'utf8');
 const served=new Set();
 // Both asset-map shapes in desktop/main.mjs, not just the module one: the first pattern below is the
 // literal-name map over a directory (used for studio/, lab/, core/, diagnostics/ AND the requirements
 // .json corpus), the second is an explicit ['url','path'] pair. A parser that reads only the .mjs map
 // is vacuous over the JSON routes -- that is how the first draft of this leg passed while
 // requirements/tasks.json, 1,067,997 B on disk, sat unserved-by-the-walk. Adding 'tasks' to the
 // requirements name list in desktop/main.mjs must turn this leg red; it is the mutation that proves it.
 for(const m of src.matchAll(/\.\.\.\[([^\]]+)\]\.map\(n=>\['\/([a-z0-9-]+)\/'\+n\+'\.([a-z]+)','\2\/'\+n\+'\.\3'\]\)/g))
  for(const n of m[1].matchAll(/'([^']+)'/g))served.add(m[2]+'/'+n[1]+'.'+m[3]);
 for(const m of src.matchAll(/\['(\/[^']+)','([^']+)'\]/g))served.add(m[2]);
 const ENCODABLE=/\.(?:mjs|js|css|json|html|md)$/;
 const present=[...served].filter(pt=>ENCODABLE.test(pt)&&existsSync(resolve(repo,pt)));
 assert.ok(present.length>=100,'the served-asset walk must see the measured graph, got '+present.length);
 // Two populations, because they answer different questions and because they do not exist on every
 // host. A job that installs dependencies (lab-browser.yml:25 runs `npm ci --ignore-scripts`, and the
 // consolidated verify legs provision host tools) has node_modules in the workspace, where a plain
 // checkout does not -- so a ratchet that walks one list over both was green on the author's machine
 // and red in CI at 9664a1ec, naming node_modules/babylonjs/babylon.js (6,794,120 B of third-party
 // engine) as the "largest served text asset" of a gate whose subject is the project's own authored
 // bytes. Authored assets keep the original ceiling and the original first-place assertion; the
 // vendored ones are not exempted, they are enumerated with their own measured bounds, so an
 // unexpected new served dependency or a lockfile bump that grows the engine still trips this leg.
 const VENDORED=/^node_modules\//;
 const VENDORED_SERVED={'node_modules/babylonjs/babylon.js':6_794_120};
 const authored=present.filter(pt=>!VENDORED.test(pt)).map(pt=>[statSync(resolve(repo,pt)).size,pt])
  .sort((a,b)=>b[0]-a[0]);
 assert.ok(authored.length>=100,'the authored walk alone must still see the measured graph, got '+authored.length);
 assert.ok(authored[0][0]<=380_000,'largest AUTHORED served text asset is pinned at the measured 373,230 B '
  +'and may only fall; measured '+authored[0][0].toLocaleString('en-US')+' B at '+authored[0][1]);
 assert.equal(authored[0][1],'evidence/test-manifest.json','the measured maximum belongs to the corpus '
  +'manifest at this revision; if another asset took first place the ceiling above needs re-deriving');
 const unlisted=present.filter(pt=>VENDORED.test(pt)&&!(pt in VENDORED_SERVED));
 assert.deepEqual(unlisted,[],'the host serves a dependency the walk did not expect, so the authored '
  +'ratchet above would silently stop covering the first load: '+unlisted.join(', '));
 for(const [pt,max] of Object.entries(VENDORED_SERVED))if(existsSync(resolve(repo,pt))){
  const size=statSync(resolve(repo,pt)).size;
  assert.ok(size<=max,'vendored served asset '+pt+' is pinned at the measured '+max.toLocaleString('en-US')
   +' B and may only fall; measured '+size.toLocaleString('en-US')+' B');
 }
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
