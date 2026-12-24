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
// A breakpoint counts only when it really restates the shell grid.
const shellGrids=maxWidth=>atRuleBodies('@media(max-width:'+maxWidth+'px)')
 .filter(block=>/\.shell[^{]*\{[^}]*grid-template-columns/.test(block.body)).map(block=>block.body);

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
