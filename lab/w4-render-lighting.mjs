// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER: shadow configuration kernels for the admitted Babylon.js 7.54.3 build.
// PCF/PCSS-style filtering, honest bias/normal-bias parameters and resolution gating are
// mapped onto the engine's own ShadowGenerator filters and constants. Cascaded shadow maps
// use the engine-provided CascadedShadowGenerator, which this build exposes but which reports
// IsSupported=false on engines without cascade support (probe: NullEngine/WebGL1); the rig
// refuses there with the engine's own reason instead of pretending. No pixel-quality claims.
import {cascadeSplits} from './render-config.mjs';

export {cascadeSplits};

// Filter names mapped onto the engine's ShadowGenerator.FILTER_* constants (values probed
// from the installed package at wiring time, never hard-coded).
export const SHADOW_FILTER_MODES=Object.freeze(['none','exponential-shadow-map','poisson-sampling','blur-exponential-shadow-map',
 'close-exponential-shadow-map','blur-close-exponential-shadow-map','pcf','pcss']);
const FILTER_CONSTANT_KEYS=Object.freeze({'none':'FILTER_NONE','exponential-shadow-map':'FILTER_EXPONENTIALSHADOWMAP',
 'poisson-sampling':'FILTER_POISSONSAMPLING','blur-exponential-shadow-map':'FILTER_BLUREXPONENTIALSHADOWMAP',
 'close-exponential-shadow-map':'FILTER_CLOSEEXPONENTIALSHADOWMAP','blur-close-exponential-shadow-map':'FILTER_BLURCLOSEEXPONENTIALSHADOWMAP',
 'pcf':'FILTER_PCF','pcss':'FILTER_PCSS'});
export const SHADOW_FILTERING_QUALITIES=Object.freeze(['high','medium','low']);
const QUALITY_CONSTANT_KEYS=Object.freeze({high:'QUALITY_HIGH',medium:'QUALITY_MEDIUM',low:'QUALITY_LOW'});
export const SHADOW_MAP_SIZES=Object.freeze([256,512,1024,2048,4096]);

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const oneOf=(name,value,options)=>{
 if(!options.includes(value))throw Error('Unknown '+name+': '+String(value));
 return value;};

// Probe the installed engine for the shadow facts this kernel relies on. Cascaded support is
// read from the engine's own CascadedShadowGenerator.IsSupported static; shadow-sampler
// support from the engine features probe. Missing probes stay unprobed, never assumed.
export function describeShadowSupport(B,engine=null){
 if(!B||typeof B!=='object')throw Error('Invalid Babylon namespace');
 if(typeof B.ShadowGenerator!=='function')throw Error('Engine lacks ShadowGenerator in this build');
 const filters=Object.freeze(Object.fromEntries(Object.entries(FILTER_CONSTANT_KEYS)
  .map(([name,key])=>[name,typeof B.ShadowGenerator[key]==='number'?B.ShadowGenerator[key]:null])));
 const cascaded=typeof B.CascadedShadowGenerator==='function';
 return Object.freeze({
  shadowGenerator:true,
  filters,
  filteringQualities:Object.freeze(Object.fromEntries(Object.entries(QUALITY_CONSTANT_KEYS)
   .map(([name,key])=>[name,typeof B.ShadowGenerator[key]==='number'?B.ShadowGenerator[key]:null]))),
  cascadedShadowGenerator:Object.freeze({inEngine:cascaded,
   supported:cascaded&&B.CascadedShadowGenerator.IsSupported===true,
   note:'Babylon.js 7.54.3 ships CascadedShadowGenerator, but the engine itself reports cascade support '
    +'via its IsSupported static; on engines without it the rig refuses with the engine reason.'}),
  shadowSamplers:engine&&engine._features?engine._features.supportShadowSamplers===true:null,
  note:'shadowSamplers null means the probe is unavailable; PCF/PCSS filters are demoted by the engine itself '
   +'to Poisson sampling when shadow samplers are unsupported, and the rig reports that demotion.'});
}

// Resolve a filter name onto the engine's own FILTER_* constant.
export function resolveShadowFilter(B,mode){
 if(!B||typeof B.ShadowGenerator!=='function')throw Error('Engine lacks ShadowGenerator in this build');
 oneOf('shadow filter mode',mode,SHADOW_FILTER_MODES);
 const value=B.ShadowGenerator[FILTER_CONSTANT_KEYS[mode]];
 if(typeof value!=='number')throw Error('Shadow filter '+mode+' is absent from this engine build');
 return value;
}

