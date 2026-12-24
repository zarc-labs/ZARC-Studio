/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// WS1 demo shell (blueprint §B.1): deterministic view-model composition and a
// Babylon 7.54.3 scene mount for the integrated demo environment. Studio layer:
// no Node built-ins, no imports — the Babylon UMD global is passed in by the
// served page (studio/app.mjs pattern), so the same module is headless-
// testable against the real NullEngine (tests/demo-shell.test.mjs).
//
// HONESTY: every view model carries informationClass SIMULATED, basis
// 'simulated', acceptance 'NOT RUN' and VIRTUAL-ONLY labels. The mount builds
// a deterministic scene graph from admitted simulation state; it makes NO
// pixel, photorealism or qualification claims. Headless mounts render against
// NullEngine for parity testing only.
export const DEMO_SHELL_SCHEMA='zarc-studio.demo-shell-view-model/1';
export const SHELL_LABELS=Object.freeze({informationClass:'SIMULATED',basis:'simulated',acceptance:'NOT RUN',virtualOnly:true,renderer:'Babylon.js 7.54.3 (admitted dependency); scene graph parity, no pixel claims from headless runs'});

/* S1-019: import-free twin of lab/renderer.mjs `createRenderLoopController`. The demo shell page
   is served with only the Babylon UMD global and this module is mounted headless against
   NullEngine in tests/demo-shell.test.mjs, so it cannot take the shared controller without
   dragging the whole lab renderer graph onto that page. Same contract, same states: one frame
   callback started at most once, a second start refused, a stop that is reversible until dispose.
   tests/render-loop-guard.test.mjs pins this against the shared controller so the mirror cannot
   decay into a weaker guard. */
export function createRenderLoopGuard(engine){
 if(typeof engine?.runRenderLoop!=='function'||typeof engine?.stopRenderLoop!=='function')throw TypeError('InvalidRenderLoopGuardEngine');
 let running=false,closed=false;
 const resume=(frame)=>{if(closed||running)return false;running=true;try{engine.runRenderLoop(frame);}catch(error){running=false;throw error;}return true;};
 const suspend=()=>{if(!running)return false;engine.stopRenderLoop();running=false;return true;};
 return Object.freeze({resume,suspend,dispose(){closed=true;suspend();return !running;},get running(){return running}});
}

/** Compose the deterministic shell view model from a demo-environment report. */
export function buildShellViewModel(report){
 if(!report||report.schema!=='zarc-studio.demo-environment-report/1')throw Error('A demo-environment report is required');
 const trace=Array.isArray(report.trace)?report.trace:[];
 const final=trace.length?trace[trace.length-1]:null;
 return Object.freeze({
  schema:DEMO_SHELL_SCHEMA,
  labels:SHELL_LABELS,
  scenario:report.scenario,
  overall:report.overall,
  seed:report.seed,
  clock:Object.freeze({...report.clock}),
  vehicle:final?Object.freeze({x:final.x,z:final.z,heading:final.heading,speed:final.speed,socPct:final.socPct}):null,
  trace:Object.freeze(trace.map(entry=>Object.freeze({...entry}))),
  stages:Object.freeze((report.stages??[]).map(stage=>Object.freeze({stage:stage.stage,status:stage.status,summary:stage.summary??null}))),
  legs:Object.freeze((report.legs??[]).map(leg=>Object.freeze({id:leg.id,status:leg.status,text:leg.text}))),
  refusals:Object.freeze((report.refusals??[]).map(refusal=>Object.freeze({id:refusal.id,reason:refusal.reason}))),
  runtimeSession:Object.freeze({sessionIds:report.session?{...report.session}:{},runtimeEvidenceClass:'FIXTURE',realInterop:false,acceptance:'NOT RUN'})
 });
}

/**
 * Mount the deterministic demo shell scene graph onto a Babylon engine.
 * `BABYLON` is the admitted UMD global (or the headless NullEngine module in
 * tests); `scene` may be supplied (NullEngine parity) or created here.
 * Returns the scene handle plus deterministic mesh identities. No rendering
 * output is claimed; renderOnce drives the engine deterministically.
 */
