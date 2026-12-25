// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* S2-006 dev-server compression gate.

   Fails closed on the three claims the row is about:
   (a) the compressed transfer is smaller than the uncompressed one,
   (b) Content-Encoding appears only when the client offered it,
   (c) the compressed bytes decompress to exactly the identity bytes.
   It also pins the traversal refusal, the Content-Type of every served
   extension class, the compressed first-load census against the row's 3 MB
   acceptance, and the "the plain Python server does not compress" baseline
   that gives this gate its teeth.

   Measurement method note, because it is the trap in this row: node's global
   fetch transparently decompresses Content-Encoding responses and adds an
   Accept-Encoding offer of its own, so it reports a compressed download as its
   full on-disk length. Everything here goes through rawGet(), which reads the
   socket bytes before decoding.

   Fail-before: run with ZARC_S2006_SERVER=python to point the same assertions at
   the documented `npm start` server (python -m http.server). The compression
   assertions then fail, which is the defect this commit closes. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,existsSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync,brotliDecompressSync} from 'node:zlib';
import {negotiateEncoding,contentTypeFor,isCompressible,safeJoin} from '../tools/serve.mjs';
import {rawGet,runCensus} from '../tools/first-load-census.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const python=process.platform==='win32'?'python':'python3';
const FLAVOUR=process.env.ZARC_S2006_SERVER??'node';

function freePort(){
 return new Promise((solve,reject)=>{const probe=net.createServer();probe.on('error',reject);
  probe.listen(0,'127.0.0.1',()=>{const {port}=probe.address();probe.close(()=>solve(port))});});
}
function spawnServer(flavour,port){
 const spec=flavour==='python'
  ?{command:python,args:['-m','http.server',String(port),'--bind','127.0.0.1'],cwd:ROOT}
  :{command:process.execPath,args:[join(ROOT,'tools','serve.mjs'),String(port),'--quiet'],cwd:ROOT};
 return spawn(spec.command,spec.args,{cwd:spec.cwd,stdio:'ignore',windowsHide:true});
}
async function waitFor(origin,child,tries=80){
 for(let attempt=0;attempt<tries;attempt+=1){
  try{const response=await rawGet(origin,'/index.html','');if(response.status<500)return;}catch{}
  if(child.exitCode!==null)throw new Error('server exited early with '+child.exitCode);
  await new Promise(done=>setTimeout(done,200));
 }
 throw new Error('server at '+origin+' never answered');
}
async function withServer(run){
 const port=await freePort();const origin='http://127.0.0.1:'+port;
 const child=spawnServer(FLAVOUR,port);
 try{await waitFor(origin,child);return await run(origin);}finally{child.kill();await new Promise(done=>setTimeout(done,200));}
}

test('encoding negotiation is opt-in and never invents an offer',()=>{
 assert.equal(negotiateEncoding(undefined),'','a client that names no encoding must get identity');
 assert.equal(negotiateEncoding(''),'');
 assert.equal(negotiateEncoding('identity'),'');
 assert.equal(negotiateEncoding('gzip'),'gzip');
 assert.equal(negotiateEncoding('br'),'br');
 assert.equal(negotiateEncoding('gzip, deflate, br'),'br','brotli is preferred when offered');
 assert.equal(negotiateEncoding('gzip;q=1.0, br'),'br');
 assert.equal(negotiateEncoding('compress'),'','unsupported token is not silently gziped');
 assert.equal(negotiateEncoding('gzip','off'),'','--compression off overrides the offer');
 assert.equal(negotiateEncoding('','gzip'),'','a forced encoding is still negotiation: no offer, no gzip');
 assert.equal(negotiateEncoding('gzip','gzip'),'gzip','--compression gzip serves gzip to a client that offered it');
 assert.equal(negotiateEncoding('br','gzip'),'','a br-only client is never handed gzip');
});

test('content types stay correct for every served extension class',()=>{
 assert.match(contentTypeFor('index.html'),/^text\/html/);
 assert.match(contentTypeFor('studio/app.mjs'),/^text\/javascript/);
 assert.match(contentTypeFor('lab/diagram-animation.js'),/^text\/javascript/);
 assert.match(contentTypeFor('studio/style.css'),/^text\/css/);
 assert.match(contentTypeFor('package.json'),/^application\/json/);
 assert.equal(contentTypeFor('scene/bike.glb'),'model/gltf-binary');
 assert.equal(contentTypeFor('archive/bundle.zip'),'application/octet-stream');
 assert.equal(isCompressible('studio/app.mjs'),true);
 assert.equal(isCompressible('archive/bundle.zip'),false,'a binary asset is not recompressed');
 assert.equal(isCompressible('node_modules/babylonjs/babylon.js'),true);
});

