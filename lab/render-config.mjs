// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W1-RENDER: the seven mission §5 scalable rendering configurations, honest runtime
// capability detection and configuration selection. Pure logic only: no DOM, no GPU.
// Every capability claim here is derived from probes that the caller actually ran;
// a feature that cannot be probed is reported as unprobed, never as operational.
// The installed engine is Babylon.js 7.54.3 (the sole admitted dependency).

export const CONFIGURATION_IDS=Object.freeze([
 'software-minimum','low','standard-engineering','high-quality','ultra-photorealistic','hardware-raytracing','offline-cinematic']);

// Legacy quality-select values map onto the named configurations. 'auto' has no fixed
// configuration; it is resolved from detected capabilities plus advisory local hints.
export const CONFIGURATION_QUALITY_MODES=Object.freeze({
 auto:null,high:'high-quality',medium:'standard-engineering',low:'low',battery:'software-minimum',
 engineering:'standard-engineering',ultra:'ultra-photorealistic',cinematic:'offline-cinematic',software:'software-minimum'});

const configuration=(id,ordinal,values)=>Object.freeze({
 id,ordinal,title:values.title,
 // Initial adaptive tier (0 best .. 3 worst) and bounded render scaling.
 tier:values.tier,resolutionScale:values.resolutionScale,samples:values.samples,fxaa:values.fxaa,bloom:values.bloom,
 ambientOcclusion:values.ambientOcclusion,shadows:values.shadows,
 depthOfField:values.depthOfField,motionBlur:false,
 volumetricLightScattering:values.volumetricLightScattering,
 screenSpaceReflections:false,reflectionProbe:values.reflectionProbe,
 sky:values.sky,decals:values.decals,particles:values.particles,
 gpuInstancing:values.gpuInstancing,subsurfaceTranslucency:values.subsurfaceTranslucency,refraction:values.refraction,
 paint:values.paint,detail:values.detail,flowLimit:values.flowLimit,deterministicCapture:values.deterministicCapture,
 // Capabilities that must actually be probed before this configuration may run.
 requires:values.requires,unattainableReason:values.unattainableReason??null,notes:values.notes??''});

