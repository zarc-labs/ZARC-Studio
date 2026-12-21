// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W1-RENDER: Babylon.js 7.54.3 feature helpers for the photorealistic stack.
// Every helper validates its inputs and throws an honest error when the installed engine
// lacks the capability, so callers can never present an unsupported feature as operational.
// These factories are testable headlessly with Babylon's NullEngine.
import {thinInstanceMatrices} from './render-config.mjs';

export {thinInstanceMatrices};

// Original analytic sky shader: single-scattering Rayleigh term plus a Henyey-Greenstein
// Mie phase, horizon density falloff and a bounded sun disc, plus a multiple-scattering
// integration: single scattering plus a truncated order expansion (orders 2..4 of repeated
// scattering) through a bounded scattering albedo. The expansion is truncated at order 4 and
// states its own ceiling — it is not a full radiative-transfer integration; the inventory
// records that ceiling. GLSL is exported so tests can assert the scattering terms exist, and
// sampleSkyMultiScatter below is the deterministic read-back reference for the same series.
export const SKY_SHADERS=Object.freeze({
 vertex:`precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDirection;
void main(void){
 vDirection=position;
 gl_Position=worldViewProjection*vec4(position,1.0);
}`,
 fragment:`precision highp float;
varying vec3 vDirection;
uniform vec3 sunDirection;
uniform float sunIntensity;
uniform float rayleighStrength;
uniform float mieStrength;
uniform float turbidity;
uniform float multiScatterStrength;
uniform vec3 zenithColor;
uniform vec3 horizonColor;
const float PI=3.141592653589793;
void main(void){
 vec3 direction=normalize(vDirection);
 vec3 sun=normalize(sunDirection);
 float height=clamp(direction.y,-1.0,1.0);
 float sunCos=clamp(dot(direction,sun),0.0,1.0);
 // Optical-depth approximation: atmosphere denser toward the horizon.
 float density=mix(1.0,0.12,clamp(height,0.0,1.0));
 // Rayleigh phase (3/(16pi))(1+cos^2) with a blue-weighted scatter coefficient.
 vec3 rayleighCoefficient=vec3(5.8,13.5,33.1)/33.1;
 float rayleighPhase=3.0/(16.0*PI)*(1.0+sunCos*sunCos);
 // Henyey-Greenstein Mie phase with turbidity-driven anisotropy.
 float g=clamp(0.78-turbidity*0.06,0.0,0.95);
 float miePhase=(1.0-g*g)/(4.0*PI*pow(max(1.0+g*g-2.0*g*sunCos,1.0e-4),1.5));
 vec3 sky=zenithColor*rayleighCoefficient*rayleighCoefficient*rayleighStrength*rayleighPhase*density;
 sky+=vec3(1.0,0.94,0.86)*mieStrength*miePhase*density*(0.35+0.65*pow(sunCos,6.0));
 // Multiple-scattering integration: single scattering plus a truncated order expansion
 // (orders 2..4 of repeated scattering). Each order couples the two single-scatter phases
 // through a bounded scattering albedo (min(0.92, 0.46*strength)), per-order density
 // attenuation and a forward wrap toward the sun. The expansion is truncated at order 4;
 // the remainder beyond order 4 is bounded by the albedo^4*density^5 term. This is an
 // integration of repeated scattering orders, not a full radiative transfer; the shader
 // states that ceiling instead of claiming more.
 float scatterAlbedo=min(0.92,0.46*multiScatterStrength);
 float scatterWrap=0.55+0.45*sunCos;
 float scatterPhase=rayleighPhase*miePhase;
 vec3 scatterCoeffs=vec3(0.55,0.68,0.95)*rayleighStrength*0.35+vec3(1.0,0.93,0.84)*mieStrength*0.22;
 vec3 multiScatter=scatterCoeffs*scatterWrap*scatterPhase*
  (scatterAlbedo*density*density
  +scatterAlbedo*scatterAlbedo*density*density*density
  +scatterAlbedo*scatterAlbedo*scatterAlbedo*density*density*density*density);
 sky+=multiScatter;
 // Horizon whitening and ground-hemisphere darkening.
 sky=mix(horizonColor,sky,clamp(height*3.0+0.18,0.0,1.0));
 sky*=mix(0.32,1.0,clamp(height*4.0+0.45,0.0,1.0));
 // Bounded sun disc plus tight forward glow.
 float disc=smoothstep(0.99965,0.99985,sunCos);
 sky+=vec3(1.0,0.97,0.90)*disc*sunIntensity;
 sky+=vec3(1.0,0.92,0.80)*pow(sunCos,900.0)*0.35*sunIntensity;
 gl_FragColor=vec4(sky,1.0);
}`});