test('path traversal is refused by construction, not by a filter list',()=>{
 const root=resolve(ROOT,'tools');
 assert.deepEqual(safeJoin(root,'/../secrets.txt').error,'path-traversal');
 assert.deepEqual(safeJoin(root,'/%2e%2e/%2e%2e/windows/win.ini').error,'path-traversal');
 assert.deepEqual(safeJoin(root,'/..\\..\\package.json').error,'path-traversal');
 assert.deepEqual(safeJoin(root,'C:/windows/win.ini').error,'absolute-path-in-url');
 assert.ok(['absolute-path-in-url','rejected-character-in-segment'].includes(safeJoin(root,'/C:/windows/win.ini').error));
 assert.deepEqual(safeJoin(root,'/a%00b').error,'nul-in-path');
 assert.deepEqual(safeJoin(root,'/%zz').error,'bad-percent-encoding');
 assert.equal(safeJoin(root,'/serve.mjs').target,resolve(root,'serve.mjs'));
 assert.equal(safeJoin(root,'/de-startup-benchmark.mjs').target,resolve(root,'de-startup-benchmark.mjs'));
});

test('a served tree outside the root stays unreachable over the socket',async()=>{
 const parent=mkdtempSync(join(tmpdir(),'studio-serve-'));
 const root=join(parent,'public');
 writeFileSync(join(parent,'secret.txt'),'DO-NOT-SERVE\n','utf8');
 const {mkdirSync}=await import('node:fs');
 mkdirSync(root,{recursive:true});
 writeFileSync(join(root,'page.html'),'<html><body>ok</body></html>\n','utf8');
 const port=await freePort();const origin='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,[join(ROOT,'tools','serve.mjs'),String(port),'--quiet','--root',root],{cwd:ROOT,stdio:'ignore',windowsHide:true});
 try{
  await waitFor(origin,child);
  for(const path of ['/../secret.txt','/%2e%2e/secret.txt','/..%2fsecret.txt']){
   const response=await rawGet(origin,path,'');
   assert.ok(response.status>=400,'refused '+path+' with '+response.status);
   assert.ok(!response.body.includes(Buffer.from('DO-NOT-SERVE')),path+' leaked the parent directory');
  }
  const served=await rawGet(origin,'/page.html','');
  assert.equal(served.status,200);
  assert.match(served.body.toString('utf8'),/ok/);
 }finally{child.kill();await new Promise(done=>setTimeout(done,200));rmSync(parent,{recursive:true,force:true});}
});

test('identity requests carry no Content-Encoding and match the bytes on disk',async()=>{
 await withServer(async origin=>{
  for(const path of ['/index.html','/studio/app.mjs','/studio/i18n-catalogs.mjs','/lab/renderer.mjs']){
   const response=await rawGet(origin,path,'');
   assert.equal(response.status,200,path);
   assert.equal(response.encoding,'','the plain request must not be compressed: '+path);
   const disk=readFileSync(join(ROOT,...path.split('/').filter(Boolean)));
   assert.equal(response.wireBytes,disk.length,path+' transfer must equal the on-disk length');
   assert.deepEqual(response.raw,disk,path+' wire bytes differ from disk');
  }
 });
});

test('an offered encoding is honoured, shrinks the transfer, and round-trips byte for byte',async()=>{
 await withServer(async origin=>{
  const targets=['/index.html','/studio/i18n-catalogs.mjs','/studio/app.mjs','/lab/renderer.mjs','/studio/style.css'];
  const engine=join(ROOT,'node_modules','babylonjs','babylon.js');
  if(existsSync(engine))targets.push('/node_modules/babylonjs/babylon.js');
  for(const path of targets){
   const identity=await rawGet(origin,path,'');
   assert.equal(identity.status,200,path);
   const gz=await rawGet(origin,path,'gzip');
   assert.equal(gz.status,200,path);
   assert.equal(gz.encoding,'gzip',path+' must answer the gzip offer with Content-Encoding: gzip');
   assert.ok(gz.wireBytes<identity.wireBytes,path+' gzip transfer '+gz.wireBytes+' is not smaller than identity '+identity.wireBytes);
   assert.deepEqual(gunzipSync(gz.raw),identity.body,path+' decompressed gzip wire bytes differ from the identity bytes');
   const br=await rawGet(origin,path,'gzip, deflate, br');
   if(br.encoding==='br'){
    assert.deepEqual(brotliDecompressSync(br.raw),identity.body,path+' decompressed brotli wire bytes differ from the identity bytes');
    assert.ok(br.wireBytes<=gz.wireBytes,path+' brotli should not be larger than gzip for a text body');
   }
  }
 });
});

