// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogs} from '../studio/i18n-catalogs.mjs';
import {catalogIssues,createI18n,resolveLocale,languages,preferenceKey,bindLocale} from '../studio/i18n.mjs';
const store=()=>{const values=new Map();return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}};
test('13 complete provisional catalogs: exact keys and placeholder parity',()=>{
 assert.equal(Object.keys(languages).length,13);assert.deepEqual(catalogIssues(),[]);
 for(const lang of Object.keys(languages))assert.equal(Object.keys(catalogs[lang]).length,Object.keys(catalogs.en).length);
});
test('locale detection, script distinction and fallback',()=>{
 for(const [input,expected] of [[['fr-CA'],'fr'],[['zh-TW'],'zh-Hant'],[['zh-HK'],'zh-Hant'],[['zh-CN'],'zh-Hans'],[['zh-Hant-CN'],'zh-Hant'],[['invalid_','ru','ml-IN'],'ml'],[['ru'],'en'],[[],'en']])assert.equal(resolveLocale(input),expected);
});
test('explicit preference persists, auto clears it, change notifies',()=>{
 const storage=store(),i=createI18n({storage,preferredLanguages:['de-DE']});assert.equal(i.locale,'de');
 let updates=0;const stop=i.subscribe(()=>updates++);assert.equal(i.setPreference('ar'),true);assert.equal(i.direction,'rtl');
 assert.equal(createI18n({storage}).locale,'ar');assert.equal(storage.getItem(preferenceKey),'ar');
 i.setPreference('auto');assert.equal(i.locale,'de');assert.equal(storage.getItem(preferenceKey),undefined);assert.equal(updates,2);stop();i.setPreference('en');assert.equal(updates,2);assert.throws(()=>i.setPreference('xx'));
});
test('storage denial does not prevent language switching',()=>{
 const i=createI18n({storage:{getItem(){throw Error()},setItem(){throw Error()}}});assert.equal(i.setPreference('ml'),false);assert.equal(i.locale,'ml');
});
test('Unicode, placeholders, numbers, dates, units and plural selection',()=>{
 const i=createI18n({preferredLanguages:['de']});assert.equal(i.number(1234.5),'1.234,5');assert.equal(i.plural('results',1),'1 Ergebnis');assert.match(i.plural('results',2),/2/);
 i.setPreference('en');assert.equal(i.t('closeTab',{name:'REQ-001'}),'Close REQ-001 tab');assert.equal(i.t('missing.key'),'[missing.key]');assert.match(i.unit(12,'kilometer-per-hour'),/12/);assert.match(i.date(new Date('2026-01-02T12:00:00Z'),{year:'numeric',timeZone:'UTC'}),/2026/);
 for(const lang of Object.keys(languages)){i.setPreference(lang);assert.ok(i.t('language').length);assert.equal(i.t('openPage',{name:'ECU-001'}).includes('ECU-001'),true);}
});
test('explicit DOM binding preserves non-localized technical content',()=>{
 const node={dataset:{i18n:'settings'},textContent:'Settings'},aria={dataset:{i18nAria:'settings'},setAttribute(k,v){this[k]=v;}},root={documentElement:{},querySelectorAll:s=>s==='[data-i18n]'?[node]:s==='[data-i18n-aria]'?[aria]:[]};
 const i=createI18n({preferredLanguages:['ar']});bindLocale(root,i);assert.equal(root.documentElement.dir,'rtl');assert.equal(node.textContent,catalogs.ar.settings);assert.equal(aria['aria-label'],catalogs.ar.settings);
 i.setPreference('en');bindLocale(root,i);assert.equal(root.documentElement.dir,'ltr');assert.equal(node.textContent,'Settings');
});
test('static bindings reference known keys',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const match of html.matchAll(/data-i18n(?:-aria|-title|-placeholder)?="([^"]+)"/g))assert.ok(Object.hasOwn(catalogs.en,match[1]),match[1]);
});