export function registerProceduralSkyShaders(B){
 if(!B||!B.Effect||!B.Effect.ShadersStore)throw Error('Babylon shader store unavailable');
 B.Effect.ShadersStore.zarcSkyVertexShader=SKY_SHADERS.vertex;
 B.Effect.ShadersStore.zarcSkyFragmentShader=SKY_SHADERS.fragment;
 return Object.freeze(['zarcSky']);
}

export function createProceduralSky(B,scene,options={}){
 const {name='procedural sky',radius=400,sunDirection=[-.45,-1,.7],sunIntensity=1,rayleighStrength=1,mieStrength=.6,turbidity=1,multiScatterStrength=.35,
  zenithColor=[.16,.42,.9],horizonColor=[.72,.8,.92]}=options;
 if(!Number.isFinite(radius)||radius<10||radius>2000)throw Error('Invalid sky radius');
 if(!Array.isArray(sunDirection)||sunDirection.length!==3||!sunDirection.every(Number.isFinite))throw Error('Invalid sun direction');
 for(const [key,value] of Object.entries({sunIntensity,rayleighStrength,mieStrength,turbidity})){
  if(!Number.isFinite(value)||value<0||value>10)throw Error('Invalid sky parameter '+key);}
 if(!Number.isFinite(multiScatterStrength)||multiScatterStrength<0||multiScatterStrength>2)throw Error('Invalid sky parameter multiScatterStrength');
 for(const color of [zenithColor,horizonColor]){
  if(!Array.isArray(color)||color.length!==3||!color.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Invalid sky colour');}
 registerProceduralSkyShaders(B);
 const mesh=B.MeshBuilder.CreateSphere(name,{diameter:radius*2,segments:24,sideOrientation:B.Mesh.BACKSIDE},scene);
 mesh.isPickable=false;mesh.infiniteDistance=true;mesh.doNotSyncBoundingInfo=true;
 const material=new B.ShaderMaterial(name+' material',scene,{vertex:'zarcSky',fragment:'zarcSky'},
  {attributes:['position'],uniforms:['worldViewProjection','sunDirection','sunIntensity','rayleighStrength','mieStrength','turbidity','multiScatterStrength','zenithColor','horizonColor']});
 const sun=new B.Vector3(...sunDirection).normalize();
 material.setVector3('sunDirection',sun);
 material.setFloat('sunIntensity',sunIntensity);material.setFloat('rayleighStrength',rayleighStrength);
 material.setFloat('mieStrength',mieStrength);material.setFloat('turbidity',turbidity);
 material.setFloat('multiScatterStrength',multiScatterStrength);
 material.setColor3('zenithColor',new B.Color3(...zenithColor));material.setColor3('horizonColor',new B.Color3(...horizonColor));
 material.backFaceCulling=true;material.fogEnabled=false;
 mesh.material=material;
 return {mesh,material,
  setSun(direction){if(!Array.isArray(direction)||direction.length!==3||!direction.every(Number.isFinite))throw Error('Invalid sun direction');
   material.setVector3('sunDirection',new B.Vector3(...direction).normalize());return this;},
  setParameter(key,value){if(!['sunIntensity','rayleighStrength','mieStrength','turbidity','multiScatterStrength'].includes(key))throw Error('Unknown sky parameter');
   if(!Number.isFinite(value)||value<0||value>(key==='multiScatterStrength'?2:10))throw Error('Invalid sky parameter value');material.setFloat(key,value);return this;},
  dispose(){mesh.dispose();material.dispose();}};
}

// Deterministic reference for the multiple-scattering series carried by SKY_SHADERS.fragment:
// the same albedo clamp (min(0.92, 0.46*strength)), forward wrap (0.55+0.45*sunCos), phase
// product, scatter coefficients and order-2..4 density expansion, computed per RGB channel.
// NullEngine cannot execute GLSL, so this reference plus the pinned shader source and the
// material uniform read-back form the documented read-back criteria for the term. Validation
// mirrors createProceduralSky so refusals stay honest.
export function sampleSkyMultiScatter(options={},direction=[0,1,0]){
 const {sunDirection=[-.45,-1,.7],turbidity=1,rayleighStrength=1,mieStrength=.6,multiScatterStrength=.35}=options;
 if(!Array.isArray(sunDirection)||sunDirection.length!==3||!sunDirection.every(Number.isFinite))throw Error('Invalid sun direction');
 if(!Array.isArray(direction)||direction.length!==3||!direction.every(Number.isFinite))throw Error('Invalid view direction');
 for(const [key,value] of Object.entries({rayleighStrength,mieStrength,turbidity})){
  if(!Number.isFinite(value)||value<0||value>10)throw Error('Invalid sky parameter '+key);}
 if(!Number.isFinite(multiScatterStrength)||multiScatterStrength<0||multiScatterStrength>2)throw Error('Invalid sky parameter multiScatterStrength');
 const sunLength=Math.hypot(...sunDirection);
 if(!(sunLength>0))throw Error('Invalid sun direction');
 const directionLength=Math.hypot(...direction);
 if(!(directionLength>0))throw Error('Invalid view direction');
 const sun=sunDirection.map(value=>value/sunLength);
 const view=direction.map(value=>value/directionLength);
 const height=Math.min(1,Math.max(-1,view[1]));
 const sunCos=Math.min(1,Math.max(0,view[0]*sun[0]+view[1]*sun[1]+view[2]*sun[2]));
 // Optical-depth approximation: atmosphere denser toward the horizon (shader mix(1.0,0.12,..)).
 const density=1.0+(0.12-1.0)*Math.min(1,Math.max(0,height));
 // Rayleigh phase (3/(16pi))(1+cos^2); Henyey-Greenstein Mie phase with turbidity anisotropy.
 const rayleighPhase=3.0/(16.0*Math.PI)*(1.0+sunCos*sunCos);
 const g=Math.min(0.95,Math.max(0.0,0.78-turbidity*0.06));
 const miePhase=(1.0-g*g)/(4.0*Math.PI*Math.pow(Math.max(1.0+g*g-2.0*g*sunCos,1.0e-4),1.5));
 const albedo=Math.min(0.92,0.46*multiScatterStrength);
 const wrap=0.55+0.45*sunCos;
 const phase=rayleighPhase*miePhase;
 const coefficients=[0.55*rayleighStrength*0.35+1.0*mieStrength*0.22,
  0.68*rayleighStrength*0.35+0.93*mieStrength*0.22,
  0.95*rayleighStrength*0.35+0.84*mieStrength*0.22];
 const orders=[albedo*density*density,
  albedo*albedo*density*density*density,
  albedo*albedo*albedo*density*density*density*density];
 const orderSum=orders[0]+orders[1]+orders[2];
 const total=coefficients.map(coefficient=>coefficient*wrap*phase*orderSum);
 return Object.freeze({sunCos,density,rayleighPhase,miePhase,albedo,wrap,phase,
  coefficients:Object.freeze(coefficients),orders:Object.freeze(orders),total:Object.freeze(total)});
}

// DefaultRenderingPipeline 7.54.3 exposes depthOfField (verified against the installed package);
// it exposes no motion blur. Focus distance is expressed in millimetres like Babylon expects.
export function configureDepthOfField(pipeline,{enabled=true,focusDistanceMm=6000,focalLengthMm=50,fStop=2.8,blurLevel=1}={}){
 if(!pipeline||typeof pipeline!=='object')throw Error('Rendering pipeline is required');
 if(!pipeline.depthOfField||typeof pipeline.depthOfField!=='object')throw Error('Pipeline lacks depth-of-field support in this engine build');
 if(!Number.isFinite(focusDistanceMm)||focusDistanceMm<=0||focusDistanceMm>100000)throw Error('Invalid focus distance');
 if(!Number.isFinite(focalLengthMm)||focalLengthMm<=0||focalLengthMm>2000)throw Error('Invalid focal length');
 if(!Number.isFinite(fStop)||fStop<=0||fStop>64)throw Error('Invalid aperture');
 if(!Number.isInteger(blurLevel)||blurLevel<0||blurLevel>2)throw RangeError('Invalid depth-of-field blur level');
 pipeline.depthOfFieldEnabled=Boolean(enabled);
 if(enabled){
  pipeline.depthOfField.focusDistance=focusDistanceMm;
  pipeline.depthOfField.focalLength=focalLengthMm;
  pipeline.depthOfField.fStop=fStop;
  pipeline.depthOfFieldBlurLevel=blurLevel;
 }
 return Object.freeze({enabled:Boolean(enabled),focusDistanceMm,focalLengthMm,fStop,blurLevel});
}

export function createVolumetricScattering(B,scene,camera,emitter,options={}){
 const {name='volumetric scattering',ratio=1,samples=80,exposure=.28,decay=.96,weight=.32,intensity=.8}=options;
 if(typeof B.VolumetricLightScatteringPostProcess!=='function')throw Error('Engine lacks volumetric light scattering in this build');
 if(!camera||!emitter)throw Error('Camera and emitter mesh are required');
 if(!Number.isFinite(ratio)||ratio<=0||ratio>4)throw Error('Invalid scattering ratio');
 if(!Number.isInteger(samples)||samples<16||samples>256)throw RangeError('Invalid scattering sample budget');
 for(const [key,value] of Object.entries({exposure,decay,weight,intensity})){
  if(!Number.isFinite(value)||value<0||value>10)throw Error('Invalid scattering parameter '+key);}
 const postProcess=new B.VolumetricLightScatteringPostProcess(name,ratio,camera,emitter,samples,B.Texture.BILINEAR_SAMPLINGMODE,scene.getEngine(),false);
 postProcess.exposure=exposure;postProcess.decay=decay;postProcess.weight=weight;
 return {postProcess,
  setIntensity(value){if(!Number.isFinite(value)||value<0||value>10)throw Error('Invalid scattering intensity');postProcess.weight=value;},
  dispose(){try{postProcess.dispose(camera);}catch{}}};
}

export function attachReflectionProbe(B,scene,options={}){
 const {name='studio reflection probe',size=128,meshes=[],refreshRate=1}=options;
 if(typeof B.ReflectionProbe!=='function')throw Error('Engine lacks reflection probes in this build');
 if(![32,64,128,256,512].includes(size))throw RangeError('Invalid probe cube size');
 if(!Number.isInteger(refreshRate)||refreshRate<0||refreshRate>2)throw RangeError('Invalid probe refresh rate');
 const probe=new B.ReflectionProbe(name,size,scene);
 for(const mesh of meshes)if(mesh)probe.renderList.push(mesh);
 probe.refreshRate=refreshRate;
 return {probe,
  addMesh(mesh){if(!mesh)throw Error('Probe mesh is required');probe.renderList.push(mesh);},
  removeMesh(mesh){const at=probe.renderList.indexOf(mesh);if(at>=0)probe.renderList.splice(at,1);},
  dispose(){try{probe.dispose();}catch{}}};
}

// Real Babylon decals projected onto the source surface, replacing a painted ground blob.
// The caller supplies the occlusion texture (a DynamicTexture in the browser renderer).
export function createContactDecals(B,scene,{ground,positions,texture,name='contact decal',size=[1.15,.65]}={}){
 if(!ground||typeof ground!=='object')throw Error('Decal source surface is required');
 if(!Array.isArray(positions)||!positions.length||positions.length>64)throw Error('Invalid decal position list');
 if(!texture)throw Error('Decal occlusion texture is required');
 if(!Array.isArray(size)||size.length!==2||!size.every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid decal size');
 const material=new B.StandardMaterial(name+' material',scene);
 material.diffuseColor=B.Color3.Black();material.specularColor=B.Color3.Black();
 material.disableLighting=true;material.opacityTexture=texture;material.backFaceCulling=false;material.zOffset=-2;
 const meshes=positions.map((position,i)=>{
  if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))throw Error('Invalid decal position');
  const decal=B.CreateDecal(name+' '+i,ground,{position:new B.Vector3(...position),normal:new B.Vector3(0,1,0),size:new B.Vector3(size[0],size[1],1)});
  decal.material=material;decal.isPickable=false;decal.receiveShadows=false;
  return decal;});
 return {meshes,material,
  setEnabled(enabled){for(const decal of meshes)decal.setEnabled(Boolean(enabled));},
  dispose(){for(const decal of meshes)decal.dispose();material.dispose();}};
}

// PBR sub-surface refraction for glass against the current environment cube.
export function configureGlassRefraction(material,{enabled,indexOfRefraction=1.52,refractionTexture=null,refractionIntensity=.85}={}){
 if(!material||!material.subSurface)throw Error('Material lacks sub-surface configuration');
 if(!Number.isFinite(indexOfRefraction)||indexOfRefraction<1||indexOfRefraction>3)throw Error('Invalid index of refraction');
 if(!Number.isFinite(refractionIntensity)||refractionIntensity<0||refractionIntensity>2)throw Error('Invalid refraction intensity');
 material.subSurface.isRefractionEnabled=Boolean(enabled);
 if(enabled){
  material.subSurface.volumeIndexOfRefraction=indexOfRefraction;
  material.subSurface.refractionIntensity=refractionIntensity;
  if(refractionTexture)material.subSurface.refractionTexture=refractionTexture;
 }
 return Object.freeze({enabled:Boolean(enabled),indexOfRefraction,refractionIntensity,textureBound:Boolean(enabled&&refractionTexture)});
}

// PBR sub-surface translucency approximation for interior/soft materials.
export function configureSubsurface(material,{enabled,intensity=.45,tint=null}={}){
 if(!material||!material.subSurface)throw Error('Material lacks sub-surface configuration');
 if(!Number.isFinite(intensity)||intensity<0||intensity>4)throw Error('Invalid translucency intensity');
 material.subSurface.isTranslucencyEnabled=Boolean(enabled);
 if(enabled){
  material.subSurface.translucencyIntensity=intensity;
  if(tint)material.subSurface.translucencyColor=tint;
 }
 return Object.freeze({enabled:Boolean(enabled),intensity,tint:tint??null});
}

// Enhanced automotive paint: clear coat plus a sheen lobe as a multi-lobe approximation.
// True flip-flop multi-lobe paint is not implemented; the inventory records this as partial.
export function configureAutomotivePaint(B,material,{enhanced=false,clearCoatIntensity=.75,clearCoatRoughness=.08,sheenIntensity=.3,sheenColor='#9fc4e8'}={}){
 if(!B||!B.Color3||typeof B.Color3.FromHexString!=='function')throw Error('Babylon colour namespace unavailable');
 if(!material||!material.clearCoat)throw Error('Material lacks clear-coat configuration');
 if(!Number.isFinite(clearCoatIntensity)||clearCoatIntensity<0||clearCoatIntensity>1)throw Error('Invalid clear-coat intensity');
 if(!Number.isFinite(clearCoatRoughness)||clearCoatRoughness<0||clearCoatRoughness>1)throw Error('Invalid clear-coat roughness');
 if(!Number.isFinite(sheenIntensity)||sheenIntensity<0||sheenIntensity>2)throw Error('Invalid sheen intensity');
 material.clearCoat.isEnabled=true;
 material.clearCoat.intensity=clearCoatIntensity;
 material.clearCoat.roughness=clearCoatRoughness;
 if(material.sheen){
  material.sheen.isEnabled=Boolean(enhanced);
  if(enhanced){material.sheen.intensity=sheenIntensity;material.sheen.color=B.Color3.FromHexString(sheenColor);}
 }
 return Object.freeze({enhanced:Boolean(enhanced),clearCoatIntensity,clearCoatRoughness,sheenIntensity});
}

// ---------------------------------------------------------------------------
// R1 closure (mission S05-16): bounded volumetric fog. Two honest surfaces:
//  1. native engine fog (scene.fogMode exponential/linear) — the engine's own
//     distance-fog feature, fully read-back testable on NullEngine;
//  2. a height-fog + noise screen-space post-process over the render output.
// This is a bounded approximation: screen-space height banding plus value-noise
// modulation. It is NOT a raymarched volumetric fog integration and never claims
// participating-media scattering; light scattering (S05-15) is a separate feature.
export const FOG_SHADERS=Object.freeze({
 fragment:`precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float heightFallOff;
uniform float noiseScale;
uniform float noiseAmount;
uniform float time;
// Bounded value noise (hash lattice + smooth interpolation), two octaves.
float zarcHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float zarcNoise(vec2 p){
 vec2 cell=floor(p);vec2 frac=fract(p);frac=frac*frac*(3.0-2.0*frac);
 return mix(mix(zarcHash(cell),zarcHash(cell+vec2(1.0,0.0)),frac.x),
            mix(zarcHash(cell+vec2(0.0,1.0)),zarcHash(cell+vec2(1.0,1.0)),frac.x),frac.y);}
void main(void){
 vec4 sceneColor=texture2D(textureSampler,vUV);
 // Screen-space height coordinate: fog denser toward the bottom of the frame.
 float height=clamp(vUV.y,0.0,1.0);
 float band=exp(-height*heightFallOff*4.0);
 // Noise modulation (bounded drift); noiseAmount=0 yields a clean band fog.
 float n=zarcNoise(vUV*noiseScale+vec2(time*0.015,time*0.007));
 n=mix(1.0,n,clamp(noiseAmount,0.0,1.0));
 float fog=clamp(fogDensity*band*n,0.0,1.0);
 // Approximation ceiling: height-band fog + noise, not raymarched volumetrics.
 gl_FragColor=vec4(mix(sceneColor.rgb,fogColor,fog),sceneColor.a);
}`});

export function registerHeightFogShaders(B){
 if(!B||!B.Effect||!B.Effect.ShadersStore)throw Error('Babylon shader store unavailable');
 B.Effect.ShadersStore.zarcHeightFogFragmentShader=FOG_SHADERS.fragment;
 return Object.freeze(['zarcHeightFog']);
}

const fogColor3=(value)=>{
 if(!Array.isArray(value)||value.length!==3||!value.every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Invalid fog colour');
 return Object.freeze([...value]);};

// Validate a height-fog post-process configuration. Every coefficient is bounded;
// the returned record states the approximation ceiling.
export function validateHeightFogConfiguration(config={}){
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Invalid fog configuration');
 const color=fogColor3(config.color??[.62,.7,.82]);
 for(const [key,value,min,max] of [
  ['fog density',config.density??.35,0,1],
  ['height fall-off',config.heightFallOff??1.2,0,10],
  ['noise scale',config.noiseScale??6,1,128],
  ['noise amount',config.noiseAmount??0.45,0,1]]){
  if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+key);}
 return Object.freeze({color,density:config.density??.35,heightFallOff:config.heightFallOff??1.2,
  noiseScale:config.noiseScale??6,noiseAmount:config.noiseAmount??0.45,
  note:'bounded height-band fog + value-noise approximation; not a raymarched volumetric integration'});
}

// Build the height-fog + noise post-process on a real camera. Headless-constructible on
// NullEngine (a plain PostProcess with a registered shader); pixel behaviour is only
// meaningful on a real WebGL runtime and is never claimed headlessly.
export function createHeightFogPostProcess(B,camera,options={}){
 if(!camera||typeof camera!=='object')throw Error('Camera is required');
 const validated=validateHeightFogConfiguration(options);
 let density=validated.density;
 registerHeightFogShaders(B);
 const postProcess=new B.PostProcess('zarc height fog','zarcHeightFog',['fogColor','fogDensity','heightFallOff','noiseScale','noiseAmount','time'],[1],null,camera);
 // Babylon 7 binds post-process uniforms through onApplyObservable (onApply is not a settable
 // property in 7.54.3); the closure reads the mutable density on every apply.
 postProcess.onApplyObservable.add(effect=>{
  effect.setColor3('fogColor',new B.Color3(...validated.color));
  effect.setFloat('fogDensity',density);
  effect.setFloat('heightFallOff',validated.heightFallOff);
  effect.setFloat('noiseScale',validated.noiseScale);
  effect.setFloat('noiseAmount',validated.noiseAmount);
  effect.setFloat('time',performanceNowSeconds());
 });
 return {postProcess,configuration:validated,
  setDensity(value){if(!Number.isFinite(value)||value<0||value>1)throw Error('Invalid fog density');density=value;},
  density(){return density;},
  dispose(){try{postProcess.dispose(camera);}catch{}}};
}

// Native engine fog (Babylon scene.fogMode): exponential or linear distance fog.
// Pure engine state with full read-back; testable on NullEngine.
export function applyNativeSceneFog(B,scene,config={}){
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 const mode=config.mode??'exponential';
 if(!['exponential','linear','off'].includes(mode))throw Error('Unknown fog mode: '+String(mode));
 if(mode==='off'){scene.fogMode=B.Scene.FOGMODE_NONE;return Object.freeze({mode:'off',enabled:false});}
 const color=fogColor3(config.color??[.62,.7,.82]);
 if(mode==='exponential'){
  if(!Number.isFinite(config.density??.04)||config.density<0||config.density>.5)throw Error('Invalid fog density');
  scene.fogMode=B.Scene.FOGMODE_EXP2;scene.fogColor=new B.Color3(...color);scene.fogDensity=config.density??.04;
  return Object.freeze({mode,enabled:true,color,color3:[...color],density:config.density??.04});
 }
 if(!Number.isFinite(config.start??6)||config.start<0||config.start>200)throw Error('Invalid fog start');
 if(!Number.isFinite(config.end??40)||config.end<=config.start||config.end>500)throw Error('Invalid fog end');
 scene.fogMode=B.Scene.FOGMODE_LINEAR;scene.fogColor=new B.Color3(...color);
 scene.fogStart=config.start??6;scene.fogEnd=config.end??40;
 return Object.freeze({mode,enabled:true,color:[...color],start:config.start??6,end:config.end??40});
}

function performanceNowSeconds(){
 try{return typeof performance!=='undefined'&&Number.isFinite(performance.now())?performance.now()/1000:0;}catch{return 0;}
}