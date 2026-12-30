// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Run against the Studio loopback server with Playwright and Chromium provisioned.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export async function runAndroidCentralJourney(page){
 const errors=[];const onError=e=>errors.push(e.message);page.on('pageerror',onError);
 try{
 await page.setViewportSize({width:1600,height:1000});
 const origin=process.env.ZARC_STUDIO_ORIGIN||process.env.STUDIO_ORIGIN||
   'http://127.0.0.1:'+(process.env.ZARC_STUDIO_PORT||'8760');
 await page.goto(origin.replace(/\/$/,'')+'/',{waitUntil:'domcontentloaded'});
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
 }finally{page.off('pageerror',onError);}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 /* Issue 1035. This self-runner used to resolve the bare specifier 'playwright' through
    require.resolve(), which tools/architecture.py does not parse as an import: the file therefore
    carried an unadmitted dependency edge that the manifest invariant could not see, so
    architecture/boundaries.json reported a clean tree while this file quietly depended on an
    unadmitted package. `runAndroidCentralJourney(page)` takes its page as an argument and the
    lab-browser leg always passes one, so this branch only ever ran from a developer shell.
    It now refuses, naming the missing admission, instead of resolving a specifier the manifest
    has never granted. Granting it is an architecture/boundaries.json owner decision, not a
    change this file can make for itself. */
 console.error('android-central-browser: this module is a journey, not a standalone runner.');
 console.error('It needs a Playwright page. The lab-browser leg supplies one by calling');
 console.error('  runAndroidCentralJourney(page)');
 console.error('A direct `node tools/android-central-browser.mjs` is refused because this file holds no');
 console.error('admitted bare-specifier entry for "playwright" in architecture/boundaries.json, so it');
 console.error('cannot launch a browser of its own. Add that admission (owner decision) and this refusal');
 console.error('can become a real launcher.');
 process.exit(2);
}