test('migrated catalog keys have explicit source bindings (not a whole-product string audit)',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const html=read('index.html'),app=read('studio/app.mjs'),core=read('studio/i18n.mjs');
 const used=new Set([...html.matchAll(/data-i18n(?:-aria|-title|-placeholder)?="([^"]+)"/g)].map(m=>m[1]));
 const studioMods=['engineering','measurement-tools','runtime','project-services','requirements','development','nested-docking','virtual-window','w3-ux-cockpit','assistant-workspace'];
 const cliMods=['main','workspace','collaboration','delivery-preview','project-artifacts','project-autosave','project-watch','project-git-status'];
 for(const file of [app,core,...studioMods.map(n=>read('studio/'+n+'.mjs')),...cliMods.map(n=>read('cli/'+n+'.mjs')),read('ui/native-workspace-client.mjs')])for(const m of file.matchAll(/\b(?:t|tr|plural)\('([^']+)'/g))used.add(m[1]);
 for(const m of html.matchAll(/data-page="([^"]+)"/g))used.add(m[1]);
 for(const key of ['toggleExplorer','toggleInspector','toggleMonitor','runPause','stopReference','results.one','playRetained','pausePlayback','detachMonitor','closeDetached','a11yDockEnable','a11yDockDisable'])used.add(key);
 for(const key of Object.keys(catalogs.en))assert.ok(used.has(key),'unused key '+key);
 for(const key of used)assert.ok(Object.hasOwn(catalogs.en,key),'unknown key '+key);
});

test('absence of preference storage is reported without disabling switching',()=>{const i=createI18n();assert.equal(i.setPreference('de'),false);assert.equal(i.locale,'de');});

test('localized options have explicit, preserved values',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const match of html.matchAll(/<option\b([^>]*)data-i18n="([^"]+)"([^>]*)>/g))
  assert.match(match[1]+match[3],/\bvalue="/,match[2]);
});
test('locale formatting keeps the canonical numeric value unchanged',()=>{
 const i=createI18n({preferredLanguages:['de']});const value=1234.5;
 assert.equal(i.number(value),'1.234,5');assert.equal(i.number(value,{},'en'),'1,234.5');
 assert.equal(value,1234.5);assert.match(i.unit(12.5,'kilometer-per-hour',{maximumFractionDigits:1}),/12,5/);
 assert.equal(i.date(new Date('2026-12-13T12:00:00Z'),{year:'numeric',timeZone:'UTC'}),'2026');
});

test('localized detached observation and source-position labels preserve canonical values',()=>{
 const i=createI18n({preferredLanguages:['ar']});
 assert.ok(i.t('monitorSource',{time:'123 ms',state:'NOT RUN'}).includes('123 ms'));
 assert.ok(i.t('monitorSource',{time:'123 ms',state:'NOT RUN'}).includes('NOT RUN'));
 assert.ok(i.t('sourcePosition',{line:1,column:2,language:'C++'}).includes('C++'));
 assert.ok(i.t('confirmFreezeDraft').length>0);
});

test('quick-start cards and controlled-workflow help have explicit translated child nodes',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of ['quickVehicleTitle','quickVehicleHelp','quickCreateTitle','quickCreateHelp','quickSimulationTitle','quickSimulationHelp','quickMeasureTitle','quickMeasureHelp','quickNativeTitle','quickNativeHelp','quickTraceTitle','quickTraceHelp','helpControlled','helpDraft','helpScenario','helpDiagnostics'])
  assert.ok(html.includes('data-i18n="'+key+'"'),key);
 const i=createI18n({preferredLanguages:['ar']});
 assert.notEqual(i.t('helpControlled'),catalogs.en.helpControlled);
 assert.match(i.t('quickVehicleHelp'),/ECU/);
});

test('role preset localization preserves stable IDs and translates all labels',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const block=html.match(/<select id="roleWorkspacePreset">([\s\S]*?)<\/select>/)[1];
 const options=[...block.matchAll(/<option value="([^"]+)" data-i18n="([^"]+)"/g)];
 assert.deepEqual(options.map(x=>x[1]),['explorer','student','engineer','developer','oem','executive']);
 for(const lang of Object.keys(languages)){
  const i=createI18n({preferredLanguages:[lang]});
  for(const [,id,key] of options){assert.ok(Object.hasOwn(catalogs[lang],key),lang+': '+id);assert.ok(i.t(key).trim());}
  assert.ok(i.t('rolePresetApplied',{name:'OEM'}).includes('OEM'));
  assert.ok(i.t('rolePresetHelp').trim());
 }
 assert.equal(catalogs.en.rolePresetExplorer,'Explorer');
 assert.notEqual(catalogs.de.rolePresetHelp,catalogs.en.rolePresetHelp);
 assert.notEqual(catalogs.ar.rolePresetHelp,catalogs.en.rolePresetHelp);
});

