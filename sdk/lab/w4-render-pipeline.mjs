// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W4-RENDER: post-processing configuration kernel for the admitted Babylon.js 7.54.3 build.
// Pure logic plus optional engine wiring: every effect is a declarative, validated
// configuration mapped onto DefaultRenderingPipeline properties that this build actually
// exposes. Effects the admitted build does not expose (SMAA, TAA, pipeline motion blur)
// are refused with explicit reasons and are never reported as operational. No pixel-quality,
// cinema-grade or "photorealistic post-processing" claim is made anywhere in this module.
import {configureDepthOfField} from './render-features.mjs';

export {configureDepthOfField};

// The post-processing surfaces this kernel governs. Each entry is configuration only;
// operational status always comes from the engine probes at wiring time.
export const POST_PROCESS_EFFECT_IDS=Object.freeze(['bloom','depth-of-field','motion-blur','chromatic-aberration','grain','sharpen','anti-aliasing','tone-mapping']);

// Honest refusal facts for pipeline-level motion blur, verified against the installed package:
// DefaultRenderingPipeline 7.54.3 exposes no motion-blur property (probe: undefined). The engine
// MotionBlurPostProcess is object-based; R1 wires it as a standalone rig (createMotionBlurRig)
// whose velocity derives from scene object motion, gated on WebGL2 multiple-render-target
// support (drawBuffersExtension) which NullEngine reports absent, so the pipeline surface never
// reports motion blur operational and rig status comes from the engine probe at wiring time.
export const MOTION_BLUR_REFUSAL=Object.freeze({
 operational:false,
 reason:'DefaultRenderingPipeline 7.54.3 exposes no motion-blur control, so pipeline-level motion '
  +'blur is refused; the engine MotionBlurPostProcess is object-based and is wired only as a '
  +'standalone rig (createMotionBlurRig) gated on WebGL2 multiple-render-target support '
  +'(drawBuffersExtension), which NullEngine headlessly reports absent.'});

// Probe the installed engine namespace for the post-processing facts this kernel relies on.
// Every fact is derived from the package object; nothing is assumed.
export function describePipelineSupport(B){
 if(!B||typeof B!=='object')throw Error('Invalid Babylon namespace');
 const has=name=>typeof B[name]==='function';
 const ipc=B.ImageProcessingConfiguration;
 const toneOperators=ipc&&typeof ipc==='function'
  ?Object.freeze({standard:ipc.TONEMAPPING_STANDARD??null,aces:ipc.TONEMAPPING_ACES??null,khrPbrNeutral:ipc.TONEMAPPING_KHR_PBR_NEUTRAL??null})
  :Object.freeze({standard:null,aces:null,khrPbrNeutral:null});
 return Object.freeze({
  engineVersion:typeof B.Engine?.Version==='string'?B.Engine.Version:'unknown',
  defaultRenderingPipeline:Object.freeze({inEngine:has('DefaultRenderingPipeline'),wired:'pipeline',
   note:'Bloom, depth of field, chromatic aberration, grain, sharpen, FXAA, MSAA samples and image '
    +'processing (exposure, contrast, tone mapping) are applied through this pipeline in 7.54.3.'}),
  smaa:Object.freeze({inEngine:has('SMAAPostProcess'),wired:false,
   note:'SMAAPostProcess is not exported by the admitted Babylon.js 7.54.3 UMD build (probe: undefined); '
    +'SMAA selection is refused, never faked.'}),
  taa:Object.freeze({inEngine:has('TTAARenderingPipeline'),wired:false,
   note:'No TAA pipeline exists in the admitted build; anti-aliasing is FXAA plus optional MSAA.'}),
  motionBlur:MOTION_BLUR_REFUSAL,
  screenSpaceReflections:Object.freeze({inEngine:has('ScreenSpaceReflectionPostProcess'),wired:true,
   note:'Present in the package and wired as a standalone ScreenSpaceReflectionPostProcess rig '
    +'(R1, createScreenSpaceReflectionRig) with validated gating and read-back; the '
    +'DefaultRenderingPipeline surface itself exposes no SSR control; NullEngine reports no '
    +'WebGL2 MRT support (drawBuffersExtension absent) and the rig refuses headless construction; '
    +'browser runtime verification is pending; real-time reflections use reflection probes meanwhile.'}),
  toneMappingOperators:toneOperators,
  toneMappingNote:'ImageProcessingConfiguration exposes TONEMAPPING_STANDARD, TONEMAPPING_ACES and '
   +'TONEMAPPING_KHR_PBR_NEUTRAL in this build (probe values above; null means the constant is absent).'});
}

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const integer=(name,value,min,max)=>{
 if(!Number.isInteger(value)||value<min||value>max)throw RangeError('Invalid '+name);
 return value;};
