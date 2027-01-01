// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* New single-frontend browser smoke. Requires the local static server; it is reached at
   ZARC_STUDIO_ORIGIN (or http://127.0.0.1:ZARC_STUDIO_PORT), defaulting to the documented
   loopback origin http://127.0.0.1:8760. */
import {snapshotControls} from './qa-control-snapshot.mjs';
import {workspacePresetIds,workspacePreset} from '../studio/workspace-presets.mjs';
/* OAIF 6.0.0: the browser legs below assert against the SAME carrier the page loads, so every
   expected string is recomputed from the pinned release bytes at this moment. A pin bump changes
   these assertions instead of silently invalidating them, and nothing here quotes a revision,
   format or refusal word that the carrier does not itself supply. */
import {OAIF_AUTHORITY,payload} from '../studio/oaif5-authority.mjs';
import {buildReferenceDeployment,evaluateDeployment} from '../studio/oaif5-zonal-lab.mjs';
import {classifyEvolution,zonalVocabulary,CHANGE_VOCABULARY_ORIGIN} from '../studio/oaif5-zonal.mjs';
import {describeScore,scoreCorpus,conformanceLimits} from '../studio/oaif5-conformance.mjs';
import {inspectPinnedInput,contractView} from '../studio/oaif-review-panel.mjs';
import {createDialogPlan} from './qa-dialog-plan.mjs';
import {identifyVisualArtifacts,verifyVisualArtifactIdentity} from './qa-visual-artifact.mjs';
import {reconcileWorkspaces,REVIEW_VIEWPORTS,assessVisualMatrix} from './qa-workspace-coverage.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
// Preflight: playwright is deliberately not a declared dependency — the browser
// gates install it on demand — so importing it unconditionally dies with an
// opaque ERR_MODULE_NOT_FOUND. Check resolution first and fail with the exact
// remedy instead, before any side effect (build/browser, the server probe).
try{createRequire(import.meta.url).resolve('playwright');}catch{
 console.error('browser smoke: playwright is not installed, and it is deliberately not a declared dependency of this checkout.');
 console.error('Install it exactly as the browser gates install it:');
 console.error('  npm install --no-save --no-package-lock playwright@1.58.2');
 console.error('  npx playwright install --with-deps chromium');
 console.error('See docs/troubleshooting.md for the full procedure.');
 process.exit(1);
}
const {chromium}=await import('playwright');
// LEAD-045: the origin is environment-driven, so a lane that serves its own worktree on another port can
// point this instrument at it instead of reading a foreign tree as a product defect. The DEFAULT stays the
// documented loopback port because .github/workflows/lab-browser.yml starts `node tools/serve.mjs 8760` and
// tests/dev-server-compression.test.mjs:216 pins that literal. `node tools/serve.mjs 0` prints the port it
// bound, and ZARC_STUDIO_ORIGIN (full URL) or ZARC_STUDIO_PORT (loopback port) passes it to this instrument.
const studioOrigin=()=>{const url=process.env.ZARC_STUDIO_ORIGIN,port=process.env.ZARC_STUDIO_PORT;
 if(url&&url.trim())return url.trim().replace(/\/+$/,'');
 if(port&&!/^\d{1,5}$/.test(port))throw Error('ZARC_STUDIO_PORT must be a bare TCP port number, got '+JSON.stringify(port));
 return port?'http://127.0.0.1:'+port:'http://127.0.0.1:8760'};
const origin=studioOrigin(),sources=['index.html','studio/app.mjs','studio/style.css','studio/runtime.mjs','studio/requirements.mjs','studio/project-services.mjs','studio/development.mjs','studio/analysis.mjs','studio/scenario-worker.mjs','studio/engineering.mjs','studio/measurement-tools.mjs','studio/oaif-review-panel.mjs','studio/oaif5-authority.mjs','studio/oaif5-contract.mjs','studio/oaif5-zonal.mjs','studio/oaif5-zonal-lab.mjs','studio/oaif5-conformance.mjs','lab/oaif-review-inspection.mjs','studio/assistant-workspace.mjs','studio/workspace-presets.mjs','studio/ecu-replacement.mjs','studio/service-allocation.mjs','core/assistant-policy.mjs','core/semantic-rename.mjs','lab/simulation-sweep.mjs','lab/safety-project.mjs','lab/dbc-profile.mjs','lab/network-observations.mjs','lab/domain.mjs','lab/project.mjs','lab/renderer.mjs','lab/vehicle-geometry.mjs','lab/measurement.mjs'];
mkdirSync('build/browser',{recursive:true});const output=mkdtempSync('build/browser/studio-');
const report={schema:'zarc-studio.browser-smoke/2',origin,revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),acceptance:'NOT RUN',classification:'synthetic browser verification candidate',checks:[],sources:{},compression:{sources:{},stateCounts:{},identityBytes:0,transferBytes:0,server:null,advertisesCompression:false},transfer:null,status:'incomplete',startedAt:new Date().toISOString()};
let browser;const check=(id)=>report.checks.push({id,status:'passed'});const dialogs=createDialogPlan();report.dialogDecisions=dialogs.records;report.dialogFailures=dialogs.failures;
try{
 // S2-006: the byte-match loop is also the compression probe. node's fetch offers
 // `Accept-Encoding: gzip, deflate, br` itself and decodes the answer transparently,
 // so the existing deepEqual against disk bytes stays valid for a compressing server
 // AND an identity server. What the loop now also records is the negotiated state and
 // the length the server actually reported for the wire, per source.
 // LEAD-045: an unreachable or foreign server is a harness condition. Answer it with the origin and the
 // remedy instead of an ECONNREFUSED stack, and name the origin on the byte-match assertions so a parallel
 // run that collides on a shared port reads as a harness collision rather than as product evidence.
 const probe=await fetch(origin+'/index.html',{signal:AbortSignal.timeout(5000)}).catch(()=>null);
 assert.ok(probe&&probe.status===200,'no ZARC Studio static server answered '+origin+'/index.html; serve THIS checkout (node tools/serve.mjs <port> --bind 127.0.0.1 prints the port it bound) or point this run at one with ZARC_STUDIO_ORIGIN/ZARC_STUDIO_PORT');
 const offeredEncoding='gzip, deflate, br';
 let devServerMarker=null;
 for(const path of sources){const disk=readFileSync(path),response=await fetch(origin+'/'+path,{headers:{'Accept-Encoding':offeredEncoding}});assert.equal(response.status,200,path+' from '+origin);const actual=Buffer.from(await response.arrayBuffer());assert.deepEqual(actual,disk,path+' served by '+origin+' differs from the bytes in this checkout; if another worktree owns that port, re-run against your own with ZARC_STUDIO_PORT');report.sources[path]=createHash('sha256').update(disk).digest('hex');
  const contentEncoding=response.headers.get('content-encoding')??'identity';
  const reportedLength=Number(response.headers.get('content-length')??'0');
  if(!devServerMarker)devServerMarker=response.headers.get('x-zarc-dev-server');
  report.compression.sources[path]={path,diskBytes:disk.length,contentEncoding,reportedTransferBytes:Number.isFinite(reportedLength)?reportedLength:0,devCompression:response.headers.get('x-zarc-dev-compression')??'unadvertised'};
 }
 // A server that advertises itself as the compressing dev server must actually compress
 // every text source it is asked for; a plain server is recorded, not failed, because CI
 // starts `python -m http.server` today and no assertion here may be weakened.
 if(devServerMarker){
  const uncompressed=Object.values(report.compression.sources).filter(entry=>entry.contentEncoding==='identity');
  assert.deepEqual(uncompressed.map(entry=>entry.path),[],'the serving dev server '+devServerMarker+' was offered '+offeredEncoding+' but returned identity for: '+uncompressed.map(entry=>entry.path).join(' '));
  report.compression.server=devServerMarker;
 }
 for(const entry of Object.values(report.compression.sources)){report.compression.stateCounts[entry.contentEncoding]=(report.compression.stateCounts[entry.contentEncoding]??0)+1;report.compression.identityBytes+=entry.diskBytes;report.compression.transferBytes+=entry.contentEncoding==='identity'?entry.diskBytes:(entry.reportedTransferBytes||entry.diskBytes);}
 report.compression.offered=offeredEncoding;
 report.compression.advertisesCompression=Boolean(devServerMarker);
 check('served-source-byte-match');check('compression-state-recorded');browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:1600,height:1000},locale:'en-US',reducedMotion:'reduce',acceptDownloads:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialogs.handle);const confirmClick=async (id,contains,decision)=>{dialogs.expect({type:'confirm',contains,decision});await page.locator('#'+id).click();dialogs.verify();};await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||url.protocol==='blob:'||url.protocol==='data:')return route.continue();external.push(url.origin);return route.abort();});
 await page.addInitScript(()=>{globalThis.__studioLongTasks=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(globalThis.__studioLongTasks.length<10000)globalThis.__studioLongTasks.push(e.duration);}).observe({type:'longtask',buffered:true});}catch{}});const go=async id=>{const nav=page.locator('#nav button[data-page-id='+id+']');await nav.click();assert.equal(await nav.getAttribute('aria-current'),'page',id);assert.equal(await page.locator('#pageDeck > section[data-page='+id+']').isVisible(),true,id);};await page.goto(origin+'/');await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Reference EV'&&document.querySelectorAll('#nav button').length>0);const discovered=await page.evaluate(()=>({navigation:[...document.querySelectorAll('#nav button')].map(e=>e.dataset.pageId),panels:[...document.querySelectorAll('#pageDeck > section[data-page]')].map(e=>e.dataset.page)}));const workspaceIds=reconcileWorkspaces(discovered.navigation,discovered.panels);report.workspaceIds=workspaceIds;check('workspace-inventory-reconciled');
 // LEAD-040: the wait must test a TERMINAL renderer state, not the absence of a string the app stopped
 // writing. data-render-state is the non-localised lifecycle hook studio/app.mjs paints alongside the
 // status sentence ('initializing' is explicitly not accepted here).
 await page.waitForFunction(()=>['idle','running','unavailable'].includes(document.querySelector('#renderState').dataset.renderState),{},{timeout:60000});
 // The engine backend is read from the machine hook, never from a localised sentence: after PRD-258 no
 // catalog value in any of the twelve shipped locales contains the token the assertion below demands.
 report.renderer=await page.locator('#renderState').getAttribute('data-engine');report.rendererState=await page.locator('#renderState').getAttribute('data-render-state');report.rendererStatusLine=await page.locator('#renderState').textContent();report.engineMissing=await page.locator('#renderState').getAttribute('data-engine-missing')==='true';report.telemetryLine=await page.locator('#renderTelemetry').textContent();report.performance=await page.evaluate(()=>({interactiveReadyMs:performance.getEntriesByName('studio-interactive-ready').at(-1)?.startTime??null,rendererReadyMs:performance.getEntriesByName('studio-renderer-ready').at(-1)?.startTime??null,hardwareConcurrency:navigator.hardwareConcurrency??null,deviceMemoryGiB:navigator.deviceMemory??null,userAgent:navigator.userAgent,scope:'Browser navigation-relative marks; not reference hardware qualification'}));
 // S2-006: the first-load transfer census, measured by the browser itself. Resource
 // Timing carries transferSize (encoded body plus response headers) and
 // decodedBodySize, so the compression state of the real load is recorded rather than
 // inferred. This covers the eager graph of this navigation; modules a workspace
 // imports later arrive on demand and are counted in their own navigation.
 report.transfer=await page.evaluate(()=>{const nav=performance.getEntriesByType('navigation').at(-1)??null,resources=performance.getEntriesByType('resource');const sum=key=>resources.reduce((total,entry)=>total+(entry[key]??0),0);return {requests:resources.length+(nav?1:0),transferSize:(nav?.transferSize??0)+sum('transferSize'),encodedBodySize:(nav?.encodedBodySize??0)+sum('encodedBodySize'),decodedBodySize:(nav?.decodedBodySize??0)+sum('decodedBodySize'),compressedResponses:resources.filter(entry=>entry.encodedBodySize>0&&entry.decodedBodySize>entry.encodedBodySize).length,engines:[...resources].filter(entry=>/babylon|\.mjs$|\.css$/.test(entry.name)).length,scope:'Resource Timing for this navigation; header bytes included in transferSize, lazy workspace imports arrive on demand afterwards'};});
 report.compression.firstLoad=report.transfer;
 report.compression.state=(report.transfer.encodedBodySize>0&&report.transfer.decodedBodySize>report.transfer.encodedBodySize)?'compressed':'identity-or-unknown';
 check('first-load-transfer-recorded');await page.screenshot({path:join(output,'vehicle.png'),fullPage:true});check('vehicle-entry');
 // STUDIO-REV-000008: a skipped dependency install is no longer a tolerable fallback state. The app names
 // the remedy on the fallback panel and marks the refusal machine-readably on the render state, so the
 // smoke refuses it instead of reporting "fallback only". LEAD-040: after PRD-258 the refusal was keyed
 // off the localised sentence '3D unavailable · ', which the app no longer writes, so the branch could
 // never fire; it is keyed off data-engine-missing/data-render-state now. The two states map one-to-one
 // onto the old text prefixes: engineMissing=true was '3D unavailable · <detail>', plain unavailable was
 // '3D unavailable'. Nothing here is conditional and no assertion was dropped.
 if(report.engineMissing)throw Error('the admitted 3D engine is not installed in this checkout; run npm ci --ignore-scripts before the browser checks');
 assert.doesNotMatch(String(report.rendererStatusLine),/^\[render/,'the render status must resolve a real catalog key');
 if(report.rendererState==='unavailable'){assert.equal(await page.locator('#renderFallback').isVisible(),true);report.graphics='fallback only';}else{assert.match(report.renderer,/WebGL|WebGPU/);report.graphics='renderer initialized; hardware qualification not asserted';}
 await go('architecture');assert.ok(await page.locator('#architectureGraph svg line').count()>0);await page.locator('#architectureGraph g[role=button]').first().click();assert.match(await page.locator('#selectedInfo').textContent(),/ecu-/);check('architecture-selection');
 await page.locator('#architectureGraphLayer').selectOption('network');assert.ok(await page.locator('#architectureGraph svg line').count()>0);await page.locator('#architectureGraphLayer').selectOption('power');assert.equal(await page.locator('#architectureGraph svg line').count(),0);await page.locator('#architectureGraphLayer').selectOption('all');await page.locator('details').filter({has:page.locator('#softwareDependencyGraph')}).locator('summary').click();assert.match(await page.locator('#componentDependencyTitle').textContent(),/ecu-0/);assert.match(await page.locator('#softwareDependencyRows').textContent(),/motion/);assert.match(await page.locator('#softwareDependencyRows').textContent(),/drive/);assert.equal(await page.locator('#softwareDependencyGraph svg line').count(),5);await page.locator('#architectureComponents [data-ecu-id="ecu-1"]').click();assert.match(await page.locator('#componentDependencyTitle').textContent(),/ecu-1/);assert.equal(await page.locator('#softwareDependencyGraph svg line').count(),1);await page.locator('#architectureComponents [data-ecu-id="ecu-0"]').click();check('selected-component-network-electrical-software-graphs');
 {
 // OAIF2-083..088: the zonal lab must render the RELEASED vocabulary and refuse a name the release
 // does not declare. Every expectation is recomputed from the digest-pinned carrier in this process,
 // so the browser is checked against the same engine the Node suites run rather than against prose.
 const reference=buildReferenceDeployment();
 const admitted=evaluateDeployment(JSON.stringify(reference)).report;
 const admittedLine=admitted.result+' · '+admitted.components+' component(s) · '+admitted.refusals.length
  +' refusal(s) · consumers_cutover '+admitted.consumer_cutover+' · qualification '+admitted.qualification;
 const declared=zonalVocabulary().profiles,dropped=declared[0];
 const shared=declared.filter((name)=>name!==dropped).slice(0,3);
 const gained=declared.find((name)=>name!==dropped&&!shared.includes(name));
 const list=(value)=>String(value).split(',').map((row)=>row.trim()).filter(Boolean);
 const identity='zarc-studio:described-declaration';
 const evolution=classifyEvolution({id:identity,profiles:list([shared,dropped].flat().join(', '))},
  {id:identity,profiles:list([shared,gained].flat().join(', '))});
 assert.equal(evolution.result,'CLASSIFIED','the lab opens on an evolution its own defaults refuse: '+evolution.detail);
 assert.equal(evolution.change,'profile_removed','the derived defaults no longer show subtraction outranking addition');
 await page.locator('#oaif5ZonalLab > summary').click();
 /* Opening the host is not enough to interact with anything inside it: every block of the lab is itself a
    <details> rendered closed, and Playwright refuses to click or fill a node a browser considers invisible.
    `textContent`, `inputValue` and the Node fake have no notion of visibility, so the read-only assertions
    pass while the workbench stays collapsed. Measured 2026-12-28 over CDP in a real browser: with the host
    open, #oaif5ZonalInput and the Admit button were checkVisibility()===false and turned true only after
    their own section's summary was clicked — the cause of pilot 52238795563's TimeoutError at :168. */
 const openLabSection=async(hook)=>{const box=page.locator('#oaif5ZonalLab details').filter({has:page.locator(hook)});
  assert.equal(await box.count(),1,'expected exactly one lab section to carry '+hook);
  if(!await box.evaluate((node)=>node.open))await box.locator('> summary').click();
  assert.equal(await box.evaluate((node)=>node.open),true,hook+"'s section is not open, so its controls are invisible to a browser and Playwright can only time out on them");};
 await openLabSection('#oaif5ZonalInput');
 /* The lab is a lazy panel: studio/app.mjs mounts it from requestIdleCallback (4s budget) plus a dynamic
    import, so the click can return while #oaif5ZonalStatus still holds the pre-mount paragraph authored in
    index.html. Wait on a mount-only hook, not on copy: #oaif5EvolutionBefore is created by
    renderOaif5ZonalLab and appears in no authored markup, and that render sets the status in the same pass,
    so the hook existing means the classification has been painted. The strict equality below still decides
    the verdict, so the wait can accelerate it but never satisfy it.
    The diagnostics limb is not decoration: guard() writes a module's boot error into #notice and swallows it,
    so a bare timeout here read as "slow panel" while two real defects — a .map read on a live HTMLCollection
    and a status paragraph never appended to its host — left the panel unmounted in every real browser
    (pilots 52233644678, 52235142523, 52235146148) and invisible to the Node battery. */
 try{
  await page.waitForFunction(()=>!!document.querySelector('#oaif5EvolutionBefore')
   &&(document.querySelector('#oaif5ZonalStatus')?.textContent??'').trim()!=='',{},{timeout:60000});
 }catch(timeout){
  const state=await page.evaluate(()=>({notice:document.querySelector('#notice')?.textContent??'',
   missing:['oaif5ZonalLab','oaif5ZonalStatus','oaif5ZonalInput','oaif5ZonalResult','oaif5EvolutionBefore',
    'oaif5EvolutionAfter','oaif5EvolutionResult','oaif5ConformanceResult']
     .filter((id)=>!document.getElementById(id))}));
  throw new Error(timeout.message+' | the zonal lab did not paint; missing ids: '
   +(state.missing.join(', ')||'none')+'; shell notice (guard() writes a module error here): '
   +JSON.stringify(state.notice));
 }
 assert.equal(await page.locator('#oaif5ZonalStatus').textContent(),evolution.result+' — '+evolution.change,
  'the lab did not open classified on the released profile vocabulary');
 const rendered=await page.locator('#oaif5ZonalLab').textContent();
 for(const scope of zonalVocabulary().distribution_scopes)assert.ok(rendered.includes('zone-'+scope),scope+' is a released zone the map never shows');
 for(const device of OAIF_AUTHORITY.compute_devices)assert.ok(rendered.includes(device),'released substrate '+device+' never appears');
 for(const timing of OAIF_AUTHORITY.timing_classes)assert.ok(rendered.includes(timing),'released timing class '+timing+' never appears');
 for(const clause of Object.keys(OAIF_AUTHORITY.placement_clauses)){
  assert.ok(rendered.includes(clause),clause+' is carried but never rendered');
  assert.ok(rendered.includes(OAIF_AUTHORITY.placement_clauses[clause].slice(0,40)),clause+' is rendered without its released text');
 }
 assert.ok(rendered.includes('DESCRIBED_ARCHITECTURE_ONLY'),'the coverage limit of a described architecture is not stated on screen');
 assert.ok(rendered.includes(CHANGE_VOCABULARY_ORIGIN.labels+'-supplied'),'the evolution vocabulary is shown without its STUDIO origin');
 assert.equal(await page.locator('#oaif5EvolutionBefore').inputValue(),[...shared,dropped].join(', '),'the before list is not built from the released vocabulary');
 assert.equal(await page.locator('#oaif5EvolutionAfter').inputValue(),[...shared,gained].join(', '),'the after list is not built from the released vocabulary');
 await page.locator('#oaif5ZonalLab button').filter({hasText:'Admit the described deployment'}).click();
 assert.equal(await page.locator('#oaif5ZonalStatus').textContent(),admittedLine,'admitting the released deployment did not report the carrier state');
 const admittedResult=await page.locator('#oaif5ZonalResult').textContent();
 for(const row of admitted.canonical_keys)assert.ok(admittedResult.includes(row.key),'the canonical key of '+row.component+' is not shown');
 // An undeclared substrate scope is refused by the clause that governs it, and the refusal names it.
 const unmapped=structuredClone(reference);
 unmapped.components[0].facets.distribution.scope='not-a-zone';
 await page.locator('#oaif5ZonalInput').fill(JSON.stringify(unmapped));
 await page.locator('#oaif5ZonalLab button').filter({hasText:'Admit the described deployment'}).click();
 assert.match(await page.locator('#oaif5ZonalStatus').textContent(),/^REFUSED/,'a scope the release does not declare was admitted');
 const refusedResult=await page.locator('#oaif5ZonalResult').textContent();
 assert.ok(refusedResult.includes('OAIF2-086')&&refusedResult.includes('zone-local states no declared substrate scope'),
  'the refusal does not name the clause and the component it comes from');
 await page.locator('#oaif5ZonalLab button').filter({hasText:'Restore the released vocabulary'}).click();
 assert.equal(await page.locator('#oaif5ZonalInput').inputValue(),JSON.stringify(buildReferenceDeployment(),null,1),'restore did not return the derived deployment');
 assert.equal(await page.locator('#oaif5ZonalStatus').textContent(),admittedLine,'restore did not re-admit the released vocabulary');
 check('oaif5-zonal-vocabulary-placement-and-refusal');
 // The canonicalisation corpus runs in the page, on the same bytes and the same engine as Node.
 const scored=await scoreCorpus();
 await openLabSection('#oaif5ConformanceResult');
 await page.locator('#oaif5ZonalLab button').filter({hasText:'Score the carried corpus'}).click();
 await page.waitForFunction(()=>document.querySelector('#oaif5ZonalStatus').textContent.includes('vectors matched'),{},{timeout:60000});
 assert.equal(await page.locator('#oaif5ZonalStatus').textContent(),describeScore(scored),
  'the browser score disagrees with the score this process computes from the same carrier');
 const conformanceText=await page.locator('#oaif5ConformanceResult').textContent();
 assert.ok(conformanceText.includes(scored.profile)&&conformanceText.includes(String(scored.vectors)),
  'clicking the scorer did not render the profile or the vector count');
 assert.ok(conformanceText.includes(String(conformanceLimits().maxSourceBytes)),'the source byte ceiling is not shown with the score');
 assert.equal(scored.failed,0,'the corpus the panel would show has failing vectors: '+scored.failing.join(', '));
 check('oaif5-canonicalisation-corpus-in-browser');
 }
 const ecuBefore=await page.locator('#selectedInfo').textContent(),impactBefore=await page.locator('#selectedImpact').textContent();assert.match(impactBefore,/Newly unavailable services:.*motion/);assert.match(impactBefore,/newly unavailable signals:.*speed/);await confirmClick('ecuToggle','newly unavailable signals:','dismiss');assert.equal(await page.locator('#selectedInfo').textContent(),ecuBefore);assert.equal(await page.locator('#selectedImpact').textContent(),impactBefore);assert.equal(await page.locator('#ecuToggle').textContent(),'Disable ECU');check('ecu-removal-preview-refusal-preserves-selection');
 await page.locator('details').filter({has:page.locator('#ecuReplacementType')}).locator('summary').click();await page.locator('#ecuReplacementType').selectOption('reference');const originalConfiguration=await page.locator('#projectJson').textContent();await confirmClick('ecuReplace','Replace virtual ECU','dismiss');assert.equal(await page.locator('#projectJson').textContent(),originalConfiguration);await confirmClick('ecuReplace','Replace virtual ECU','accept');const replacedConfiguration=JSON.parse(await page.locator('#projectJson').textContent());assert.equal(replacedConfiguration.ecus[0].name,'Reference virtual controller');assert.deepEqual(replacedConfiguration.services,JSON.parse(originalConfiguration).services);await page.locator('#undo').click();assert.equal(await page.locator('#projectJson').textContent(),originalConfiguration);check('virtual-ecu-replacement-refusal-apply-undo');
 await page.locator('#serviceChoice').selectOption('drive');await page.locator('#hostChoice').selectOption('ecu-1');assert.equal(await page.locator('#applyServiceAllocation').isDisabled(),true);await page.locator('#hostChoice').selectOption('ecu-2');assert.match(await page.locator('#allocationPreview').textContent(),/declared-path/);const allocationBefore=await page.locator('#projectJson').textContent();await confirmClick('applyServiceAllocation','Apply virtual service allocation?','dismiss');assert.equal(await page.locator('#projectJson').textContent(),allocationBefore);await confirmClick('applyServiceAllocation','Apply virtual service allocation?','accept');assert.equal(JSON.parse(await page.locator('#projectJson').textContent()).services.find(s=>s.id==='drive').ecu,'ecu-2');await page.locator('#undo').click();assert.equal(await page.locator('#projectJson').textContent(),allocationBefore);check('validated-service-allocation-preview-refusal-apply-undo');
 await page.locator('details').filter({has:page.locator('#architectureSnapshotOpen')}).locator('summary').click();const snapBefore=JSON.parse(await page.locator('#projectJson').textContent());const snapCandidate=JSON.parse(JSON.stringify(snapBefore));snapCandidate.ecus[0].name='Snapshot controller';const snapFile={name:'architecture-snapshot.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schema:'zarc-studio.architecture-snapshot/1',configuration:snapCandidate}))};await page.locator('#architectureSnapshotOpen').setInputFiles(snapFile);await page.waitForFunction(()=>!document.getElementById('architectureSnapshotApply').disabled);assert.match(await page.locator('#architectureSnapshotStatus').textContent(),/Snapshot staged/);await confirmClick('architectureSnapshotApply','Restore the reviewed virtual configuration?','dismiss');assert.deepEqual(JSON.parse(await page.locator('#projectJson').textContent()),snapBefore);await confirmClick('architectureSnapshotApply','Restore the reviewed virtual configuration?','accept');assert.deepEqual(JSON.parse(await page.locator('#projectJson').textContent()),snapCandidate);await page.locator('#undo').click();assert.deepEqual(JSON.parse(await page.locator('#projectJson').textContent()),snapBefore);await page.locator('#redo').click();assert.deepEqual(JSON.parse(await page.locator('#projectJson').textContent()),snapCandidate);await page.locator('#undo').click();assert.deepEqual(JSON.parse(await page.locator('#projectJson').textContent()),snapBefore);check('architecture-snapshot-review-refusal-restore-undo-redo');
 const semanticBefore=await page.locator('#projectJson').textContent();await page.locator('details').filter({has:page.locator('#referenceArchitectureChoice')}).locator('summary').click();for(const kind of ['distributed','domain','zonal','centralized','hybrid']){await page.locator('#referenceArchitectureChoice').selectOption(kind);const detail=JSON.parse(await page.locator('#referenceArchitectureDetail').textContent());assert.equal(detail.reference.architecture,kind);assert.equal(detail.reference.services.length,6);assert.equal(detail.scope,'DECLARED REFERENCE CONFIGURATION ONLY');}assert.equal(await page.locator('#projectJson').textContent(),semanticBefore);check('five-reference-architecture-semantic-comparison');
 await page.locator('details').filter({has:page.locator('#tradeoffForm')}).locator('summary').click();assert.match(await page.locator('#tradeoffRows').textContent(),/Unknown/);assert.match(await page.locator('#tradeoffBomRows').textContent(),/ecu-0/);await page.locator('#tradeoffRoute').fill('2');await page.locator('#tradeoffWireCost').fill('3');await page.locator('#tradeoffPower').fill('40');await page.locator('#tradeoffDuration').fill('2');assert.doesNotMatch(await page.locator('#tradeoffRows').textContent(),/Unknown/);assert.equal(await page.locator('#tradeoffExport').isEnabled(),true);await page.locator('#tradeoffRoute').fill('0');assert.equal(await page.locator('#tradeoffExport').isDisabled(),true);await page.locator('#tradeoffRoute').fill('');await page.locator('#tradeoffWireCost').fill('');await page.locator('#tradeoffPower').fill('');await page.locator('#tradeoffDuration').fill('');assert.match(await page.locator('#tradeoffRows').textContent(),/Unknown/);assert.equal(await page.locator('#projectJson').textContent(),semanticBefore);check('architecture-tradeoff-bom-and-unknown-assumptions');
 await page.locator('#splitPage').selectOption('vehicle');assert.equal(await page.locator('[data-page=vehicle]').isVisible(),true);await page.screenshot({path:join(output,'split.png'),fullPage:true});await page.locator('#splitPage').selectOption('');
 await go('simulation');await page.locator('#capture').click();await page.locator('#simStep').click();await page.locator('#capture').click();assert.match(await page.locator('#simClock').textContent(),/0\.1 s/);await go('measurement');await page.locator('#inspectCapture').click();assert.match(await page.locator('#recordingInfo').textContent(),/Historical/);assert.match(await page.locator('#cursorResult').textContent(),/Δt/);check('reference-capture-and-analysis');

 {
 // Keep imported review records separate from historical and active-project state.
 const priorRecording=await page.locator('#recordingInfo').textContent(),priorProject=await page.locator('#projectTitle').textContent();
 await page.locator('#oaifReviewPanel > summary').click();
 const contract='draft.oaif.resource-measurement/1';
 const target={repository:'zarc-labs/OAIF',commit:'0741c52b534628dc2db5bd291031c0db177e5a1f',profile_blob:'31c43f17740bd1fe5c2b1bedcf580ba5083a9de5',validator_blob:'bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb',contract,revision:'1.0.0'};
 const row={contract,revision:'1.0.0',measurement:'stack',scope:'supplied-samples',origin:'supplied',quantity:'memory-peak',unit:'B',clock_domain:'local',epoch:'boot',interval_start:0,interval_end:10,status:'available',value:0};
 const absent={...row,status:'unavailable',reason:'not-observed'};delete absent.value;
 const review={schema:'zarc.oaif-observation-review/1',scope:'READ_ONLY_REVIEW',authority:'zarc-labs/ZARC',normative_admission:false,acceptance:'NOT RUN',target,provenance:{},records:[row,absent,...Array.from({length:51},(_,i)=>({...row,measurement:'stack-'+i}))],source_summary:{private:'not displayed'}};
 const loadReview=async record=>{
  const bytes=Buffer.from(JSON.stringify(record)),pin=createHash('sha256').update(bytes).digest('hex');
  await page.locator('#oaifReviewFile').setInputFiles({name:'review.json',mimeType:'application/json',buffer:bytes});
  await page.locator('#oaifReviewPin').fill(pin);await page.locator('#oaifReviewLoad').click();
  // LEAD-040 again: a3034b75 reworded this status to "Local input verified …", so the old
  // startsWith('Review verified') could never fire. Keyed off the phrase both wordings share
  // plus the filter leaving its disabled state, which only a loaded review model causes.
  await page.waitForFunction(()=>{const st=document.querySelector('#oaifReviewStatus'),f=document.querySelector('#oaifReviewFilter');return f.disabled===false&&st.textContent.includes('verified against supplied digest');});
  assert.match(await page.locator('#oaifReviewResult').textContent(),/Acceptance NOT RUN/);
  assert.match(await page.locator('#oaifReviewResult').textContent(),/Cross-domain time ordering NOT ESTABLISHED/);
  assert.ok((await page.locator('#oaifReviewResult').textContent()).includes(pin));
 };
 await loadReview(review);
 const reviewRows=page.locator('#oaifReviewResult table').last().locator('tbody tr');
 assert.equal(await reviewRows.count(),50);
 assert.equal(await reviewRows.nth(0).locator('td').last().textContent(),'0');
 assert.equal(await reviewRows.nth(1).locator('td').last().textContent(),'not-observed');
 await page.locator('#oaifReviewNext').click();assert.equal(await reviewRows.count(),3);
 await page.locator('#oaifReviewPrev').click();assert.equal(await reviewRows.count(),50);
 await page.locator('#oaifReviewFilter').fill('stack-50');assert.equal(await reviewRows.count(),1);
 assert.equal(await reviewRows.first().locator('td').first().textContent(),'stack-50');
 check('oaif-review-local-import-pagination-and-zero-absence');
 await page.locator('#oaifReviewPin').fill('0'.repeat(64));
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(()=>document.querySelector('#oaifReviewStatus').textContent.includes('digest mismatch'));
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 check('oaif-review-digest-refusal-clears-stale-output');
 const diagnosticContract='draft.oaif.diagnostic-correlation/1';
 const diag={contract:diagnosticContract,revision:'1.0.0',correlation:'corr',producer:'sensor',epoch:'boot',clock_domain:'local',timestamp_ms:0,quality:'degraded',build_sha256:'a'.repeat(64),configuration_sha256:'b'.repeat(64)};
 await loadReview({...review,target:{...target,contract:diagnosticContract},records:[diag]});
 assert.match(await page.locator('#oaifReviewResult').textContent(),/degraded/);
 assert.ok(!(await page.locator('#oaifReviewResult').textContent()).includes(diag.build_sha256));
 await page.locator('#oaifReviewClear').click();
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 assert.equal(await page.locator('#oaifReviewPin').inputValue(),'');
 assert.equal(await page.locator('#oaifReviewFilter').isDisabled(),true);
 assert.equal(await page.locator('#recordingInfo').textContent(),priorRecording);
 assert.equal(await page.locator('#projectTitle').textContent(),priorProject);
 {
 // The active declaration path uses native OAIF 7 grammar. Keep the historical
 // carrier's declaration as a negative vector instead of admitting it as a product contract.
 const legacyBytes=Buffer.from(payload('source:examples/temperature.json'));
 const legacyPin=createHash('sha256').update(legacyBytes).digest('hex');
 await page.locator('#oaifReviewFile').setInputFiles({name:'retired-temperature.json',mimeType:'application/json',buffer:legacyBytes});
 await page.locator('#oaifReviewPin').fill(legacyPin);await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(()=>document.querySelector('#oaifReviewStatus').textContent.includes('OAIF declaration refused: SCHEMA'));
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 assert.equal(await page.locator('#oaifReviewFilter').isDisabled(),true);
 check('oaif-retired-declaration-refused-in-browser');
 // Native typed composition with a real, separately selected semantic context.
 // Document format and declaration version are independent of the product release version.
 const library={format:'oaif.semantic-library/1',library:'org.example.browserSmoke',version:'1.0.0',units:[],quantities:[],frames:[],types:[]};
 const composition={format:'oaif.typed-composition/1',id:'org.example.browserComposition',version:'1.0.0',library:{id:library.library,version:library.version},groups:[{id:'vehicle'}],components:[{id:'Sensor',version:'1.0.0',ports:[{id:'reading',direction:'out',type:'float64'}]}],instances:[{id:'sensor',component:'Sensor',version:'1.0.0',group:'vehicle'}],links:[]};
 const bytes=Buffer.from(JSON.stringify(composition)),libraryBytes=Buffer.from(JSON.stringify(library));
 const pin=createHash('sha256').update(bytes).digest('hex');
 const model=await inspectPinnedInput(bytes,pin,{libraryBytes});
 assert.equal(model.kind,'NORMATIVE_CONTRACT');
 assert.deepEqual(model.document,composition);
 assert.equal(model.release,'7.0.0');
 const lines=[
  'Normative format '+composition.format+' · release '+model.release+' · upstream '+model.oaif_commit,
  'Exact source SHA-256: '+pin+' (matched the supplied pin)',
  'Offline declaration admission only; no runtime binding, physical accuracy, product acceptance or qualification is established.',
 ];
 await page.locator('#oaifReviewFile').setInputFiles({name:'composition.json',mimeType:'application/json',buffer:bytes});
 await page.locator('#oaifReviewPin').fill(pin);await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(()=>document.querySelector('#oaifReviewStatus').textContent.includes('OAIF declaration refused: CONTEXT_REQUIRED'));
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 assert.equal(await page.locator('#oaifReviewFilter').isDisabled(),true);
 const contextInput=page.locator('#oaifReviewLibrary');
 await contextInput.setInputFiles({name:'library.json',mimeType:'application/json',buffer:libraryBytes});
 await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(()=>{const st=document.querySelector('#oaifReviewStatus'),f=document.querySelector('#oaifReviewFilter');return f.disabled===false&&st.textContent.includes('verified against supplied digest');});
 const shown=await page.locator('#oaifReviewResult').textContent();
 for(const line of lines)assert.ok(shown.includes(line),'the declaration panel never renders: '+line);
 for(const retired of ['Review identity matched','Cross-domain time ordering NOT ESTABLISHED','Enforced review identity']){
  assert.ok(!shown.includes(retired),'the declaration path rendered review-record copy: '+retired);
 }
 const contractRows=page.locator('#oaifReviewResult table').last().locator('tbody tr');
 const expectedRows=Object.entries(composition).flatMap(([key,value])=>Array.isArray(value)?value.map((item,i)=>[key+'['+i+']',JSON.stringify(item)]):[[key,JSON.stringify(value)]]);
 const view=contractView(model);
 assert.deepEqual(view.rows,expectedRows,'the offline projection disagrees with the declared fields');
 assert.equal(await contractRows.count(),expectedRows.length);
 for(const [index,row] of expectedRows.entries())for(const [cell,value] of row.entries()){
  assert.equal(await contractRows.nth(index).locator('td').nth(cell).textContent(),value,'rendered declaration field '+index+','+cell);
 }
 assert.ok(shown.includes('Declaration fields — '+expectedRows.length+' matching'));
 await page.locator('#oaifReviewFilter').fill('zzz');assert.equal(await contractRows.count(),0);
 await page.locator('#oaifReviewFilter').fill('float64');assert.equal(await contractRows.count(),1);
 await page.locator('#oaifReviewFilter').fill('');
 // Context changes and source digest mismatches must invalidate already shown data.
 await contextInput.setInputFiles([]);
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(()=>document.querySelector('#oaifReviewStatus').textContent.includes('OAIF declaration refused: CONTEXT_REQUIRED'));
 await contextInput.setInputFiles({name:'library.json',mimeType:'application/json',buffer:libraryBytes});
 await page.locator('#oaifReviewPin').fill('0'.repeat(64));
 await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(()=>document.querySelector('#oaifReviewStatus').textContent.includes('Source SHA-256 mismatch'));
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'','a refused declaration left its previous rendering on screen');
 await page.locator('#oaifReviewPin').fill(pin);await page.locator('#oaifReviewLoad').click();
 await page.waitForFunction(format=>document.querySelector('#oaifReviewResult').textContent.includes(format),model.format);
 await page.locator('#oaifReviewClear').click();
 assert.equal(await page.locator('#oaifReviewResult').textContent(),'');
 assert.equal(await page.locator('#oaifReviewPin').inputValue(),'');
 assert.equal(await contextInput.inputValue(),'');
 assert.equal(await page.locator('#recordingInfo').textContent(),priorRecording);
 assert.equal(await page.locator('#projectTitle').textContent(),priorProject);
 check('oaif7-native-declaration-context-refusal-and-inspection');
 }
 await page.locator('#oaifReviewPanel > summary').click();
 check('oaif-review-diagnostic-quality-clear-and-workspace-isolation');
 }

 await page.locator('details').filter({hasText:'Retained event timeline'}).locator('summary').click();await page.locator('#eventLast').click();assert.match(await page.locator('#eventRetention').textContent(),/retained events consumed/);check('retained-event-replay');
 await go('software');await page.locator('#sourceText').fill('int main(void) { return 0; }');await page.locator('#sourceFind').fill('main');await page.locator('#sourceReplace').fill('entry');await page.locator('#sourcePreview').click();assert.equal(await page.locator('#sourceApply').isEnabled(),true);await page.locator('#sourceReplace').fill('stale');assert.equal(await page.locator('#sourceApply').isDisabled(),true);assert.match(await page.locator('#sourceText').inputValue(),/main/);await page.locator('#sourceReplace').fill('entry');await page.locator('#sourcePreview').click();check('source-preview-invalidated-on-edit');const beforeSource=await page.locator('#sourceText').inputValue();await confirmClick('sourceApply','replacements to this local copy?','dismiss');assert.equal(await page.locator('#sourceText').inputValue(),beforeSource);check('source-preview-refusal-preserves-text');await confirmClick('sourceApply','replacements to this local copy?','accept');assert.match(await page.locator('#sourceText').inputValue(),/entry/);check('source-preview');
 await go('requirements');await page.locator('#draftId').fill('PRQ-SMOKE');await page.locator('#draftStatement').fill('A & B');await page.locator('#draftAcceptance').fill('Inspect');await page.locator('#draftApply').click();assert.match(await page.locator('#draftState').textContent(),/1 requirements/);const dl=page.waitForEvent('download');await page.locator('#draftReqif').click();assert.match((await dl).suggestedFilename(),/\.reqif$/);check('requirements-exchange');const retainedDraft=await page.locator('#draftState').textContent();await confirmClick('draftNew','Replace unsaved local draft?','dismiss');assert.equal(await page.locator('#draftState').textContent(),retainedDraft);assert.match(await page.locator('#draftRows').textContent(),/PRQ-SMOKE/);check('draft-reset-refusal-preserves-record');
 await go('simulation');if(await page.locator('#simStop').isEnabled())await page.locator('#simStop').click();const priorTitle=await page.locator('#projectTitle').textContent(),priorProjectCount=await page.locator('#activeProject option').count();await page.locator('#newProject').click();await page.locator('#newName').fill('Cancelled project');await page.locator('#newCancel').click();assert.equal(await page.locator('#newDialog').isVisible(),false);assert.equal(await page.locator('#activeProject option').count(),priorProjectCount);assert.equal(await page.locator('#projectTitle').textContent(),priorTitle);check('project-create-cancel-preserves-selection');await page.locator('#newProject').click();await page.locator('#newName').fill('Smoke second EV');await page.locator('#newForm button').first().click();await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Smoke second EV');await go('software');assert.equal(await page.locator('#sourceText').inputValue(),'');await page.locator('#activeProject').selectOption('0');assert.match(await page.locator('#sourceText').inputValue(),/entry/);check('project-isolation');
 await page.locator('#settings').click();await page.locator('#theme').selectOption('light');await page.locator('#settingsClose').click();assert.equal(await page.locator('html').getAttribute('data-theme'),'light');await page.locator('#toggleExplorer').click();assert.equal(await page.locator('#explorer').isVisible(),false);await page.locator('#toggleExplorer').click();await page.locator('#presentation').click();await page.keyboard.press('Escape');assert.equal(await page.locator('body').evaluate(b=>b.classList.contains('presentation')),false);check('layout-and-theme');
 for(const id of workspaceIds)await go(id);check('all-workspaces-reachable');
 await go('verification');await page.locator('#scenarioRun').click();await page.waitForFunction(()=>document.querySelector('#scenarioStatus').textContent.startsWith('Completed 100 logical steps'),{},{timeout:60000});assert.equal(await page.locator('#scenarioExport').isEnabled(),true);check('worker-synthetic-scenario');
 await page.locator('details').filter({hasText:'Reference parameter sweep'}).locator('summary').click();await page.locator('#sweepRun').click();await page.waitForFunction(()=>document.querySelector('#sweepStatus').textContent.startsWith('2 reference runs completed'),{},{timeout:60000});assert.equal(await page.locator('#sweepExport').isEnabled(),true);check('reference-parameter-sweep');
 await page.locator('details').filter({hasText:'Functional safety review'}).locator('summary').click();await page.locator('#safetyCreate').click();await page.waitForFunction(()=>!document.querySelector('#safetyApply').disabled);await page.locator('#safetyEdits').fill(JSON.stringify({schema:'zarc-studio.safety-edits/1',expectedRevision:0,operations:[{action:'add',collection:'items',id:'ITEM-1',record:{id:'ITEM-1',name:'Fixture',function:'Function',boundary:'Boundary',assumptions:'Synthetic only'}}]}));await page.locator('#safetyApply').click();assert.match(await page.locator('#safetyStatus').textContent(),/revision 1/);await page.locator('#safetyReport').click();await page.waitForFunction(()=>!document.querySelector('#safetyReportExport').disabled);assert.match(await page.locator('#safetyResult').textContent(),/DIGEST MATCH/);check('local-safety-review');
 await go('simulation');await page.locator('#simReset').click();await go('measurement');await page.locator('details').filter({hasText:'Triggered reference recording'}).locator('summary').click();await page.locator('#triggerEnabled').check();await page.locator('#triggerOperator').selectOption('at-or-above');await page.locator('#triggerThreshold').fill('0');await page.locator('#triggerPre').fill('0');await page.locator('#triggerPost').fill('2');const beforeCapture=await page.locator('#capture').textContent();await confirmClick('capture','Replace the previous unexported reference capture?','dismiss');assert.equal(await page.locator('#capture').textContent(),beforeCapture);assert.equal(await page.locator('#captureExport').isEnabled(),true);check('recording-replacement-refusal');await confirmClick('capture','Replace the previous unexported reference capture?','accept');await go('simulation');await page.locator('#simStep').click();await page.locator('#capture').click();await go('measurement');assert.match(await page.locator('#triggerStatus').textContent(),/completed/);check('triggered-capture');
 await page.locator('#inspectCapture').click();await page.locator('details').filter({hasText:'Synchronized signal tracks and retained event annotations'}).locator('summary').click();await page.locator('#annotationText').fill('Browser fixture annotation');await page.locator('#annotationAdd').click();assert.match(await page.locator('#annotationStatus').textContent(),/1 user annotations/);const trackOptions=await page.locator('#trackSignals option').evaluateAll(options=>options.slice(0,2).map(o=>o.value));await page.locator('#trackSignals').selectOption(trackOptions);await page.locator('#trackApply').click();assert.equal(await page.locator('#trackCharts canvas').count(),trackOptions.length);check('synchronized-tracks-and-annotations');
 const layoutDownload=page.waitForEvent('download');await page.locator('#trackExportLayout').click();const layoutFile=await layoutDownload;
 const layoutBytes=readFileSync(await layoutFile.path()),savedLayout=JSON.parse(layoutBytes.toString('utf8'));
 assert.equal(savedLayout.tracks.length,trackOptions.length);
 await page.locator('#trackClear').click();assert.equal(await page.locator('#trackCharts canvas').count(),0);
 await page.locator('#windowStart').fill('0');await page.locator('#windowEnd').fill('0');await page.locator('#applyWindow').click();
 await page.locator('#trackImportLayout').setInputFiles({name:'track-layout.json',mimeType:'application/json',buffer:layoutBytes});
 await page.waitForFunction(count=>document.querySelectorAll('#trackCharts canvas').length===count,trackOptions.length);
 assert.equal(await page.locator('#windowStart').inputValue(),String(savedLayout.window[0]));
 assert.equal(await page.locator('#windowEnd').inputValue(),String(savedLayout.window[1]));
 assert.match(await page.locator('#annotationStatus').textContent(),/1 user annotations/);
 check('measurement-track-layout-export-import');
 await page.locator('#commands').click();await page.locator('#commandQuery').fill('ecu-0');await page.locator('#commandQuery').press('Enter');assert.equal(await page.locator('[data-page=vehicle]').isVisible(),true);check('engineering-search');
 // Local command search supports explicit categories and keyboard result traversal.
 await page.locator('#commands').click();
 const commandFilter=page.locator('#commandFilter'),commandQuery=page.locator('#commandQuery'),commandResults=page.locator('#commandList button');
 assert.equal(await commandFilter.inputValue(),'all');
 await commandFilter.selectOption('workspace');assert.equal(await commandResults.count(),workspaceIds.length);
 assert.ok((await commandResults.evaluateAll(nodes=>nodes.map(n=>n.dataset.commandGroup))).every(g=>g==='workspace'));
 await commandQuery.focus();await page.keyboard.press('ArrowDown');assert.equal(await commandResults.first().evaluate(e=>e===document.activeElement),true);
 await page.keyboard.press('End');assert.equal(await commandResults.last().evaluate(e=>e===document.activeElement),true);
 await page.keyboard.press('Home');assert.equal(await commandResults.first().evaluate(e=>e===document.activeElement),true);
 await page.keyboard.press('ArrowUp');assert.equal(await commandQuery.evaluate(e=>e===document.activeElement),true);
 await commandFilter.selectOption('ecu');await commandQuery.fill('ecu-0');
 assert.equal(await commandResults.count(),1);assert.equal(await commandResults.first().getAttribute('data-command-group'),'ecu');
 await commandFilter.selectOption('workspace');assert.equal(await commandResults.count(),0);
 await commandQuery.fill('');await commandFilter.selectOption('command');assert.ok(await commandResults.count()>0);assert.ok((await commandResults.evaluateAll(nodes=>nodes.map(n=>n.dataset.commandGroup))).every(g=>g==='command'));
 await page.screenshot({path:join(output,'command-search-filtered.png'),scale:'css'});
 await page.keyboard.press('Escape');await page.locator('#commands').click();assert.equal(await commandFilter.inputValue(),'all');
 await page.keyboard.press('Escape');check('categorized-command-search-and-keyboard-navigation');
 await page.locator('#settings').click();await page.locator('details').filter({hasText:'Named workspace layouts'}).locator('summary').click();await page.locator('#layoutName').fill('Smoke layout');await page.locator('#layoutSave').click();assert.equal(await page.locator('#layoutLoad').isEnabled(),true);await page.locator('#layoutLoad').click();const layoutCount=await page.locator('#layoutPreset option').count();await confirmClick('layoutRemove','Smoke layout','dismiss');assert.equal(await page.locator('#layoutPreset option').count(),layoutCount);check('layout-removal-refusal');await confirmClick('layoutRemove','Smoke layout','accept');assert.equal(await page.locator('#layoutPreset option').count(),layoutCount-1);await page.locator('#settingsClose').click();check('named-layout');
 const presetProject=await page.locator('#projectTitle').textContent(),presetSelection=await page.locator('#activeProject').inputValue(),presetSource=await page.locator('#sourceText').inputValue(),presetDraft=await page.locator('#draftState').textContent(),presetNotes=await page.locator('#notes').inputValue();for(const id of workspacePresetIds){const layout=workspacePreset(id);await page.locator('#settings').click();await page.locator('#roleWorkspacePreset').selectOption(id);await page.locator('#applyRoleWorkspacePreset').click();await page.locator('#settingsClose').click();assert.equal(await page.locator('#nav button[data-page-id='+layout.page+']').getAttribute('aria-current'),'page');assert.equal(await page.locator('#pageDeck > section[data-page='+layout.page+']').isVisible(),true);if(layout.secondary)assert.equal(await page.locator('#pageDeck > section[data-page='+layout.secondary+']').isVisible(),true);assert.equal(await page.locator('#projectTitle').textContent(),presetProject);assert.equal(await page.locator('#activeProject').inputValue(),presetSelection);assert.equal(await page.locator('#sourceText').inputValue(),presetSource);assert.equal(await page.locator('#draftState').textContent(),presetDraft);assert.equal(await page.locator('#notes').inputValue(),presetNotes);}check('six-role-presets-preserve-project-scratch');
 const navTimes=[];for(let i=0;i<2;i++)for(const id of workspaceIds){const ms=await page.evaluate(async id=>{const start=performance.now();document.querySelector('#nav button[data-page-id='+id+']').click();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return performance.now()-start;},id);navTimes.push(ms);}navTimes.sort((a,b)=>a-b);report.performance.navigationToSecondAnimationFrame={samples:navTimes.length,p50Ms:navTimes[Math.ceil(navTimes.length*.5)-1],p95Ms:navTimes[Math.ceil(navTimes.length*.95)-1],maxMs:navTimes.at(-1),scope:'Local DOM activation to two animation-frame callbacks; not input-to-photon'};
 dialogs.verify();report.visualReview=[];if(process.env.ZARC_VISUAL_MATRIX==='1'){for(const [width,height] of REVIEW_VIEWPORTS){await page.setViewportSize({width,height});for(const id of workspaceIds){await go(id);const observation=await page.evaluate(()=>({horizontalOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),visibleNativeControls:[...document.querySelectorAll('button,input,select,textarea')].filter(e=>e.getClientRects().length>0).length}));const filename=id+'-'+width+'x'+height+'.png';const png=await page.screenshot({path:join(output,filename),scale:'css'});const inventoryFile=id+'-'+width+'x'+height+'-controls.json';const inventory=await page.evaluate(snapshotControls);const row={workspace:id,width,height};const inventoryBytes=Buffer.from(JSON.stringify({...row,...inventory},null,2));writeFileSync(join(output,inventoryFile),inventoryBytes);const artifactIdentity=identifyVisualArtifacts(row,png,inventoryBytes);verifyVisualArtifactIdentity(row,readFileSync(join(output,filename)),readFileSync(join(output,inventoryFile)),artifactIdentity);report.visualReview.push({...row,filename,inventoryFile,artifactIdentity,...observation,review:'NOT REVIEWED; captured for inspection'});}}report.visualMatrix=assessVisualMatrix(workspaceIds,report.visualReview);check('visual-matrix-manifest-complete');check('visual-artifact-byte-identity');}
 report.performance.longTasks=await page.evaluate(()=>({count:globalThis.__studioLongTasks?.length??0,durationsMs:globalThis.__studioLongTasks??[],supported:PerformanceObserver.supportedEntryTypes?.includes('longtask')??false}));
 // Stop the prior smoke-test simulation before switching projects.
 await go('simulation');const priorStop=page.locator('#simStop');if(await priorStop.isEnabled())await priorStop.click();
 await go('vehicle');
 // Exercise the shipped demonstration center in a real browser against the Genesis project.
 await page.locator('#demoCenterOpen').click();
 const demo=page.locator('dialog.demo-center');
 const demoButton=name=>demo.getByRole('button',{name,exact:true});
 // The Demo Center journey was asserted and then thrown away: the exported report was read from the
 // Playwright download path (deleted with the browser context) and the open dialog was never captured.
 // Retain both in the run directory so a reader can inspect what the shipped journey actually produced.
 const retainArtifact=async(filename,caption)=>{const path=join(output,filename);await page.screenshot({path,scale:'css'});const bytes=readFileSync(path);return (report.demoArtifacts??=[]).push({filename,kind:'screenshot',caption,byteLength:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),review:'NOT REVIEWED; captured from the running product'});};
 await retainArtifact('demo-center.png','Demo Center open on the shipped product, guide list before the flagship run');
 dialogs.expect({type:'confirm',contains:'Create a separate Genesis demonstration project',decision:'accept'});
 await demoButton('Start demonstration').click();dialogs.verify();
 await demoButton('Open workspace').click();assert.equal(await demo.isVisible(),false);
 await page.locator('#demoCenterOpen').click();assert.equal(await demo.isVisible(),true);
 for(let step=0;step<20;step++){
  if(step===12)dialogs.expect({type:'confirm',contains:'Apply the validated virtual controller replacement',decision:'accept'});
  if(step===19)dialogs.expect({type:'confirm',contains:'Restore the original demonstration configuration',decision:'accept'});
  if(step===18){
   const downloadPromise=page.waitForEvent('download');
   await demoButton('Execute step').click();
   const download=await downloadPromise,reportFile=await download.path();
   const result=JSON.parse(readFileSync(reportFile,'utf8'));
   assert.equal(result.demo,'05');assert.equal(result.records.find(r=>r.step===15)?.outcome.match,true);
   // The download bytes are retained with a final newline appended, because tests/source-hygiene.test.mjs:69
   // refuses a tracked text file that lacks one. Both digests are recorded so the appended byte is
   // disclosed rather than hidden: `sha256` is what the product emitted, `storedSha256` the file on disk.
   const exportPath=join(output,'zarc-demo-05.json'),exportBytes=readFileSync(reportFile);writeFileSync(exportPath,exportBytes.toString('utf8')+'\n');
   (report.demoArtifacts??=[]).push({filename:'zarc-demo-05.json',kind:'download',caption:'Demo Center flagship export: the browser download bytes plus one trailing newline for the hygiene gate',byteLength:exportBytes.length,sha256:createHash('sha256').update(exportBytes).digest('hex'),storedByteLength:exportBytes.length+1,storedSha256:createHash('sha256').update(exportBytes.toString('utf8')+'\n').digest('hex'),schema:result.schema,demo:result.demo,classification:result.classification,records:result.records.length,reportLimitations:result.limitations,reportAcceptanceField:result.acceptance??null,acceptance:'NOT RUN — stated by this harness; the exported report carries limitations, not an acceptance field'});
   await retainArtifact('demo-flagship-export.png','Demo Center after the flagship report export download');
  }else await demoButton('Execute step').click();
  dialogs.verify();
  assert.equal(await demo.locator('.dc-error').count(),0,'flagship step '+step);
  if(step===3)assert.ok(await demo.locator('.dc-contract-table').getByText('obstacle_front_left',{exact:true}).isVisible());
  if(step===6)assert.equal(await demo.locator('.dc-contract-table').count(),2);
  if(step<19)await demoButton('Next step').click();
 }
 check('genesis-flagship-contract-replacement-regression-export-restore');
 // A retained artifact that never landed would otherwise be invisible in run.json.
 for(const [filename,minBytes] of [['demo-center.png',20000],['demo-flagship-export.png',20000],['zarc-demo-05.json',1000]])assert.ok(readFileSync(join(output,filename)).length>=minBytes,'the demo journey did not retain a real '+filename);
 assert.equal(report.demoArtifacts?.length,3,'the demo journey artifact register must hold exactly the three retained artifacts');
 check('demo-journey-artifacts-retained');
 for(let id=1;id<=25;id++){
  if(id===5)continue;
  await demo.locator('.dc-list button').filter({hasText:new RegExp('^'+String(id).padStart(2,'0')+'  ')}).click();
  await demoButton('Start demonstration').click();
  for(let step=0;step<4;step++){
   if(!await demoButton('Record inspection').isVisible())break;
   await demoButton('Record inspection').click();
   assert.equal(await demo.locator('.dc-error').count(),0,'guide '+id+' step '+step);
   if(await demoButton('Next step').count()&&await demoButton('Next step').isEnabled())await demoButton('Next step').click();
   else break;
  }
 }
 await demoButton('Close').click();check('all-guided-demo-browser-routes');
 await page.setViewportSize({width:390,height:844});await go('vehicle');await page.screenshot({path:join(output,'mobile.png'),fullPage:true});dialogs.verify();check('explicit-dialog-decisions');assert.deepEqual(errors,[]);assert.deepEqual(external,[]);check('no-page-errors-or-external-requests');const {runAndroidCentralJourney}=await import('./android-central-browser.mjs');const androidPage=await context.newPage();try{await runAndroidCentralJourney(androidPage);}finally{await androidPage.close();}check('android-central-reference-journey');assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.status='passed';await context.close();
}catch(error){report.status='failed';report.error=String(error.stack??error);throw error;}finally{report.finishedAt=new Date().toISOString();writeFileSync(join(output,'run.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();console.log(join(output,'run.json'));}
