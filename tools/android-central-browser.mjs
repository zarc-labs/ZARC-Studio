// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Run against the Studio loopback server with Playwright and Chromium provisioned.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined});
try{
 const page=await browser.newPage({acceptDownloads:true});const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.STUDIO_ORIGIN||'http://127.0.0.1:8760/');
 await page.locator('#nav button[data-page-id=architecture]').click();
 await page.locator('#androidCentralDemo summary').click();
 const panel=page.locator('#androidCentralDemo');
 const click=name=>panel.getByRole('button',{name,exact:true}).click();
 await panel.getByLabel('Lighting firmware').selectOption('external');
 await click('Generate architecture');
 for(let i=0;i<3;i++)await click('Advance boot');
 await click('Drive');await click('Park');await click('Open door');
 await panel.getByLabel('Sensor',{exact:true}).selectOption('speed');
 await click('Disconnect sensor');await click('Recover sensor');
 await panel.getByLabel('Supplier ECU').selectOption('media');
 await panel.getByLabel('Replacement firmware').selectOption('external');
 await click('Check and replace ECU');await click('Resume driving');
 await panel.getByLabel('Replay event').fill('2');
 const download=page.waitForEvent('download');await click('Export test report');
 const report=JSON.parse(await readFile(await (await download).path(),'utf8'));
 assert.ok(report.regression.every(r=>r.pass));
 assert.ok(report.events.some(e=>e.type==='ecu-replaced'));
 assert.ok(report.events.some(e=>e.type==='sensor-recovered'));
 assert.equal(report.architecture.controllers.find(e=>e.id==='body').provider,'external');
 assert.deepEqual(errors,[]);
 console.log('Android central reference browser journey passed');
}finally{await browser.close();}
