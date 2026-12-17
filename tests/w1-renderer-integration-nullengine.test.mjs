// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W1-RENDER §5/§7: end-to-end renderer integration on Babylon's NullEngine. The renderer must
// construct the real scene graph headlessly, select configurations from real probes, refuse
// unattainable configurations with recorded reasons, and never claim an unsupported feature.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Headless DOM stubs: Babylon's DynamicTexture and the renderer's visibility handling touch
// OffscreenCanvas/document; these stubs keep construction honest without a real browser.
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
const documentStub={hidden:false,visibilityState:'visible',
 addEventListener(){},removeEventListener(){},
 createElement(tag){if(tag==='canvas')return new StubCanvas(1,1);return {style:{},setAttribute(){},addEventListener(){},removeEventListener(){},appendChild(){},classList:{add(){},remove(){},toggle(){}}};}};
globalThis.document=documentStub;
globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {makeRenderer,VEHICLE_VIEWS}=await import('../lab/renderer.mjs');
const {CONFIGURATION_IDS}=await import('../lab/render-config.mjs');

const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});

const snapshot=()=>({kind:'EV',
 ecus:[{id:'front',xyz:[0,.9,1.6],enabled:true,cpu:60},{id:'rear',xyz:[0,.9,-1.6],enabled:true,cpu:40},
  {id:'body',xyz:[0,1.1,0],enabled:true,cpu:80},{id:'power',xyz:[1,.8,.4],enabled:false,cpu:20},{id:'hpc',xyz:[-1,.8,-.4],enabled:true,cpu:50}],
 links:[{from:'front',to:'body',kind:'can'},{from:'rear',to:'body',kind:'can'},{from:'power',to:'body',kind:'power'},{from:'hpc',to:'power',kind:'can'}],
 services:[{id:'svc-a',ecu:'front',requires:[]},{id:'svc-b',ecu:'rear',requires:['svc-a']}]});

// Every renderer is disposed in a finally block: a failed assertion must never leave a live
// render loop keeping the headless test process alive.
const withRenderer=async fn=>{
 const stats=[];
 const renderer=await makeRenderer(canvasStub(),()=>{},payload=>stats.push(payload),
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine()});
 try{return await fn(renderer,stats);}finally{renderer.dispose();}
};

test('renderer constructs headlessly and honestly auto-selects software-minimum on WebGL1',()=>withRenderer((renderer,stats)=>{
 assert.equal(renderer.backend,'WebGL','NullEngine reports WebGL1');
 const info=renderer.stats();
 assert.equal(info.configuration.configuration,'software-minimum');
 assert.equal(info.configuration.requestedAvailable,true);
 assert.equal(info.capabilityClassification,'RUNTIME_PROBES_WITH_ADVISORY_LOCAL_HINTS');
 assert.equal(info.engineFeatureSupport.engineVersion,'7.54.3');
 assert.equal(info.engineFeatureSupport.rayTracing.inEngine,false);
 assert.equal(info.hardwareGpuQualification,'NOT ASSERTED');
 // Honest stats payload carries the selected configuration.
 renderer.sync(snapshot(),'front');
 assert.ok(stats.length>=1);
 const last=stats.at(-1);
 assert.equal(last.configuration,'software-minimum');
 assert.ok(last.triangles>0,'authored vehicle geometry is present');
}));

test('photorealistic view renders and every §7 engineering view is available',()=>withRenderer(renderer=>{
 for(const v of ['photorealistic','wireframe','solid','transparent','exploded','isolated','xray'])
  assert.ok(VEHICLE_VIEWS.includes(v),'§7 view '+v);
 renderer.sync(snapshot(),'front');
 renderer.setView('photorealistic');
 renderer.setView('wireframe');
 assert.throws(()=>renderer.setView('nope'),/Unknown view/);
}));

test('unattainable and WebGL2-gated configurations are refused with recorded reasons',()=>withRenderer(renderer=>{
 const ultra=renderer.setConfiguration('ultra-photorealistic');
 assert.equal(ultra.configuration,'software-minimum','software fallback, never a false claim');
 assert.equal(ultra.requestedAvailable,false);
 assert.equal(ultra.fallbackFrom,'ultra-photorealistic');
 assert.match(ultra.reasons.join(' '),/requires hardware WebGL2 and was not selected/);
 const rt=renderer.setConfiguration('hardware-raytracing');
 assert.equal(rt.configuration,'software-minimum');
 assert.equal(rt.requestedAvailable,false);
 assert.match(rt.reasons.join(' '),/hardware-raytracing requires hardware WebGL2/);
 const cinematic=renderer.setConfiguration('offline-cinematic');
 assert.equal(cinematic.configuration,'software-minimum');
 assert.equal(cinematic.requestedAvailable,false);
 assert.throws(()=>renderer.setConfiguration('nope'),/Unknown rendering configuration/);
 // The definition list itself is complete for all seven mission configurations.
 for(const id of CONFIGURATION_IDS){
  const result=renderer.setConfiguration(id);
  assert.equal(result.configuration,'software-minimum','every request degrades honestly on WebGL1');
 }
}));