test('measurement and recording workflow presentation has explicit translated keys',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of ['exportRecordingCsv','cursorA','cursorB','advancedSignalAnalysis','offlineCalibration','retainedTimeline','helpRecording','helpComparison','helpCalibration','helpClockDomain','helpTimeline'])
  assert.ok(html.includes('data-i18n="'+key+'"'),key);
 const i=createI18n({preferredLanguages:['ar']});
 assert.notEqual(i.t('helpCalibration'),catalogs.en.helpCalibration);
 assert.match(i.t('helpCalibration'),/ECU/);
});

test('project lifecycle, recovery and local collaboration controls are explicitly localized',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of ['applyName','openConfigurations','optionalRecovery','trustedNativeWorkspace','optionalCollaboration','helpPortableConfiguration','helpRecovery','helpLayoutStorage','helpNativeStorage','helpReviewSnapshot','helpCollaboration'])
  assert.ok(html.includes('data-i18n="'+key+'"'),key);
 const i=createI18n({preferredLanguages:['ar']});
 assert.notEqual(i.t('helpRecovery'),catalogs.en.helpRecovery);
 assert.match(i.t('helpCollaboration'),/HTTPS/);
});

test('graphics and native configuration review translations retain approval boundaries',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of ['environmentLighting','assetProvenance','localHdri','presentationCapture','a11yNativeReview','nativeDocumentHelp','a11yNativeCancel','a11yNativeAccept'])
  assert.ok(html.includes('data-i18n="'+key+'"'),key);
 assert.ok(html.includes('data-i18n-aria="configurationPreview"'));
 const i=createI18n({preferredLanguages:['ar']});
 assert.notEqual(i.t('nativeDocumentHelp'),catalogs.en.nativeDocumentHelp);
 assert.ok(i.t('frozenAt',{time:'123 ms'}).includes('123 ms'));
});

test('native observation and synthetic stimulus labels localize without changing operating boundaries',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of ['virtualPeripheralStimulus','logicalSwitch','logicalButton','modelSupply','analogInput','runtimeResourceEvidence','offlineMemoryEvidence','nativeP01Twin','fixedP01Authoring','helpSyntheticStimulus','helpNativeHost','helpNativeCounters','helpNativeTwin','helpP01Authoring'])
  assert.ok(html.includes('data-i18n="'+key+'"'),key);
 const i=createI18n({preferredLanguages:['ar']});
 assert.notEqual(i.t('helpSyntheticStimulus'),catalogs.en.helpSyntheticStimulus);
 assert.match(i.t('helpNativeTwin'),/ثنائية/);
 assert.match(i.t('helpP01Authoring'),/P01/);
});

test('architecture and scratch recovery operations retain explicit review and approval labels',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const key of ['architectureTradeoffs','architectureSnapshotReview','restoreReviewedSnapshot','scenarioRegression','verifyEvidencePackage','scratchRecovery','scratchReviewHelp','cancelWithoutRestoring','restoreReviewedCheckpoint','reviewReplaceEcu'])
  assert.ok(html.includes('data-i18n="'+key+'"'),key);
 const i=createI18n({preferredLanguages:['ar']});
 assert.notEqual(i.t('scratchReviewHelp'),catalogs.en.scratchReviewHelp);
 assert.match(i.t('reviewReplaceEcu'),/ECU/);
});

test('static engineering choices are translated without changing canonical enum values',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 for(const [id,expected] of Object.entries({linkKind:['network','power'],draftKind:['need','system','software','hardware','component'],newArchitecture:['zonal','distributed','domain','centralized','hybrid'],triggerOperator:['rising','falling','at-or-above','at-or-below'],architectureGraphLayer:['all','network','power'],walkAction:['forward','back','left','right','up','down','yawLeft','yawRight','pitchUp','pitchDown']})){
  const block=html.match(new RegExp('<select\\b[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)<\\/select>'))[1];
  const options=[...block.matchAll(/<option value="([^"]+)" data-i18n="([^"]+)"/g)];
  assert.deepEqual(options.map(x=>x[1]),expected,id);
  for(const [,value,key] of options)for(const lang of Object.keys(languages))assert.ok(catalogs[lang][key],lang+' '+value);
 }
});