test('the server prints and headers the compression state it served',async()=>{
 await withServer(async origin=>{
  const plain=await rawGet(origin,'/index.html','');
  const gz=await rawGet(origin,'/index.html','gzip');
  assert.equal(gz.status,200);
  if(gz.headers['x-zarc-dev-compression']){
   assert.equal(plain.headers['x-zarc-dev-compression'],'identity','the state header must name identity when nothing was compressed');
   assert.equal(gz.headers['x-zarc-dev-compression'],'gzip','the state header must name the encoding actually served');
   assert.equal(gz.headers['x-zarc-dev-server'],'tools/serve.mjs');
  }
  assert.equal(gz.headers.vary,'Accept-Encoding','a negotiated body must be varied, or a cache serves the wrong one');
 });
});

test('conditional repeat against the same representation answers 304 with no body',async()=>{
 await withServer(async origin=>{
  const first=await rawGet(origin,'/index.html','gzip');
  assert.equal(first.status,200);
  const tag=first.headers.etag;
  if(!tag)throw new Error('the dev server published no ETag, so a reload cannot be made conditional');
  const repeat=await rawGet(origin,'/index.html','gzip',{'If-None-Match':tag});
  assert.equal(repeat.status,304,'a conditional repeat must answer 304, got '+repeat.status);
  assert.equal(repeat.wireBytes,0,'a 304 must carry no body');
  assert.equal(repeat.headers.etag,tag);
 });
});

test('first-load census: gzip over the served graph fits the 3 MB acceptance the row asks for',async()=>{
 await withServer(async origin=>{
  const identity=await runCensus({origin});
  const gzip=await runCensus({origin,acceptEncoding:'gzip'});
  assert.ok(identity.encodingCounts.identity===identity.served,'an un-negotiated census must be all identity: '+JSON.stringify(identity.encodingCounts));
  assert.ok(gzip.compressedTransfers>0,'the compressed census carried no Content-Encoding at all');
  assert.ok(gzip.transferBytes<identity.transferBytes,'compressed total '+gzip.transferBytes+' must be below identity total '+identity.transferBytes);
  assert.equal(gzip.requests,identity.requests,'compression must not change which resources the graph needs');
  assert.equal(gzip.decodedBytes,identity.decodedBytes,'the compressed graph must decode to the same bytes as the identity graph');
  // The row's acceptance figure: measured first-load transfer <= 3 MB with gzip enabled.
  assert.ok(gzip.transferBytes<=3_000_000,'measured gzip first load is '+gzip.transferBytes+' B, over the 3,000,000 B acceptance; re-measure with node tools/first-load-census.mjs');
  const saved=(100-100*gzip.transferBytes/identity.transferBytes).toFixed(1);
  process.stdout.write('S2-006 census ['+FLAVOUR+'] '+identity.requests+' GETs: identity '+identity.transferBytes+' B, gzip '+gzip.transferBytes+' B ('+saved+'% less)\n');
 });
});

/* PRD-263 second half: the browser smoke only ASSERTS Content-Encoding when the
   server it is talking to carries the `X-ZARC-Dev-Server` marker. Started against
   `python -m http.server` the probe still runs but records `identity` for every
   source and the assertion never fires, which is how a 10 MB uncompressed first
   load stayed green. This guard is a source-level pin on the leg that runs the
   smoke (`.github/workflows/lab-browser.yml` → tools/qa-browser-controls.mjs →
   tools/browser-smoke.mjs); it does not start a server and does not depend on
   ZARC_S2006_SERVER. */
