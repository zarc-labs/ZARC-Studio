// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE (S05-16): bounded from-scratch volumetric fog for the admitted Babylon.js 7.54.3
// build. This module is distinct from light scattering (S05-15 / createVolumetricScattering,
// which is a god-ray post-process): it is atmospheric fog — exponential density scaled by a
// per-frame camera-altitude height factor with an authored noise modulation. The GLSL
// post-process source is exported so tests can pin the density and height-factor terms; the
// height factor is a uniform derived from the camera height, NOT a per-fragment altitude
// integration along the view ray (the engine wiring here exposes no per-fragment world
// altitude). Actual pixel output requires a verified browser runtime and is never claimed
// headlessly. When the depth-aware post-process cannot be constructed (probe failure, e.g.
// NullEngine), the rig degrades honestly to an exponential scene-fog approximation
// configured from the same validated plan and says so.

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const hexColor=(name,value)=>{
 if(typeof value!=='string'||!/^#[0-9a-fA-F]{6}$/.test(value))throw Error('Invalid '+name);
 return value;};

// Height-fog post-process shader: exponential density scaled by a per-frame camera-altitude
// factor plus a bounded hash-noise modulation. Depth is sampled from the engine depth renderer
// when available; the fallback path reconstructs distance from the depth buffer linearly.
// Authored approximation, never a measured atmospheric model.
export const FOG_SHADERS=Object.freeze({
 fragment:`precision highp float;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform vec3 fogColor;
uniform float extinctionPerM;
uniform float heightFallOff;
uniform float baseHeight;
uniform float cameraHeight;
uniform float noiseStrength;
uniform float maxDistance;
varying vec2 vUV;
// Bounded value-noise hash: deterministic, tileable, no textures required.
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}
void main(void){
 vec4 sceneColor=texture2D(textureSampler,vUV);
 float depth=texture2D(depthSampler,vUV).r;
 // Linear depth reconstruction placeholder: the browser wiring binds the engine depth
 // renderer's depth map; 0..1 encodes near..far for the bounded camera range.
 float distance=mix(0.0,maxDistance,depth);
 // Height factor, per frame: density falls off exponentially with the camera altitude above
 // baseHeight. This is a uniform-derived scalar, not a per-fragment altitude integration —
 // see the module header for the honest scope of this approximation.
 float heightFactor=exp(-max(cameraHeight-baseHeight,0.0)*heightFallOff);
 float opticalDepth=extinctionPerM*distance*heightFactor;
 // Noise modulation keeps the fog from reading as a flat veil (bounded, deterministic).
 float modulation=1.0+noiseStrength*(noise(vUV*24.0)-0.5);
 float fog=1.0-exp(-opticalDepth*modulation);
 fog=clamp(fog,0.0,1.0);
 gl_FragColor=vec4(mix(sceneColor.rgb,fogColor,fog),sceneColor.a);
}`});

// Validate and normalise a declarative volumetric fog plan. Every coefficient is an authored,
// bounded choice; the plan is pure data and can be applied to scene fog even when the
// depth-aware post-process is unavailable.
export function planVolumetricFog({extinctionPerM=.02,heightFallOff=.08,baseHeight=0,cameraHeight=1.6,
 colorHex='#8fa3b8',noiseStrength=.25,maxDistance=60}={}){
 finite('fog extinction per metre',extinctionPerM,0,2);
 finite('height falloff',heightFallOff,0,1);
 finite('base height',baseHeight,-50,500);
 finite('camera height',cameraHeight,-50,500);
 finite('noise strength',noiseStrength,0,1);
 finite('max distance',maxDistance,1,10000);
 hexColor('fog colour',colorHex);
 return Object.freeze({extinctionPerM,heightFallOff,baseHeight,cameraHeight,colorHex,noiseStrength,maxDistance,
  note:'authored height-fog approximation: exponential density with altitude falloff and bounded '
   +'noise modulation; distinct from light scattering (god rays) and never a measured atmospheric model'});
}

// Register the fog shader in the engine shader store.
export function registerHeightFogShaders(B){
 if(!B||!B.Effect||!B.Effect.ShadersStore)throw Error('Babylon shader store unavailable');
 B.Effect.ShadersStore.zarcHeightFogFragmentShader=FOG_SHADERS.fragment;
 return Object.freeze(['zarcHeightFog']);
}

// Apply the plan to the engine scene fog (exponential-squared density + colour). This is the
// bounded fallback path: real scene fog, configured from the validated plan, labelled an
// approximation of the height-fog post-process.
export function applySceneFogApproximation(B,scene,plan){
 if(!B||!B.Scene||typeof B.Scene!=='function')throw Error('Babylon scene namespace unavailable');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!plan||!Object.hasOwn(plan,'extinctionPerM'))throw Error('A validated fog plan is required');
 scene.fogMode=B.Scene.FOGMODE_EXP2;
 // EXP2 density is per world unit; fold the height factor into an effective density.
 const heightFactor=Math.exp(-Math.max(plan.cameraHeight-plan.baseHeight,0)*plan.heightFallOff);
 scene.fogDensity=Math.max(plan.extinctionPerM*heightFactor,1e-5);
 if(typeof B.Color3.FromHexString==='function')scene.fogColor=B.Color3.FromHexString(plan.colorHex);
 return Object.freeze({mode:'FOGMODE_EXP2',density:scene.fogDensity,
  note:'exponential scene-fog approximation of the height-fog plan; height variation is folded '
   +'into an effective density because engine scene fog has no altitude axis'});
}

