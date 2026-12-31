/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// D-11 design token gate (docs/ui-ux-audit-phase-e.md weakness "No shared design token system
// across pages"; surface named by docs/next-generation-ui-ux-master-spec.md).
//
// lab/design-tokens.css is the single master token surface for the Studio shell. This gate fails
// when the surface is hand-edited around or drifts: a token declared inline outside the master
// file, a token name that disappears, a value change without a dated record under
// docs/governance/, or a missing master file. It is a real gate: each failure mode below is
// reachable by tampering with the committed bytes, not only by construction.
//
// Stated limits: this gate compares committed bytes and document structure. It renders no page,
// measures no computed style, and a PASS is not an approval, a review or a product acceptance.
// Product acceptance: NOT RUN.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
const MASTER='lab/design-tokens.css';
const read=path=>readFileSync(join(ROOT,path),'utf8');
const stripComments=css=>css.replace(/\/\*[\s\S]*?\*\//g,'');

// The pinned inventory, in declaration order. Order is load-bearing: the second --line declaration
// is the WP06 base override that followed the base block in studio/style.css, and cascade position
// decides the computed value. Extracted verbatim from studio/style.css at
// 3794a70285053a047d16c262e9cd7ed6a9f2b40d (unqualified :root blocks only).
const PINNED_INVENTORY=[
 ['--bg','#080f1d'],['--surface','#111d30'],['--raised','#18283d'],['--line','#34495e'],
 ['--text','#eaf2ff'],['--muted','#a9bdd1'],['--accent','#22d3ee'],['--select','#163e55'],
 ['--danger','#ffb1ad'],['--focus','#7de9ff'],
 ['--explorer-width','210px'],['--inspector-width','248px'],
 ['--monitor-height','150px'],
 ['--line','#8196ad'],
 ['--ux-space-2','8px'],['--ux-space-3','12px'],['--ux-space-4','16px'],['--ux-radius','10px'],
 // 2026-12-24 PRD-261 (fix lane zarcstudio.ui-p2): the space and radius scale the shell already
 // rendered with but never declared. Every value below is a literal studio/style.css or
 // studio/nested-docking.css already carried, so migrating a declaration to these tokens is a
 // zero-delta change; --ux-space-2/-3/-4/--ux-radius keep their 2026-12-21 values untouched.
 ['--ux-space-1','4px'],['--ux-space-5','20px'],['--ux-space-6','24px'],['--ux-radius-2xs','4px'],['--ux-radius-xs','6px'],['--ux-radius-sm','8px'],['--ux-radius-lg','12px'],
 // 2026-12-24 PRD-262 (fix lane zarcstudio.ui-p2): the plot/overlay/viewport surfaces that
 // studio/style.css carried as raw hex, which therefore stayed dark when the theme moved to
 // light. The dark values below are byte-for-byte the literals they replace; light, system and
 // contrast override them in their existing :root[data-theme=...] blocks. Adding a token extends
 // this pin, it never relaxes it: name, order and value are still asserted exactly.
 ['--viewport-mid','#1b3850'],['--plot-bg','#0a1422'],['--overlay-bg','#080f1de0'],['--overlay-fg','#c0d3e6'],
 // 2026-12-24 PRD-260/PRD-259 (fix lane zarcstudio.ui-p2): the type scale. studio/style.css
 // declared 20 distinct font-size values in rem, pt and px with no tokens; these seven carry the
 // nearest ladder step for each, at the documented 87.5% root (14px), and floor rendered text
 // at 11.2px. --text-hero keeps the fluid clamp the h1 rule already used, unchanged.
 ['--text-xs','.8rem'],['--text-sm','.87rem'],['--text-md','.93rem'],['--text-base','1rem'],['--text-lg','1.07rem'],['--text-xl','1.18rem'],['--text-hero','clamp(1.4rem,2.5vw,2rem)'],
 // 2026-12-24 fix wave integration: the pill radius step. border-radius:999px was carried by seven
 // studio/style.css rules (PRD-362 progress, PRD-365 maturity badge, PRD-366 requires chip, PRD-095 page
 // index) with no step to consume, so it sat outside the scale and against the ratchet below. The value
 // is the literal byte-for-byte, so migrating the rules is a zero-delta change; the ladder stays
 // strictly ascending and duplicate-free (:247). This is an addition to the inventory, not a re-value, so
 // it does not and cannot ride the dated-record mechanism: parseRecords refuses a record naming a token
 // the pin does not already carry (:95) and demands a real old -> new per line (:81,:96).
 ['--ux-radius-full','999px'],
];

// collaboration/collaboration.css belongs to a different page (linked only by
// collaboration/collaboration.html, never by index.html) and keeps its own local surface.
// Enumerated by name, never by pattern: a second file cannot join the exemption silently.
// v0-workbench/app/globals.css joins on the same structural basis and for a stronger reason: it is a
// separate application tree with its own build, and its declarations are the Tailwind v4 contract —
// 29 inside `@theme inline` (which is how the framework defines utility-generating design values) and
// 16 in the shadcn `:root` block its `@theme` references. Measured, not assumed: index.html links only
// lab/design-tokens.css, studio/style.css, studio/nested-docking.css and studio/vehicle-live.css, so no
// rule in this file can override a Studio shell token. Migrating it into lab/design-tokens.css would
// break the application's own theming to satisfy a law written for the shell, so the file is exempt and
// the anti-rot test below refuses an exemption that stops being needed.
const DOCUMENTED_LOCAL_SURFACES=new Set(['collaboration/collaboration.css','v0-workbench/app/globals.css']);

// Declarations the census refuses: a custom property whose innermost rule is not attribute-qualified.
const inlineTokenViolations=css=>[...css.matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*[^;}]+/g)]
 .map(m=>[m[1],ruleSelector(css,m.index)])
 .filter(([,selector])=>!selector||!selector.startsWith(':root['));

