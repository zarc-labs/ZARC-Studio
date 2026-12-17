// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W1-RENDER §5: pure tests for the seven named rendering configurations, honest capability
// detection, configuration selection, cascade planning and thin-instance matrix packing.
// No DOM, no GPU. Engine-fact assertions run against the installed Babylon.js 7.54.3 UMD build.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {CONFIGURATION_IDS,CONFIGURATION_QUALITY_MODES,RENDER_CONFIGURATIONS,
 describeEngineFeatureSupport,detectGraphicsCapabilities,selectRenderConfiguration,
 cascadeSplits,thinInstanceMatrices} from '../lab/render-config.mjs';

const require=createRequire(import.meta.url);
const BABYLON=require('babylonjs');

const caps=(over={})=>detectGraphicsCapabilities({webGLVersion:2,softwareRenderer:false,
 caps:{textureFloat:true,textureFloatLinearFiltering:true,instancedArrays:true},extensions:['EXT_color_buffer_float'],
 rendererString:'Test GL',maxTextureSize:16384,hardwareConcurrency:8,deviceMemoryGiB:8,...over});

test('seven mission configurations exist with complete, frozen definitions',()=>{
 assert.deepEqual([...CONFIGURATION_IDS],['software-minimum','low','standard-engineering','high-quality',
  'ultra-photorealistic','hardware-raytracing','offline-cinematic']);
 assert.deepEqual(Object.keys(RENDER_CONFIGURATIONS),[...CONFIGURATION_IDS]);
 for(const id of CONFIGURATION_IDS){
  const c=RENDER_CONFIGURATIONS[id];
  assert.ok(Object.isFrozen(c),'configuration frozen: '+id);
  assert.equal(c.id,id);assert.equal(typeof c.title,'string');assert.ok(c.title.length>10);
  assert.ok(c.tier>=0&&c.tier<=3);assert.ok(c.resolutionScale>=1);assert.ok(c.samples>=1&&c.samples<=4);
  assert.ok(Array.isArray(c.requires));
  // Honest invariants: this renderer never claims these as operational.
  assert.equal(c.motionBlur,false,'motion blur must stay honestly disabled: '+id);
  assert.equal(c.screenSpaceReflections,false,'unwired SSR must stay disabled: '+id);
  assert.equal(c.deterministicCapture,id==='offline-cinematic');
 }
 // Tier ordering: software is worst, ultra tiers best.
 assert.equal(RENDER_CONFIGURATIONS['software-minimum'].tier,3);
 assert.equal(RENDER_CONFIGURATIONS['low'].tier,2);
 assert.equal(RENDER_CONFIGURATIONS['standard-engineering'].tier,1);
 assert.equal(RENDER_CONFIGURATIONS['high-quality'].tier,0);
 // Only the ray-tracing configuration is unattainable; it carries the recorded reason.
 for(const id of CONFIGURATION_IDS){
  const c=RENDER_CONFIGURATIONS[id];
  if(id==='hardware-raytracing'){assert.ok(c.unattainableReason&&c.unattainableReason.length>20);
   assert.deepEqual(c.requires,['hardware-ray-tracing']);}
  else assert.equal(c.unattainableReason,null);
 }
});

test('quality-select aliases cover every legacy mode and map to valid configurations',()=>{
 const modes=['auto','high','medium','low','battery','engineering','ultra','cinematic','software'];
 for(const m of modes)assert.ok(Object.hasOwn(CONFIGURATION_QUALITY_MODES,m),'alias '+m);
 assert.equal(CONFIGURATION_QUALITY_MODES.auto,null);
 for(const [mode,id] of Object.entries(CONFIGURATION_QUALITY_MODES)){
  if(id===null)continue;
  assert.ok(Object.hasOwn(RENDER_CONFIGURATIONS,id),'alias '+mode+' -> '+id);
 }
 assert.equal(CONFIGURATION_QUALITY_MODES.battery,'software-minimum');
 assert.equal(CONFIGURATION_QUALITY_MODES.ultra,'ultra-photorealistic');
 assert.equal(CONFIGURATION_QUALITY_MODES.cinematic,'offline-cinematic');
 assert.equal(CONFIGURATION_QUALITY_MODES.engineering,'standard-engineering');
 assert.equal(CONFIGURATION_QUALITY_MODES.software,'software-minimum');
});

