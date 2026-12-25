// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Isolated browser component regression on the local Studio origin.
 * Requires reviewed Playwright/Chromium and a static server: the documented loopback origin
 * http://127.0.0.1:8760 by default (npm start), or ZARC_STUDIO_ORIGIN / ZARC_STUDIO_PORT to reach one
 * on another port. No physical qualification. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
// LEAD-045: environment-driven origin, the same knobs and validating throw as tools/browser-smoke.mjs:35-38,
// so a concurrent run on a different port drives THIS checkout instead of reading a foreign tree. The
// DEFAULT stays the documented loopback origin because that is the origin `npm start` and every CI browser
// leg serve; `node tools/serve.mjs 0` prints the port it actually bound.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin();
// LEAD-045: answer an unreachable or foreign server with the origin and the remedy, before any browser
// process is launched, instead of with a navigation timeout.
{const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');}
const browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined});
const context=await browser.newContext({viewport:{width:1600,height:1000}}),page=await context.newPage(),errors=[];
page.on('pageerror',error=>errors.push(String(error.message)));
try{
 await page.goto(origin+'/#workspace=software');
 await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0);
 await page.evaluate(async()=>{
  const {mountVirtualWindow}=await import('/studio/virtual-window.mjs');
  const host=document.createElement('main');document.body.replaceChildren(host);
  globalThis.wp09Chosen=[];globalThis.wp09Mount=kind=>{
   const view=mountVirtualWindow({count:20000,kind,columns:['ID','Value'],label:'WP09 fixture',read:(start,length)=>Array.from({length},(_,i)=>[start+i,'Value '+(start+i)]),renderRow:row=>{const el=document.createElement('div');el.textContent=row.join(' / ');return el;},onChoose:(_row,index)=>globalThis.wp09Chosen.push(index)});
   host.replaceChildren(view.root);view.refresh();globalThis.wp09View=view;
  };globalThis.wp09Mount('listbox');
 });
 const list=page.getByRole('listbox',{name:'WP09 fixture'});await list.focus();
 await list.press('End');await list.press('Enter');assert.equal(await page.evaluate(()=>globalThis.wp09Chosen.at(-1)),19999);
 assert.equal(await page.locator('[aria-posinset="20000"]').count(),1);
 assert.ok(await page.locator('.wp09-virtual-row').count()<32);
 await list.press('Home');await list.press('Enter');assert.equal(await page.evaluate(()=>globalThis.wp09Chosen.at(-1)),0);
 await list.press('ArrowDown');await list.press('Enter');assert.equal(await page.evaluate(()=>globalThis.wp09Chosen.at(-1)),1);
 await page.evaluate(()=>{globalThis.wp09Mount('table');globalThis.wp09View.viewport.scrollTop=globalThis.wp09View.viewport.scrollHeight;});
 await page.waitForFunction(()=>document.querySelector('.wp09-virtual-row:last-child')?.textContent.includes('19999'));
 assert.ok(await page.locator('.wp09-virtual-row').count()<32);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',origin,scope:'20,000-item isolated virtual component, keyboard and scroll; not full integrated app acceptance',acceptance:'NOT RUN'}));
}finally{await context.close();await browser.close();}
