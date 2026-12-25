// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Studio shell UX gates for the 2026-12-24 audit lane zarcstudio.ui-p3.
//
// Each block below is pinned to one audit row and restates the measurement that made it a finding:
//   PRD-273 (S2-027) one @keyframes and zero transition: declarations across 448 CSS rules; the
//     rendered transitionDuration population was a single value (1e-05s) from the reduced-motion
//     overrides, and there were no duration or easing tokens at all.
//   PRD-274 (S2-029) .shell changed columns only at max-width:1100px and max-width:740px, so 1280
//     and 1024 kept full-width rails; #ecuX/#ecuY/#ecuZ overflowed their box by 12/7/12 px at
//     1024x768 and the cockpit notification badge had no stacking context.
//   PRD-361 (S2-030) at 200% text scale the nav rail measured 2514px tall at 1440x900 because
//     nothing capped per-item height or let the rail follow the root font size.
//
// Stated limits: these gates read committed CSS bytes and parse selectors, declarations and media
// blocks. They render no page, measure no painted layout and cannot prove a transition is visible or
// that a pixel overflow is gone; the px figures quoted above came from the audit harness. Supported
// browsers for @starting-style are not asserted here. A PASS is not an approval, a review, a
// conformance claim or a product acceptance. Product acceptance: NOT RUN.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const CSS=stripComments(readFileSync(join(ROOT,'studio/style.css'),'utf8'));
function stripComments(css){return css.replace(/\/\*[\s\S]*?\*\//g,'');}

// Flat rule list: an @media wrapper's own braces are skipped, its inner rules match normally.
const RULES=[...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
 .map(m=>({selector:m[1].trim().replace(/\s+/g,' '),body:m[2]}));
const declarations=body=>[...body.matchAll(/([a-z-]+)\s*:\s*([^;]+)/g)].map(m=>[m[1].trim(),m[2].trim()]);
const valueOf=name=>{const hit=RULES.flatMap(r=>declarations(r.body)).filter(([k])=>k===name).pop();return hit&&hit[1];};

// Balanced body of every at-rule whose header starts with `prefix`, so an @media wrapper's context
// survives parsing: a flat rule scan loses which media query an inner rule belonged to.
function atRuleBodies(prefix){
 const found=[];
 for(let at=CSS.indexOf(prefix);at>=0;at=CSS.indexOf(prefix,at+1)){
  const brace=CSS.indexOf('{',at);
  if(brace<0)continue;
  let depth=0,index=brace;
  for(;index<CSS.length;index+=1){
   if(CSS[index]==='{')depth+=1;
   else if(CSS[index]==='}'){depth-=1;if(depth===0)break;}
  }
  found.push({header:CSS.slice(at,brace+1),body:CSS.slice(brace+1,index)});
 }
 return found;
}
// A breakpoint counts only when it really restates the shell grid. The match is on the width
// condition rather than a whole `@media(...)` prefix because a bounded block writes
// `@media(min-width:741px) and (max-width:1280px)`; the leading `(` keeps 280 from matching 1280.
const shellGrids=maxWidth=>atRuleBodies('(max-width:'+maxWidth+'px)')
 .filter(block=>/\.shell[^{]*\{[^}]*grid-template-columns/.test(block.body)).map(block=>block.body);

// Every @media(...) block that is true at `width`, in source order: no max-width below it and no
// min-width above it. Blocks without width features (print, forced colors, motion) are excluded.
function blocksMatching(width){
 const out=[];
 for(const m of CSS.matchAll(/@media([^{]*)\{/g)){
  const mins=[...m[1].matchAll(/min-width:\s*(\d+)px/g)].map(x=>+x[1]);
  const maxs=[...m[1].matchAll(/max-width:\s*(\d+)px/g)].map(x=>+x[1]);
  if(!mins.length&&!maxs.length)continue;
  if(!maxs.every(v=>width<=v)||!mins.every(v=>width>=v))continue;
  let depth=0,index=m.index+m[0].length-1; // the header's own opening brace
  for(;index<CSS.length;index+=1){
   if(CSS[index]==='{')depth+=1;
   else if(CSS[index]==='}'){depth-=1;if(depth===0)break;}
  }
  out.push({condition:m[1].trim(),body:CSS.slice(m.index+m[0].length,index)});
 }
 return out;
}
// Track count of a grid-template-columns value: split on whitespace that is not inside a
// function, so minmax(0, 1fr) and min(max(112px,8rem),160px) each stay one track.
function trackCount(value){
 return value.trim().split(/\s+(?![^(]*\))/).filter(Boolean).length;
}

test('the motion system carries deliberate duration and easing tokens',()=>{
 const durations=[...new Set(RULES.flatMap(r=>declarations(r.body))
  .filter(([k])=>/^--duration-/.test(k)).map(([,v])=>v))];
 const easings=[...new Set(RULES.flatMap(r=>declarations(r.body))
  .filter(([k])=>/^--ease-/.test(k)).map(([,v])=>v))];
 assert.ok(durations.length>=2,'expected >=2 distinct --duration-* values, found: '+durations.join(', '));
 assert.ok(easings.length>=1,'expected >=1 --ease-* token, found: '+easings.join(', '));
 // tests/design-tokens.test.mjs:107 tolerates an inline custom property only under an
 // attribute-qualified :root selector; a plain :root block there fails the token gate.
 for(const rule of RULES)for(const [key] of declarations(rule.body)){
  if(!/^--(duration|ease)-/.test(key))continue;
  assert.ok(rule.selector.startsWith(':root['),
   key+' is declared under "'+rule.selector+'"; motion tokens must sit on an attribute-qualified :root');
 }
});

test('interactive, pressed, panel-collapse and dialog surfaces each transition on a token',()=>{
 const users=RULES.filter(r=>declarations(r.body)
  .some(([k,v])=>k==='transition'&&/var\(--duration-/.test(v)));
 const missing=['button','aria-pressed','.shell','dialog'].filter(target=>
  !users.some(r=>r.selector.includes(target)));
 assert.deepEqual(missing,[],'no var(--duration-*) transition reaches: '+missing.join(', '));
 assert.ok(users.length>=4,'expected >=4 selector groups with tokenised transitions, got '+users.length);
});

test('the dialog fade lands inside the 120-160ms band the finding asked for',()=>{
 const dialog=RULES.find(r=>r.selector==='dialog'
  &&declarations(r.body).some(([k,v])=>k==='transition'&&v.includes('--duration-dialog')));
 assert.ok(dialog,'dialog declares no transition on --duration-dialog');
 const ms=Number(valueOf('--duration-dialog').replace(/[^0-9.]/g,''));
 assert.ok(ms>=120&&ms<=160,'--duration-dialog is '+valueOf('--duration-dialog')+', outside 120-160ms');
 assert.ok(/@starting-style\{dialog\[open\]\{[^}]*opacity:0/.test(CSS),
  'a dialog fade needs an entry state; @starting-style{dialog[open]{opacity:0}} is absent');
});

test('the reduced-motion kill-switch is untouched and still wins',()=>{
 const media=atRuleBodies('@media(prefers-reduced-motion:reduce)');
 const attr=RULES.filter(r=>r.selector.includes('[data-motion=reduced]'));
 assert.ok(media.length>=1,'the prefers-reduced-motion override is gone');
 assert.ok(attr.length>=1,'the data-motion=reduced override is gone');
 assert.ok(media.some(block=>/\*::before/.test(block.header+block.body)
  &&/transition[^;]*!important/.test(block.body)),
  'no reduced-motion media override forces transition off on elements and pseudo-elements');
 assert.ok(attr.some(r=>/::(before|after)/.test(r.selector)),
  'the data-motion=reduced override no longer covers ::before/::after');
 assert.ok(attr.some(r=>declarations(r.body)
  .some(([k,v])=>/^transition/.test(k)&&v.includes('!important'))),
  'the data-motion=reduced override no longer wins with !important');
});

test('the shell grid changes at an intermediate breakpoint as well as the two originals',()=>{
 for(const width of [1100,740])assert.ok(shellGrids(width).length>=1,
  '.shell no longer restates grid-template-columns at max-width:'+width+'px');
 assert.ok(shellGrids(1280).length>=1,'.shell has no intermediate breakpoint at 1280px; '
  +'between 1100 and 1440 the rails keep their full fixed widths');
});

// The cascade, not the breakpoint list, is what broke on 2026-12-25. aa3cf1ce added the 1280 and
// 1024 shell blocks BELOW the max-width:740px collapse, and at equal specificity the later rule
// wins, so a 320px viewport resolved to six tracks and the document measured 498px wide (parent
// 0ae79303: 320px). The blocks are now bounded with a 741px min-width; this test pins the
// invariant itself, so any future wide breakpoint that reaches the narrow viewport fails here
// without needing a browser.
test('the shell grid that survives the cascade at a 320px viewport is one column',()=>{
 const matching=blocksMatching(320).filter(block=>/\.shell[^{]*\{[^}]*grid-template-columns/.test(block.body));
 assert.ok(matching.length>=1,'no media block that matches 320px restates the shell grid at all');
 // These declarations share the same specificity, so the last one in source order is the one the
 // browser applies. Checking that block, rather than every block, is what keeps the pre-existing
 // max-width:1100px rules (three tracks, also true at 320px) from being a false red.
 const last=matching[matching.length-1];
 const declared=[...last.body.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .flatMap(rule=>declarations(rule[2]).filter(([key])=>key==='grid-template-columns')
   .map(([,value])=>({selector:rule[1].trim().replace(/\s+/g,' '),value})));
 assert.ok(declared.length>=1,'the last matching block has no grid-template-columns to read');
 for(const rule of declared)assert.equal(trackCount(rule.value),1,
  '@media'+last.condition+' is the last shell-grid block true at 320px, and it gives '+
  rule.selector+' '+trackCount(rule.value)+' tracks ("'+rule.value+'"), which outranks the '+
  'max-width:740px collapse by source order');
});

// The second WP06 limb, measured 2026-12-25: reflow-320-plus-200-percent-* failed on all eleven
// views at scrollWidth 567 (567 in the consolidated CI pass at bdbfc2232 was 655, and 341 at the
// default text scale). The shell grid was NOT the cause that time — the 8e2336cb min-width:741px
// bounds had already fixed the track count. Three wide-layout rules survived the narrow collapse
// the same way, by sitting later in the file than the max-width:740px block at equal specificity:
//   .tab-bar .workspace-tabs{flex:1 1 320px;min-width:240px}  -> 240px strip in a 190px #workbench
//   #maturityBadge / .mode-label white-space:nowrap           -> 548px / 525px of unbroken text
// A nowrap flex item's automatic minimum size (min-width:auto) is its min-content width, so a
// wrapping flex line cannot rescue it; the overflow reached documentElement because every carrier
// along the way keeps overflow-x:visible. These gates resolve the cascade at 320px the way the
// browser does and read the winning declarations, so a future wide rule cannot re-survive the
// collapse without a browser. Same stated limits as above: bytes and selectors only, no rendering.
const inactiveMediaRanges=width=>{
 const ranges=[];
 for(const m of CSS.matchAll(/@media([^{]*)\{/g)){
  const mins=[...m[1].matchAll(/min-width:\s*(\d+)px/g)].map(x=>+x[1]);
  const maxs=[...m[1].matchAll(/max-width:\s*(\d+)px/g)].map(x=>+x[1]);
  if(mins.every(v=>width>=v)&&maxs.every(v=>width<=v))continue; // active, or no width feature
  let depth=0,index=m.index+m[0].length-1; // the header's own opening brace
  for(;index<CSS.length;index+=1){
   if(CSS[index]==='{')depth+=1;
   else if(CSS[index]==='}'){depth-=1;if(depth===0)break;}
  }
  ranges.push([m.index,index]);
 }
 return ranges;
};
// The declarations a browser applies to `selector` at `width`: every rule whose selector list
// names it, outside a media block that is false at that width, merged in source order so the
// last writer per property wins (these share specificity; an exact match would miss `.a,.b{…}`).
const winnerAt=(selector,width)=>{
 const wanted=selector.replace(/\s+/g,' '),ranges=inactiveMediaRanges(width),merged={};
 for(const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  if(ranges.some(([start,end])=>m.index>=start&&m.index<=end))continue;
  if(!m[1].split(',').map(s=>s.trim().replace(/\s+/g,' ')).includes(wanted))continue;
  Object.assign(merged,Object.fromEntries(declarations(m[2])));
 }
 return merged;
};

test('the rules that win the cascade at a 320px viewport let the tab strip shrink',()=>{
 const tabs=winnerAt('.tab-bar .workspace-tabs',320);
 assert.ok(Object.keys(tabs).length>=1,'no .tab-bar .workspace-tabs rule applies at 320px at all');
 assert.equal(tabs['min-width'],'0',
  'the tab strip keeps min-width:'+tabs['min-width']+' at a 320px viewport; the S2-33 wide-layout '
  +'basis sits below the max-width:740px collapse and outranks it by source order, so the strip '
  +'measured 240px inside a 190px #workbench column and overflowed the document');
});

test('the narrow-cascade chips are not pinned to their unbroken text width',()=>{
 for(const chip of ['.mode-label','.maturity-badge']){
  const won=winnerAt(chip,320);
  assert.ok(Object.keys(won).length>=1,'no '+chip+' rule applies at 320px at all');
  assert.notEqual(won['white-space'],'nowrap',
   chip+' still resolves white-space:nowrap at a 320px viewport, which fixes its automatic minimum '
   +'width to the unbroken text (#maturityBadge measured 548px and .mode-label 525px of 28px text) '
   +'and leaks past documentElement because the topbar and toolbar keep overflow-x:visible');
 }
});

// Forced colours, the other WP06 limb. Under forced-colors/vehicle axe reported one color-contrast
// violation with 57 nodes, every one of them 1.6:1 — foreground #cccccc, the contrast theme's
// --muted, on the forced Canvas. They are not 57 separate defects: --muted is consumed by 44
// `color:var(--muted)` declarations across studio/style.css and studio/nested-docking.css, and the
// enumerated selector list in the existing block cannot cover them. Extending that list fixes the
// nodes axe happened to reach, not the defect, so the token itself is handed to the system palette.
test('forced colours hand the muted text token to the system palette',()=>{
 const overrides=[];
 for(const block of atRuleBodies('@media(forced-colors:active)'))
  for(const rule of block.body.matchAll(/([^{}]+)\{([^{}]*)\}/g))
   for(const [key,value] of declarations(rule[2]))
    if(key==='--muted')overrides.push({selector:rule[1].trim().replace(/\s+/g,' '),value});
 assert.ok(overrides.length>=1,
  'studio/style.css leaves --muted at its author value under forced colours, so every '
  +'color:var(--muted) node keeps its own colour (57 of them measured 1.6:1 on 2026-12-25)');
 for(const hit of overrides)assert.equal(hit.value,'CanvasText',
  'forced colours sets --muted to '+hit.value+' on '+hit.selector+'; a system colour is required '
  +'here, not another fixed colour that has to be contrast-checked against a palette nobody set');
 assert.ok(overrides.some(hit=>hit.selector.startsWith(':root[')),
  'the override must be attribute-qualified on :root so it ties the :root[data-theme=…] theme '
  +'blocks at (0,2,0) and wins by source order; found '+JSON.stringify(overrides.map(hit=>hit.selector)));
});

test('the narrow-shell rules keep a floor on the workbench instead of clipping it',()=>{
 const narrow=shellGrids(1280).concat(shellGrids(1100));
 assert.ok(narrow.length>=1,'no narrow-shell rules to inspect');
 assert.ok(narrow.some(block=>/minmax\(0,1fr\)/.test(block)),
  'the workbench track lost its minmax(0,1fr) floor and can be squeezed by the rails');
});

test('number inputs in the coordinate row cannot overflow their grid track at narrow widths',()=>{
 const guarded=RULES.filter(r=>/\.xyz/.test(r.selector));
 assert.ok(guarded.length>=1,'no .xyz rule at all');
 assert.ok(guarded.some(r=>/minmax\(0,1fr\)/.test(r.body)),
  '.xyz tracks are not minmax(0,1fr), so an input keeps its intrinsic minimum width');
 const inputs=guarded.filter(r=>/input/.test(r.selector));
 assert.ok(inputs.some(r=>declarations(r.body).some(([k,v])=>k==='min-width'&&/^0/.test(v))),
  'no .xyz input declares min-width:0; the measured 12/7/12px overflow can return');
});

test('the cockpit notification badge owns a stacking context',()=>{
 const badge=RULES.filter(r=>r.selector.includes('.cockpit-badge'));
 assert.ok(badge.length>=1,'.cockpit-badge is no longer styled');
 assert.ok(badge.some(r=>{const keys=declarations(r.body).map(([k])=>k);
  return keys.includes('position')&&keys.includes('z-index');}),
  'no .cockpit-badge rule sets position and z-index; it can paint outside its anchor');
});

test('the workspace rail reflows with the text scale instead of only growing taller',()=>{
 const nav=RULES.filter(r=>/(^|,)nav button|^#nav/.test(r.selector));
 assert.ok(nav.length>=1,'no nav button rule to inspect');
 const capped=nav.some(r=>declarations(r.body).some(([k,v])=>/^(max-height|line-height|padding)$/.test(k)&&/em|rem|ch/.test(v)));
 assert.ok(capped,'no nav button rule caps item height in text units; '
  +'200% scale multiplied pixel padding instead of reflowing (measured rail height 2514px)');
});

// PRD-356 (S2-023) palette tab order and PRD-366 (S2-039) result separators. The audit measured the
// sequential order from the focused search field as filter -> 20 result buttons -> Close -> query,
// and the first "ecu" hit as one concatenated run "zonal controller 1ECU · ecu-0".
const HTML=readFileSync(join(ROOT,'index.html'),'utf8');
const APP=readFileSync(join(ROOT,'studio/app.mjs'),'utf8');
const dialogStart=HTML.indexOf('<dialog id="commandDialog"');
const DIALOG=HTML.slice(dialogStart,HTML.indexOf('</dialog>',dialogStart));
const at=id=>DIALOG.indexOf('id="'+id+'"');

test('the palette dialog orders query, filter, results and Close last',()=>{
 for(const id of ['commandQuery','commandFilter','commandCount','commandList','commandClose'])
  assert.ok(at(id)>=0,'the palette markup no longer contains #'+id);
 assert.ok(at('commandQuery')<at('commandFilter'),'the search field must precede the filter');
 assert.ok(at('commandFilter')<at('commandList'),'the results must follow their controls');
 assert.ok(at('commandList')<at('commandClose'),'Close must stay after the result list');
 assert.match(DIALOG,/<div id="commandList"[^>]*role="listbox"/,'the result list is not a listbox');
 assert.match(DIALOG,/<div id="commandList"[^>]*tabindex="0"/,'the result list is not a tab stop of its own');
 assert.ok(!/<(?:button|input|select)[^>]*autofocus/.test(DIALOG),'an autofocus in the dialog changes the entry point');
});

test('the result list exposes one roving tab stop, not one per row',()=>{
 assert.match(APP,/for\(const \[index,option\] of paletteOptions\.entries\(\)\)option\.tabIndex=index===0\?0:-1;/,
  'the palette no longer pins exactly one option into the sequential tab order');
 assert.match(APP,/\$\('commandList'\)\.addEventListener\('focusin'/,
  'roving tabindex needs a focusin handler, otherwise every row stays tabbable after the first render');
 assert.match(APP,/b\.setAttribute\('role','option'\)/,'result rows are not options');
});

test('each palette row separates its title from its kind and groups by kind',()=>{
 assert.match(APP,/text\('small','· '\+e\.detail\.slice\(0,180\)\)/,
  'the kind is concatenated onto the title again, reproducing "zonal controller 1ECU · ecu-0"');
 assert.match(APP,/heading\.className='command-group'/,'results are no longer grouped by kind');
 assert.match(APP,/groupLabels=\{workspace:'workspace',command:'command',ecu:'ecuNameId'/,
  'group headings stopped reusing the existing filter labels');
 assert.match(CSS,/#commandList \.command-group\{[^}]*grid-column:1\/-1/,'the group heading has no full-width row');
 assert.match(DIALOG,/id="commandHint"/,'the palette lost its keyboard hint row');
});

// PRD-364 (S2-036) and PRD-369 (S2-044). The standing "no acceptance claim" disclaimer shared the
// #notice surface with transient errors at document y=3123, and the Architecture workspace reported
// "Topology view not rendered." without naming the control that renders it.
test('the standing maturity disclaimer lives in the header, not in the transient notice',()=>{
 const notice=HTML.match(/<span id="notice"[^>]*>([\s\S]*?)<\/span>/);
 assert.ok(notice,'#notice is gone; notify() at studio/app.mjs:73 writes to it');
 assert.equal(notice[1].trim(),'','#notice must ship empty: it is the transient operation surface, '
  +'not the home of a standing disclosure');
 assert.match(HTML,/<span id="maturityBadge"[^>]*lang="en">Local development candidate · no acceptance claim</,
  'the disclaimer text changed; relocating it must not soften it');
 assert.match(HTML,/<header class="topbar">[\s\S]{0,600}id="maturityBadge"/,
  'the disclaimer must sit in the topbar, which is above the fold on every workspace');
 assert.ok(HTML.indexOf('id="maturityBadge"')<HTML.indexOf('<footer'),'the disclaimer stayed below the fold');
 assert.match(CSS,/\.maturity-badge\{[^}]*color:var\(--text\)/,'the badge renders in the muted colour it replaced');
});

test('the topology status names the precondition and the real control that clears it',()=>{
 assert.doesNotMatch(HTML,/view not rendered/,'a bare "not rendered" verdict is back');
 const status=HTML.match(/<p id="w2NetworkTopologyStatus"[^>]*>([\s\S]*?)<\/p>/);
 assert.ok(status,'the topology status element is gone');
 assert.match(status[1],/Render topology view/,'the message must name the action that renders the view');
 assert.ok(HTML.includes('id="w2NetworkTopologyRender"'),
  'the status names a control that does not exist; that would be a fabricated unlock path');
 assert.match(status[1],/declared network|declared project network|declared design data/i,
  'the message must say what the rendered view would contain');
});

// PRD-268 (S2-018) first-run disabled controls. Measured on a fresh load: measurement 39 of 50
// buttons disabled, verification 19 of 28, and `button:disabled{opacity:.55;cursor:not-allowed}` was
// the only signal — no title, no description, no reason.
const ENGINEERING=readFileSync(join(ROOT,'studio/engineering.mjs'),'utf8');
const annot=tag=>{const start=tag.indexOf('<button id="');const end=tag.indexOf('>',start);return tag.slice(start,end);};
test('gated controls state their precondition instead of only greying out',()=>{
 const requires=[...HTML.matchAll(/<button id="([a-zA-Z]+)"[^>]*data-requires="([^"]+)"/g)];
 assert.ok(requires.length>=6,'only '+requires.length+' controls declare a requirement');
 for(const [tag,id,requirement] of requires){
  assert.ok(requirement.trim().length>8,id+' declares an empty requirement: "'+requirement+'"');
  assert.match(annot(tag),/\bdisabled\b/,id+' carries data-requires but is no longer disabled: the fix '
   +'must explain a precondition, not enable a control whose backend is absent');
 }
 for(const id of ['measurementExport','replayPlay','measurementViewApply','scenarioProfileLoad','safetyExport','captureExport','inspectCapture'])
  assert.ok(requires.some(([,found])=>found===id),'the audited dead button '+id+' is still unexplained');
});

test('the explainer wires title, aria-describedby and a visible chip, and cleans up when enabled',()=>{
 assert.match(APP,/function explainDisabledControls\(\)\{/,'no explainer exists');
 assert.match(APP,/control\.title='Requires: '\+requirement;/,'gated buttons carry no title');
 assert.match(APP,/control\.setAttribute\('aria-describedby',chipId\)/,'gated buttons are not described');
 assert.match(APP,/created\.className='requires-chip'/,'no visible chip is inserted');
 assert.match(APP,/chip\?\.remove\(\);/,'the chip is never removed once the precondition is met');
 assert.match(APP,/control\.removeAttribute\('title'\);control\.removeAttribute\('aria-describedby'\);continue;/,
  'an enabled button keeps a stale "Requires:" description');
 assert.match(APP,/explainDisabledControls\(\);/,'the explainer is never called');
 assert.ok(APP.indexOf('explainDisabledControls();')>APP.indexOf('function explainDisabledControls()'),
  'the call must sit after the definition in source order');
 assert.match(CSS,/\.requires-chip\{[^}]*color:var\(--muted\)/,'the chip has no styling');
});

test('every stated requirement matches the expression that actually gates the control',()=>{
 // "an imported recording catalogue" — measurementExport is only enabled on the catalogue import path.
 assert.match(APP,/for\(const id of \['measurementExport','measurementJson','analysisExport','applyWindow','resetWindow','cursorA','cursorB'\]\)\$\(id\)\.disabled=true;/,
  'the no-recording reset path changed; the stated catalogue precondition may no longer hold');
 assert.match(APP,/for\(const id of \['measurementExport','measurementJson'\]\)\$\(id\)\.disabled=false;/,
  'the catalogue import path no longer enables measurementExport');
 // "retained replay samples for the selected signal" — the gate is a retained-point count.
 assert.match(APP,/const count=seriesCache\?\.points\.length\?\?0;for\(const id of \['replayPlay'[^\]]*\]\)\$\(id\)\.disabled=!count;/,
  'replayPlay is no longer gated on retained sample count');
 // "a retained scenario profile for this configuration".
 assert.match(APP,/\$\('scenarioProfileLoad'\)\.disabled=busy\|\|!entry\|\|entry\.profile\.configuration!==configuration;/,
  'scenarioProfileLoad gating changed');
 // "a completed capture".
 assert.match(APP,/\$\('captureExport'\)\.disabled=!lastCapture&&!capturing;\$\('inspectCapture'\)\.disabled=!lastCapture&&!capturing;/,
  'the capture buttons are no longer gated on a capture existing');
 // "loaded safety records" — engineering.mjs gates on the loaded safety set.
 assert.match(ENGINEERING,/for\(const id of \['safetyExport','safetyReport','safetyApply','safetyExample'\]\)\$\(id\)\.disabled=!safety/,
  'safetyExport gating changed; "loaded safety records" would be a fabricated precondition');
});

const ICONS=readFileSync(join(ROOT,'studio/icons.mjs'),'utf8');
test('PRD-359 the glyphs are authored in this repository, not fetched or packaged',()=>{
 assert.match(ICONS,/^\/\/ SPDX-License-Identifier: Apache-2\.0\n/,'icons.mjs must carry the repository licence header');
 assert.match(ICONS,/SPDX-FileCopyrightText/,'icons.mjs must carry the copyright notice');
 assert.ok(!/^import /m.test(ICONS)&&!/require\(/.test(ICONS),'the icon module must not import a third-party icon pack');
 assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(ICONS),'no glyph source may be fetched from a remote host');
 assert.ok(!/base64|data:image|\.svg'|\.png'|url\(/.test(ICONS),'no binary or external asset may be embedded as an icon');
 assert.equal(ICONS.includes('\r\n'),false,'icons.mjs must use LF line endings');
 assert.ok(ICONS.endsWith('\n'),'icons.mjs must end with a newline');
});

test('PRD-359 every decorated kind renders at least one real stroke and stays decorative',async()=>{
 // A minimal in-test element factory: it exists so the module can be EXECUTED rather than pattern-matched,
 // so this proves icon() emits a populated <svg> and not an empty placeholder. It is test scaffolding only.
 const make=tag=>({tag,attrs:{},children:[],setAttribute(k,v){this.attrs[k]=String(v);},append(...n){this.children.push(...n);}});
 const previous=globalThis.document;
 globalThis.document={createElementNS:(ns,tag)=>({...make(tag),ns})};
 try{
  const {icon,GLYPHS,NAV_KINDS,ACTION_ICONS}=await import('../studio/icons.mjs');
  const railPages=APP.match(/const pages=\[([^\]]+)\]/)[1].split(',').map(q=>q.replace(/'/g,''));
  assert.deepEqual(NAV_KINDS,railPages,'every workspace in the rail must have a glyph kind');
  const kinds=[...new Set([...NAV_KINDS,...ACTION_ICONS.map(pair=>pair[1]),'import'])];
  for(const kind of kinds){
   const svg=icon(kind);
   assert.ok(svg,`kind ${kind} must resolve to a glyph, not null`);
   assert.equal(svg.attrs['aria-hidden'],'true',`${kind} must be hidden from the accessibility tree`);
   assert.equal(svg.attrs.focusable,'false',`${kind} must not take focus`);
   assert.equal(svg.attrs.class,'ui-icon');
   assert.ok(svg.children.length>=1,`${kind} would render an empty placeholder glyph`);
   // Each shape must carry the geometry its name promises: a rect needs four numbers, a path one d string.
   const SHAPE_ARITY={rect:4,circle:3,line:4,path:1};
   for(const node of svg.children){
    const keys=Object.keys(node.attrs);
    assert.equal(node.tag in SHAPE_ARITY,true,`${kind} draws an unsupported shape: ${node.tag}`);
    assert.equal(keys.length,SHAPE_ARITY[node.tag],`${kind} ${node.tag} is missing geometry attributes`);
    assert.ok(keys.every(k=>node.attrs[k]!==''&&node.attrs[k]!=='undefined'&&node.attrs[k]!==null),
     `${kind} contains a shape with no geometry: ${node.tag}`);
   }
  }
  assert.deepEqual(Object.keys(GLYPHS).slice().sort(),kinds.slice().sort().filter((k,i,a)=>a.indexOf(k)===i),'every authored kind must be reachable from the shell');
 }finally{ if(previous===undefined)delete globalThis.document; else globalThis.document=previous; }
});

test('PRD-359 an unknown kind returns null instead of an empty shape',async()=>{
 const previous=globalThis.document;
 globalThis.document={createElementNS:()=>({attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v;},append(...n){this.children.push(...n);}})};
 try{
  const {icon}=await import('../studio/icons.mjs');
  assert.equal(icon('does-not-exist'),null,'a missing glyph must degrade to the text-only control');
 }finally{ if(previous===undefined)delete globalThis.document; else globalThis.document=previous; }
});

test('PRD-359 decoration is prepended so every control keeps its text accessible name',()=>{
 assert.match(APP,/import \{decorateIcons\} from '\.\/icons\.mjs';/,'the shell must load the icon module');
 assert.match(APP,/b\.dataset\.pageId=id;return b;\}\)\);decorateIcons\(\);/,'the rail must be decorated as it is built');
 assert.match(APP,/b\.textContent=pageLabel\(b\.dataset\.pageId\);decorateIcons\(\);/,'relabeling on language refresh clears children, so it must re-decorate');
 assert.match(ICONS,/control\.prepend\(glyph\)/,'the glyph must be prepended, never substituted for the label');
 assert.ok(!/innerHTML/.test(ICONS),'the icon module must not build markup by string injection');
 assert.match(CSS,/\.ui-icon\{[^}]*stroke:currentColor[^}]*fill:none/,'the glyph must follow the theme ink instead of a fixed colour');
 assert.match(CSS,/\.ui-icon\{[^}]*width:1\.05em/,'the glyph must scale with the user font size (PRD-361)');
 assert.equal((CSS.match(/url\(/g)||[]).length,(readFileSync(join(ROOT,'studio/style.css'),'utf8').match(/url\(/g)||[]).length,'no asset URL may be introduced');
});