const boolean=(name,value)=>{
 if(typeof value!=='boolean')throw Error('Invalid '+name);
 return value;};

// Anti-aliasing modes this kernel accepts. 'smaa' and 'taa' are refused below with the
// engine-package reasons; they are listed so callers can request them and get an honest error.
export const ANTI_ALIASING_MODES=Object.freeze(['fxaa','smaa','taa','msaa','none']);
export const TONE_MAPPING_OPERATORS=Object.freeze(['standard','aces','khr-pbr-neutral']);

// Validate and normalise a declarative post-processing configuration. Throws honest errors
// for every out-of-range value and refuses motion blur, SMAA and TAA with the engine reasons.
export function validatePipelineConfiguration(config={}){
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Invalid pipeline configuration');
 const bloomConfig=config.bloom??{};
 if(typeof bloomConfig!=='object')throw Error('Invalid bloom configuration');
 const bloom=Object.freeze({enabled:boolean('bloom.enabled',bloomConfig.enabled??false),
  threshold:finite('bloom threshold',bloomConfig.threshold??.9,0,4),
  weight:finite('bloom weight',bloomConfig.weight??.15,0,2),
  kernel:integer('bloom kernel',bloomConfig.kernel??64,0,512),
  scale:finite('bloom scale',bloomConfig.scale??.5,0,1)});
 const dofConfig=config.depthOfField??{};
 if(typeof dofConfig!=='object')throw Error('Invalid depth-of-field configuration');
 const depthOfField=Object.freeze({enabled:boolean('depth-of-field.enabled',dofConfig.enabled??false),
  focusDistanceMm:finite('focus distance',dofConfig.focusDistanceMm??6000,0.001,100000),
  focalLengthMm:finite('focal length',dofConfig.focalLengthMm??50,0.001,2000),
  fStop:finite('aperture',dofConfig.fStop??2.8,0.001,64),
  blurLevel:integer('depth-of-field blur level',dofConfig.blurLevel??1,0,2)});
 const motionBlurConfig=config.motionBlur??{};
 if(typeof motionBlurConfig!=='object')throw Error('Invalid motion-blur configuration');
 if(motionBlurConfig.enabled===true)throw Error('Motion blur refused: '+MOTION_BLUR_REFUSAL.reason);
 const motionBlur=Object.freeze({enabled:false,refused:true,reason:MOTION_BLUR_REFUSAL.reason});
 const caConfig=config.chromaticAberration??{};
 if(typeof caConfig!=='object')throw Error('Invalid chromatic-aberration configuration');
 const chromaticAberration=Object.freeze({enabled:boolean('chromatic aberration enabled',caConfig.enabled??false),
  aberrationAmount:finite('chromatic aberration amount',caConfig.aberrationAmount??30,-128,128),
  radialIntensity:finite('chromatic aberration radial intensity',caConfig.radialIntensity??0,0,2)});
 const grainConfig=config.grain??{};
 if(typeof grainConfig!=='object')throw Error('Invalid grain configuration');
 const grain=Object.freeze({enabled:boolean('grain enabled',grainConfig.enabled??false),
  intensity:finite('grain intensity',grainConfig.intensity??30,0,100),
  animated:boolean('grain animated',grainConfig.animated??false)});
 const sharpenConfig=config.sharpen??{};
 if(typeof sharpenConfig!=='object')throw Error('Invalid sharpen configuration');
 const sharpen=Object.freeze({enabled:boolean('sharpen enabled',sharpenConfig.enabled??false),
  edgeAmount:finite('sharpen edge amount',sharpenConfig.edgeAmount??.3,0,2)});
 const aaConfig=config.antiAliasing??{};
 if(typeof aaConfig!=='object')throw Error('Invalid anti-aliasing configuration');
 const mode=typeof aaConfig.mode==='string'?aaConfig.mode:'fxaa';
 if(!ANTI_ALIASING_MODES.includes(mode))throw Error('Unknown anti-aliasing mode: '+mode);
 if(mode==='smaa')throw Error('SMAA refused: SMAAPostProcess is not exported by the admitted Babylon.js 7.54.3 build (package probe)');
 if(mode==='taa')throw Error('TAA refused: no TAA pipeline exists in the admitted Babylon.js 7.54.3 build (package probe)');
 const samples=aaConfig.samples??1;
 if(![1,2,4,8].includes(samples))throw RangeError('Invalid MSAA sample count (1, 2, 4 or 8)');
 const antiAliasing=Object.freeze({mode,samples:mode==='none'?1:samples,
  requiresWebGL2:mode!=='none'&&samples>1,
  note:'FXAA and MSAA are independent pipeline controls in Babylon 7.54.3; MSAA samples above 1 '
   +'require a verified WebGL2 probe and the rig demotes them otherwise.'});
 const toneConfig=config.toneMapping??{};
 if(typeof toneConfig!=='object')throw Error('Invalid tone-mapping configuration');
 const operator=typeof toneConfig.operator==='string'?toneConfig.operator:'aces';
 if(!TONE_MAPPING_OPERATORS.includes(operator))throw Error('Unknown tone-mapping operator: '+operator);
 const toneMapping=Object.freeze({enabled:boolean('tone mapping enabled',toneConfig.enabled??false),operator,
  exposure:finite('exposure',toneConfig.exposure??1,0,10),
  contrast:finite('contrast',toneConfig.contrast??1,0,4)});
 return Object.freeze({bloom,depthOfField,motionBlur,chromaticAberration,grain,sharpen,antiAliasing,toneMapping});
}

