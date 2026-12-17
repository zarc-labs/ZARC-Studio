/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {MeasurementSession,signalKey,exportMeasurementJSON,exportMeasurementCSV} from '../lab/measurement.mjs';

const identity={version:1,workspaceId:'replay-test',projectId:'test-project',sessionGeneration:1,sessionId:'fixture',providerId:'synthetic-fixture',mode:'synthetic'};
const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic replay test fixture, not native evidence'};
const def={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const other={...def,sourceId:'ecu-2',clockDomain:'other'};
const session=new MeasurementSession({identity,provenance,catalog:[def,other],capacity:3});
for(const [sequence,timeMs,value,d] of [[0,0,1,def],[1,10,2,def],[2,5,8,other],[3,20,3,def],[4,30,4,def]])session.append({version:1,identity,sequence,timestamp:{clockDomain:d.clockDomain,timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value}});
const record=session.export();
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:8760/';
 await page.goto(url);await page.locator('#nav button[data-page-id=measurement]').click();await page.locator('details').filter({hasText:'Retained event timeline'}).locator('summary').click();
 const upload=async(name,text)=>page.locator('#measurementOpen').setInputFiles({name,mimeType:name.endsWith('.csv')?'text/csv':'application/json',buffer:Buffer.from(text)});
 const choose=async()=>{await page.waitForFunction(()=>document.querySelector('#eventClock').options.length===2);await page.locator('#eventClock').selectOption('simulation');};
 await upload('fixture.json',exportMeasurementJSON(record));await choose();
 assert.match(await page.locator('#eventSignals').innerText(),/unknown/);
 assert.equal(await page.locator('#eventRows tbody tr').count(),0);
 assert.match(await page.locator('#eventRetention').innerText(),/evicted signal samples: 2/);
 await page.locator('#eventNext').click();assert.equal(await page.locator('#eventRows tbody tr').count(),0);
 await page.locator('#eventClock').selectOption('other');assert.match(await page.locator('#eventSignals').innerText(),/8 m\/s/);
 await page.locator('#eventClock').selectOption('simulation');await page.locator('#eventNext').click();
 assert.match(await page.locator('#eventSignals').innerText(),/3 m\/s/);assert.equal(await page.locator('#eventRows tbody tr').count(),1);
 await page.locator('#eventLast').click();assert.match(await page.locator('#eventSignals').innerText(),/4 m\/s/);
 await page.locator('#eventPrevious').click();assert.match(await page.locator('#eventSignals').innerText(),/3 m\/s/);
 await page.locator('#eventFirst').click();assert.match(await page.locator('#eventSignals').innerText(),/unknown/);
 await upload('fixture.csv',exportMeasurementCSV(record));await page.waitForFunction(()=>document.querySelector('#eventRetention').textContent.startsWith('0 / 3'));await choose();
 await page.locator('#eventLast').click();assert.match(await page.locator('#eventSignals').innerText(),/4 m\/s/);
 await upload('bad.json','{');await page.waitForFunction(()=>document.querySelector('#notice').textContent.length>0&&/JSON|invalid|malformed|unexpected/i.test(document.querySelector('#notice').textContent));assert.match(await page.locator('#eventSignals').innerText(),/4 m\/s/);
 assert.deepEqual(errors,[]);
 console.log('Offline replay browser: JSON/CSV, retained loss, seek, clock isolation and invalid import passed');
}finally{await browser.close();}
