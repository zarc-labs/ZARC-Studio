// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// R1 closure (mission S05-16): bounded height fog + noise post-process kernel and native engine
// scene fog. The kernel is honest about its approximation ceiling (height band + value noise, not
// raymarched volumetrics); native fog is pure engine state with full read-back on NullEngine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Headless DOM stubs (Babylon DynamicTexture / renderer visibility handling touch OffscreenCanvas).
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
const {FOG_SHADERS,registerHeightFogShaders,validateHeightFogConfiguration,createHeightFogPostProcess,applyNativeSceneFog}=await import('../lab/render-features.mjs');

test('height fog fragment shader is registered and states its approximation ceiling',()=>{
 delete B.Effect.ShadersStore.zarcHeightFogFragmentShader;
 assert.deepEqual([...registerHeightFogShaders(B)],['zarcHeightFog']);
 assert.equal(B.Effect.ShadersStore.zarcHeightFogFragmentShader,FOG_SHADERS.fragment);
 assert.match(FOG_SHADERS.fragment,/not raymarched volumetrics/);
 assert.match(FOG_SHADERS.fragment,/uniform float fogDensity;/);
 assert.match(FOG_SHADERS.fragment,/float zarcNoise/);
 assert.match(FOG_SHADERS.fragment,/exp\(-height\*heightFallOff\*4\.0\)/);
 assert.throws(()=>registerHeightFogShaders(null),/Babylon shader store unavailable/);
});

test('height fog configuration validates every coefficient bound and records the ceiling',()=>{
 const defaults=validateHeightFogConfiguration();
 assert.deepEqual(defaults.color,[.62,.7,.82]);
 assert.equal(defaults.density,.35);
 assert.equal(defaults.heightFallOff,1.2);
 assert.equal(defaults.noiseScale,6);
 assert.equal(defaults.noiseAmount,.45);
 assert.match(defaults.note,/not a raymarched volumetric integration/);
 assert.throws(()=>validateHeightFogConfiguration(null),/Invalid fog configuration/);
 assert.throws(()=>validateHeightFogConfiguration([]),/Invalid fog configuration/);
 assert.throws(()=>validateHeightFogConfiguration({color:[0,0,2]}),/Invalid fog colour/);
 assert.throws(()=>validateHeightFogConfiguration({density:-0.1}),/Invalid fog density/);
 assert.throws(()=>validateHeightFogConfiguration({density:1.5}),/Invalid fog density/);
 assert.throws(()=>validateHeightFogConfiguration({heightFallOff:11}),/Invalid height fall-off/);
 assert.throws(()=>validateHeightFogConfiguration({noiseScale:.5}),/Invalid noise scale/);
 assert.throws(()=>validateHeightFogConfiguration({noiseAmount:NaN}),/Invalid noise amount/);
 const custom=validateHeightFogConfiguration({density:.8,heightFallOff:3,noiseScale:32,noiseAmount:.2,color:[.5,.5,.5]});
 assert.equal(custom.density,.8);
 assert.equal(custom.heightFallOff,3);
 assert.throws(()=>{custom.density=0.1;},TypeError,'validated record is frozen');
});

test('height fog post-process constructs headlessly with bound uniforms and safe dispose',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const camera=new B.FreeCamera('fog cam',new B.Vector3(0,2,-8),scene);
 const rig=createHeightFogPostProcess(B,camera,{density:.7});
 assert.ok(rig.postProcess instanceof B.PostProcess);
 assert.equal(rig.configuration.density,.7);
 const capture=()=>{const seen={};rig.postProcess.onApplyObservable.notifyObservers({setColor3(){},setFloat:(name,value)=>{seen[name]=value;}});return seen;};
 assert.equal(capture().fogDensity,.7);
 rig.setDensity(.25);
 assert.equal(rig.density(),.25);
 assert.equal(capture().fogDensity,.25,'setDensity is read back through the onApply binding');
 assert.equal(capture().noiseScale,6);
 assert.equal(capture().heightFallOff,1.2);
 rig.setDensity(.9);
 assert.throws(()=>rig.setDensity(2),/Invalid fog density/);
 assert.throws(()=>rig.setDensity(-1),/Invalid fog density/);
 rig.dispose();
 rig.dispose(); // double dispose is safe
 scene.render();
 assert.throws(()=>createHeightFogPostProcess(B,null),/Camera is required/);
});