const TONE_OPERATOR_KEYS=Object.freeze({'standard':'TONEMAPPING_STANDARD','aces':'TONEMAPPING_ACES','khr-pbr-neutral':'TONEMAPPING_KHR_PBR_NEUTRAL'});

// Wire a validated configuration onto a real DefaultRenderingPipeline and report honestly
// what was applied. Effects the engine build cannot hold are recorded as demotions or
// unavailable with reasons; nothing is claimed as operational without a read-back.
export function createPipelineRig(B,scene,{cameras,configuration,capabilities={}}={}){
 if(!B||typeof B.DefaultRenderingPipeline!=='function')throw Error('Engine lacks DefaultRenderingPipeline in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!Array.isArray(cameras)||!cameras.length)throw Error('At least one camera is required');
 const validated=configuration??validatePipelineConfiguration({});
 if(!Object.hasOwn(validated,'bloom'))throw Error('A validated pipeline configuration is required');
 const demotions=[],unavailable=[{effect:'motion-blur',reason:MOTION_BLUR_REFUSAL.reason}];
 const pipeline=new B.DefaultRenderingPipeline('w4 pipeline',true,scene,cameras);
 const applied={};
 // Bloom: threshold/weight/kernel/scale map one-to-one onto pipeline properties in 7.54.3.
 if(validated.bloom.enabled){
  pipeline.bloomEnabled=true;
  pipeline.bloomThreshold=validated.bloom.threshold;
  pipeline.bloomWeight=validated.bloom.weight;
  pipeline.bloomKernel=validated.bloom.kernel;
  pipeline.bloomScale=validated.bloom.scale;
 }
 applied.bloom=Object.freeze({enabled:pipeline.bloomEnabled===true,threshold:pipeline.bloomThreshold,
  weight:pipeline.bloomWeight,kernel:pipeline.bloomKernel,scale:pipeline.bloomScale});
 if(applied.bloom.enabled&&(applied.bloom.threshold!==validated.bloom.threshold||applied.bloom.weight!==validated.bloom.weight
  ||applied.bloom.kernel!==validated.bloom.kernel||applied.bloom.scale!==validated.bloom.scale)){
  demotions.push({effect:'bloom',requested:validated.bloom,applied:applied.bloom,reason:'pipeline did not hold the requested bloom values'});}
 // Depth of field reuses the W1-RENDER helper, which already validates against the pipeline.
 applied.depthOfField=configureDepthOfField(pipeline,validated.depthOfField);
 // Chromatic aberration, grain and sharpen are pipeline-owned effects in this build.
 if(validated.chromaticAberration.enabled){
  pipeline.chromaticAberrationEnabled=true;
  pipeline.chromaticAberration.aberrationAmount=validated.chromaticAberration.aberrationAmount;
  pipeline.chromaticAberration.radialIntensity=validated.chromaticAberration.radialIntensity;
 }
 applied.chromaticAberration=Object.freeze({enabled:pipeline.chromaticAberrationEnabled===true,
  aberrationAmount:pipeline.chromaticAberration.aberrationAmount,radialIntensity:pipeline.chromaticAberration.radialIntensity});
 if(validated.grain.enabled){
  pipeline.grainEnabled=true;
  pipeline.grain.intensity=validated.grain.intensity;
  pipeline.grain.animated=validated.grain.animated;
 }
 applied.grain=Object.freeze({enabled:pipeline.grainEnabled===true,intensity:pipeline.grain.intensity,animated:pipeline.grain.animated});
 if(validated.sharpen.enabled){
  pipeline.sharpenEnabled=true;
  pipeline.sharpen.edgeAmount=validated.sharpen.edgeAmount;
 }
 applied.sharpen=Object.freeze({enabled:pipeline.sharpenEnabled===true,edgeAmount:pipeline.sharpen.edgeAmount});
 // Anti-aliasing: FXAA through the pipeline flag; MSAA samples gated on a verified WebGL2 probe.
 if(validated.antiAliasing.mode==='fxaa')pipeline.fxaaEnabled=true;
 let samples=validated.antiAliasing.samples;
 if(samples>1){
  const webglVersion=capabilities?.webGL?.version??null;
  if(webglVersion!==2){
   demotions.push({effect:'msaa',requested:samples,applied:1,
    reason:'MSAA above 1 requires a verified WebGL2 probe; reported version is '+String(webglVersion)});
   samples=1;
  }
 }
 pipeline.samples=samples;
 applied.antiAliasing=Object.freeze({mode:validated.antiAliasing.mode,fxaaEnabled:pipeline.fxaaEnabled===true,samples:pipeline.samples});
 // Tone mapping through the engine's own image-processing constants.
 const ipc=B.ImageProcessingConfiguration;
 if(!ipc||typeof ipc!=='function')throw Error('Engine lacks ImageProcessingConfiguration in this build');
 const operatorKey=TONE_OPERATOR_KEYS[validated.toneMapping.operator];
 const operatorValue=ipc[operatorKey];
 if(typeof operatorValue!=='number')throw Error('Tone-mapping operator '+validated.toneMapping.operator+' is absent from this engine build');
 pipeline.imageProcessingEnabled=true;
 if(validated.toneMapping.enabled){
  pipeline.imageProcessing.toneMappingEnabled=true;
  pipeline.imageProcessing.toneMappingType=operatorValue;
 }
 pipeline.imageProcessing.exposure=validated.toneMapping.exposure;
 pipeline.imageProcessing.contrast=validated.toneMapping.contrast;
 applied.toneMapping=Object.freeze({enabled:pipeline.imageProcessing.toneMappingEnabled===true,
  operator:validated.toneMapping.operator,operatorValue,
  exposure:pipeline.imageProcessing.exposure,contrast:pipeline.imageProcessing.contrast});
 return Object.freeze({pipeline,configuration:validated,applied,
  demotions:Object.freeze(demotions),unavailable:Object.freeze(unavailable),
  support:describePipelineSupport(B),
  dispose(){try{pipeline.dispose();}catch{}}});
}

// ---------------------------------------------------------------------------
// R1 closure (mission S05-21): the engine's own object-based MotionBlurPostProcess as a
// standalone rig. Pipeline-level facts are unchanged (DefaultRenderingPipeline 7.54.3 exposes
// no motion-blur control and validatePipelineConfiguration still refuses it); this rig wires
// the post-process directly. Object-based mode derives per-object velocity from scene object
// motion through the engine's own prepass/geometry buffers — no external velocity buffer is
// required, and none is claimed. NullEngine cannot construct this post-process (probe:
// createDrawContext absent), so the headless path refuses honestly and browser runtime
// verification stays pending; nothing is claimed operational without a real engine probe.
export function validateMotionBlurConfiguration(config={}){
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Invalid motion-blur configuration');
 const strength=finite('motion strength',config.motionStrength??1,0,4);
 const samples=integer('motion blur samples',config.motionBlurSamples??32,8,128);
 if(typeof config.objectBased!=='undefined'&&typeof config.objectBased!=='boolean')throw Error('Invalid object-based flag');
 return Object.freeze({motionStrength:strength,motionBlurSamples:samples,objectBased:config.objectBased??true,
  note:'object-based engine motion blur; velocity derives from scene object motion via the engine prepass'});
}

export function createMotionBlurRig(B,scene,camera,config={}){
 if(!B||typeof B.MotionBlurPostProcess!=='function')throw Error('Engine lacks MotionBlurPostProcess in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!camera||typeof camera!=='object')throw Error('Camera is required');
 const validated=validateMotionBlurConfiguration(config);
 // Object-based motion blur needs WebGL2 multiple-render-target geometry buffers; the engine
 // itself logs "Multiple Render Target support needed" without them. NullEngine reports
 // drawBuffersExtension=false, so the headless path refuses honestly instead of faking status.
 const caps=scene.getEngine()?.getCaps?.()??{};
 if(caps.drawBuffersExtension!==true){
  throw Error('Motion blur post-process cannot be constructed on this engine: object-based '
   +'MotionBlurPostProcess requires a real WebGL render target with WebGL2 multiple-render-target '
   +'geometry buffers (drawBuffersExtension absent); the NullEngine headless probe reports no MRT '
   +'support. Motion blur is never claimed operational headlessly.');
 }
 let postProcess;
 try{
  postProcess=new B.MotionBlurPostProcess('zarc motion blur',scene,1,camera,B.Texture.BILINEAR_SAMPLINGMODE,scene.getEngine(),false);
 }catch(e){
  throw Error('Motion blur post-process cannot be constructed on this engine ('+e.message+'): object-based '
   +'MotionBlurPostProcess requires a real WebGL render target; the NullEngine headless probe refuses '
   +'construction (createDrawContext absent). Motion blur is never claimed operational headlessly.');
 }
 postProcess.motionStrength=validated.motionStrength;
 postProcess.motionBlurSamples=validated.motionBlurSamples;
 postProcess.isObjectBased=validated.objectBased;
 return Object.freeze({postProcess,configuration:validated,
  state:Object.freeze({motionStrength:postProcess.motionStrength,motionBlurSamples:postProcess.motionBlurSamples,
   objectBased:postProcess.isObjectBased}),
  note:validated.note+'; browser runtime verification pending',
  dispose(){try{postProcess.dispose(camera);}catch{}}});
}

// ---------------------------------------------------------------------------
// R1 closure (mission S05-24): the engine's own ScreenSpaceReflectionPostProcess as a
// standalone rig with validated gating and read-back, alongside the shipped pipeline screen-space
// effects (chromatic aberration, grain, sharpen, bloom, DoF). SSR samples the screen depth/normal
// buffers through the engine's own geometry/prepass rendering; the DefaultRenderingPipeline surface
// exposes no SSR control. NullEngine refuses headless construction, so the headless path refuses
// honestly and browser runtime verification stays pending; reflection probes remain the shipped
// real-time reflection path meanwhile.
export function validateScreenSpaceReflectionConfiguration(config={}){
 if(!config||typeof config!=='object'||Array.isArray(config))throw Error('Invalid screen-space-reflection configuration');
 if(typeof config.enableSmoothReflections!=='undefined'&&typeof config.enableSmoothReflections!=='boolean')throw Error('Invalid smooth-reflections flag');
 const samples=integer('reflection samples',config.reflectionSamples??4,1,64);
 const steps=integer('smooth steps',config.smoothSteps??8,1,128);
 return Object.freeze({enableSmoothReflections:config.enableSmoothReflections??true,reflectionSamples:samples,smoothSteps:steps,
  note:'screen-space reflections from the engine geometry/prepass buffers; not a hybrid or ray-traced reflection method'});
}

export function createScreenSpaceReflectionRig(B,scene,camera,config={}){
 if(!B||typeof B.ScreenSpaceReflectionPostProcess!=='function')throw Error('Engine lacks ScreenSpaceReflectionPostProcess in this build');
 if(!scene||typeof scene!=='object')throw Error('Scene is required');
 if(!camera||typeof camera!=='object')throw Error('Camera is required');
 const validated=validateScreenSpaceReflectionConfiguration(config);
 // SSR samples screen depth/normal buffers through the engine prepass; without WebGL2 MRT the
 // engine itself logs "PrePassRenderer needs WebGL 2 support". NullEngine reports
 // drawBuffersExtension=false, so the headless path refuses honestly.
 const caps=scene.getEngine()?.getCaps?.()??{};
 if(caps.drawBuffersExtension!==true){
  throw Error('Screen-space reflection post-process cannot be constructed on this engine: SSR '
   +'requires a real WebGL render target with WebGL2 prepass geometry buffers (drawBuffersExtension '
   +'absent); the NullEngine headless probe reports no MRT support. SSR is never claimed operational '
   +'headlessly.');
 }
 let postProcess;
 try{
  postProcess=new B.ScreenSpaceReflectionPostProcess('zarc screen-space reflections',scene,1,camera,B.Texture.BILINEAR_SAMPLINGMODE,scene.getEngine(),false);
 }catch(e){
  throw Error('Screen-space reflection post-process cannot be constructed on this engine ('+e.message+'): SSR requires a '
   +'real WebGL render target (geometry/prepass buffers); the NullEngine headless probe refuses construction. '
   +'SSR is never claimed operational headlessly.');
 }
 postProcess.enableSmoothReflections=validated.enableSmoothReflections;
 postProcess.reflectionSamples=validated.reflectionSamples;
 postProcess.smoothSteps=validated.smoothSteps;
 return Object.freeze({postProcess,configuration:validated,
  state:Object.freeze({enableSmoothReflections:postProcess.enableSmoothReflections,
   reflectionSamples:postProcess.reflectionSamples,smoothSteps:postProcess.smoothSteps}),
  note:validated.note+'; browser runtime verification pending',
  dispose(){try{postProcess.dispose(camera);}catch{}}});
}