test('quality-select aliases route onto named configurations with honest fallbacks',()=>withRenderer(renderer=>{
 renderer.quality('software');
 assert.equal(renderer.stats().configuration.configuration,'software-minimum');
 assert.equal(renderer.stats().mode,'software');
 renderer.quality('cinematic');
 assert.equal(renderer.stats().configuration.configuration,'software-minimum');
 assert.equal(renderer.stats().configuration.requestedAvailable,false);
 renderer.quality('high');
 assert.equal(renderer.stats().configuration.configuration,'software-minimum');
 assert.equal(renderer.stats().configuration.requestedAvailable,false);
 assert.match(renderer.stats().configuration.reasons.join(' '),/high-quality requires hardware WebGL2/);
 renderer.quality('auto');
 assert.equal(renderer.stats().configuration.configuration,'software-minimum');
}));

test('feature status never claims ray tracing, motion blur, SSR, GI or path tracing',()=>withRenderer(renderer=>{
 renderer.sync(snapshot(),'front');
 const features=renderer.stats().configuration.features;
 assert.equal(features.rayTracing.operational,false);
 assert.match(features.rayTracing.reason,/never reported operational/);
 assert.equal(features.pathTracing.operational,false);
 assert.equal(features.globalIllumination.operational,false);
 assert.equal(features.motionBlur.operational,false);
 assert.match(features.motionBlur.reason,/no motion blur/);
 assert.equal(features.screenSpaceReflections.operational,false);
 assert.match(features.screenSpaceReflections.reason,/NullEngine fails/);
 assert.match(features.screenSpaceReflections.reason,/browser runtime verification pending/);
 assert.equal(features.sceneFog.operational,false);
 assert.equal(features.volumetricFog.operational,false);
 // Software-minimum configuration: sky/particles/probe-dependent features stay off, decals on.
 assert.equal(features.sky.operational,false);
 assert.equal(features.particleRendering.operational,false);
 assert.equal(features.realTimeReflections.operational,false);
 assert.equal(features.cascadedShadowMaps.operational,false);
 assert.equal(features.depthOfField.operational,false);
 assert.equal(features.volumetricLightScattering.operational,false);
 assert.equal(features.decals.operational,true,'decal contact occlusion is part of software-minimum');
 assert.equal(features.gpuInstancing.operational,false,'NullEngine caps reject instanced arrays; merge fallback');
 assert.equal(features.gpuInstancing.fallback,'CPU merge batching');
 assert.equal(features.automotivePaint.mode,'standard');
 assert.equal(features.parallaxMapping.operational,true,'authored bump roles carry engine-native parallax mapping');
 assert.match(features.parallaxMapping.note,/occlusion parallax not enabled/);
}));

test('configuration API validates ids and refuses calls after disposal',async()=>{
 const stats=[];
 const renderer=await makeRenderer(canvasStub(),()=>{},payload=>stats.push(payload),
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine()});
 const state=renderer.configuration();
 assert.equal(state.configuration,'software-minimum');
 assert.ok(state.features,'configuration() carries honest feature status');
 renderer.dispose();
 assert.throws(()=>renderer.setConfiguration('low'),/Renderer disposed/);
 assert.throws(()=>renderer.indicateObserved({}),/Renderer disposed/);
});

test('sync drives topology, exploded and isolation views without errors',()=>withRenderer(renderer=>{
 renderer.sync(snapshot(),'front');
 renderer.setView('exploded');
 renderer.setComponent('',true);
 const inventory=renderer.geometryInventory();
 assert.ok(inventory.length>0,'authored vehicle inventory is exposed for component isolation');
 const first=inventory[0].id;
 renderer.setComponent(first,true);
 const selection=renderer.componentSelection();
 assert.equal(selection.id,first);
 assert.equal(selection.isolated,true);
 renderer.setComponent('',false);
 renderer.setView('xray');
 renderer.setFlows(true);
 renderer.setProjection('orthographic');
 renderer.setProjection('perspective');
 renderer.sync(snapshot(),'front');
}));