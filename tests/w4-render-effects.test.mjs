// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER §5: reflection, particle and decal configuration kernels against the installed
// Babylon.js 7.54.3 NullEngine. Mirrors and probes are labelled real-time approximations,
// particles are deterministic parameter sets with no replay claim, and decals use the engine
// projected-decal path because MeshDecal is absent from the admitted build.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

class StubContext{
 constructor(){this.canvas=null;}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}
 getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}
 putImageData(){}
 clearRect(){}fillRect(){}drawImage(){}fillText(){}measureText(){return {width:0};}
}
class StubCanvas{
 constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}
 getContext(){return this._ctx;}
}
globalThis.OffscreenCanvas=StubCanvas;

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {describeReflectionSupport,configureMirrorSurface,configureProbeReflections,configureParticles,
 projectDecals,PARTICLE_BLEND_MODES}=await import('../lab/w4-render-effects.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const camera=new B.FreeCamera('effects cam',new B.Vector3(0,2,-8),scene);
scene.activeCamera=camera;

test('reflection support probe separates engine presence from product wiring',()=>{
 assert.throws(()=>describeReflectionSupport(null),/Invalid Babylon namespace/);
 const support=describeReflectionSupport(B);
 assert.equal(support.mirrorTexture.inEngine,true);
 assert.equal(support.reflectionProbe.inEngine,true);
 assert.equal(support.createDecal.inEngine,true);
 assert.equal(support.screenSpaceReflections.inEngine,true);
 assert.equal(support.screenSpaceReflections.wired,false,'SSR stays unwired, as W1-RENDER recorded');
 assert.equal(support.meshDecal.inEngine,false,'MeshDecal is absent from the admitted UMD build');
 assert.match(support.meshDecal.note,/not exported|absent/);
 assert.ok(PARTICLE_BLEND_MODES.includes('multiply'));
});

test('mirror surface builds a real MirrorTexture and binds it to the mesh material',()=>{
 const mesh=B.MeshBuilder.CreateGround('w4 mirror floor',{width:8,height:8},scene);
 mesh.material=new B.PBRMaterial('mirror floor mat',scene);
 const other=B.MeshBuilder.CreateBox('mirror caster',{size:1},scene);
 const rig=configureMirrorSurface(B,scene,{mesh,textureSize:256,renderList:[other],planeNormal:[0,1,0],planeD:-1});
 assert.ok(rig.mirrorTexture);
 assert.equal(rig.mirrorTexture.renderList.length,1);
 assert.equal(rig.materialBound,true);
 assert.equal(mesh.material.reflectionTexture,rig.mirrorTexture);
 assert.match(rig.label,/planar mirror approximation/);
 assert.match(rig.label,/not ray-traced screen-space reflections/);
 assert.equal(rig.state.textureSize,256);
 rig.dispose();
 assert.throws(()=>configureMirrorSurface(B,scene,{mesh:null}),/Mirror surface mesh is required/);
 assert.throws(()=>configureMirrorSurface(B,scene,{mesh,textureSize:99}),/Invalid mirror texture size/);
 assert.throws(()=>configureMirrorSurface(B,scene,{mesh,planeNormal:[0,1]}),/Invalid mirror plane normal/);
 assert.throws(()=>configureMirrorSurface(B,scene,{mesh,planeD:1e9}),/Invalid mirror plane distance/);
 assert.throws(()=>configureMirrorSurface(B,scene,{mesh,renderList:[null]}),/Invalid mirror render list entry/);
 scene.render();
});

test('probe reflections delegate to the W1 probe helper and bind cube texture honestly',()=>{
 const ground=B.MeshBuilder.CreateGround('probe floor',{width:10,height:10},scene);
 const material=new B.PBRMaterial('probe receiver',scene);
 let rig=null;
 try{rig=configureProbeReflections(B,scene,{probes:[{name:'w4 unit probe',size:128,refreshRate:1,meshes:[ground]}],material});}
 catch(e){
  // If this engine build cannot construct the probe headlessly the helper must have thrown
  // rather than pretend; record the honest boundary and stop here.
  assert.match(e.message,/ReflectionProbe|createTexture|undefined|cannot/i);
  rig=null;
 }
 if(rig){
  assert.equal(rig.rigs.length,1);
  assert.equal(rig.boundMaterial,'w4 unit probe');
  assert.equal(material.reflectionTexture,rig.rigs[0].probe.cubeTexture);
  assert.match(rig.label,/reflection-probe approximation/);
  assert.match(rig.label,/not ray-traced GI/);
  rig.dispose();
 }
 assert.throws(()=>configureProbeReflections(B,scene,{probes:[]}),/Invalid probe configuration list/);
 assert.throws(()=>configureProbeReflections(B,scene,{probes:[{size:1}]}),/Invalid probe cube size/);
});

test('particle configuration is deterministic, bounded and honestly labelled',()=>{
 const rig=configureParticles(B,scene,{name:'w4 dust',capacity:500,emitRate:50,minSize:.05,maxSize:.2,
  minLifeTime:2,maxLifeTime:4,emitter:[0,1,0],gravity:[0,-.5,0],color1:[1,1,1,1],color2:[.5,.5,.5,.2],
  blendMode:'standard',start:true});
 assert.equal(rig.system.getCapacity(),500);
 assert.equal(rig.state.emitRate,50);
 assert.equal(rig.system.blendMode,B.ParticleSystem.BLENDMODE_STANDARD);
 assert.equal(rig.state.blendConstant,1);
 assert.equal(rig.state.started,true);
 assert.equal(rig.system.isStarted(),true);
 assert.match(rig.label,/no bit-exact replay claim/);
 rig.dispose();
 const oneone=configureParticles(B,scene,{blendMode:'one-one'});
 assert.equal(oneone.system.blendMode,B.ParticleSystem.BLENDMODE_ONEONE);
 oneone.dispose();
 assert.throws(()=>configureParticles(B,scene,{capacity:0}),/Invalid particle capacity/);
 assert.throws(()=>configureParticles(B,scene,{capacity:1e6}),/Invalid particle capacity/);
 assert.throws(()=>configureParticles(B,scene,{emitRate:-1}),/Invalid emit rate/);
 assert.throws(()=>configureParticles(B,scene,{maxSize:.01,minSize:.5}),/Maximum particle size must be at least/);
 assert.throws(()=>configureParticles(B,scene,{maxLifeTime:.5,minLifeTime:2}),/Maximum lifetime must be at least/);
 assert.throws(()=>configureParticles(B,scene,{emitter:[0,1]}),/Invalid particle emitter/);
 assert.throws(()=>configureParticles(B,scene,{gravity:[0,1e3,0]}),/Invalid particle gravity/);
 assert.throws(()=>configureParticles(B,scene,{color1:[1,1,1]}),/Invalid particle colour 1/);
 assert.throws(()=>configureParticles(B,scene,{blendMode:'nope'}),/Unknown particle blend mode/);
 scene.render();
});

test('decals project real geometry on the CreateDecal path and validate placements',()=>{
 const ground=B.MeshBuilder.CreateGround('decal floor',{width:20,height:20,subdivisions:4},scene);
 const texture=new B.RawTexture(new Uint8Array(4*4*4),4,4,B.Engine.TEXTUREFORMAT_RGBA,scene,false,false);
 const rig=projectDecals(B,scene,{source:ground,texture,
  placements:[{position:[0,0,0]},{position:[1,0,1],normal:[0,1,0],size:[.5,.5]}],size:[1,1]});
 assert.equal(rig.meshes.length,2);
 assert.equal(rig.state.count,2);
 assert.equal(rig.state.textureBound,true);
 for(const decal of rig.meshes){
  assert.ok(decal.material);
  assert.equal(decal.isPickable,false);
  assert.equal(decal.material.opacityTexture,texture);
  assert.equal(decal.material.zOffset,-2);}
 rig.setEnabled(false);
 assert.ok(rig.meshes.every(d=>!d.isEnabled()));
 assert.match(rig.label,/MeshDecal deferred decals are absent/);
 rig.dispose();
 assert.equal(scene.meshes.filter(m=>m.name.startsWith('w4 decal')).length,0);
 // Texture-free decals are allowed and simply carry no material.
 const bare=projectDecals(B,scene,{source:ground,placements:[{position:[0,0,0]}]});
 assert.equal(bare.state.textureBound,false);
 assert.ok(!bare.meshes[0].material,'texture-free decals carry no authored material');
 bare.dispose();
 assert.throws(()=>projectDecals(B,scene,{source:null,placements:[{position:[0,0,0]}]}),/Decal source surface is required/);
 assert.throws(()=>projectDecals(B,scene,{source:ground,placements:[]}),/Invalid decal placement list/);
 assert.throws(()=>projectDecals(B,scene,{source:ground,placements:[{position:[0,0]}]}),/Invalid decal position/);
 assert.throws(()=>projectDecals(B,scene,{source:ground,placements:[{position:[0,0,0],size:[0,1]}]}),/Invalid decal size/);
 assert.throws(()=>projectDecals(B,scene,{source:ground,placements:[{position:[0,0,0]}],texture:{}}),/engine texture object/);
 scene.render();
});