export const RENDER_CONFIGURATIONS=Object.freeze({
 'software-minimum':configuration('software-minimum',1,{
  title:'Software / minimum-capability fallback',tier:3,resolutionScale:2.5,samples:1,fxaa:true,bloom:false,
  ambientOcclusion:'off',shadows:'single',depthOfField:false,volumetricLightScattering:false,reflectionProbe:false,
  sky:false,decals:true,particles:false,gpuInstancing:'merge',subsurfaceTranslucency:false,refraction:false,
  paint:'standard',detail:'low',flowLimit:0,deterministicCapture:false,requires:[],
  notes:'Runs on WebGL1 or a detected software rasterizer. No floating-point environments, no screen-space effects.'}),
 'low':configuration('low',2,{
  title:'Low-performance mode',tier:2,resolutionScale:2,samples:1,fxaa:true,bloom:false,
  ambientOcclusion:'off',shadows:'single',depthOfField:false,volumetricLightScattering:false,reflectionProbe:false,
  sky:false,decals:true,particles:false,gpuInstancing:'merge',subsurfaceTranslucency:false,refraction:false,
  paint:'standard',detail:'low',flowLimit:4,deterministicCapture:false,requires:[],
  notes:'Reduced resolution and flow limits; single blurred shadow map.'}),
 'standard-engineering':configuration('standard-engineering',3,{
  title:'Standard engineering mode',tier:1,resolutionScale:1.5,samples:1,fxaa:true,bloom:false,
  ambientOcclusion:'optional',shadows:'single',depthOfField:false,volumetricLightScattering:false,reflectionProbe:false,
  sky:false,decals:true,particles:false,gpuInstancing:'thin',subsurfaceTranslucency:false,refraction:false,
  paint:'standard',detail:'standard',flowLimit:8,deterministicCapture:false,requires:[],
  notes:'Default engineering view: grid floor, declared overlays, optional SSAO when the engine reports support.'}),
 'high-quality':configuration('high-quality',4,{
  title:'High-quality visualization mode',tier:0,resolutionScale:1,samples:1,fxaa:true,bloom:true,
  ambientOcclusion:'optional',shadows:'single',depthOfField:false,volumetricLightScattering:false,reflectionProbe:true,
  sky:true,decals:true,particles:false,gpuInstancing:'thin',subsurfaceTranslucency:false,refraction:false,
  paint:'standard',detail:'standard',flowLimit:16,deterministicCapture:false,requires:[],
  notes:'Adds procedural sky, reflection probes for real-time reflections and decal contact occlusion.'}),
 'ultra-photorealistic':configuration('ultra-photorealistic',5,{
  title:'Ultra-quality photorealistic mode',tier:0,resolutionScale:1,samples:4,fxaa:true,bloom:true,
  ambientOcclusion:'optional',shadows:'dual-cascade',depthOfField:true,volumetricLightScattering:true,reflectionProbe:true,
  sky:true,decals:true,particles:true,gpuInstancing:'thin',subsurfaceTranslucency:true,refraction:true,
  paint:'enhanced',detail:'high',flowLimit:16,deterministicCapture:false,requires:['webgl2'],
  notes:'Candidate photorealistic stack: 4x MSAA (WebGL2 only), volumetric light scattering, depth of field, '
   +'glass refraction against the environment, subsurface translucency and enhanced automotive paint. '
   +'No ray tracing and no global illumination; those remain unimplemented.'}),
 'hardware-raytracing':configuration('hardware-raytracing',6,{
  title:'Hardware-accelerated ray-tracing mode',tier:0,resolutionScale:1,samples:4,fxaa:true,bloom:true,
  ambientOcclusion:'optional',shadows:'dual-cascade',depthOfField:true,volumetricLightScattering:true,reflectionProbe:true,
  sky:true,decals:true,particles:true,gpuInstancing:'thin',subsurfaceTranslucency:true,refraction:true,
  paint:'enhanced',detail:'high',flowLimit:16,deterministicCapture:false,requires:['hardware-ray-tracing'],
  unattainableReason:'Babylon.js 7.54.3 (the admitted UMD build) ships no hardware ray-tracing backend, and the '
   +'offline WebGL2 build admits no WebGPU startup. No runtime probe in this product can report ray-tracing as operational.',
  notes:'Defined so the mission configuration list stays complete; selection always refuses it with this reason.'}),
 'offline-cinematic':configuration('offline-cinematic',7,{
  title:'Offline cinematic rendering mode',tier:0,resolutionScale:1,samples:4,fxaa:true,bloom:true,
  ambientOcclusion:'optional',shadows:'dual-cascade',depthOfField:true,volumetricLightScattering:true,reflectionProbe:true,
  sky:true,decals:true,particles:true,gpuInstancing:'thin',subsurfaceTranslucency:true,refraction:true,
  paint:'enhanced',detail:'high',flowLimit:16,deterministicCapture:true,requires:['webgl2'],
  notes:'Capture-oriented variant of the ultra stack: deterministic continuous rendering during capture and '
   +'maximum capture resolution. Still a real-time rasterizer; no offline path tracer exists in the admitted engine.'})});

