// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileWorkspaces} from '../tools/qa-workspace-coverage.mjs';
import {workspacePresetIds,workspacePreset} from '../studio/workspace-presets.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {rankSearch,declaredResources,anchorSeparation,boundedPlot,histogram,validateViewpoint,expandScenario,validateLayout,overlayRows} from '../studio/analysis.mjs';
import {communicationChannels} from '../studio/engineering.mjs';
import {catalogs} from '../studio/i18n-catalogs.mjs';
import {catalogIssues,languages} from '../studio/i18n.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const modules=['studio/analysis.mjs','studio/app.mjs','studio/runtime.mjs','studio/scenario-worker.mjs','studio/project-services.mjs','studio/requirements.mjs','studio/development.mjs','studio/engineering.mjs','studio/measurement-tools.mjs','studio/assistant-workspace.mjs','studio/workspace-presets.mjs','studio/ecu-replacement.mjs','studio/service-allocation.mjs','core/assistant-policy.mjs'];
test('new shell has unique controls, required perspectives and no embedded legacy UI',()=>{
 const html=read('index.html'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 const panelIds=[...html.matchAll(/<section\b[^>]*\bdata-page="([^"]+)"/g)].map(m=>m[1]);reconcileWorkspaces(panelIds,panelIds);assert.equal([...html.matchAll(/data-page="/g)].length,panelIds.length);assert.doesNotMatch(html,/<iframe\b|legacy\/|lab\/workspace\.html|src\/app\.mjs/);assert.equal(existsSync(new URL('../legacy',import.meta.url)),false);for(const file of ['lab/workspace.html','lab/index.html','lab/source-studio.mjs','lab/replay.mjs','requirements/explorer.mjs','src/domain.mjs'])assert.equal(existsSync(new URL('../'+file,import.meta.url)),false,file);
 for(const file of modules)for(const m of read(file).matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),file+': '+m[1]);
 for(const file of [...modules,'studio/style.css'])assert.ok(existsSync(new URL('../'+file,import.meta.url)));
 for(const file of modules)assert.doesNotMatch(read(file),/from ['"][^'"]*(?:legacy\/|lab\/app\.mjs|lab\/workspace\.mjs|src\/app\.mjs)/);
});
const fixture=()=>createWorkspaceServer({router:{profileIds:[],close(){},hasPending:()=>false},scope:{workspaceId:'test-workspace',projectId:'test-project',sessionGeneration:1},token:'a'.repeat(64)});
test('new entrypoint and module assets are served by trusted host without old foundation renderer',async()=>{
 const host=await fixture();try{const root=await fetch(host.origin+'/');assert.equal(root.status,200);assert.match(await root.text(),/Visual vehicle engineering/);
 for(const file of [...modules,'studio/style.css','lab/vehicle-geometry.mjs']){const res=await fetch(host.origin+'/'+file);assert.equal(res.status,200,file);assert.match(res.headers.get('content-security-policy'),/script-src 'self'/);assert.equal((await fetch(host.origin+'/'+file,{method:'POST',body:'{}'})).status,404);}
 for(const file of ['/src/app.mjs','/src/style.css','/src/domain.mjs','/lab/index.html','/lab/workspace.html','/lab/replay.html','/requirements/studio/','/diagnostics/','/runtime/bridge.py'])assert.equal((await fetch(host.origin+file)).status,404,file);
 }finally{await host.close();}
});
let chromium,browserReason='Playwright unavailable';
try{({chromium}=await import('playwright'));browserReason=existsSync(chromium.executablePath())?false:'Chromium binary unavailable';}catch{}
test('new shell browser journey: graph, simulation, recording, drafts and display preferences',{timeout:120000},async t=>{
 if(browserReason){if(process.env.ZARC_REQUIRE_NEXT_STUDIO_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(host.origin+'/');await page.locator('#nav button').first().waitFor();await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Reference EV');
 const discovered=await page.evaluate(()=>({navigation:[...document.querySelectorAll('#nav button')].map(e=>e.dataset.pageId),panels:[...document.querySelectorAll('#pageDeck > section[data-page]')].map(e=>e.dataset.page)}));reconcileWorkspaces(discovered.navigation,discovered.panels);assert.equal(await page.locator('#nativeRun').isDisabled(),true);
 await page.locator('#nav button[data-page-id=architecture]').click();assert.ok(await page.locator('#architectureGraph svg line').count()>0);await page.locator('#architectureGraph g[role=button]').first().click();assert.match(await page.locator('#selectedInfo').textContent(),/ecu-/);
 await page.keyboard.press('Control+k');await page.locator('#commandQuery').fill('Simulation');await page.locator('#commandList button').first().click();await page.locator('#capture').click();await page.locator('#simStep').click();assert.match(await page.locator('#simClock').textContent(),/0\.1 s/);await page.locator('#capture').click();assert.equal(await page.locator('#captureExport').isEnabled(),true);
 await page.locator('#nav button[data-page-id=requirements]').click();await page.locator('#draftId').fill('PRQ-001');await page.locator('#draftStatement').fill('The reference shall expose a vehicle.');await page.locator('#draftAcceptance').fill('The selected reference appears.');await page.locator('#draftApply').click();assert.match(await page.locator('#draftState').textContent(),/1 requirements/);
 await page.locator('#draftSubmit').click();assert.match(await page.locator('#draftState').textContent(),/IN_REVIEW/);assert.equal(await page.locator('#draftApply').isDisabled(),true);
 await page.locator('#nav button[data-page-id=software]').click();await page.locator('#sourceText').fill('int main(void) { return 0; }');await page.locator('#sourceFind').fill('main');await page.locator('#sourceSearch').click();assert.match(await page.locator('#sourceResults').textContent(),/1 matches/);
 await page.locator('#sourceReplace').fill('entry');await page.locator('#sourcePreview').click();assert.match(await page.locator('#sourceResults').textContent(),/1 replacements/);await page.locator('#sourceApply').click();assert.match(await page.locator('#sourceText').inputValue(),/entry/);
 // Large multi-document search must expose every retained result via localized paging.
 const savedSource=await page.locator('#sourceText').inputValue(),needle='pagination_fixture_needle';
 await page.locator('#sourceText').fill(Array(201).fill(needle).join('\n'));
 await page.locator('#sourceFind').fill(needle);await page.locator('#sourceSearchAll').click();
 const results=page.locator('#sourceMatches'),previous=results.locator('[data-table-previous]'),next=results.locator('[data-table-next]');
 assert.equal(await results.locator('tbody tr').count(),200);
 assert.equal(await previous.isDisabled(),true);assert.equal(await next.isEnabled(),true);
 assert.match(await results.getByRole('status').textContent(),/Rows 1–200 of 201/);
 await next.focus();await page.keyboard.press('Enter');
 assert.equal(await results.locator('tbody tr').count(),1);
 assert.match(await results.getByRole('status').textContent(),/Rows 201–201 of 201/);
 assert.equal(await next.isDisabled(),true);assert.equal(await previous.isEnabled(),true);
 assert.equal(await results.locator('.table-wrap').evaluate(e=>e===document.activeElement),true);
 await previous.click();
 assert.equal(await results.locator('tbody tr').count(),200);
 await page.locator('#sourceText').fill(savedSource);
 await page.locator('#sourceFind').fill('entry');await page.locator('#sourceSearchAll').click();
 assert.equal(await results.locator('tbody tr').count(),1);assert.equal(await next.count(),0);
 await page.locator('#nav button[data-page-id=measurement]').click();await page.locator('#inspectCapture').click();assert.match(await page.locator('#recordingInfo').textContent(),/Historical/);assert.equal(await page.locator('#analysisExport').isEnabled(),true);assert.match(await page.locator('#cursorResult').textContent(),/Δt/);
 await page.locator('#toggleExplorer').click();assert.equal(await page.locator('#explorer').isVisible(),false);await page.locator('#toggleExplorer').click();assert.equal(await page.locator('#explorer').isVisible(),true);await page.locator('#leftSplitter').focus();await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#leftSplitter').getAttribute('aria-valuenow'),'220');
 assert.ok(await page.locator('#workspaceTabs [role=tab]').count()>1);await page.locator('#splitPage').selectOption('vehicle');assert.equal(await page.locator('[data-page=vehicle]').isVisible(),true);assert.equal(await page.locator('[data-page=measurement]').isVisible(),true);await page.locator('#splitPage').selectOption('');
 await page.locator('#settings').click();await page.locator('#theme').selectOption('light');await page.locator('#settingsClose').click();assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
 await page.locator('#presentation').click();assert.equal(await page.locator('body').evaluate(b=>b.classList.contains('presentation')),true);await page.keyboard.press('Escape');assert.equal(await page.locator('body').evaluate(b=>b.classList.contains('presentation')),false);
 await page.locator('#nav button[data-page-id=project]').click();await page.locator('#notes').fill('Review scope');
 await page.locator('#nav button[data-page-id=assistant]').click();
 const ai=page.locator('#assistantWorkspace');
 assert.equal(await ai.getByLabel('Enable optional assistant').isChecked(),false);
 assert.equal(await ai.getByRole('button',{name:'Preview selected context'}).isDisabled(),true);
 await ai.getByLabel('Enable optional assistant').check();
 await ai.getByLabel('Allow approved edits to scratch notes only').check();
 await ai.getByRole('button',{name:'Apply session configuration'}).click();
 await ai.getByLabel('notes',{exact:true}).check();
 await ai.getByLabel('Engineering task').selectOption('documentation');
 await ai.getByLabel('Question').fill('Review');
 await ai.getByRole('button',{name:'Preview selected context'}).click();
 await ai.getByRole('button',{name:'Approve preview and run',exact:true}).click();
 await ai.getByRole('button',{name:'Approve change to scratch notes'}).click();
 await page.locator('#nav button[data-page-id=project]').click();
 assert.match(await page.locator('#notes').inputValue(),/Engineering review draft/);
 await page.locator('#nav button[data-page-id=assistant]').click();
 await ai.getByRole('button',{name:'Rollback last scratch edit'}).click();
 await page.locator('#nav button[data-page-id=project]').click();
 assert.equal(await page.locator('#notes').inputValue(),'Review scope');
 await page.locator('#newProject').click();await page.locator('#newName').fill('Second EV');await page.locator('#newForm button[type=submit],#newForm button:not([type])').first().click();await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Second EV');await page.locator('#nav button[data-page-id=assistant]').click();assert.equal(await ai.getByLabel('Enable optional assistant').isChecked(),false);assert.equal(await ai.getByLabel('Question').inputValue(),'');assert.equal(await page.locator('#activeProject option').count(),2);await page.locator('#nav button[data-page-id=software]').click();assert.equal(await page.locator('#sourceText').inputValue(),'');await page.locator('#activeProject').selectOption('0');assert.match(await page.locator('#sourceText').inputValue(),/entry/);await page.locator('#nav button[data-page-id=requirements]').click();assert.match(await page.locator('#draftState').textContent(),/IN_REVIEW/);await page.locator('#commands').click();await page.locator('#commandQuery').fill('ecu-0');await page.locator('#commandQuery').press('Enter');assert.equal(await page.locator('[data-page=vehicle]').isVisible(),true);
 // The hierarchy labels nodes as "kind · name" and never prints the project ECU id, so identity is
 // proven through the selection notice and the hierarchy is checked to reflect the same component.
 const selectionNotice=await page.locator('#notice').textContent();
 const selectedName=selectionNotice.match(/^Selected (.+) · ecu-0 · (?:Enabled|Disabled)$/)?.[1];
 assert.ok(selectedName,'palette selection did not report ecu-0: '+selectionNotice);
 assert.match(await page.locator('#engineeringHierarchy').textContent(),new RegExp(selectedName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 await page.locator('details').filter({hasText:'Precision visualization and viewpoints'}).locator('summary').click();await page.locator('#anchorA').selectOption('ecu-0');await page.locator('#anchorB').selectOption('ecu-1');await page.locator('#measureAnchors').click();assert.match(await page.locator('#anchorResult').textContent(),/configured anchor separation/);
 if(await page.locator('#saveView').isEnabled()){await page.locator('#projection').selectOption('orthographic');await page.locator('#sectionAxis').selectOption('y');await page.locator('#viewName').fill('Section A');await page.locator('#saveView').click();await page.locator('#sectionAxis').selectOption('off');await page.locator('#loadView').click();assert.equal(await page.locator('#sectionAxis').inputValue(),'y');}
 // All admitted source search matches, including those beyond the former 500-row cap, are reachable.
 await page.locator('#nav button[data-page-id=software]').click();
 const denseSource=page.locator('#sourceText'),denseName=page.locator('#sourceName'),denseFind=page.locator('#sourceFind');
 const savedDenseText=await denseSource.inputValue(),savedDenseName=await denseName.inputValue(),denseNeedle='source_full_result_fixture';
 const denseText=Array(601).fill(denseNeedle).join('\n');
 await denseSource.fill(denseText);await denseFind.fill(denseNeedle);await page.locator('#sourceSearchAll').click();
 const denseResults=page.locator('#sourceMatches'),denseNext=denseResults.locator('[data-table-next]');
 for(let i=0;i<3;i++){assert.equal(await denseNext.isEnabled(),true);await denseNext.click();}
 assert.match(await denseResults.getByRole('status').textContent(),/Rows 601–601 of 601/);
 assert.equal(await denseResults.locator('tbody tr').count(),1);
 await denseResults.getByRole('button',{name:'Open match',exact:true}).click();
 assert.deepEqual(await denseSource.evaluate(e=>[e.selectionStart,e.selectionEnd]),[denseText.length-denseNeedle.length,denseText.length]);
 await denseName.fill('renamed-search-fixture.c');
 await denseResults.getByRole('button',{name:'Open match',exact:true}).click();
 assert.equal(await denseName.inputValue(),'renamed-search-fixture.c');
 assert.match(await page.locator('#notice').textContent(),/document.*changed/i);
 await denseFind.fill('');await page.locator('#sourceSearchAll').click();
 assert.equal(await denseResults.locator('tbody tr').count(),0);
 await denseName.fill(savedDenseName);await denseSource.fill(savedDenseText);
 await page.locator('#nav button[data-page-id=hardware]').click();assert.ok(await page.locator('#resourceBars progress').count()>0);assert.match(await page.locator('#observedHardwareSignals').textContent(),/Quality/);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await host.close();}
});

test('presentation calculations preserve declared provenance and bounded plot extrema',()=>{const p={ecus:[{id:'a',name:'A',cpu:100,enabled:true,xyz:[0,0,0]},{id:'b',name:'B',cpu:0,enabled:false,xyz:[3,4,0]}],services:[{ecu:'a',cpu:60}]};assert.equal(declaredResources(p)[0].ratio,.6);assert.equal(declaredResources(p)[1].ratio,null);assert.equal(anchorSeparation(p,'a','b').distance,5);const points=Array.from({length:10000},(_,i)=>({time:i,value:i===5000?100:0})),plot=boundedPlot(points,400);assert.ok(plot.points.length<=400);assert.equal(plot.hi,100);assert.ok(plot.points.some(p=>p.value===100));assert.equal(histogram(points).bins.reduce((n,b)=>n+b.count,0),10000);assert.equal(rankSearch([{label:'Architecture'},{label:'Vehicle',detail:'Architecture'}],'architecture')[0].label,'Architecture');assert.throws(()=>validateViewpoint({alpha:Infinity}));});

test('scenario segments are bounded and non-executable',()=>{const v=expandScenario([{steps:2,throttle:.5},{steps:1,brake:1}]);assert.deepEqual(v,[{throttle:.5},{throttle:.5},{brake:1}]);assert.throws(()=>expandScenario([{steps:2001}]));assert.throws(()=>expandScenario([{steps:1,throttle:2}]));assert.throws(()=>expandScenario([{steps:1,command:'execute'}]));});

test('layout exchange validates tab identity, panel ranges and strips unrelated data',()=>{const v={version:1,page:'vehicle',secondary:'measurement',tabs:['vehicle','measurement'],explorer:210,inspector:248,monitorHeight:150,arrangement:'standard',panels:{explorer:true,inspector:true,monitor:false},secret:'not retained'};const clean=validateLayout(v);assert.equal(clean.secondary,'measurement');assert.equal(Object.hasOwn(clean,'secret'),false);assert.throws(()=>validateLayout({...v,secondary:'vehicle'}));assert.throws(()=>validateLayout({...v,explorer:10000}));assert.throws(()=>validateLayout({...v,tabs:['vehicle','vehicle']}));});

test('communication channel inventory does not merge independent clock domains',()=>{const event=(clockDomain)=>({type:'diagnostic',payload:{kind:'communication',channel:'bus'},timestamp:{clockDomain}});assert.deepEqual(communicationChannels({events:[event('a'),event('a'),event('b')]}),[{channel:'bus',clockDomain:'a'},{channel:'bus',clockDomain:'b'}]);assert.deepEqual(communicationChannels({events:[]}),[]);assert.throws(()=>communicationChannels({events:Array.from({length:65},(_,i)=>event('c'+i))}));});

test('declared twin overlay uses configured allocation and actual service availability',()=>{const p={ecus:[{id:'a',name:'A',cpu:100,enabled:true}],services:[{id:'s',ecu:'a',cpu:30}],links:[]};const r=overlayRows(p,{s:false})[0];assert.equal(r.allocated,30);assert.equal(r.available,0);assert.equal(r.unavailable,1);assert.equal(r.powerLinks,0);});

test('all role presets satisfy the actual Studio layout validator',()=>{for(const id of workspacePresetIds)assert.deepEqual(validateLayout(workspacePreset(id)),workspacePreset(id));});

// PRD-271 (fix lane zarcstudio.ui-p2, 2026-12-24): heading order. Measured on the live Vehicle
// workspace the audit found the sequence H2 "Vehicle explorer", H3, H3, H1 "Vehicle Studio" — the
// only H1 on the page arrived after several lower-level headings because the rails are earlier
// siblings of <main> in the source. .shell is a grid with named areas
// (grid-template-areas:'nav explorer left workbench right inspector'), so source order is free:
// <main> is now the first landmark child and the rails follow it. This asserts the committed
// document order, which is what assistive technology walks; it renders nothing.
test('the shell puts main before the rails and gives every landmark region its own heading',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const shell=html.slice(html.indexOf('<div class="shell">'),html.indexOf('<script type="module"'));
 const order=['<nav id="nav"','<main id="workbench"','<aside class="explorer"','<aside id="inspector"']
  .map(marker=>[marker,shell.indexOf(marker)]);
 for(const [marker,index] of order)assert.ok(index>=0,'missing shell landmark: '+marker);
 const at=index=>order.findIndex(([,i])=>i===index);
 assert.ok(at(html.indexOf('<main id="workbench"'))<at(shell.indexOf('<aside class="explorer"')),
  '<main> must precede the explorer rail in source order, otherwise the rails'+"'"+'s headings outrank the page H1');
 assert.ok(shell.indexOf('<aside class="explorer"')<shell.indexOf('<aside id="inspector"'),
  'the inspector must stay after the explorer so the two complementary regions keep one order');
 // acceptance: no heading below H1 appears before the first H1, at any level
 const firstH1=shell.indexOf('<h1');
 assert.ok(firstH1>=0,'the workbench needs a page heading');
 for(const m of shell.matchAll(/<h([2-6])\b/g))
  assert.ok(m.index>firstH1,'H'+m[1]+' at '+m.index+' precedes the first H1 at '+firstH1);
 // no level skip anywhere in the workbench: an H1 may not be followed by an H3
 const main=shell.slice(shell.indexOf('<main id="workbench"'),shell.indexOf('</main>'));
 const levels=[...main.matchAll(/<h([1-6])\b/g)].map(m=>Number(m[1]));
 for(let i=1;i<levels.length;i+=1)
  assert.ok(levels[i]<=levels[i-1]+1,
   'heading level skip '+levels[i-1]+'->'+levels[i]+' before offset '+main.length+' in <main>');
 // each rail landmark is named by the heading it starts with
 for(const [landmark,heading] of [['<aside class="explorer" id="explorer" aria-labelledby="explorerHeading">','<h2 id="explorerHeading"'],['<aside id="inspector" class="inspector" aria-labelledby="inspectorHeading">','<h2 id="inspectorHeading"']]){
  assert.ok(shell.includes(landmark),landmark+' must name its region from its own heading');
  const start=shell.indexOf(landmark);
  assert.ok(shell.indexOf(heading,start)>start&&shell.indexOf(heading,start)<start+200,
   'the region heading must be the first element of its landmark');
 }
});

// PRD-277 (fix lane zarcstudio.ui-p2, 2026-12-24): undefined acronyms in primary labels.
// The audit's regex census over the rendered body found DBC, ECU, CAN, EDA, CPU, JSON and ReqIF
// on the first screen with 0 inline expansions — a user is asked to "Import CSV / ReqIF" and
// nothing on the page says what ReqIF is. 38 of those labels now carry a title expansion, and
// this assertion keeps new unexpanded ones out: it walks the committed markup, not a render.
// Stated limit: a title is a mouse-hover affordance, so this establishes that an expansion is
// present in the DOM for each labelled acronym, not that every operator can reach it.
const AUDITED_ACRONYMS=['DBC','ECU','CAN','EDA','CPU','JSON','ReqIF'];
const EXPANSIONS={CAN:'controller area network',DBC:'CAN database',ECU:'electronic control unit',
 EDA:'electronic design automation',CPU:'central processing unit',JSON:'JavaScript Object Notation',
 ReqIF:'Requirements Interchange Format'};

test('every audited acronym in a button, label, heading or option has an expansion on that element',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 let checked=0;
 for(const m of html.matchAll(/<(button|label|h1|h2|h3|summary|option)\b([^>]*)>([^<]+)/g)){
  const [,tag,attrs,text]=m;
  const present=AUDITED_ACRONYMS.filter(a=>new RegExp('(^|[^A-Za-z])'+a+'([^A-Za-z]|$)').test(text));
  if(!present.length)continue;
  checked+=1;
  const title=/\btitle="([^"]*)"/.exec(attrs);
  assert.ok(title,'<'+m[1]+'>'+text.trim().slice(0,60)+' uses '+present.join('/')+' with no title expansion');
  for(const acronym of present)
   assert.ok(title[1].includes(EXPANSIONS[acronym]),
    '<'+m[1]+'>'+text.trim().slice(0,60)+' title must expand '+acronym+' as "'+EXPANSIONS[acronym]+'"');
 }
 assert.ok(checked>=27,'the audited acronym population measured 27 labelled elements, got '+checked);
});

