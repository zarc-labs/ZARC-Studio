/* SPDX-License-Identifier: MIT */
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
 const url='http://127.0.0.1:8760/lab/replay.html';
 await page.goto(url);
 const upload=async(name,text)=>page.locator('#recording').setInputFiles({name,mimeType:name.endsWith('.csv')?'text/csv':'application/json',buffer:Buffer.from(text)});
 const choose=async()=>{await page.locator('#controls').waitFor({state:'visible'});await page.locator('#clock').selectOption('simulation');};
 await upload('fixture.json',exportMeasurementJSON(record));await choose();
 assert.match(await page.locator('#signals').innerText(),/unknown/);
 assert.equal(await page.locator('#events tr').count(),0);
 assert.match(await page.locator('#retention').innerText(),/evicted signal samples: 2/);
 await page.locator('#next').click();assert.equal(await page.locator('#events tr').count(),0);
 await page.locator('#clock').selectOption('other');assert.match(await page.locator('#signals').innerText(),/8 m\/s/);
 await page.locator('#clock').selectOption('simulation');await page.locator('#next').click();
 assert.match(await page.locator('#signals').innerText(),/3 m\/s/);
 assert.equal(await page.locator('#events tr').count(),1);
 await page.locator('#last').click();assert.match(await page.locator('#signals').innerText(),/4 m\/s/);
 await page.locator('#previous').click();assert.match(await page.locator('#signals').innerText(),/3 m\/s/);
 await page.locator('#first').click();assert.match(await page.locator('#signals').innerText(),/unknown/);
 await upload('fixture.csv',exportMeasurementCSV(record));await choose();
 await page.locator('#last').click();assert.match(await page.locator('#signals').innerText(),/4 m\/s/);
 await upload('bad.json','{');await page.locator('#status').filter({hasText:'Recording rejected'}).waitFor();
 assert.equal(await page.locator('#controls').isVisible(),false);assert.equal(await page.locator('#signals tr').count(),0);
 assert.deepEqual(errors,[]);
 console.log('Offline replay browser: JSON/CSV, retained loss, seek, clock isolation and invalid import passed');
}finally{await browser.close();}
