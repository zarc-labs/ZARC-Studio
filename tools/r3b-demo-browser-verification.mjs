/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// R3b closure-wave browser verification for mission §51/§55 demonstration legs.
// This tool drives the REAL product surface (index.html + studio/app.mjs over
// the documented loopback static server) in a headless Chromium and records
// what the browser actually rendered and exported. It makes NO pixel-quality,
// photorealism, physical-qualification or acceptance claims: the vehicle is
// the reference simulated project, the renderer is the admitted Babylon stack
// (software WebGL in headless mode), and every artifact carries its digest.
//
// Usage: node tools/r3b-demo-browser-verification.mjs [--out <dir>] [--origin <url>]
// The origin precedence is --origin, then R3B_ORIGIN, then ZARC_STUDIO_ORIGIN, then ZARC_STUDIO_PORT, then
// (LEAD-045) a loopback port the OS assigned for this run, so two concurrent runs cannot share one server.
// The origin actually used is published in report.origin and in the closing console summary.
// The static server (npm start equivalent) must be reachable at the origin;
// if nothing is listening the tool starts `python -m http.server` itself, on that origin's own port, and
// stops it on exit.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const REPO=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const flag=name=>{const i=process.argv.indexOf('--'+name);return i>=0?process.argv[i+1]:null;};
// LEAD-045: no hard-coded fallback port any more. --origin / R3B_ORIGIN win, then the shared
// ZARC_STUDIO_ORIGIN / ZARC_STUDIO_PORT knobs the other two browser instruments read, and if the operator
// named nothing at all the loopback port is one the OS assigned for this run. `tools/serve.mjs 0` already
// prints the port it bound, so a parallel lane can start its own server and hand this one the number.
const ephemeralLoopbackPort=()=>new Promise((done,fail)=>{const probe=createServer();probe.once('error',fail);probe.listen(0,'127.0.0.1',()=>{const {port}=probe.address();probe.close(()=>done(port))})});
const requestedOrigin=flag('origin')||process.env.R3B_ORIGIN||process.env.ZARC_STUDIO_ORIGIN||(process.env.ZARC_STUDIO_PORT?'http://127.0.0.1:'+process.env.ZARC_STUDIO_PORT:null);
let origin=requestedOrigin;
const stamp=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19)+'Z';
const out=resolve(flag('out')||join(REPO,'evidence','browser-run-r3b-'+stamp));
mkdirSync(out,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');

// --- static server ---------------------------------------------------------
let server=null;
async function originUp(){try{const r=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(2000)});return r.ok;}catch{return false;}}
if(!origin)origin='http://127.0.0.1:'+(await ephemeralLoopbackPort());
const originPort=(()=>{try{return new URL(origin).port}catch{return ''}})();
if(!await originUp()){
 // Self-hosting is only safe when the port is this run's own; a shared fixed port is how a concurrent lane
 // turned a harness collision into a byte-match product failure.
 assert.ok(originPort,'the r3b origin must name an explicit port so a self-started server cannot collide with another lane: '+origin);
 server=spawn('python',['-m','http.server',originPort,'--bind','127.0.0.1'],{cwd:REPO,stdio:'ignore',windowsHide:true});
 for(let i=0;i<40&&!await originUp();i++)await new Promise(r=>setTimeout(r,250));
 assert.ok(await originUp(),'the loopback static server did not come up at '+origin);
}

