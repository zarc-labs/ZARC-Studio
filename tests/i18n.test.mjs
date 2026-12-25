// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync,existsSync} from 'node:fs';
import {dirname,resolve,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalogs} from '../studio/i18n-catalogs.mjs';
import {catalogIssues,createI18n,resolveLocale,languages,preferenceKey,bindLocale,loadLocale,loadedLocales,catalogFor} from '../studio/i18n.mjs';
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

/* PRD-091 and PRD-271 are the SAME defect recorded by two lanes (studio/i18n.mjs:3 statically imported
   studio/i18n-catalogs.mjs, so every cold load paid for all thirteen locales). Wave 8 lane
   studio.i18nload closed the limb this row named first: the catalog is now one module per locale under
   studio/i18n-<code>.mjs, studio/i18n.mjs imports only the source locale, and the selected locale arrives through
   loadLocale(). The recorded-budget limb stays, re-based to the state after the split — exactly what the
   comment on this gate asked a future measurer to do ("re-measure the first-load i18n bytes from a live
   load and re-base CATALOG_BYTES with the new numbers rather than deleting this gate").

   Every figure below was re-measured in this tree at ac11ad22c+split, and every one is a ceiling that
   may only fall:
   - tools/first-load-census.mjs over the shipped graph, python -m http.server, identity:
     before 116 GETs / 3,506,931 B, /studio/i18n-catalogs.mjs (1,107,827 B) the largest single asset and
     1,113,038 B booked to i18n; after 118 GETs / 2,482,927 B with 89,092 B booked to i18n
     (i18n.mjs 8,948 + en.mjs 75,124 + locales.mjs 2,518 + registry.mjs 2,502). The "after" census was
     taken from a scratch copy of this tree with the one now-stale modulepreload hint for
     studio/i18n-catalogs.mjs deleted, because that hint is the only thing still pulling the aggregate:
     with the hint left in place the same census measures 131 GETs / 3,527,185 B, i.e. 20,254 B WORSE
     than before, since the hint fetches the aggregate and the aggregate imports all thirteen locales.
     The markup change is therefore part of this row closing, not an optimisation on top of it.
   - tools/first-load-census.mjs on the repo host, this tree: gzip 1,030,396 B -> 753,080 B;
     brotli 849,344 B -> 715,339 B.
   - S1-016 named the alternative limb too (the default host serving a compressed response): measured,
     python -m http.server still answers identity for all 117 served GETs (encodings {identity:117});
     tools/serve.mjs is the host that compresses. That limb stays open and is not claimed here; the row
     is closed on its first limb.
   The aggregate is still 1,107,827 B on disk and still served by the desktop host; it is no longer
   reachable from index.html without a user action. That is a desktop allowlist question, not a budget
   one, and it is written up as CROSS-LANE rather than relaxed here. */
const FIRST_LOAD_I18N_BYTES=89_092;  /* i18n modules in the index.html closure at a fresh load (en only) */
const SOURCE_LOCALE_BYTES=75_124;    /* studio/i18n-en.mjs; the fallback that must stay synchronous */
const LOCALE_SWITCH_BYTES=126_413;   /* largest single locale module (studio/i18n-ml.mjs) */
const OVERFETCH_PCT=93.39;           /* % of the shipped locale payload that is not the source language */
const UNTRANSLATED_ROWS=321;         /* keys byte-identical in all 13 locales; may only go down */