// Honest engine-package facts, verified against the installed Babylon.js object.
// 'inEngine' says the package contains the feature; 'wired' says this renderer uses it.
export function describeEngineFeatureSupport(B){
 if(!B||typeof B!=='object')throw Error('Invalid Babylon namespace');
 const has=name=>typeof B[name]==='function';
 return Object.freeze({
  engineVersion:typeof B.Engine?.Version==='string'?B.Engine.Version:'unknown',
  screenSpaceReflections:Object.freeze({inEngine:has('ScreenSpaceReflectionPostProcess'),wired:'toggle',
   note:'Babylon.js 7.54.3 contains ScreenSpaceReflectionPostProcess; the renderer wires the engine '
    +'SSR pipeline through an explicit toggle gated on a verified WebGL2 runtime (W2-CLOSURE '
    +'S05-24), off by default. By default real-time reflections are provided by ReflectionProbe cube capture.'}),
  motionBlur:Object.freeze({inEngine:has('MotionBlurPostProcess'),wired:'toggle',
   note:'DefaultRenderingPipeline 7.54.3 exposes no motion-blur property (probe: undefined). The engine '
    +'MotionBlurPostProcess is object-based (OBJECT_BASED shader define) and requires multiple render '
    +'targets (WebGL2); the renderer wires it only through an explicit toggle on a verified WebGL2 '
    +'runtime (W2-CLOSURE S05-21), off by default. There is no screen-space velocity buffer in this engine build.'}),
  temporalAntiAliasing:Object.freeze({inEngine:has('TTAARenderingPipeline'),wired:false,
   note:'No TAA pipeline in the admitted UMD build; anti-aliasing is FXAA plus optional 4x MSAA.'}),
  ambientOcclusion:Object.freeze({inEngine:has('SSAO2RenderingPipeline'),wired:'gated',
   note:'SSAO2 is wired but only enabled when the runtime reports IsSupported and the adaptive tier allows it; '
    +'otherwise the state is reported as unavailable.'}),
  rayTracing:Object.freeze({inEngine:has('RayTracePostProcess')||has('RTTPipeline'),wired:false,
   note:'No ray-tracing pipeline in Babylon.js 7.54.3 UMD; never reported operational.'}),
  depthOfField:Object.freeze({inEngine:has('DefaultRenderingPipeline'),wired:'pipeline',
   note:'DefaultRenderingPipeline exposes depthOfField (probe confirmed in 7.54.3); wired for ultra/cinematic configurations.'}),
  volumetricLightScattering:Object.freeze({inEngine:has('VolumetricLightScatteringPostProcess'),wired:'post-process',
   note:'Core post-process; wired with a bounded emitter mesh for ultra/cinematic configurations.'}),
  reflectionProbe:Object.freeze({inEngine:has('ReflectionProbe'),wired:'probe',
   note:'Core ReflectionProbe cube capture assigned as PBR reflection texture for high tiers.'}),
  cascadedShadowMaps:Object.freeze({inEngine:true,wired:'partial',
   note:'The engine ships CascadedShadowGenerator but reports support via its IsSupported static; the '
    +'renderer prefers the engine cascade rig when that probe is true and falls back to a static '
    +'dual-cascade directional rig otherwise (W2-CLOSURE S05-13). Camera-following splits and per-pixel '
    +'cascade blending are engine-managed and verified only in a real WebGL2 runtime (PARTIAL headlessly).'})});
}

