// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER §5: the studio wiring surface. Descriptors and the wiring plan are pure and
// deterministic; applySurfaceWiring maps configurations onto real Babylon objects under the
// capability gates and reports honest per-surface status. Nothing here may claim a surface
// is wired when the engine or the probes refuse it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

class StubContext{
 constructor(){this.canvas=null;}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createImageData(w=1,h=1){return {data:new Uint8Array(w*h*4),width:w,height:h};}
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
const {RENDER_SURFACE_IDS,describeRenderSurfaces,buildSurfaceWiringPlan,applySurfaceWiring}=await import('../studio/w4-render-surfaces.mjs');

const webgl2={classification:'RUNTIME_PROBES_WITH_ADVISORY_LOCAL_HINTS',
 webGL:{version:2,software:false,extensions:null,rendererString:'probe',maxTextureSize:16384},
 webGPU:{state:'not-probed',qualified:false},
 hints:{hardwareConcurrency:8,deviceMemoryGiB:16,classification:'ADVISORY_LOCAL_HINTS'},
 features:{}};
// Unprobed WebGL version: never counts as WebGL2, but is not a software-rasterizer probe either.
const webgl1={classification:'RUNTIME_PROBES_WITH_ADVISORY_LOCAL_HINTS',
 webGL:{version:null,software:false,extensions:null,rendererString:'probe',maxTextureSize:16384},
 webGPU:{state:'not-probed',qualified:false},
 hints:{hardwareConcurrency:8,deviceMemoryGiB:16,classification:'ADVISORY_LOCAL_HINTS'},
 features:{}};

test('surface descriptors cover the six surfaces with honest statuses and gates',()=>{
 assert.deepEqual(RENDER_SURFACE_IDS,['materials','post-processing','shadows','reflections','particles','decals']);
 const described=describeRenderSurfaces({capabilities:webgl2,requested:'ultra-photorealistic'});
 assert.equal(described.selection.configuration,'ultra-photorealistic');
 assert.equal(described.surfaces.length,6);
 for(const surface of described.surfaces){
  assert.ok(RENDER_SURFACE_IDS.includes(surface.id));
  assert.ok(['operational','gated','unavailable'].includes(surface.status),surface.id+' status');
  assert.ok(Array.isArray(surface.gates));
  assert.ok(surface.label.length>0);
  assert.equal(surface.configuration,'ultra-photorealistic');}
 const post=described.surfaces.find(s=>s.id==='post-processing');
 assert.ok(post.gates.some(g=>/motion blur/i.test(g)),'motion blur refusal is a declared gate');
 assert.ok(post.gates.some(g=>/SMAA and TAA/i.test(g)),'SMAA/TAA refusal is a declared gate');
 const shadows=described.surfaces.find(s=>s.id==='shadows');
 assert.ok(shadows.gates.some(g=>/CascadedShadowGenerator.IsSupported/i.test(g)));
 const reflections=described.surfaces.find(s=>s.id==='reflections');
 assert.ok(reflections.gates.some(g=>/screen-space reflections/i.test(g)));
 const particles=described.surfaces.find(s=>s.id==='particles');
 assert.ok(particles.gates.some(g=>/bit-exact replay/i.test(g)));
 // WebGL1 probes keep cascaded shadows gated and demote MSAA.
 const low=describeRenderSurfaces({capabilities:webgl1,requested:'low'});
 assert.equal(low.selection.configuration,'low');
 const lowShadows=low.surfaces.find(s=>s.id==='shadows');
 assert.ok(lowShadows.reasons.some(r=>/CascadedShadowGenerator requires a verified WebGL2 runtime/i.test(r)));
 const lowParticles=low.surfaces.find(s=>s.id==='particles');
 assert.ok(lowParticles.reasons.some(r=>/particles are off/i.test(r)),'low configuration has particles off');
 // Descriptors are deterministic: identical inputs produce identical output.
 const again=describeRenderSurfaces({capabilities:webgl2,requested:'ultra-photorealistic'});
 assert.equal(JSON.stringify(again),JSON.stringify(described));
});

test('wiring plan carries validated configurations and refuses unavailable modes',()=>{
 const plan=buildSurfaceWiringPlan({capabilities:webgl2,requested:'ultra-photorealistic'});
 assert.equal(plan.selection.configuration,'ultra-photorealistic');
 assert.equal(plan.surfaces.length,6);
 const byId=Object.fromEntries(plan.surfaces.map(s=>[s.id,s]));
 assert.equal(byId['post-processing'].factory,'createPipelineRig');
 assert.equal(byId['post-processing'].configuration.bloom.enabled,true,'ultra enables bloom');
 assert.equal(byId['post-processing'].configuration.depthOfField.enabled,true);
 assert.equal(byId['post-processing'].configuration.antiAliasing.mode,'fxaa');
 assert.equal(byId['post-processing'].configuration.antiAliasing.samples,4,'verified WebGL2 admits 4x MSAA alongside FXAA');
 assert.equal(byId['post-processing'].configuration.toneMapping.operator,'aces');
 assert.equal(byId.shadows.factory,'createShadowRig');
 assert.equal(byId.shadows.configuration.single.filter,'pcf','dual-cascade configuration requests PCF filtering');
 assert.ok(byId.shadows.configuration.cascade,'ultra carries a cascade plan');
 assert.equal(byId.shadows.configuration.cascade.cascades,2);
 assert.equal(byId.reflections.configuration.probes.length,1);
 assert.ok(byId.particles.configuration,'ultra enables particles');
 assert.equal(byId.particles.configuration.capacity,140);
 assert.ok(byId.decals.configuration,'ultra enables decals');
 // Motion blur can never appear in any plan.
 assert.equal(byId['post-processing'].configuration.motionBlur.enabled,false);
 assert.equal(byId['post-processing'].configuration.motionBlur.refused,true);
 // Without a verified WebGL2 probe the ultra configuration falls back (W1 selection) and the
 // plan carries single sampling; rig-level MSAA demotion is covered by the pipeline tests.
 const demoted=buildSurfaceWiringPlan({capabilities:webgl1,requested:'ultra-photorealistic'});
 assert.equal(demoted.selection.configuration,'high-quality');
 assert.equal(demoted.surfaces.find(s=>s.id==='post-processing').configuration.antiAliasing.samples,1);
 // The hardware-raytracing request still falls back with W1's explicit refusal reason.
 const refused=buildSurfaceWiringPlan({capabilities:webgl2,requested:'hardware-raytracing'});
 assert.equal(refused.selection.configuration,'ultra-photorealistic');
 assert.equal(refused.selection.requestedAvailable,false);
 assert.ok(refused.selection.reasons.some(r=>/refused/i.test(r)));
});

test('applySurfaceWiring maps configurations onto real Babylon objects with honest status',()=>{
 const engine=new B.NullEngine();
 const scene=new B.Scene(engine);
 const camera=new B.FreeCamera('surface cam',new B.Vector3(0,2,-8),scene);
 const light=new B.DirectionalLight('surface sun',new B.Vector3(-1,-2,1),scene);
 scene.activeCamera=camera;
 const material=new B.PBRMaterial('surface receiver',scene);
 const result=applySurfaceWiring(B,scene,{cameras:[camera],light,material,capabilities:webgl1,requested:'high-quality'});
 assert.equal(result.plan.selection.configuration,'high-quality');
 // Post-processing wires on the real pipeline with FXAA and ACES tone mapping.
 assert.equal(result.results['post-processing'].status,'wired');
 assert.equal(result.results['post-processing'].applied.toneMapping.enabled,true);
 assert.ok(result.results['post-processing'].unavailable.some(u=>u.effect==='motion-blur'));
 // Shadows wire as a single rig; NullEngine has no shadow samplers but high-quality asks for
 // filter 'none', so no demotion is expected.
 assert.equal(result.results.shadows.status,'wired');
 assert.equal(result.results.shadows.applied.filter,B.ShadowGenerator.FILTER_NONE);
 // Cascaded shadows are absent from the plan for 'single' shadow configurations.
 assert.equal(result.results['shadows-cascaded'],undefined);
 // Reflections bind the probe cube texture to the supplied material.
 assert.equal(result.results.reflections.status,'wired');
 assert.equal(result.results.reflections.materialBound,'w4 probe');
 // Particles are off in high-quality; decals need a caller-supplied source surface.
 assert.equal(result.results.particles.status,'off');
 assert.equal(result.results.decals.status,'not-wired');
 assert.equal(result.surfaceStatus['post-processing'],'wired');
 assert.equal(result.surfaceStatus.particles,'off');
 assert.ok(result.support.pipeline&&result.support.shadows&&result.support.reflections);
 assert.equal(result.support.reflections.meshDecal.inEngine,false);
 scene.render();
 // Ultra under a claimed WebGL2 probe but a NullEngine whose CascadedShadowGenerator.IsSupported
 // is false: the cascade rig must refuse with the engine's own reason, never fabricate.
 const ultra=applySurfaceWiring(B,scene,{cameras:[camera],light,material,capabilities:webgl2,requested:'ultra-photorealistic'});
 assert.equal(ultra.plan.selection.configuration,'ultra-photorealistic');
 assert.equal(ultra.results['shadows-cascaded'].status,'unavailable');
 assert.match(ultra.results['shadows-cascaded'].reason,/CascadedShadowMap is not supported by the current engine/);
 assert.equal(ultra.results.particles.status,'wired');
 assert.ok(ultra.results.particles.system.getCapacity()===140);
 // Missing inputs are reported, not silently skipped.
 const bare=applySurfaceWiring(B,scene,{capabilities:webgl1,requested:'low'});
 assert.equal(bare.results['post-processing'].status,'not-wired');
 assert.equal(bare.results.shadows.status,'not-wired');
 assert.throws(()=>applySurfaceWiring(null,scene,{cameras:[camera]}),/Invalid Babylon namespace/);
 assert.throws(()=>applySurfaceWiring(B,null,{cameras:[camera]}),/Scene is required/);
 scene.render();
});