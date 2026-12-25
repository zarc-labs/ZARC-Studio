// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Real renderer capture and diagnostic matrix; requires npm dependencies, local static server
 * (npm start, or ZARC_STUDIO_ORIGIN / ZARC_STUDIO_PORT to reach one on another port), and Playwright
 * Chromium. No GPU or visual acceptance is inferred from execution.
 * Run with ZARC_GPU_PROFILE=software for a forced SwiftShader comparison; default is actual observed renderer. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
// LEAD-045: environment-driven origin, the same knobs and validating throw as tools/browser-smoke.mjs:35-38,
// so a concurrent lane that serves its own worktree on another port drives THIS checkout instead of reading
// a foreign tree as a product defect. The DEFAULT stays the documented loopback origin because
// .github/workflows/automotive-visualization.yml serves 8760 and tests/dev-server-compression.test.mjs:216
// pins that literal; `node tools/serve.mjs 0` prints the port it actually bound.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin(),profile=process.env.ZARC_GPU_PROFILE??'default';
assert.ok(['default','software'].includes(profile),'Unknown GPU profile');
mkdirSync('build/browser',{recursive:true});const output=mkdtempSync('build/browser/visualization-');
const report={schema:'zarc-studio.visualization-diagnostic/1',origin,revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),profile,startedAt:new Date().toISOString(),status:'incomplete',visualReview:'NOT REVIEWED',hardwareQualification:'NOT ASSERTED',checks:[],captures:[],statistics:[],sources:{}};
const errors=[],external=[];let browser,stage='source verification';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 // LEAD-045: name the origin this run actually used in every byte-match assertion, so a collision on a
 // shared port reads as a harness condition rather than as a product defect.
 const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');
 for(const path of ['lab/renderer.mjs','lab/vehicle-geometry.mjs','lab/gltf.mjs','lab/domain.mjs','node_modules/babylonjs/babylon.js','examples/lab-asset.glb','examples/reference-vehicles/ev.glb','examples/reference-vehicles/ice.glb','examples/reference-vehicles/hybrid.glb','examples/reference-vehicles/commercial.glb','examples/reference-vehicles/manifest.json','lab/assets/studio_small_03_1k.hdr','lab/assets/studio_small_03.manifest.json']){
  const served=await fetch(origin+'/'+path);assert.equal(served.status,200,path+' from '+origin);
  const bytes=Buffer.from(await served.arrayBuffer());assert.deepEqual(bytes,readFileSync(path),path+' served by '+origin+' differs from the bytes in this checkout; if another worktree owns that port, re-run against your own with ZARC_STUDIO_PORT');report.sources[path]=sha(bytes);
 }
 stage='browser launch';
 browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--disable-dev-shm-usage',...(profile==='software'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[])]});
 const context=await browser.newContext({viewport:{width:1600,height:1000},reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.href===origin+'/__visualization-test')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><canvas id="viewport" width="1600" height="900" style="width:1600px;height:900px" tabindex="0"></canvas><script src="/node_modules/babylonjs/babylon.js"></script>'});
  if(url.origin===origin||url.protocol==='blob:'||url.protocol==='data:')return route.continue();
  external.push(url.origin);return route.abort();
 });
 stage='mirrored surface pixel culling probe';
 await page.goto(origin+'/__visualization-test');
 const culling=await page.evaluate(async()=>{
  const B=globalThis.BABYLON,{applyMirroredSurface}=await import('/lab/renderer.mjs');
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;document.body.append(canvas);
  const engine=new B.Engine(canvas,false,{preserveDrawingBuffer:true});
  try{
   const scene=new B.Scene(engine);scene.clearColor=new B.Color4(0,0,0,1);
   const camera=new B.FreeCamera('fixture camera',new B.Vector3(0,0,-2),scene);camera.setTarget(B.Vector3.Zero());scene.activeCamera=camera;
   const mesh=new B.Mesh('fixture outward triangle',scene);
   applyMirroredSurface(B,mesh,{positions:[-.8,-.7,0,.8,-.7,0,0,.8,0],normals:[0,0,1,0,0,1,0,0,1],indices:[0,1,2]});
   const material=new B.StandardMaterial('fixture red',scene);material.disableLighting=true;material.emissiveColor=new B.Color3(1,0,0);material.backFaceCulling=true;mesh.material=material;
   await scene.whenReadyAsync();
   const pixel=async()=>{scene.render();return Array.from(await engine.readPixels(Math.floor(engine.getRenderWidth()/2),Math.floor(engine.getRenderHeight()/2),1,1));};
   const front=await pixel();
   camera.position.z=2;camera.setTarget(B.Vector3.Zero());const back=await pixel();
   scene.dispose();return {front,back,orientation:mesh.sideOrientation,clockwise:B.Material.ClockWiseSideOrientation};
  }finally{engine.dispose();canvas.remove();}
 });
 assert.equal(culling.orientation,culling.clockwise,'Mirrored surface winding must be explicitly clockwise');
 assert.ok(culling.front[0]>128&&culling.front[1]<40&&culling.front[2]<40,'Front-facing triangle missing or wrong colour: '+JSON.stringify(culling));
 assert.ok(culling.back[0]<40&&culling.back[1]<40&&culling.back[2]<40,'Back-face culling did not reject reverse view: '+JSON.stringify(culling));
 report.checks.push({id:'mirrored-surface-real-pixel-culling',...culling});
 stage='renderer initialization';
 await page.evaluate(async()=>{
  const {makeRenderer}=await import('/lab/renderer.mjs'),{template}=await import('/lab/domain.mjs');
  globalThis.testTemplate=template;
  globalThis.testRenderer=await makeRenderer(document.querySelector('canvas'),()=>{},()=>{},{authoredGeometry:true});
  testRenderer.setReducedMotion(true);testRenderer.setIdleRendering(false);testRenderer.setFlows(false);
 });
 for(const kind of ['EV','ICE','Hybrid','Commercial']){
  stage=`${kind}: geometry initialization`;
  await page.evaluate(kind=>{
   const r=testRenderer;r.sync(testTemplate(kind,'zonal'),'ecu-0');r.setView('solid');r.setCamera('engineering');r.setLighting('softbox');r.quality('cinematic');
  },kind);
  await page.waitForFunction(()=>testRenderer.stats().detail==='high');
  stage=`${kind}: controls`;
  const controls=await page.evaluate(()=>{
   const r=testRenderer,views=['xray','solid','wireframe','transparent','exploded','isolated','network','power','allocation','services'],cameras=['engineering','chase','cockpit','interior','top','side','front','rear','low-front'];
   for(const v of views)r.setView(v);r.setView('solid');
   for(const c of cameras)r.setCamera(c);r.setCamera('interior');r.setWalkthrough(true);const start=r.viewpoint();for(const action of ['forward','back','left','right','up','down','yawLeft','yawRight','pitchUp','pitchDown'])r.walk(action,.1);const end=r.viewpoint();if(start.radius!==end.radius)throw Error('Walkthrough changed radius');r.setWalkthrough(false);r.setCamera('engineering');
   for(const l of ['engineering','night','softbox'])r.setLighting(l);
   for(const group of r.groups())r.setGroup(group);r.setGroup('');
   for(const p of r.geometryInventory()){r.setComponent(p.id);r.setComponent(p.id,true);if(r.componentSelection().id!==p.id)throw Error('Component identity lost');}r.setComponent('');
   for(const axis of ['x','y','z','off'])r.setSection(axis,0);
   r.setExposure(.5);r.setExposure(2);r.setExposure(1.25);
   r.setProjection('orthographic');const v=r.viewpoint();r.setProjection('perspective');r.restoreViewpoint(v);
   if(r.viewpoint().projection!=='orthographic')throw Error('Projection restore failed');r.setProjection('perspective');
   r.setSelection(['ecu-0']);r.focusEcu('ecu-0');r.setSelection([]);r.setCamera('engineering');
   const ao=r.setAmbientOcclusion(true);r.setAmbientOcclusion(false);let hdr;try{hdr=r.setEnvironment('hdr');r.setEnvironment('ldr');}catch(e){hdr=String(e);}
   return {views,cameras,components:r.geometryInventory().length,groups:r.groups(),ao,hdr};
  });
  report.checks.push({kind,controls,status:'completed without exception; appearance not reviewed'});
  for(const [mode,detail] of [['battery','low'],['high','standard'],['cinematic','high']]){
   stage=`${kind}: quality ${mode}`;
   await page.evaluate(mode=>testRenderer.quality(mode),mode);
   await page.waitForFunction(detail=>testRenderer.stats().detail===detail,detail);
   const before=await page.evaluate(()=>testRenderer.stats());await page.waitForTimeout(3000);
   const after=await page.evaluate(()=>testRenderer.stats());
   assert.ok(after.renderedFrames>before.renderedFrames,'No new rendered frames');
   report.statistics.push({kind,mode,detail,framesDuringInterval:after.renderedFrames-before.renderedFrames,stats:after});
  }
  for(const width of [1920,2560,3840]){
   stage=`${kind}: image ${width}`;
   const data=await page.evaluate(width=>testRenderer.captureImage(width),width);
   assert.match(data,/^data:image\/png;base64,/);const bytes=Buffer.from(data.split(',')[1],'base64');
   assert.equal(bytes.readUInt32BE(16),width);assert.equal(bytes.readUInt32BE(20),width*9/16);
   const file=kind+'-'+width+'.png';writeFileSync(join(output,file),bytes);
   report.captures.push({kind,width,height:width*9/16,file,bytes:bytes.length,sha256:sha(bytes),review:'NOT REVIEWED'});
  }
 }
 stage='photographic environment';
 const photo=await page.evaluate(async()=>{const r=testRenderer;try{const provenance=await r.loadBundledEnvironment();return {status:'loaded',provenance};}catch(e){return {status:'not loaded',reason:String(e)};}});
 if(photo.status==='loaded')assert.equal(photo.provenance.sha256,report.sources['lab/assets/studio_small_03_1k.hdr']);report.checks.push({photographicEnvironment:photo});
 if(photo.status==='loaded'){
  const data=await page.evaluate(()=>testRenderer.captureImage(1920)),bytes=Buffer.from(data.split(',')[1],'base64'),file='photographic-commercial-1920.png';
  assert.equal(bytes.readUInt32BE(16),1920);assert.equal(bytes.readUInt32BE(20),1080);writeFileSync(join(output,file),bytes);report.captures.push({kind:'Commercial',environment:'bundled-studio',width:1920,height:1080,file,bytes:bytes.length,sha256:sha(bytes),review:'NOT REVIEWED'});
  await page.evaluate(()=>testRenderer.setEnvironment('ldr'));
 }
 stage='WebGPU probe';
 report.webGPU=await page.evaluate(()=>testRenderer.probeWebGPU());
 // Record actual render buffer into a local browser encoder, then decode its metadata.
 // Capture 1080p, 1440p and 4K briefly; unsupported combinations are explicit failures.
 report.video=[];
 for(const width of [1920,2560,3840]){
  stage=`video ${width}: capture`;
  const budgetMs=width===3840&&process.env.ZARC_GPU_PROFILE==='software'?90000:30000;
  const video=await page.evaluate(async ({width,budgetMs})=>{
   const r=testRenderer,canvas=document.querySelector('canvas'),size=r.beginVideo(width);
   let stream,recorder,capture;
   try{
    capture=r.openVideoCapture();stream=capture.stream;recorder=new MediaRecorder(stream,{videoBitsPerSecond:size.bitrate});const chunks=[];
    const recorded=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onerror=()=>reject(Error('Encoder failed'));recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType}));});
    // Require observed rendering, not merely a wall-clock sleep. Software rendering can
    // deliver fewer than two frames in the original 1.5 s sample window.
    const started=performance.now(),firstFrame=r.stats().renderedFrames,deadline=started+budgetMs;
    recorder.start(250);
    while(true){
     if(capture.error)throw capture.error;
     if(recorder.state!=='recording')throw Error('Encoder stopped before frame sample completed');
     const now=performance.now(),enough=now-started>=1500&&r.stats().renderedFrames-firstFrame>=3&&capture.frames>=3;
     if(enough&&(chunks.length||now>=deadline))break;
     if(now>=deadline)throw Error('Insufficient rendered frames for video sample at '+width+' after '+budgetMs+' ms: rendered='+
      (r.stats().renderedFrames-firstFrame)+', captured='+capture.frames+', chunks='+chunks.length);
     await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(capture.error)throw capture.error;
    const capturedFrames=capture.frames;
    const observedFrames=r.stats().renderedFrames-firstFrame,recordingElapsedMs=Math.round(performance.now()-started);
    recorder.stop();const blob=await recorded;if(!blob.size)throw Error('Encoder returned no bytes at '+width+' after '+observedFrames+' rendered frames');
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
    return {requested:size,mimeType:blob.type,bytes:blob.size,observedFrames,capturedFrames,recordingElapsedMs,data};
   }finally{if(recorder?.state==='recording')recorder.stop();for(const track of stream?.getTracks()??[])track.stop();r.endVideo();}
  },{width,budgetMs});
  // Preserve the actual encoded bytes even when metadata decode subsequently fails.
  const data=video.data,bytes=Buffer.from(data.split(',')[1],'base64'),file='cinematic-'+width+'.'+(video.mimeType.includes('mp4')?'mp4':'webm');
  assert.equal(bytes.length,video.bytes);assert.ok(bytes.length>0);writeFileSync(join(output,file),bytes);
  delete video.data;const entry={...video,file,sha256:sha(bytes),decode:'NOT COMPLETED',review:'NOT REVIEWED'};report.video.push(entry);
  stage=`video ${width}: decode`;
  try{
   const dimensions=await page.evaluate(async data=>{
    const blob=await (await fetch(data)).blob(),url=URL.createObjectURL(blob),player=document.createElement('video');player.muted=true;
    try{await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Video metadata timeout')),10000);player.onloadedmetadata=()=>{clearTimeout(timeout);resolve();};player.onerror=()=>{clearTimeout(timeout);reject(Error('Video decode failed'));};player.src=url;});
     return {encodedWidth:player.videoWidth,encodedHeight:player.videoHeight};
    }finally{player.removeAttribute('src');player.load();URL.revokeObjectURL(url);}
   },data);
   Object.assign(entry,dimensions);
   assert.equal(entry.encodedWidth,width);assert.equal(entry.encodedHeight,width*9/16);
   entry.decode='PASS';
  }catch(e){entry.decode='FAIL';entry.decodeError=String(e);throw e;}
 }
 stage='asset loading and recovery';
 const asset=await page.evaluate(async()=>{
  const r=testRenderer,bytes=await (await fetch('/examples/lab-asset.glb')).arrayBuffer(),file=new File([bytes],'fixture.glb'),stages=[];
  const result=await r.loadAsset(file,{onProgress:(stage,fraction)=>stages.push({stage,fraction})});
  if(!result.sha256||r.stats().asset===null)throw Error('Asset not admitted');
  let rejected=false;try{await r.loadAsset(new File(['not a glTF document'],'bad.glb'));}catch{rejected=true;}
  if(!rejected||r.stats().asset!==null)throw Error('Asset failure did not restore fallback');
  const controller=new AbortController();controller.abort();let cancelled=false;
  try{await r.loadAsset(file,{signal:controller.signal});}catch(e){cancelled=e.name==='AbortError';}
  if(!cancelled||r.stats().asset!==null)throw Error('Asset cancellation did not restore fallback');
  r.clearAsset();const reference=[];for(const kind of ['ev','ice','hybrid','commercial']){const file=new File([await (await fetch('/examples/reference-vehicles/'+kind+'.glb')).arrayBuffer()],kind+'.glb');const loaded=await r.loadAsset(file);reference.push({kind,sha256:loaded.sha256,triangles:loaded.triangles});r.clearAsset();}return {result,stages,rejected,cancelled,reference};
 });
 assert.equal(asset.result.sha256,report.sources['examples/lab-asset.glb']);for(const item of asset.reference)assert.equal(item.sha256,report.sources['examples/reference-vehicles/'+item.kind+'.glb']);report.checks.push({asset,status:'passed'});
 stage='renderer disposal and final assertions';
 await page.evaluate(()=>testRenderer.dispose());
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.status='executed; independent visual review required';
} catch(e){report.error=String(e);report.failedStage=stage;console.error(`Visualization diagnostic failed at ${stage}:`,e);process.exitCode=1;}
finally{report.finishedAt=new Date().toISOString();report.pageErrors=errors;report.externalRequests=external;writeFileSync(join(output,'report.json'),JSON.stringify(report,null,2));await browser?.close();console.log(output);}