// Validate and normalise a declarative single-light shadow configuration.
export function validateShadowConfiguration(config={}){
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Invalid shadow configuration');
 const filter=oneOf('shadow filter mode',config.filter??'none',SHADOW_FILTER_MODES);
 const filteringQuality=oneOf('shadow filtering quality',config.filteringQuality??'high',SHADOW_FILTERING_QUALITIES);
 const bias=finite('shadow bias',config.bias??.00005,0,.1);
 const normalBias=finite('shadow normal bias',config.normalBias??0,0,1);
 const darkness=finite('shadow darkness',config.darkness??0,0,1);
 const mapSize=SHADOW_MAP_SIZES.includes(config.mapSize??1024)?config.mapSize??1024
  :(()=>{throw RangeError('Invalid shadow map size (256, 512, 1024, 2048 or 4096)');})();
 const contactHardeningLightSizeUVRatio=finite('contact-hardening light size',config.contactHardeningLightSizeUVRatio??.1,0,1);
 return Object.freeze({filter,filteringQuality,bias,normalBias,darkness,mapSize,contactHardeningLightSizeUVRatio,
  note:'pcf/pcss filtering is applied through the engine setters; when the engine reports no shadow-sampler '
   +'support it demotes the filter itself and the rig records that demotion honestly'});
}

// Declarative cascade plan for the engine CascadedShadowGenerator. Cascade splits reuse the
// W1-RENDER coverage-checked planner; lambda and blend percentage are validated within the
// engine's own usable ranges. The plan is pure data; wiring is gated on engine support.
export function planCascadeConfiguration({near=1,far=200,cascades=2,strategy='logarithmic',focus=null,lambda=.75,blendPercentage=.1,mapSize=1024}={}){
 if(!Number.isFinite(near)||near<=0||!Number.isFinite(far)||far<=near)throw Error('Invalid cascade depth range');
 if(!Number.isInteger(cascades)||cascades<1||cascades>4)throw RangeError('Invalid cascade count');
 if(!SHADOW_MAP_SIZES.includes(mapSize))throw RangeError('Invalid cascade shadow map size');
 const splits=cascadeSplits({near,far,count:cascades,strategy,focus});
 finite('cascade lambda',lambda,0,1);
 finite('cascade blend percentage',blendPercentage,0,1);
 return Object.freeze({splits,lambda,blendPercentage,cascades,strategy,focus,near,far,mapSize,
  note:'declarative cascade plan; the engine applies camera-following splits and per-cascade blending '
   +'only when CascadedShadowGenerator.IsSupported reports true for the running engine'});
}

