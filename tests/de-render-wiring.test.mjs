// W2-CLOSURE §5/§46 renderer wiring on Babylon's NullEngine: parallax/multi-lobe paint state,
// fog/motion-blur/SSR honest gating, the generalized instancing plan surface, the GPU memory
// budget reference model, the resource-release plan and the GPU usage probe. Every assertion
// pins honest non-operational behaviour where the headless runtime cannot support a feature.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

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
 assert.match(before.screenSpaceReflections.reason,/unwired/);
 const mb=renderer.setMotionBlur(true);
 assert.equal(mb.operational,false,'NullEngine reports webGLVersion 1: object-based motion blur needs MRT/WebGL2');
 assert.match(mb.state,/requires a verified WebGL2 runtime/);
 const ssr=renderer.setScreenSpaceReflections(true);
 assert.equal(ssr.operational,false);
 assert.match(ssr.state,/unwired/);
 // Toggling off returns to the off state without throwing.
 assert.equal(renderer.setMotionBlur(false).operational,false);
 assert.equal(renderer.setScreenSpaceReflections(false).operational,false);
}));

test('volumetric fog and parallax report real state under software-minimum',()=>withRenderer(renderer=>{
 const features=renderer.configuration().features;
 // software-minimum: no scattering stack, so the fog rig is not built.
 assert.equal(features.volumetricFog.operational,false);
 assert.equal(features.volumetricFog.state,'off');
 // standard paint tier: parallax is configured but disabled.
 assert.equal(features.parallaxMapping.operational,false);
 assert.equal(features.parallaxMapping.state.enabled,false);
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