test('the browser leg serves its first load through the negotiating server',()=>{
 const workflow=readFileSync(join(ROOT,'.github','workflows','lab-browser.yml'),'utf8');
 const serveLine=workflow.split(/\r?\n/).map(line=>line.trim()).filter(line=>!line.startsWith('#')).filter(line=>/http\.server|tools\/serve\.mjs/.test(line));
 assert.ok(serveLine.length>0,'lab-browser.yml starts no static server at all; the browser gates cannot reach the app');
 assert.ok(serveLine.some(line=>/node\s+\S*tools\/serve\.mjs\s+8760/.test(line)),
  'the browser leg must start tools/serve.mjs on 8760, or the smoke\'s Content-Encoding assertion stays dormant: '+JSON.stringify(serveLine));
 assert.ok(!serveLine.some(line=>/-m\s+http\.server/.test(line)),
  'the browser leg must not also start python -m http.server on the same port: '+JSON.stringify(serveLine));
 assert.ok(serveLine.some(line=>/--bind\s+127\.0\.0\.1/.test(line)||/serve\.mjs\s+8760/.test(line)),
  'the leg must stay on the loopback interface');
 const smoke=readFileSync(join(ROOT,'tools','browser-smoke.mjs'),'utf8');
 assert.match(smoke,/x-zarc-dev-server/i,'the smoke must read the dev-server marker');
 assert.match(smoke,/content-encoding/i,'the smoke must read Content-Encoding');
 assert.match(smoke,/report\.compression/,'the smoke must record the compression state in its report');
});

/* LEAD-045. Measured in the wave-6 studio.browser lane and re-read at this tip: a browser instrument
   that binds one port cannot run concurrently with itself, and the collision looks like a product
   defect. The original citation (tools/browser-smoke.mjs:28 pinning origin=http://127.0.0.1:8760) is
   STALE at this tip: that pin moved to tools/browser-smoke.mjs:35-38 and is now environment-driven
   (ZARC_STUDIO_ORIGIN, or ZARC_STUDIO_PORT for the loopback origin, with a validating throw that names
   the knob and the documented http://127.0.0.1:8760 default), the same shape tools/accessibility-browser.mjs:15-18
   and tools/r3b-demo-browser-verification.mjs:34 use, and — as of wave 9 — the same shape
   tools/replay-browser-smoke.mjs, tools/visualization-qualification.mjs, tools/wp09-asset-worker-browser.mjs,
   tools/wp09-browser-benchmark.mjs, tools/wp09-virtual-browser.mjs and tools/wp09-windowed-browser.mjs use.
   The census that keeps all nine honest is
   tests/graphics-runtime-engine.test.mjs ('the browser instruments take their origin from the environment…').
   This lane owns tests/** and nothing there binds a fixed port today — every server in tests/ reserves
   via listen(0,'127.0.0.1') and tests/native-shell-harness.mjs even publishes freePort() — but nothing
   kept it that way, and one fixed bind inside the suite reproduces the same false failure for every lane
   the campaign runs in parallel. This pins the rule for the paths this lane owns. tools/** bind calls are
   reported CROSS-LANE: no gate here forbids a fixed .listen() port under tools/, because tools/serve.mjs
   and tools/demo-shell-server.mjs take a documented fixed port by design.
   The check is on bind calls only; a package.json start script quoted as fixture data (e.g.
   tests/graphics-runtime-engine.test.mjs:98) is not a bind and must stay legal. */
const partial=(file)=>file.slice(ROOT.length+1).split("\\").join('/');
test('no instrument under tests binds a fixed TCP port',()=>{
 const dir=join(ROOT,'tests');
 const files=[];
 const walk=(d)=>{for(const entry of readdirSync(d,{withFileTypes:true})){
   const p=join(d,entry.name);
   if(entry.isDirectory())walk(p);
   else if(/\.(mjs|py)$/.test(entry.name))files.push(p);
 }};
 walk(dir);
 assert.ok(files.length>=100,'expected the instruments under tests/, found '+files.length);
 const offenders=[];
 for(const file of files){
  const text=readFileSync(file,'utf8');
  for(const m of text.matchAll(/\.listen\(\s*(\d+)/g)) if(m[1]!=='0') offenders.push(partial(file)+': .listen('+m[1]+')');
  for(const m of text.matchAll(/\.bind\(\s*(\d{4,5})\b/g)) offenders.push(partial(file)+': .bind('+m[1]+')');
 }
 assert.deepEqual(offenders,[],'fixed-port binds make a concurrent run a false failure, not a product signal: '+offenders.join(', '));
});