const parseDeclarations=css=>[...stripComments(css).matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*([^;}]+)/g)]
 .map(m=>[m[1],m[2].trim()]);

// The innermost rule selector enclosing a declaration offset, e.g. ":root[data-theme=light]".
const ruleSelector=(css,index)=>{
 const brace=css.lastIndexOf('{',index);
 if(brace<0)return null;
 const m=/([^{}]+)\{$/.exec(css.slice(0,brace+1));
 return m?m[1].trim():null;
};

// Dated change records: docs/governance/design-token-changes-YYYY-MM-DD.md, each carrying one
// machine-readable line per amendment: "- TOKEN <name> <old-value> -> <new-value> @ <date>".
const changeRecordFiles=()=>existsSync(join(ROOT,'docs/governance'))
 ?readdirSync(join(ROOT,'docs/governance')).filter(name=>/^design-token-changes-\d{4}-\d{2}-\d{2}\.md$/.test(name)).sort()
 :[];
const parseRecords=files=>files.flatMap(name=>{
 const text=read(join('docs/governance',name));
 const rows=[...text.matchAll(/^- TOKEN (--[A-Za-z0-9_-]+) (\S+) -> (\S+) @ (\d{4}-\d{2}-\d{2})$/gm)];
 assert.ok(rows.length>0,'a dated change record must carry at least one "- TOKEN name old -> new @ date" line: '+name);
 const declaredDate=/^design-token-changes-(\d{4}-\d{2}-\d{2})\.md$/.exec(name)[1];
 for(const r of rows)assert.equal(r[4],declaredDate,
  'the record date must agree between the file name and every TOKEN line in '+name);
 return rows.map(r=>({file:name,name:r[1],from:r[2],to:r[3],date:r[4]}));
});

// Expected inventory = pinned inventory amended by the dated records, in date order.
const expectedInventory=()=>{
 const expected=PINNED_INVENTORY.map(row=>[...row]);
 const records=parseRecords(changeRecordFiles());
 for(const record of records){
  let index=-1;
  for(let i=expected.length-1;i>=0;i-=1)if(expected[i][0]===record.name){index=i;break;}
  assert.ok(index>=0,'dated record '+record.file+' names a token absent from the master surface: '+record.name);
  assert.equal(expected[index][1],record.from,
   'dated record '+record.file+' must describe the value the master surface held before it ('+record.from+')');
  expected[index][1]=record.to;
 }
 return expected;
};

const trackedCssFiles=()=>execFileSync('git',['-C',ROOT,'ls-files','*.css'],{encoding:'utf8'})
 .split('\n').filter(Boolean).sort();

test('the master token surface exists and is a tracked file',()=>{
 assert.ok(existsSync(join(ROOT,MASTER)),'the master token surface is missing: '+MASTER);
 const tracked=execFileSync('git',['-C',ROOT,'ls-files',MASTER],{encoding:'utf8'}).trim();
 assert.equal(tracked,MASTER,'the master token surface must be committed, not an untracked artefact');
});

test('the master surface holds exactly the pinned token inventory, name for name and value for value',()=>{
 const actual=parseDeclarations(read(MASTER));
 const expected=expectedInventory();
 assert.deepEqual(actual,expected,
  'lab/design-tokens.css must match the pinned inventory (plus any dated change record); '+
  'a removed, renamed or re-valued token fails here. To change a value deliberately, add '+
  'docs/governance/design-token-changes-YYYY-MM-DD.md with a "- TOKEN name old -> new @ date" line.');
 const names=new Set(actual.map(row=>row[0]));
 for(const [name] of PINNED_INVENTORY)assert.ok(names.has(name),'token name disappeared from the master surface: '+name);
});

test('no token is declared inline outside the master surface (drift back into a stylesheet fails)',()=>{
 const cssFiles=trackedCssFiles();
 assert.ok(cssFiles.includes(MASTER),'the census must see the master surface itself');
 for(const file of cssFiles){
  if(file===MASTER||DOCUMENTED_LOCAL_SURFACES.has(file))continue;
  for(const [name,selector]of inlineTokenViolations(stripComments(read(file)))){
   assert.fail(file+' declares '+name+' inline outside the master surface (selector: '+selector+'); '+
    'base tokens belong in '+MASTER+' and only attribute-qualified variant overrides may stay here');
  }
 }
});

/* Two failure modes an exemption list invites, both refused here. First, an exemption that outlives its
   reason: a file that stops declaring tokens outside the master rule must not stay on the list, because
   the next reader would take it as precedent for a real violation. Second, a predicate that passes
   vacuously: if the matcher stopped matching anything, every file would be "clean". The synthetic
   controls below are what distinguish a quiet tree from a working census. */
test('each documented local surface still needs its exemption, and the census fires when one is removed',()=>{
 for(const file of DOCUMENTED_LOCAL_SURFACES){
  assert.ok(trackedCssFiles().includes(file),'exempt file is not tracked, so it is a stale claim: '+file);
  const violations=inlineTokenViolations(stripComments(read(file)));
  assert.ok(violations.length>0,file+' is exempt but declares no token outside an attribute-qualified '+
   ':root rule any more; drop it from DOCUMENTED_LOCAL_SURFACES rather than keep an unearned exemption');
  // The census above reports any non-master file with a hit, so these two facts together are exactly
  // its report condition: without the exemption this file would fail the gate.
  assert.notEqual(file,MASTER,'the master surface must never be exempt from its own census');
 }
 assert.deepEqual(inlineTokenViolations(':root{--x:1px}'),[['--x',':root']],
  'control: an unqualified :root declaration must be reported');
 assert.deepEqual(inlineTokenViolations(':root[data-theme=light]{--x:1px}'),[],
  'control: an attribute-qualified override must not be reported');
 assert.deepEqual(inlineTokenViolations('--x:1px;'),[['--x',null]],
  'control: a declaration with no enclosing rule must be reported, not skipped');
});

test('index.html loads the token surface before the stylesheets that consume it',()=>{
 const html=read('index.html');
 const links=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]);
 const tokens=links.indexOf('lab/design-tokens.css');
 assert.ok(tokens>=0,'index.html must link lab/design-tokens.css');
 assert.ok(links.indexOf('studio/style.css')>tokens,'the token surface must load before studio/style.css');
 assert.ok(links.indexOf('studio/nested-docking.css')>tokens,'the token surface must load before studio/nested-docking.css');
});

