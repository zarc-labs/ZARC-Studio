// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE §5/§46 renderer wiring on Babylon's NullEngine: parallax/multi-lobe paint state,
// fog/motion-blur/SSR honest gating, the generalized instancing plan surface, the GPU memory
// budget reference model, the resource-release plan and the GPU usage probe. Every assertion
// pins honest non-operational behaviour where the headless runtime cannot support a feature.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

class StubContext{
 constructor(){this.canvas=null;this.fillStyle='';this.strokeStyle='';this.globalAlpha=1;this.globalCompositeOperation='source-over';
  this.font='';this.textAlign='start';this.textBaseline='alphabetic';this.lineWidth=1;this.filter='none';}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createPattern(){return null;}
 createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}
 getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}
 putImageData(){}
 clearRect(){}fillRect(){}strokeRect(){}beginPath(){}closePath(){}moveTo(){}lineTo(){}arc(){}ellipse(){}
 rect(){}fill(){}stroke(){}clip(){}save(){}restore(){}translate(){}rotate(){}scale(){}transform(){}setTransform(){}
 resetTransform(){}drawImage(){}fillText(){}strokeText(){}quadraticCurveTo(){}bezierCurveTo(){}measureText(){return {width:0};}
}
class StubCanvas{
 constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}
 getContext(){return this._ctx;}
}
globalThis.OffscreenCanvas=StubCanvas;
const documentStub={hidden:false,visibilityState:'visible',addEventListener(){},removeEventListener(){},
 createElement(tag){if(tag==='canvas')return new StubCanvas(1,1);return {style:{},setAttribute(){},addEventListener(){},removeEventListener(){},appendChild(){},classList:{add(){},remove(){},toggle(){}}};}};
globalThis.document=documentStub;
globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {makeRenderer}=await import('../lab/renderer.mjs');
const {RESOURCE_RELEASE_ORDER}=await import('../lab/w2-perf-resources.mjs');
const {MATERIAL_FAMILY_IDS:W2_FAMILY_IDS,MATERIAL_FAMILY_PROFILES:W2_FAMILY_PROFILES}=await import('../lab/w2-render-material-families.mjs');

const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});

const withRenderer=async fn=>{
 const renderer=await makeRenderer(canvasStub(),()=>{},()=>{},
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine()});
 try{return await fn(renderer);}finally{renderer.dispose();}
};

test('stats carry the simulated GPU budget model, release plan and usage probe',()=>withRenderer(renderer=>{
 const stats=renderer.stats();
 assert.ok(stats.gpuMemoryBudget,'the GPU budget reference model is reported');
 assert.match(stats.gpuMemoryBudget.model,/SIMULATED REFERENCE MODEL/);
 assert.equal(stats.gpuMemoryBudget.hardwareGpuQualification,'NOT ASSERTED');
 assert.ok(stats.resourceReleasePlan,'the release plan is reported');
 for(const kind of stats.resourceReleasePlan.order)assert.ok(RESOURCE_RELEASE_ORDER.includes(kind));
 assert.ok(stats.gpuUsageProbe,'the GPU usage probe is reported');
 assert.equal(stats.gpuUsageProbe.hardwareGpuQualification,'NOT ASSERTED');
 assert.ok(['none','engine-instrumentation','EXT_disjoint_timer_query','EXT_disjoint_timer_query_webgl2'].includes(stats.gpuUsageProbe.mode));
}));

test('motion blur and SSR toggles refuse honestly on a non-WebGL2 runtime',()=>withRenderer(renderer=>{
 const before=renderer.configuration().features;
 assert.equal(before.motionBlur.operational,false);
 assert.match(before.motionBlur.reason,/no motion blur/);
 assert.equal(before.screenSpaceReflections.operational,false);
 assert.match(before.screenSpaceReflections.reason,/wired via setScreenSpaceReflections with validated gating and a WebGL2 MRT probe NullEngine fails/);
 // R1 rig stack: requesting a rig the runtime cannot support throws carrying the honest status
 // (the w2 parallel toggle-return duplicate was dropped; there is one honest source per feature).
 assert.throws(()=>renderer.setMotionBlur({}),/Motion blur unavailable: unavailable/);
 assert.throws(()=>renderer.setScreenSpaceReflections({}),/Screen-space reflections unavailable: unavailable/);
 assert.equal(renderer.configuration().features.motionBlur.operational,false);
 assert.equal(renderer.configuration().features.screenSpaceReflections.operational,false);
 // Toggling off with no built rig is a clean no-op returning null.
 assert.equal(renderer.setMotionBlur(null),null);
 assert.equal(renderer.setScreenSpaceReflections(null),null);
 assert.equal(renderer.configuration().features.motionBlur.operational,false);
 assert.equal(renderer.configuration().features.screenSpaceReflections.operational,false);
}));