test('PRD-091/PRD-271 (S1-016/S2-014): the i18n payload reachable before first paint is a recorded budget',async()=>{
 /* Reachability is re-derived from the shipped graph, never assumed: the same static-import walk that
    tests/first-load-preload-hints.test.mjs uses for the preload hints, extended with the literal
    import('…') edges a browser also takes during evaluation. */
 const root=fileURLToPath(new URL('../',import.meta.url));
 const html=readFileSync(root+'index.html','utf8');
 const seen=new Set();
 const stack=[...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m)=>resolve(root,m[1]));
 while(stack.length){const f=stack.pop();if(seen.has(f))continue;seen.add(f);
  const src=readFileSync(f,'utf8');
  for(const re of [/(?:^|\n)\s*(?:import|export)[^;'"]*?from\s*['"]([^'"]+)['"]/g,/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g])
   for(const m of src.matchAll(re)){
    const p=resolve(dirname(f),m[1]);if(existsSync(p)&&statSync(p).isFile()&&!seen.has(p))stack.push(p);}}
 const catalogPath=fileURLToPath(new URL('../studio/i18n-catalogs.mjs',import.meta.url));
 assert.ok(!seen.has(catalogPath),'the whole-catalog aggregate is back inside the static entry closure ('
  +seen.size+' modules reachable from index.html) — a cold load is paying for thirteen locales again;'
  +' find the import that pulled it back rather than raising this budget');
 // Match on the repository-relative path: an absolute path can contain "i18n" by accident (a
 //   worktree named after this lane did exactly that while this gate was being written).
 const rel=(f)=>relative(root,f).split(String(sep)).join("/");
 const i18n=[...seen].map(rel).filter((f)=>/(^|\/)i18n/.test(f)).sort();
 const fetched=i18n.reduce((sum,f)=>sum+statSync(resolve(root,f)).size,0);
 assert.ok(fetched<=FIRST_LOAD_I18N_BYTES,'i18n modules in the first-load closure total '+fetched
  +' B against the recorded budget of '+FIRST_LOAD_I18N_BYTES+' B ('+i18n.join(', ')+')');
 const en=statSync(new URL('../studio/i18n-en.mjs',import.meta.url)).size;
 assert.ok(en<=SOURCE_LOCALE_BYTES,'the synchronously imported source locale is '+en+' B against '+SOURCE_LOCALE_BYTES+' B');
 /* The switch path is paid by the user who switches, once, for one locale — not by every cold load.
    89,092 B first load + one locale is far below the 1,113,038 B this replaced. */
 const largest=Math.max(...Object.keys(languages).map((code)=>statSync(fileURLToPath(new URL('../studio/i18n-'+code+'.mjs',import.meta.url))).size));
 assert.ok(largest<=LOCALE_SWITCH_BYTES,'a locale module is '+largest+' B against the recorded '
  +LOCALE_SWITCH_BYTES+' B single-switch ceiling');
 /* The acceptance the two rows name: an English cold load fetches under 120 KB of i18n. */
 assert.ok(FIRST_LOAD_I18N_BYTES<120_000,'the recorded first-load i18n budget '+FIRST_LOAD_I18N_BYTES
  +' B is not below the 120,000 B acceptance S2-014 states');
 /* The loader is the only path to the other twelve, and importing the whole-catalog aggregate is what
    makes a Node realm complete: this file imported it at line 8, and each locale module registers its
    catalog as it evaluates, which is why every synchronous assertion above still sees real translations.
    The cold-realm proof (studio/i18n.mjs alone loads only the source locale) lives in
    tests/i18n-split-parity.test.mjs, which runs in its own realm. */
 assert.deepEqual(loadedLocales().sort(),Object.keys(languages).sort(),
  'importing the aggregate must register all thirteen catalogs synchronously');
 await loadLocale('de');
 assert.equal(catalogFor('de'),catalogs.de,'the loader and the aggregate must hand out one object');
 /* The over-fetch ratio of the shipped locale payload is a property of the copy, unchanged by the split:
    en is 6.62% of the locale payload, so 93.38% of the catalog is text a single session cannot select.
    The row is closed by not shipping that payload cold, not by the ratio moving. */
 const per={};for(const lang of Object.keys(languages))per[lang]=Buffer.byteLength(JSON.stringify(catalogs[lang]));
 const sum=Object.values(per).reduce((a,b)=>a+b,0);
 const overfetch=100-(per.en/sum*100);
 assert.ok(overfetch<=OVERFETCH_PCT+0.01,'over-fetch measured at '+overfetch.toFixed(2)+'% against the recorded '
  +OVERFETCH_PCT+'%; this is a ceiling, so a rise needs a fresh first-load measurement, not a new number.');
});

test('PRD-092 corollary: a row that is English in all thirteen locales is English, not a translation',()=>{
 /* 321 of 1,220 keys are byte-identical across all thirteen locales (316 of them begin with a Latin letter,
    so they read as English prose rather than as "OEM" or a number). That is the reason PRD-092 cannot be
    closed by binding markup: of the 351 unbound visible text nodes in index.html, ZERO have text the catalog
    knows in a language other than the source, so binding one would ship English thirteen more times.
    Ceiling, not floor: a key may only leave this set by being genuinely translated. */
 const fold=(s)=>String(s).replace(/\s+/g,' ').trim();
 const langs=Object.keys(languages);
 let identical=0,latin=0;
 for(const key of Object.keys(catalogs.en)){
  const first=fold(catalogs.en[key]);
  if(langs.every((l)=>fold(catalogs[l][key])===first)){identical++;if(/^[A-Za-z]/.test(first))latin++;}
 }
 assert.ok(identical<=UNTRANSLATED_ROWS,identical+' catalog rows are byte-identical in all 13 locales against the '
  +'recorded '+UNTRANSLATED_ROWS+' ('+latin+' of them Latin-initial). Copying the English string into a locale '
  +'slot is not a translation; the honest state for a missing string is the en fallback in t().');
 /* The fallback the row depends on, asserted rather than described: a locale slot that holds the source
    text renders the source text (never a bracketed key), and an unknown key stays visibly unknown instead of
    being invented. A genuinely translated row is unaffected — catalogs.ml.closeTab is Malay text. */
 const ml=createI18n({preferredLanguages:['ml']});
 assert.notEqual(ml.t('closeTab',{name:'REQ-001'}),'Close REQ-001 tab','ml genuinely translates this row');
 assert.equal(ml.t('assistantDisabledDefault'),catalogs.en.assistantDisabledDefault,
  'a slot that holds English renders English; that is the honest untranslated state, not a machine translation');
 assert.equal(ml.t('no.such.key'),'[no.such.key]','an absent key is visibly absent, not invented');
});