test('the trusted desktop host serves the token surface',()=>{
 const host=read('desktop/main.mjs');
 assert.ok(host.includes("['/lab/design-tokens.css','lab/design-tokens.css']"),
  'desktop/main.mjs must serve /lab/design-tokens.css or the desktop host 404s the master surface');
});

// PRD-260 / PRD-259 (fix lane zarcstudio.ui-p2, 2026-12-24): the type scale and the legibility
// floor. Before this change studio/style.css declared 20 distinct font-size values mixing rem, pt
// and px, seven of which computed below 12px at the documented 87.5% root — including .mode-label,
// which carries the "SYNTHETIC · NO PHYSICAL CONTROL" safety statement at 9.8px. These assertions
// keep the scale in one place: every font-size consumes a --text-* token from the master surface,
// and every token clears the floor.
const CONSUMING_STYLESHEETS=['studio/style.css','studio/nested-docking.css'];
const ROOT_FONT_PX=16*0.875; // html{font:87.5%/1.5 system-ui,sans-serif} at the default text scale
const TEXT_TOKENS=parseDeclarations(read(MASTER)).filter(([name])=>name.startsWith('--text-'));
const tokenValues=new Map(TEXT_TOKENS);
const declaredFloor=11; // px, PRD-259
// px value of a --text-* token at the default scale; a clamp() contributes its lower bound.
const tokenPx=value=>{
 const clamp=/^clamp\(([^,]+),/.exec(value);
 const raw=clamp?clamp[1]:value;
 if(raw.endsWith('px'))return Number(raw.slice(0,-2));
 if(raw.endsWith('pt'))return Number(raw.slice(0,-2))*96/72;
 if(raw.endsWith('rem'))return Number(raw.slice(0,-3))*ROOT_FONT_PX;
 return Number.parseFloat(raw);
};

test('the type scale exists as tokens and holds no more than eight steps',()=>{
 assert.ok(TEXT_TOKENS.length>=6,`the master surface must carry a type scale, found ${TEXT_TOKENS.length}`);
 assert.ok(TEXT_TOKENS.length<=8,`PRD-260 asks for 6-8 steps, found ${TEXT_TOKENS.length}`);
 const sizes=TEXT_TOKENS.map(([,v])=>tokenPx(v)).sort((a,b)=>a-b);
 for(let i=1;i<sizes.length;i+=1)assert.ok(sizes[i]>sizes[i-1],'--text-* must ascend strictly: '+sizes.join(', '));
});

test('every font-size in the Studio stylesheets consumes a --text-* token (an ad-hoc rem/pt/px literal fails here)',()=>{
 for(const file of CONSUMING_STYLESHEETS){
  const css=stripComments(read(file));
  for(const m of css.matchAll(/font-size\s*:\s*([^;}]+)/g)){
   const token=/^var\((--text-[A-Za-z0-9-]+)\)$/.exec(m[1].trim());
   assert.ok(token,file+' declares font-size:'+m[1].trim()+' instead of var(--text-*)');
   assert.ok(tokenValues.has(token[1]),file+' consumes '+token[1]+' which the master surface does not declare');
  }
 }
});

