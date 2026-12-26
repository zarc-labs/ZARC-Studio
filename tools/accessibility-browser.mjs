// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WP06: exact-source browser accessibility candidate, never a conformance claim. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import axe from 'axe-core';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
// LEAD-045: environment-driven origin so a concurrent lane can drive its own server. The default stays the
// documented loopback origin because .github/workflows/wp06-accessibility.yml serves 8760; override with
// ZARC_STUDIO_ORIGIN (full URL) or ZARC_STUDIO_PORT (loopback port), the same knobs tools/browser-smoke.mjs
// reads, and `node tools/serve.mjs 0` prints the port it bound.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin();
const output=mkdtempSync((mkdirSync('build/browser',{recursive:true}),'build/browser/accessibility-'));
const report={schema:'zarc-studio.accessibility/1',origin,revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),axeVersion:axe.version,startedAt:new Date().toISOString(),conformance:'NOT ESTABLISHED',manualAssistiveTechnology:'NOT RUN',checks:[],scans:[],sources:{},errors:[]};
let browser,page;
// A showModal() dialog makes the rest of the document inert, so one failed keyboard assertion
// would otherwise leave the dialog open and turn a single defect into a cascade of unrelated
// failures. Recovery closes overlays after the verdict is recorded and changes no assertion.
const resetOverlays=async(activePage)=>{
  try{
    const closed=await activePage.evaluate(()=>{const dialogs=[...document.querySelectorAll('dialog[open]')];for(const dialog of dialogs)dialog.close();return {closed:dialogs.length,remaining:document.querySelectorAll('dialog[open]').length};});
    return {...closed,result:closed.remaining?'FAIL':closed.closed?'PASS':'NOT NEEDED'};
  }catch(error){return {result:'FAIL',error:String(error.stack??error)};}
};
const check=async(id,fn,activePage=page,checks=report.checks)=>{try{const observations=await fn();checks.push({id,result:'PASS',observations});}catch(e){const finding={id,result:'FAIL',error:String(e.stack??e)};checks.push(finding);finding.recovery=await resetOverlays(activePage);}};
const views=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant'];
const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'];
try{
 // LEAD-045: name the origin on the preflight and the byte-match assertions: a shared port held by another
 // worktree is a harness collision, and it must read that way instead of as an accessibility defect.
 const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');
 for(const path of ['index.html','studio/app.mjs','studio/style.css']){const disk=readFileSync(path),res=await fetch(origin+'/'+path);assert.equal(res.status,200,path+' from '+origin);assert.deepEqual(Buffer.from(await res.arrayBuffer()),disk,path+' served by '+origin+' differs from the bytes in this checkout; if another worktree owns that port, re-run against your own with ZARC_STUDIO_PORT');report.sources[path]=createHash('sha256').update(disk).digest('hex');}
 browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:1600,height:1000},locale:'en-US',reducedMotion:'reduce',acceptDownloads:true,serviceWorkers:'block'});page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||['data:','blob:'].includes(u.protocol)?route.continue():route.abort();});
 const press=async(id,key='Enter')=>{await page.locator('#'+id).focus();await page.keyboard.press(key);};
 // Confirmation belongs to one action. Always remove the listener, even if the
 // action did not display a prompt. Capture handler failures instead of allowing
 // rejected event callbacks to terminate the process before the report is written.
 const confirmAction=async(id,message)=>{
   let seen=0,actual='',completion;
   const handler=dialog=>{
     seen++;actual=dialog.message();
     completion=(async()=>{
       if(dialog.type()!=='confirm'||actual!==message){
         await dialog.dismiss();return {error:'Unexpected '+dialog.type()+' prompt: '+actual};
       }
       await dialog.accept();return {};
     })().catch(error=>({error:String(error.stack??error)}));
   };
   page.on('dialog',handler);
   try{
     await press(id);
     const outcome=completion?await completion:{};
     assert.equal(seen,1,'Expected one confirmation for '+id);
     assert.equal(actual,message);
     assert.equal(outcome.error,undefined,outcome.error);
   }finally{
     page.off('dialog',handler);
     if(completion)await completion;
   }
 };
 const go=async id=>{await page.locator('#nav button[data-page-id='+id+']').focus();await page.keyboard.press('Enter');assert.ok(await page.locator('[data-page='+id+']').isVisible());};
 const scan=async label=>{try{await page.evaluate(axe.source);const result=await page.evaluate(tags=>window.axe.run(document,{runOnly:{type:'tag',values:tags}}),tags);report.scans.push({label,violations:result.violations,incomplete:result.incomplete,passes:result.passes.map(r=>r.id),inapplicable:result.inapplicable.map(r=>r.id)});}catch(e){report.scans.push({label,error:String(e)});}};
 await page.goto(origin+'/');await page.waitForFunction(()=>document.querySelector('#nav')?.children.length===11);
 // LEAD-044: this used to wait for the ABSENCE of a literal the application stopped writing, so it returned
 // on the first frame while the renderer was still initialising and the axe scans ran a frame early. It now
 // waits for a TERMINAL machine state — the same list studio/app.mjs paints through paintRenderHooks, pinned
 // by tests/graphics-runtime-engine.test.mjs — and the renderer facts come off the non-localised hooks, never
 // off user-facing copy.
 await page.waitForFunction(()=>['idle','running','unavailable'].includes(document.querySelector('#renderState').dataset.renderState),{},{timeout:60000});
 report.rendererState=await page.locator('#renderState').getAttribute('data-render-state');
 report.renderer=await page.locator('#renderState').getAttribute('data-engine');
 report.rendererStatusLine=await page.locator('#renderState').textContent();
 report.engineMissing=await page.locator('#renderState').getAttribute('data-engine-missing')==='true';
 await check('admitted-3d-engine-installed',async()=>{
   // STUDIO-REV-000008 parity with the smoke: a skipped dependency install is refused, and it is refused off
   // the machine flag rather than off the localised sentence the app no longer writes.
   assert.equal(report.engineMissing,false,'the admitted 3D engine is not installed in this checkout; run npm ci --ignore-scripts before the accessibility checks');
   assert.ok(['idle','running','unavailable'].includes(String(report.rendererState)),'the renderer lifecycle must end on a terminal machine state, got '+JSON.stringify(report.rendererState));
   return {rendererState:report.rendererState,engine:report.renderer,engineMissing:report.engineMissing,scope:'Render lifecycle read from the data-render-state/data-engine hooks; axe scans run after it settles'};
 });
 report.browser=await browser.version();
 await check('modal-recovery-regression',async()=>{
   const fixture=await context.newPage(),findings=[];
   try{
     await fixture.setContent('<button id="next">Next</button><dialog id="fixture"><button>Close</button></dialog>');
     await check('deliberately-failing-fixture',async()=>{
       await fixture.locator('#fixture').evaluate(dialog=>dialog.showModal());
       throw new Error('expected fixture failure');
     },fixture,findings);
     assert.equal(findings[0].result,'FAIL');
     assert.match(findings[0].error,/expected fixture failure/);
     assert.deepEqual(findings[0].recovery,{closed:1,remaining:0,result:'PASS'});
     assert.equal(await fixture.locator('dialog[open]').count(),0);
     await fixture.locator('#next').focus();
     assert.equal(await fixture.locator(':focus').getAttribute('id'),'next');
     assert.equal((await resetOverlays(fixture)).result,'NOT NEEDED');
     const refused=await resetOverlays({evaluate:async()=>{throw new Error('fixture recovery failure');}});
     assert.equal(refused.result,'FAIL');
     assert.match(refused.error,/fixture recovery failure/);
     return {isolatedFixture:'PASS',originalFailurePreserved:true,subsequentFocusRestored:true};
   }finally{await fixture.close();}
 });
 await check('skip-link-from-document-start',async()=>{await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').getAttribute('class'),'skip');await page.keyboard.press('Enter');assert.equal(await page.locator(':focus').getAttribute('id'),'workbench');});
 for(const view of views){await check('keyboard-navigation-'+view,()=>go(view));await scan('dark/'+view);}
 await check('contextual-quick-start',async()=>{
   const project=await page.locator('#projectTitle').textContent(),guides=new Map();
   for(const view of views){
     await go(view);
     const label=await page.locator('#nav button[data-page-id='+view+']').textContent();
     await press('quickStart');
     assert.equal(await page.locator('#quickContextTitle').textContent(),label);
     assert.equal(await page.locator('#quickContextList').getAttribute('data-help-page'),view);
     const items=await page.locator('#quickContextList li').allTextContents();
     assert.ok(items.length>=3,view);
     assert.ok(items.every(item=>item.trim()&&!/^\[[^\]]+\]$/.test(item)),view);
     guides.set(view,items.join('\n'));
     await page.keyboard.press('Escape');
     assert.equal(await page.locator('#quickDialog').isVisible(),false);
     assert.equal(await page.locator(':focus').getAttribute('id'),'quickStart');
     assert.equal(await page.locator('#projectTitle').textContent(),project);
   }
   assert.equal(new Set(guides.values()).size,views.length);
   await press('commands');
   await page.locator('#commandQuery').fill('Quick start');
   const command=page.locator('#commandList button').filter({hasText:'Quick start'});
   assert.equal(await command.count(),1);
   await command.click();
   assert.ok(await page.locator('#quickDialog').isVisible());
   assert.equal(await page.locator('#quickContextList').getAttribute('data-help-page'),'assistant');
   await page.keyboard.press('Escape');
   return {workspaces:views.length,distinctGuides:guides.size};
 });
 await check('tab-roving-reorder-close-focus',async()=>{await go('vehicle');await go('architecture');await press('tab-architecture','Home');assert.equal(await page.locator(':focus').getAttribute('id'),'tab-vehicle');await press('tabLater');assert.equal(await page.locator(':focus').getAttribute('id'),'tab-vehicle');const tabs=await page.getByRole('tab').allTextContents();assert.notEqual(tabs[0],'Vehicle');await press('tabClose');assert.equal(await page.getByRole('tab',{name:'Vehicle',exact:true}).count(),0);assert.equal(await page.locator(':focus').getAttribute('role'),'tab');});
 await check('architecture-alternative-selection-focus',async()=>{await go('architecture');const b=page.locator('#architectureComponents button').first();const id=await b.getAttribute('data-ecu-id');await b.focus();await page.keyboard.press('Space');assert.equal(await page.locator(':focus').getAttribute('data-ecu-id'),id);assert.equal(await page.locator(':focus').getAttribute('aria-pressed'),'true');assert.match(await page.locator('#notice').textContent(),/Selected/);return await page.locator('#architectureComponents').ariaSnapshot();});
 await check('keyboard-splitter',async()=>{await press('leftSplitter','Home');assert.equal(await page.locator('#leftSplitter').getAttribute('aria-valuenow'),'160');await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#leftSplitter').getAttribute('aria-valuenow'),'170');await page.keyboard.press('End');assert.equal(await page.locator('#leftSplitter').getAttribute('aria-valuenow'),'340');});
 await check('split-without-drag',async()=>{await go('architecture');await page.locator('#splitPage').selectOption('vehicle');assert.ok(await page.locator('[data-page=vehicle]').isVisible());assert.equal(await page.locator('[data-page=vehicle]').getAttribute('role'),'region');assert.equal(await page.locator('[data-page=architecture]').getAttribute('role'),'tabpanel');assert.equal(await page.locator('#tab-vehicle').getAttribute('aria-selected'),'false');await scan('split-architecture-vehicle');await page.locator('#splitPage').selectOption('');});
 for(const [opener,dialog] of [['quickStart','quickDialog'],['newProject','newDialog'],['commands','commandDialog'],['settings','settingsDialog']]){await check('dialog-'+dialog,async()=>{await press(opener);const d=page.locator('#'+dialog);assert.ok(await d.isVisible());assert.ok(await d.getAttribute('aria-labelledby'));const snapshot=await d.ariaSnapshot();for(let i=0;i<25;i++){await page.keyboard.press('Tab');assert.ok(await d.evaluate(e=>e.contains(document.activeElement)));}for(let i=0;i<25;i++){await page.keyboard.press('Shift+Tab');assert.ok(await d.evaluate(e=>e.contains(document.activeElement)));}await scan('dialog/'+dialog);await page.keyboard.press('Escape');assert.equal(await d.isVisible(),false);assert.equal(await page.locator(':focus').getAttribute('id'),opener);return snapshot;});}
 await check('presentation-preserves-workbench-and-accessible-camera',async()=>{
   await go('architecture');await page.locator('#splitPage').selectOption('software');
   const tabs=await page.locator('#workspaceTabs [role=tab]').allTextContents();
   const title=await page.locator('#projectTitle').textContent();
   await press('presentation');
   assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('presentation')),true);
   assert.ok(await page.locator('[data-page=vehicle]').isVisible());
   assert.equal(await page.locator('[data-page=architecture]').isVisible(),false);
   for(const id of ['twinTextMode','twinTextExport','vehicleView','camera','studioLighting','quality'])assert.ok(await page.locator('#'+id).isVisible(),id);
   await page.locator('#vehicleView').selectOption('solid');
   await page.locator('#camera').selectOption('front');
   assert.equal(await page.locator('#vehicleView').inputValue(),'solid');
   assert.equal(await page.locator('#camera').inputValue(),'front');
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('presentation')),false);
   assert.ok(await page.locator('[data-page=architecture]').isVisible());
   assert.ok(await page.locator('[data-page=software]').isVisible());
   assert.equal(await page.locator('#splitPage').inputValue(),'software');
   assert.deepEqual(await page.locator('#workspaceTabs [role=tab]').allTextContents(),tabs);
   assert.equal(await page.locator('#projectTitle').textContent(),title);
   assert.equal(await page.locator(':focus').getAttribute('id'),'presentation');
   await page.locator('#splitPage').selectOption('');
   await go('vehicle');await page.locator('#vehicleView').selectOption('xray');await page.locator('#camera').selectOption('engineering');
   return {restored:true,accessibleCamera:true,projectUnchanged:true};
 });
 await check('command-keyboard-result',async()=>{await press('commands');await page.locator('#commandQuery').fill('architecture');await page.keyboard.press('ArrowDown');assert.ok(await page.locator('#commandList button:focus').count());await page.keyboard.press('Enter');assert.ok(await page.locator('[data-page=architecture]').isVisible());});
 await check('form-native-required-validation',async()=>{await press('newProject');await page.locator('#newName').fill('');await page.locator('#newForm button').first().focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#newName').evaluate(e=>e.validity.valueMissing),true);assert.ok(await page.locator('#newName').evaluate(e=>e.validationMessage.length>0));assert.equal(await page.locator(':focus').getAttribute('id'),'newName');await page.keyboard.press('Escape');});
 await check('live-recording-table-alternative',async()=>{await go('simulation');await press('simReset');await press('capture');await press('simStep');await press('capture');await press('liveTableRefresh');assert.ok(await page.locator('#liveSampleTable tbody tr').count()>0);assert.match(await page.locator('#liveTableStatus').textContent(),/Snapshot of/);await go('measurement');await press('inspectCapture');assert.match(await page.locator('#recordingInfo').textContent(),/Historical/);await scan('measurement/recording');});
 await check('freeze-reference-display-independent-of-execution',async()=>{await go('simulation');await press('simReset');await press('simStep');await press('holdReferenceDisplay');const held=await page.locator('#referenceDisplayState').textContent(),metrics=await page.locator('#metrics').textContent(),actual=await page.locator('#simClock').textContent();await press('simStep');assert.equal(await page.locator('#metrics').textContent(),metrics);assert.equal(await page.locator('#referenceDisplayState').textContent(),held);assert.notEqual(await page.locator('#simClock').textContent(),actual);await press('holdReferenceDisplay');assert.equal(await page.locator('#holdReferenceDisplay').getAttribute('aria-pressed'),'false');await press('holdReferenceDisplay');await press('simReset');assert.equal(await page.locator('#holdReferenceDisplay').getAttribute('aria-pressed'),'false');});
 await check('text-focused-twin',async()=>{await go('vehicle');await press('twinTextMode');assert.equal(await page.locator('#vehicleViewport').isVisible(),false);assert.equal(await page.locator('#twinTextMode').getAttribute('aria-pressed'),'true');const download=page.waitForEvent('download');await press('twinTextExport');assert.equal((await download).suggestedFilename(),'zarc-vehicle-engineering-description.json');await press('twinTextMode');assert.equal(await page.locator('#vehicleViewport').isVisible(),true);});
 await check('local-asset-inspection-without-renderer',async()=>{await go('vehicle');const panel=page.locator('#assetTextPanel');await panel.locator('summary').focus();await page.keyboard.press('Enter');await page.locator('#assetTextFile').setInputFiles('examples/lab-asset.glb');await page.waitForFunction(()=>document.querySelector('#assetTextStatus').textContent.startsWith('Inspection complete'));assert.ok(await page.locator('#assetTextMeshes tbody tr').count()>0);const dl=page.waitForEvent('download');await press('assetTextDownload');assert.equal((await dl).suggestedFilename(),'zarc-inspected-geometry.json');await press('assetTextClear');assert.equal(await page.locator('#assetTextMeshes tbody tr').count(),0);});
 await check('numeric-camera-without-gestures',async()=>{await go('vehicle');await page.locator('details').filter({hasText:'Precision visualization and viewpoints'}).locator('summary').focus();await page.keyboard.press('Enter');if(await page.locator('#cameraRead').isDisabled()){assert.equal(await page.locator('#renderFallback').isVisible(),true);throw Error('Renderer unavailable; numerical camera execution not verified');}await press('cameraRead');await page.locator('#cameraRadius').fill('8');await press('cameraApply');assert.equal(await page.locator('#cameraStatus').textContent(),'Camera values applied.');await press('cameraRead');assert.equal(Number(await page.locator('#cameraRadius').inputValue()),8);await page.locator('#cameraRadius').fill('99');await press('cameraApply');assert.equal(await page.locator('#cameraRadius').getAttribute('aria-invalid'),'true');});
 // Locale selection commits its preference synchronously, but the catalog arrives asynchronously.
 // Wait for the expected rendered values, not the dialog closing or a fixed sleep. Always
 // restore English so a failure in this check cannot invalidate the later English selectors.
 await check('localized-accessibility-controls',async()=>{
   const selectLocale=async code=>{
     await press('settings');
     await page.locator('#interfaceLanguage').selectOption(code);
     await press('settingsClose');
   };
   const expectText=async (id,expected)=>{
     await page.waitForFunction(({id,expected})=>document.getElementById(id)?.textContent===expected,{id,expected});
     assert.equal(await page.locator('#'+id).textContent(),expected);
   };
   let failure;
   try{
     await selectLocale('de');
     await expectText('tabEarlier','Tab nach vorne verschieben');
     await expectText('twinTextMode','Textorientierter Fahrzeug-Arbeitsbereich');
     await expectText('holdReferenceDisplay','Referenzanzeige einfrieren');
     await expectText('nativeDocumentAccept','Geprüfte Konfiguration öffnen');
     await expectText('nestedDockToggle','Verschachtelte Fensteranordnung aktivieren');
     assert.equal(await page.locator('html').getAttribute('lang'),'de');
     await selectLocale('ar');
     assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
     await expectText('cameraRead','قراءة قيم الكاميرا الحالية');
     await expectText('holdReferenceDisplay','تجميد العرض المرجعي');
     await expectText('mediaTranscriptDownload','تنزيل النص المرافق العادي');
   }catch(error){failure=error;}
   try{
     if(await page.locator('#settingsDialog').isVisible())await press('settingsClose');
     await selectLocale('en');
     await expectText('tabEarlier','Move tab earlier');
     assert.equal(await page.locator('html').getAttribute('lang'),'en');
     assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
   }catch(recovery){
     if(failure)throw Error(String(failure.stack??failure)+'\nLocale recovery failed: '+String(recovery.stack??recovery));
     throw recovery;
   }
   if(failure)throw failure;
 });
 await check('nested-dock-keyboard-resize-and-focus',async()=>{await go('vehicle');await go('architecture');await press('nestedDockToggle');try{const group=page.locator('.nested-group').filter({has:page.locator('#nested-tab-architecture')});await group.getByRole('button',{name:'Split right',exact:true}).focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.nested-group').count(),2);const slider=page.getByRole('separator',{name:'Resize nested horizontal split'});assert.ok(await slider.getAttribute('aria-controls'));const before=Number(await slider.getAttribute('aria-valuenow'));const increase=page.getByRole('button',{name:'+ Increase first pane size by 5 percentage points',exact:true});await increase.focus();await page.keyboard.press('Enter');assert.equal(Number(await slider.getAttribute('aria-valuenow')),before+5);assert.equal(await page.locator(':focus').getAttribute('data-dock-focus'),await increase.getAttribute('data-dock-focus'));await slider.focus();await page.keyboard.press('Home');assert.equal(await slider.getAttribute('aria-valuenow'),'10');await scan('nested-docking');await page.setViewportSize({width:320,height:900});assert.equal(await page.locator('.nested-horizontal').evaluate(e=>getComputedStyle(e).flexDirection),'column');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}finally{await page.setViewportSize({width:1600,height:1000});await press('nestedDockToggle');}});
 await check('assistant-keyboard-review-and-validation',async()=>{await go('assistant');const root=page.locator('#assistantWorkspace');await root.getByRole('checkbox',{name:'Enable optional assistant',exact:true}).check();await root.getByRole('button',{name:'Apply session configuration',exact:true}).focus();await page.keyboard.press('Enter');const question=root.getByRole('textbox',{name:'Question',exact:true});await root.getByRole('button',{name:'Preview selected context',exact:true}).focus();await page.keyboard.press('Enter');assert.equal(await question.getAttribute('aria-invalid'),'true');await question.fill('Review selected local notes');await root.getByRole('checkbox',{name:'notes',exact:true}).check();await root.getByRole('combobox',{name:'Engineering task',exact:true}).selectOption('documentation');await root.getByRole('button',{name:'Preview selected context',exact:true}).focus();await page.keyboard.press('Enter');assert.equal(await page.locator(':focus').getAttribute('id'),'assistant-preview');assert.ok(await root.locator('#assistant-preview').textContent());await root.getByRole('button',{name:'Approve preview and run',exact:true}).focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('#assistant-answer')?.textContent.includes('UNVERIFIED_ASSISTANCE'));assert.ok(await root.locator('#assistant-proposal').isVisible());assert.ok(await root.getByRole('region',{name:'After: proposed content'}).textContent());assert.equal(await root.getByRole('button',{name:'Approve change to scratch notes',exact:true}).isDisabled(),true);await scan('assistant/offline-proposal');await root.getByRole('button',{name:'Cancel / clear request',exact:true}).click();});
 await check('collaboration-disconnected-accessibility',async()=>{const p=await context.newPage();try{await p.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();const map={'/collaboration.css':'collaboration/collaboration.css','/collaboration.mjs':'collaboration/collaboration.mjs','/client.mjs':'collaboration/client.mjs'};if(map[u.pathname])return route.fulfill({status:200,contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(map[u.pathname])});if(u.pathname.startsWith('/api/')){report.errors.push('Unexpected collaboration host call in disconnected fixture');return route.abort();}return route.continue();});await p.goto(origin+'/collaboration/collaboration.html');await p.keyboard.press('Tab');assert.equal(await p.locator(':focus').getAttribute('class'),'skip-link');await p.keyboard.press('Enter');assert.equal(await p.locator(':focus').getAttribute('id'),'collaborationMain');await p.locator('#connect').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#projectId').getAttribute('aria-invalid'),'true');await p.locator('#projectId').fill('local-test');await p.locator('#connect').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#token').getAttribute('aria-invalid'),'true');assert.equal(await p.locator('#workspace').isVisible(),false);await p.evaluate(axe.source);const result=await p.evaluate(tags=>window.axe.run(document,{runOnly:{type:'tag',values:tags}}),tags);report.scans.push({label:'collaboration/disconnected-fixture',violations:result.violations,incomplete:result.incomplete,passes:result.passes.map(r=>r.id),inapplicable:result.inapplicable.map(r=>r.id)});await p.setViewportSize({width:320,height:900});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}finally{await p.close();}});
 await check('native-document-review-cancel-and-approve',async()=>{const p=await context.newPage();try{const documentText=readFileSync('examples/lab-project.json','utf8');await p.addInitScript(text=>{Object.defineProperty(window,'zarcNativeDocument',{value:{take:async()=>({version:1,kind:'project',text})}});},documentText);await p.goto(origin+'/#workspace=project');await p.locator('#nativeDocumentReview').waitFor({state:'visible'});assert.equal(await p.locator(':focus').getAttribute('id'),'nativeDocumentCancel');assert.ok(await p.locator('#nativeDocumentRows tbody tr').count());const before=await p.locator('#workspaceList').textContent();await p.keyboard.press('Escape');assert.equal(await p.locator('#nativeDocumentReview').isVisible(),false);assert.equal(await p.locator('#workspaceList').textContent(),before);await p.reload();await p.locator('#nativeDocumentReview').waitFor({state:'visible'});await p.locator('#nativeDocumentAccept').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#nativeDocumentReview').isVisible(),false);assert.ok(await p.locator('#workspaceList tbody tr').count()>1);}finally{await p.close();}});
 await check('architecture-assumptions-invalid-field',async()=>{await go('architecture');const section=page.locator('details').filter({has:page.locator('#tradeoffForm')});await section.locator('summary').click();await page.locator('#tradeoffRoute').fill('0');assert.equal(await page.locator('#tradeoffRoute').getAttribute('aria-invalid'),'true');assert.equal(await page.locator('#tradeoffExport').isDisabled(),true);assert.match(await page.locator('#tradeoffStatus').textContent(),/Route multiplier/);await page.locator('#tradeoffRoute').fill('1');assert.equal(await page.locator('#tradeoffRoute').getAttribute('aria-invalid'),null);assert.equal(await page.locator('#tradeoffExport').isDisabled(),false);});
 await check('scratch-recovery-review-cancel',async()=>{await go('project');const section=page.locator('details').filter({has:page.locator('#scratchEnable')});await section.locator('summary').click();await confirmAction('scratchEnable',"Retain configurations, local source text and notes in plaintext browser storage? Do not include passwords, secrets or restricted source. Other artifact types are not retained.");await press('scratchStop');await press('scratchRestore');assert.equal(await page.locator('#scratchReview').isVisible(),true);assert.equal(await page.locator(':focus').getAttribute('id'),'scratchReviewCancel');assert.ok(await page.locator('#scratchReviewRows tbody tr').count());const before=await page.locator('#workspaceList').textContent();await page.keyboard.press('Escape');await page.locator('#scratchReview').waitFor({state:'hidden'});await page.waitForFunction(()=>document.querySelector('#scratchReviewRows').childElementCount===0);assert.equal(await page.locator('#workspaceList').textContent(),before);assert.equal(await page.locator(':focus').getAttribute('id'),'scratchRestore');await press('scratchRestore');assert.ok(await page.locator('#scratchReview').isVisible());const nextFocus=await page.evaluate(()=>new Promise(resolve=>{const dialog=document.getElementById('scratchReview');dialog.addEventListener('close',()=>resolve(document.activeElement.id),{once:true});dialog.close();document.getElementById('scratchDiscard').focus();}));assert.equal(nextFocus,'scratchDiscard','Delayed close must not steal focus from the next action');await confirmAction('scratchDiscard',"Permanently remove the retained local scratch checkpoint?");});
 await check('trace-all-controlled-records-paginated',async()=>{await go('requirements');await press('loadTrace');await page.locator('#tracePageControls').waitFor({state:'visible'});const ids=[];for(let i=0;i<100;i++){ids.push(...await page.locator('#traceRows [data-trace-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.traceId)));if(await page.locator('#traceNext').isDisabled())break;await press('traceNext');}const match=(await page.locator('#traceStatus').textContent()).match(/^(\d+) of (\d+)/);assert.ok(match);assert.equal(ids.length,Number(match[1]));assert.equal(new Set(ids).size,ids.length);const last=page.locator('#traceRows [data-trace-id]').last();await last.focus();await page.keyboard.press('Enter');assert.ok(await page.getByRole('dialog').isVisible());await page.keyboard.press('Escape');assert.equal(await page.locator(':focus').getAttribute('data-trace-id'),await last.getAttribute('data-trace-id'));await page.locator('#traceFilter').fill(ids[0]);assert.ok(await page.locator('#traceRows [data-trace-id]').count());await page.locator('#traceFilter').fill('');});
 await check('scenario-field-validation-and-focus',async()=>{await go('verification');const details=page.locator('details').filter({has:page.locator('#scenarioAssertions')});await details.locator('summary').click();await page.locator('#scenarioAssertions').fill('{');await press('scenarioRun');assert.equal(await page.locator('#scenarioAssertions').getAttribute('aria-invalid'),'true');assert.equal(await page.locator(':focus').getAttribute('id'),'scenarioAssertions');assert.match(await page.locator('#scenarioAssertionsError').textContent(),/valid JSON/);assert.equal(await page.locator('#scenarioCancel').isDisabled(),true);await page.locator('#scenarioAssertions').fill('[]');assert.equal(await page.locator('#scenarioAssertions').getAttribute('aria-invalid'),null);assert.equal(await page.locator('#scenarioAssertionsError').textContent(),'');});
 await check('current-layout-pause-review-resume',async()=>{await go('architecture');await press('settings');const box=page.locator('details').filter({has:page.locator('#layoutRemember')});await box.locator('summary').click();await press('layoutRemember');assert.equal(await page.locator('#layoutPause').isDisabled(),false);await press('layoutPause');assert.equal(await page.locator('#layoutResume').isDisabled(),true);await press('layoutReview');assert.equal(await page.locator(':focus').getAttribute('id'),'currentLayoutPreview');assert.equal(JSON.parse(await page.locator('#currentLayoutPreview').textContent()).page,'architecture');await press('layoutResume');assert.equal(await page.locator('#layoutPause').isDisabled(),false);await confirmAction('layoutForget',"Forget the retained current layout and stop automatic layout restoration?");await press('settingsClose');});
 await check('source-editor-keyboard',async()=>{await go('software');await page.locator('#sourceText').focus();await page.keyboard.type('int main(void) { return 0; }');assert.match(await page.locator('#sourceText').inputValue(),/main/);await page.keyboard.press('Tab');assert.notEqual(await page.locator(':focus').getAttribute('id'),'sourceText');});
 await check('detached-window-return',async()=>{await go('vehicle');const popup=context.waitForEvent('page');await press('detachMonitor');const detached=await popup;await detached.getByRole('button',{name:'Return to main workspace and close monitor'}).waitFor();assert.equal(await detached.locator('html').getAttribute('lang'),'en');const snapshot=await detached.locator('main').ariaSnapshot();const close=detached.waitForEvent('close');await detached.getByRole('button',{name:'Return to main workspace and close monitor'}).focus();const pressError=detached.keyboard.press('Enter').then(()=>null,error=>error);
  const [,error]=await Promise.all([close,pressError]);
  if(error&&!error.message.includes('Target page, context or browser has been closed'))throw error;
  assert.equal(await page.locator(':focus').getAttribute('id'),'detachMonitor');return snapshot;});
 for(const theme of ['light','contrast']){await check('theme-'+theme,async()=>{await press('settings');await page.locator('#theme').selectOption(theme);await press('settingsClose');assert.equal(await page.locator('html').getAttribute('data-theme'),theme);});for(const view of views){await go(view);await scan(theme+'/'+view);}}
 await check('text-200-percent',async()=>{await press('settings');await page.locator('#textScale').selectOption('200');await press('settingsClose');assert.equal(await page.locator('html').evaluate(e=>getComputedStyle(e).fontSize),'28px');});
 await page.setViewportSize({width:320,height:900});
 for(const view of views){await check('reflow-320-plus-200-percent-'+view,async()=>{await go(view);const m=await page.evaluate(()=>({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.ok(m.scrollWidth<=m.viewport+1,JSON.stringify(m));return m;});}
 await page.setViewportSize({width:1600,height:1000});
 await press('settings');await page.locator('#textScale').selectOption('100');await press('settingsClose');
 await page.setViewportSize({width:320,height:900});for(const view of views){await check('reflow-320-at-default-text-'+view,async()=>{await go(view);const m=await page.evaluate(()=>({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.ok(m.scrollWidth<=m.viewport+1,JSON.stringify(m));return m;});}await page.setViewportSize({width:1600,height:1000});
 for(const view of views){await check('target-size-'+view,async()=>{await go(view);const small=await page.evaluate(()=>[...document.querySelectorAll('button,input,select,textarea,summary')].filter(e=>e.getClientRects().length&&!e.disabled).map(e=>{const b=e.getBoundingClientRect();return {id:e.id||e.textContent?.trim().slice(0,60)||e.tagName,width:b.width,height:b.height};}).filter(e=>e.width<24||e.height<24));assert.deepEqual(small,[]);});}
 await check('text-spacing-overrides',async()=>{const spacingUrl=origin+'/__test_text_spacing.css';const serve=route=>route.fulfill({status:200,contentType:'text/css',body:'* {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important} p{margin-bottom:2em!important}'});await page.route(spacingUrl,serve);const style=await page.addStyleTag({url:spacingUrl});try{for(const view of views){await go(view);const m=await page.evaluate(()=>({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflowing:[...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>innerWidth+1).slice(0,30).map(e=>({id:e.id,tag:e.tagName,className:typeof e.className==='string'?e.className:'',type:e.getAttribute('type'),label:e.closest('label')?.textContent?.trim().slice(0,120),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)}))}));assert.ok(m.scrollWidth<=m.viewport+1,view+': '+JSON.stringify(m));}}finally{await style.evaluate(e=>e.remove());await page.unroute(spacingUrl,serve);}});
 await check('forced-colors-keyboard-focus',async()=>{await page.emulateMedia({forcedColors:'active'});try{await go('vehicle');await page.locator('#holdReferenceDisplay').focus();const outline=await page.locator('#holdReferenceDisplay').evaluate(e=>{const s=getComputedStyle(e);return {style:s.outlineStyle,width:parseFloat(s.outlineWidth)};});assert.notEqual(outline.style,'none');assert.ok(outline.width>=2);await scan('forced-colors/vehicle');}finally{await page.emulateMedia({forcedColors:'none'});}});
 await check('reduced-motion',async()=>{await press('settings');await page.locator('#motion').check();await press('settingsClose');assert.equal(await page.locator('html').getAttribute('data-motion'),'reduced');assert.equal(await page.locator('#orbitCamera').getAttribute('aria-pressed'),'false');});
 await context.close();
}catch(e){report.errors.push(String(e.stack??e));}finally{await browser?.close();report.finishedAt=new Date().toISOString();report.result=report.errors.length||report.checks.some(c=>c.result==='FAIL')||report.scans.some(s=>s.error||s.violations.length)?'FAIL':'PASS';writeFileSync(join(output,'run.json'),JSON.stringify(report,null,2));console.log(join(output,'run.json'));if(report.result!=='PASS')process.exitCode=1;}
