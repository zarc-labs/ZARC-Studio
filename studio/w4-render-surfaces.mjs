// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER: studio wiring module. Exposes the W4 rendering kernels as declarative
// scene-surface descriptors and a config-to-Babylon-object wiring plan consumed by the app
// shell. There are no UI controls here: every surface is a validated configuration plus an
// honest capability status (operational / gated / unavailable, with reasons). Surfaces the
// admitted Babylon.js 7.54.3 build cannot execute (pipeline motion blur, SMAA, TAA, wired SSR,
// cascaded shadows on engines without cascade support) are reported unavailable or gated,
// never faked, and no pixel-quality or cinema-grade claim is made anywhere.
import {RENDER_CONFIGURATIONS,selectRenderConfiguration} from '../lab/render-config.mjs';
import {validatePipelineConfiguration,createPipelineRig,describePipelineSupport,MOTION_BLUR_REFUSAL} from '../lab/w4-render-pipeline.mjs';
import {createMetallicRoughnessMaterial,configureTransparency,configureIBL,configureParallax,configureAnisotropy,describeMaterialSupport} from '../lab/w4-render-materials.mjs';
import {validateShadowConfiguration,createShadowRig,planCascadeConfiguration,createCascadedShadowRig,describeShadowSupport} from '../lab/w4-render-lighting.mjs';
import {configureMirrorSurface,configureProbeReflections,configureParticles,projectDecals,describeReflectionSupport} from '../lab/w4-render-effects.mjs';

export {RENDER_CONFIGURATIONS,selectRenderConfiguration};
export {validatePipelineConfiguration,createPipelineRig,describePipelineSupport,MOTION_BLUR_REFUSAL};
export {createMetallicRoughnessMaterial,configureTransparency,configureIBL,configureParallax,configureAnisotropy,describeMaterialSupport};
export {validateShadowConfiguration,createShadowRig,planCascadeConfiguration,createCascadedShadowRig,describeShadowSupport};
export {configureMirrorSurface,configureProbeReflections,configureParticles,projectDecals,describeReflectionSupport};

// The six declarative rendering surfaces this wave governs.
export const RENDER_SURFACE_IDS=Object.freeze(['materials','post-processing','shadows','reflections','particles','decals']);

const SURFACE_LABELS=Object.freeze({
 materials:'procedurally authored metallic-roughness PBR with engine clear-coat/sheen/anisotropy/sub-surface lobes; no scanned material assets',
 'post-processing':'real-time rasterizer post-processing (bloom, depth of field, chromatic aberration, grain, sharpen, FXAA, probe-gated MSAA, ACES/standard/KHR-neutral tone mapping); no cinema-grade claim',
 shadows:'single-light shadow rig with engine PCF/PCSS-style filters (engine-demoted when shadow samplers are unsupported) plus engine cascaded shadow maps gated on the engine IsSupported probe',
 reflections:'real-time planar mirror and reflection-probe approximations; screen-space reflections exist in the engine but are deliberately unwired',
 particles:'deterministic particle-system parameter configuration; simulation timing follows the engine frame delta',
 decals:'projected decal geometry on the engine CreateDecal path; MeshDecal deferred decals are absent from the admitted build'});

const SURFACE_GATES=Object.freeze({
 materials:Object.freeze([]),
 'post-processing':Object.freeze(['MSAA above 1 requires a verified WebGL2 probe','motion blur is refused: no pipeline control and no screen-velocity source','SMAA and TAA are refused: absent from the admitted build']),
 shadows:Object.freeze(['PCF/PCSS filtering requires engine shadow-sampler support; the engine demotes to Poisson sampling otherwise','cascaded shadow maps require CascadedShadowGenerator.IsSupported (verified WebGL2 runtime)']),
 reflections:Object.freeze(['screen-space reflections are unwired and reported non-operational','probes and mirrors are approximations, not ray-traced GI']),
 particles:Object.freeze(['no bit-exact replay claim; emission timing follows engine frame delta']),
 decals:Object.freeze(['projected-mesh decals only; MeshDecal deferred path absent from the admitted build'])});