test('no tokenised font-size computes below the legibility floor at the default text scale',()=>{
 for(const [name,value] of TEXT_TOKENS)
  assert.ok(tokenPx(value)>=declaredFloor,
   name+' = '+value+' computes to '+tokenPx(value).toFixed(2)+'px at the '+ROOT_FONT_PX+'px root, below the '+declaredFloor+'px floor');
});

test('the synthetic-mode badge is styled as a surface and clears 12px',()=>{
 const css=stripComments(read('studio/style.css'));
 const rule=/(^|[};])\.mode-label\{([^}]*)\}/.exec(css);
 assert.ok(rule,'the standalone .mode-label rule is missing; the safety statement must keep its own badge surface');
 assert.match(rule[2],/background:var\(--[A-Za-z0-9-]+\)/,'.mode-label must sit on a tokenised surface, not bare text');
 assert.match(rule[2],/border:1px solid var\(--line\)/,'.mode-label must carry a visible badge border');
 // the shared .mode-label,.eyebrow rule sets the size; resolve that token, not a later override
 const shared=/(^|[};])\.mode-label,\.eyebrow\{([^}]*)\}/.exec(css);
 assert.ok(shared,'the .mode-label,.eyebrow rule is missing');
 const sharedSize=/font-size:var\((--text-[A-Za-z0-9-]+)\)/.exec(shared[2]);
 assert.ok(sharedSize,'.mode-label font-size must come from the type scale');
 assert.ok(tokenPx(tokenValues.get(sharedSize[1]))>=12,
  'PRD-259: the SYNTHETIC · NO PHYSICAL CONTROL disclosure must render at >=12px, '+sharedSize[1]+' gives '+tokenPx(tokenValues.get(sharedSize[1])).toFixed(2)+'px');
});

