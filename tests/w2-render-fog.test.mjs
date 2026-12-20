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

const {FOG_SHADERS,planVolumetricFog,registerHeightFogShaders,applySceneFogApproximation,createHeightFogRig,
 traceVolumetricRay,integrateVolumetricView,henyeyGreensteinPhase,VOLUMETRIC_LIMITS}=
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
test('volumetric ray integration transmits, scatters and refuses bad descriptors',()=>{
 const plan=planVolumetricFog({extinctionPerM:.05,heightFallOff:.08,baseHeight:0,cameraHeight:1.6});
 const ray={origin:[0,1.6,-10],direction:[0,0,1],length:20};
 const trace=traceVolumetricRay({plan,ray,samples:64});
 assert.ok(trace.transmittance>0&&trace.transmittance<1);
 assert.ok(trace.opticalDepth>0);
 assert.ok(Math.abs(trace.transmittance-Math.exp(-trace.opticalDepth))<1e-9,'Beer–Lambert consistency: exp(-τ) vs transmittance');
 assert.ok(trace.inScatter.every(v=>v>=0));
 assert.match(trace.basis,/midpoint-rule/);
 // Zero extinction: full transmission, no scattering.
 const clear=traceVolumetricRay({plan:planVolumetricFog({extinctionPerM:0}),ray,samples:32});
 assert.ok(Math.abs(clear.transmittance-1)<1e-12);
 assert.ok(clear.inScatter.every(v=>v===0));
 // Denser fog over the same ray: strictly less transmission, more optical depth.
 const dense=traceVolumetricRay({plan:planVolumetricFog({extinctionPerM:.2}),ray,samples:64});
 assert.ok(dense.transmittance<trace.transmittance);
 assert.ok(dense.opticalDepth>trace.opticalDepth);
 // Refusals fail closed.
 assert.throws(()=>traceVolumetricRay({plan,ray:{...ray,direction:[0,0,0]},samples:16}),/Degenerate ray direction/);
 assert.throws(()=>traceVolumetricRay({plan,ray,samples:4}),/Invalid sample count/);
 assert.throws(()=>traceVolumetricRay({plan,ray,samples:1000}),/Invalid sample count/);
 assert.throws(()=>traceVolumetricRay({ray,samples:16}),/validated fog plan/);
 assert.throws(()=>traceVolumetricRay({plan,ray:{origin:[0,0,0],direction:[0,0,1],length:0},samples:16}),/Invalid ray length/);
 assert.throws(()=>traceVolumetricRay({plan,ray,samples:16,albedo:2}),/Invalid scattering albedo/);
 assert.throws(()=>traceVolumetricRay({plan,ray,samples:16,phaseG:1.5}),/Invalid phase anisotropy/);
});

test('volumetric integration converges with samples and tracks altitude and phase',()=>{
 const plan=planVolumetricFog({extinctionPerM:.05,heightFallOff:.08});
 const ray={origin:[0,1.6,-10],direction:[0,0,1],length:20};
 const coarse=traceVolumetricRay({plan,ray,samples:32});
 const fine=traceVolumetricRay({plan,ray,samples:256});
 // Midpoint integration converges: the 32-sample result stays inside a declared band
   // of the 256-sample result (never exactness, never a hardware claim).
 assert.ok(Math.abs(coarse.transmittance-fine.transmittance)<0.02,'transmittance convergence: '+Math.abs(coarse.transmittance-fine.transmittance));
 // Higher camera altitude above baseHeight: thinner integrated fog.
 const high=traceVolumetricRay({plan:planVolumetricFog({extinctionPerM:.05,heightFallOff:.3}),
  ray:{origin:[0,60,-10],direction:[0,0,1],length:20},samples:64});
 const low=traceVolumetricRay({plan:planVolumetricFog({extinctionPerM:.05,heightFallOff:.3}),
  ray:{origin:[0,1,-10],direction:[0,0,1],length:20},samples:64});
 assert.ok(high.transmittance>low.transmittance);
 // Forward scattering (view toward the sun) beats backward scattering with g>0.
 const forward=henyeyGreensteinPhase(1,0.6);
 const backward=henyeyGreensteinPhase(-1,0.6);
 assert.ok(forward>backward);
 assert.ok(Math.abs(henyeyGreensteinPhase(0,0)-1/(4*Math.PI))<1e-12);
 // The view summariser batches bounded rays and averages transmittance.
 const view=integrateVolumetricView({plan,rays:[ray,{origin:[1,1.6,-10],direction:[0,0,1],length:20},{origin:[-1,1.6,-10],direction:[0,0,1],length:20}],samples:32});
 assert.equal(view.rays.length,3);
 assert.ok(view.meanTransmittance>0&&view.meanTransmittance<1);
 assert.throws(()=>integrateVolumetricView({plan,rays:[],samples:32}),/Invalid ray budget/);
 assert.ok(VOLUMETRIC_LIMITS.maxSamples===256);
});
