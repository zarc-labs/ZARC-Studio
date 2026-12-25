// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Run against the local static server: the documented loopback origin http://127.0.0.1:8760 by default
   (npm start), or ZARC_STUDIO_ORIGIN / ZARC_STUDIO_PORT to reach one on another port. No GPU result is
   inferred. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createProject,serializeProject} from '../lab/project.mjs';
import {ecu} from '../lab/domain.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {Project} from '../lab/domain.mjs';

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
const browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--disable-dev-shm-usage']});
const ctx=await browser.newContext({locale:'en-US',viewport:{width:1600,height:1000},reducedMotion:'reduce'}),page=await ctx.newPage(),requests=[],errors=[],external=[];
page.on('request',req=>requests.push(req.url()));page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return route.continue();external.push(u.origin);return route.abort();});
try{
 await page.goto(origin+'/#workspace=software');
 await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0);
 assert.equal(await page.locator('[data-page=software]').isVisible(),true);
 assert.equal(requests.filter(u=>u.includes('/babylonjs/babylon.js')).length,0);
 assert.equal(requests.filter(u=>u.endsWith('/lab/renderer.mjs')).length,0);
 await page.locator('#nav button[data-page-id=vehicle]').click();
 await page.waitForFunction(()=>performance.getEntriesByName('studio-renderer-ready').length>0||performance.getEntriesByName('studio-renderer-unavailable').length>0,{},{timeout:60000});
 assert.equal(requests.filter(u=>u.includes('/babylonjs/babylon.js')).length,1);
 await page.locator('#nav button[data-page-id=architecture]').click();
 const p=createProject({name:'WP09 large graph',kind:'EV',architecture:'zonal'});
 for(let i=p.ecus.length;i<65;i++)p.ecus.push(ecu('ecu-'+i,'Large graph controller '+i,0,0,20));
 p.links=[];for(let i=0;i<65;i++)for(let j=1;j<=4;j++)p.links.push({from:p.ecus[i].id,to:p.ecus[(i+j)%65].id,kind:'network'});
 const data=serializeProject(p);const sim=createReferenceSimulation(new Project(p),{vehicleModel:'si-motion/1'});sim.close();
 await page.locator('#openProject').setInputFiles({name:'wp09-graph.json',mimeType:'application/json',buffer:Buffer.from(data)});
 await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='WP09 large graph',{},{timeout:30000});
 const graph=page.locator('#architectureGraph');
 assert.equal(await graph.locator('svg [data-ecu-id]').count(),32);
 await graph.locator('[data-graph-next]').click();assert.equal(await graph.locator('svg [data-ecu-id]').count(),32);
 await graph.locator('[data-graph-next]').click();assert.equal(await graph.locator('svg [data-ecu-id]').count(),1);
 assert.equal(await graph.locator('svg [data-ecu-id]').getAttribute('data-ecu-id'),'ecu-64');
 const links=page.locator('#connectionList');assert.equal(await links.locator('tbody tr').count(),200);
 await links.locator('[data-table-next]').click();assert.equal(await links.locator('tbody tr').count(),60);
 await links.locator('[data-table-previous]').click();assert.equal(await links.locator('tbody tr').count(),200);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({status:'PASS',origin,scope:'browser lazy loading and bounded graph/table navigation',renderer:await page.locator('#renderState').textContent(),acceptance:'NOT RUN'}));
}finally{await ctx.close();await browser.close();}