// PRD-272 (fix lane zarcstudio.ui-p2, 2026-12-24): live-region de-duplication.
// 107 role="status" nodes shipped in index.html — every engineering panel owned a polite live
// region — so a single guarded action could land in several of them at once, and the cockpit
// badge mirrored #notice as a second announcement of the same string. #notice is now the only
// page-level polite region; per-panel status text is plain text (it stays visible, stays an
// aria-describedby target, and is read when navigated to rather than injected mid-sentence).
// The five scoped role="alert" banners are deliberately kept: they announce validation and
// data-loss failures, and silencing them would be a worse accessibility regression than the
// duplication. Asserted over committed markup; the rendered-DOM count is not measured here.
test('index.html keeps one page-level polite live region',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const status=(html.match(/role="status"/g)||[]).length;
 assert.ok(status<=1,'index.html declares '+status+' role="status" regions; only the page-level #notice may be one');
 assert.match(html,/<span id="notice" role="status" aria-live="polite">/,
  '#notice is the announce() target in studio/app.mjs and must stay a polite live region');
 const alerts=(html.match(/role="alert"/g)||[]).length;
 assert.ok(alerts<=5,'index.html declares '+alerts+' role="alert" banners; new assertive regions need a reason');
 const live=(html.match(/aria-live=/g)||[]).length;
 assert.ok(live<=2,'index.html declares '+live+' explicit aria-live attributes; per-panel status must stay plain');
 // the cockpit badge must no longer mirror #notice as a second live region
 assert.doesNotMatch(html,/<span id="cockpitNotificationBadge"[^>]*role="status"/,
  'the notification badge duplicates the #notice announcement; keep it a plain counter');
});

