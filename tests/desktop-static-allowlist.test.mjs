/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Browser static-serving regression guard (W1-ENV-WORLD).

   The workspace server in desktop/main.mjs serves the browser module graph
   through an explicit allowlist. A module that the graph imports but the
   allowlist does not serve 404s at page boot — syntax and import checks in
   Node pass while the page never loads. This test walks the real import graph
   from every browser entry and asserts each reached module is served. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const repo=fileURLToPath(new URL('..',import.meta.url));
const rel=abs=>relative(repo,abs).split('\\').join('/');

/* The served set, parsed from the workspace server's own asset map. */
function servedPaths(){
 const src=readFileSync(resolve(repo,'desktop/main.mjs'),'utf8');
 const served=new Set();
 for(const m of src.matchAll(/\.\.\.\[([^\]]+)\]\.map\(n=>\['\/([a-z]+)\/'\+n\+'\.mjs','\2\/'\+n\+'\.mjs'\]\)/g)){
  for(const n of m[1].matchAll(/'([^']+)'/g))served.add(`${m[2]}/${n[1]}.mjs`);
 }
 for(const m of src.matchAll(/\['(\/[^']+)','([^']+)'\]/g))served.add(m[2]);
 return served;
}

/* Browser entries: the script modules of index.html plus the served studio
   modules that boot their own browser graphs. */
const entries=['studio/reference-lab.mjs','studio/bus-campaign.mjs','studio/vehicle-live.mjs','studio/app.mjs','studio/collaboration-launch.mjs','studio/oaif-review-panel.mjs','studio/runtime.mjs','studio/demo-cockpit-views.mjs'];
const importRe=/(?:from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\))/g;

/* One fetch family the literal walk cannot see, declared by the product rather than copied here:
   studio/i18n-locales.mjs builds `./<code>.mjs` at call time, so studio/i18n.mjs has no static edge to
   twelve of the thirteen locale modules even though a browser that switches language really does fetch
   them. Reading localeSpecifiers() instead of restating the list means the family this walk follows is
   the same table the loader refuses everything outside of, and the leg
   "the computed locale fetch family is served and exhausts the studio/i18n-* family" below fails if that table and
   the served allowlist ever stop agreeing. tools/first-load-census.mjs has the same blind spot, which is
   why the loader's own report of a German cold load is quoted in docs rather than derived by the census. */
const fetchFamilies={'studio/i18n.mjs':Object.values((await import('../studio/i18n-locales.mjs')).localeSpecifiers)};

function graph(){
 const served=servedPaths();
 const seen=new Set(),missing=[],queue=[...entries];
 while(queue.length){
  const spec=queue.pop();
  const file=resolve(repo,spec);
  if(seen.has(spec))continue;
  seen.add(spec);
  assert.ok(existsSync(file),'browser graph entry module exists: '+spec);
  if(!served.has(spec))missing.push(spec);
  for(const member of fetchFamilies[spec]??[])queue.push(member);
  for(const m of readFileSync(file,'utf8').matchAll(importRe)){
   const target=m[1]||m[2];
   if(!target||!target.startsWith('.')||!target.endsWith('.mjs'))continue;
   queue.push(rel(resolve(dirname(file),target)));
  }
 }
 return {seen,missing};
}

test('every module in the browser import graph is on the workspace-server allowlist',()=>{
 const {seen,missing}=graph();
 assert.deepEqual(missing,[],'browser graph modules missing from the desktop/main.mjs allowlist: '+missing.join(', '));
 assert.ok(seen.size>40,'the walked browser graph is non-trivial');
 /* The W1 environment consumption path must be part of that served graph:
    renderer.mjs -> de-environment-view.mjs -> environment modules. */
 for(const required of ['lab/renderer.mjs','lab/de-environment-view.mjs','lab/environment-generator.mjs','lab/environment-conditions.mjs','lab/environment-surfaces.mjs','lab/environment-models.mjs','lab/environment-random.mjs']){
  assert.ok(seen.has(required),'the browser graph reaches '+required);
  assert.ok(servedPaths().has(required),required+' is served');
 }
});