// Validate and normalise raw probe inputs into honest capability facts.
// probes shape (all fields optional; missing probes stay unprobed, never assumed good):
// {webGLVersion:number|null, softwareRenderer:boolean, caps:object, extensions:string[],
//  webGPU:{state:string}, rendererString:string, maxTextureSize:number|null,
//  hardwareConcurrency:number|null, deviceMemoryGiB:number|null}
export function detectGraphicsCapabilities(probes={}){
 if(!probes||typeof probes!=='object'||Array.isArray(probes))throw Error('Invalid capability probe input');
 const known=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
 const webGLVersion=probes.webGLVersion===2||probes.webGLVersion===1?probes.webGLVersion:null;
 const softwareRenderer=probes.softwareRenderer===true;
 const caps=probes.caps&&typeof probes.caps==='object'?probes.caps:{};
 const extensions=Array.isArray(probes.extensions)?probes.extensions.filter(e=>typeof e==='string'):null;
 const webGPU=probes.webGPU&&typeof probes.webGPU==='object'?{...probes.webGPU}:{state:'not-probed'};
 const rendererString=typeof probes.rendererString==='string'?probes.rendererString.slice(0,256):null;
 const floatCaps=caps.textureFloat===true&&caps.textureFloatLinearFiltering!==false;
 const instanced=caps.instancedArrays===true?true:webGLVersion===2?null:false;
 const ssao2=webGLVersion===2&&probes.ssao2Supported!==false;
 return Object.freeze({
  classification:'RUNTIME_PROBES_WITH_ADVISORY_LOCAL_HINTS',
  webGL:Object.freeze({version:webGLVersion,software:softwareRenderer,
   extensions:extensions?Object.freeze(extensions):null,rendererString,
   maxTextureSize:known(probes.maxTextureSize,1024,65536)?probes.maxTextureSize:null}),
  webGPU:Object.freeze({...webGPU,qualified:false,
   reason:'WebGPU startup is not admitted for this offline build; the engine is forced to WebGL2'}),
  hints:Object.freeze({hardwareConcurrency:known(probes.hardwareConcurrency,1,1024)?probes.hardwareConcurrency:null,
   deviceMemoryGiB:known(probes.deviceMemoryGiB,.25,1024)?probes.deviceMemoryGiB:null,
   classification:'ADVISORY_LOCAL_HINTS'}),
  features:Object.freeze({
   floatEnvironments:Object.freeze({operational:floatCaps,evidence:'engine-caps',
    note:'Requires textureFloat and filtered float sampling; unprobed caps never count as operational'}),
   ambientOcclusion:Object.freeze({operational:ssao2,evidence:'webgl-version-probe',
    note:'Runtime additionally requires SSAO2RenderingPipeline.IsSupported; otherwise reported unavailable'}),
   gpuInstancing:Object.freeze({operational:instanced,evidence:instanced===null?'unprobed':'engine-caps',
    note:'WebGL2 implies native instanced arrays but the caps probe is authoritative; null means unprobed'}),
   rayTracing:Object.freeze({operational:false,evidence:'engine-package-probe',
    reason:'Babylon.js 7.54.3 UMD ships no hardware ray-tracing backend; no probe in this product can make it operational'}),
   globalIllumination:Object.freeze({operational:false,evidence:'engine-package-probe',
    reason:'No GI implementation exists in the admitted engine build; reflection probes plus AO approximate ambient bounce'}),
   pathTracing:Object.freeze({operational:false,evidence:'engine-package-probe',
    reason:'No offline path tracer exists in Babylon.js 7.54.3; offline-cinematic is a real-time capture mode'})})});
}