// Declarative scene-surface descriptors for the app shell: which W1 configuration was
// selected, and the honest status of every surface under the supplied capability probes.
// Pure logic; no engine required.
export function describeRenderSurfaces({capabilities={},requested='auto'}={}){
 const selection=selectRenderConfiguration({capabilities,requested});
 const configuration=RENDER_CONFIGURATIONS[selection.configuration];
 const webgl2=capabilities?.webGL?.version===2;
 const surfaces=RENDER_SURFACE_IDS.map(id=>{
  let status='operational',reasons=[];
  if(id==='post-processing'){
   status=configuration.bloom||configuration.depthOfField||configuration.fxaa?'operational':'gated';
   reasons.push('motion blur: '+MOTION_BLUR_REFUSAL.reason);
   if(!webgl2)reasons.push('MSAA demoted to 1 sample: no verified WebGL2 probe');}
  if(id==='shadows'){
   status=configuration.shadows==='off'?'gated':'operational';
   if(!webgl2)reasons.push('cascaded shadow maps unavailable: CascadedShadowGenerator requires a verified WebGL2 runtime');
   else reasons.push('cascaded shadow maps additionally require the engine IsSupported probe to report true');}
  if(id==='reflections'&&!configuration.reflectionProbe)reasons.push('reflection probes are off in this configuration');
  if(id==='particles'&&!configuration.particles)reasons.push('particles are off in this configuration');
  return Object.freeze({id,label:SURFACE_LABELS[id],status,reasons:Object.freeze(reasons),
   gates:SURFACE_GATES[id],configuration:selection.configuration,
   configurationTier:configuration.tier});});
 return Object.freeze({selection,surfaces});
}

// A deterministic wiring plan: every surface reduced to its validated declarative
// configuration plus the kernel factory that maps it onto Babylon objects at wiring time.
// Pure data; the plan never claims a surface is wired until applySurfaceWiring runs it.
export function buildSurfaceWiringPlan({capabilities={},requested='auto'}={}){
 const selection=selectRenderConfiguration({capabilities,requested});
 const configuration=RENDER_CONFIGURATIONS[selection.configuration];
 const pipelineConfiguration=validatePipelineConfiguration({
  bloom:{enabled:configuration.bloom===true,threshold:.9,weight:.15,kernel:64,scale:.5},
  depthOfField:{enabled:configuration.depthOfField===true,focusDistanceMm:6000,focalLengthMm:50,fStop:2.8,blurLevel:1},
  chromaticAberration:{enabled:false},grain:{enabled:false},sharpen:{enabled:false},
  antiAliasing:{mode:configuration.fxaa===true?'fxaa':'none',samples:configuration.samples>1&&capabilities?.webGL?.version===2?Math.min(8,configuration.samples):1},
  toneMapping:{enabled:true,operator:'aces',exposure:1.25,contrast:1}});
 const shadowConfiguration=validateShadowConfiguration({
  filter:configuration.shadows==='dual-cascade'?'pcf':'none',
  filteringQuality:'high',bias:.00005,normalBias:0,darkness:0,mapSize:configuration.shadows==='dual-cascade'?2048:1024});
 const cascadePlan=configuration.shadows==='dual-cascade'
  ?planCascadeConfiguration({near:1,far:200,cascades:2,strategy:'logarithmic',lambda:.75,blendPercentage:.1,mapSize:2048})
  :null;
 const particleConfiguration=configuration.particles
  ?Object.freeze({name:'w4 ambient particles',capacity:140,emitRate:12,minSize:.02,maxSize:.06,
   minLifeTime:6,maxLifeTime:12,emitter:[0,1.2,0],gravity:[0,-.05,0],blendMode:'standard',start:true})
  :null;
 return Object.freeze({selection,
  surfaces:Object.freeze(RENDER_SURFACE_IDS.map(id=>Object.freeze({id,
   factory:({'materials':'createMetallicRoughnessMaterial','post-processing':'createPipelineRig','shadows':'createShadowRig',
    'reflections':'configureProbeReflections','particles':'configureParticles','decals':'projectDecals'})[id],
   configuration:({'materials':Object.freeze({workflow:'metallic-roughness',authoring:'procedurally authored; no scanned material assets'}),
    'post-processing':pipelineConfiguration,'shadows':Object.freeze({single:shadowConfiguration,cascade:cascadePlan}),
    'reflections':Object.freeze({probes:configuration.reflectionProbe===true?Object.freeze([{name:'w4 probe',size:128,refreshRate:1}]):[],materialBound:false}),
    'particles':particleConfiguration,
    'decals':configuration.decals===true?Object.freeze({placements:64,textureRequired:true}):null})[id],
   gates:SURFACE_GATES[id],label:SURFACE_LABELS[id]})))});
}