test('engine feature support is verified against the installed 7.54.3 build and stays honest',()=>{
 assert.throws(()=>describeEngineFeatureSupport(null),/Invalid Babylon namespace/);
 const facts=describeEngineFeatureSupport(BABYLON);
 assert.equal(facts.engineVersion,'7.54.3');
 assert.ok(facts.screenSpaceReflections.inEngine===true,'SSR post process exists in 7.54.3');
 assert.equal(facts.screenSpaceReflections.wired,'toggle','SSR is toggle-wired (W2-CLOSURE S05-24), gated on a verified WebGL2 runtime; default reflections use probes');
 assert.ok(facts.motionBlur.inEngine===true,'MotionBlurPostProcess exists in 7.54.3');
 assert.equal(facts.motionBlur.wired,'toggle','motion blur is toggle-wired (W2-CLOSURE S05-21) on a verified WebGL2 runtime; the pipeline itself exposes no motion-blur property');
 assert.equal(facts.temporalAntiAliasing.inEngine,false,'no TAA pipeline in the admitted UMD build');
 assert.equal(facts.rayTracing.inEngine,false,'no ray-tracing pipeline in Babylon 7.54.3 UMD');
 assert.equal(facts.rayTracing.wired,false);
 assert.equal(facts.depthOfField.wired,'pipeline');
 assert.equal(facts.volumetricLightScattering.wired,'post-process');
 assert.equal(facts.reflectionProbe.wired,'probe');
 // W2-CLOSURE (S05-13) re-pin: the 7.54.3 package DOES export CascadedShadowGenerator
 // (probe: typeof B.CascadedShadowGenerator === 'function'); runtime support is decided by
 // the engine's IsSupported static, which is false on NullEngine/WebGL1. The old
 // "cascades are not a Babylon core feature" pin was factually wrong; wired stays 'partial'
 // because camera-following splits are verified only in a real WebGL2 runtime.
 assert.equal(facts.cascadedShadowMaps.inEngine,true,'the package exports CascadedShadowGenerator; IsSupported decides at runtime');
 assert.equal(facts.cascadedShadowMaps.wired,'partial','engine rig preferred with static fallback; PARTIAL headlessly');
});

test('capability detection keeps unprobed features unprobed and never assumes operational',()=>{
 assert.throws(()=>detectGraphicsCapabilities(null),/Invalid capability probe input/);
 assert.throws(()=>detectGraphicsCapabilities([]),/Invalid capability probe input/);
 const empty=detectGraphicsCapabilities({});
 assert.equal(empty.webGL.version,null,'unprobed WebGL version stays null');
 assert.equal(empty.webGL.software,false);
 assert.equal(empty.features.gpuInstancing.operational,false,'unprobed instancing is never claimed operational');
 const unprobedGl2=detectGraphicsCapabilities({webGLVersion:2});
 assert.equal(unprobedGl2.features.gpuInstancing.operational,null,'WebGL2 without a caps probe stays unprobed');
 assert.equal(unprobedGl2.features.gpuInstancing.evidence,'unprobed');
 assert.equal(empty.features.floatEnvironments.operational,false);
 assert.equal(empty.features.rayTracing.operational,false);
 assert.equal(empty.features.globalIllumination.operational,false);
 assert.equal(empty.features.pathTracing.operational,false);
 assert.equal(empty.webGPU.qualified,false);
 assert.equal(empty.hints.classification,'ADVISORY_LOCAL_HINTS');
 const gl2=detectGraphicsCapabilities({webGLVersion:2,caps:{instancedArrays:true,textureFloat:true,textureFloatLinearFiltering:true},
  hardwareConcurrency:8,deviceMemoryGiB:8});
 assert.equal(gl2.webGL.version,2);
 assert.equal(gl2.features.gpuInstancing.operational,true,'caps probe is authoritative');
 assert.equal(gl2.features.ambientOcclusion.operational,true,'WebGL2 implies SSAO2 support unless contradicted');
 const gl1=detectGraphicsCapabilities({webGLVersion:1});
 assert.equal(gl1.features.gpuInstancing.operational,false);
 assert.equal(gl1.features.ambientOcclusion.operational,false);
 // Garbage probe values are normalised away, not trusted.
 const junk=detectGraphicsCapabilities({webGLVersion:7,maxTextureSize:1,hardwareConcurrency:'lots',
  extensions:[1,null,'OK'],rendererString:'x'.repeat(500)});
 assert.equal(junk.webGL.version,null);
 assert.equal(junk.webGL.maxTextureSize,null);
 assert.equal(junk.hints.hardwareConcurrency,null);
 assert.deepEqual([...junk.webGL.extensions],['OK']);
 assert.equal(junk.webGL.rendererString.length,256);
});

