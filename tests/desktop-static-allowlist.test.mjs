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