export function mountDemoShell(BABYLON,{engine=null,scene=null,viewModel=null}={}){
 if(!BABYLON||typeof BABYLON.Engine!=='function')throw Error('The admitted Babylon 7.54.3 engine surface is required');
 if(!viewModel)throw Error('A shell view model is required');
 const model=viewModel;
 const ownedScene=!scene;
 const targetScene=scene??new BABYLON.Scene(engine??new BABYLON.NullEngine());
 const camera=new BABYLON.FreeCamera('demo-shell-camera',new BABYLON.Vector3(0,12,-18),targetScene);
 camera.setTarget(new BABYLON.Vector3(0,0,0));
 const light=new BABYLON.HemisphericLight('demo-shell-light',new BABYLON.Vector3(0,1,0),targetScene);
 light.intensity=0.9;
 const ground=BABYLON.MeshBuilder.CreateGround('demo-shell-ground',{width:80,height:80},targetScene);
 const vehicle=BABYLON.MeshBuilder.CreateBox('demo-shell-vehicle',{width:4.2,height:1.5,length:1.8},targetScene);
 const pose=model.vehicle;
 if(pose){vehicle.position.set(pose.x,0.75,pose.z);vehicle.rotation.y=pose.heading??0;}
 const sceneHandle=Object.freeze({schema:DEMO_SHELL_SCHEMA,labels:SHELL_LABELS,scene:targetScene,ownsScene:ownedScene,
  camera,light,ground,vehicle,meshNames:Object.freeze(['demo-shell-ground','demo-shell-vehicle']),
  meshCount:targetScene.meshes.length,
  renderOnce(){targetScene.render();return Object.freeze({meshCount:targetScene.meshes.length,activeMeshes:targetScene.getActiveMeshes?targetScene.getActiveMeshes().length:null,labels:SHELL_LABELS});},
  close(){if(ownedScene)targetScene.dispose();else{ground.dispose();vehicle.dispose();camera.dispose();light.dispose();}}});
 return sceneHandle;
}

// Browser bootstrap (served page pattern, mirrors studio/app.mjs): the page
// loads the Babylon UMD build as a same-origin script, then this module fetches
// the deterministic snapshot and mounts the shell. Guarded so Node test runs
// never touch the DOM. Honest fallback labelling when the engine is absent.
if(typeof document!=='undefined'&&typeof window!=='undefined'){
 const boot=async()=>{
  const status=document.getElementById('demo-shell-status');
  const canvas=document.getElementById('demo-shell-canvas');
  const setStatus=text=>{if(status)status.textContent=text;};
  try{
   const response=await fetch('/api/snapshot');
   if(!response.ok)throw Error('snapshot endpoint refused: '+response.status);
   const report=await response.json();
   const viewModel=buildShellViewModel(report);
   if(!globalThis.BABYLON){setStatus('3D unavailable · the admitted Babylon 7.54.3 UMD build did not load; deterministic snapshot shown without pixels (no fallback rendered)');return;}
   const engine=new globalThis.BABYLON.Engine(canvas,true,{doNotHandleContextLost:true});
   const handle=mountDemoShell(globalThis.BABYLON,{engine,viewModel});
   // PRD-290: this engine asks Babylon NOT to handle context loss, and this module is import-free by
   // design, so nothing on it could see a lost WebGL surface — the canvas stayed black forever and the
   // 'context-lost' kind in lab/renderer.mjs had no emitter here. preventDefault() on webglcontextlost
   // is what lets the browser fire webglcontextrestored at all, so the handler states the loss plainly
   // and asks for a reload rather than claiming a repaint Babylon cannot honour (it never rebuilt its
   // GPU resources after opting out).
   const summary='SIMULATED · VIRTUAL-ONLY · acceptance NOT RUN · demo '+report.demo+' overall '+report.overall+' · legs '+viewModel.legs.length+' · seed '+report.seed+' · Babylon 7.54.3 scene graph (no pixel claims)';
   let surfaceLost=false;
   const reportStatus=()=>setStatus(surfaceLost?'WebGL drawing buffer lost · demo paused · '+summary:summary);
   /* S1-019: the loop is owned by createRenderLoopGuard (the import-free twin of the shared
      controller, see above). Before this the 'demo paused' wording below was a lie: the loop kept
      calling renderOnce() into a lost drawing buffer and nothing could stop it. */
   const loop=createRenderLoopGuard(engine);
   canvas?.addEventListener?.('webglcontextlost',event=>{event?.preventDefault?.();surfaceLost=true;loop.suspend();reportStatus();});
   canvas?.addEventListener?.('webglcontextrestored',()=>{surfaceLost=false;loop.suspend();reportStatus();try{handle.renderOnce();}catch{setStatus('WebGL drawing buffer restored · reload this page to rebuild demo geometry');}});
   loop.resume(()=>handle.renderOnce());
   reportStatus();
  }catch(error){setStatus('Demo shell failed to mount: '+String(error));}
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
 else boot();
}