test('volumetric fog and parallax report real state under software-minimum',()=>withRenderer(renderer=>{
 const features=renderer.configuration().features;
 // software-minimum: no scattering stack, and height fog exists only as an explicit
 // setHeightFog toggle, so no fog rig is present at rest.
 assert.equal(features.volumetricFog.operational,false);
 assert.equal(features.volumetricFog.evidence,'none');
 assert.match(features.volumetricFog.note,/height-band fog/);
 // standard paint tier: parallax is reported against authored normal textures; nothing enables
 // useParallax under software-minimum.
 assert.equal(features.parallaxMapping.operational,false);
 assert.equal(features.parallaxMapping.evidence,'pbr-parallax-mapping-against-authored-normal-texture');
 assert.equal(features.cascadedShadowMaps.operational,false);
 assert.equal(features.cascadedShadowMaps.engineManaged,false);
 assert.equal(features.automotivePaint.multiLobe,null,'standard paint carries no multi-lobe configuration');
 assert.equal(renderer.stats().instancingPlan,null,'merge-tier configurations do not build an instancing plan');
}));

test('ultra configuration falls back on WebGL1 and keeps every ceiling honest',()=>withRenderer(renderer=>{
 const state=renderer.setConfiguration('ultra-photorealistic');
 assert.equal(state.configuration,'software-minimum','ultra requires WebGL2 and must fall back');
 assert.ok(state.reasons.join(' ').length>0);
 const features=renderer.configuration().features;
 assert.equal(features.motionBlur.operational,false);
 assert.equal(features.volumetricFog.operational,false);
 assert.equal(features.parallaxMapping.operational,false);
 assert.equal(features.cascadedShadowMaps.operational,false);
}));
// S38-15: DPR-adaptive hardware scaling on the real renderer graph (NullEngine).
// globalThis.devicePixelRatio is scoped to this test and restored afterwards; the
// headless default (absent DPR) must keep the historical scaling of 1.
test('the renderer derives its hardware scaling from a bounded device pixel ratio',async()=>{
 const previous=globalThis.devicePixelRatio;
 try{
  // Baseline without any DPR exposure (headless/Node behaviour, unchanged).
  delete globalThis.devicePixelRatio;
  let baseline;
  await withRenderer(renderer=>{baseline=renderer.stats().scaling;});
  // DPR 2 halves the effective hardware scaling level against the same tier.
  globalThis.devicePixelRatio=2;
  await withRenderer(renderer=>{
   assert.equal(renderer.stats().scaling,baseline/2,'DPR 2 halves the hardware scaling level');
  });
  // A DPR above the cap of 2 clamps to the same halved level (not beyond it).
  globalThis.devicePixelRatio=10;
  await withRenderer(renderer=>{
   assert.equal(renderer.stats().scaling,baseline/2,'DPR above the cap of 2 clamps to the cap');
  });
 }finally{
  if(previous===undefined)delete globalThis.devicePixelRatio;else globalThis.devicePixelRatio=previous;
 }
});

// S46-08: the declared-occluder cell visibility solver wired into live viewport culling.
// Off by default (the estimate is coarse; browser read-back evidence is the remaining gate);
// when enabled it hides exactly the groups the solver declares fully occluded.
test('cell visibility culling wires into the live viewport and stays honest by default',()=>withRenderer(renderer=>{
 // Default off: no solve, nothing hidden. The authored build is created through the
 // public sync surface (the same path the studio app uses) before any culling assertion.
 // The snapshot carries the same shape the studio app syncs (services present, cpu caps).
 renderer.sync({kind:'EV',ecus:[{id:'ecu-1',xyz:[0,0,0],enabled:true,cpu:60}],links:[],services:[]},'ecu-1');
 assert.equal(renderer.viewportCulling(),null);
 assert.equal(renderer.stats().viewportCulling,null);
 const inventory=renderer.geometryInventory();
 assert.ok(inventory.length>0,'the authored studio build exposes parts');
 assert.ok(inventory.every(p=>p.visible!==false),'nothing is hidden before culling is enabled');
 assert.equal(renderer.setOcclusionCulling(true),true);
 const state=renderer.viewportCulling();
 assert.ok(state,'enabling the pass produces a solve');
 assert.equal(state.enabled,true);
 assert.match(state.basis,/not a hardware occlusion query/);
 assert.equal(state.hardwareGpuQualification,'NOT ASSERTED');
 assert.ok(state.groups.length>0);
 assert.deepEqual(renderer.stats().viewportCulling.groups,state.groups,'stats report the same solve');
 // Hidden groups hide exactly their parts; visible groups keep their parts visible.
 const after=renderer.geometryInventory();
 const hiddenGroups=new Set(state.groups.filter(g=>g.hidden).map(g=>g.group));
 for(const part of after){
  if(hiddenGroups.has(part.group))assert.equal(part.visible,false,'occluded group parts are hidden');
  else assert.equal(part.visible,true,'unoccluded group parts stay visible');
 }
 for(const group of state.groups){
  const members=after.filter(p=>p.group===group.group);
  assert.equal(group.cells,members.length,'every group cell is a part of that group');
  assert.ok(group.visibleCells>=0&&group.visibleCells<=group.cells);
 }
 // Disabling restores full visibility and clears the state.
 assert.equal(renderer.setOcclusionCulling(false),false);
 assert.equal(renderer.viewportCulling(),null);
 assert.ok(renderer.geometryInventory().every(p=>p.visible!==false));
}));