test('auto selection tiers from real probes with advisory hints',()=>{
 const strong=selectRenderConfiguration({capabilities:caps({})});
 assert.equal(strong.configuration,'high-quality');assert.equal(strong.requested,'auto');
 assert.equal(strong.requestedAvailable,true);
 const mid=selectRenderConfiguration({capabilities:caps({hardwareConcurrency:6,deviceMemoryGiB:6})});
 assert.equal(mid.configuration,'standard-engineering');
 const weak=selectRenderConfiguration({capabilities:caps({hardwareConcurrency:2,deviceMemoryGiB:2})});
 assert.equal(weak.configuration,'low');
 // No hints at all: neutral middle tier, never a guess at the extremes.
 const blind=selectRenderConfiguration({capabilities:caps({hardwareConcurrency:null,deviceMemoryGiB:null})});
 assert.equal(blind.configuration,'standard-engineering');
});

test('software rasterizer or WebGL1 forces software-minimum with recorded reasons',()=>{
 const forced=selectRenderConfiguration({capabilities:caps({}),forcedSoftware:true});
 assert.equal(forced.configuration,'software-minimum');
 assert.match(forced.reasons[0],/fallback selected from runtime probes/);
 const refused=selectRenderConfiguration({capabilities:caps({}),requested:'ultra-photorealistic',forcedSoftware:true});
 assert.equal(refused.configuration,'software-minimum');
 assert.equal(refused.requestedAvailable,false);
 assert.equal(refused.fallbackFrom,'ultra-photorealistic');
 assert.match(refused.reasons[0],/requires hardware WebGL2 and was not selected/);
 const gl1=selectRenderConfiguration({capabilities:detectGraphicsCapabilities({webGLVersion:1,softwareRenderer:false}),requested:'high-quality'});
 assert.equal(gl1.configuration,'software-minimum');
 assert.equal(gl1.requestedAvailable,false);
 const sw=selectRenderConfiguration({capabilities:caps({softwareRenderer:true}),requested:'low'});
 assert.equal(sw.configuration,'software-minimum');
});

test('hardware ray tracing is refused with the recorded engine reason and never selected',()=>{
 const rt=selectRenderConfiguration({capabilities:caps({}),requested:'hardware-raytracing'});
 assert.equal(rt.configuration,'ultra-photorealistic','falls back to the best attainable stack');
 assert.equal(rt.requestedAvailable,false);
 assert.equal(rt.fallbackFrom,'hardware-raytracing');
 assert.match(rt.reasons[0],/Requested configuration refused/);
 assert.match(rt.reasons.join(' '),/ray tracing is never reported operational/);
 const rtAlias=selectRenderConfiguration({capabilities:caps({}),requested:'high-quality'});
 assert.equal(rtAlias.configuration,'high-quality');
});

