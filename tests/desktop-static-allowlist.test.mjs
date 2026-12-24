/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Browser static-serving regression guard (W1-ENV-WORLD).

   The workspace server in desktop/main.mjs serves the browser module graph
   through an explicit allowlist. A module that the graph imports but the
   allowlist does not serve 404s at page boot — syntax and import checks in
   Node pass while the page never loads. This test walks the real import graph
   from every browser entry and asserts each reached module is served. */
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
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
const entries=['studio/app.mjs','studio/collaboration-launch.mjs','studio/oaif-review-panel.mjs','studio/runtime.mjs','studio/demo-cockpit-views.mjs'];
const importRe=/(?:from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\))/g;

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