test('native scene fog applies exponential, linear and off modes with read-back',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const exp=applyNativeSceneFog(B,scene,{mode:'exponential',density:.08});
 assert.equal(exp.enabled,true);
 assert.equal(scene.fogMode,B.Scene.FOGMODE_EXP2,'engine read-back matches the record');
 assert.equal(scene.fogDensity,.08);
 assert.ok(scene.fogColor instanceof B.Color3);
 const lin=applyNativeSceneFog(B,scene,{mode:'linear',start:5,end:60});
 assert.equal(scene.fogMode,B.Scene.FOGMODE_LINEAR);
 assert.equal(scene.fogStart,5);
 assert.equal(scene.fogEnd,60);
 const off=applyNativeSceneFog(B,scene,{mode:'off'});
 assert.equal(off.enabled,false);
 assert.equal(scene.fogMode,B.Scene.FOGMODE_NONE);
 // Defaults: exponential with density .04.
 const def=applyNativeSceneFog(B,scene,{});
 assert.equal(def.mode,'exponential');
 assert.equal(scene.fogDensity,.04);
 // Refusals with honest reasons.
 assert.throws(()=>applyNativeSceneFog(B,scene,{mode:'volumetric'}),/Unknown fog mode/);
 assert.throws(()=>applyNativeSceneFog(B,scene,{density:3}),/Invalid fog density/);
 assert.throws(()=>applyNativeSceneFog(B,null),/Scene is required/);
 assert.throws(()=>applyNativeSceneFog(B,scene,{mode:'linear',start:10,end:5}),/Invalid fog end/);
 assert.throws(()=>applyNativeSceneFog(B,scene,{mode:'linear',color:[1,2,3]}),/Invalid fog colour/);
});

// --- renderer wiring: the shipped renderer exposes the fog kernels through its public API ---
const {makeRenderer}=await import('../lab/renderer.mjs');
const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});
const withRenderer=async fn=>{
 const renderer=await makeRenderer(canvasStub(),()=>{},()=>{},
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine()});
 try{return await fn(renderer);}finally{renderer.dispose();}
};

test('renderer wires scene fog and height fog through its public API with honest feature status',()=>withRenderer(renderer=>{
 const before=renderer.configuration().features.sceneFog;
 assert.equal(before.operational,false);
 assert.equal(before.evidence,'none');
 const state=renderer.setSceneFog({mode:'exponential',density:.06});
 assert.equal(state.enabled,true);
 const features=renderer.configuration().features;
 assert.equal(features.sceneFog.operational,true);
 assert.equal(features.sceneFog.evidence,'exponential');
 const fog=renderer.setHeightFog({density:.55});
 assert.equal(fog.configuration.density,.55);
 const fogged=renderer.configuration().features.volumetricFog;
 assert.equal(fogged.operational,true);
 assert.equal(fogged.evidence,'height-fog-noise-post-process');
 assert.match(fogged.note,/not a raymarched volumetric integration/);
 renderer.setHeightFog(null);
 renderer.setSceneFog({mode:'off'});
 const cleared=renderer.configuration().features;
 assert.equal(cleared.volumetricFog.operational,false);
 assert.equal(cleared.sceneFog.operational,false);
 assert.equal(cleared.sceneFog.evidence,'off');
}));

test('renderer refuses motion blur and SSR headlessly with the honest engine reason',()=>withRenderer(renderer=>{
 assert.equal(renderer.configuration().features.motionBlur.operational,false);
 assert.throws(()=>renderer.setMotionBlur({}),/Motion blur unavailable: unavailable/,
  'NullEngine construction refusal surfaces through the renderer, never faked');
 assert.equal(renderer.configuration().features.motionBlur.operational,false);
 assert.throws(()=>renderer.setScreenSpaceReflections({}),/Screen-space reflections unavailable: unavailable/);
 assert.equal(renderer.configuration().features.screenSpaceReflections.operational,false);
}));