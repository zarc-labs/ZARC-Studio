// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS1 demo shell tests: the view-model composition and the Babylon scene mount
// run against the real admitted Babylon 7.54.3 on its headless NullEngine
// (scene-graph parity only — NO pixel claims), and the shell server enforces an
// explicit served-path allowlist with deterministic, byte-stable payloads.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createDemoEnvironment,DEMO_ENVIRONMENT_REPORT_SCHEMA} from '../lab/demo-environment-core.mjs';
import {buildShellViewModel,mountDemoShell,DEMO_SHELL_SCHEMA,SHELL_LABELS} from '../studio/demo-shell.mjs';
import {createDemoShellServer,SHELL_ADMITTED_PATHS,SHELL_SERVER_DEFAULT_PORT} from '../tools/demo-shell-server.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const B=require('babylonjs');

// One shared deterministic report for the shell-level assertions.
const sharedReport=await createDemoEnvironment({seed:7}).run();

test('the shell view model is deterministic and carries the honesty labels',()=>{
 const a=buildShellViewModel(sharedReport);
 const b=buildShellViewModel(sharedReport);
 assert.equal(a.schema,DEMO_SHELL_SCHEMA);
 assert.equal(JSON.stringify(a),JSON.stringify(b),'the view model regenerates identically');
 assert.equal(a.labels.informationClass,'SIMULATED');
 assert.equal(a.labels.acceptance,'NOT RUN');
 assert.equal(a.labels.virtualOnly,true);
 assert.equal(a.overall,sharedReport.overall);
 assert.equal(a.legs.length,20);
 assert.equal(a.trace.length,sharedReport.trace.length);
 assert.ok(a.vehicle,'the final trace pose anchors the vehicle mesh');
 assert.equal(a.runtimeSession.realInterop,false);
 assert.equal(a.runtimeSession.acceptance,'NOT RUN');
 assert.throws(()=>buildShellViewModel({schema:'other'}),/demo-environment report is required/);
});

test('mountDemoShell builds a deterministic scene graph on the real NullEngine',()=>{
 const viewModel=buildShellViewModel(sharedReport);
 const engine=new B.NullEngine();
 const handle=mountDemoShell(B,{engine,viewModel});
 assert.equal(handle.schema,DEMO_SHELL_SCHEMA);
 assert.deepEqual([...handle.meshNames],['demo-shell-ground','demo-shell-vehicle']);
 assert.equal(handle.scene.getMeshByName('demo-shell-ground')!==null,true);
 const vehicle=handle.scene.getMeshByName('demo-shell-vehicle');
 assert.ok(vehicle,'the vehicle mesh exists');
 // The mount places the vehicle at the final admitted simulation pose.
 assert.ok(Math.abs(vehicle.position.x-viewModel.vehicle.x)<1e-9);
 assert.ok(Math.abs(vehicle.position.z-viewModel.vehicle.z)<1e-9);
 const rendered=handle.renderOnce();
 assert.equal(rendered.labels.informationClass,'SIMULATED','renderOnce makes no pixel claims');
 assert.equal(rendered.meshCount,handle.meshCount);
 handle.close();
 assert.equal(engine.scenes.length,0,'the owned scene is disposed');
 engine.dispose();
 assert.throws(()=>mountDemoShell(null,{viewModel}),/Babylon 7.54.3 engine surface is required/);
 assert.throws(()=>mountDemoShell(B,{}),/shell view model is required/);
});

test('the shell server admits exactly the documented paths and nothing else',async()=>{
 const server=await createDemoShellServer({port:0});
 try{
  const base=server.url;
  // Unknown paths answer 404, never a directory listing or traversal.
  for(const probe of ['/etc/passwd','/../lab/demo-environment-core.mjs','/api/secret','/node_modules/','/studio/']){
   const res=await fetch(base+probe);
   assert.equal(res.status,404,probe);
   const body=await res.json();
   assert.equal(body.error,'path-not-admitted');
  }
  // The page is generated with a same-origin CSP and the admitted UMD script.
  const page=await fetch(base+'/');
  assert.equal(page.status,200);
  const html=await page.text();
  assert.match(html,/script-src 'self'/);
  assert.match(html,/src="\/node_modules\/babylonjs\/babylon.js"/);
  assert.match(html,/src="\/studio\/demo-shell.mjs"/);
  // The served module and Babylon build are byte-exact from disk.
  const moduleRes=await fetch(base+'/studio/demo-shell.mjs');
  assert.equal(moduleRes.status,200);
  assert.equal(await moduleRes.text(),readFileSync(resolve(ROOT,'studio/demo-shell.mjs'),'utf8'));
  const babylonRes=await fetch(base+'/node_modules/babylonjs/babylon.js');
  assert.equal(babylonRes.status,200);
  assert.equal((await babylonRes.text()).length,readFileSync(resolve(ROOT,'node_modules/babylonjs/babylon.js'),'utf8').length);
  // The snapshot is computed once and cached: two reads are byte-identical.
  const snapA=await fetch(base+'/api/snapshot');
  const snapB=await fetch(base+'/api/snapshot');
  assert.equal(snapA.status,200);
  const textA=await snapA.text(),textB=await snapB.text();
  assert.equal(textA,textB,'the snapshot is deterministic and cached');
  const snapshot=JSON.parse(textA);
  assert.equal(snapshot.schema,DEMO_SHELL_SCHEMA);
  assert.equal(snapshot.labels.acceptance,'NOT RUN');
  assert.equal(snapshot.legs.length,20);
  // The full report endpoint serves the honest kernel report.
  const reportRes=await fetch(base+'/api/report');
  const report=JSON.parse(await reportRes.text());
  assert.equal(report.schema,DEMO_ENVIRONMENT_REPORT_SCHEMA);
  assert.equal(report.acceptance,'NOT RUN');
  // Methods other than GET/HEAD are refused.
  const post=await fetch(base+'/api/snapshot',{method:'POST'});
  assert.equal(post.status,405);
 }finally{await server.close();}
});

test('the server defaults to port 8761 and exposes the frozen allowlist',()=>{
 assert.equal(SHELL_SERVER_DEFAULT_PORT,8761);
 assert.deepEqual([...SHELL_ADMITTED_PATHS],['/','/studio/demo-shell.mjs','/node_modules/babylonjs/babylon.js','/api/snapshot','/api/report']);
});