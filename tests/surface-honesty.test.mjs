/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
   Product-surface honesty guards for the findings closed on
   fix/surface-honesty-dead-modules. Pure logic over committed text: no browser,
   no build, no network. Each assertion names the surface it protects, so a later
   edit has to move the claim and the code together. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const read=path=>readFileSync(join(root,path),'utf8');
const studioSource=read('studio/app.mjs');
// renderTelemetry is one statement-dense line; pull a single assignment out of it.
function assignment(needle,selector){
 const line=studioSource.split('\n').find(l=>l.includes(needle));
 assert.ok(line,'no line containing '+needle);
 const found=line.match(new RegExp(selector+'=([^;]+);'));
 assert.ok(found,'no '+selector+' assignment on that line');
 return found[1];
}

// (1) The HUD freeze label and the HUD value must be the same state.
test('the frozen HUD marker and the HUD speed read the same presentation latch',()=>{
 const hud=assignment("$('hudSpeed').textContent","\\$\\('hudSpeed'\\)\\.textContent");
 assert.match(hud,/referenceDisplay\.paused\(\)/,'the HUD freeze marker must be gated on the latch');
 const frozenTime=hud.match(/t\('frozenAt',\{time:([^{}]+)\}\)/);
 assert.ok(frozenTime,'the HUD must state the timestamp of the value it holds still');
 assert.match(frozenTime[1],/\bshown\b/,
  'the frozen timestamp must come from the same displayedReference() read as the speed value');
 assert.doesNotMatch(frozenTime[1],/(^|[^.\w])observation\./,
  'the frozen timestamp must not be the live clock while the speed is latched');
 const head=assignment('const shown=displayedReference()','const shown');
 assert.match(head,/model=shown\.observation\.model,samples=model\.projectSamples/,
  'renderTelemetry must take its sample set from the single latch read it labels');
 const speed=assignment('const speed=samples.find','const speed');
 assert.match(speed,/^samples\.find\(/,'the HUD speed must derive from the latched sample set');
 assert.match(assignment('const displayedSpeed=','const displayedSpeed'),/\bspeed\?\./,
  'the displayed HUD figure must be the latched speed, not a separate live read');
 assert.match(studioSource,/^\/\/ Intended: the latch is authoritative for displayed telemetry/m,
  'the authority split between the latch and the execution clock must be stated in the code');
});

// The execution clock is a documented, harness-enforced live surface: freezing it
// to match the HUD would break tools/accessibility-browser.mjs's
// freeze-reference-display-independent-of-execution case, so guard the split.
test('the execution clock stays live while the display latch is frozen',()=>{
 const clock=assignment("$('simClock').textContent","\\$\\('simClock'\\)\\.textContent");
 assert.match(clock,/(^|[^.\w])observation\.clock\.elapsedMs/,
  '#simClock reports the live execution clock, not the latched display time');
 assert.doesNotMatch(clock,/\bshown\b/,'#simClock must not be frozen together with the display set');
 assert.match(read('tools/accessibility-browser.mjs'),/freeze-reference-display-independent-of-execution/,
  'the live execution clock is asserted independently of the frozen display');
 assert.match(read('studio/i18n-en.mjs'),/Execution and recording continue independently/,
  'the freeze notice tells the operator that execution continues');
 // The notice moved with its catalog block on 2026-12-25: studio/i18n-catalogs.mjs is now a thin
 // whole-catalog entry point, and the authored text lives in the per-locale module beside it. Pinning
 // the source locale here keeps the sentence under test even if a translation rewords it, because the
 // English block is the contract the runtime copies onto the screen.
 assert.match(read('studio/i18n.mjs'),/from '.\/i18n-en\.mjs'/,
  'the source locale is the module the page actually loads first');
});

// (2) The README perspective count must equal the shipped workspace set.
const WORDS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
test('README states the measured number of integrated perspectives',()=>{
 const shipped=studioSource.match(/^const pages=\[([^\]]+)\]/m)[1]
  .split(',').map(id=>id.trim().replace(/^'|'$/g,''));
 assert.equal(new Set(shipped).size,shipped.length,'studio/app.mjs page ids are unique');
 const htmlPages=[...new Set([...read('index.html').matchAll(/data-page="([a-z]+)"/g)].map(m=>m[1]))];
 assert.deepEqual([...htmlPages].sort(),[...shipped].sort(),
  'index.html data-page sections and the studio/app.mjs page list must name one workspace set');
 const harness=read('tools/accessibility-browser.mjs').match(/^const views=\[([^\]]+)\]/m)[1]
  .split(',').map(id=>id.trim().replace(/^'|'$/g,''));
 assert.deepEqual([...harness].sort(),[...shipped].sort(),
  'the accessibility harness must walk the workspace set the application declares');
 const claim=read('README.md').match(/^-\s+([A-Za-z]+) integrated engineering perspectives/m);
 assert.ok(claim,'README.md states an integrated perspective count');
 assert.equal(WORDS[claim[1].toLowerCase()],shipped.length,
  `README.md claims "${claim[1]}" integrated perspectives but studio/app.mjs ships ${shipped.length} (${shipped.join(', ')})`);
});

