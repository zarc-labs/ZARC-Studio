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
 // 2026-12-24 PRD-262 (fix lane zarcstudio.ui-p2): the plot/overlay/viewport surfaces that
 // studio/style.css carried as raw hex, which therefore stayed dark when the theme moved to
 // light. The dark values below are byte-for-byte the literals they replace; light, system and
 // contrast override them in their existing :root[data-theme=...] blocks. Adding a token extends
 // this pin, it never relaxes it: name, order and value are still asserted exactly.
 ['--viewport-mid','#1b3850'],['--plot-bg','#0a1422'],['--overlay-bg','#080f1de0'],['--overlay-fg','#c0d3e6'],
];

// collaboration/collaboration.css belongs to a different page (linked only by
// collaboration/collaboration.html, never by index.html) and keeps its own local surface.
// Enumerated by name, never by pattern: a second file cannot join the exemption silently.
const DOCUMENTED_LOCAL_SURFACES=new Set(['collaboration/collaboration.css']);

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
  const css=stripComments(read(file));
  for(const m of css.matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*[^;}]+/g)){
   const selector=ruleSelector(css,m.index);
   assert.ok(selector&&selector.startsWith(':root['),
    file+' declares '+m[1]+' inline outside the master surface (selector: '+selector+'); '+
    'base tokens belong in '+MASTER+' and only attribute-qualified variant overrides may stay here');
  }
 }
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
