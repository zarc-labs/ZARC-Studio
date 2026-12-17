/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Diagnostics virtual-session start control regression (audit 2026-12-17 item 5).
 * The studio surface used to hand the whole virtual environment to the session
 * state machine; the session model's exact-shape target check refused it, so
 * "Start session" was a silent no-op behind a transient notice. These tests
 * prove the closed diagnosticTarget() wiring and, when a browser is available,
 * that the real control gives an actionable status line. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync} from 'node:fs';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {createDiagnosticSession,RESPONSE} from '../diagnostics/session.mjs';
import {createVirtualDiagnosticEnvironment} from '../diagnostics/injection.mjs';

const ecus=[{id:'ecu-0',label:'zonal controller 1'},{id:'ecu-1',label:'zonal controller 2'},{id:'ecu-2',label:'zonal controller 3'}];
const channels=ecus.map((e,index)=>({id:'ch-'+index,ecuId:e.id,unit:['m/s','kWh','%'][index%3],nominal:[10,1,80][index%3],tolerance:2,dtcCode:['100001','200002','300003'][index%3]}));
const environment=()=>createVirtualDiagnosticEnvironment({environmentId:'studio-diag-test',ecus,channels});

test('the session model admits the closed diagnosticTarget surface the studio wiring now passes',()=>{
 const env=environment();
 const session=createDiagnosticSession({sessionId:'studio-session',target:env.diagnosticTarget(),informationClass:'SIMULATED'});
 const response=session.request('session-control',{action:'start'},0);
 assert.equal(response.response,RESPONSE.positive);
 assert.equal(response.state,'active');
 assert.equal(session.state,'active');
 assert.equal(session.requestLog.length,1);
});

test('the session model still refuses a whole environment as target (the old silent-noop wiring)',()=>{
 const env=environment();
 assert.throws(()=>createDiagnosticSession({sessionId:'studio-session',target:env,informationClass:'SIMULATED'}),TypeError);
});

// ------------------------------------------------------------------ guarded browser journey
const fixture=()=>createWorkspaceServer({router:{profileIds:[],close(){},hasPending:()=>false},scope:{workspaceId:'diag-session-workspace',projectId:'diag-session-project',sessionGeneration:1},token:'a'.repeat(64)});
let chromium,launchOptions=null,browserReason='Playwright unavailable';
try{
 ({chromium}=await import('playwright'));
 const pinned=chromium.executablePath();
 if(existsSync(pinned))launchOptions={headless:true,executablePath:pinned,args:['--no-sandbox','--disable-dev-shm-usage']};
 else{
  // The pinned Chromium download may be absent while a newer cached build exists
  // (mirrors tests/w2-ux-completion.test.mjs): prefer the newest cached chromium-* build.
  const cache=process.env.LOCALAPPDATA?.split('\\').join('/')+'/ms-playwright';
  const builds=existsSync(cache??'')?readdirSync(cache).filter(n=>/^chromium-\d+$/.test(n)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1])):[];
  const exe=builds.map(n=>cache+'/'+n+'/chrome-win64/chrome.exe').find(p=>existsSync(p));
  if(exe)launchOptions={headless:true,executablePath:exe,args:['--no-sandbox','--disable-dev-shm-usage']};
  else browserReason='Chromium binary unavailable';
 }
}catch(e){browserReason='Playwright unavailable: '+e?.message;}
if(launchOptions)browserReason='';

test('the virtual session start control reports an actionable state in the real shell',{timeout:120000},async t=>{
 if(browserReason){if(process.env.ZARC_REQUIRE_W2_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  await page.goto(host.origin+'/');
  await page.locator('#nav button').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Reference EV');
  await page.locator('#nav button[data-page-id="diagnostics"]').click();
  await page.waitForFunction(()=>document.querySelector('#panel-diagnostics')?.hidden===false);
  // The panel is a collapsed <details> like the rest of the shell; open it
  // through its summary (the real user flow) before driving its controls.
  await page.locator('#diagSessionPanel summary').click();
  await page.waitForFunction(()=>document.querySelector('#diagSessionPanel')?.open===true);
  await page.locator('#diagSessionStart').click();
  await page.waitForFunction(()=>document.querySelector('#diagSessionStatus').textContent.startsWith('Session active'));
  const status=await page.locator('#diagSessionStatus').textContent();
  assert.match(status,/Session active · kind default · 1 logged requests · SIMULATED, acceptance NOT RUN/);
  const result=await page.locator('#diagSessionResult').textContent();
  assert.match(result,/"response":\s*0/);
  assert.match(result,/"state":\s*"active"/);
  // A second start must refuse visibly ("Session already active"), never as silence.
  await page.locator('#diagSessionStart').click();
  await page.waitForFunction(()=>document.querySelector('#diagSessionResult').textContent.includes('Session already active'));
  assert.match(await page.locator('#diagSessionStatus').textContent(),/Session active/);
  // Stop must be equally visible.
  await page.locator('#diagSessionStop').click();
  await page.waitForFunction(()=>document.querySelector('#diagSessionStatus').textContent.startsWith('Session offline'));
  assert.deepEqual(errors,[],'no uncaught page errors during the session journey');
 }finally{
  await browser?.close();
  host.close();
 }
});