// PRD-275 (fix lane zarcstudio.ui-p2, 2026-12-24): the explorer rail kept one false identity.
// The audit navigated all eleven workspaces and `.explorer h2` still read "Vehicle explorer" on
// the assistant, requirements and verification workspaces. The rail body is the project-level
// component inventory, selected hierarchy and project overview, which do NOT change per
// workspace, so naming it after the active workspace would be a different false claim: it now
// states its real scope. The heading is the region's accessible name (aria-labelledby=
// "explorerHeading"), so the declaration is exposed to assistive tech, not only visually.
// The vehicle workspace keeps "Vehicle explorer", where the label is accurate.
// Stated limit: asserted over committed markup + catalog data; the rendered rail text is
// unverified because no browser is available in this lane (playwright is not installed).
test('the explorer rail heading declares its cross-workspace scope',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const app=read('studio/app.mjs');
 const heading=/<h2 id="explorerHeading"([^>]*)>([^<]*)<\/h2>/.exec(html);
 assert.ok(heading,'the explorer landmark needs an <h2 id="explorerHeading"> label');
 assert.match(heading[1],/data-i18n="componentExplorerShared"/,
  'the default rail label must be the cross-workspace one, not the vehicle-scoped one');
 assert.match(heading[2],/shared across workspaces/i,
  'the rail must state its real scope in its own heading: got '+JSON.stringify(heading[2]));
 // the workspace-scoped name is still applied where it is true, and it must be re-applied
 // after bindLocale (which rewrites every [data-i18n] node) — renderPages is that funnel.
 const sync=app.slice(app.indexOf('function syncExplorerIdentity'));
 assert.ok(app.includes('function syncExplorerIdentity'),'app.mjs must name the rail from the active workspace');
 assert.ok(sync.startsWith("function syncExplorerIdentity(){const heading=$('explorerHeading');"),
  'the sync must target #explorerHeading');
 assert.ok(/page==='vehicle'\?t\('vehicleExplorer'\):t\('componentExplorerShared'\)/.test(sync),
  'the rail is vehicle-scoped only on the vehicle workspace');
 assert.ok(app.includes("function renderPages(){syncExplorerIdentity();"),
  'syncExplorerIdentity must run first in renderPages, the one funnel every navigation path calls');
 // the label must be localised in all thirteen locales with no catalog drift
 assert.deepEqual(catalogIssues(),[],'catalog parity must stay clean');
 for(const lang of Object.keys(languages)){
  const value=catalogs[lang].componentExplorerShared;
  assert.ok(typeof value==='string'&&value.trim(),lang+': missing componentExplorerShared');
 }
 assert.notEqual(catalogs.de.componentExplorerShared,catalogs.en.componentExplorerShared,
  'the new key must be translated, not copied from English');
 assert.notEqual(catalogs.ar.componentExplorerShared,catalogs.en.componentExplorerShared,'ar');
});

