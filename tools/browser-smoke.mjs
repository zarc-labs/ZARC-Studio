import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],external=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:8760')return route.continue();external.push(u.origin);return route.abort()});
try{
 await page.goto('http://127.0.0.1:8760/lab/');await page.waitForFunction(()=>document.querySelector('#renderer').textContent!=='Starting renderer',{},{timeout:60000});
 const backend=await page.locator('#renderer').textContent();assert.match(backend,/WebGL|WebGPU/,'Real Babylon renderer must initialize');
 await page.locator('#view').selectOption('exploded');await page.locator('#camera').selectOption('chase');
 await page.locator('#preview').click();assert.match(await page.locator('#impact').textContent(),/Virtual impact/);
 await page.locator('#remove').click();assert.match(await page.locator('#inspector').textContent(),/removed/);await page.locator('#undo').click();assert.match(await page.locator('#inspector').textContent(),/available/);
 await page.locator('#vendor').setInputFiles('examples/lab-vendor.json');await page.locator('#vendors').getByText('fictional.supplier @ 1.0.0').waitFor();
 await page.locator('#vendorCapture').setInputFiles('examples/lab-vendor-recording.json');await page.waitForFunction(()=>document.querySelector('#source').textContent.includes('REPLAY'));assert.match(await page.locator('#samples').textContent(),/wheelSpeed/);
 await page.locator('#signal').selectOption('fictional.supplier/v1/wheelSpeed');await page.locator('#live').click();
 await page.locator('#record').click();await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#captureStatus').textContent.includes('5 frames retained')||Number(document.querySelector('#captureStatus').textContent.match(/(\d+) frames retained/)?.[1])>=5);
 await page.locator('#run').click();await page.locator('#record').click();await page.locator('#test').click();assert.match(await page.locator('#result').textContent(),/"nonnegativeSpeed": true/);
 const exported=page.waitForEvent('download');await page.locator('#save').click();assert.equal((await exported).suggestedFilename(),'zarc-project.json');
 assert.deepEqual(errors,[],'Browser page errors');assert.deepEqual(external,[],'Unexpected external runtime requests');console.log('Virtual Lab browser smoke passed: '+backend);
}finally{await browser.close()}
