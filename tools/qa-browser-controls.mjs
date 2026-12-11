// Agent 12 independent synthetic browser QA candidate. Start npm start first.
// Run from a clean Studio checkout with pinned browser prerequisites.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const ORIGIN='http://127.0.0.1:8760';
function inventory(html, smoke) {
 const ids=[...html.matchAll(/<(?:button|input|select)\b[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*>/gi)].map(m=>m[1]).sort();
 if(new Set(ids).size!==ids.length)throw Error('Duplicate control ID');
 const direct=new Set([...smoke.matchAll(/(?:locator|querySelector)\(\s*['"]#([A-Za-z][\w-]*)(?=['"\s>.[#:])/g)].map(m=>m[1]));
 return {classification:'static selector references only, not behavioral coverage',controls:ids,referenced:ids.filter(x=>direct.has(x)),unreferenced:ids.filter(x=>!direct.has(x)),acceptance:'NOT_RUN'};
}
async function exercise(page, mode, evidence) {
 const $=id=>page.locator('#'+id);
 const jsonDownload=async id=>{const pending=page.waitForEvent('download');await $(id).click();const d=await pending;return JSON.parse(readFileSync(await d.path(),'utf8'));};
 const stage=label=>{evidence.stages.push(label);};
 await page.goto(ORIGIN+'/lab/');
 await page.waitForFunction(()=>document.querySelector('#renderer').textContent!=='Starting renderer',null,{timeout:60000});
 const backend=await $('renderer').textContent();evidence.backend=backend;
 if(mode==='fallback'){assert.equal(backend,'List fallback');assert.equal(await $('fallback').isVisible(),true);assert.equal(await $('scene').isVisible(),false);}
 else assert.match(backend,/WebGL|WebGPU/);
 assert.equal(await $('plot').isVisible(),true);
 stage('renderer and telemetry');
 assert.equal(await $('flows').isChecked(),false,'reduced-motion initial preference');
 await $('flows').check();assert.equal(await $('flows').isChecked(),true);await $('flows').uncheck();
 await $('large').focus();await page.keyboard.press('Space');assert.equal(await page.locator('body').evaluate(n=>n.classList.contains('large')),true);
 await page.keyboard.press('Space');assert.equal(await page.locator('body').evaluate(n=>n.classList.contains('large')),false);
 stage('keyboard and reduced motion');
 const pkg={apiVersion:1,id:'qa.fixture',version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],signals:[],ecuTypes:[{id:'empty',name:'QA zero capacity',cpu:0,cost:0}]};
 await $('vendor').setInputFiles({name:'qa-fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
 await page.waitForFunction(()=>[...document.querySelector('#ecuType').options].some(o=>o.value==='qa.fixture/empty'));
 await $('ecuType').selectOption('qa.fixture/empty');await $('ecuName').fill('QA zero capacity ECU');await $('add').click();
 await $('search').fill('QA zero capacity ECU');assert.equal(await $('ecus').locator('button').count(),1);
 await $('ecus').locator('button').focus();await page.keyboard.press('Enter');assert.match(await $('inspector').textContent(),/QA zero capacity ECU/);
 await $('x').fill('2.5');await $('z').fill('-1.5');await $('move').click();
 let project=await jsonDownload('save');const custom=project.ecus.find(e=>e.name==='QA zero capacity ECU');assert.ok(custom);assert.equal(custom.cpu,0);assert.equal(custom.xyz[0],2.5);assert.equal(custom.xyz[2],-1.5);
 await $('preview').click();await $('remove').click();assert.match(await $('inspector').textContent(),/removed/);
 await $('restore').click();assert.match(await $('inspector').textContent(),/available/);
 await $('search').fill('');
 const before=await jsonDownload('save');await $('service').selectOption('motion');await $('host').selectOption(custom.id);await $('assign').click();
 assert.match(await $('message').textContent(),/CPU budget exceeded/);
 assert.deepEqual(await jsonDownload('save'),before,'rejected placement must preserve project');
 await $('version').fill('2.1.0');await $('update').click();
 project=await jsonDownload('save');assert.equal(project.services.find(s=>s.id==='motion').version,'2.1.0');
 stage('component editing and atomic rejection');
 await $('reset').click();await $('throttle').focus();await page.keyboard.press('End');
 await $('brake').focus();await page.keyboard.press('Home');await $('steering').focus();await page.keyboard.press('End');await $('friction').selectOption('.6');
 assert.equal(await $('throttle').inputValue(),'100');assert.equal(await $('brake').inputValue(),'0');assert.equal(await $('steering').inputValue(),'100');
 await $('hwButton').check();await $('hwAnalog').fill('2.5');await $('hwPwm').fill('1234');
 await $('record').click();await $('simStep').click();assert.match(await $('simulationStatus').textContent(),/paused · 100 ms/);
 for(const [id,value] of [['hw.buttonInput','1.00'],['hw.analogInput','2.50'],['hw.pwm','1234.00']]){
  const item=$('hardwareSamples').locator('.sample').filter({hasText:id+' · '});
  assert.equal(await item.count(),1);assert.ok((await item.locator('strong').textContent()).startsWith(value+' '),id);
 }
 await $('record').click();
 const recording=await jsonDownload('export');assert.equal(recording.version,1);assert.equal(recording.frames.length,1);
 const frame=recording.frames[0];assert.ok(frame.length>0);assert.ok(frame.every(s=>s.timestampMs===100&&s.sourceKind==='simulated'));
 for(const s of frame){
  const row=$('samples').locator('.sample').filter({hasText:s.id+' · '+s.source});
  assert.equal(await row.count(),1);assert.equal(await row.locator('strong').textContent(),s.quality==='valid'?s.value.toFixed(2)+' '+s.unit:'Unavailable');
 }
 await $('filter').fill('no-such-signal-qa');assert.equal(await $('samples').locator('.sample').count(),0);await $('filter').fill('');
 await $('simStop').click();const stopped=await $('simulationStatus').textContent();assert.match(stopped,/stopped · 100 ms/);
 await page.waitForTimeout(300);assert.equal(await $('simulationStatus').textContent(),stopped);
 await $('reset').click();assert.match(await $('simulationStatus').textContent(),/ready · 0 ms/);
 await $('importRecord').setInputFiles({name:'qa-recording.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(recording))});
 await page.waitForFunction(()=>document.querySelector('#source').textContent.includes('REPLAY'));
 assert.match(await $('source').textContent(),/ORIGINAL PROVENANCE RETAINED/);
 assert.ok((await $('samples').textContent()).includes('simulated · 100 ms'));
 await $('live').click();assert.equal(await $('source').textContent(),'SIMULATED');
 evidence.recording=recording;stage('logical time, hardware, recording and replay');
 const scenarios={};
 for(const scenario of ['accelerate','brake','wet']){
  await $('scenario').selectOption(scenario);await $('test').click();const displayed=JSON.parse(await $('result').textContent());
  assert.deepEqual(displayed.checks,{finiteSpeed:true,nonnegativeSpeed:true,time:true});
  const result=await jsonDownload('report');assert.equal(result.scenario,scenario);assert.deepEqual(result.final,displayed.final);assert.equal(result.record.frames.length,100);
  await $('test').click();assert.deepEqual(JSON.parse(await $('result').textContent()),displayed);
  scenarios[scenario]=result;
 }
 assert.ok(scenarios.brake.final.speed<scenarios.accelerate.final.speed,'braking must reduce final speed');
 evidence.scenarios=scenarios;stage('all scenario choices and deterministic repetition');
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length===1&&args[0]==='--inventory'){
  console.log(JSON.stringify(inventory(readFileSync('lab/index.html','utf8'),readFileSync('tools/browser-smoke.mjs','utf8')),null,2));return;
 }
 if(args.length)throw Error('Usage: node tools/qa-browser-controls.mjs [--inventory]');
 const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(execFileSync('git',['status','--porcelain','--untracked-files=normal'],{encoding:'utf8'}).trim())throw Error('Use a clean checkout before running QA');
 mkdirSync('build',{recursive:true});const output=mkdtempSync('build/qa-browser-');
 const record={studioSha:sha,startedAt:new Date().toISOString(),classification:'internal synthetic browser QA',acceptance:'NOT_RUN',status:'incomplete',modes:[],sources:{},limitations:'No physical, GPU, full accessibility, security, independent approval or upstream execution claim.'};
 const persist=()=>writeFileSync(join(output,'run.json'),JSON.stringify(record,null,2));
 persist();let browser;
 try {
  for(const path of ['lab/index.html','lab/app.mjs','lab/domain.mjs','lab/project.mjs','lab/renderer.mjs','lab/simulation-reference.mjs','lab/simulation-engine.mjs','lab/virtual-hardware.mjs']){
   const response=await fetch(ORIGIN+'/'+path,{redirect:'error',signal:AbortSignal.timeout(10000)});assert.equal(response.status,200);
   const disk=readFileSync(path),served=Buffer.from(await response.arrayBuffer());assert.deepEqual(served,disk,'served source differs: '+path);
   record.sources[path]=createHash('sha256').update(disk).digest('hex');
  }
  const {chromium}=await import('playwright');
  browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const mode of ['software','fallback']){
   const row={mode,status:'incomplete',stages:[],external:[],errors:[]};record.modes.push(row);persist();
   const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',acceptDownloads:true,serviceWorkers:'block'});
   try {
    await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===ORIGIN)return route.continue();row.external.push(u.origin);return route.abort();});
    if(mode==='fallback')await context.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(['webgl','webgl2','experimental-webgl','webgpu'].includes(type))return null;return original.call(this,type,...args);};});
    const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>row.errors.push(String(e)));
    await exercise(page,mode,row);
    assert.deepEqual(row.external,[]);assert.deepEqual(row.errors,[]);
    await page.screenshot({path:join(output,mode+'.png'),fullPage:true});
    row.status='passed';
   }catch(error){row.status='failed';row.error=String(error);throw error;}
   finally{persist();await context.close();}
  }
  assert.deepEqual(record.modes[0].scenarios,record.modes[1].scenarios,'scenario reports must match in renderer fallback');
  assert.deepEqual(record.modes[0].recording,record.modes[1].recording,'recording must match in renderer fallback');
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha);
  assert.equal(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim(),'');
  record.status='passed';
 }catch(error){record.status='failed';record.error=String(error);process.exitCode=1;}
 finally{record.finishedAt=new Date().toISOString();persist();if(browser)await browser.close();console.log(join(output,'run.json'));}
}
await main().catch(error=>{console.error(error);process.exitCode=1;});