test('webgl2-gated configurations degrade to high-quality when the probe fails',()=>{
 const unprobed=selectRenderConfiguration({capabilities:detectGraphicsCapabilities({}),requested:'ultra-photorealistic'});
 assert.equal(unprobed.configuration,'high-quality');
 assert.equal(unprobed.requestedAvailable,false);
 assert.match(unprobed.reasons[0],/requires a verified WebGL2 probe; version is null/);
 const gl2=selectRenderConfiguration({capabilities:caps({}),requested:'ultra-photorealistic'});
 assert.equal(gl2.configuration,'ultra-photorealistic');
 assert.equal(gl2.requestedAvailable,true);
 const cin=selectRenderConfiguration({capabilities:caps({}),requested:'offline-cinematic'});
 assert.equal(cin.configuration,'offline-cinematic');
 assert.equal(cin.requestedAvailable,true);
 assert.throws(()=>selectRenderConfiguration({capabilities:caps({}),requested:'nope'}),/Unknown rendering configuration request: nope/);
 assert.throws(()=>selectRenderConfiguration({}),/capabilities are required/);
});

test('cascade splits are contiguous, validated and coverage-complete',()=>{
 const log=cascadeSplits({near:.5,far:14,count:2});
 assert.equal(log.length,2);
 assert.equal(log[0].near,.5);assert.equal(log.at(-1).far,14);
 for(let i=1;i<log.length;i++)assert.equal(log[i].near,log[i-1].far,'contiguous');
 for(const s of log)assert.ok(s.far>s.near,'non-empty cascade');
 // logarithmic grows geometrically
 assert.ok(Math.abs(log[0].far-Math.sqrt(.5*14))<1e-9);
 const unif=cascadeSplits({near:1,far:9,count:3,strategy:'uniform'});
 assert.deepEqual(unif.map(s=>[s.near,s.far]),[[1,3.6666666666666665],[3.6666666666666665,6.333333333333333],[6.333333333333333,9]]);
 const focus=cascadeSplits({near:.5,far:8,count:3,strategy:'focus',focus:2});
 assert.equal(focus[0].far,2);
 assert.ok(focus[1].far>focus[0].far&&focus[2].far>focus[1].far);
 assert.equal(focus.at(-1).far,8);
 for(const bad of [{near:0,far:5},{near:-1,far:5},{near:5,far:5},{near:5,far:1},{near:NaN,far:5}])
  assert.throws(()=>cascadeSplits(bad),/Invalid cascade depth range/);
 for(const bad of [{near:1,far:5,count:0},{near:1,far:5,count:5},{near:1,far:5,count:1.5}])
  assert.throws(()=>cascadeSplits(bad),/Invalid cascade count/);
 assert.throws(()=>cascadeSplits({near:1,far:5,strategy:'linear'}),/Invalid cascade strategy/);
 assert.throws(()=>cascadeSplits({near:1,far:5,strategy:'focus',focus:0}),/Invalid cascade focus distance/);
 assert.throws(()=>cascadeSplits({near:1,far:5,strategy:'focus',focus:5}),/Invalid cascade focus distance/);
});

test('thin instance matrices are column-major translations within the instance budget',()=>{
 const data=thinInstanceMatrices([[1,2,3],[4,5,6]],2);
 assert.equal(data.length,32);assert.ok(data instanceof Float32Array);
 assert.equal(data[0],2);assert.equal(data[5],2);assert.equal(data[10],2);assert.equal(data[15],1);
 assert.equal(data[12],1);assert.equal(data[13],2);assert.equal(data[14],3);
 assert.equal(data[28],4);assert.equal(data[29],5);assert.equal(data[30],6);
 assert.equal(data[1],0);assert.equal(data[4],0);
 assert.equal(thinInstanceMatrices([[0,0,0]]).length,16);
 assert.throws(()=>thinInstanceMatrices([]),/positions are required/);
 assert.throws(()=>thinInstanceMatrices(null),/positions are required/);
 assert.throws(()=>thinInstanceMatrices([[1,2]]),/Invalid thin instance position/);
 assert.throws(()=>thinInstanceMatrices([[1,NaN,3]]),/Invalid thin instance position/);
 assert.throws(()=>thinInstanceMatrices([[0,0,0]],0),/Invalid thin instance scale/);
 assert.throws(()=>thinInstanceMatrices([[0,0,0]],101),/Invalid thin instance scale/);
 const many=Array.from({length:4096},(_,i)=>[i,0,0]);
 assert.equal(thinInstanceMatrices(many).length,4096*16);
 assert.throws(()=>thinInstanceMatrices([...many,[9,9,9]]),/Thin instance budget exceeded/);
});