// Wire a validated shadow configuration onto a real ShadowGenerator and report honestly what
// the engine accepted. Engine-side filter demotions (e.g. PCSS/PCF to Poisson sampling when
// shadow samplers are unsupported) are recorded, never hidden.
export function createShadowRig(B,scene,{light,configuration,capabilities={}}={}){
 if(!B||typeof B.ShadowGenerator!=='function')throw Error('Engine lacks ShadowGenerator in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!light||typeof light!=='object')throw Error('Shadow light is required');
 const validated=configuration??validateShadowConfiguration({});
 if(!Object.hasOwn(validated,'filter'))throw Error('A validated shadow configuration is required');
 const generator=new B.ShadowGenerator(validated.mapSize,light);
 const demotions=[];
 generator.bias=validated.bias;
 generator.normalBias=validated.normalBias;
 generator.darkness=validated.darkness;
 const qualityKey=QUALITY_CONSTANT_KEYS[validated.filteringQuality];
 if(typeof B.ShadowGenerator[qualityKey]==='number')generator.filteringQuality=B.ShadowGenerator[qualityKey];
 const requestedFilter=resolveShadowFilter(B,validated.filter);
 if(validated.filter==='pcss'){
  generator.useContactHardeningShadow=true;
  generator.contactHardeningLightSizeUVRatio=validated.contactHardeningLightSizeUVRatio;
 }else if(validated.filter==='pcf'){
  generator.usePercentageCloserFiltering=true;
 }else if(validated.filter==='poisson-sampling'){
  generator.usePoissonSampling=true;
 }else if(validated.filter==='exponential-shadow-map'){
  generator.useExponentialShadowMap=true;
 }else if(validated.filter==='blur-exponential-shadow-map'){
  generator.useBlurExponentialShadowMap=true;
 }else if(validated.filter==='close-exponential-shadow-map'){
  generator.useCloseExponentialShadowMap=true;
 }else if(validated.filter==='blur-close-exponential-shadow-map'){
  generator.useBlurCloseExponentialShadowMap=true;
 }else{
  generator.filter=B.ShadowGenerator.FILTER_NONE;
 }
 if(generator.filter!==requestedFilter){
  demotions.push({effect:'filter',requested:validated.filter,requestedConstant:requestedFilter,appliedConstant:generator.filter,
   reason:'the engine demoted the requested filter (probe: shadow-sampler support is '
    +String(describeShadowSupport(B,scene.getEngine?.()??null).shadowSamplers)+'); PCF/PCSS require engine shadow samplers'});
 }
 const applied=Object.freeze({filter:generator.filter,bias:generator.bias,normalBias:generator.normalBias,
  darkness:generator.darkness,mapSize:generator.mapSize,filteringQuality:generator.filteringQuality,
  contactHardeningLightSizeUVRatio:generator.contactHardeningLightSizeUVRatio});
 return Object.freeze({generator,configuration:validated,applied,
  demotions:Object.freeze(demotions),
  support:describeShadowSupport(B,scene.getEngine?.()??null),
  capabilities:Object.freeze({webGL:capabilities?.webGL??null}),
  dispose(){try{generator.dispose();}catch{}}});
}

// Wire the engine-provided CascadedShadowGenerator, gated on the engine's own IsSupported
// probe. On engines without cascade support the rig refuses with the engine's reason and
// keeps the declarative plan available; it never fabricates a cascade rig.
export function createCascadedShadowRig(B,scene,{light,plan,capabilities={}}={}){
 if(!B||typeof B.CascadedShadowGenerator!=='function'){
  return Object.freeze({generator:null,status:'unavailable',
   reason:'CascadedShadowGenerator is absent from this engine build (package probe)',plan:plan??null});}
 if(!light||typeof light!=='object')throw Error('Shadow light is required');
 if(!plan||!Array.isArray(plan.splits))throw Error('A validated cascade plan is required');
 const supported=B.CascadedShadowGenerator.IsSupported===true;
 const webglVersion=capabilities?.webGL?.version??scene?.getEngine?.()?.webGLVersion??null;
 if(!supported){
  return Object.freeze({generator:null,status:'unavailable',plan,
   reason:'CascadedShadowMap is not supported by the current engine (engine probe: CascadedShadowGenerator.IsSupported '
    +'is '+String(B.CascadedShadowGenerator.IsSupported)+' and WebGL version is '+String(webglVersion)+'); '
    +'the declarative cascade plan remains available for a verified WebGL2 runtime'});
 }
 const generator=new B.CascadedShadowGenerator(Number.isInteger(plan.mapSize)&&SHADOW_MAP_SIZES.includes(plan.mapSize)?plan.mapSize:1024,light);
 const applied={},rejected=[];
 const trySet=(name,value)=>{
  try{generator[name]=value;applied[name]=generator[name];}
  catch{rejected.push({property:name,requested:value,reason:'the engine rejected this cascade property on the running engine'});}};
 trySet('numCascades',plan.cascades);
 trySet('lambda',plan.lambda);
 trySet('cascadeBlendPercentage',plan.blendPercentage);
 trySet('bias',plan.bias??.00005);
 trySet('normalBias',plan.normalBias??0);
 trySet('darkness',plan.darkness??0);
 try{generator.setMinMaxDistance(plan.near,plan.far);applied.minDistance=generator.minDistance;applied.maxDistance=generator.maxDistance;}
 catch{rejected.push({property:'minDistance/maxDistance',requested:[plan.near,plan.far],reason:'the engine rejected the cascade distance range'});}
 return Object.freeze({generator,status:'wired',plan,
  applied:Object.freeze(applied),rejected:Object.freeze(rejected),
  note:'engine-provided cascaded shadow maps with camera-following splits; cascade blending is '
   +'engine-managed (cascadeBlendPercentage) and no pixel-quality claim is made',
  dispose(){try{generator.dispose();}catch{}}});
}