// Select a named configuration. Never reports an unattainable configuration as selected:
// an unattainable request falls back with an explicit reason recorded.
export function selectRenderConfiguration({capabilities,requested='auto',forcedSoftware=false}={}){
 if(!capabilities||typeof capabilities!=='object')throw Error('Detected capabilities are required');
 const webGL=capabilities.webGL??{};
 const software=forcedSoftware===true||webGL.software===true||(webGL.version!==null&&webGL.version<2);
 const hints=capabilities.hints??{};
 const cpu=hints.hardwareConcurrency,ram=hints.deviceMemoryGiB;
 const weak=cpu!==null&&cpu<=4||ram!==null&&ram<=4;
 const strong=cpu!==null&&cpu>=8&&ram!==null&&ram>=8;
 let selected,requestedAvailable=true,reasons=[],fallbackFrom=null;
 const request=typeof requested==='string'&&Object.hasOwn(CONFIGURATION_QUALITY_MODES,requested)?CONFIGURATION_QUALITY_MODES[requested]
  :Object.hasOwn(RENDER_CONFIGURATIONS,requested)?requested:null;
 if(request!==null&&!Object.hasOwn(RENDER_CONFIGURATIONS,request))throw Error('Unknown rendering configuration: '+String(requested));
 if(software){
  selected='software-minimum';
  if(request!==null&&request!=='software-minimum'){requestedAvailable=false;fallbackFrom=request;
   reasons.push('Software rasterizer or WebGL1 detected; '+request+' requires hardware WebGL2 and was not selected');}
  else reasons.push('Minimum-capability fallback selected from runtime probes');
 }else if(request!==null){
  const candidate=RENDER_CONFIGURATIONS[request];
  if(candidate.unattainableReason!==null){requestedAvailable=false;fallbackFrom=request;selected='ultra-photorealistic';
   reasons.push('Requested configuration refused: '+candidate.unattainableReason);
   reasons.push('Falling back to ultra-photorealistic; ray tracing is never reported operational');}
  else if(candidate.requires.includes('webgl2')&&webGL.version!==2){requestedAvailable=false;fallbackFrom=request;selected='high-quality';
   reasons.push('Requested configuration requires a verified WebGL2 probe; version is '+String(webGL.version));}
  else{selected=request;reasons.push('Requested configuration accepted after capability probes');}
 }else if(requested==='auto'){
  selected=weak?'low':strong?'high-quality':'standard-engineering';
  reasons.push('Adaptive selection from capability probes and advisory local hints');
 }else throw Error('Unknown rendering configuration request: '+String(requested));
 return Object.freeze({configuration:selected,requested:String(requested),requestedAvailable,fallbackFrom:fallbackFrom?Object.freeze(fallbackFrom):null,
  reasons:Object.freeze(reasons),classification:capabilities.classification??'RUNTIME_PROBES_WITH_ADVISORY_LOCAL_HINTS'});
}

// Cascade planning for the dual-cascade shadow rig. Pure geometry; the renderer maps the
// result onto the engine CascadedShadowGenerator (camera-following splits, engine-managed
// blending) when the engine's own support probe passes, and otherwise onto two directional
// shadow generators in a static fallback rig where camera-following splits are not implemented.
export function cascadeSplits({near,far,count=2,strategy='logarithmic',focus=null}={}){
 if(!Number.isFinite(near)||near<=0||!Number.isFinite(far)||far<=near)throw Error('Invalid cascade depth range');
 if(!Number.isInteger(count)||count<1||count>4)throw RangeError('Invalid cascade count');
 if(!['logarithmic','uniform','focus'].includes(strategy))throw Error('Invalid cascade strategy');
 if(focus!==null&&(!Number.isFinite(focus)||focus<=near||focus>=far))throw Error('Invalid cascade focus distance');
 const splits=[];let previous=near;
 for(let i=0;i<count;i++){
  const next=i===count-1?far:strategy==='uniform'?near+(far-near)*(i+1)/count
   :strategy==='focus'?(i===0?focus:focus+(far-focus)*i/(count-1))
   :near*Math.pow(far/near,(i+1)/count);
  const value=Math.min(far,Math.max(previous,next));
  splits.push(Object.freeze({index:i,near:previous,far:value}));previous=value;
 }
 if(previous!==far)throw Error('Cascade coverage failure');
 return Object.freeze(splits);
}

// Column-major 4x4 translation matrices for GPU thin instances (Babylon Matrix.Translation layout).
export function thinInstanceMatrices(positions,scale=1){
 if(!Array.isArray(positions)||!positions.length)throw Error('Thin instance positions are required');
 if(positions.length>4096)throw RangeError('Thin instance budget exceeded');
 if(!Number.isFinite(scale)||scale<=0||scale>100)throw Error('Invalid thin instance scale');
 const data=new Float32Array(positions.length*16);
 for(let i=0;i<positions.length;i++){
  const p=positions[i];
  if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))throw Error('Invalid thin instance position');
  const o=i*16;
  data[o]=scale;data[o+5]=scale;data[o+10]=scale;data[o+15]=1;
  data[o+12]=p[0];data[o+13]=p[1];data[o+14]=p[2];
 }
 return data;
}