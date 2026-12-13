/* Real renderer capture and diagnostic matrix; requires npm dependencies, local static server
 * (npm start), and Playwright Chromium. No GPU or visual acceptance is inferred from execution.
 * Run with ZARC_GPU_PROFILE=software for a forced SwiftShader comparison; default is actual observed renderer. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:8760',profile=process.env.ZARC_GPU_PROFILE??'default';
assert.ok(['default','software'].includes(profile),'Unknown GPU profile');
mkdirSync('build/browser',{recursive:true});const output=mkdtempSync('build/browser/visualization-');
const report={schema:'zarc-studio.visualization-diagnostic/1',revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),profile,startedAt:new Date().toISOString(),status:'incomplete',visualReview:'NOT REVIEWED',hardwareQualification:'NOT ASSERTED',checks:[],captures:[],statistics:[],sources:{}};
const errors=[],external=[];let browser;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 for(const path of ['lab/renderer.mjs','lab/vehicle-geometry.mjs','lab/gltf.mjs','lab/domain.mjs','node_modules/babylonjs/babylon.js','examples/lab-asset.glb']){
  const served=await fetch(origin+'/'+path);assert.equal(served.status,200,path);
  const bytes=Buffer.from(await served.arrayBuffer());assert.deepEqual(bytes,readFileSync(path),path);report.sources[path]=sha(bytes);
 }
 browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--disable-dev-shm-usage',...(profile==='software'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[])]});
 const context=await browser.newContext({viewport:{width:1600,height:1000},reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.href===origin+'/__visualization-test')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><canvas id="viewport" width="1600" height="900" style="width:1600px;height:900px" tabindex="0"></canvas><script src="/node_modules/babylonjs/babylon.js"></script>'});
  if(url.origin===origin||url.protocol==='blob:'||url.protocol==='data:')return route.continue();
  external.push(url.origin);return route.abort();
 });
 await page.goto(origin+'/__visualization-test');
 await page.evaluate(async()=>{
  const {makeRenderer}=await import('/lab/renderer.mjs'),{template}=await import('/lab/domain.mjs');
  globalThis.testTemplate=template;
  globalThis.testRenderer=await makeRenderer(document.querySelector('canvas'),()=>{},()=>{},{authoredGeometry:true});
  testRenderer.setReducedMotion(true);testRenderer.setIdleRendering(false);testRenderer.setFlows(false);
 });
 for(const kind of ['EV','ICE','Hybrid','Commercial']){
  await page.evaluate(kind=>{
   const r=testRenderer;r.sync(testTemplate(kind,'zonal'),'ecu-0');r.setView('solid');r.setCamera('engineering');r.setLighting('softbox');r.quality('cinematic');
  },kind);
  await page.waitForFunction(()=>testRenderer.stats().detail==='high');
  const controls=await page.evaluate(()=>{
   const r=testRenderer,views=['xray','solid','wireframe','exploded','isolated','network','power','allocation','services'],cameras=['engineering','chase','cockpit','top','side','front','rear','low-front'];
   for(const v of views)r.setView(v);r.setView('solid');
   for(const c of cameras)r.setCamera(c);r.setCamera('engineering');
   for(const l of ['engineering','night','softbox'])r.setLighting(l);
   for(const group of r.groups())r.setGroup(group);r.setGroup('');
   for(const p of r.geometryInventory()){r.setComponent(p.id);r.setComponent(p.id,true);if(r.componentSelection().id!==p.id)throw Error('Component identity lost');}r.setComponent('');
   for(const axis of ['x','y','z','off'])r.setSection(axis,0);
   r.setExposure(.5);r.setExposure(2);r.setExposure(1.25);
   r.setProjection('orthographic');const v=r.viewpoint();r.setProjection('perspective');r.restoreViewpoint(v);
   if(r.viewpoint().projection!=='orthographic')throw Error('Projection restore failed');r.setProjection('perspective');
   r.setSelection(['ecu-0']);r.focusEcu('ecu-0');r.setSelection([]);r.setCamera('engineering');
   return {views,cameras,components:r.geometryInventory().length,groups:r.groups()};
  });
  report.checks.push({kind,controls,status:'completed without exception; appearance not reviewed'});
  for(const [mode,detail] of [['battery','low'],['high','standard'],['cinematic','high']]){
   await page.evaluate(mode=>testRenderer.quality(mode),mode);
   await page.waitForFunction(detail=>testRenderer.stats().detail===detail,detail);
   const before=await page.evaluate(()=>testRenderer.stats());await page.waitForTimeout(3000);
   const after=await page.evaluate(()=>testRenderer.stats());
   assert.ok(after.renderedFrames>before.renderedFrames,'No new rendered frames');
   report.statistics.push({kind,mode,detail,framesDuringInterval:after.renderedFrames-before.renderedFrames,stats:after});
  }
  for(const width of [1920,2560,3840]){
   const data=await page.evaluate(width=>testRenderer.captureImage(width),width);
   assert.match(data,/^data:image\/png;base64,/);const bytes=Buffer.from(data.split(',')[1],'base64');
   assert.equal(bytes.readUInt32BE(16),width);assert.equal(bytes.readUInt32BE(20),width*9/16);
   const file=kind+'-'+width+'.png';writeFileSync(join(output,file),bytes);
   report.captures.push({kind,width,height:width*9/16,file,bytes:bytes.length,sha256:sha(bytes),review:'NOT REVIEWED'});
  }
 }
 const asset=await page.evaluate(async()=>{
  const r=testRenderer,bytes=await (await fetch('/examples/lab-asset.glb')).arrayBuffer(),file=new File([bytes],'fixture.glb'),stages=[];
  const result=await r.loadAsset(file,{onProgress:(stage,fraction)=>stages.push({stage,fraction})});
  if(!result.sha256||r.stats().asset===null)throw Error('Asset not admitted');
  let rejected=false;try{await r.loadAsset(new File(['not a glTF document'],'bad.glb'));}catch{rejected=true;}
  if(!rejected||r.stats().asset!==null)throw Error('Asset failure did not restore fallback');
  const controller=new AbortController();controller.abort();let cancelled=false;
  try{await r.loadAsset(file,{signal:controller.signal});}catch(e){cancelled=e.name==='AbortError';}
  if(!cancelled||r.stats().asset!==null)throw Error('Asset cancellation did not restore fallback');
  r.clearAsset();return {result,stages,rejected,cancelled};
 });
 assert.equal(asset.result.sha256,report.sources['examples/lab-asset.glb']);report.checks.push({asset,status:'passed'});
 await page.evaluate(()=>testRenderer.dispose());
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.status='executed; independent visual review required';
} catch(e){report.error=String(e);process.exitCode=1;}
finally{report.finishedAt=new Date().toISOString();report.pageErrors=errors;report.externalRequests=external;writeFileSync(join(output,'report.json'),JSON.stringify(report,null,2));await browser?.close();console.log(output);}