// PRD-278 (fix lane zarcstudio.ui-p2, 2026-12-24): the hero surface was a text page.
// Measured by the audit at 1920x1080 the viewport box started at y=589 (1271x564) and shrank to
// 791x470 at 1440x900 and 631x418 at 1280x800, because two full-width action buttons and a status
// sentence sat above it inside the same page panel. The 3D view is now the first block after the
// page heading, the secondary actions and the description follow it, and the canvas height reserves
// the measured chrome band so the hero occupies the rest of the fold.
// Stated limit: rendered boxes are NOT measured in this lane — no browser, no node_modules — so this
// asserts committed source order and the arithmetic in the height rule, not pixels.
test('the vehicle workspace puts the 3D viewport before its secondary actions',()=>{
 const html=read('index.html');
 const css=read('studio/style.css');
 const start=html.indexOf('<section data-page="vehicle"');
 const section=html.slice(start,html.indexOf('<section data-page=',start+10));
 const heading=section.indexOf('<h1');
 const viewport=section.indexOf('<div class="viewport" id="vehicleViewport">');
 const actions=section.indexOf('<button id="twinTextMode"');
 const status=section.indexOf('<p id="twinTextStatus"');
 assert.ok(heading>=0&&viewport>heading&&actions>viewport&&status>actions,
  'vehicle page order must be H1 -> viewport -> text-mode action -> status: '+[heading,viewport,actions,status].join(','));
 const between=section.slice(heading,viewport);
 assert.ok(!/<(?:button|input|select|details|a)\b/.test(between),'no control may precede the hero: '+between.slice(0,90));
 assert.ok(!/<h[2-6]\b/.test(between),'no lower heading may precede the hero');
 const rule=/\.page\[data-page="vehicle"\] #vehicleViewport:not\(:fullscreen\) canvas\{height:clamp\((\d+)px,calc\(100vh - (\d+)px\),(\d+)px\)\}/.exec(css);
 assert.ok(rule,'the vehicle hero needs one fold-aware height rule');
 assert.ok(Number(rule[2])<=480,'chrome reservation '+rule[2]+'px must leave the hero above a 900px fold');
 assert.ok(Number(rule[1])>=300,'canvas floor '+rule[1]+'px must stay usable on short layouts');
 assert.ok(Number(rule[3])>=700,'canvas ceiling '+rule[3]+'px must not clip a tall column');
 assert.ok(Number(rule[1])<Number(rule[3]),'clamp bounds must be ordered');
 assert.ok(/\.presentation \.page\[data-page="vehicle"\] #vehicleViewport:not\(:fullscreen\) canvas\{height:min\(75vh,800px\)\}/.test(css),
  'presentation mode reserves no chrome band, so its own hero sizing must survive the new rule');
});
