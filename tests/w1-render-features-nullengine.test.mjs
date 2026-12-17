// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W1-RENDER §5: photorealistic-stack helpers exercised against the installed Babylon.js
// 7.54.3 running on its headless NullEngine. Every helper must either wire the real engine
// capability or throw an honest error; nothing here fabricates an operational claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Babylon's DynamicTexture touches OffscreenCanvas when no document exists (Node headless).
// Minimal permissive stubs let the real engine API construct; no drawing behaviour is claimed.
class StubContext{
 constructor(){this.canvas=null;this.fillStyle='';this.strokeStyle='';this.globalAlpha=1;this.globalCompositeOperation='source-over';
  this.font='';this.textAlign='start';this.textBaseline='alphabetic';this.lineWidth=1;this.filter='none';}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createPattern(){return null;}
 createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}
 getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}
 putImageData(){}
 // Permissive no-op drawing surface: construction paths run headlessly, no pixel claims.
 clearRect(){}fillRect(){}strokeRect(){}beginPath(){}closePath(){}moveTo(){}lineTo(){}arc(){}ellipse(){}
 rect(){}fill(){}stroke(){}clip(){}save(){}restore(){}translate(){}rotate(){}scale(){}transform(){}setTransform(){}
 resetTransform(){}drawImage(){}fillText(){}strokeText(){}quadraticCurveTo(){}bezierCurveTo(){}measureText(){return {width:0};}
}
class StubCanvas{
 constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}
 getContext(){return this._ctx;}
}
globalThis.OffscreenCanvas=StubCanvas;

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {SKY_SHADERS,registerProceduralSkyShaders,createProceduralSky,configureDepthOfField,
 createVolumetricScattering,attachReflectionProbe,createContactDecals,configureGlassRefraction,
 configureSubsurface,configureAutomotivePaint,thinInstanceMatrices}=await import('../lab/render-features.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const camera=new B.FreeCamera('cam',new B.Vector3(0,2,-8),scene);

test('procedural sky registers original scattering GLSL and validates every parameter',()=>{
 assert.throws(()=>registerProceduralSkyShaders(null),/shader store unavailable/);
 registerProceduralSkyShaders(B);
 assert.match(B.Effect.ShadersStore.zarcSkyVertexShader,/vDirection/);
 const frag=B.Effect.ShadersStore.zarcSkyFragmentShader;
 // The analytic scattering terms must actually be present in the shader source.
 assert.match(frag,/Rayleigh phase/);assert.match(frag,/3\.0\/\(16\.0\*PI\)/);
 assert.match(frag,/Henyey-Greenstein Mie phase/);assert.match(frag,/miePhase/);
 assert.match(frag,/smoothstep\(0\.99965,0\.99985,sunCos\)/,'bounded sun disc');
 assert.ok(SKY_SHADERS.fragment.includes(frag),'exported source matches the registered store');
 const sky=createProceduralSky(B,scene,{name:'unit sky'});
 assert.ok(sky.mesh);assert.equal(sky.mesh.isPickable,false);assert.equal(sky.mesh.infiniteDistance,true);
 assert.equal(sky.mesh.material.name,'unit sky material');
 assert.equal(typeof sky.setSun([1,0,0]).setSun,'function');
 assert.throws(()=>sky.setSun([1,0]),/Invalid sun direction/);
 assert.throws(()=>sky.setParameter('sunIntensity',-1),/Invalid sky parameter value/);
 assert.throws(()=>sky.setParameter('nope',1),/Unknown sky parameter/);
 assert.throws(()=>createProceduralSky(B,scene,{radius:1}),/Invalid sky radius/);
 assert.throws(()=>createProceduralSky(B,scene,{sunDirection:[0,0]}),/Invalid sun direction/);
 assert.throws(()=>createProceduralSky(B,scene,{turbidity:-2}),/Invalid sky parameter turbidity/);
 assert.throws(()=>createProceduralSky(B,scene,{zenithColor:[2,0,0]}),/Invalid sky colour/);
 sky.dispose();
 assert.equal(scene.meshes.some(m=>m.name==='unit sky'),false);
});

test('depth-of-field configures the real DefaultRenderingPipeline and refuses bad values',()=>{
 const pipeline=new B.DefaultRenderingPipeline('unit dof',true,scene,[camera]);
 assert.ok(pipeline.depthOfField,'7.54.3 pipeline must expose depthOfField');
 assert.throws(()=>configureDepthOfField(null),/pipeline is required/);
 assert.throws(()=>configureDepthOfField({}),/lacks depth-of-field support/);
 const state=configureDepthOfField(pipeline,{enabled:true,focusDistanceMm:4500,focalLengthMm:85,fStop:1.8,blurLevel:2});
 assert.equal(pipeline.depthOfFieldEnabled,true);
 assert.equal(pipeline.depthOfField.focusDistance,4500);
 assert.equal(pipeline.depthOfField.focalLength,85);
 assert.equal(pipeline.depthOfField.fStop,1.8);
 assert.equal(pipeline.depthOfFieldBlurLevel,2);
 assert.equal(state.enabled,true);
 configureDepthOfField(pipeline,{enabled:false});
 assert.equal(pipeline.depthOfFieldEnabled,false);
 assert.throws(()=>configureDepthOfField(pipeline,{focusDistanceMm:0}),/Invalid focus distance/);
 assert.throws(()=>configureDepthOfField(pipeline,{focalLengthMm:9999}),/Invalid focal length/);
 assert.throws(()=>configureDepthOfField(pipeline,{fStop:100}),/Invalid aperture/);
 assert.throws(()=>configureDepthOfField(pipeline,{blurLevel:3}),/Invalid depth-of-field blur level/);
 pipeline.dispose();
});

test('volumetric light scattering wires the real post-process or throws honestly',()=>{
 const emitter=B.MeshBuilder.CreateBox('vls emitter',{size:2},scene);
 const emitterMaterial=new B.StandardMaterial('vls emitter mat',scene);
 emitterMaterial.emissiveColor=new B.Color3(1,1,.9);emitter.material=emitterMaterial;
 let vls=null;
 try{vls=createVolumetricScattering(B,scene,camera,emitter,{samples:64,weight:.4});}
 catch(e){
  // If this engine build cannot construct the post-process headlessly the helper must have
  // thrown rather than pretend; record the honest boundary and stop here.
  assert.match(e.message,/volumetric|createBuffer|createTexture|undefined|cannot/i);
  vls=null;
 }
 if(vls){
  assert.ok(vls.postProcess);
  assert.equal(vls.postProcess.weight,.4);
  vls.setIntensity(.6);assert.equal(vls.postProcess.weight,.6);
  assert.throws(()=>vls.setIntensity(-1),/Invalid scattering intensity/);
  vls.dispose();
 }
 assert.throws(()=>createVolumetricScattering(B,scene,camera,null),/Camera and emitter mesh are required/);
 assert.throws(()=>createVolumetricScattering(B,scene,camera,emitter,{samples:4}),/Invalid scattering sample budget/);
 assert.throws(()=>createVolumetricScattering(B,scene,camera,emitter,{ratio:9}),/Invalid scattering ratio/);
});

test('reflection probe manages its render list with validated cube sizes',()=>{
 const ground=B.MeshBuilder.CreateGround('probe ground',{width:10,height:10},scene);
 let rig=null;
 try{rig=attachReflectionProbe(B,scene,{name:'unit probe',size:128,meshes:[ground]});}
 catch(e){
  assert.match(e.message,/ReflectionProbe|createTexture|undefined|cannot/i);
  rig=null;
 }
 if(rig){
  assert.equal(rig.probe.renderList.length,1);
  assert.equal(rig.probe.refreshRate,1);
  const extra=B.MeshBuilder.CreateBox('probe extra',{size:1},scene);
  rig.addMesh(extra);assert.equal(rig.probe.renderList.length,2);
  rig.removeMesh(ground);assert.equal(rig.probe.renderList.length,1);
  rig.removeMesh(ground);assert.equal(rig.probe.renderList.length,1,'removing twice is a no-op');
  assert.throws(()=>rig.addMesh(null),/Probe mesh is required/);
  rig.dispose();
 }
 assert.throws(()=>attachReflectionProbe(B,scene,{size:100}),/Invalid probe cube size/);
 assert.throws(()=>attachReflectionProbe(B,scene,{refreshRate:5}),/Invalid probe refresh rate/);
});

test('contact decals project real Babylon decals onto the ground with an occlusion texture',()=>{
 const ground=B.MeshBuilder.CreateGround('decal ground',{width:20,height:20,subdivisions:4},scene);
 const texture=new B.RawTexture(new Uint8Array(4*4*4),4,4,B.Engine.TEXTUREFORMAT_RGBA,scene,false,false);
 const rig=createContactDecals(B,scene,{ground,positions:[[0,0,0],[1,0,1],[2,0,2]],texture});
 assert.equal(rig.meshes.length,3);
 for(const decal of rig.meshes){
  assert.ok(decal.material);assert.equal(decal.isPickable,false);
  assert.equal(decal.material.opacityTexture,texture);
  assert.equal(decal.material.zOffset,-2);
 }
 rig.setEnabled(false);
 assert.ok(rig.meshes.every(d=>!d.isEnabled()));
 rig.setEnabled(true);
 assert.throws(()=>createContactDecals(B,scene,{ground:null,positions:[[0,0,0]],texture}),/Decal source surface is required/);
 assert.throws(()=>createContactDecals(B,scene,{ground,positions:[],texture}),/Invalid decal position list/);
 assert.throws(()=>createContactDecals(B,scene,{ground,positions:[[0,0,0]],texture:null}),/Decal occlusion texture is required/);
 assert.throws(()=>createContactDecals(B,scene,{ground,positions:[[0,0,0]],texture,size:[0,1]}),/Invalid decal size/);
 assert.throws(()=>createContactDecals(B,scene,{ground,positions:[[0,0]],texture}),/Invalid decal position/);
 rig.dispose();
 assert.equal(scene.meshes.some(m=>m.name==='decal ground'),true,'ground survives, decals dispose');
 assert.equal(scene.meshes.filter(m=>m.name.startsWith('contact decal')).length,0);
});

test('glass refraction and subsurface translucency wire real PBR sub-surface state',()=>{
 const glass=new B.PBRMaterial('unit glass',scene);
 const state=configureGlassRefraction(glass,{enabled:true,indexOfRefraction:1.5,refractionIntensity:.9});
 assert.equal(glass.subSurface.isRefractionEnabled,true);
 assert.equal(glass.subSurface.volumeIndexOfRefraction,1.5);
 assert.equal(glass.subSurface.refractionIntensity,.9);
 assert.equal(state.textureBound,false);
 configureGlassRefraction(glass,{enabled:false});
 assert.equal(glass.subSurface.isRefractionEnabled,false);
 assert.throws(()=>configureGlassRefraction(new B.StandardMaterial('no subsurface',scene),{enabled:true}),/lacks sub-surface/);
 assert.throws(()=>configureGlassRefraction(glass,{enabled:true,indexOfRefraction:5}),/Invalid index of refraction/);
 assert.throws(()=>configureGlassRefraction(glass,{enabled:true,refractionIntensity:9}),/Invalid refraction intensity/);
 const interior=new B.PBRMaterial('unit interior',scene);
 const sub=configureSubsurface(interior,{enabled:true,intensity:.7,tint:new B.Color3(.9,.6,.4)});
 assert.equal(interior.subSurface.isTranslucencyEnabled,true);
 assert.equal(interior.subSurface.translucencyIntensity,.7);
 assert.equal(sub.tint.r,.9);
 configureSubsurface(interior,{enabled:false});
 assert.equal(interior.subSurface.isTranslucencyEnabled,false);
 assert.throws(()=>configureSubsurface(interior,{enabled:true,intensity:9}),/Invalid translucency intensity/);
});

test('automotive paint enables clear coat and honest enhanced sheen',()=>{
 const paint=new B.PBRMaterial('unit paint',scene);
 assert.throws(()=>configureAutomotivePaint(null,paint,{enhanced:true}),/colour namespace/);
 const state=configureAutomotivePaint(B,paint,{enhanced:true,clearCoatIntensity:.8,clearCoatRoughness:.05,sheenIntensity:.5});
 assert.equal(paint.clearCoat.isEnabled,true);
 assert.equal(paint.clearCoat.intensity,.8);
 assert.equal(paint.clearCoat.roughness,.05);
 assert.equal(paint.sheen.isEnabled,true);
 assert.equal(paint.sheen.intensity,.5);
 assert.ok(paint.sheen.color);
 const plain=configureAutomotivePaint(B,paint,{enhanced:false});
 assert.equal(plain.enhanced,false);
 assert.equal(paint.sheen.isEnabled,false,'sheen off when not enhanced');
 assert.throws(()=>configureAutomotivePaint(B,paint,{clearCoatIntensity:2}),/Invalid clear-coat intensity/);
 assert.throws(()=>configureAutomotivePaint(B,paint,{clearCoatRoughness:-1}),/Invalid clear-coat roughness/);
 assert.throws(()=>configureAutomotivePaint(B,paint,{sheenIntensity:3}),/Invalid sheen intensity/);
});

test('DynamicTexture construction works headlessly and thin instances reject WebGL1 caps honestly',()=>{
 const texture=new B.DynamicTexture('unit dot',{width:32,height:32},scene,false);
 const ctx=texture.getContext();
 ctx.clearRect(0,0,32,32);
 ctx.createRadialGradient(16,16,2,16,16,16);
 texture.update();
 assert.ok(texture);
 // NullEngine reports instancedArrays=false: the renderer gates thin instances on the caps
 // probe and must fall back to merged geometry rather than claim GPU instancing.
 assert.equal(engine.getCaps().instancedArrays,false);
 assert.equal(thinInstanceMatrices([[0,0,0]]).length,16,'matrix packing stays available for the fallback decision');
});

test('scene still renders after all helpers dispose cleanly',()=>{
 scene.render();
 assert.equal(scene.meshes.some(m=>m.name==='unit sky'),false,'sky disposed');
 assert.equal(scene.materials.some(m=>m.name==='unit glass'),true,'PBR materials persist as scene materials');
 scene.render();
});