test('the computed locale fetch family is served and exhausts the studio/i18n-* family',async()=>{
 const {localeSpecifiers,localeCodes}=await import('../studio/i18n-locales.mjs');
 const served=servedPaths();
 assert.equal(localeCodes.length,13,'the loader ships thirteen locales; measured '+localeCodes.length);
 for(const [code,path] of Object.entries(localeSpecifiers)){
  assert.ok(existsSync(resolve(repo,path)),code+' names a module that exists: '+path);
  assert.ok(served.has(path),code+' is fetched at runtime, so the trusted host must serve '+path);
 }
 // The family must be exhausted by the table plus the two named pieces of loader infrastructure and the
 // Node-side aggregate: a locale module nobody can reach, or a studio/i18n-* file the table omits, is
 // drift in the one place a static walk cannot see. i18n-catalogs.mjs is the whole-catalog entry point
 // that no page imports (it exists for Node-side audits), so it is accounted here as itself rather than
 // as a locale, which is also why the family glob cannot hide an unlisted module.
 const dir=readdirSync(resolve(repo,'studio')).filter(f=>/^i18n-.*\.mjs$/.test(f)).sort();
 const accounted=new Set([...Object.values(localeSpecifiers),'studio/i18n-registry.mjs',
  'studio/i18n-locales.mjs','studio/i18n-catalogs.mjs']);
 assert.deepEqual(dir.map(f=>'studio/'+f).filter(p=>!accounted.has(p)),[],
  'studio/ holds an i18n-* module that is neither a locale in localeSpecifiers(), loader infrastructure,'
  +' nor the Node-side aggregate');
 assert.equal(accounted.size,16,'thirteen locales plus registry, locales and the aggregate; measured '+accounted.size);
});

/* PRD-249 (audit 2026-12-24): the exact-path allowlist served /lab/* modules that
   nothing in the product graph imports, and nothing bounded the set, so a further
   unreachable route could be added without anyone noticing. Rather than pretend
   every unreachable route is a mistake — worker roots and the retained standalone
   surfaces genuinely need a route — each one now carries its own reason string in
   desktop/main.mjs, and these assertions make the table and the served set move
   together: an unexplained served route fails, and a stale reason fails too. */
test('every served module route is graph-reachable or carries its own recorded reason',async()=>{
 const {SERVED_SURFACE_REASONS,DELIBERATELY_UNSERVED_SURFACES}=await import('../desktop/main.mjs');
 const {seen}=graph();
 const served=[...servedPaths()].filter(p=>p.endsWith('.mjs'));
 const unexplained=served.filter(p=>!seen.has(p)&&!Object.hasOwn(SERVED_SURFACE_REASONS,p));
 assert.deepEqual(unexplained,[],'served module routes with no graph reachability and no recorded reason: '+unexplained.join(', '));
 const stale=Object.keys(SERVED_SURFACE_REASONS).filter(p=>!servedPaths().has(p));
 assert.deepEqual(stale,[],'recorded reasons for routes the host no longer serves: '+stale.join(', '));
 const blank=Object.entries(SERVED_SURFACE_REASONS).filter(([,reason])=>typeof reason!=='string'||reason.trim().length<40);
 assert.deepEqual(blank.map(([p])=>p),[],'each served-only route needs a substantive reason, not a placeholder');
 // The two routes the audit measured as unreachable are among the explained ones.
 for(const named of ['lab/topology-workspace.mjs','lab/architecture-topology.mjs']){
  assert.ok(!seen.has(named),named+' must stay measured as unreachable from the page graph for this row to hold');
  assert.ok(Object.hasOwn(SERVED_SURFACE_REASONS,named),named+' carries a reason');
 }
 /* PRD-251 (audit 2026-12-24): the collaboration feature exists on disk and works
    on the python host, but the trusted host serves none of it. That asymmetry is
    now a stated status, and both halves of it are pinned here so it cannot drift
    into an accident in either direction. */
 for(const [p,status] of Object.entries(DELIBERATELY_UNSERVED_SURFACES)){
  assert.ok(existsSync(resolve(repo,p)),'the declared python-host-only surface exists: '+p);
  assert.ok(!servedPaths().has(p),p+' must stay off the trusted-host allowlist while its status says python-host-only');
  assert.ok(status.includes('python-host-only'),'the status names the host that serves it: '+p);
 }
 assert.ok(servedPaths().has('studio/collaboration-launch.mjs'),'the trusted host does serve the launcher route it points at');
 assert.ok(!Object.keys(SERVED_SURFACE_REASONS).some(p=>p.startsWith('collaboration/')),'a trusted-host collaboration route would need its own admission, not a reason string');
});

/* PRD-256 (register 2026-12-24): the exact-path allowlist named /lab/* modules that no
   shipped page imports, and nothing bounded how many more could be added. The reason
   table above answers "why is this unreachable route served"; these assertions answer
   "may the unreachable set grow, and are the reasons still true". Measured at this
   revision from the real import graph: 147 served paths, 137 of them module routes,
   123 modules reachable from the five page entries (including the thirteen locale
   modules through the fetch family declared above), 14 module routes unreachable and
   every one of them explained. Before 2026-12-25 the same measurement read 133 served
   paths, 123 module routes and 109 reachable; the twenty-four added routes are the
   fifteen studio/i18n-* modules the lazy loader needs, and the fourteen-module
   unreachable surface is unchanged in both membership and size -- the thirteen-locale
   aggregate that left the served set was reachable, not unreachable, so removing it
   neither raised nor lowered this ceiling. */
