// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const require=createRequire(import.meta.url);
let playwright;
try{playwright=require('playwright');}catch{}
const required=process.env.ZARC_REQUIRE_VEHICLE_BROWSER==='1';
test('virtual vehicle operator workflows and workspace widgets', {skip:!required&&(!playwright||!existsSync(playwright.chromium.executablePath())),timeout:90000},async()=>{
  assert.ok(playwright,'Install playwright and Chromium to run vehicle browser verification');
  const server=spawn(process.execPath,['tools/serve.mjs','18765','--bind','127.0.0.1'],{stdio:'ignore'});
  let browser;
  try{
    const url='http://127.0.0.1:18765/';
    let ready=false;
    for(let i=0;i<100;i++){try{if((await fetch(url)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
    assert.ok(ready,'Studio server did not start');
    browser=await playwright.chromium.launch({headless:true});
    const page=await browser.newPage();await page.goto(url);
    const lab=page.locator('details.vehicle-live');
    await lab.locator(':scope > summary').click();
    const click=name=>lab.getByRole('button',{name,exact:true}).click();
    await click('Ignition on');await click('Pause');await click('Step 100 ms');
    assert.match(await lab.locator(':scope > summary').innerText(),/RUNNING/);
    await click('Drive');await click('Pause');await click('Step 100 ms');
    await click('Park / suspend');await click('Pause');
    assert.match(await lab.locator(':scope > summary').innerText(),/PARKED/);
    await lab.getByLabel('ECU',{exact:true}).selectOption('infotainment');
    await lab.getByLabel('Supplier',{exact:true}).selectOption('alternate');
    await click('Replace suspended ECU');await click('Wake ECU');await click('Pause');await click('Step 100 ms');
    assert.match(await lab.locator('.vehicle-live-cards').innerText(),/Alternate supplier/);
    await lab.getByLabel('Transport',{exact:true}).selectOption('CAN');
    await click('Inject bus fault');await click('Wake ECU');
    assert.match(await lab.getByRole('status',{name:'Vehicle lab status'}).innerText(),/blocked/);
    await click('Restore bus');
    await lab.getByLabel('Log filter').selectOption('electrical');
    assert.ok(await lab.locator('tbody tr').count()>0);
    await click('Ignition off');
    await lab.getByLabel('Network policy').selectOption('zonal');await click('Apply policy while off');
    await click('Run demonstration');await click('Pause');await click('Reset');
    const composer=lab.locator('.vehicle-composer');
    await composer.locator('summary').click();
    await composer.getByLabel('Workbench ECU').selectOption('body');
    await composer.getByLabel('ECU supplier').selectOption('alternate');
    await composer.getByLabel('Signal gain').fill('0.5');
    await composer.getByRole('button',{name:'Preview architecture'}).click();
    assert.match(await composer.locator('pre').last().innerText(),/powertrain/);
    await composer.getByRole('button',{name:'Test ECU candidate'}).click();
    assert.match(await composer.locator('pre').first().innerText(),/peripheral/);
    await composer.getByRole('button',{name:'Install architecture while off'}).click();
    await click('Ignition on');await click('Pause');await click('Step 100 ms');
    await composer.getByLabel('Sensor input').selectOption('switch');
    await composer.getByLabel('Sensor value').fill('0');
    await composer.getByRole('button',{name:'Apply live sensor input'}).click();
    await click('Step 100 ms');
    assert.match(await lab.locator('.vehicle-live-cards').innerText(),/Alternate supplier/);
    await click('Ignition off');
    await composer.getByRole('button',{name:'Use reference lab'}).click();
    const counts=await page.locator('section[data-page]').count();
    assert.ok(counts>=10);assert.equal(await page.locator('section[data-page] .vehicle-live-widget').count(),counts);
    await click('Run demonstration');await click('Pause');await click('Reset');
  }finally{if(browser)await browser.close();server.kill();}
});
