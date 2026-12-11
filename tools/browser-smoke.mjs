import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
const evidence='build/browser';
mkdirSync(evidence,{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],external=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:8760')return route.continue();external.push(u.origin);return route.abort()});
try{
 await page.goto('http://127.0.0.1:8760/lab/');await page.waitForFunction(()=>document.querySelector('#renderer').textContent!=='Starting renderer',{},{timeout:60000});
 const backend=await page.locator('#renderer').textContent();assert.match(backend,/WebGL|WebGPU/,'Real Babylon renderer must initialize');
 await page.waitForFunction(()=>/\d+ fps/.test(document.querySelector('#renderer').textContent),{},{timeout:60000});
 await page.locator('#view').selectOption('exploded');await page.locator('#camera').selectOption('chase');
 await page.locator('#view').selectOption('network');await page.locator('#view').selectOption('xray');
 for(const kind of ['EV','ICE','Hybrid','Commercial'])for(const architecture of ['distributed','domain','zonal','centralized','hybrid']){
  await page.locator('#kind').selectOption(kind);await page.locator('#architecture').selectOption(architecture);await page.locator('#template').click();
  assert.match(await page.locator('#inspector').textContent(),new RegExp(architecture+' controller 1'),`${kind}/${architecture} template must apply`);
 }
 await page.locator('#kind').selectOption('EV');await page.locator('#architecture').selectOption('zonal');await page.locator('#template').click();
 const identity=async()=>({inspector:await page.locator('#inspector').textContent(),samples:await page.locator('#samples').textContent(),asset:await page.locator('#assetStatus').textContent()});
 const baseline=await identity(),guides=new Set();
 for(const role of ['Explorer','Student','Engineer','Developer','OEM','Executive']){
  await page.locator('#mode').selectOption(role);guides.add(await page.locator('#guide').textContent());
  assert.deepEqual(await identity(),baseline,`${role} must preserve the project state`);
 }
 assert.equal(guides.size,6,'Each role must present its own guidance');
 const views=['solid','xray','exploded','isolated','network'],frames=new Set();
 for(const view of views){
  await page.locator('#view').selectOption(view);await page.waitForTimeout(300);
  frames.add(createHash('sha256').update(await page.locator('#scene').screenshot()).digest('hex'));
  assert.deepEqual(await identity(),baseline,`${view} view must preserve the engineering state`);
 }
 assert.ok(frames.size>=4,`View modes must render distinct frames (${frames.size}/5)`);
 await page.locator('#view').selectOption('xray');
 await page.locator('#asset').setInputFiles('examples/lab-asset.glb');
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 assert.match(await page.locator('#assetStatus').textContent(),/716 triangles · 6 materials · m/);
 const assetTag=await page.locator('#renderer').textContent();
 assert.match(assetTag,/Fictional OEM demonstrator shell/,'Imported asset must be reported by the renderer');
 assert.match(assetTag,/4 wheels/,'Imported wheel identity must reach the renderer');
 await page.locator('#applyAnchors').click();assert.match(await page.locator('#message').textContent(),/component anchors applied/);
 await page.locator('#view').selectOption('solid');await page.locator('#camera').selectOption('engineering');await page.locator('#quality').selectOption('high');
 await page.locator('#workspace').selectOption('presentation');
 await page.screenshot({path:evidence+'/premium-3d-presentation.png'});
 await page.locator('#clearAsset').click();
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent==='Procedural model',{},{timeout:15000});
 await page.screenshot({path:evidence+'/premium-3d-procedural.png'});
 await page.locator('#workspace').selectOption('engineering');
 await page.locator('#quality').selectOption('auto');
 await page.locator('#view').selectOption('exploded');
 await page.locator('#preview').click();assert.match(await page.locator('#impact').textContent(),/Virtual impact/);
 await page.locator('#remove').click();assert.match(await page.locator('#inspector').textContent(),/removed/);await page.locator('#undo').click();assert.match(await page.locator('#inspector').textContent(),/available/);
 await page.locator('#vendor').setInputFiles('examples/lab-vendor.json');await page.locator('#vendors').getByText('fictional.supplier @ 1.0.0').waitFor();
 await page.locator('#vendorCapture').setInputFiles('examples/lab-vendor-recording.json');await page.waitForFunction(()=>document.querySelector('#source').textContent.includes('REPLAY'));assert.match(await page.locator('#samples').textContent(),/wheelSpeed/);
 await page.locator('#signal').selectOption('fictional.supplier/v1/wheelSpeed');await page.locator('#live').click();
 await page.locator('#record').click();await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#captureStatus').textContent.includes('5 frames retained')||Number(document.querySelector('#captureStatus').textContent.match(/(\d+) frames retained/)?.[1])>=5);
 await page.locator('#run').click();await page.locator('#record').click();await page.locator('#test').click();assert.match(await page.locator('#result').textContent(),/"nonnegativeSpeed": true/);
 const reference=await page.locator('#result').textContent();
 await page.locator('#quality').selectOption('low');await page.locator('#test').click();
 assert.equal(await page.locator('#result').textContent(),reference,'Scenario output must not depend on render quality');
 await page.locator('#quality').selectOption('high');await page.locator('#test').click();
 assert.equal(await page.locator('#result').textContent(),reference,'Scenario output must not depend on render quality');
 await page.locator('#quality').selectOption('auto');
 const exported=page.waitForEvent('download');await page.locator('#save').click();assert.equal((await exported).suggestedFilename(),'zarc-project.json');
 const diagnostics=await page.locator('#renderer').textContent();
 writeFileSync(evidence+'/diagnostics.json',JSON.stringify({renderer:diagnostics,backend,asset:await page.locator('#assetStatus').textContent(),assetRenderer:assetTag,capture:await page.locator('#captureStatus').textContent(),pageErrors:errors,externalRequests:external},null,2));
 assert.match(diagnostics,/fps/,'Renderer diagnostics must report measured frame rate');
 assert.deepEqual(errors,[],'Browser page errors');assert.deepEqual(external,[],'Unexpected external runtime requests');console.log('Virtual Lab browser smoke passed: '+backend+' · '+diagnostics);
}finally{await browser.close()}