test('the unreachable served surface is a ceiling, and its reasons stay corroborated',async()=>{
 const {SERVED_SURFACE_REASONS}=await import('../desktop/main.mjs');
 const {seen}=graph();
 const served=servedPaths();
 const modules=[...served].filter(p=>p.endsWith('.mjs'));
 // Parser non-vacuity: if the asset-map shapes in desktop/main.mjs change so that the
 // parse above stops seeing routes, every check below would pass on an empty set.
 assert.ok(modules.length>=137,'the allowlist parser must keep seeing at least the measured 137 module routes, got '+modules.length);
 assert.ok(seen.size>=123,'the browser graph walk must keep reaching at least the measured 123 modules, got '+seen.size);
 const absent=modules.filter(p=>!existsSync(resolve(repo,p)));
 assert.deepEqual(absent,[],'served module routes naming no file on disk: '+absent.join(', '));
 const unreachable=modules.filter(p=>!seen.has(p));
 // A ratchet, not a budget: the count may fall as standalone surfaces are retired and
 // must never rise. Adding an unreachable route requires making an existing one
 // reachable or deleting it, with the owner deciding, not this lane widening a bound.
 assert.ok(unreachable.length<=14,'the unreachable served module route count is pinned at the measured 14 and may only fall; measured '+unreachable.length);
 assert.equal(Object.keys(SERVED_SURFACE_REASONS).length,unreachable.length,'the reason table and the measured unreachable set must be the same size, not merely overlapping');
 // Reasons are claims about files. Every repository path a reason names must still
 // exist, so a reason cannot quietly rot into prose after the document it cited is gone.
 const pathToken=/(?:^|[\s'(,])((?:studio|lab|core|diagnostics|requirements|docs|architecture|evidence|ui|desktop|cli|collaboration)\/[A-Za-z0-9._/-]+\.[A-Za-z]{2,4})/g;
 const stale=Object.entries(SERVED_SURFACE_REASONS).flatMap(([route,reason])=>
  [...reason.matchAll(pathToken)].map(m=>m[1]).filter(p=>!existsSync(resolve(repo,p)))
   .map(p=>route+' cites '+p));
 assert.deepEqual(stale,[],'reason strings citing paths that no longer exist: '+stale.join(', '));
 const uncited=Object.entries(SERVED_SURFACE_REASONS).filter(([,reason])=>
  ![...reason.matchAll(pathToken)].some(m=>existsSync(resolve(repo,m[1])))).map(([route])=>route);
 assert.deepEqual(uncited,[],'reason strings with no existing repository path to check them against: '+uncited.join(', '));
});

/* PRD-258 (register 2026-12-24): the collaboration feature is reachable on the
   unrestricted python host and unreachable on the trusted host, and the row's accepted
   resolution is to state that per asset. The table named the four loadable files; the
   directory holds six. Completeness is now gated: an asset under collaboration/ that
   carries no stated host status is a defect, because the feature's supported-versus-
   experimental state has to be readable from the tree. */
test('every collaboration asset carries a stated host status',async()=>{
 const {DELIBERATELY_UNSERVED_SURFACES}=await import('../desktop/main.mjs');
 const tracked=readdirSync(resolve(repo,'collaboration'),{withFileTypes:true})
  .filter(entry=>entry.isFile()).map(entry=>'collaboration/'+entry.name).sort();
 assert.ok(tracked.length>=6,'the collaboration feature must keep its measured asset set to enumerate, got '+tracked.length);
 const unlisted=tracked.filter(p=>!Object.hasOwn(DELIBERATELY_UNSERVED_SURFACES,p));
 assert.deepEqual(unlisted,[],'collaboration assets with no stated host status: '+unlisted.join(', '));
 const served=servedPaths();
 for(const path of tracked){
  assert.ok(!served.has(path),path+' stays off the trusted-host allowlist while its status is python-host-only');
  assert.ok(DELIBERATELY_UNSERVED_SURFACES[path].includes('python-host-only'),path+' names the host that serves it');
 }
});

test('reference-lab navigation and every explicit example fetch are served by exact asset paths',()=>{
 const served=servedPaths();
 for(const path of ['studio/reference-lab.html','studio/reference-lab.css','studio/reference-lab.en.json','examples/reference-lab/ambient.dbc','examples/reference-lab/ambient.ldf','examples/reference-lab/ambient.arxml','examples/reference-lab/zarc-plan.json','examples/reference-lab/zarc-recording.jsonl','examples/reference-lab/oaif-templates.json']){
  assert.ok(existsSync(resolve(repo,path)),path+' exists');assert.ok(served.has(path),path+' served');
 }
});
