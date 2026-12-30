// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileWorkspaces} from '../tools/qa-workspace-coverage.mjs';
import {workspacePresetIds,workspacePreset} from '../studio/workspace-presets.mjs';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import net from 'node:net';import {spawn} from 'node:child_process';import {gunzipSync} from 'node:zlib';import {dirname,join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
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
// S2-001 / S2-003 (PRD-091, PRD-093): the workspace-rail button rules must not leak into the
// horizontal #menubar, and rail labels must not be broken inside a word. Cascade position decides
// the effective value, so this gate parses studio/style.css rule-by-rule instead of grepping.
// Stated limits: this reads committed CSS bytes only. It renders no page, measures no computed
// style and is not a visual approval; product acceptance NOT RUN.
test('the workspace rail button rules stay scoped away from the menu bar', () => {
 const css = read('studio/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
 const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
 const selectorParts = sel => sel.split(',').map(s => s.trim());
 const isBareNavLink = part => /(^|[\s>+~])nav button(?![-\w])/.test(part)
  && !/#nav\b/.test(part) && !/\.shell>nav\b/.test(part);
 // Every <nav> in index.html is either #nav (the rail) or #menubar (index.html:5), so an unscoped
 // `nav button` rule also sizes the five .cockpit-menu-button entries. None may set a percentage
 // width: that is what turned the menu bar into five full-width stacked rows.
 for (const [sel, body] of rules) {
  for (const part of selectorParts(sel)) {
   if (isBareNavLink(part)) {
    assert.ok(!/(?<![-\w])width\s*:\s*[^;]*\d+%/.test(body),
     'unscoped "nav button" rule sets a percentage width and leaks into #menubar: ' + part + ' { ' + body.slice(0, 90) + ' }');
   }
  }
 }
 const declarations = selector => rules.flatMap(([sel, body], index) => selectorParts(sel).join(',') === selector
  ? [...body.matchAll(/([a-z-]+)\s*:\s*([^;}]+)/g)].map(m => [index, m[1], m[2].trim()]) : []);
 const railWidth = declarations('#nav button,#componentList button').filter(([, k]) => k === 'width').pop();
 assert.ok(railWidth && railWidth[2] === '100%',
  'the rail sizing rule must be scoped to #nav button,#componentList button, got ' + railWidth);
 assert.ok(rules.some(([sel, body]) => selectorParts(sel).includes('.menubar') && /display\s*:\s*flex/.test(body)),
  '.menubar must remain a flex row');
 // The rail column of every .shell grid declaration must fit the longest one-word label
 // (Architecture / Requirements / Verification). Measured at 126px the label broke mid-word.
 const railColumns = rules.flatMap(([, body]) => [...body.matchAll(/grid-template-columns\s*:\s*([^;}]+)/g)])
  .map(m => /^\s*(\d+)px\b/.exec(m[1]))
  .filter(Boolean).map(m => Number(m[1]));
 assert.ok(railColumns.length >= 5, 'the shell grid declarations must carry a nav rail column');
 assert.ok(Math.min(...railColumns) >= 150,
  'nav rail column is ' + Math.min(...railColumns) + 'px; below 150px workspace labels break mid-word');
 // Later rule wins at equal specificity, so take the overflow-wrap of the last matching declaration.
 const matches = declarations('#nav button').concat(declarations('#nav button,#componentList button'))
  .filter(([, k]) => k === 'overflow-wrap').sort((a, b) => a[0] - b[0]);
 const winningWrap = matches.pop();
 assert.ok(winningWrap && /break-word|normal/.test(winningWrap[2]),
  'the last #nav button overflow-wrap must not be "anywhere", got ' + winningWrap);
 assert.ok(rules.some(([sel, body]) => /(^|,)\s*#nav\s*$/.test(sel) && /overflow-x\s*:\s*auto/.test(body)),
  'the rail needs overflow-x:auto as the escape hatch at narrow widths');
});
// S2-33 (PRD-094): #workspaceTabs collapsed to 45px of a 1,089px scrollWidth because it shared one
// wrapping flex line with the tab tools at flex-basis 0. The strip needs a real basis and the tools
// must not shrink it; the clipped state needs a declared affordance in the shipped markup.
// Stated limits: committed bytes only — no rendering, no measured pixel boxes; product acceptance NOT RUN.
test('the tab strip keeps a flex basis and declares scroll affordances', () => {
 const css = read('studio/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
 // Cascade order decides the winner, but only within the same condition: strip the @media blocks so
 // the "last rule wins" scan below sees the unconditional declarations. Media blocks are asserted
 // separately.
 const base = css.replace(/@media[^{]+\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
 const rules = [...base.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
 const strip = rules.filter(([sel]) => sel === '.tab-bar .workspace-tabs');
 assert.ok(strip.length >= 1, 'the tab strip needs a rule inside .tab-bar');
 const winner = strip[strip.length - 1][1];
 const basis = /flex\s*:\s*[^;}]*?(\d+)px/.exec(winner) ?? /flex-basis\s*:\s*(\d+)px/.exec(winner);
 assert.ok(basis && Number(basis[1]) >= 320, 'tab strip flex basis must reserve >=320px, got: ' + winner);
 const min = /min-width\s*:\s*(\d+)px/.exec(winner);
 assert.ok(min && Number(min[1]) >= 240, 'tab strip needs a min-width floor, got: ' + winner);
 const tools = rules.filter(([sel]) => /^\.tab-bar>(\.tab-actions|label|button|\.tab-scroll-group)(,|, )*/.test(sel)).map(([, b]) => b);
 assert.ok(tools.some(b => /flex\s*:\s*0 0 auto/.test(b)), 'tab tools must be flex:0 0 auto so they cannot squeeze the strip');
 assert.ok(/@media\(max-width:740px\)\{[^@]*\.tab-bar \.workspace-tabs\{flex:1 0 100%/.test(css),
  'the narrow single-column rule must still put the strip on its own full-width line');
 const html = read('index.html');
 const bar = /<div class="tab-bar">[\s\S]*?<\/div><div id="pageDeck"/.exec(html);
 assert.ok(bar, 'the tab bar markup region is present');
 for (const id of ['tabsScrollBack', 'tabsScrollForward', 'tabOverflow']) {
  assert.ok(html.includes('id="' + id + '"'), 'the strip needs a real affordance control: #' + id);
  assert.ok(bar[0].includes('id="' + id + '"'), '#' + id + ' belongs inside the tab bar');
  const tag = new RegExp('<(button|select)[^>]*\\bid="' + id + '"[^>]*>').exec(bar[0]);
  assert.ok(tag && /data-i18n-aria="([A-Za-z0-9_]+)"/.test(tag[0]),
   '#' + id + ' must carry a translated accessible name via data-i18n-aria');
 }
 const app = read('studio/app.mjs');
 assert.ok(app.includes('function syncTabStripAffordances'), 'the affordances are synced from renderTabs');
 const renderTabs = /^function renderTabs\(\)\{.*$/m.exec(app)?.[0] ?? '';
 assert.ok(renderTabs.includes('syncTabStripAffordances();'), 'renderTabs updates the affordances');
 assert.ok(app.includes("for(const id of ['tabsScrollBack','tabsScrollForward','tabOverflow'])$(id).hidden=!clipped"),
  'the affordances stay hidden while the strip is not clipped');
});
// S2-19 (PRD-092): #notice sits in the <footer> at the end of a 3,133px document, so guard() failures
// were written ~2,000px below the fold (measured box y=3123 vs clientH 1080 at 1920x1080). The shell
// must mirror every notify() message into a viewport-anchored region while keeping #notice as the
// persistent log. Stated limits: committed bytes only — no rendering, no measured inView flag; a PASS
// is not a visual approval and product acceptance NOT RUN.
test('guard() failures reach a viewport-anchored feedback region', () => {
 const html = read('index.html'), app = read('studio/app.mjs');
 const region = /<div id="actionFeedback"[^>]*><\/div>/.exec(html);
 assert.ok(region, 'the workbench needs an #actionFeedback region element');
 const tag = region[0];
 assert.match(tag, /class="action-feedback"/, 'the region needs its stylesheet hook');
 assert.match(tag, /role="region"/, 'the region is landmark-addressable');
 assert.match(tag, /data-i18n-aria="[A-Za-z0-9_]+"/, 'the region label is catalog-bound, not a bare English literal');
 assert.match(tag, /hidden/, 'the region stays out of the layout until the first message');
 const workbench = /<main id="workbench"[^>]*>([\s\S]{0,240})/.exec(html);
 assert.ok(workbench && workbench[1].includes('id="actionFeedback"'), 'the region is anchored inside #workbench, not in the footer');
 assert.match(html, /<footer><span id="notice" role="status" aria-live="polite">/, '#notice stays the persistent footer log');
 const css = read('studio/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
 const regionRule = /\.action-feedback\{[^}]*\}/.exec(css);
 assert.ok(regionRule && /position:fixed/.test(regionRule[0]), 'the region must be fixed so it cannot fall below the fold');
 const errorRule = /\.action-feedback \.toast\[data-level=error\]\{[^}]*\}/.exec(css);
 assert.ok(errorRule && /var\(--danger\)/.test(errorRule[0]), 'error toasts carry a non-colour-dependent border token');
 assert.ok(app.includes('function pushToast'), 'the toast builder exists');
 const notify = /const notify=\(message,level='info'\)=>\{[^\n]*\n?/.exec(app)[0];
 assert.ok(/pushToast\(value,level\)/.test(notify), 'notify() mirrors every message, so guard() cannot miss it');
 assert.ok(notify.includes("$('notice')") && /n\.textContent=value/.test(notify), 'notify() still writes the persistent #notice log');
 assert.match(app, /toast\.setAttribute\('role',level==='error'\?'alert':'status'\)/, 'errors are announced assertively');
 assert.match(app, /while\(region\.children\.length>MAX_TOASTS\)/, 'the region is bounded');
 assert.match(app, /const TOAST_TTL=\{[^}]*error:0/, 'an error stays until dismissed');
});
// S1-015 / S2-12 (PRD-266, PRD-267): every heading used the "<name> Studio" brand pattern — including
// the ungrammatical "Engineering assistant Studio" — and each eyebrow renamed its own workspace again
// ("04 / DEVELOPMENT" over nav "Software" and h1 "Software Studio"). One canonical term per workspace
// now binds the heading through the catalog, the ordinal carries the workflow position and the brand
// pattern moves to document.title, which renderPages sets per active workspace.
// Stated limits: committed bytes only; no rendered text was measured. Product acceptance NOT RUN.
test('one canonical workspace term across heading, eyebrow and document title', async () => {
 const {catalogs}=await import('../studio/i18n-catalogs.mjs');
 const html=read('index.html'), app=read('studio/app.mjs');
 assert.doesNotMatch(html,/<h1[^>]*>[^<]* Studio<\/h1>/,'a heading still carries the " Studio" brand suffix');
 const ordinals=[.../const pages=\[([^\]]+)\]/.exec(app)[1].matchAll(/'([a-z-]+)'/g)].map(m=>m[1]);
 assert.equal(ordinals.length,11,'eleven workspaces are ordered by the shell');
 const sections=[...html.matchAll(/<section data-page="([a-z-]+)"[\s\S]{0,400}?<p class="eyebrow"([^>]*)>([^<]*)<\/p>\s*<h1([^>]*)>([^<]*)<\/h1>/g)];
 assert.equal(sections.length,11,'every workspace section pairs an eyebrow with a bound heading');
 const i18n=read('studio/i18n.mjs');
 assert.match(i18n,/querySelectorAll\('\[data-i18n-ordinal\]'\)/,
  'bindLocale must rebuild the ordinal eyebrows, otherwise they stay English while their own heading translates');
 for(const [,page,ebAttrs,eyebrow,h1Attrs,h1Text] of sections){
  const label=catalogs.en[page];
  assert.ok(/data-i18n="/.test(h1Attrs),page+': the heading must be catalog-bound');
  assert.equal(/data-i18n="([^"]+)"/.exec(h1Attrs)[1],page,page+': the heading binds its own workspace key');
  assert.equal(h1Text.trim(),label,page+': heading text must equal the canonical nav label');
  const [ordinal,noun]=eyebrow.split(' / ');
  assert.equal(Number(ordinal),ordinals.indexOf(page)+1,page+': the eyebrow ordinal must be the shell workspace position, got '+ordinal);
  assert.equal(noun,label.toUpperCase(),page+': the eyebrow noun must be the canonical term, got '+noun);
  // PRD-089: the eyebrow is the same canonical term, so it must resolve through the same catalog key
  // instead of being a second hand-written English copy of it.
  assert.equal(/data-i18n="([^"]+)"/.exec(ebAttrs)?.[1],page,page+': the eyebrow binds the same workspace key as its heading');
  assert.equal(/data-i18n-ordinal="(\d\d)"/.exec(ebAttrs)?.[1],ordinal,page+': the eyebrow ordinal must be markup, not copy');
 }
 const assistant=sections.find(([,page])=>page==='assistant');
 assert.equal(ordinals.indexOf('assistant')+1,11,'the assistant sits in the last workflow slot');
 assert.match(assistant[3],/^\d\d \/ /,'the assistant eyebrow uses an ordinal like every other workspace, not a state word');
 assert.match(app,/document\.title=t\('studioTitle',\{name:pageLabel\(page\)\}\)/,
  'the brand pattern belongs to document.title so browser tabs and history entries differ per workspace');
 assert.ok(!read('studio/i18n.mjs').includes("querySelectorAll('[data-page] h1')"),
  'bindLocale must not overwrite the canonical heading with the brand pattern');
});
// S2-39 (PRD-258): #renderState carried the engine telemetry record verbatim — "WebGL2 · Idle · no GPU
// frames · 2 · software-minimum · authored reference geometry · low" — two bare integers and three
// internal tier tokens with no label anywhere. The hero line must be human copy, with the telemetry
// record moved into an adjacent labelled disclosure.
// Stated limits: committed bytes only; the rendered string was not measured in a browser. NOT RUN.
test('the renderer status line is human copy with a labelled telemetry disclosure', async () => {
 const html = read('index.html'), app = read('studio/app.mjs');
 assert.match(html, /<span id="renderState" class="state" data-i18n="renderInitializing">/, 'the status line is catalog-bound');
 const pair = /<span id="renderState"[\s\S]{0,320}?<details id="renderDetails"[\s\S]{0,220}?id="renderTelemetry"/.exec(html);
 assert.ok(pair, '#renderTelemetry must sit inside a disclosure adjacent to #renderState');
 assert.match(html, /<details id="renderDetails"[^>]*hidden><summary data-i18n="renderTechnicalDetails">/, 'the disclosure label is catalog-bound and collapsed by default');
 const fn = /function renderStatusLine\(s=rendererStatus\)\{[\s\S]*?\n\}/.exec(app);
 assert.ok(fn, 'the visible status sentence is built by renderStatusLine');
 const body = fn[0];
 assert.match(app, /function reportRenderStatus\(s\)\{[\s\S]*?rendererStatus=s;[\s\S]*?paintRenderState\(\);/, 'the renderer callback records the status and repaints');
 assert.doesNotMatch(body, /s\.backend|s\.configuration/,
  'raw backend and configuration identifiers must not be composed into the visible status line');
 // s.qualityTier may only appear as a catalog-key lookup whose miss yields null, never as the raw token.
 assert.match(body, /Object\.hasOwn\(RENDER_TIER_KEYS,s\.qualityTier\)\?t\(RENDER_TIER_KEYS\[s\.qualityTier\]\):null/,
  'an unrecognised quality tier must be dropped from the sentence, not printed verbatim');
 assert.match(body, /t\('renderStatusIdle'\)/, 'the idle state is a sentence, not "Idle · no GPU frames"');
 assert.match(body, /t\('renderStatusRunning',\{fps\}\)/, 'the frame rate is labelled by the catalog pattern');
 assert.match(body, /RENDER_TIER_KEYS/, 'a known quality tier is named by the existing quality* label');
 // The tier mapping must cover every tier the renderer can report, or an unknown tier silently drops
 // out of the sentence while the raw token stays visible in the disclosure.
 const tiers = /const RENDER_TIER_KEYS=(\{[^}]*\})/.exec(app)?.[1] ?? '';
 const mapped = [...tiers.matchAll(/'([^']+)':\s*'(quality[A-Za-z]+)'/g)].map(m => m[1]).sort();
 assert.deepEqual(mapped, ['offline-cinematic', 'software-minimum', 'standard-engineering', 'ultra-photorealistic'],
  'every advertised quality tier maps to a catalog label');
 for (const [, key] of [...tiers.matchAll(/:\s*'(quality[A-Za-z]+)'/g)]) {
  const {catalogs: c} = await import('../studio/i18n-catalogs.mjs');
  assert.ok(typeof c.en[key] === 'string' && c.en[key].trim(), key + ': the tier label must exist in the catalog');
 }
 const paint = /function paintRenderState\(\)\{[\s\S]*?\n\}/.exec(app)?.[0] ?? '';
 assert.match(paint, /\$\('renderTelemetry'\)\.textContent=/, 'the raw record stays reachable in the disclosure');
 // LEAD-040 (found at fd5344df): PRD-258 left the renderer backend readable only off a localised
 // sentence, which broke tools/browser-smoke.mjs's engine assertion and both STUDIO-REV-000008 refusal
 // branches. The lifecycle is therefore mirrored on non-localised data-* hooks written from the record.
 assert.match(app, /function paintRenderHooks\(state,engine,engineMissing\)\{const el=\$\('renderState'\);el\.dataset\.renderState=state;el\.dataset\.engine=engine\?\?'';/,
  'the hook writer must set data-render-state and data-engine on the element the app already owns');
 assert.match(paint, /paintRenderHooks\(rendererStatus\.idle\?'idle':'running',String\(rendererStatus\.backend\?\?''\)\)/,
  'the initialised hook must take the backend from the renderer record, never from a localised sentence');
 assert.match(app, /paintRenderHooks\('initializing',''\)/,
  'the non-terminal start of the lifecycle must be machine-visible so an instrument can wait it out');
 assert.match(app, /await makeRenderer\([\s\S]{0,60}?s=>\{reportRenderStatus\(s\)/, 'the renderer callback uses the helper');
 // #renderState carries data-i18n so the un-scripted first paint is localized, which means bindLocale
 // rewrites it on every locale switch. The live sentence must be re-painted afterwards, or switching
 // language while the renderer runs silently reverts the hero line to "Starting the 3D preview".
 const repaint = /function refreshLanguage\(\)\{[\s\S]{0,80}/.exec(app)?.[0] ?? '';
 assert.match(repaint, /bindLocale\(document,i18n\);\s*paintRenderState\(\)/,
  'refreshLanguage must re-paint the live renderer status after bindLocale rewrites the bound node');
 // The degraded path is user-facing copy too, so it must not write an English literal.
 const degraded = /function graphicsDegraded\(error\)\{[\s\S]*?\n\}/.exec(app)?.[0] ?? '';
 assert.ok(degraded, 'graphicsDegraded is present');
 assert.match(degraded, /t\('renderUnavailable'\)/, 'the degraded status line is catalog-bound');
 assert.doesNotMatch(degraded, /textContent='3D unavailable|'3D unavailable · '/,
  'the degraded status line must not be a hardcoded English literal');
 assert.match(degraded, /paintRenderHooks\('unavailable','',error\.engineMissing\?'true':'false'\)/,
  'LEAD-040: both degradation paths must be machine-visible, and only the dependency refusal sets engine-missing');
 const {catalogs} = await import('../studio/i18n-catalogs.mjs');
 for (const locale of Object.keys(catalogs)) {
  const value = catalogs[locale].renderStatusRunning;
  assert.ok(typeof value === 'string' && /\{fps\}/.test(value), locale + ': the running pattern must keep the {fps} placeholder');
  // English is the source of the pattern, so only the twelve derived locales can be caught copying it.
  if(locale!=='en')assert.notEqual(value, catalogs.en.renderStatusRunning, locale + ': the status sentence must actually be translated');
 }
 // LEAD-040 non-vacuity: no shipped locale's renderer sentence carries an engine token, which is the
 // measured reason the browser instrument must read data-engine instead of #renderState.textContent.
 for (const locale of Object.keys(catalogs)) {
  for (const key of ['renderInitializing','renderStatusIdle','renderStatusRunning','renderUnavailable']) {
   const value = catalogs[locale][key];
   assert.ok(typeof value === 'string' && value.trim(), locale + '.' + key + ': the renderer status key must exist');
   assert.doesNotMatch(value, /WebGL|WebGPU/,
    locale + '.' + key + ': the backend token must not leak into the status copy (the instrument reads the hook)');
  }
 }
 assert.notEqual(catalogs.en.renderStatusIdle, 'Idle · no GPU frames', 'the telemetry string is not the user-facing copy');
});
// S2-20 (PRD-270): studio/app.mjs's table() is the generator behind the great majority of the Studio's
// data tables. It labelled only the scroll wrapper, so the <table> element itself had no accessible
// name, and every header was a bare <th>, so no engineering column could be ordered from the keyboard.
// Stated limits: no browser here (playwright absent, node_modules absent), so this reads generator
// source and does not render a table. A computed-style or DOM-count claim is NOT RUN.
test('generated data tables carry an accessible name and keyboard sort', () => {
 const app = read('studio/app.mjs'), css = read('studio/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
 const fn = /\nfunction table\(root,headers,rows,emptyContext\)\{[\s\S]*?\n\}\n/.exec(app);
 assert.ok(fn, 'table() is present');
 const body = fn[0];
 // Accessible name on the table element, in the position HTML requires for a caption.
 assert.match(body, /grid\.createCaption\(\)/,
  'the generated table names itself with a caption, not only the scroll wrapper');
 assert.match(body, /captionNode\.className='table-caption'/, 'the caption is class-scoped so existing visible captions keep their own style');
 assert.match(body, /captionNode\.textContent=tableLabel/, 'the caption carries the derived table name');
 assert.ok(/wrap\.setAttribute\('aria-label',tableLabel\)/.test(body), 'the scroll region keeps its label');
 // Sortable headers are real buttons that report their direction.
 assert.match(body, /cell\.setAttribute\('aria-sort',active\.direction\)/, 'the ordered column reports its direction');
 assert.match(body, /cell\.setAttribute\('aria-sort','none'\)/, 'every other column says none');
 assert.match(body, /control\.type='button'/, 'the sort control is a real button, so it is reachable by keyboard');
 assert.match(body, /control\.className='table-sort'/, 'the sort control is styled as a header, not a raised control');
 // A column holding DOM nodes has no defined order, so it must be left alone rather than given a
 // sort button that would silently reorder rows containing live controls.
 assert.match(body, /if\(!columnSortable\(rows,index\)\)\{r\.append\(cell\);continue;\}/,
  'a column of Node values stays an unsortable plain header cell');
 assert.match(app, /const columnSortable=\(rows,index\)=>rows\.every\(row=>!\(row\?\.\[index\] instanceof Node\)/,
  'sortability is decided by whether every cell in the column is a primitive');
 // The order must be applied to the whole row set before paging, or "sort" would only reorder the
 // 200 rows already on the page, and it must be stable so equal keys never shuffle between renders.
 const windowCall = /const window=accessibleSamplePage\((\w+),/.exec(body);
 assert.ok(windowCall, 'the row window is built after ordering');
 assert.equal(windowCall[1], 'ordered', 'sorting is applied before paging, not within one page');
 assert.match(app, /return byText!==0\?byText\*factor:\(a\.order-b\.order\)/,
  'the comparator breaks ties on original row order, so equal keys do not shuffle');
 assert.match(app, /localeCompare\(String\(y\.text\),i18n\.locale,\{numeric:true,sensitivity:'base'\}\)/,
  'text ordering is locale-aware and numeric-aware, not a raw codepoint compare');
 // The chosen column and direction survive a re-render of the same region.
 assert.match(app, /tableSortState=new WeakMap\(\)/, 'sort state is keyed per table region');
 assert.match(body, /tableSortState\.get\(root\)/, 'the stored sort is read back on re-render');
 // Every <table> the Studio builds must be named, not just the one generator this row cited.
 const studioDir = new URL('../studio/', import.meta.url);
 const unnamed = [];
 for (const file of readdirSync(studioDir).filter(f => f.endsWith('.mjs'))) {
  const src = read('studio/' + file);
  const re = /(?:const|let|var)\s+([\w$]+)\s*=[^;=\n]*createElement\(\s*['"]table['"]\s*\)|(?:const|let|var)\s+([\w$]+)\s*=\s*el\(\s*['"]table['"]\s*\)/g;
  for (const m of src.matchAll(re)) {
   const id = m[1] || m[2]; if (!id) continue;
   const esc = id.replace(/\$/g, '\\$');
   const named = new RegExp(esc + "\\.setAttribute\\(\\s*['\"]aria-label['\"]").test(src)
    || new RegExp(esc + '\\.createCaption\\(').test(src)
    || new RegExp(esc + "\\.append\\([^)]*caption").test(src);
   if (!named) unnamed.push(file + ':' + id);
  }
 }
 assert.deepEqual(unnamed, [], 'every generated <table> in studio/ must carry an accessible name');
 assert.ok(css.includes('.table-sort{'), 'the sort control has styling so the header row stays legible');
 assert.ok(css.includes('caption.table-caption{'), 'the caption has scoped styling');
});
test('the table sort labels exist in all thirteen locales', async () => {
 const {catalogs} = await import('../studio/i18n-catalogs.mjs');
 for (const key of ['sortColumn', 'sortAscending', 'sortDescending']) {
  assert.ok(typeof catalogs.en[key] === 'string' && catalogs.en[key].trim(), 'en: missing ' + key);
  for (const locale of Object.keys(catalogs)) {
   assert.ok(typeof catalogs[locale][key] === 'string' && catalogs[locale][key].trim(), locale + ': missing ' + key);
   if (locale !== 'en') assert.notEqual(catalogs[locale][key], catalogs.en[key], locale + ': ' + key + ' must be translated, not copied from English');
  }
 }
 // sortColumn names the column, so the placeholder must survive in every locale; the state labels
 // must not invent one, because the call site passes no parameters.
 for (const locale of Object.keys(catalogs)) {
  assert.match(catalogs[locale].sortColumn, /\{column\}/, locale + ': sortColumn must keep the {column} placeholder');
  assert.doesNotMatch(catalogs[locale].sortAscending, /\{/, locale + ': sortAscending takes no placeholder');
  assert.doesNotMatch(catalogs[locale].sortDescending, /\{/, locale + ': sortDescending takes no placeholder');
 }
});
const fixture=()=>createWorkspaceServer({router:{profileIds:[],close(){},hasPending:()=>false},scope:{workspaceId:'test-workspace',projectId:'test-project',sessionGeneration:1},token:'a'.repeat(64)});
test('new entrypoint and module assets are served by trusted host without old foundation renderer',async()=>{
 const host=await fixture();try{const root=await fetch(host.origin+'/');assert.equal(root.status,200);assert.match(await root.text(),/Visual vehicle engineering/);
 for(const file of [...modules,'studio/style.css','lab/vehicle-geometry.mjs']){const res=await fetch(host.origin+'/'+file);assert.equal(res.status,200,file);assert.match(res.headers.get('content-security-policy'),/script-src 'self'/);assert.equal((await fetch(host.origin+'/'+file,{method:'POST',body:'{}'})).status,404);}
 for(const file of ['/src/app.mjs','/src/style.css','/src/domain.mjs','/lab/index.html','/lab/workspace.html','/lab/replay.html','/requirements/studio/','/diagnostics/','/runtime/bridge.py'])assert.equal((await fetch(host.origin+file)).status,404,file);
 }finally{await host.close();}
});
let chromium,browserReason='Playwright unavailable';
try{({chromium}=await import('playwright'));browserReason=existsSync(process.env.SDV_CHROMIUM_EXECUTABLE||chromium.executablePath())?false:'Chromium binary unavailable';}catch{}
test('new shell browser journey: graph, simulation, recording, drafts and display preferences',{timeout:120000},async t=>{
 if(browserReason){if(process.env.ZARC_REQUIRE_NEXT_STUDIO_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{browser=await chromium.launch({headless:true,...(process.env.SDV_CHROMIUM_EXECUTABLE?{executablePath:process.env.SDV_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(host.origin+'/');await page.locator('#nav button').first().waitFor();await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Reference EV');
 await vehicleJourney(page);await page.goto(host.origin+'/');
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

/* PRD-095 — "Each workspace is a 2-7 screen single-column scroll with no in-page navigation".
 Proven at source/structure level only. No browser exists in this environment (playwright and node_modules
 are absent), so nothing here asserts a rendered height, a computed style or a real scroll position; the
 acceptance phrase "reachable in <=2 scrolls at 1440x900" needs a browser and is deliberately NOT claimed. */
test('each long workspace exposes an anchored, keyboard-reachable, catalog-bound section index',async()=>{
 const app=read('studio/app.mjs'),css=read('studio/style.css'),html=read('index.html');
 const paint=/function paintPageIndex\(section\)\{[\s\S]*?\n\}\n/.exec(app);
 assert.ok(paint,'the shell must build a per-workspace section index');
 const body=paint[0];
 assert.match(body,/querySelectorAll\('h2,h3,legend,details>summary'\)/,
  'the named groups on these pages are headings, fieldset legends and disclosures; indexing only headings would leave the Requirements page with a single entry');
 assert.match(body,/heads\.length<2/, 'a workspace with fewer than two groups must not gain a pointless index');
 assert.match(body,/document\.createElement\('nav'\)/,'the index must be a nav landmark, not loose links');
 assert.match(body,/setAttribute\('aria-labelledby',titleId\)/,
  "the nav takes its accessible name from its own visible title rather than duplicating copy in aria-label");
 assert.match(body,/document\.createElement\('ul'\)/,'entries are a list so count and position are announced');
 assert.match(body,/a\.href='#'\+h\.id/,
  'entries must be real fragment anchors so keyboard activation, history and the browser in-page find work');
 assert.match(body,/h\.id=id;/,'an anchor needs a target id before it can reach anything');
 assert.match(body,/document\.getElementById\(id\)\|\|taken\.has\(id\)/,
  'generated ids must be tested against the ids this single document already declares');
 assert.match(body,/classList\.add\('index-target'\)/,
  'targets keep their own ids when they have them, so the scroll offset is applied by class not by prefix');
 assert.match(body,/if\(!\/\^\(SUMMARY\|A\|BUTTON\|INPUT\|SELECT\|TEXTAREA\)\$\/\.test\(h\.tagName\)\)h\.tabIndex=-1;/,
  'a non-focusable anchor target must become programmatically focusable or keyboard activation leaves focus behind');
 assert.match(body,/title\.textContent=t\('sectionIndex'\)/,'the index title comes from the catalog, not hardcoded English');
 assert.match(body,/if\(existing\)existing\.remove\(\);/,'rebuilding must not stack a second index on the same workspace');
 const pages=/function renderPages\(\)\{[\s\S]*?\n\}\n/.exec(app);
 assert.ok(pages,'renderPages must be locatable to prove the index is rebuilt with it');
 assert.match(pages[0],/if\(!p\.hidden\)paintPageIndex\(p\);else p\.querySelector\(':scope > \.page-index'\)\?\.remove\(\);/,
  'the index is built for the shown panel and dropped from a hidden one');
 const refresh=/function refreshLanguage\(\)\{[\s\S]{0,700}/.exec(app)[0];
 assert.match(refresh,/renderPages\(\)/,
  'refreshLanguage repaints the pages, which is what carries the index and its labels across a locale switch');
 assert.match(css,/\.page-index\{[^}]*position:sticky;inset-block-start:0/,
  'the index must stay reachable while the workspace scrolls, using a logical offset so RTL mirrors it');
 assert.match(css,/\.page-index-title\{[^}]*text-transform:uppercase/, 'the index label needs a distinct visual role');
 assert.match(css,/\.page-index a\{[^}]*border:1px solid var\(--line\)/, 'index entries need a visible control affordance');
 assert.match(css,/\.index-target\{[^}]*scroll-margin-block-start/,
  'an anchor must not come to rest underneath the sticky index it was reached through');
 assert.match(css,/@media print\{\.page-index\{display:none\}\}/,'a screen navigation must not print as dead links');
 assert.ok(!html.includes('>On this page<'),
  'the index is built from live headings, so no English copy belongs in the static markup');
 const {catalogs:c}=await import('../studio/i18n-catalogs.mjs');
 const {catalogIssues}=await import('../studio/i18n.mjs');
 for(const locale of Object.keys(c)){
  assert.equal(typeof c[locale].sectionIndex,'string',locale+': the index title needs a catalog entry');
  assert.ok(c[locale].sectionIndex.trim().length>1,locale+': the index title must not be empty');
  if(locale!=='en')assert.notEqual(c[locale].sectionIndex,c.en.sectionIndex,locale+': the index title must actually be translated');
 }
 assert.deepEqual(catalogIssues(),[],'the section index key must keep the catalog gate clean');
 /* static structure of the document, measured rather than assumed */
 const starts=[...html.matchAll(/<section data-page="([a-z-]+)"/g)].map(m=>[m[1],m.index]);
 starts.push(['END',html.length]);
 const groups={};
 for(let i=0;i<starts.length-1;i++){
  const part=html.slice(starts[i][1],starts[i+1][1]);
  groups[starts[i][0]]=[...part.matchAll(/<(?:h2|h3)\b|<legend\b|<summary\b/g)].length;
 }
 for(const page of ['vehicle','measurement','project','software','simulation','verification','architecture','hardware'])
  assert.ok(groups[page]>=2,page+': the index only appears with two or more named groups, got '+groups[page]);
 assert.ok(groups.requirements>=2,'the Requirements workspace is named by the acceptance criteria and must have indexable groups, got '+groups.requirements);
});
/* Moved here on 2026-12-25 from the fixw3/studio.ux lane's tests/studio-boot-order.test.mjs. The leg
   imports Playwright, and that specifier is admitted per file in architecture/boundaries.json, which
   tools/dependency-change-gate.mjs lists in SENSITIVE_EXACT and states no DELEGATED_AGENT record can
   satisfy: an agent adding an entry there fails the gate instead of clearing it. This suite is already
   admitted for the specifier and already carries the same createWorkspaceServer fixture (line 307) and
   the same existsSync(process.env.SDV_CHROMIUM_EXECUTABLE||chromium.executablePath()) skip convention, so the leg runs here unchanged and
   no assertion was dropped, widened or silenced in transit. */
test('shell boot order: the module evaluates, the interactive-ready mark lands and the render state paints',{timeout:240000},async t=>{
 if(browserReason){if(process.env.ZARC_REQUIRE_NEXT_STUDIO_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{browser=await chromium.launch({headless:true,...(process.env.SDV_CHROMIUM_EXECUTABLE?{executablePath:process.env.SDV_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(String(e&&e.message||e)));
  await page.goto(host.origin+'/',{waitUntil:'load',timeout:90000});
  const marks=await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0,null,{timeout:60000})
   .then(()=>page.evaluate(()=>performance.getEntriesByName('studio-interactive-ready').map(m=>Math.round(m.startTime)))).catch(()=>null);
  assert.ok(marks&&marks.length>0,'studio-interactive-ready must be marked: the boot statement never completed');
  assert.deepEqual(errors,[],'the shell module must evaluate without throwing');
  /* Everything the boot line was blocking has to be wired now. */
  const shell=await page.evaluate(()=>({shellReady:Boolean(globalThis.__zarcStudio?.version||document.querySelector('#nextStep')),renderState:document.querySelector('#renderState')?.textContent??null}));
  assert.ok(shell.renderState,'the render-status line must be painted by the boot path');
 }finally{if(browser)await browser.close();await host.close();}
});

/* LEAD-063: the comment beside sortCellValue in studio/app.mjs is the only record of WHY that
   comparator may not move out of app.mjs, and it justifies itself with a citation into THIS file by
   line number. Line numbers rot: at ac11ad22c it cited next-studio.test.mjs:264-267, which are the
   table-caption pins, while the comparator tie and its inline i18n.locale read sit at 285-288.
   Correcting the number alone leaves the same trap for the next edit, so the coupling is pinned by
   content here: a future move of these assertions has to move the citation with it or fail a test. */
test('the app.mjs citation beside the sort comparator points at the comparator pins',()=>{
 const app=read('studio/app.mjs'),lines=read('tests/next-studio.test.mjs').split('\n');
 const hit=/next-studio\.test\.mjs:(\d+)-(\d+) pin this comparator/.exec(app);
 assert.ok(hit,'studio/app.mjs no longer cites a line range beside the comparator it pins; keep the comment pointing at a real range or say what replaced it');
 const [start,end]=[Number(hit[1]),Number(hit[2])];
 assert.ok(start>=1&&end>=start,'the citation is not an ordered range: '+hit[1]+'-'+hit[2]);
 assert.ok(end<=lines.length,'the citation runs past the end of this file: '+end+' > '+lines.length);
 const cited=lines.slice(start-1,end).join('\n');
 assert.match(cited,/byText/, 'studio/app.mjs cites '+start+'-'+end+', which does not hold the comparator: '+JSON.stringify(cited.slice(0,120)));
 assert.match(cited,/localeCompare/, 'studio/app.mjs cites '+start+'-'+end+', which does not hold the inline i18n.locale read the comment names');
 assert.match(cited,/the comparator breaks ties/, 'studio/app.mjs cites '+start+'-'+end+', not the comparator tie assertion');
 assert.match(cited,/text ordering is locale-aware/, 'studio/app.mjs cites '+start+'-'+end+', not the locale-aware ordering assertion');
});
/* LEAD-063 successor, measured on consolidated verification run 52154879664 at 479bf79e: four browser
   legs (lab-browser, zarc-browser-cutover, replay-browser, wp06-accessibility) and every shell-booting
   journey in the node battery went red together. The cause is one line in studio/oaif5-zonal-lab.mjs —
   it assigned colSpan onto the return value of Element.append(), and append() returns undefined in the
   DOM, so the assignment threw a TypeError while the module body ran. That aborts studio/app.mjs before
   its boot statement (the line that carries the mark, studio/app.mjs:2079 at this revision), so
   studio-interactive-ready is never marked, #renderState is never painted and the page carries an
   uncaught error; every leg that waits on any of those three goes red on the same throw. Nothing in
   the node battery could see it, because the lab's
   own suite drives a text-recording DOM fake whose append() returns the node.

   This pin reads the SHIPPED source instead of a fake, so no stub can mask it again. It is not a
   browser assertion: it runs wherever the suite runs, which is why it sits beside the boot-order
   journey rather than inside it. Stated limit: it proves no frontend module dereferences the return of
   the void methods listed below; it says nothing about the correctness of any other DOM call, and it
   proves parseability and this hazard class only, not measured browser behaviour. */
const VOID_DOM_METHODS=['append','prepend','setAttribute','removeAttribute','addEventListener','removeEventListener','insertAdjacentHTML','remove'];
function voidReturnReads(text){
 const hits=[];
 for(const name of VOID_DOM_METHODS){
  const call='.'+name+'(';let at=0;
  while((at=text.indexOf(call,at))!==-1){
   at+=call.length;
   let depth=1,index=at;
   while(index<text.length&&depth>0){const ch=text[index];if(ch==='(')depth++;else if(ch===')')depth--;index++}
   if(depth!==0)continue;
   const after=text.slice(index).replace(/^[ \t\r\n]+/,'');
   if(/^[?.][A-Za-z_$]/.test(after))hits.push(name+'() then '+after.slice(0,24));
  }
 }
 return hits;
}
test('no frontend module reads through a DOM method that returns undefined',()=>{
 const files=[];
 for(const dir of ['studio','lab','ui'])for(const name of readdirSync(new URL('../'+dir,import.meta.url)))if(name.endsWith('.mjs'))files.push(dir+'/'+name);
 assert.ok(files.length>200,'the scan saw almost nothing: '+files.length+' modules');
 const offenders=[];
 for(const file of files){const hits=voidReturnReads(read(file));for(const hit of hits)offenders.push(file+': '+hit)}
 assert.deepEqual(offenders,[],'a void DOM method returns undefined, so reading a property off it throws in the browser and aborts the shell boot: '+offenders.join(' | '));
 /* The pin must not be vacuous: this is the shape that made four legs red. */
 const planted=voidReturnReads("body.insertRow().append(el(doc,'td','none')).colSpan = headers.length;");
 assert.equal(planted.length,1,'the pin must report exactly the planted read: '+planted.join(' | '));
 assert.match(planted.join(' '),/^append\(\) then \.colSpan/,'the pin stopped catching the defect it was written for: '+planted.join(' | '));
});

/* WP11-6 (mandate §6 item 6) — the geometric leg the three S2 layout pins say does not exist.
   The 2026-12-24 beta defects were spatial: the workspace rail leaked over the workbench because an
   unscoped `nav button` rule sized the menu bar, #workspaceTabs showed ~45 px of a ~1,089 px
   scrollWidth (S2-33), and a guard() notice was written at y=3123 of a 1,080 px viewport (S2-19)
   because #notice sits at the end of a ~3.1 thousand px document. The tree fixed all three, but every
   gate over them reads committed bytes and says so — see the "committed bytes only — no rendering, no
   measured pixel boxes" limits above this file's browser legs, and the same admission beside the
   .action-feedback rules in studio/style.css. This leg closes that stated gap: it boots the shipped
   shell in a real browser on the trusted loopback host at 1440x900 and measures boxes, so a regression
   of any of the three shapes fails a number rather than a regex.
   Idiom: reuses this file's fixture() (desktop/main.mjs createWorkspaceServer, which listens on port 0
   — tests/dev-server-compression.test.mjs LEAD-045 forbids a fixed bind under tests/), the same
   browserReason skip as the legs at line 337 and line 669, and the same getBoundingClientRect
   measurement shape the render suites use (tests/stu-3d-002-views.test.mjs,
   tests/de-environment-render.test.mjs, tests/desktop-workspace-layout.test.mjs).
   Stated limits: a PASS is a set of measured box relations in headless Chromium at one viewport size.
   It is not a visual approval, it does not qualify another viewport, and product acceptance NOT RUN.
   Hosted legs that execute this: .github/workflows/lab-browser.yml job "browser" (npm test with
   ZARC_REQUIRE_NEXT_STUDIO_BROWSER=1) and .github/workflows/zarc-browser-cutover.yml job
   "verify-cutover" (node --test tests/next-studio.test.mjs with the same gate). */
const stripDeclaration=()=>{
 const css=read('studio/style.css').replace(/\/\*[\s\S]*?\*\//g,'');
 /* Cascade position decides the winner at equal specificity, and an @media block does not apply at
    1440x900, so the unconditional rules are the declaration a 1440x900 box has to honour. */
 const unconditional=css.replace(/@media[^{]+\{(?:[^{}]|\{[^{}]*\})*\}/g,'');
 const rules=[...unconditional.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(m=>[m[1].trim().split(',').map(s=>s.trim()).join(','),m[2]])
  .filter(([sel])=>sel==='.tab-bar .workspace-tabs');
 assert.ok(rules.length>=1,'the tab strip needs an unconditional .tab-bar .workspace-tabs rule to be declared against');
 const body=rules[rules.length-1][1];
 const basis=/(?:^|;)\s*flex\s*:[^;]*?(\d+)px/.exec(body);
 const minWidth=/(?:^|;)\s*min-width\s*:\s*(\d+)px/.exec(body);
 return {flexBasis:basis?Number(basis[1]):0,minWidth:minWidth?Number(minWidth[1]):0,declared:body.replace(/\s+/g,' ').trim()};
};
test('first-screen geometry: the rail, the tab strip and a guard notice land where the viewport can show them',{timeout:240000},async t=>{
 /* The declaration half of the S2-33 pin needs no browser, so it runs in every leg; only the measured
    box relations below wait for one. */
 const declared=stripDeclaration();
 assert.ok(declared.minWidth>=240,'the unconditional tab-strip min-width is '+declared.minWidth+'px; S2-33 collapsed to a 45px box precisely because the declaration did not hold: '+declared.declared);
 assert.ok(declared.flexBasis>=240,'the unconditional tab-strip flex basis is '+declared.flexBasis+'px (declared: '+declared.declared+'); a basis under 240px lets the strip be squeezed below the width it declares');
 if(browserReason){if(process.env.ZARC_REQUIRE_NEXT_STUDIO_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.SDV_CHROMIUM_EXECUTABLE?{executablePath:process.env.SDV_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(String(e&&e.message||e)));
  await page.goto(host.origin+'/',{waitUntil:'load',timeout:90000});
  await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0&&document.querySelectorAll('#nav button').length>=11,null,{timeout:60000});
  /* The rail allowance is re-derived by a ResizeObserver on the chrome above .shell, and lazy panels mount
     on idle, so the first screen keeps moving for a few frames after the interactive mark. Wait until the
     shell's document offset stops changing (3 settled frames, hard cap 300) before reading boxes. This
     cannot hide a stale cap: it waits on the LAYOUT, not on the variable, so a product that never re-derives
     --rail-chrome still fails the assertion below with the settled number. */
  await page.evaluate(()=>new Promise((done)=>{
   let previous=null,settled=0,frames=0;
   const step=()=>{
    const shell=document.querySelector('.shell');
    const top=shell?Math.round((shell.getBoundingClientRect().top+globalThis.scrollY)*100)/100:null;
    if(top!==null&&top===previous){if(++settled>=3){done();return;}}else settled=0;
    previous=top;if(++frames>=300){done();return;}requestAnimationFrame(step);
   };
   requestAnimationFrame(step);
  }));
  const shell=await page.evaluate(()=>{
   const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
   const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y));
   const nav=document.getElementById('nav'),main=document.getElementById('workbench'),strip=document.getElementById('workspaceTabs');
   const navBox=box(nav),mainBox=box(main),buttons=[...nav.querySelectorAll('button')].map(box);
   const tabs=[...strip.children].map(box);
   /* Which block above .shell is holding the rail down, in the run that reports a mismatch, rather than in
      a follow-up investigation: the allowance is the shell's own document offset, so the sum of these boxes
      is what the cap must equal. */
   const shellEl=document.querySelector('.shell'),chrome=[];
   if(shellEl)for(const node of document.body.children){if(node===shellEl)break;const b=box(node);chrome.push({tag:node.tagName,cls:String(node.className||''),y:Math.round(b.y*100)/100,h:Math.round(b.h*100)/100});}
   /* The rail is a scroll container by declaration (studio/style.css:230 sets
      max-height:calc(100vh - var(--rail-chrome,132px));overflow:auto;position:sticky), so a child
      legitimately sits below its visible box. Measure containment against the rail's scrollable content
      box instead: the same overlap helper, the same live boxes, so a helper that collapsed to 0 still
      goes red. */
   const scrollBox={...navBox,bottom:navBox.y+Math.max(navBox.h,nav.scrollHeight),h:Math.max(navBox.h,nav.scrollHeight)};
   return {viewport:{w:innerWidth,h:innerHeight},
    chrome,scrollY:Math.round(globalThis.scrollY*100)/100,
    nav:{...navBox,scrollHeight:nav.scrollHeight,clientHeight:nav.clientHeight,
         overflowY:getComputedStyle(nav).overflowY,scrollNeeded:nav.scrollHeight>nav.clientHeight+1},
    railChrome:getComputedStyle(document.documentElement).getPropertyValue('--rail-chrome').trim(),
    navArea:navBox.w*navBox.h,workbench:mainBox,
    navButtonsInsideWorkbench:buttons.filter(x=>overlap(x,mainBox)>0).length,
    navButtonsInsideNav:buttons.filter(x=>overlap(x,scrollBox)>0).length,
    navButtonsInsideNavHorizontally:buttons.filter(x=>x.x>=navBox.x-1&&x.right<=navBox.right+1).length,
    railOverlapsWorkbench:overlap(navBox,mainBox)>0,
    navWorkbenchOverlap:overlap(navBox,mainBox),
    navInsideViewport:navBox.x>=0&&navBox.y>=0&&navBox.right<=innerWidth+1&&navBox.bottom<=innerHeight+1,
    navButtons:buttons.length,
    navButtonZeroArea:buttons.filter(x=>x.w<=0||x.h<=0).length,
    strip:{...box(strip),clientHeight:strip.clientHeight,scrollHeight:strip.scrollHeight,clientWidth:strip.clientWidth,scrollWidth:strip.scrollWidth},
    tabs:tabs.length,tallestTab:tabs.reduce((m,x)=>Math.max(m,x.h),0),
    footerNotice:box(document.getElementById('notice'))};
  });
  const strip=shell.strip;
  /* One red run should describe the whole first screen, not only the first limb that broke: the
     assertions below are sequential, so without this snapshot a rail failure hides the strip state. */
  t.diagnostic('geometry snapshot: '+JSON.stringify({rail:shell.nav,railChrome:shell.railChrome,scrollY:shell.scrollY,chromeAbove:shell.chrome,buttons:shell.navButtons,insideScrollBox:shell.navButtonsInsideNav,insideHorizontally:shell.navButtonsInsideNavHorizontally,zeroArea:shell.navButtonZeroArea,strip:{w:strip.w,h:strip.h,cw:strip.clientWidth,ch:strip.clientHeight,sw:strip.scrollWidth,sh:strip.scrollHeight},tabs:shell.tabs,tallestTab:shell.tallestTab,notice:{y:shell.footerNotice.y,bottom:shell.footerNotice.bottom},declared}));
  /* (1) S2 nav leak: the rail is a grid sibling of #workbench, so no rail button may share a pixel
     with it, the rail must not overlap it, and it must be inside the viewport rather than stretched
     across the page. This is the box relation the unscoped `nav button` rule violated. */
  assert.equal(shell.railOverlapsWorkbench,false,'the workspace rail overlaps #workbench: '+JSON.stringify({nav:shell.nav,workbench:shell.workbench}));
  assert.equal(shell.navButtonsInsideWorkbench,0,shell.navButtons+' workspace-rail buttons share a pixel with the #workbench box: '+JSON.stringify({nav:shell.nav,workbench:shell.workbench}));
  /* Positive control for the relation above. The same helper, the same measured button boxes, must
     report every rail button as inside the rail it is a child of. If `overlap` collapsed to 0 the
     workbench assertion would pass vacuously, and this is the line that would go red instead. The
     containment is measured against the rail's scrollable content box, not its clipped visible box:
     the rail declares overflow:auto, so a child legitimately sits below the fold, and demanding
     otherwise would pin a layout the stylesheet refuses. Sideways clipping is not legitimate, so
     horizontal containment is measured against the visible box. */
  assert.equal(shell.navButtonsInsideNav,shell.navButtons,'the rail contains '+shell.navButtonsInsideNav+' of '+shell.navButtons+' of its own buttons in its scroll box; the box walk is not measuring the elements it claims');
  assert.equal(shell.navButtonsInsideNavHorizontally,shell.navButtons,shell.navButtonsInsideNavHorizontally+' of '+shell.navButtons+' rail buttons are clipped outside the rail sideways at '+JSON.stringify(shell.nav));
  assert.ok(shell.navWorkbenchOverlap>=0&&shell.navButtons>0,'control premise: no rail buttons were measured');
  /* The cap is only honest if the live chrome allowance reached the stylesheet: with the variable unset
     the rail silently falls back to PRD-361's literal 132px and the limb below measures a guess. */
  assert.match(shell.railChrome,/^\d+px$/,'--rail-chrome is "'+shell.railChrome+'", not a pixel length, so the rail is capped by the static fallback rather than the measured chrome');
  assert.ok(Math.abs(parseInt(shell.railChrome,10)-shell.nav.y)<=2,'--rail-chrome says '+shell.railChrome+' but the rail box begins at y='+shell.nav.y.toFixed(2)+'px: the allowance no longer describes the chrome above the rail');
  assert.equal(shell.navInsideViewport,true,'the workspace rail must sit inside the 1440x900 viewport, got '+JSON.stringify({nav:shell.nav,railChrome:shell.railChrome}));
  assert.ok(shell.navArea>0,'the workspace rail has no box at all');
  assert.equal(shell.navButtonZeroArea,0,'every rail button must have a visible box; a zero-area one is unreachable');
  /* (1b) Reachability. Overflow is permitted only if the rail actually scrolls and every button under
     the fold can be brought into the visible box by that scroll. This is the limb that turns red if a
     future rule keeps the max-height but removes overflow:auto, which would strand a workspace button
     with no way to open it. */
  if(shell.nav.scrollNeeded){
    assert.ok(/auto|scroll/.test(shell.nav.overflowY),'the rail overflows its box ('+shell.nav.scrollHeight+'px of content in '+shell.nav.clientHeight+'px) but its computed overflow-y is "'+shell.nav.overflowY+'", so buttons below the fold are unreachable');
    const reached=await page.evaluate(()=>{
      const nav=document.getElementById('nav'),last=nav.querySelectorAll('button')[nav.querySelectorAll('button').length-1];
      last.scrollIntoView({block:'nearest'});
      const n=nav.getBoundingClientRect(),b=last.getBoundingClientRect();
      return {visible:b.y>=n.y-1&&b.bottom<=n.bottom+1,top:b.top,navTop:n.y,navBottom:n.bottom,scrollTop:nav.scrollTop};
    });
    assert.ok(reached.visible,'the last rail button cannot be brought into the rail box: '+JSON.stringify(reached));
  }
  /* (2) S2-33 tab strip: the visible box must be as wide as the declaration and as tall as the content
     it declares, which is exactly the two relations a clipped strip violated. */
  assert.ok(strip.w>=declared.minWidth,'the tab strip is '+strip.w.toFixed(1)+'px wide; studio/style.css declares min-width '+declared.minWidth+'px, and a narrower box is the S2-33 collapse returning');
  assert.ok(strip.clientWidth>=declared.minWidth,'the tab strip shows '+strip.clientWidth+'px of client width against a declared '+declared.minWidth+'px min-width');
  assert.ok(strip.h>=shell.tallestTab-1,'the tab strip is '+strip.h.toFixed(1)+'px tall but its tallest tab needs '+shell.tallestTab.toFixed(1)+'px: the strip is shorter than the content it declares');
  assert.ok(strip.scrollHeight<=strip.clientHeight+1,'the tab strip clips '+strip.scrollHeight+'px of content into a '+strip.clientHeight+'px box; the visible height must equal the declared height');
  assert.ok(strip.h>0&&shell.tabs>0,'the tab strip must actually render its tabs, got '+shell.tabs+' children at '+strip.h+'px');
  /* (3) S2-19 guard notice: #notice still sits where the footer puts it (below the fold, which is the
     defect that made the mirror necessary), so the mirrored toast region is the one that must be on
     screen. Invoke the real handler with an empty undo stack and measure the toast it writes. */
  assert.ok(shell.footerNotice.y>shell.viewport.h,'#notice must stay the footer log below the fold (y='+shell.footerNotice.y.toFixed(0)+' > '+shell.viewport.h+'); this leg pins the mirror, not the footer');
  await page.evaluate(()=>{document.getElementById('undo').onclick();});
  await page.waitForSelector('.action-feedback .toast[data-level=error]',{timeout:15000});
  const toasts=await page.evaluate(()=>[...document.querySelectorAll('.action-feedback .toast')].map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,text:el.textContent.slice(0,60)};}));
  assert.ok(toasts.length>0,'guard() wrote no viewport-anchored toast');
  for(const toast of toasts){
   assert.ok(toast.w>0&&toast.h>0,'a guard() notice has no visible box: '+JSON.stringify(toast));
   assert.ok(toast.y>=0,'a guard() notice starts above the viewport at y='+toast.y.toFixed(1)+': '+JSON.stringify(toast));
   assert.ok(toast.bottom<=shell.viewport.h+1,'a guard() notice ends below the fold at y='+toast.bottom.toFixed(1)+' of '+shell.viewport.h+' — this is S2-19 returning: '+JSON.stringify(toast));
   assert.ok(toast.x>=0&&toast.right<=shell.viewport.w+1,'a guard() notice leaves the viewport sideways at x='+toast.x.toFixed(1)+' right='+toast.right.toFixed(1)+': '+JSON.stringify(toast));
  }
  assert.deepEqual(errors,[],'the shell must evaluate and paint without a page error: '+errors.join(' | '));
 }finally{if(browser)await browser.close();await host.close();}
});

/* S#875 (benchmark T2, STU-UX-005; docs/standalone-provenance.md step 5) — a visitor must be able to READ
   the provenance class of the view they are looking at, not only query a ledger a reviewer can. The name of
   this test is recorded in ledger.uiRendering.testHint, and tests/standalone-provenance.test.mjs refuses a
   RENDERED claim that names no browser assertion, so the ledger cannot be flipped ahead of the pixels.
   Every expectation below is recomputed from docs/standalone-provenance.json rather than restated here:
   the ledger is the authoring surface, this file only proves the served page honours it. */
test('every view states its provenance class as text in the served page',{timeout:240000},async t=>{
 const ledger=JSON.parse(read('docs/standalone-provenance.json'));
 const pages=ledger.entries.filter(entry=>entry.kind==='page');
 assert.equal(pages.length,11,'the ledger no longer describes eleven page views');
 if(browserReason){if(process.env.ZARC_REQUIRE_NEXT_STUDIO_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.SDV_CHROMIUM_EXECUTABLE?{executablePath:process.env.SDV_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(String(e&&e.message||e)));
  await page.goto(host.origin+'/',{waitUntil:'load',timeout:90000});
  await page.waitForFunction(()=>performance.getEntriesByName('studio-interactive-ready').length>0&&document.querySelectorAll('.prov-chip[data-provenance-scope=page]').length>=11,null,{timeout:60000});
  const census=await page.evaluate(()=>{
   const chips=[...document.querySelectorAll('.prov-chip')];
   return {page:chips.filter(chip=>chip.getAttribute('data-provenance-scope')==='page').length,
    region:chips.filter(chip=>chip.getAttribute('data-provenance-scope')==='region').length,
    titled:chips.filter(chip=>(chip.getAttribute('title')||'').length>40).length,
    englished:chips.filter(chip=>chip.getAttribute('lang')==='en').length,
    orphans:chips.filter(chip=>!chip.textContent.trim()).length};
  });
  assert.equal(census.page,11,'page chips rendered: '+JSON.stringify(census));
  assert.equal(census.region,19,'region chips rendered: '+JSON.stringify(census));
  assert.equal(census.titled,census.page+census.region,'a chip without its limits sentence states a class a viewer cannot bound: '+JSON.stringify(census));
  assert.equal(census.englished,census.page+census.region,'chip vocabulary must be marked lang="en" like the shipped status regions: '+JSON.stringify(census));
  assert.equal(census.orphans,0,'a chip that renders no text discloses nothing: '+JSON.stringify(census));
  const problems=[];
  for(const entry of pages){
   const view=entry.id.slice(5);
   await page.locator('#nav button[data-page-id='+view+']').click();
   const seen=await page.evaluate(name=>{
    /* The view name, not the host id: renderPages() renames every section to `panel-<view>` before the chips
       are read, so a host-id selector matches nothing here while the ledger key is still the bare view. */
    const chip=document.querySelector('.prov-chip[data-provenance-scope=page][data-provenance-view="'+name+'"]');
    if(!chip)return {missing:true};
    const box=chip.getBoundingClientRect();
    const h1=document.querySelector('section[data-page="'+name+'"] h1');
    const styles=getComputedStyle(chip);
    return {text:chip.textContent.trim(),title:chip.getAttribute('title'),visible:box.width>0&&box.height>0&&chip.offsetParent!==null,
     inside:!!chip.closest('section[data-page="'+name+'"]'),font:styles.fontSize,bg:styles.backgroundColor,
     afterTitle:h1?Boolean(h1.compareDocumentPosition(chip)&Node.DOCUMENT_POSITION_FOLLOWING):false,
     headingShared:h1?h1.parentElement===chip.parentElement||h1.parentElement.contains(chip):false};
   },view);
   if(seen.missing){problems.push(view+': no page chip in the document');continue;}
   if(!seen.visible)problems.push(view+': the chip is not visible when the view is shown');
   if(!seen.inside||!seen.afterTitle||!seen.headingShared)problems.push(view+': the chip is not in the page header beside its title');
   if(!seen.text.startsWith(entry.standaloneDefault))problems.push(view+': chip text "'+seen.text+'" does not state '+entry.standaloneDefault);
   if(entry.qualification==='CANDIDATE'&&!/\bCANDIDATE\b/.test(seen.text))problems.push(view+': qualification is CANDIDATE but the chip text reads "'+seen.text+'"');
   if(seen.title!==entry.limits)problems.push(view+': the chip description is not the ledger limits sentence');
   const px=parseFloat(seen.font);
   if(!(px>=12))problems.push(view+': the chip renders at '+seen.font+', under the 12px floor PRD-259 holds the badge surface to');
   if(!/rgb\(/.test(seen.bg)||seen.bg==='rgba(0, 0, 0, 0)')problems.push(view+': the chip has no badge surface (background '+seen.bg+'), so it reads as colour-less body text');
  }
  assert.deepEqual(problems,[],'provenance disclosure is not on screen: '+problems.join(' | '));
  const regions=await page.evaluate(()=>[...document.querySelectorAll('.prov-chip[data-provenance-scope=region]')]
   .map(chip=>[chip.getAttribute('data-provenance-host'),chip.textContent.trim(),chip.closest('[data-page]')?.getAttribute('data-page')??null,
    chip.getAttribute('data-provenance-view')??null]));
  const byHost=new Map(regions.map(row=>[row[0],row]));
  const byId=new Map(ledger.entries.map(entry=>[entry.id,entry]));
  const chrome=ledger.entries.filter(entry=>entry.surface==='chrome');
  /* Measured hosted, pilot 52232055259: exactly three regions sit outside every page section — the monitor
     dock and the two command-dialog surfaces. A chip there cannot name a view without claiming a location the
     DOM contradicts, so the ledger states them as chrome and this pins the census in both directions: a fourth
     unexplained surface and a chrome region that moved inside a view are both refusals. */
  assert.equal(chrome.length,3,'the ledger no longer names three chrome regions: '+chrome.map(e=>e.id).join(','));
  const declaring=ledger.entries.filter(entry=>{
   if(!entry.id.startsWith('region:')||entry.switch==='page')return false;
   const view=byId.get('page:'+/^region:([^.]+)\./.exec(entry.id)[1]);
   return [...entry.classes].sort().join(' ')!==[...(view?.classes??[])].sort().join(' ');
  });
  assert.equal(declaring.length,19,'the split between inherited and self-declaring regions moved: '+declaring.length);
  const regionProblems=[];
  for(const entry of declaring){
   const [,view,id]=/^region:([^.]+)\.(.+)$/.exec(entry.id);
   const row=byHost.get(id);
   if(!row){regionProblems.push(id+': no region chip');continue;}
   if(row[1]!==entry.classes.join(' · '))regionProblems.push(id+': chip reads "'+row[1]+'" for ledger '+entry.classes.join(' · '));
   if(entry.surface==='chrome'){
    if(row[2]!==null)regionProblems.push(id+': the ledger states this region is chrome, but it sits inside view '+row[2]);
    if(row[3]!==null)regionProblems.push(id+': a chrome chip claims view '+row[3]+', which is not where its data is');
    continue;
   }
   if(row[2]!==view)regionProblems.push(id+': chip claims view '+row[2]+' but sits in '+view);
   if(row[3]!==view)regionProblems.push(id+': the chip attribute names view '+row[3]+' while the containing section says '+view);
  }
  assert.equal(regions.length,19,'the number of region chips is not the number of self-declaring regions: '+regions.length);
  assert.deepEqual(regionProblems,[],'region disclosures are wrong: '+regionProblems.join(' | '));
  assert.deepEqual(errors,[],'the chips rendered without a page error; found: '+errors.join(' | '));
 }finally{if(browser)await browser.close();await host.close();}
});

/* WP11-5 (mandate §6 item 5, S2-006 follow-up) — the compressing server must be proven a drop-in for
   the documented start path before that path is allowed to name it. `npm start` is
   `python -m http.server 8760 --bind 127.0.0.1`, which never sends Content-Encoding, while
   tools/serve.mjs is the tested compressing server over the same tree on the same port. package.json is
   outside this lane's ownership, so the one-line switch is a NEEDS-INTEGRATION act; what this leg owns
   is the evidence that the switch changes nothing except the encoding. It starts tools/serve.mjs on a
   reserved free port (LEAD-045 in tests/dev-server-compression.test.mjs forbids a fixed bind under
   tests/) and demands of the SHIPPED graph: the product document answers at `/` as the Python handler
   answers it, every parse-time hint and every literal dynamic import of studio/app.mjs answers 200 with
   a module media type and round-trips to the bytes on disk, an offered encoding is honoured and
   strictly smaller, and no offer means no Content-Encoding at all. The package.json assertions are
   read-only and hold on both sides of the switch: they pin the port, the loopback bind and the
   entrypoint URL the switch must preserve.
   Stated limits: a served-bytes measurement over one loopback socket, not a browser load and not a
   transfer-budget acceptance — the browser-side first-load transfer stays tools/browser-smoke.mjs in
   the lab-browser leg. Product acceptance NOT RUN. */
const SERVE_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const freeServePort=()=>new Promise((solve,reject)=>{const probe=net.createServer();probe.on('error',reject);probe.listen(0,'127.0.0.1',()=>{const {port}=probe.address();probe.close(()=>solve(port));});});
const rawFetch=(port,path,acceptEncoding='')=>new Promise((solve,reject)=>{
 const socket=net.connect(port,'127.0.0.1',()=>{socket.write('GET '+path+' HTTP/1.1\r\nHost: 127.0.0.1\r\nAccept-Encoding: '+acceptEncoding+'\r\nConnection: close\r\n\r\n');});
 const chunks=[];
 socket.on('data',chunk=>chunks.push(chunk));
 socket.on('end',()=>{
  const raw=Buffer.concat(chunks),cut=raw.indexOf('\r\n\r\n');
  const text=raw.slice(0,cut).toString('latin1');
  const [statusLine,...headerLines]=text.split('\r\n');
  const headers={};
  for(const line of headerLines){const i=line.indexOf(':');if(i>0)headers[line.slice(0,i).toLowerCase()]=line.slice(i+1).trim();}
  const body=raw.slice(cut+4);
  const gz=/^content-encoding:\s*gzip$/im.test(text);
  solve({status:Number(/\s(\d{3})\s/.exec(statusLine)[1]),headers,body,wireBytes:body.length,identity:gz?gunzipSync(body):body});
 });
 socket.on('error',reject);
});
test('the compressing server is a drop-in for the documented start path over the shipped graph',async()=>{
 const pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.productEntrypoint.url,'http://127.0.0.1:8760/','the documented product URL is the loopback origin the switch must preserve');
 assert.match(pkg.scripts.start,/8760/,'the documented start script must carry the entrypoint port: '+pkg.scripts.start);
 assert.match(pkg.scripts.start,/--bind 127\.0\.0\.1|serve\.mjs 8760/,'the documented start script must stay loopback-bound: '+pkg.scripts.start);
 const serve=read('tools/serve.mjs');
 assert.match(serve,/const DEFAULT_PORT = 8760;/,'tools/serve.mjs must default to the documented port, or the switch is more than one line');
 assert.match(serve,/LOOPBACK_HOSTS = new Set\(\['127\.0\.0\.1', 'localhost', '::1'\]\)/,'tools/serve.mjs must refuse a non-loopback bind, or the switch widens the trusted host boundary');
 assert.match(serve,/'X-ZARC-Dev-Compression'/,'the server must name the encoding it served so a browser gate can assert it');
 const onServe=/node\s+\S*tools\/serve\.mjs/.test(pkg.scripts.start);
 if(!onServe)console.error('WP11-5 OPEN: npm start still runs '+pkg.scripts.start+'; the drop-in proof below stands, so the switch remains a NEEDS-INTEGRATION act for package.json.');
 else console.error('WP11-5 CLOSED: npm start runs the compressing server on the documented loopback origin.');
 const html=read('index.html');
 const hints=[...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m=>m[1]);
 assert.ok(hints.length>=40,'the shell carries its parse-time hints; measured '+hints.length);
 const app=read('studio/app.mjs');
 const dynamic=[...app.matchAll(/import\(['"](\.\/[A-Za-z0-9._-]+\.mjs)['"]\)/g)].map(m=>'studio/'+m[1].slice(2));
 assert.ok(dynamic.includes('studio/oaif5-zonal-lab.mjs')&&dynamic.includes('studio/virtual-simulation.mjs'),
  'WP11-4 deferred panels must be literal dynamic imports, or the trusted-host allowlist walk cannot see the edge');
 const port=await freeServePort();
 const child=spawn(process.execPath,[join(SERVE_ROOT,'tools','serve.mjs'),String(port),'--quiet'],{cwd:SERVE_ROOT,stdio:'ignore',windowsHide:true});
 try{
  let ready=false;
  for(let attempt=0;attempt<80&&!ready;attempt+=1){
   try{const probe=await rawFetch(port,'/index.html','');if(probe.status<500)ready=true;}catch{}
   if(child.exitCode!==null)throw new Error('tools/serve.mjs exited early with '+child.exitCode);
   if(!ready)await new Promise(done=>setTimeout(done,200));
  }
  assert.ok(ready,'tools/serve.mjs never answered on the reserved port');
  const root=await rawFetch(port,'/','');
  assert.equal(root.status,200,'the product document must answer at / exactly as the Python handler answers it');
  assert.match(root.headers['content-type']??'',/^text\/html/,'/ must be served as HTML, not as a directory listing');
  assert.ok(root.identity.includes('rel="modulepreload"'),'/ must resolve to index.html on the start-path server');
  for(const path of ['/','/index.html','/studio/app.mjs','/studio/style.css','/lab/design-tokens.css','/studio/i18n-catalogs.mjs']){
   const disk=readFileSync(join(SERVE_ROOT,path==='/'?'index.html':path.slice(1)));
   const offered=await rawFetch(port,path,'gzip');
   assert.equal(offered.status,200,path+' is served');
   assert.equal(offered.headers['content-encoding'],'gzip',path+' must honour the offered encoding — this is the whole point of the switch');
   assert.ok(offered.wireBytes<offered.identity.length,path+' gzip transfer '+offered.wireBytes+' B is not smaller than identity '+offered.identity.length+' B');
   assert.deepEqual(offered.identity,disk,path+' decompressed gzip bytes differ from the file on disk');
   const plain=await rawFetch(port,path,'');
   assert.ok(!('content-encoding' in plain.headers),path+' must not be compressed without an offer');
   assert.equal(plain.wireBytes,disk.length,path+' un-negotiated transfer must equal the on-disk length');
  }
  for(const path of hints.concat(dynamic)){
   const disk=readFileSync(join(SERVE_ROOT,path));
   const res=await rawFetch(port,'/'+path,'gzip');
   assert.equal(res.status,200,path+' must be served on the start-path server');
   assert.match(res.headers['content-type']??'',/^text\/javascript/,path+' needs a module media type or the browser refuses it');
   assert.deepEqual(res.identity,disk,path+' decompressed bytes differ from the file on disk');
   const plain=await rawFetch(port,'/'+path,'');
   assert.equal(plain.status,200,path+' is served without an encoding offer');
   assert.ok(!('content-encoding' in plain.headers),path+' must stay identity when the client offers nothing');
   assert.equal(plain.wireBytes,disk.length,path+' transfer must equal the on-disk length');
  }
 }finally{child.kill();await new Promise(done=>setTimeout(done,200));}
});

 test('page-context predicates in the browser harness receive their values as arguments',()=>{
  // `waitForFunction(()=>…)` and `evaluate(()=>…)` run in the page, where module-scope bindings do not
  // exist. Measured 2026-12-28: pilot 52241649064 died at tools/browser-smoke.mjs:313 with
  // `page.waitForFunction: ReferenceError: model is not defined`, because the predicate closed over the
  // Node-side contract object. No Node test can see this -- there is no page -- and main hides it because
  // its lab-browser leg fails earlier, at `node --check studio/app.mjs`, so step 14 never runs. The file
  // already shows the correct shape at :342 (`count=>…===count,trackOptions.length`).
  const smoke=read('tools/browser-smoke.mjs');
  const preds=[...smoke.matchAll(/(?:waitForFunction|evaluate)\s*\(\s*\(\s*\)\s*=>[^;]{0,400}/g)].map(m=>m[0]);
  assert.ok(preds.length>=10,'the scan found only '+preds.length+' zero-parameter page predicates, so it is vacuous -- the harness call shape changed');
  const leak=/\bmodel\.[a-zA-Z_$]/;
  for(const p of preds)assert.ok(!leak.test(p),'a predicate evaluated in the page reads the Node-side contract object: '+p.slice(0,90));
  assert.match(smoke,/waitForFunction\(\s*ident\s*=>[^;]*includes\(ident\)\s*,\s*model\.identity\s*\)/,
   'the review-result wait must hand the expected identity in as an argument instead of closing over it');
  assert.ok(leak.test('(()=>document.querySelector("#x").textContent.includes(model.identity))'),
   'control: this scan must detect the exact shape that failed the pilot');
 });

// Runs under the existing force-open Studio browser journey.
async function vehicleJourney(page){
    const lab=page.locator('details.vehicle-live');
    await lab.locator(':scope > summary').click();
    const click=name=>lab.getByRole('button',{name,exact:true}).click();
    await click('Ignition on');await click('Pause');await click('Step 100 ms');
    assert.match(await lab.locator(':scope > summary').innerText(),/RUNNING/);
    await click('Drive');await click('Pause');await click('Step 100 ms');
    await click('Park / suspend');await click('Pause');
    assert.match(await lab.locator(':scope > summary').innerText(),/PARKED/);
      const service=lab.locator(':scope > .vehicle-live-controls').filter({has:page.getByRole('button',{name:'Wake ECU',exact:true})});
      await service.getByLabel('ECU',{exact:true}).selectOption('infotainment');
      await service.getByLabel('Supplier',{exact:true}).selectOption('alternate');
    await click('Replace suspended ECU');await click('Wake ECU');await click('Pause');await click('Step 100 ms');
    assert.match(await lab.locator('.vehicle-live-cards').innerText(),/Alternate supplier/);
    await lab.getByLabel('Transport',{exact:true}).selectOption('CAN');
    await click('Inject bus fault');await click('Wake ECU');
    assert.match(await lab.getByRole('status',{name:'Vehicle lab status'}).innerText(),/blocked/);
    await click('Restore bus');
    await lab.getByLabel('Log filter').selectOption('electrical');
    assert.ok(await lab.locator('tbody tr').count()>0);
    await click('Ignition off');
    await lab.getByLabel('Network policy').selectOption('zonal');await click('Apply policy while off');
    await click('Run demonstration');await click('Pause');await click('Reset');
    const composer=lab.locator('.vehicle-composer');
    await composer.locator('summary').click();
    await composer.getByLabel('Workbench ECU').selectOption('body');
    await composer.getByLabel('ECU supplier').selectOption('alternate');
    await composer.getByLabel('Signal gain').fill('0.5');
    await composer.getByRole('button',{name:'Preview architecture'}).click();
    assert.match(await composer.locator('pre').last().innerText(),/powertrain/);
    await composer.getByRole('button',{name:'Test ECU candidate'}).click();
    assert.match(await composer.locator('pre').first().innerText(),/peripheral/);
    await composer.getByRole('button',{name:'Install architecture while off'}).click();
    await click('Ignition on');await click('Pause');await click('Step 100 ms');
    await composer.getByLabel('Sensor input').selectOption('switch');
    await composer.getByLabel('Sensor value').fill('0');
    await composer.getByRole('button',{name:'Apply live sensor input'}).click();
    await click('Step 100 ms');
    assert.match(await lab.locator('.vehicle-live-cards').innerText(),/Alternate supplier/);
    await click('Ignition off');
    await composer.getByRole('button',{name:'Use reference lab'}).click();
    const counts=await page.locator('section[data-page]').count();
    assert.ok(counts>=10);assert.equal(await page.locator('section[data-page] .vehicle-live-widget').count(),counts);
    await click('Run demonstration');await click('Pause');await click('Reset');

}