// S05-34: the w2 material family profiles are consumed by the live authored material
// construction. Only authored scalar coefficients are applied; the record states exactly
// which fields were honoured and that pixel realism needs a verified browser runtime.
test('authored material roles consume the S05-34 material family profiles',()=>withRenderer(renderer=>{
 renderer.sync({kind:'EV',ecus:[{id:'ecu-1',xyz:[0,0,0],enabled:true,cpu:60}],links:[],services:[]},'ecu-1');
 // Unknown roles and families are refused honestly before any state changes.
 assert.throws(()=>renderer.setMaterialFamily('no-such-role','rubber'),/Unknown authored material role/);
 assert.throws(()=>renderer.setMaterialFamily('rubber','suede'),/Unknown material family/);
 assert.deepEqual(renderer.materialFamilies().configured,{});
 const record=renderer.setMaterialFamily('interior','fabric');
 const profile=W2_FAMILY_PROFILES.fabric;
 assert.equal(record.role,'interior');
 assert.equal(record.family,'fabric');
 assert.equal(record.metallic,profile.metallic);
 assert.equal(record.roughness,profile.roughness);
 assert.deepEqual(record.albedo,profile.albedoColor);
 assert.deepEqual(record.applied,['albedo','metallic','roughness','clearCoat','sheen']);
 assert.deepEqual(record.lobeFieldsDeferred,[]);
 assert.match(record.basis,/not measured material data/);
 // The stats surface reports the same configured state, with the available family ids.
 const stats=renderer.stats();
 assert.equal(stats.materialFamilies.configured.interior,'fabric');
 assert.deepEqual(stats.materialFamilies.available,[...W2_FAMILY_IDS]);
 // A second role consumes a different family; clearing one role restores its coefficients.
 const leather=renderer.setMaterialFamily('trim','leather');
 assert.equal(leather.family,'leather');
 assert.equal(renderer.materialFamilies().configured.trim,'leather');
 assert.equal(renderer.setMaterialFamily('interior',null),null);
 assert.equal(renderer.setMaterialFamily('interior',null),null,'clearing an unset role is a clean no-op');
 assert.deepEqual(renderer.materialFamilies().configured,{trim:'leather'});
}));

// S46-12: the bounded texture-streaming reference plan is wired into the asset import
// path. The plan is a declared-geometry LRU reference model over the admitted bindings;
// the import itself stays eager and the plan never claims upload streaming.
test('asset import reports the bounded texture-streaming reference plan',async()=>{
 const bytes=new Uint8Array(readFileSync(new URL('../examples/lab-asset.glb',import.meta.url)));
 await withRenderer(renderer=>{
  assert.equal(renderer.stats().textureStreamingPlan,null,'no plan before any asset import');
  const file={name:'lab-asset.glb',size:bytes.byteLength,
   arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
  return renderer.loadAsset(file).then(()=>{
   const plan=renderer.stats().textureStreamingPlan;
   assert.ok(plan,'the imported asset reports a streaming plan');
   assert.ok(plan.capacity>=1);
   assert.equal(plan.budgetBytes,64*1024*1024);
   assert.ok(plan.loaded.length>=1,'the admitted fixture carries at least one texture binding');
   assert.ok(plan.loaded.every(id=>Object.hasOwn(plan.footprints,id)));
   assert.equal(plan.stats.resident,plan.loaded.length);
   assert.equal(plan.stats.evictions,0,'the fixture fits the reference budget; no eviction is claimed');
   assert.match(plan.note,/never claims upload streaming itself/);
  });
 });
});
