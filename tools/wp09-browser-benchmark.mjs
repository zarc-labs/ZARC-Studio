// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit, opt-in browser benchmark. Requires the local static server: the documented loopback origin
 * http://127.0.0.1:8760 by default, or ZARC_STUDIO_ORIGIN / ZARC_STUDIO_PORT to reach one on another port.
 * A browser viewport is not a physical display qualification. Never assert GPU utilization
 * from browser CPU or frame-rate observations. */
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import os from 'node:os';
import assert from 'node:assert/strict';
import {sampleGpu} from './wp09-host-metrics.mjs';
import {sampleProcessDrm,drmEngineDeltas} from './wp09-drm-clients.mjs';

// LEAD-045: environment-driven origin, the same knobs and validating throw as tools/browser-smoke.mjs:35-38,
// so a concurrent run on a different port benchmarks THIS checkout instead of reading a foreign tree. The
// DEFAULT stays the documented loopback origin because that is the origin `npm start` and every CI browser
// leg serve; `node tools/serve.mjs 0` prints the port it actually bound. The origin the run used is recorded
// in the report, so a published benchmark figure names the server it measured.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin();
const bounded=(name,def,min,max)=>{const n=Number(process.env[name]??def);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid '+name);return n;};
const repetitions=bounded('ZARC_BENCH_REPS',3,1,20),navRounds=bounded('ZARC_BENCH_NAV_ROUNDS',5,1,100),switches=bounded('ZARC_BENCH_SWITCHES',20,1,1000),soakSeconds=bounded('ZARC_BENCH_SOAK_SECONDS',60,5,86400),idleSeconds=bounded('ZARC_BENCH_IDLE_SECONDS',10,3,3600),frameSeconds=bounded('ZARC_BENCH_FRAME_SECONDS',15,5,120);
const clientDrm=process.env.ZARC_BENCH_CLIENT_DRM==='1';
const headless=process.env.ZARC_BENCH_HEADLESS==='1',quality=process.env.ZARC_BENCH_QUALITY??'high';
if(!['auto','high','medium','low','battery','engineering','ultra','cinematic'].includes(quality))throw Error('Invalid quality');
const dimensions=[[1920,1080],[2560,1440],[3840,2160],[3440,1440]].filter(([w,h])=>!process.env.ZARC_BENCH_RESOLUTION||process.env.ZARC_BENCH_RESOLUTION===w+'x'+h);
if(!dimensions.length)throw Error('Unknown reference resolution');
const pages=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project'];
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const revision=git('rev-parse','HEAD');
if(git('status','--porcelain','--untracked-files=no'))throw Error('Benchmark requires clean tracked sources');
const stats=values=>{const s=values.filter(Number.isFinite).sort((a,b)=>a-b),p=q=>s.length?s[Math.ceil(q*s.length)-1]:null;return {count:s.length,median:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)??null};};
const summarize=rows=>Object.fromEntries(['interactiveMs','rendererReadyMs','firstProjectFrameMs','firstContentfulPaintMs'].map(k=>[k,stats(rows.map(v=>v[k]))]));
// LEAD-045: answer an unreachable or foreign server with the origin and the remedy, after the cheap
// configuration/clean-tree refusals and before any browser process is launched, instead of with a
// navigation timeout inside the first measured round.
{const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');}
mkdirSync('build/browser',{recursive:true});const out=mkdtempSync('build/browser/wp09-');
const report={schema:'zarc-studio.wp09-browser-benchmark/1',origin,revision,startedAt:new Date().toISOString(),status:'INCOMPLETE',acceptance:'NOT RUN',classification:'Synthetic reference browser workload, not physical hardware acceptance',hardware:{cpu:os.cpus()[0]?.model??null,logicalCpuCount:os.cpus().length,memoryBytes:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version,referenceClass:process.env.ZARC_BENCH_REFERENCE_CLASS??null,deviceAndDriver:process.env.ZARC_BENCH_DEVICE_DRIVER??null,powerAndDisplay:process.env.ZARC_BENCH_POWER_DISPLAY??null},settings:{headless,clientDrm,quality,repetitions,navRounds,switches,soakSeconds,idleSeconds,frameSeconds,dimensions,scene:'Built-in Reference EV; authored geometry; exterior orbit'},limitations:{cold:'Fresh browser process and context; OS file cache not cleared',warm:'Reload in same browser/context',firstProjectFrame:'First successful scene.render with project snapshot; not visual inspection or input-to-photon',input:'Click event capture to second requestAnimationFrame; not physical input-to-photon',gpuUtilization:'Optional device-wide counters and scoped Linux DRM client engine deltas; no whole-application GPU utilization inferred',graphicsMemory:'Optional device-wide VRAM and Linux DRM client region counters; shared objects may overlap; unique application VRAM NOT MEASURABLE',nativeDesktopHost:'NOT RUN',actualDisplayResolution:'Record separately; configured viewport and rendering-buffer dimensions are not physical display proof'},runs:[]};
let browser;
const save=()=>writeFileSync(join(out,'run.json'),JSON.stringify(report,null,2)+'\n');
async function newBrowser(){
 const start=performance.now();browser=await chromium.launch({headless,channel:process.env.PW_CHANNEL||undefined,args:['--disable-dev-shm-usage']});return performance.now()-start;
}
async function browserContext(width,height){
 const c=await browser.newContext({viewport:{width,height},screen:{width,height},deviceScaleFactor:1,locale:'en-US',acceptDownloads:true,serviceWorkers:'block',reducedMotion:'no-preference'});const page=await c.newPage(),errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e.message)));
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return route.continue();external.push(u.origin);return route.abort();});
 await page.addInitScript(()=>{globalThis.__wp09={longTasks:[],events:[]};for(const type of ['longtask','event'])try{new PerformanceObserver(list=>{for(const e of list.getEntries()){const dest=type==='event'?__wp09.events:__wp09.longTasks;if(dest.length<10000)dest.push({name:e.name,startTime:e.startTime,duration:e.duration});}}).observe(type==='event'?{type,buffered:true,durationThreshold:16}:{type,buffered:true});}catch{}});
 return {c,page,errors,external};
}
async function startup(page,reload=false){
 if(reload)await page.reload();else await page.goto(origin+'/');
 await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0,{},{timeout:60000});
 await page.waitForFunction(()=>performance.getEntriesByName('studio-first-project-frame').length>0||performance.getEntriesByName('studio-renderer-unavailable').length>0,{},{timeout:60000});
 return page.evaluate(()=>{const mark=name=>performance.getEntriesByName(name).at(0)?.startTime??null;return {interactiveMs:mark('studio-interactive-ready'),rendererReadyMs:mark('studio-renderer-ready'),firstProjectFrameMs:mark('studio-first-project-frame'),firstContentfulPaintMs:performance.getEntriesByName('first-contentful-paint').at(0)?.startTime??null,rendererState:document.querySelector('#renderState')?.textContent??null,environment:{userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,deviceMemoryGiB:navigator.deviceMemory??null,viewport:[innerWidth,innerHeight],screen:[screen.width,screen.height],devicePixelRatio}};});
}
let previousDrm=null;
async function sample(page,session,browserSession,label){
 const time=new Date().toISOString();let cdp=null,processes=null;
 try{const values=await session.send('Performance.getMetrics');cdp=Object.fromEntries(values.metrics.map(m=>[m.name,m.value]));}catch(e){cdp={unavailable:String(e.message)};}
 try{const data=await browserSession.send('SystemInfo.getProcessInfo');processes=data.processInfo.map(p=>{let rssBytes=null;if(os.platform()==='linux')try{const m=readFileSync('/proc/'+p.id+'/status','utf8').match(/^VmRSS:\s+(\d+) kB/m);if(m)rssBytes=Number(m[1])*1024;}catch{}return {type:p.type,pid:p.id,cumulativeCpuSeconds:p.cpuTime,rssBytes};});}catch(e){processes={unavailable:String(e.message)};}
 let clientGpu=null;if(clientDrm&&Array.isArray(processes)){const pids=[...new Set(processes.map(p=>p.pid).filter(pid=>Number.isSafeInteger(pid)&&pid>0))].slice(0,128);const current=sampleProcessDrm(pids);clientGpu={...current,processScopeTruncated:processes.length>128,engineDeltas:drmEngineDeltas(previousDrm,current)};previousDrm=current;}
 return {label,time,cdp,processes,clientGpu,gpu:sampleGpu({includeNvidia:process.env.ZARC_BENCH_NVIDIA==='1'}),dom:await page.evaluate(()=>({nodes:document.getElementsByTagName('*').length,clock:document.querySelector('#simClock')?.textContent,project:document.querySelector('#projectTitle')?.textContent,renderState:document.querySelector('#renderState')?.textContent}))};
}
async function clickLatency(page,selector){
 await page.evaluate(selector=>{globalThis.__wp09.click=null;const el=document.querySelector(selector);if(!el)throw Error('Missing target '+selector);el.addEventListener('click',event=>{const start=event.timeStamp;requestAnimationFrame(()=>requestAnimationFrame(()=>{globalThis.__wp09.click=performance.now()-start;}));},{once:true,capture:true});},selector);
 await page.locator(selector).click();
 await page.waitForFunction(()=>Number.isFinite(globalThis.__wp09.click),{},{timeout:10000});
 return page.evaluate(()=>globalThis.__wp09.click);
}
const nav=(page,id)=>page.locator('#nav button[data-page-id='+id+']').click();
async function captureStats(page){
 const button=page.locator('#graphicsReport');if(!await button.isEnabled())return null;
 const details=button.locator('xpath=ancestor::details[1]');if(!await details.evaluate(d=>d.open))await details.locator('summary').click();
 const dl=page.waitForEvent('download');await button.click();const download=await dl;return JSON.parse(readFileSync(await download.path(),'utf8'));
}
async function workload(ctx,run){
 const {page,c,errors,external}=ctx;const session=await c.newCDPSession(page),browserSession=await browser.newBrowserCDPSession();await session.send('Performance.enable');run.resources=[];previousDrm=null;
 try{
  run.resources.push(await sample(page,session,browserSession,'before-navigation'));
  run.navigation=[];
  for(let i=0;i<navRounds;i++)for(const id of pages){const durationMs=await clickLatency(page,'#nav button[data-page-id='+id+']');assert.equal(await page.locator('[data-page='+id+']').isVisible(),true);run.navigation.push({workspace:id,durationMs});}
  run.navigationSummary=stats(run.navigation.map(x=>x.durationMs));run.localNavigationCandidate=run.navigationSummary.p95<=100?'WITHIN':'EXCEEDED';
  await nav(page,'vehicle');run.graphics={status:'NOT RUN'};
  if(await page.locator('#graphicsReport').isEnabled()){
   await page.locator('#quality').selectOption(quality);await page.locator('#vehicleView').selectOption('solid');
   const details=page.locator('#orbitCamera').locator('xpath=ancestor::details[1]');if(!await details.evaluate(d=>d.open))await details.locator('summary').click();
   await page.locator('#orbitCamera').click();await page.waitForTimeout(frameSeconds*1000);
   const gfx=await captureStats(page);const raw=gfx?.stats?.recentFrameSamplesMs??[];run.graphics={status:raw.length?'MEASURED':'NOT RUN',report:gfx,frameIntervalsMs:stats(raw),medianFps:raw.length?1000/stats(raw).median:null};
   await page.locator('#orbitCamera').click();await page.locator('#settings').click();await page.locator('#idleRendering').check();await page.locator('#settingsClose').click();
   await page.waitForTimeout(2500);run.idleGraphicsStart=await captureStats(page);run.resources.push(await sample(page,session,browserSession,'idle-start'));await page.waitForTimeout(idleSeconds*1000);run.resources.push(await sample(page,session,browserSession,'idle-end'));run.idleGraphics=await captureStats(page);const initial=run.idleGraphicsStart?.stats,final=run.idleGraphics?.stats;run.idleCandidate=initial&&final?(!initial.renderLoopRunning&&!final.renderLoopRunning&&initial.renderedFrames===final.renderedFrames?'WITHIN':'EXCEEDED'):'NOT RUN';await page.locator('#vehicleView').selectOption('xray');await page.waitForTimeout(500);run.resumeGraphics=await captureStats(page);if(final&&run.resumeGraphics?.stats)run.resumeCandidate=run.resumeGraphics.stats.renderedFrames>final.renderedFrames?'WITHIN':'EXCEEDED';
  }
  await page.locator('#newProject').click();await page.locator('#newName').fill('WP09 second EV');await page.locator('#newForm button').first().click();await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='WP09 second EV');
  run.projectSwitchMs=[];run.resources.push(await sample(page,session,browserSession,'switch-start'));
  for(let i=0;i<switches;i++){const value=String(i%2);const start=performance.now();await page.locator('#activeProject').selectOption(value);await page.waitForFunction(v=>document.querySelector('#activeProject').value===v&&document.querySelector('#projectTitle').textContent===(v==='0'?'Reference EV':'WP09 second EV'),value);run.projectSwitchMs.push(performance.now()-start);if((i+1)%10===0)run.resources.push(await sample(page,session,browserSession,'switch-'+(i+1)));}
  run.projectSwitchSummary=stats(run.projectSwitchMs);await nav(page,'simulation');await page.locator('#simReset').click();await page.locator('#capture').click();await page.locator('#simRun').click();
  const simulationStart=performance.now();run.resources.push(await sample(page,session,browserSession,'simulation-start'));
  let elapsed=0;while(elapsed<soakSeconds){const wait=Math.min(30,soakSeconds-elapsed);await page.waitForTimeout(wait*1000);elapsed+=wait;run.resources.push(await sample(page,session,browserSession,'simulation-'+elapsed));}
  await page.locator('#simStop').click();if((await page.locator('#capture').textContent()).includes('Stop'))await page.locator('#capture').click();
  run.simulationClock=await page.locator('#simClock').textContent();run.simulationWallMs=performance.now()-simulationStart;const pending=page.waitForEvent('download');await page.locator('#captureExport').click();const capture=await pending,record=JSON.parse(readFileSync(await capture.path(),'utf8'));run.recording={retained:record.events.length,evicted:record.dropped,evictedSignals:record.droppedSignals,capacity:record.capacity,signals:record.catalog.length,totalEvents:record.events.length+record.dropped,observedEventsPerHostSecond:(record.events.length+record.dropped)*1000/run.simulationWallMs};await nav(page,'measurement');await page.locator('#inspectCapture').click();run.recordingInfo=await page.locator('#recordingInfo').textContent();
  const timeline=page.locator('details').filter({hasText:'Retained event timeline'});if(!await timeline.evaluate(d=>d.open))await timeline.locator('summary').click();
  run.replayMs=[];for(let i=0;i<20;i++){const id=i%2?'#eventFirst':'#eventLast';run.replayMs.push(await clickLatency(page,id));}
  run.replaySummary=stats(run.replayMs);run.loadedNavigation=[];for(const id of ['vehicle','architecture','hardware','simulation','measurement']){const durationMs=await clickLatency(page,'#nav button[data-page-id='+id+']');assert.equal(await page.locator('[data-page='+id+']').isVisible(),true);run.loadedNavigation.push({workspace:id,durationMs});}run.loadedNavigationSummary=stats(run.loadedNavigation.map(x=>x.durationMs));run.resources.push(await sample(page,session,browserSession,'after-replay'));
  run.observer=await page.evaluate(()=>globalThis.__wp09);run.errors=errors;run.external=external;assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await session.detach();await browserSession.detach();}
}
try{
 for(const [width,height] of dimensions){
  const run={width,height,cold:[],warm:[],launchMs:[]};report.runs.push(run);
  for(let i=0;i<repetitions;i++){
   run.launchMs.push(await newBrowser());report.browserVersion=browser.version();const ctx=await browserContext(width,height);
   try{run.cold.push(await startup(ctx.page));run.warm.push(await startup(ctx.page,true));if(i===repetitions-1)await workload(ctx,run);assert.deepEqual(ctx.errors,[]);assert.deepEqual(ctx.external,[]);}
   finally{await ctx.c.close();await browser.close();browser=null;save();}
  }
  run.coldSummary=summarize(run.cold);run.warmSummary=summarize(run.warm);run.launchSummary=stats(run.launchMs);save();
 }
 report.status='MEASURED';
}catch(e){report.status='FAILED';report.error=String(e.stack??e);process.exitCode=1;}
finally{report.finishedAt=new Date().toISOString();await browser?.close();save();console.log(join(out,'run.json'));}