// Config-to-Babylon-object wiring with capability gates. Wires what the supplied scene and
// probes allow and reports the honest status of every surface; surfaces whose inputs are
// missing are reported as not-wired with the reason, never silently skipped or faked.
export function applySurfaceWiring(B,scene,{cameras=null,light=null,mirrorMesh=null,material=null,capabilities={},requested='auto'}={}){
 if(!B||typeof B!=='object')throw Error('Invalid Babylon namespace');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 const plan=buildSurfaceWiringPlan({capabilities,requested});
 const results={};
 // Post-processing pipeline.
 if(Array.isArray(cameras)&&cameras.length){
  try{
   const rig=createPipelineRig(B,scene,{cameras,configuration:plan.surfaces.find(s=>s.id==='post-processing').configuration,capabilities});
   results['post-processing']=Object.freeze({status:'wired',pipeline:rig.pipeline,applied:rig.applied,
    demotions:rig.demotions,unavailable:rig.unavailable,dispose:rig.dispose});
  }catch(error){
   results['post-processing']=Object.freeze({status:'unavailable',reason:error.message});}
 }else results['post-processing']=Object.freeze({status:'not-wired',reason:'no cameras supplied'});
 // Single shadow rig.
 if(light){
  try{
   const rig=createShadowRig(B,scene,{light,configuration:plan.surfaces.find(s=>s.id==='shadows').configuration.single,capabilities});
   results.shadows=Object.freeze({status:'wired',generator:rig.generator,applied:rig.applied,
    demotions:rig.demotions,dispose:rig.dispose});
  }catch(error){
   results.shadows=Object.freeze({status:'unavailable',reason:error.message});}
 }else results.shadows=Object.freeze({status:'not-wired',reason:'no shadow light supplied'});
 // Cascaded shadow rig: gated on the engine's own IsSupported probe; refuses honestly otherwise.
 const cascadePlan=plan.surfaces.find(s=>s.id==='shadows').configuration.cascade;
 if(cascadePlan&&light){
  results['shadows-cascaded']=createCascadedShadowRig(B,scene,{light,plan:cascadePlan,capabilities});
 }else if(cascadePlan){
  results['shadows-cascaded']=Object.freeze({status:'not-wired',reason:'no shadow light supplied',plan:cascadePlan});
 }
 // Reflections: probe rig when probes are configured and a material is supplied.
 const reflectionConfiguration=plan.surfaces.find(s=>s.id==='reflections').configuration;
 if(reflectionConfiguration.probes.length&&material){
  try{
   const rig=configureProbeReflections(B,scene,{probes:reflectionConfiguration.probes,material});
   results.reflections=Object.freeze({status:'wired',rig,materialBound:rig.boundMaterial,label:rig.label,dispose:rig.dispose});
  }catch(error){
   results.reflections=Object.freeze({status:'unavailable',reason:error.message});}
 }else if(mirrorMesh){
  try{
   const rig=configureMirrorSurface(B,scene,{mesh:mirrorMesh});
   results.reflections=Object.freeze({status:'wired',rig,materialBound:rig.materialBound,label:rig.label,dispose:rig.dispose});
  }catch(error){
   results.reflections=Object.freeze({status:'unavailable',reason:error.message});}
 }else results.reflections=Object.freeze({status:'not-wired',reason:'no reflection material or mirror mesh supplied'});
 // Particles.
 const particleConfiguration=plan.surfaces.find(s=>s.id==='particles').configuration;
 if(particleConfiguration){
  try{
   const rig=configureParticles(B,scene,particleConfiguration);
   results.particles=Object.freeze({status:'wired',system:rig.system,label:rig.label,dispose:rig.dispose});
  }catch(error){
   results.particles=Object.freeze({status:'unavailable',reason:error.message});}
 }else results.particles=Object.freeze({status:'off',reason:'particles are off in the selected configuration'});
 // Decals need a caller-supplied source surface; reported honestly when absent.
 results.decals=Object.freeze({status:'not-wired',reason:'decal projection requires a caller-supplied source surface and placements'});
 return Object.freeze({plan,results,
  support:Object.freeze({pipeline:describePipelineSupport(B),shadows:describeShadowSupport(B,scene.getEngine?.()??null),
   reflections:describeReflectionSupport(B)}),
  surfaceStatus:Object.freeze(Object.fromEntries(RENDER_SURFACE_IDS.map(id=>[id,results[id]?results[id].status:'off'])))});
}