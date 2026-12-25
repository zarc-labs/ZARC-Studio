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
// LEAD-045: the origin is environment-driven, so a lane that serves its own worktree on another port can
// point this instrument at it instead of reading a foreign tree as a product defect. Same knobs and same
// validating throw as tools/browser-smoke.mjs:35-38. The DEFAULT stays the documented loopback origin
// because .github/workflows/replay-browser.yml serves 8760 and tests/dev-server-compression.test.mjs:216
// pins that literal; override with ZARC_STUDIO_ORIGIN (full URL) or ZARC_STUDIO_PORT (loopback port), and
// `node tools/serve.mjs 0` prints the port it actually bound.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin();
// LEAD-045: an unreachable or foreign server is a harness condition, so answer it with the origin and the
// remedy before a browser is launched, rather than with a navigation timeout.
{const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');}
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=origin+'/';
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
 console.log('Offline replay browser: JSON/CSV, retained loss, seek, clock isolation and invalid import passed',{origin,errors:errors.length});
}finally{await browser.close();}