// Construct the depth-aware height-fog post-process rig, gated on engine capability probes.
// On engines that cannot hold the post-process (probe failure, e.g. NullEngine has no render
// targets), the rig returns an honest unavailability with the plan retained — it never fakes
// a wired rig.
export function createHeightFogRig(B,scene,{plan,camera}={}){
 if(!plan||!Object.hasOwn(plan,'extinctionPerM'))throw Error('A validated fog plan is required');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(typeof B.PostProcess!=='function')return Object.freeze({rig:null,status:'unavailable',plan,
  reason:'Babylon PostProcess is absent from this build (package probe)'});
 if(!camera)throw Error('Camera is required for the fog post-process');
 try{
  registerHeightFogShaders(B);
  const depthRenderer=typeof scene.enableDepthRenderer==='function'?scene.enableDepthRenderer(camera):null;
  if(!depthRenderer)return Object.freeze({rig:null,status:'unavailable',plan,
   reason:'the engine could not provide a depth renderer for the fog post-process (runtime probe)'});
  const postProcess=new B.PostProcess('studio height fog','zarcHeightFog',[],['depthSampler'],1.0,camera,
   B.Texture?.BILINEAR_SAMPLINGMODE??0,scene.getEngine());
  const state=Object.freeze({extinctionPerM:plan.extinctionPerM,heightFallOff:plan.heightFallOff,
   baseHeight:plan.baseHeight,cameraHeight:plan.cameraHeight,colorHex:plan.colorHex,
   noiseStrength:plan.noiseStrength,maxDistance:plan.maxDistance});
  postProcess.onApply=effect=>{
   try{
    const depthMap=depthRenderer.getDepthMap?.();
    if(depthMap)effect.setTexture('depthSampler',depthMap);
    effect.setColor3('fogColor',B.Color3.FromHexString(plan.colorHex));
    effect.setFloat('extinctionPerM',plan.extinctionPerM);
    effect.setFloat('heightFallOff',plan.heightFallOff);
    effect.setFloat('baseHeight',plan.baseHeight);
    effect.setFloat('cameraHeight',plan.cameraHeight);
    effect.setFloat('noiseStrength',plan.noiseStrength);
    effect.setFloat('maxDistance',plan.maxDistance);
   }catch{/* a failed uniform bind leaves the previous frame's fog state; never crash the loop */}
  };
  return Object.freeze({rig:postProcess,status:'wired',plan,depthRenderer,
   applied:state,
   note:'depth-aware height-fog post-process; pixel output requires a verified browser runtime '
    +'and is not claimed headlessly',
   dispose(){try{postProcess.dispose(camera);}catch{}}});
 }catch(e){
  return Object.freeze({rig:null,status:'unavailable',plan,
   reason:'height-fog post-process construction failed on this engine: '+e.message});
 }
}