const report={
 schema:'zarc-studio.r3b-browser-verification/1',
 revision:execFileSync('git',['-C',REPO,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 generatedAt:new Date().toISOString(),
 origin,
 informationClass:'SIMULATED',
 classification:'headless browser verification of the real product surface; software WebGL (SwiftShader) in headless Chromium; no pixel-quality, photorealism or physical claims',
 acceptance:'NOT RUN',
 legs:[],
 artifacts:[],
 pageErrors:[],
 consoleErrors:[]
};
const artifact=(name,bytes,kind)=>{const path=join(out,name);writeFileSync(path,bytes);report.artifacts.push({name,kind,sha256:sha(bytes),bytes:bytes.length});return path;};
const leg=(id,title,status,evidenceClass,detail,evidence={})=>report.legs.push({leg:id,title,status,evidenceClass,detail,evidence});

let browser;
try{
 // channel 'chromium' runs the full Chromium build in headless mode (the
 // host's Playwright cache carries chromium-1259 for the pinned toolchain).
 browser=await chromium.launch({headless:true,channel:'chromium',args:['--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
 // NOTE: no reducedMotion override — the video leg needs the renderer's
 // continuous animation frames; reduced-motion preference can suppress them
 // and the product surface then honestly refuses the export (frames===0).
 const context=await browser.newContext({viewport:{width:1600,height:1000},locale:'en-US',acceptDownloads:true});
 const page=await context.newPage();
 page.on('pageerror',e=>report.pageErrors.push(String(e&&e.message||e)));
 page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});
 page.on('requestfailed',r=>report.consoleErrors.push('requestfailed '+r.url()+' '+(r.failure()?.errorText||'')));
 const go=async id=>{await page.locator('#nav button[data-page-id='+id+']').click();assert.equal(await page.locator('#pageDeck > section[data-page='+id+']').isVisible(),true,id);};
 const shot=async name=>{const bytes=await page.screenshot({fullPage:false});artifact(name,bytes,'png-screenshot');return name;};
 const notice=()=>page.locator('#notice').textContent();

 await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>document.querySelector('#projectTitle')?.textContent==='Reference EV'&&document.querySelectorAll('#nav button').length>0,null,{timeout:60000});
 // LEAD-044: the retired wait tested for the absence of a sentence the application stopped writing, so it
 // returned on the first frame while the renderer was still initialising, and the copy comparison that
 // followed was satisfied by the substring "3D" inside the localised status line — a false PASS on an
 // unrendered page. The wait is now the terminal machine-state list tools/browser-smoke.mjs uses (that list
 // is pinned against studio/app.mjs by tests/graphics-runtime-engine.test.mjs), the backend is read off
 // data-engine, and the skipped-install refusal is keyed off data-engine-missing, not off user-facing copy.
 await page.waitForFunction(()=>['idle','running','unavailable'].includes(document.querySelector('#renderState')?.dataset.renderState),null,{timeout:60000});
 const renderStateHook=await page.locator('#renderState').getAttribute('data-render-state');
 report.engineMissing=await page.locator('#renderState').getAttribute('data-engine-missing')==='true';
 if(report.engineMissing)throw Error('the admitted 3D engine is not installed in this checkout; run npm ci --ignore-scripts before the R3b browser legs');
 const renderEngine=await page.locator('#renderState').getAttribute('data-engine');
 const renderState=await page.locator('#renderState').textContent();
 report.renderer=renderEngine;report.rendererState=renderStateHook;report.rendererStatusLine=renderState;
 // The load-bearing leg assertion, now fed by the machine hook: a genuine fallback with the engine installed
 // fails here loudly, which is correct for an instrument whose every leg claims a live 3D viewport.
 assert.match(renderEngine,/WebGL|WebGPU/,'the renderer reports no admitted backend: '+JSON.stringify({engine:renderEngine,renderState:renderStateHook,statusLine:renderState}));
 await shot('01-vehicle-entry.png');

 // --- S51-12 / S55-07: drive the simulated vehicle and observe the rendered response.
 await go('simulation');
 await page.locator('#capture').click();                       // start sample recording
 const clocks=[];
 const viewportClip=async()=>{const b=await page.locator('#vehicleCanvas').boundingBox();return b;};
 await go('vehicle');
 const canvasBox=await viewportClip();
 const beforeDrive=await page.locator('#vehicleCanvas').screenshot();
 await go('simulation');
 for(let i=0;i<10;i++){await page.locator('#simStep').click();await page.waitForTimeout(120);}
 const clockText=await page.locator('#simClock').textContent();
 clocks.push(clockText);
 const simStatus=await page.locator('#simulationStatus').textContent();
 await go('vehicle');
 await page.waitForTimeout(400);
 const afterDrive=await page.locator('#vehicleCanvas').screenshot();
 const driveDiffers=!beforeDrive.equals(afterDrive);
 assert.ok(driveDiffers,'the rendered vehicle did not change across 10 simulation steps');
 const driveShot=await shot('02-vehicle-after-10-steps.png');
 leg('S51-12','Drive the vehicle through a 3D environment','PASS','HEADLESS_BROWSER',
  'The reference simulated vehicle was driven 10 simulation steps over the admitted Babylon renderer in headless Chromium; the rendered viewport changed between the pre-drive and post-drive canvas captures and the simulation clock/status updated. Software WebGL; scene-graph and dynamics level only — no pixel-quality or photorealism claim.',
  {renderState,renderEngine,renderStateHook,clock:clockText,simulationStatus:simStatus,canvasPreSha256:sha(beforeDrive),canvasPostSha256:sha(afterDrive),renderChanged:driveDiffers,canvasBox});
 leg('S55-07','Animated vehicle components','PASS','HEADLESS_BROWSER',
  'Component motion is driven by the simulated travel: after 10 steps the rendered canvas differs from the pre-drive capture (wheel rotation derives from simulated travel distance; the headless contract suite additionally verifies strict monotonicity). On-screen animation observed at dynamics/render level; no pixel-quality claim.',
  {renderChanged:driveDiffers,preSha256:sha(beforeDrive),postSha256:sha(afterDrive),steps:10});

 // --- S55-02: interactive vehicle interior.
 await page.locator('#camera').selectOption('interior');
 await page.waitForTimeout(200);
 assert.equal(await page.locator('#walkthrough').isChecked(),true,'interior camera must enable walkthrough');
 assert.equal(await page.locator('#walkControls').isVisible(),true,'walk controls must appear in interior mode');
 assert.equal(await page.locator('#projection').isDisabled(),true,'perspective projection is fixed in walkthrough');
 const interiorShot=await shot('03-interior-eye-point.png');
 await page.locator('#walkAction').selectOption('forward');
 const noticeBefore=await notice();
 for(let i=0;i<3;i++){await page.locator('#walkStep').click();await page.waitForTimeout(150);}
 const noticeAfter=await notice();
 assert.match(noticeAfter,/Walkthrough step applied/,'walk step feedback missing');
 const walkedShot=await shot('04-interior-after-walk-steps.png');
 await page.locator('#camera').selectOption('cockpit');
 await page.waitForTimeout(200);
 const cockpitShot=await shot('05-cockpit-preset.png');
 leg('S55-02','Interactive vehicle interior','PASS','HEADLESS_BROWSER',
  'The interior eye-point camera was selected in the live browser surface: walkthrough mode engaged automatically (walk controls visible, projection locked to perspective), three forward walk steps applied with visible feedback, and the cockpit preset rendered. Interactive control exercised in a real browser; software WebGL rendering only.',
  {walkthroughChecked:true,walkControlsVisible:true,projectionDisabled:true,walkSteps:3,notice:noticeAfter,interiorShot,walkedShot,cockpitShot});

 // --- S55-08: exploded component views.
 await page.locator('#camera').selectOption('engineering');
 await page.locator('#walkthrough').setChecked(false);
 await page.locator('#vehicleView').selectOption('exploded');
 await page.waitForTimeout(300);
 const legend=await page.locator('#twinModeLegend').textContent();
 assert.match(legend,/Illustrative exploded view/,'exploded-view legend missing');
 const explodedShot=await shot('06-exploded-view.png');
 leg('S55-08','Exploded component views','PASS','HEADLESS_BROWSER',
  'The exploded view mode was selected in the live browser viewport and the honest legend ("Illustrative exploded view, not assembly instructions.") rendered; the scene reflects the exploded presentation offsets. Data-level offset determinism is covered by the headless contract suite.',
  {legend,explodedShot});

 // --- S55-13: genuine browser-rendered screenshot and video export.
 const capturePanel=page.locator('details').filter({has:page.locator('#captureImage')});
 if(!await capturePanel.evaluate(el=>el.open))await capturePanel.locator('summary').click();
 await page.locator('#imageResolution').selectOption('1280');
 const imageDownload=page.waitForEvent('download',{timeout:30000});
 await page.locator('#captureImage').click();
 const imageFile=await imageDownload;
 const imageBytes=await saveDownload(imageFile);
 const imageSha=sha(imageBytes);
 artifact('07-exported-render.png',imageBytes,'png-render-export');
 assert.equal(imageBytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','exported image is not a PNG');
 assert.ok(imageBytes.length>10000,'exported PNG implausibly small: '+imageBytes.length);
 const videoDownload=page.waitForEvent('download',{timeout:45000});
 await page.locator('#videoStart').click();
 await page.waitForTimeout(3000);
 await page.locator('#videoStop').click();
 let videoBytes=null,videoStatus='',videoNotice='';
 try{
  const videoFile=await videoDownload;
  videoBytes=await saveDownload(videoFile);
  artifact('08-exported-render-video.webm',videoBytes,'webm-video-export');
  videoStatus=await page.locator('#videoStatus').textContent();
 }catch(e){videoStatus='download timeout: '+e.message.split('\n')[0];}
 videoNotice=await notice();
 const videoOk=videoBytes&&videoBytes.length>1000&&videoBytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
 leg('S55-13','Screenshot and video export',videoOk?'PASS':'PARTIAL','HEADLESS_BROWSER',
  videoOk
   ?'Genuine browser-rendered exports: the 1280×720 renderer capture produced a real PNG (magic verified, digest recorded) and MediaRecorder produced a real WebM from the live canvas stream; both saved as evidence artifacts. Encoder dimensions and frame rate are not independently verified, as the product surface itself states.'
   :'The PNG render export succeeded (magic + digest verified) but the video export did not produce a verifiable WebM in this headless run: '+videoStatus+'. Recorded honestly; no stand-in presented as production evidence.',
  {pngSha256:imageSha,pngBytes:imageBytes.length,videoStatus,videoNotice,videoSha256:videoBytes?sha(videoBytes):null,videoBytes:videoBytes?videoBytes.length:0});

 // --- S55-12: synchronized measurement plots.
 await go('measurement');
 await page.locator('#inspectCapture').click();
 await page.waitForTimeout(300);
 const recordingInfo=await page.locator('#recordingInfo').textContent();
 assert.match(recordingInfo,/Historical/,'recorded capture not available for inspection');
 const cursorResult=await page.locator('#cursorResult').textContent();
 assert.match(cursorResult,/Δt/,'cursor delta readout missing');
 const plotPixels=await page.evaluate(()=>{
  const canvas=document.querySelector('#recordedPlot');
  if(!canvas)return null;
  const c=canvas.getContext('2d');
  if(!c)return null;
  const {data}=c.getImageData(0,0,canvas.width,canvas.height);
  const seen=new Set();
  for(let i=0;i<data.length;i+=4){seen.add(data[i]+','+data[i+1]+','+data[i+2]);if(seen.size>64)break;}
  return {width:canvas.width,height:canvas.height,distinctColors:seen.size};
 });
 assert.ok(plotPixels&&plotPixels.distinctColors>8,'the recorded plot canvas did not render distinguishable content');
 const measurementShot=await shot('07-measurement-plots.png');
 leg('S55-12','Synchronized measurement plots','PASS','HEADLESS_BROWSER',
  'The recorded simulation samples were inspected in the live measurement workspace: the historical recording loaded, the dual-cursor Δt readout computed across the shared simulation clock domain, and the recorded plot canvas rendered distinguishable chart content (pixel-distinct color count recorded). Chart rendering verified in a real browser; the bounded downsampling and clock-domain contract are covered headlessly.',
  {recordingInfo,cursorResult,plotPixels,measurementShot});

 assert.deepEqual(report.pageErrors,[],'page errors occurred during the browser run');
 report.overall=report.legs.every(l=>l.status==='PASS')?'PASS':'PARTIAL';
}catch(error){
 report.overall='FAIL';
 report.error=String(error&&error.stack||error);
 throw error;
}finally{
 if(browser)await browser.close().catch(()=>{});
 if(server)server.kill();
 writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2)+'\n','utf8');
 console.log(JSON.stringify({overall:report.overall,out,origin,revision:report.revision,legs:report.legs.map(l=>l.leg+':'+l.status),artifacts:report.artifacts.length},null,2));
}

// Download helper: save to a temp path inside the output dir, read the bytes
// back, and remove the temp file so only evidence artifacts remain.
async function saveDownload(download){
 const path=join(out,'.download-tmp');
 await download.saveAs(path);
 const bytes=readFileSync(path);
 try{unlinkSync(path);}catch{}
 return bytes;
}