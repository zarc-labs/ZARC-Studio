// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// PRD-263 (S2-013) foreground-hierarchy gate for the Studio themes.
//
// The contrast theme used to declare `--muted:#fff`, byte-identical to `--text:#fff`, so every
// secondary label, hint, table caption and the status line collapsed onto the primary text colour.
// It also carried `--danger:#ffb1ad`, the dark theme's value, which is indistinguishable from the
// neutral white family at a glance. This gate resolves the committed token cascade and measures the
// WCAG 2.1 relative-luminance ratio for the foreground/background pairs the stylesheet actually
// renders, then fails when a theme has fewer than two distinct foreground levels.
//
// Stated limits: this gate reads committed CSS bytes and computes colour maths. It renders no page,
// measures no painted pixel, and covers only the pairs style.css declares a colour for — a component
// that invents a new background has to be added here. A PASS is not an approval, a review, a WCAG
// conformance claim or a product acceptance. Product acceptance: NOT RUN.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const read=path=>readFileSync(join(ROOT,path),'utf8');
const stripComments=css=>css.replace(/\/\*[\s\S]*?\*\//g,'');

// Later declarations of the same name win, exactly as the cascade does for equal-specificity rules;
// an attribute-qualified :root[…] selector out-specifies the master surface's plain :root.
const themeTokens=theme=>{
 const tokens={};
 const apply=css=>{for(const m of css.matchAll(/:root(?:\[data-theme=[^\]]+\])?\s*\{([^}]*)\}/g)){
  if(m[0].includes('[data-theme=')&&!m[0].includes(`[data-theme=${theme}]`))continue;
  for(const d of m[1].matchAll(/(--[a-z-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*(?=[;}])/g))tokens[d[1]]=d[2];
 }};
 apply(stripComments(read('lab/design-tokens.css')));
 apply(stripComments(read('studio/style.css')));
 return tokens;
};

const channel=value=>{const c=value/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};
const luminance=hex=>{
 const h=hex.replace('#','');
 const full=h.length===3?h.split('').map(c=>c+c).join(''):h.slice(0,6);
 const [r,g,b]=[0,2,4].map(i=>parseInt(full.slice(i,i+2),16));
 return 0.2126*channel(r)+0.7152*channel(g)+0.0722*channel(b);
};
const ratio=(fg,bg)=>{const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);};

// Backgrounds in declaration use: --bg is the page, --surface the rails, topbar, toolbar and dialogs,
// --raised the control body, --select the pressed/current background (style.css button[aria-pressed]).
const BACKGROUNDS=['--bg','--surface','--raised','--select'];
// Foregrounds: --text primary, --muted secondary/hint/footer, --accent links and current edges,
// --danger .field-error text (style.css:64), --focus outline colour.
const FOREGROUNDS=['--text','--muted','--accent','--danger'];

test('the contrast theme keeps --muted distinct from --text',()=>{
 const tokens=themeTokens('contrast');
 assert.notEqual(tokens['--muted'],tokens['--text'],
  'the contrast theme collapses its secondary text colour onto the primary one');
});

test('every theme renders at least two distinct foreground levels',()=>{
 for(const theme of ['dark','light','system','contrast']){
  const tokens=themeTokens(theme);
  const levels=new Set([tokens['--text'],tokens['--muted']]);
  assert.ok(levels.size>=2,`theme ${theme} has ${levels.size} distinct foreground level(s); `
   +'secondary text must be distinguishable from primary text');
 }
});

test('every contrast-theme foreground/background pair reaches 7:1 (WCAG 2.1 AAA)',()=>{
 const tokens=themeTokens('contrast');
 const failures=[];
 for(const fg of FOREGROUNDS)for(const bg of BACKGROUNDS){
  // --select is only ever a button background under normal text, never under .field-error copy.
  if(fg==='--danger'&&bg==='--select')continue;
  const measured=ratio(tokens[fg],tokens[bg]);
  if(measured<7)failures.push(`${fg} on ${bg} = ${measured.toFixed(2)}:1`);
 }
 assert.deepEqual(failures,[],'contrast theme pairs below 7:1: '+failures.join(', '));
});

test('the contrast danger colour is distinct from every neutral foreground',()=>{
 const tokens=themeTokens('contrast');
 for(const neutral of ['--text','--muted','--line','--focus']){
  assert.notEqual(tokens['--danger'],tokens[neutral],
   `--danger must not equal ${neutral} in the contrast theme`);
 }
});

test('the dark, light and system themes keep text and muted AA-readable on their own surfaces',()=>{
 for(const theme of ['dark','light','system']){
  const tokens=themeTokens(theme);
  for(const fg of ['--text','--muted'])for(const bg of BACKGROUNDS){
   const measured=ratio(tokens[fg],tokens[bg]);
   // Measured floor here is the light theme's --muted on --bg at 6.97:1; 4.5:1 is the level this
   // repository pins for body copy. AAA (7:1) is asserted for the contrast theme only.
   assert.ok(measured>=4.5,`theme ${theme}: ${fg} on ${bg} = ${measured.toFixed(2)}:1, below 4.5:1`);
  }
 }
});

// The hole this adds: `.vehicle-live` and `.demo-center` painted their background from `--panel`,
// which no Studio stylesheet declares (only collaboration/collaboration.css does), so every theme
// rendered the same hard-coded dark fallback and the light theme put #132238 copy on #18212e —
// 1.01:1, which the colour-token pairs above cannot see because the pair is not in the table. The
// hosted browser leg caught one of the two; this catches the class statically for both.
// Scoped to an undeclared *name*, not a measured ratio: 32 of the 60 var()-painted backgrounds in
// these files are non-text surfaces (separators, splitters, progress fills) where --text is not the
// foreground, so a threshold assertion here reports defects that do not exist.
const COMPONENT_CSS=['studio/style.css','studio/nested-docking.css','studio/vehicle-live.css'];
const backgroundTokens=()=>{
 const declared=new Set(['dark','light','system','contrast'].flatMap(theme=>Object.keys(themeTokens(theme))));
 const sites=[];
 for(const file of COMPONENT_CSS){
  for(const rule of stripComments(read(file)).matchAll(/([^{}]+)\{([^{}]*)\}/g)){
   const selector=rule[1].trim().replace(/\s+/g,' ');
   for(const use of rule[2].matchAll(/(?:^|[;{\s])background(?:-color)?:\s*var\((--[a-z-]+)(?:,[^)]*)?\)/g)){
    sites.push({file,selector,token:use[1],declared:declared.has(use[1])});
   }
  }
 }
 return sites;
};

test('every component background names a token the Studio cascade declares',()=>{
 const sites=backgroundTokens();
 assert.ok(sites.length>=60,`resolved only ${sites.length} var()-painted backgrounds; the census itself is broken`);
 const orphans=sites.filter(s=>!s.declared)
  .map(s=>`${s.file} {${s.selector}} background:var(${s.token})`);
 assert.deepEqual(orphans,[],'background painted from a custom property no Studio theme declares, so it '+
  'renders its fallback in every theme: '+orphans.join(', '));
});