// (3) The file a release auditor opens first has to explain itself in place.
test('manifest.json declares itself a historical draft record',()=>{
 const manifest=JSON.parse(read('manifest.json'));
 assert.equal(manifest.scope,'HISTORICAL_SNAPSHOT');
 assert.equal(manifest.status,'DRAFT_UNSIGNED');
 assert.match(manifest.note,/historical draft manifest/i,
  'manifest.json must say in-file that it is a historical draft manifest, not a current inventory');
 assert.match(manifest.note,/package\.json/,
  'manifest.json must name package.json as the version authority its draft token does not describe');
 assert.match(manifest.note,/tools\/manifest_pins\.py/,'manifest.json must name its validator');
 assert.equal(Object.keys(manifest.files).length,34,
  'the pin map is the historical record source_manifest_blob pins; it may not be regrown');
 assert.match(manifest.files['src/app.mjs'],/^[0-9a-f]{64}$/,
  'the src/ pins stay: they are facts about source_commit, not stale HEAD paths');
});

// (4) A studio module with no production importer must record its own status.
const IMPORTS=/(?:from|import)\s*\(?\s*['"]([^'"]+\.mjs)['"]/g;
const PRODUCTION_DIRS=['studio','lab','core','desktop','services','diagnostics','requirements','contracts','runtime','ui','collaboration','cli','tools'];
function walk(dir,out=[]){
 for(const name of readdirSync(join(root,dir))){
  const path=join(root,dir,name);
  if(statSync(path).isDirectory())walk(dir+'/'+name,out);
  else if(name.endsWith('.mjs'))out.push(dir+'/'+name);
 }
 return out;
}
function importersOf(target){
 const found=[];
 for(const path of PRODUCTION_DIRS.flatMap(d=>walk(d))){
  if(path===target)continue;
  for(const m of read(path).matchAll(IMPORTS)){
   if(m[1].split('/').pop()===target.split('/').pop())found.push(path);
  }
 }
 return [...new Set(found)];
}
test('a wired studio module records its reachability and its importer',()=>{
 // studio/scenario-editor.mjs was DEAD at 04b27c34 and is now LIVE: the recorded
 // outstanding work was the app.mjs integration pass, which studio/virtual-simulation.mjs
 // performed. The assertion is strengthened, not removed — a module with a production
 // importer must name it, and the register citations stay required.
 const path='studio/scenario-editor.mjs';
 const importers=importersOf(path);
 assert.ok(importers.includes('studio/virtual-simulation.mjs'),
  `${path} must be reached through the composition surface; found ${JSON.stringify(importers)}`);
 assert.equal(importers.length,1,
  `${path} must have exactly one production importer, so its reachability stays single-sourced`);
 assert.ok(read('desktop/main.mjs').includes("'scenario-editor'"),
  `${path} must stay on the desktop static-asset allowlist`);
 const header=read(path).split('\n',24).join('\n');
 assert.match(header,/REACHABILITY/,`${path} must record its reachability in its own header`);
 assert.match(header,/LIVE/,`${path} must state its measured reachability state`);
 assert.match(header,/virtual-simulation\.mjs/,
  `${path} must name its importer, so the header and the graph cannot diverge silently`);
 assert.match(header,/reuse-catalog\.json/,
  `${path} must cite the existing machine-readable register rather than start a parallel list`);
 assert.match(header,/module-graph-dead-code-disposition/,`${path} must cite the recorded disposition`);
 assert.match(header,/SUPERSEDED CLAIM/,
  `${path} must retain the superseded DEAD record rather than delete it (append-only evidence)`);
});

test('studio modules without a production importer record their reachability',()=>{
 const routes=read('desktop/main.mjs');
 for(const [path,served] of [['studio/demo-cockpit-views.mjs',true]]){
  const route=path.split('/').pop().replace(/\.mjs$/,'');
  assert.deepEqual(importersOf(path),[],
   `${path} gained a production importer; re-measure its REACHABILITY header before this may pass`);
  assert.equal(routes.includes(`'${route}'`),served,
   `${path} served-state in desktop/main.mjs changed; re-measure the header`);
  const header=read(path).split('\n',24).join('\n');
  assert.match(header,/REACHABILITY/,`${path} must record its reachability in its own header`);
  assert.match(header,/reuse-catalog\.json/,
   `${path} must cite the existing machine-readable register rather than start a parallel list`);
  assert.match(header,/module-graph-dead-code-disposition/,`${path} must cite the recorded disposition`);
 }
 assert.match(read('studio/demo-cockpit-views.mjs'),/unimplemented claim/,
  'the demo-shell consumption this module was written for is not wired and must be labelled so');
});
