// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE §5 (S05-16): bounded volumetric fog kernels against the installed Babylon.js
// 7.54.3 NullEngine. Plan validation, GLSL density and per-frame height-factor terms and the
// honest degradation path are pinned; pixel output is never claimed headlessly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;

const {FOG_SHADERS,planVolumetricFog,registerHeightFogShaders,applySceneFogApproximation,createHeightFogRig}=
 await import('../lab/w2-render-fog.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const camera=new B.FreeCamera('fog camera',new B.Vector3(0,1.6,-4),scene);

test('fog plan validation refuses out-of-range coefficients',()=>{
 const plan=planVolumetricFog();
 assert.equal(plan.extinctionPerM,.02);
 assert.match(plan.note,/distinct from light scattering/);
 assert.throws(()=>planVolumetricFog({extinctionPerM:-1}),/Invalid fog extinction/);
 assert.throws(()=>planVolumetricFog({heightFallOff:2}),/Invalid height falloff/);
 assert.throws(()=>planVolumetricFog({noiseStrength:1.5}),/Invalid noise strength/);
 assert.throws(()=>planVolumetricFog({maxDistance:0}),/Invalid max distance/);
 assert.throws(()=>planVolumetricFog({colorHex:'red'}),/Invalid fog colour/);
 assert.throws(()=>planVolumetricFog({cameraHeight:NaN}),/Invalid camera height/);
});

test('height-fog GLSL carries the density integral, height falloff and bounded noise',()=>{
 const glsl=FOG_SHADERS.fragment;
 assert.match(glsl,/texture2D\(textureSampler,vUV\)/);
 assert.match(glsl,/texture2D\(depthSampler,vUV\)/);
 assert.match(glsl,/exp\(-max\(cameraHeight-baseHeight,0\.0\)\*heightFallOff\)/,'height falloff term');
 assert.match(glsl,/1\.0-exp\(-opticalDepth\*modulation\)/,'fog density integral');
 assert.match(glsl,/float hash\(vec2 p\)/,'bounded noise hash');
 assert.match(glsl,/fog=clamp\(fog,0\.0,1\.0\)/,'bounded fog factor');
 assert.deepEqual([...registerHeightFogShaders(B)],['zarcHeightFog']);
 assert.equal(B.Effect.ShadersStore.zarcHeightFogFragmentShader,glsl);
});

test('scene-fog approximation folds the height factor into an effective density',()=>{
 const plan=planVolumetricFog({extinctionPerM:.05,heightFallOff:.5,baseHeight:0,cameraHeight:2});
 const applied=applySceneFogApproximation(B,scene,plan);
 assert.equal(applied.mode,'FOGMODE_EXP2');
 const expected=Math.max(.05*Math.exp(-1),1e-5);
 assert.ok(Math.abs(applied.density-expected)<1e-9);
 assert.equal(scene.fogMode,B.Scene.FOGMODE_EXP2);
 assert.match(applied.note,/no altitude axis/);
 assert.throws(()=>applySceneFogApproximation(B,scene,{}),/validated fog plan/);
 assert.throws(()=>applySceneFogApproximation(B,null,plan),/Scene is required/);
});

test('the fog rig reports its real construction state and never claims headless pixels',()=>{
 const plan=planVolumetricFog();
 const rig=createHeightFogRig(B,scene,{plan,camera});
 // NullEngine can construct the post-process object; pixel output still requires a browser.
 assert.ok(['wired','unavailable'].includes(rig.status),'rig status is one of the honest states');
 if(rig.status==='wired'){
  assert.ok(rig.rig,'the wired rig holds a constructed post-process');
  assert.match(rig.note,/pixel output requires a verified browser runtime/);
  rig.dispose();
 }else{
  assert.ok(rig.reason,'unavailable rigs carry the engine reason');
 }
 assert.throws(()=>createHeightFogRig(B,scene,{plan,camera:null}),/Camera is required/);
 assert.throws(()=>createHeightFogRig(B,scene,{plan:{},camera}),/validated fog plan/);
});

engine.dispose();