// PRD-261 (fix lane zarcstudio.ui-p2, 2026-12-24): the scale-bypass ratchet.
// studio/style.css and studio/nested-docking.css carried 194 raw px literals in
// padding/margin/gap/border-radius against 11 references to the --ux-* scale, so the base control
// rule hardcoded border-radius:7px and padding:8px 11px while --ux-radius sat unused. 104 of those
// declarations now consume a scale step with no value change, and the base control rule plus
// .file-button moved to --ux-radius-sm/--ux-space-3 (+1px, recorded in the commit). The remainder
// are off-grid (1,2,3,5,6,7,9,10,11,14,15,18,22px); rounding them to the 4px grid alters layout in
// ways this checkout cannot measure — no browser is installed — so they are held at their current
// count instead of growing.
//
// The ceiling is a ratchet: the intended direction is DOWN as off-grid values are retired, and a
// new raw literal fails here. It is a length-only check over committed CSS; it renders no page and
// measures no computed style, so it does not establish that >=90% of *rendered* radius or padding
// resolves to a custom property. That figure remains unmeasured.
//
// 2026-12-24 fix wave integration: the merged tip measured 123 against this 81 — 42 literals added by
// the lanes the union carried, none of which extended the scale. They were tokenised as the gate's own
// message directs (declare a step rather than add a literal); 21 of the 42 sit on an existing step or
// the new --ux-radius-full at byte-identical value, 20 more moved to the nearest grid step, and one
// 1px vertical padding on #commandHint kbd stayed raw because the --ux-space grid advances by 4px
// (:260) and 1px is 3px from the nearest step. The ceiling is lowered to the new measured total,
// which is what this ratchet asks for; the check itself, its scan and its exemption list are unchanged.
const SPACE_PROPS=/(?:padding|margin)(?:-(?:top|right|bottom|left))?\s*:\s*[^;}]+|(?:gap|row-gap|column-gap|border-[a-z-]*radius)\s*:\s*[^;}]+/g;
const rawLengthLiterals=css=>[...stripComments(css).matchAll(SPACE_PROPS)]
 .flatMap(decl=>[...decl[0].replace(/var\([^)]*\)/g,'').matchAll(/(?:^|[\s,(;:])(\d+(?:\.\d+)?)px/g)]);
const RAW_LENGTH_CEILING=77;
const file_count_note=total=>CONSUMING_STYLESHEETS
 .map(f=>f+" "+rawLengthLiterals(read(f)).length+" literals").join(" + ")+" total";

test('the --ux-* scale is the documented grid, not a grab-bag',()=>{
 const scale=Object.fromEntries(parseDeclarations(read(MASTER))
  .filter(([name])=>/^--ux-(space|radius)/.test(name)));
 assert.equal(scale['--ux-space-2'],'8px','--ux-space-2 is the 2026-12-21 base and must not move');
 assert.equal(scale['--ux-space-3'],'12px','--ux-space-3 is the 2026-12-21 base and must not move');
 assert.equal(scale['--ux-space-4'],'16px','--ux-space-4 is the 2026-12-21 base and must not move');
 assert.equal(scale['--ux-radius'],'10px','--ux-radius is the 2026-12-21 base and must not move');
 // numbered space steps sit on a 4px grid; the radius ladder is strictly ascending
 const steps=Object.keys(scale).filter(name=>/^--ux-space-\d$/.test(name))
  .map(name=>Number.parseFloat(scale[name])).sort((a,b)=>a-b);
 for(let i=1;i<steps.length;i+=1)assert.equal(steps[i]-steps[i-1],4,'--ux-space-N must advance by 4px: '+steps.join(', '));
 const radii=Object.keys(scale).filter(name=>/^--ux-radius/.test(name))
  .map(name=>Number.parseFloat(scale[name])).sort((a,b)=>a-b);
 assert.equal(new Set(radii).size,radii.length,'the radius ladder must hold no duplicate value');
});

test('raw px literals in padding/margin/gap/radius do not grow past the recorded ceiling',()=>{
 let total=0;
 for(const file of CONSUMING_STYLESHEETS)total+=rawLengthLiterals(read(file)).length;
 assert.ok(total<=RAW_LENGTH_CEILING,
  file_count_note(total)+' The scale exists to absorb new spacing values: declare a --ux-space-*/'+
  '--ux-radius-* step in '+MASTER+' (extending the pinned inventory) rather than adding a raw '+
  'literal here. Lowering RAW_LENGTH_CEILING is welcome and should update this message.');
});
