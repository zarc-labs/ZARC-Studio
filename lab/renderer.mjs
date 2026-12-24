// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Renderer candidate: locally installed Babylon.js only; never reads physical inputs.
// WebGL 2 is used deliberately: WebGPU in the UMD build pulls external wasm, which this offline
// candidate must not request. Imported assets are parsed by lab/gltf.mjs before any GPU work.
import {describeAsset,textureBindingKey} from './gltf.mjs';
import {processLocalAsset} from './asset-worker-client.mjs';
import {createVehicleGeometry} from './vehicle-geometry.mjs';
import {validateScene} from './scene-model.mjs';
import {RENDER_CONFIGURATIONS,CONFIGURATION_QUALITY_MODES,describeEngineFeatureSupport,detectGraphicsCapabilities,selectRenderConfiguration,thinInstanceMatrices} from './render-config.mjs';
import {createProceduralSky,configureDepthOfField,createVolumetricScattering,attachReflectionProbe,createContactDecals,configureGlassRefraction,configureSubsurface,configureAutomotivePaint,applyNativeSceneFog,createHeightFogPostProcess} from './render-features.mjs';
import {createMotionBlurRig,createScreenSpaceReflectionRig} from './w4-render-pipeline.mjs';
import {configureParallax} from './w4-render-materials.mjs';
import {planCascadeConfiguration,createCascadedShadowRig} from './w4-render-lighting.mjs';
import {configureMultiLobePaint} from './w2-render-paint.mjs';
import {MATERIAL_FAMILY_IDS,MATERIAL_FAMILY_PROFILES} from './w2-render-material-families.mjs';
import {instanceBatches,planInstancingBatches,createGpuUsageProbe,estimateGpuMemoryBudget,planResourceRelease,solveCellVisibility,planTextureStreaming} from './w2-perf-resources.mjs';
import {resolveHardwareScaling} from './w3-perf-scene.mjs';
import {buildEnvironmentView,signalPhaseAt} from './de-environment-view.mjs';
// Pinned local photographic asset; licence is specific to these admitted bytes.
export const bundledStudioEnvironment=Object.freeze({
 "id": "studio-small-03",
 "title": "Studio Small 03",
 "file": "studio_small_03_1k.hdr",
 "source": "https://polyhaven.com/a/studio_small_03",
 "author": "Greg Zaal / Poly Haven",
 "license": "CC0-1.0",
 "licenseSource": "https://polyhaven.com/license",
 "bytes": 1686299,
 "sha256": "30933d55e45f0795daf49f3cbefbe0e5ebcb821ee04fb0a2818c02ffc3938817",
 "width": 1024,
 "height": 512,
 "verification": "Primary publisher asset page credits Greg Zaal and confirms CC0; two independent public mirrors match the exact Git blob. The direct original CDN bytes were unavailable for comparison; attribution uses the primary publisher, not the second mirror's credit."
});
export async function readBundledStudioEnvironment({signal,fetcher=globalThis.fetch,subtle=globalThis.crypto?.subtle}={}){
 const m=bundledStudioEnvironment;
 if(typeof fetcher!=='function'||typeof subtle?.digest!=='function')throw Error('Local HDRI integrity check unavailable');
 const response=await fetcher(new URL('./assets/'+m.file,import.meta.url),{signal,credentials:'same-origin',redirect:'error'});
 if(!response.ok||!response.body)throw Error('Bundled studio HDRI unavailable');
 const expected=response.headers.get('content-length');if(expected!==null&&Number(expected)!==m.bytes)throw Error('Bundled studio HDRI length mismatch');
 const reader=response.body.getReader(),bytes=new Uint8Array(m.bytes);let offset=0;
 try{while(true){if(signal?.aborted)throw new DOMException('HDRI cancelled','AbortError');const {value,done}=await reader.read();if(done)break;if(offset+value.length>bytes.length)throw Error('Bundled studio HDRI exceeds pinned length');bytes.set(value,offset);offset+=value.length;}}finally{if(offset!==bytes.length)await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(offset!==m.bytes)throw Error('Bundled studio HDRI length mismatch');
 const digest=Array.from(new Uint8Array(await subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(signal?.aborted)throw new DOMException('HDRI cancelled','AbortError');
 if(digest!==m.sha256)throw Error('Bundled studio HDRI digest mismatch');
 return {bytes,metadata:{...m}};
}

import {mountAssemblyGeometry} from './electronic-assembly.mjs';

const MAX_ARCS=96,MAX_FLOWS=16,MAX_ASSET_BYTES=8388608;
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));

// Only merge non-pickable static tubes with identical material and visibility.
export function batchStaticLinks(arcs,activeMaterial,root,merge){
 const groups=new Map(),batches=[];
 for(const arc of arcs){const key=arc.link.kind+':'+(arc.mesh.material===activeMaterial?'active':'offline');let group=groups.get(key);if(!group){group=[];groups.set(key,group);}group.push(arc);}
 for(const group of groups.values()){
  const meshes=group.map(a=>a.mesh),kind=group[0].link.kind;let merged=null;
  if(meshes.length>1&&typeof merge==='function')try{merged=merge(meshes);}catch{/* preserve individual geometry on unsupported merge */}
  if(merged&&!meshes.includes(merged)){merged.name='batched '+kind;merged.material=meshes[0].material;merged.isPickable=false;merged.alpha=.55;merged.parent=root;for(const mesh of meshes)mesh.dispose();batches.push({kind,mesh:merged});}
  else for(const mesh of meshes){mesh.parent=root;batches.push({kind,mesh});}
 }
 return batches;
}

export function referenceDetailForTier(tier,mode='auto'){
 if(!Number.isInteger(tier)||tier<0||tier>3)throw RangeError('Invalid quality tier');
 return tier>=2?'low':tier===0&&['ultra','cinematic'].includes(mode)?'high':'standard';
}
export const IMAGE_WIDTHS=Object.freeze([1280,1920,2560,3840]);
export const VEHICLE_VIEWS=Object.freeze(['xray','solid','photorealistic','wireframe','transparent','exploded','isolated','network','power','allocation','services']);
export const WALK_ACTIONS=Object.freeze(['forward','back','left','right','up','down','yawLeft','yawRight','pitchUp','pitchDown']);
export function advanceWalkPose(pose,action,step=.2){
 if(!pose||!Number.isFinite(pose.alpha)||!Number.isFinite(pose.beta)||pose.beta<.05||pose.beta>Math.PI-.05||!Number.isFinite(pose.radius)||pose.radius<1.2||pose.radius>24||!Array.isArray(pose.target)||pose.target.length!==3||!pose.target.every(Number.isFinite)||!WALK_ACTIONS.includes(action)||!Number.isFinite(step)||step<=0||step>1)throw Error('Invalid walkthrough movement');
 const radial=(alpha,beta)=>[Math.cos(alpha)*Math.sin(beta),Math.cos(beta),Math.sin(alpha)*Math.sin(beta)];
 const old=radial(pose.alpha,pose.beta),eye=pose.target.map((v,i)=>v+old[i]*pose.radius);
 let alpha=pose.alpha,beta=pose.beta;
 if(action==='yawLeft')alpha+=step;
 if(action==='yawRight')alpha-=step;
 if(action==='pitchUp')beta=clamp(beta+step,.05,Math.PI-.05);
 if(action==='pitchDown')beta=clamp(beta-step,.05,Math.PI-.05);
 const dirs={forward:old.map(v=>-v),back:old,left:[Math.sin(alpha),0,-Math.cos(alpha)],right:[-Math.sin(alpha),0,Math.cos(alpha)],up:[0,1,0],down:[0,-1,0]};
 const move=dirs[action];if(move)for(let i=0;i<3;i++)eye[i]+=move[i]*step;
 const next=radial(alpha,beta),target=eye.map((v,i)=>v-next[i]*pose.radius);
 if(eye.some(v=>Math.abs(v)>50)||target.some(v=>Math.abs(v)>100))throw Error('Walkthrough boundary reached');
 return {alpha,beta,radius:pose.radius,target,projection:'perspective'};
}
// Wheel angles use the current logical travel, never a previous render-frame value.
export function wheelRotationForTravel(position,radius,sign=1){
 if(!Number.isFinite(radius)||radius<=0||(sign!==1&&sign!==-1))throw Error('Invalid wheel rotation geometry');
 return Number.isFinite(position)?sign*position/radius:0;
}
export function approachOpacity(current,target,seconds,instant=false){
 if(![current,target,seconds].every(Number.isFinite)||current<0||current>1||target<0||target>1||seconds<0)throw Error('Invalid opacity transition');
 const next=instant?target:current+(target-current)*Math.min(1,seconds*12);
 return Math.abs(next-target)<.002?target:next;
}
export async function inspectWebGPU(gpu=globalThis.navigator?.gpu,timeoutMs=1500){
 if(!gpu||typeof gpu.requestAdapter!=='function')return {state:'unavailable'};
 if(!Number.isFinite(timeoutMs)||timeoutMs<1||timeoutMs>5000)throw Error('Invalid adapter probe timeout');
 let timer;try{
  const result=await Promise.race([Promise.resolve().then(()=>gpu.requestAdapter()),new Promise(resolve=>{timer=setTimeout(()=>resolve('timeout'),timeoutMs);})]);
  if(result==='timeout')return {state:'timeout'};
  if(!result)return {state:'no-adapter'};
  return {state:'adapter-present',fallbackAdapter:typeof result.isFallbackAdapter==='boolean'?result.isFallbackAdapter:null};
 }catch{return {state:'adapter-error'};}finally{clearTimeout(timer);}
}
export function videoDimensions(width){
 if(!IMAGE_WIDTHS.includes(width))throw Error('Unsupported capture width');
 return {width,height:width*9/16,bitrate:width===3840?12000000:width===2560?8000000:4000000};
}

// Map one observed signal reading onto a bounded display indication.
// Only an admitted, valid, non-stale observation produces a number; every other
// quality state stays null so the twin never draws an invented value. An
// observed reading outside the declared range is reported and clamped, never
// silently rescaled into the declared range.
export function observedIndication(reading){
 if(!reading||typeof reading!=='object'||Array.isArray(reading))throw Error('Invalid observed reading');
 if(reading.quality!=='valid'){
  if(reading.value!==null&&reading.value!==undefined)throw Error('Invalid value for non-valid observation quality');
  return {value:null,normalized:null,quality:reading.quality,outOfRange:false,clamped:false};
 }
 if(!Number.isFinite(reading.value))throw Error('Invalid observed value');
 const {min=null,max=null}=reading;
 if(min!==null&&!Number.isFinite(min)||max!==null&&!Number.isFinite(max))throw Error('Invalid declared observation range');
 if(min!==null&&max!==null&&max<min)throw Error('Declared observation range is inverted');
 let clamped=false,outOfRange=false;
 let value=reading.value;
 if(min!==null&&value<min){outOfRange=true;value=min;clamped=true;}
 if(max!==null&&value>max){outOfRange=true;value=max;clamped=true;}
 const normalized=min!==null&&max!==null&&max>min?clamp((value-min)/(max-min),0,1):null;
 return {value,normalized,quality:'valid',outOfRange,clamped};
}

// Bind observed readings to twin ECU identities for display. Unmatched or
// duplicated identities are refused instead of guessed, so an indication can
// never be attached to the wrong controller.
export function bindObservedIndications(readings,identities){
 if(!Array.isArray(readings)||!readings.length||readings.length>MAX_FLOWS)throw Error('Invalid observed indication batch');
 if(!Array.isArray(identities)||!identities.length)throw Error('Twin identities are required');
 const known=new Set(identities),used=new Set(),bound=[];
 for(const entry of readings){
  if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('Invalid observed indication entry');
  const {id,reading:sample}=entry;
  if(typeof id!=='string'||!known.has(id))throw Error('Unknown twin identity: '+String(id));
  if(used.has(id))throw Error('Duplicate twin identity in observed indications');
  used.add(id);
  bound.push({id,indication:observedIndication(sample)});
 }
 return Object.freeze(bound);
}

// Bounded Radiance RGBE equirectangular HDRI decoder, no external codec or URL.
export function decodeRadianceHdr(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<32||bytes.length>8388608)throw Error('HDRI size outside admitted bounds');
 let pos=0,lines=0;
 function line(){if(++lines>64)throw Error('HDRI header too long');let start=pos;while(pos<bytes.length&&bytes[pos]!==10){if(pos-start>512||bytes[pos]>127)throw Error('Invalid HDRI header');pos++;}if(pos>=bytes.length)throw Error('Truncated HDRI header');const value=String.fromCharCode(...bytes.subarray(start,pos)).replace(/\r$/,'');pos++;return value;}
 if(!['#?RADIANCE','#?RGBE'].includes(line()))throw Error('Unsupported HDRI signature');
 let format=false;for(let value=line();value!=='';value=line()){if(value==='FORMAT=32-bit_rle_rgbe')format=true;}
 if(!format)throw Error('Only RGBE Radiance format is admitted');
 const match=/^-Y ([1-9][0-9]*) \+X ([1-9][0-9]*)$/.exec(line());
 if(!match)throw Error('Unsupported HDRI orientation');
 const height=Number(match[1]),width=Number(match[2]);if(width>4096||height>2048||width*height>4194304||width!==height*2)throw Error('HDRI resolution outside admitted 2:1 pixel budget');
 const rgb=new Float32Array(width*height*3),scan=new Uint8Array(width*4);
 for(let y=0;y<height;y++){
  if(width>=8){
   if(pos+4>bytes.length||bytes[pos]!==2||bytes[pos+1]!==2||((bytes[pos+2]<<8)|bytes[pos+3])!==width)throw Error('Unsupported or truncated HDRI scanline');pos+=4;
   for(let channel=0;channel<4;channel++){
    let x=0;while(x<width){
     if(pos>=bytes.length)throw Error('Truncated HDRI packet');
     const code=bytes[pos++],count=code>128?code-128:code;
     if(!count||x+count>width)throw Error('Invalid HDRI packet length');
     if(code>128){if(pos>=bytes.length)throw Error('Truncated HDRI run');scan.fill(bytes[pos++],channel*width+x,channel*width+x+count);}
     else{if(pos+count>bytes.length)throw Error('Truncated HDRI literals');scan.set(bytes.subarray(pos,pos+count),channel*width+x);pos+=count;}x+=count;
    }
   }
  }else{
   if(pos+width*4>bytes.length)throw Error('Truncated small HDRI scanline');
   for(let x=0;x<width;x++)for(let c=0;c<4;c++)scan[c*width+x]=bytes[pos++];
  }
  for(let x=0;x<width;x++){
   const exponent=scan[3*width+x],scale=exponent?2**(exponent-136):0;
   for(let c=0;c<3;c++){const value=scan[c*width+x]*scale;if(!Number.isFinite(value)||value>65504)throw Error('HDRI radiance outside finite admitted range');rgb[(y*width+x)*3+c]=value;}
  }
 }
 if(pos!==bytes.length)throw Error('Unexpected HDRI trailing bytes');
 return {width,height,rgb};
}
const cubeDirections=[(u,v)=>[1,v,-u],(u,v)=>[-1,v,u],(u,v)=>[u,1,-v],(u,v)=>[u,-1,v],(u,v)=>[u,v,1],(u,v)=>[-u,v,-1]];
export function radianceCubeFaces(image,size=128){
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width!==image.height*2||!(image.rgb instanceof Float32Array)||image.rgb.length!==image.width*image.height*3||![64,128,256].includes(size))throw Error('Invalid HDRI cube input');
 const {width,height,rgb}=image;
 return cubeDirections.map(direction=>{
  const face=new Float32Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const d=direction(2*(x+.5)/size-1,1-2*(y+.5)/size),length=Math.hypot(...d),lon=Math.atan2(d[2],d[0]),lat=Math.asin(d[1]/length);
   const sx=(lon/(2*Math.PI)+.5)*width-.5,sy=clamp((.5-lat/Math.PI)*height-.5,0,height-1),x0=Math.floor(sx),y0=Math.floor(sy),fx=sx-x0,fy=sy-y0,x1=(x0+1+width)%width,xw=(x0+width)%width,y1=Math.min(height-1,y0+1),i=(y*size+x)*4;
   for(let c=0;c<3;c++){const top=rgb[(y0*width+xw)*3+c]*(1-fx)+rgb[(y0*width+x1)*3+c]*fx,bottom=rgb[(y1*width+xw)*3+c]*(1-fx)+rgb[(y1*width+x1)*3+c]*fx;face[i+c]=top*(1-fy)+bottom*fy;}face[i+3]=1;
  }
  return face;
 });
}
// Cancellation stops browser file reads when supported; the fallback discards late results.
function checkAssetSignal(signal){if(signal.aborted)throw new DOMException('Asset import cancelled','AbortError');}
function readLocalAsset(file,signal,onProgress){
 checkAssetSignal(signal);
 if(typeof FileReader!=='function'||typeof Blob!=='function'||!(file instanceof Blob))return file.arrayBuffer();
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  const cancel=()=>reader.abort();
  const finish=(fn,value)=>{signal.removeEventListener('abort',cancel);fn(value);};
  reader.onprogress=e=>onProgress('reading',e.lengthComputable?e.loaded/e.total:null);
  reader.onload=()=>finish(resolve,reader.result);
  reader.onerror=()=>finish(reject,reader.error??Error('Asset read failed'));
  reader.onabort=()=>finish(reject,new DOMException('Asset import cancelled','AbortError'));
  signal.addEventListener('abort',cancel,{once:true});
  try{reader.readAsArrayBuffer(file);}catch(e){finish(reject,e);}
 });
}

// Hints are local estimates, not measured hardware capacity or a GPU verdict.
export function createAdaptiveQuality({hardwareConcurrency=null,deviceMemory=null,softwareRendererHint=false,webGLVersion=2}={}){
 const known=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
 const cpu=known(hardwareConcurrency,1,1024)?Math.floor(hardwareConcurrency):null;
 const ram=known(deviceMemory,.25,1024)?deviceMemory:null;
 const initial=softwareRendererHint===true||webGLVersion!==2||cpu!==null&&cpu<=4||ram!==null&&ram<=4?2:
  cpu!==null&&cpu>=8&&ram!==null&&ram>=8?0:1;
 const presets=Object.freeze([
  Object.freeze({tier:0,scaling:1,bloom:true,dynamicShadows:true,flowLimit:16}),
  Object.freeze({tier:1,scaling:1.5,bloom:false,dynamicShadows:true,flowLimit:8}),
  Object.freeze({tier:2,scaling:2,bloom:false,dynamicShadows:false,flowLimit:4}),
  Object.freeze({tier:3,scaling:2.5,bloom:false,dynamicShadows:false,flowLimit:0})
 ]);
 let mode='auto',tier=initial,slow=0,fast=0;
 const modes={high:0,medium:1,low:2,battery:3,engineering:2,ultra:0,cinematic:0};
 const settings=()=>presets[tier];
 const reset=()=>{slow=0;fast=0};
 return Object.freeze({
  hints:Object.freeze({hardwareConcurrency:cpu,deviceMemoryGiB:ram,softwareRendererHint:softwareRendererHint===true,
   webGLVersion:webGLVersion===2?2:1,classification:'ADVISORY_LOCAL_HINTS'}),
  settings,
  setMode(next){mode=Object.hasOwn(modes,next)?next:'auto';tier=mode==='auto'?initial:modes[mode];reset();return settings()},
  reset,
  sample(fps){
   if(mode!=='auto'||typeof fps!=='number'||!Number.isFinite(fps)||fps<=0)return settings();
   if(fps<36){slow++;fast=0}else if(fps>56){fast++;slow=0}else reset();
   if(slow>=2&&tier<3){tier++;reset()}
   else if(fast>=5&&tier>0){tier--;reset()}
   return settings();
  }
 });
}
export function createFrameIntervalWindow(capacity=240){
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>1024)throw RangeError('Invalid frame window capacity');
 const values=new Float64Array(capacity);let size=0,index=0;
 return Object.freeze({
  push(ms){if(typeof ms!=='number'||!Number.isFinite(ms)||ms<=0)throw RangeError('Invalid frame interval');
   values[index]=ms;index=(index+1)%capacity;size=Math.min(capacity,size+1)},
  reset(){size=0;index=0},
  samples(){const start=size===capacity?index:0;return Array.from({length:size},(_,i)=>values[(start+i)%capacity]);},
  stats(){const sorted=Array.from(values.subarray(0,size)).sort((a,b)=>a-b);
   const p=q=>size?sorted[Math.ceil(q*size)-1]:null;
   return {samples:size,p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),scope:'RECENT_VISIBLE_FRAME_INTERVALS'}}
 });
}

// Start/stop one engine callback without accumulating callbacks or restarting after disposal.
export function createRenderLoopController(engine,frame){
 if(typeof engine?.runRenderLoop!=='function'||typeof engine?.stopRenderLoop!=='function'||typeof frame!=='function')throw TypeError('Invalid render-loop controller');
 let running=false,closed=false;
 const resume=()=>{if(closed||running)return false;running=true;try{engine.runRenderLoop(frame);}catch(e){running=false;throw e;}return true;};
 const suspend=()=>{if(!running)return false;engine.stopRenderLoop(frame);running=false;return true;};
 return Object.freeze({resume,suspend,dispose(){closed=true;suspend();},get running(){return running;}});
}

// Babylon 7.54.3 detaches SSAO cameras on dispose, but leaves the pipeline registered.
// Remove the disposed entry even when cleanup fails so subsequent manager updates do not
// inspect disposed post-process effects.
export function disposeNamedRenderPipeline(manager,name,pipeline,disableGeometryBuffer=false){
 try{pipeline?.dispose(disableGeometryBuffer);}finally{manager.removePipeline(name);}
}

/* Mission S47-11: tested renderer-crash/failure recovery path. A bounded
   recovery controller for the studio viewport: failure detection, deterministic
   bounded retry with exponential backoff on a caller-supplied virtual clock,
   quality degradation between attempts, and a loud terminal 'fallback' state when
   the attempt budget is exhausted — never a silent drop. Honest scope: this is a
   modelled recovery control, not a GPU-crash simulator; no live context loss is
   injected and every record is labelled measuredHere:false. makeRenderer already
   wakes the loop on engine context restore (onContextRestoredObservable); this
   controller is the bounded decision layer around such events. */
export const RENDERER_RECOVERY_LIMITS=Object.freeze({maxAttempts:5,baseBackoffMs:1000,backoffFactor:4,maxBackoffMs:30000,maxHistory:64});
const RECOVERY_FAILURE_KINDS=Object.freeze(['context-lost','frame-error','engine-disposed','asset-failure']);
export function createRendererFailureRecovery({rendererId='studio-viewport',maxAttempts=3,baseBackoffMs=250,backoffFactor=2,maxBackoffMs=8000,historyLimit=32}={}){
 const bad=m=>{throw RangeError(m);};
 if(typeof rendererId!=='string'||!rendererId.length||rendererId.length>120)bad('Invalid renderer id');
 if(!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>RENDERER_RECOVERY_LIMITS.maxAttempts)bad('Invalid attempt budget');
 if(!Number.isInteger(baseBackoffMs)||baseBackoffMs<1||baseBackoffMs>RENDERER_RECOVERY_LIMITS.baseBackoffMs)bad('Invalid base backoff');
 if(!Number.isInteger(backoffFactor)||backoffFactor<1||backoffFactor>RENDERER_RECOVERY_LIMITS.backoffFactor)bad('Invalid backoff factor');
 if(!Number.isInteger(maxBackoffMs)||maxBackoffMs<baseBackoffMs||maxBackoffMs>RENDERER_RECOVERY_LIMITS.maxBackoffMs)bad('Invalid backoff ceiling');
 if(!Number.isInteger(historyLimit)||historyLimit<1||historyLimit>RENDERER_RECOVERY_LIMITS.maxHistory)bad('Invalid history budget');
 let state='healthy',attempts=0,backoffMs=baseBackoffMs,nextAttemptAt=null,seq=0,failure=null;
 const history=[];
 const at=x=>{if(!Number.isFinite(x)||x<0)bad('Invalid virtual time');return x;};
 const transition=(action,to,detail,time)=>{
  history.push({seq:++seq,action,from:state,to,detail:detail??null,at:time});
  if(history.length>historyLimit)history.shift();
  state=to;
 };
 const snapshot=()=>Object.freeze({rendererId,state,attempts,maxAttempts,backoffMs,nextAttemptAt,failure,
  history:Object.freeze(history.map(e=>({...e}))),
  basis:'modelled-recovery-control',measuredHere:false,
  notice:'Bounded modelled recovery decisions on a virtual clock; no live GPU-crash injection and no hardware claim.'});
 return Object.freeze({
  rendererId,
  // Detection: only a healthy viewport can fail; the failure stays visible.
  detectFailure(time,kind,reason){
   at(time);
   if(state!=='healthy')bad('Failure detected outside a healthy viewport');
   if(!RECOVERY_FAILURE_KINDS.includes(kind))bad('Unknown renderer failure kind: '+String(kind));
   attempts=0;backoffMs=baseBackoffMs;nextAttemptAt=null;
   failure={kind,reason:typeof reason==='string'?reason.slice(0,200):'renderer failure',at:time};
   transition('detect','failed',failure.kind,time);
   return snapshot();
  },
  // Recovery decision: restart the render loop first, degrade quality between
  // later attempts; the budget exhausts into the loud terminal fallback state.
  attemptRecovery(time){
   at(time);
   if(state!=='failed'&&state!=='backoff')bad('Recovery attempted outside a failure or backoff');
   if(attempts>=maxAttempts)bad('Attempt budget exhausted; viewport is in fallback');
   const action=attempts===0?'restart-render-loop':'degrade-quality';
   transition('attempt','recovering',action,time);
   return Object.freeze({action,attempt:attempts+1,at:time});
  },
  confirmRecovery(time){
   at(time);
   if(state!=='recovering')bad('Recovery confirmed outside an attempted recovery');
   attempts=0;backoffMs=baseBackoffMs;nextAttemptAt=null;failure=null;
   transition('recovered','healthy',null,time);
   return snapshot();
  },
  failRecovery(time){
   at(time);
   if(state!=='recovering')bad('Recovery failure reported outside an attempted recovery');
   attempts+=1;
   if(attempts>=maxAttempts){
    nextAttemptAt=null;
    transition('exhausted','fallback','attempt budget exhausted after '+attempts+' attempts',time);
   }else{
    backoffMs=Math.min(backoffMs*backoffFactor,maxBackoffMs);
    nextAttemptAt=time+backoffMs;
    transition('backoff','backoff','attempt '+attempts+' failed; next attempt at '+nextAttemptAt,time);
   }
   return snapshot();
  },
  snapshot,
 });
}

/* PRD-290: RECOVERY_FAILURE_KINDS listed 'context-lost' and rejected every other kind, yet nothing
   in the product could report it — a repo-wide search for context-loss handling found only the
   taxonomy entry itself. attachContextLossRecovery gives that branch a real emitter: a loss is
   recorded as 'context-lost' on the caller's recorder, a restore runs the restart attempt and
   confirms it, and the host keeps its own wake/repaint behaviour through onLost/onRestored.
   Two sources are supported on purpose. Babylon's Engine only fires its own observables when it
   attached the canvas listeners itself, and studio/demo-shell.mjs constructs its engine with
   {doNotHandleContextLost:true}, so that surface can only see the event on the canvas. The
   webglcontextlost handler calls preventDefault(), which is what makes the browser fire
   webglcontextrestored at all. Every handle is optional so a NullEngine or stub host cannot throw.
   Honest scope: this is signal wiring, not a GPU-crash simulator — whether the browser ever fires
   the event is unverified here (no local browser), and the recorder's own basis/measuredHere:false
   labelling is unchanged. */
export function attachContextLossRecovery({engine=null,canvas=null,recovery,clock=()=>Date.now(),onLost=null,onRestored=null}={}){
 if(!recovery||typeof recovery.detectFailure!=='function'||typeof recovery.snapshot!=='function')throw RangeError('Context-loss attach needs a renderer failure recorder');
 if(!engine?.onContextLostObservable?.add&&!canvas?.addEventListener)throw RangeError('Context-loss attach needs an engine observable or a canvas listener');
 const time=()=>{const value=Number(clock());return Number.isFinite(value)&&value>=0?value:0;};
 const state=()=>recovery.snapshot().state;
 let lost=false,losses=0,restores=0;
 const handleLost=()=>{
  if(lost)return;lost=true;losses+=1;
  // Only a healthy viewport can fail, so a second source for the same loss stays one record.
  if(state()==='healthy')recovery.detectFailure(time(),'context-lost','WebGL context lost');
  if(onLost)onLost(Object.freeze({losses,state:state()}));
 };
 const handleRestored=()=>{
  if(!lost)return;lost=false;restores+=1;
  const from=state();
  // The recorder only restarts a loss it actually holds; an inherited failure state is left alone.
  if(from==='failed'){const at=time();recovery.attemptRecovery(at);recovery.confirmRecovery(at);}
  if(onRestored)onRestored(Object.freeze({restores,from,state:state()}));
 };
 const observers=[],listeners=[];
 if(engine?.onContextLostObservable?.add&&engine?.onContextRestoredObservable?.add){
  observers.push([engine.onContextLostObservable,engine.onContextLostObservable.add(handleLost)]);
  observers.push([engine.onContextRestoredObservable,engine.onContextRestoredObservable.add(handleRestored)]);
 }
 if(canvas?.addEventListener){
  const lostEvent=event=>{event?.preventDefault?.();handleLost();};
  canvas.addEventListener('webglcontextlost',lostEvent);
  canvas.addEventListener('webglcontextrestored',handleRestored);
  listeners.push(['webglcontextlost',lostEvent],['webglcontextrestored',handleRestored]);
 }
 return Object.freeze({losses:()=>losses,restores:()=>restores,lost:()=>lost,
  sources:Object.freeze(observers.length&&listeners.length?['engine-observables','canvas-listeners']:observers.length?['engine-observables']:['canvas-listeners']),
  close(){for(const [observable,observer] of observers)observable?.remove?.(observer);for(const [name,listener] of listeners)canvas?.removeEventListener?.(name,listener);observers.length=0;listeners.length=0;}});
}

// Authored low-resolution procedural studio lighting. LDR approximation, not an HDR scan.
function studioEnvironment(B,scene,hdr=false){
 const size=hdr?128:64,faces=[];
 const directions=[(u,v)=>[1,v,-u],(u,v)=>[-1,v,u],(u,v)=>[u,1,-v],(u,v)=>[u,-1,v],(u,v)=>[u,v,1],(u,v)=>[-u,v,-1]];
 const lobe=(d,a,p)=>Math.pow(Math.max(0,d[0]*a[0]+d[1]*a[1]+d[2]*a[2]),p);
 for(const direction of directions){
  const face=hdr?new Float32Array(size*size*4):new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const u=x/(size-1)*2-1,v=1-y/(size-1)*2,raw=direction(u,v),length=Math.hypot(...raw),d=raw.map(n=>n/length);
   const up=Math.max(0,d[1]),horizon=Math.exp(-Math.abs(d[1])*6),softbox=lobe(d,[.60,.8,0],18)*180+lobe(d,[-.6,.64,-.48],24)*130,strip=lobe(d,[0,.6,.8],12)*65,base=12+up*30+horizon*18;
   const i=(y*size+x)*4;if(hdr){face[i]=base/255+(softbox+strip*.55)/55;face[i+1]=base*1.12/255+(softbox*.97+strip*.8)/55;face[i+2]=base*1.35/255+(softbox*.91+strip)/55;face[i+3]=1;}else{face[i]=clamp(base+softbox+strip*.55,0,255);face[i+1]=clamp(base*1.12+softbox*.97+strip*.8,0,255);face[i+2]=clamp(base*1.35+softbox*.91+strip,0,255);face[i+3]=255;}
  }
  faces.push(face);
 }
 const texture=new B.RawCubeTexture(scene,faces,size,B.Constants.TEXTUREFORMAT_RGBA,hdr?B.Constants.TEXTURETYPE_FLOAT:B.Constants.TEXTURETYPE_UNSIGNED_BYTE,true,false,B.Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
 texture.gammaSpace=!hdr;return texture;
}

function gridTexture(B,scene){
 const size=512,texture=new B.DynamicTexture('floor',{width:size,height:size},scene,false),context=texture.getContext();
 const gradient=context.createRadialGradient(size/2,size/2,size*.08,size/2,size/2,size*.52);
 gradient.addColorStop(0,'#223447');gradient.addColorStop(.65,'#14202d');gradient.addColorStop(1,'#0a1119');
 context.fillStyle=gradient;context.fillRect(0,0,size,size);
 context.strokeStyle='rgba(126,186,214,0.22)';context.lineWidth=2;
 for(let i=0;i<=4;i++){
  const p=i*size/4+.5;
  context.beginPath();context.moveTo(p,0);context.lineTo(p,size);context.stroke();
  context.beginPath();context.moveTo(0,p);context.lineTo(size,p);context.stroke();
 }
 texture.update();texture.wrapU=texture.wrapV=B.Texture.WRAP_ADDRESSMODE;texture.uScale=6;texture.vScale=6;texture.anisotropicFilteringLevel=8;
 return texture;
}

function authoredNormalTexture(B,scene,role){const size=64,texture=new B.DynamicTexture('authored normal '+role,{width:size,height:size},scene,true),ctx=texture.getContext(),image=ctx.createImageData(size,size),data=image.data;const height=(x,y)=>{const u=x/size*Math.PI*2,v=y/size*Math.PI*2;if(role==='rubber')return Math.sin(u*4+Math.sin(v*2))*Math.sin(v*7)*.30;if(role==='interior')return (Math.sin(u*11)+Math.sin(v*13)+Math.sin((u+v)*17))*.055;if(role==='grille')return Math.cos(u*6)*Math.cos(v*6)*.25;if(role==='paint')return (Math.sin(u*13+v*9)+Math.cos(v*15-u*11))*.025;return Math.sin(u*6)*Math.sin(v*6)*.07;};for(let y=0;y<size;y++)for(let x=0;x<size;x++){const dx=height(x+1,y)-height(x-1,y),dy=height(x,y+1)-height(x,y-1),n=Math.hypot(dx,dy,1),i=(y*size+x)*4;data[i]=127.5*(1-dx/n);data[i+1]=127.5*(1-dy/n);data[i+2]=127.5*(1+1/n);data[i+3]=255;}ctx.putImageData(image,0,0);texture.update(false);texture.gammaSpace=false;texture.wrapU=texture.wrapV=B.Texture.WRAP_ADDRESSMODE;texture.uScale=texture.vScale=role==='paint'?12:role==='rubber'?4:6;texture.anisotropicFilteringLevel=4;return texture;}

function contactShadow(B,scene){
 const size=256,texture=new B.DynamicTexture('contact',{width:size,height:size},scene,false),context=texture.getContext();
 const gradient=context.createRadialGradient(size/2,size/2,size*.04,size/2,size/2,size*.5);
 gradient.addColorStop(0,'rgba(0,0,0,0.9)');gradient.addColorStop(.5,'rgba(0,0,0,0.45)');gradient.addColorStop(1,'rgba(0,0,0,0)');
 context.fillStyle=gradient;context.fillRect(0,0,size,size);texture.update();
 const material=new B.StandardMaterial('contact shadow material',scene);material.diffuseColor=B.Color3.Black();material.specularColor=B.Color3.Black();
 material.disableLighting=true;material.opacityTexture=texture;material.backFaceCulling=false;
 const plane=B.MeshBuilder.CreateGround('contact shadow',{width:5.4,height:3},scene);plane.position.y=.002;plane.material=material;plane.isPickable=false;
 return plane;
}

// Encode the existing unsigned-byte RGBA render-target readback without creating a second WebGL context.
// Babylon's screenshot readback is bottom-up; copy rows into the browser's top-down image buffer.
export function encodeRenderedPng(width,height,pixels,invertY=true,createCanvas=()=>document.createElement('canvas')){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>3840||height>2160)throw Error('Invalid PNG dimensions');
 if(!(pixels instanceof Uint8Array||pixels instanceof Uint8ClampedArray)||pixels.length!==width*height*4||typeof invertY!=='boolean')throw Error('Invalid RGBA screenshot pixels');
 const target=createCanvas();target.width=width;target.height=height;
 const context=target.getContext('2d');
 if(!context||typeof target.toDataURL!=='function')throw Error('PNG encoding unavailable');
 const image=context.createImageData(width,height),stride=width*4;
 for(let row=0;row<height;row++){
  const start=(invertY?height-1-row:row)*stride;
  image.data.set(pixels.subarray(start,start+stride),row*stride);
 }
 context.putImageData(image,0,0);
 const result=target.toDataURL('image/png');
 if(typeof result!=='string'||!result.startsWith('data:image/png;base64,')||result.length<23)throw Error('Invalid renderer image');
 return result;
}

// Copy each completed WebGL frame synchronously, before the drawing buffer is discarded.
// The encoder receives actual rendered pixels from a separate 2D capture surface.
export function createRenderedVideoCapture(source,size,createCanvas=()=>document.createElement('canvas')){
 const {width,height}=size;
 if(source.width!==width||source.height!==height)throw Error('Capture source size mismatch');
 const target=createCanvas();target.width=width;target.height=height;
 const context=target.getContext('2d',{alpha:false});
 if(!context||typeof target.captureStream!=='function')throw Error('Rendered video capture unavailable');
 const stream=target.captureStream(0),track=stream.getVideoTracks()[0];
 let closed=false,error=null,frames=0,last=null;
 const close=()=>{if(closed)return;closed=true;for(const item of stream.getTracks())item.stop();};
 if(!track||typeof track.requestFrame!=='function'){close();throw Error('Explicit video frame capture unavailable');}
 return Object.freeze({stream,close,get frames(){return frames;},get error(){return error;},
  submit(now){
   if(closed)return false;
   try{
    if(!Number.isFinite(now)||(last!==null&&now<last))throw Error('Invalid capture timestamp');
    if(last!==null&&now-last<1000/30)return false;
    if(source.width!==width||source.height!==height)throw Error('Capture source resized');
    track.requestFrame();context.drawImage(source,0,0,width,height);
    last=now;frames++;return true;
   }catch(e){error=e;close();return false;}
  }
 });
}

// Resolve the hover identity of one picked mesh from its declared metadata. Only the
// three admitted viewport entity classes carry hover feedback: scene editor entities,
// engineering assembly parts and ECU markers. A mesh without declared entity metadata —
// or with an empty or non-string identity — never receives hover feedback. Nothing here
// joins a hover to requirements, evidence files or any engineering record.
export function hoverEntityIdentity(metadata){
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata))return null;
 if(typeof metadata.sceneEntity==='string'&&metadata.sceneEntity)return {kind:'sceneEntity',id:metadata.sceneEntity};
 if(typeof metadata.engineeringId==='string'&&metadata.engineeringId)return {kind:'engineering',id:metadata.engineeringId};
 if(typeof metadata.ecu==='string'&&metadata.ecu)return {kind:'ecu',id:metadata.ecu};
 return null;
}

// Authored and imported buffers use a right-handed mathematical normal convention.
 // After reflecting z and reversing the triangle, an outward-facing surface projects
 // clockwise through Babylon's left-handed camera. Its custom mesh default is CCW.
 // Explicitly select the matching orientation; do not disable back-face culling.
export function applyMirroredSurface(B,mesh,geometry){
 const data=new B.VertexData();
 data.positions=geometry.positions.map((v,i)=>i%3===2?-v:v);
 data.normals=geometry.normals.map((v,i)=>i%3===2?-v:v);
 data.indices=geometry.indices.slice();
 for(let i=0;i<data.indices.length;i+=3)[data.indices[i+1],data.indices[i+2]]=[data.indices[i+2],data.indices[i+1]];
 if(geometry.uvs)data.uvs=geometry.uvs;
 data.applyToMesh(mesh);
 mesh.sideOrientation=B.Material.ClockWiseSideOrientation;
}

export async function makeRenderer(canvas,onPick,onStats,{authoredGeometry=false,onEngineeringPick=null,onScenePick=null,onSceneTransform=null,engineFactory=null,environmentWorld=null}={}){
 const B=globalThis.BABYLON;if(!B)throw Error('Local Babylon.js not installed');
 // engineFactory exists so headless NullEngine tests can construct the real renderer graph;
 // the browser default is unchanged.
 const engine=engineFactory?engineFactory(canvas,B):new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true,powerPreference:'high-performance'});
 const backend=engine.webGLVersion===2?'WebGL2':'WebGL';
 let webGPUProbe={state:'not-probed'};
 const glInfo=engine.getGlInfo?.()??{};
 const softwareRendererHint=/swiftshader|llvmpipe|softpipe|software renderer/i.test(String(glInfo.renderer??''));
 // Honest runtime capability probes: WebGL version, engine caps, GL extension list and the
 // renderer string. Missing probes stay unprobed; nothing is assumed operational.
 let glExtensions=null;try{glExtensions=engine._gl?.getSupportedExtensions?.()??null;}catch{glExtensions=null;}
 const capabilities=detectGraphicsCapabilities({webGLVersion:engine.webGLVersion,softwareRenderer:softwareRendererHint,
  caps:engine.getCaps(),extensions:glExtensions,rendererString:String(glInfo.renderer??''),maxTextureSize:engine.getCaps().maxTextureSize,
  hardwareConcurrency:globalThis.navigator?.hardwareConcurrency,deviceMemoryGiB:globalThis.navigator?.deviceMemory});
 const engineFeatureSupport=describeEngineFeatureSupport(B);
 let configuration=selectRenderConfiguration({capabilities});
 const adaptive=createAdaptiveQuality({hardwareConcurrency:globalThis.navigator?.hardwareConcurrency,
  deviceMemory:globalThis.navigator?.deviceMemory,softwareRendererHint,webGLVersion:engine.webGLVersion});
 const frameWindow=createFrameIntervalWindow();let intervalStats=frameWindow.stats();
 const scene=new B.Scene(engine);scene.clearColor=new B.Color4(.026,.043,.066,1);
 let environmentMode='none',environmentProvenance=null,environmentGeneration=0,environmentRequest=null;
 try{scene.environmentTexture=studioEnvironment(B,scene);scene.environmentIntensity=1.15;environmentMode='procedural-ldr'}catch(e){scene.environmentTexture=null}
 const camera=new B.ArcRotateCamera('engineering',-Math.PI/3.4,1.12,6.0,new B.Vector3(0,.7,0),scene);
 camera.attachControl(canvas,true);camera.lowerRadiusLimit=1.2;camera.upperRadiusLimit=24;camera.wheelDeltaPercentage=.02;
 camera.lowerBetaLimit=.05;camera.upperBetaLimit=Math.PI-.05;camera.panningSensibility=900;camera.minZ=.025;
 const hemi=new B.HemisphericLight('ambient',new B.Vector3(0,1,0),scene);hemi.intensity=.42;hemi.diffuse=new B.Color3(.76,.85,.98);hemi.groundColor=new B.Color3(.07,.09,.12);
 const key=new B.DirectionalLight('key',new B.Vector3(-.45,-1,.7),scene);key.intensity=2.6;key.diffuse=new B.Color3(1,.97,.92);
 key.position=new B.Vector3(3.6,7.6,-5.4);
 const rim=new B.DirectionalLight('rim',new B.Vector3(.7,-.35,-.9),scene);rim.intensity=.7;rim.diffuse=new B.Color3(.45,.75,1);
 const fill=new B.DirectionalLight('fill',new B.Vector3(-.2,-.4,-1),scene);fill.intensity=.4;fill.diffuse=new B.Color3(.75,.82,1);
 let pipeline=null,shadows=null,ao=null,aoRequested=false,aoState='off';
 // W2-CLOSURE state carried by the merge: generalized instancing plan, multi-lobe paint
 // configuration and the live GPU usage probe. Motion blur, SSR, fog and parallax stay on the
 // R1 reviewed rig stack (motionBlurRig/ssrRig/heightFog/nativeFogState); the parallel w2
 // post-process duplicates were dropped so every feature reports one honest source.
 let multiLobePaintState=null,instancingPlan=null;
 const gpuUsageProbe=createGpuUsageProbe({gl:engine._gl??null,engine});
 try{
  shadows=new B.ShadowGenerator(1024,key);shadows.useBlurExponentialShadowMap=true;shadows.blurKernel=24;shadows.darkness=.4;
 }catch(e){shadows=null}
 try{
  pipeline=new B.DefaultRenderingPipeline('premium',true,scene,[camera]);
  pipeline.samples=1;pipeline.fxaaEnabled=true;
  pipeline.imageProcessing.toneMappingEnabled=true;pipeline.imageProcessing.toneMappingType=B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipeline.imageProcessing.exposure=1.25;pipeline.imageProcessing.contrast=1.12;
  pipeline.imageProcessing.vignetteEnabled=true;pipeline.imageProcessing.vignetteWeight=1.2;pipeline.imageProcessing.vignetteStretch=.4;
  pipeline.bloomEnabled=true;pipeline.bloomThreshold=1;pipeline.bloomWeight=.12;pipeline.bloomKernel=48;pipeline.bloomScale=.5;
 }catch(e){pipeline=null}
 function updateAO(){
  const wanted=aoRequested&&adaptive.settings().tier<=1;
  if(!wanted){if(ao){try{disposeNamedRenderPipeline(scene.postProcessRenderPipelineManager,'studio-ao',ao,true);}catch{}ao=null;}aoState=aoRequested?'reduced-quality':'off';return;}
  if(ao||aoState==='unavailable')return;
  if(engine.webGLVersion!==2||typeof B.SSAO2RenderingPipeline!=='function'||B.SSAO2RenderingPipeline.IsSupported===false){aoState='unavailable';return;}
  try{ao=new B.SSAO2RenderingPipeline('studio-ao',scene,{ssaoRatio:.5,blurRatio:.5},[camera]);ao.radius=.45;ao.totalStrength=.8;ao.samples=8;aoState='enabled';}
  catch(e){try{disposeNamedRenderPipeline(scene.postProcessRenderPipelineManager,'studio-ao',ao);}catch{}ao=null;aoState='unavailable';}
 }
 function beginEnvironmentChange(){environmentRequest?.abort();environmentRequest=null;return ++environmentGeneration;}
 function checkEnvironmentCapability(){const caps=engine.getCaps();if(!caps.textureFloat||!caps.textureFloatLinearFiltering)throw Error('Floating-point filtered environment unavailable; previous lighting retained');}
 function installEnvironment(bytes,metadata,mode,generation){
  if(disposed||generation!==environmentGeneration)throw Error('HDRI import superseded');
  const image=decodeRadianceHdr(bytes);
  if(metadata.width&&metadata.width!==image.width||metadata.height&&metadata.height!==image.height)throw Error('HDRI dimensions differ from pinned metadata');
  const size=256,faces=radianceCubeFaces(image,size);
  const texture=new B.RawCubeTexture(scene,faces,size,B.Constants.TEXTUREFORMAT_RGBA,B.Constants.TEXTURETYPE_FLOAT,true,false,B.Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);texture.gammaSpace=false;
  const prior=scene.environmentTexture;scene.environmentTexture=texture;refreshRefractionTexture(texture);prior?.dispose();environmentMode=mode;environmentProvenance={...metadata,width:image.width,height:image.height,cubeSize:size};wake();report();return {...environmentProvenance};
 }
 function refreshRefractionTexture(texture){if(glass.subSurface?.isRefractionEnabled)glass.subSurface.refractionTexture=texture??scene.environmentTexture;}
 function pbr(name,hex,options={}){
  const m=new B.PBRMaterial(name,scene);m.albedoColor=B.Color3.FromHexString(hex);m.metallic=options.metallic??.6;m.roughness=options.roughness??.35;
  if(options.texture)m.albedoTexture=options.texture;
  if(options.emissive){m.emissiveColor=B.Color3.FromHexString(options.emissive);m.emissiveIntensity=options.emissiveIntensity??1}
  if(options.clearCoat){m.clearCoat.isEnabled=true;m.clearCoat.intensity=.75;m.clearCoat.roughness=.08}
  if(options.alpha!==undefined&&options.alpha<1){m.alpha=options.alpha;m.transparencyMode=B.Material.MATERIAL_ALPHABLEND;m.backFaceCulling=false;m.twoSidedLighting=true}
  if(options.type==='glass'){m.metallic=.15;m.roughness=.05;m.indexOfRefraction=1.5;m.alpha=options.alpha??.28;m.transparencyMode=B.Material.MATERIAL_ALPHABLEND;m.backFaceCulling=false;m.twoSidedLighting=true}
  return m;
 }
 const paint=pbr('oemPaint','#2a627c',{metallic:.65,roughness:.28,clearCoat:true}),trim=pbr('trim','#1b232c',{metallic:.7,roughness:.38}),
  glass=pbr('glass','#5ea9c4',{type:'glass',alpha:.24}),rubber=pbr('rubber','#0a0d11',{metallic:.02,roughness:.92}),
  rimMat=pbr('rim','#aab7c6',{metallic:.95,roughness:.18}),accent=pbr('accent','#65e8c1',{metallic:.1,roughness:.4,emissive:'#2fae8c',emissiveIntensity:1.4}),
  ringMat=pbr('ring','#1c5f52',{metallic:.1,roughness:.5,emissive:'#2fae8c',emissiveIntensity:.55}),
  offline=pbr('removed','#8a5560',{metallic:.2,roughness:.6,emissive:'#4a1f27',emissiveIntensity:.7}),
  selectedMat=pbr('selected','#ffce8a',{metallic:.3,roughness:.3,emissive:'#c48a3c',emissiveIntensity:1.6});
 const allocationLow=pbr('allocation low','#53c7a2',{metallic:.15,emissive:'#207a63'}),allocationMid=pbr('allocation mid','#4ec8ea',{metallic:.15,emissive:'#247a9c'}),allocationHigh=pbr('allocation high','#eeb763',{metallic:.15,emissive:'#986423'}),allocationOver=pbr('allocation exceeded','#f38383',{metallic:.15,emissive:'#a33c3c'});
 const ground=new B.MeshBuilder.CreateGround('ground',{width:26,height:26},scene),grid=gridTexture(B,scene);
 ground.material=pbr('ground','#ffffff',{metallic:0,roughness:.94,texture:grid});ground.position.y=-.02;ground.isPickable=false;ground.receiveShadows=true;
 const contactBlob=contactShadow(B,scene);
 const dais=new B.MeshBuilder.CreateTorus('dais',{diameter:9.4,thickness:.03,tessellation:96},scene);
 dais.position.y=.005;dais.material=ringMat;dais.isPickable=false;dais.alpha=.4;
 // ---- W1-RENDER photorealistic stack: every feature is configuration-gated, lazily built and
 // reported through featureStatus(). A feature that fails its capability probe stays off and is
 // never presented as operational.
 let sky=null,skyStatus='off',vls=null,vlsEmitter=null,vlsGlowMaterial=null,vlsStatus='off',dofState=null,
  probeRig=null,probeStatus='off',particles=null,particlesStatus='off',decalRig=null,studMesh=null,studStatus='off',
  cascadeRig=null,cascadeStatus='off',heightFog=null,nativeFogState=null,motionBlurRig=null,motionBlurStatus='off',ssrRig=null,ssrStatus='off';
 const shadowCasters=new Set();
 const configurationDefinition=()=>RENDER_CONFIGURATIONS[configuration.configuration];
 function ensureSky(){
  if(sky||skyStatus!=='off')return sky;
  try{
   // Sun opposes the key light travel direction (-.45,-1,.7).
   sky=createProceduralSky(B,scene,{sunDirection:[.45,1,-.7]});skyStatus='enabled';
  }catch(e){skyStatus='unavailable: '+e.message;}
  return sky;
 }
 function ensureVolumetric(){
  if(vls||vlsStatus!=='off')return;
  try{
   if(!vlsEmitter){
    vlsEmitter=B.MeshBuilder.CreateSphere('sun glow',{diameter:7,segments:8},scene);
    vlsEmitter.isPickable=false;vlsGlowMaterial=pbr('sun glow','#fff3d6',{metallic:0,roughness:1,emissive:'#ffdf9e',emissiveIntensity:3});
    vlsEmitter.material=vlsGlowMaterial;vlsEmitter.position.set(13.5,30,-21);
   }
   vls=createVolumetricScattering(B,scene,camera,vlsEmitter,{samples:80});vlsStatus='enabled';
  }catch(e){vlsStatus='unavailable: '+e.message;}
 }
 function ensureProbe(){
  if(probeRig||probeStatus!=='off')return probeRig;
  try{
   probeRig=attachReflectionProbe(B,scene,{size:128,meshes:[ground,dais,...parts.map(p=>p.mesh)]});
   probeStatus='enabled';
  }catch(e){probeStatus='unavailable: '+e.message;}
 }
 function ensureMotionBlur(config){
  if(motionBlurRig||motionBlurStatus.startsWith('unavailable'))return motionBlurRig;
  try{
   motionBlurRig=createMotionBlurRig(B,scene,camera,config??{});
   motionBlurStatus='enabled';
  }catch(e){motionBlurRig=null;motionBlurStatus='unavailable: '+e.message;}
  return motionBlurRig;
 }
 function ensureScreenSpaceReflections(config){
  if(ssrRig||ssrStatus.startsWith('unavailable'))return ssrRig;
  try{
   ssrRig=createScreenSpaceReflectionRig(B,scene,camera,config??{});
   ssrStatus='enabled';
  }catch(e){ssrRig=null;ssrStatus='unavailable: '+e.message;}
  return ssrRig;
 }
 function bindProbeReflections(enabled){
  const texture=enabled&&probeRig?probeRig.probe.cubeTexture:null;
  for(const material of [paint,rimMat,glass])material.reflectionTexture=texture;
  for(const entry of authoredMaterials.values())entry.material.reflectionTexture=texture;
  for(const surface of assetSurfaces.values())surface.material.reflectionTexture=texture;
 }
 function ensureParticles(){
  if(particles||particlesStatus!=='off')return particles;
  try{
   const size=32,dot=new B.DynamicTexture('dust',{width:size,height:size},scene,false),ctx=dot.getContext();
   const gradient=ctx.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);
   gradient.addColorStop(0,'rgba(255,255,255,0.9)');gradient.addColorStop(1,'rgba(255,255,255,0)');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,size,size);dot.update();dot.hasAlpha=true;
   particles=new B.ParticleSystem('ambient dust',140,scene);
   particles.particleEmitterType=new B.BoxParticleEmitter();
   particles.particleEmitterType.minEmitBox=new B.Vector3(-3,0,-2);particles.particleEmitterType.maxEmitBox=new B.Vector3(3,1.6,2);
   particles.emitter=new B.Vector3(0,1,0);
   particles.particleTexture=dot;
   particles.color1=new B.Color4(.62,.72,.88,.05);particles.color2=new B.Color4(.8,.86,.96,.025);particles.colorDead=new B.Color4(.5,.6,.7,0);
   particles.minSize=.012;particles.maxSize=.032;particles.minLifeTime=6;particles.maxLifeTime=12;particles.emitRate=14;
   particles.blendMode=B.ParticleSystem.BLENDMODE_STANDARD;particles.gravity=B.Vector3.Zero();
   particles.minEmitPower=.01;particles.maxEmitPower=.05;
   particles.direction1=new B.Vector3(-.02,.01,-.02);particles.direction2=new B.Vector3(.02,.03,.02);
   particlesStatus='enabled';
  }catch(e){particlesStatus='unavailable: '+e.message;}
 }
 function ensureDecals(){
  if(decalRig||decalStatus()!=='off')return decalRig;
  try{
   const size=128,texture=new B.DynamicTexture('contact decal',{width:size,height:size},scene,false),ctx=texture.getContext();
   const gradient=ctx.createRadialGradient(size/2,size/2,size*.05,size/2,size/2,size*.5);
   gradient.addColorStop(0,'rgba(0,0,0,0.85)');gradient.addColorStop(.55,'rgba(0,0,0,0.4)');gradient.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,size,size);texture.update();
   decalRig=createContactDecals(B,scene,{ground,texture,size:[1.15,.65],
    positions:[[1.38,-.019,.98],[1.38,-.019,-.98],[-1.38,-.019,.98],[-1.38,-.019,-.98]]});
  }catch(e){decalRig=null;}
  return decalRig;
 }
 function decalStatus(){return decalRig?'enabled':'off';}
 function ensureStuds(){
  if(studMesh||studStatus!=='off')return;
  const definition=configurationDefinition();
  if(definition.gpuInstancing!=='thin'){studStatus='not-requested';return;}
  if(engine.getCaps().instancedArrays!==true){studStatus='unsupported: instanced-arrays caps probe failed';return;}
  try{
   studMesh=B.MeshBuilder.CreateCylinder('survey stud',{diameter:.06,height:.03,tessellation:8},scene);
   studMesh.material=ringMat;studMesh.isPickable=false;studMesh.receiveShadows=false;
   const positions=Array.from({length:48},(_,i)=>{const angle=i/48*Math.PI*2;return [Math.cos(angle)*4.7,.015,Math.sin(angle)*4.7];});
   // W2-CLOSURE (S46-11): the draw plan is computed through the generalized instancing pipeline
   // (geometry-keyed batches -> thin-instance plan gated on the real caps probe), not a hardcoded
   // thin-instance call. Merge-mode batches keep the CPU-merge fallback.
   const batches=instanceBatches(positions.map((_,i)=>({id:'stud-'+i,geometryKey:'survey-stud'})));
   instancingPlan=planInstancingBatches({batches,caps:engine.getCaps()});
   const plan=instancingPlan.plans[0];
   if(plan.mode!=='thin-instance'){studStatus='unsupported: instancing plan reports mode '+plan.mode+' ('+plan.reason+')';studMesh.dispose();studMesh=null;return;}
   studMesh.thinInstanceSetBuffer('matrix',thinInstanceMatrices(positions));
   studStatus='enabled: '+studMesh.thinInstanceCount+' thin instances via generalized instancing plan';
  }catch(e){studStatus='unavailable: '+e.message;}
 }
 function ensureCascadeRig(){
  if(cascadeRig||!shadows||cascadeStatus==='unavailable')return;
  try{
   // W2-CLOSURE (S05-13): prefer the engine-provided CascadedShadowGenerator (camera-following
   // splits, engine-managed blending), gated on the engine's own IsSupported probe. Under
   // NullEngine/WebGL1 the probe reports false and the rig refuses; the static dual-cascade
   // fallback keeps the previous honest behaviour with its recorded limitation.
   const plan=planCascadeConfiguration({near:.5,far:14,cascades:2,strategy:'logarithmic',mapSize:1024});
   const engineRig=createCascadedShadowRig(B,scene,{light:key,plan,capabilities:{webGL:{version:engine.webGLVersion}}});
   if(engineRig.generator){
    cascadeRig={splits:plan.splits,engineRig,engineManaged:true,nearSplit:plan.splits[0].far};
    cascadeStatus='enabled: engine CascadedShadowGenerator rig (camera-following splits; engine-managed blending)';
    for(const caster of shadowCasters)routeCaster(caster);
    return;
   }
   const splits=plan.splits;
   const farLight=new B.DirectionalLight('key far cascade',key.direction.clone(),scene);
   farLight.intensity=key.intensity;farLight.diffuse=key.diffuse.clone();farLight.position=key.position.clone();
   const farShadows=new B.ShadowGenerator(1024,farLight);
   farShadows.useBlurExponentialShadowMap=true;farShadows.blurKernel=24;farShadows.darkness=.4;
   // Tight near frustum on the key light; wide far frustum on the far light. Static banding by
   // mesh distance from the vehicle root: camera-following splits are not implemented.
   key.orthoLeft=-3.2;key.orthoRight=3.2;key.orthoTop=3.2;key.orthoBottom=-3.2;
   farLight.orthoLeft=-8;farLight.orthoRight=8;farLight.orthoTop=8;farLight.orthoBottom=-8;
   cascadeRig={splits,farLight,farShadows,nearSplit:splits[0].far,engineManaged:false,engineRigReason:engineRig.reason};
   cascadeStatus='enabled: static dual-cascade rig; camera-following splits not implemented (engine cascade probe: '+engineRig.reason+')';
   for(const caster of shadowCasters)routeCaster(caster);
  }catch(e){cascadeStatus='unavailable: '+e.message;cascadeRig=null;}
 }
 function disposeCascadeRig(){
  if(!cascadeRig)return;
  for(const caster of shadowCasters)try{
   if(cascadeRig.engineManaged){cascadeRig.engineRig.generator.removeShadowCaster(caster);shadows?.addShadowCaster(caster);}
   else{cascadeRig.farShadows.removeShadowCaster(caster);shadows?.addShadowCaster(caster);}
  }catch(e){}
  if(cascadeRig.engineManaged){try{cascadeRig.engineRig.dispose();}catch(e){}}
  else{try{cascadeRig.farShadows.dispose();}catch(e){}cascadeRig.farLight.dispose();}
  cascadeRig=null;cascadeStatus='off';
 }
 function routeCaster(mesh){
  if(!cascadeRig||!shadows)return;
  if(cascadeRig.engineManaged){try{shadows.removeShadowCaster(mesh);cascadeRig.engineRig.generator.addShadowCaster(mesh);}catch(e){}return;}
  const distance=mesh.position?.length()??0;
  try{
   if(distance>cascadeRig.nearSplit){shadows.removeShadowCaster(mesh);cascadeRig.farShadows.addShadowCaster(mesh);}
   else{cascadeRig.farShadows.removeShadowCaster(mesh);shadows.addShadowCaster(mesh);}
  }catch(e){}
 }
 function applyConfiguration(){
  wake();const definition=configurationDefinition();
  if(definition.sky){const skyRef=ensureSky();if(skyRef)skyRef.mesh.setEnabled(true);}
  else if(sky)sky.mesh.setEnabled(false);
  if(definition.volumetricLightScattering){ensureVolumetric();if(vlsEmitter)vlsEmitter.setEnabled(true);}
  else if(vlsEmitter)vlsEmitter.setEnabled(false);
  if(definition.reflectionProbe){ensureProbe();bindProbeReflections(true);}
  else bindProbeReflections(false);
  if(definition.particles&&!reduced&&!userReduced){const dust=ensureParticles();if(dust)dust.start();}
  else particles?.stop();
  if(definition.decals){const rig=ensureDecals();rig?.setEnabled(true);contactBlob.setEnabled(false);}
  else{decalRig?.setEnabled(false);contactBlob.setEnabled(true);}
  ensureStuds();
  const enhanced=definition.paint==='enhanced';
  configureAutomotivePaint(B,paint,{enhanced,clearCoatIntensity:.75,clearCoatRoughness:.08});
  // W2-CLOSURE (S05-33): bounded flip-flop multi-lobe paint configuration (engine-side
  // single-anisotropic-lobe approximation informed by the dual-lobe kernel).
  multiLobePaintState=enhanced?configureMultiLobePaint(B,paint,{enabled:true,baseRoughness:.28,flipRoughness:.12,anisotropyIntensity:.6}):null;
  for(const [role,entry] of authoredMaterials)if(role==='paint')configureAutomotivePaint(B,entry.material,{enhanced,clearCoatIntensity:.7,clearCoatRoughness:.09});
  for(const [role,entry] of authoredMaterials)if(role==='interior')configureSubsurface(entry.material,{enabled:definition.subsurfaceTranslucency,intensity:.4});
  configureGlassRefraction(glass,{enabled:definition.refraction,refractionTexture:scene.environmentTexture});
  if(pipeline)pipeline.samples=definition.samples===4&&engine.webGLVersion===2?4:1;
  if(definition.depthOfField&&pipeline){try{dofState=configureDepthOfField(pipeline,{enabled:true,focusDistanceMm:Math.max(500,camera.radius*1000),focalLengthMm:50,fStop:2.8,blurLevel:1});}catch(e){dofState=null;}}
  else dofState=null;
  if(definition.shadows==='dual-cascade')ensureCascadeRig();else disposeCascadeRig();
  report();
 }
 function featureStatus(){
  const definition=configurationDefinition();
  return Object.freeze({
   configuration:configuration.configuration,requestedAvailable:configuration.requestedAvailable,reasons:[...configuration.reasons],
   rayTracing:Object.freeze({operational:false,reason:'Babylon.js 7.54.3 ships no hardware ray-tracing backend; never reported operational'}),
   pathTracing:Object.freeze({operational:false,reason:'No offline path tracer in the admitted engine; offline-cinematic is a real-time capture mode'}),
   globalIllumination:Object.freeze({operational:false,reason:'No GI implementation; reflection probes plus optional SSAO approximate ambient bounce only'}),
   motionBlur:Object.freeze({operational:motionBlurRig!==null,evidence:motionBlurRig?'motion-blur-post-process':'none',reason:motionBlurRig?motionBlurStatus:'DefaultRenderingPipeline 7.54.3 exposes no motion blur; the object-based MotionBlurPostProcess rig is wired via setMotionBlur, velocity derives from scene object motion, gated on WebGL2 MRT support which NullEngine reports absent (never claimed operational headlessly); browser runtime verification pending'}),
   screenSpaceReflections:Object.freeze({operational:ssrRig!==null,evidence:ssrRig?'screen-space-reflection-post-process':'none',reason:ssrRig?ssrStatus:'Engine SSR post-process present in 7.54.3; wired via setScreenSpaceReflections with validated gating and a WebGL2 MRT probe NullEngine fails; ReflectionProbe cube capture provides real-time reflections meanwhile; browser runtime verification pending'}),
   volumetricFog:Object.freeze({operational:heightFog!==null,evidence:heightFog?'height-fog-noise-post-process':'none',note:'bounded height-band fog + value-noise approximation; not a raymarched volumetric integration'}),
   sceneFog:Object.freeze({operational:nativeFogState!==null&&nativeFogState.enabled===true,evidence:nativeFogState?nativeFogState.mode:'none',note:'native engine exponential/linear distance fog'}),
   realTimeReflections:Object.freeze({operational:probeRig!==null,evidence:probeRig?'reflection-probe':'none'}),
   cascadedShadowMaps:Object.freeze({operational:cascadeRig!==null,partial:cascadeRig!==null,engineManaged:Boolean(cascadeRig?.engineManaged),reason:cascadeRig?cascadeStatus:'single blurred map only'}),
   depthOfField:Object.freeze({operational:Boolean(dofState),evidence:pipeline?'default-rendering-pipeline':'none'}),
   volumetricLightScattering:Object.freeze({operational:vls!==null,evidence:vls?'volumetric-light-scattering-post-process':'none'}),
   sky:Object.freeze({operational:sky!==null&&sky.mesh.isEnabled(),evidence:sky?'procedural-scattering-shader':'none',note:'analytic single-scattering approximation, not full atmospheric integration'}),
   decals:Object.freeze({operational:decalRig!==null&&decalRig.meshes.some(mesh=>mesh.isEnabled()),evidence:decalRig?'babylon-decal-projection':'none'}),
   parallaxMapping:Object.freeze({operational:[...authoredMaterials].some(([,entry])=>entry.material.useParallax===true&&entry.material.bumpTexture!==null),evidence:'pbr-parallax-mapping-against-authored-normal-texture',note:'occlusion parallax not enabled: authored normal maps are not depth-encoded; parallax only'}),
   particleRendering:Object.freeze({operational:particles!==null&&particles.isStarted?.()===true,evidence:particles?'babylon-particle-system':'none'}),
   gpuInstancing:Object.freeze({operational:studStatus.startsWith('enabled'),evidence:studStatus,fallback:'CPU merge batching'}),
   subsurfaceScattering:Object.freeze({operational:[...authoredMaterials].some(([role,entry])=>role==='interior'&&entry.material.subSurface?.isTranslucencyEnabled===true),evidence:'pbr-sub-surface-translucency'}),
   refraction:Object.freeze({operational:glass.subSurface?.isRefractionEnabled===true&&Boolean(glass.subSurface?.refractionTexture),evidence:'pbr-sub-surface-refraction-against-environment'}),
   ambientOcclusion:Object.freeze({operational:aoState==='enabled',state:aoState}),
   hoverFeedback:Object.freeze({operational:hoverLayer!==null,evidence:hoverLayerStatus,note:'static single-mesh additive highlight over the picked entity; no animation, so idle suspension and reduced motion are untouched; pixel appearance is browser-verification pending'}),
   automotivePaint:Object.freeze({mode:definition.paint,note:'clear coat plus sheen lobe approximation',
    multiLobe:multiLobePaintState?Object.freeze({configured:true,rendered:false,note:multiLobePaintState.note}):null})});
 }
 // W2-CLOSURE (S46-02): simulated reference model over the renderer's declared live resources.
 // Never a hardware measurement; hardwareGpuQualification stays NOT ASSERTED.
 function gpuBudgetReport(){
  try{
   const textures=scene.textures.filter(t=>typeof t.getSize==='function').map(t=>{
    const size=t.getSize();return {width:Math.max(1,Math.round(size.width)),height:Math.max(1,Math.round(size.height)),format:'rgba8'};});
   const cascadeMaps=cascadeRig?.engineManaged?cascadeRig.engineRig.plan.splits.map(()=>({size:1024})):cascadeRig?[{size:1024}]:[];
   return estimateGpuMemoryBudget({textures,cascadeMaps,budgetBytes:512*1024*1024});
  }catch(e){return null;}
 }
 // W2-CLOSURE (S46-02): deterministic resource-release ordering over the resources actually
 // present on this runtime.
 function releasePlan(){
  const present=new Set(['textures','geometry']);
  if(motionBlurRig||ssrRig||heightFog||ao)present.add('post-processes');
  if(pipeline)present.add('render-targets');
  if(cascadeRig)present.add('cascade-rigs');
  if(shadows||cascadeRig)present.add('shadows');
  if(probeRig)present.add('reflection-probes');
  try{return planResourceRelease({present:[...present]});}catch(e){return null;}
 }
 let lighting='engineering';
 const root=new B.TransformNode('vehicle',scene),shell=new B.TransformNode('shell',scene);shell.parent=root;
 const parts=[],wheelPivots=[],wheelSpin=[];
 let engineeringAssembly=null,vehicleCamera=null;
 function setEngineeringAssembly(spec){
  if(spec){if(walkthrough){walkthrough=false;camera.attachControl(canvas,true);}if(!engineeringAssembly)engineeringAssembly=mountAssemblyGeometry({B,scene,pbr,selectedMaterial:selectedMat,wake});if(!engineeringAssembly.active()){vehicleCamera={target:camera.target.clone(),radius:camera.radius,alpha:camera.alpha,beta:camera.beta};camera.setTarget(new B.Vector3(0,.35,0));camera.radius=2.3;camera.alpha=-Math.PI/3;camera.beta=.85;}engineeringAssembly.set(spec);root.setEnabled(false);}
  else if(engineeringAssembly?.active()){engineeringAssembly.set(null);root.setEnabled(true);if(vehicleCamera){camera.setTarget(vehicleCamera.target);camera.radius=vehicleCamera.radius;camera.alpha=vehicleCamera.alpha;camera.beta=vehicleCamera.beta;vehicleCamera=null;}}
  // Assembly rebuilds dispose their meshes, so any hover highlight on them is stale.
  clearHover();
  updateOrtho();apply();
 }
 function cast(mesh){if(!mesh)return;shadowCasters.add(mesh);
  if(cascadeRig){routeCaster(mesh);return;}
  if(!shadows)return;try{shadows.addShadowCaster(mesh)}catch(e){}}
 function part(name,size,pos,material,explode){
  const mesh=B.MeshBuilder.CreateBox(name,{width:size[0],height:size[1],depth:size[2]},scene);
  mesh.position.set(...pos);mesh.material=material;mesh.parent=shell;mesh.receiveShadows=true;mesh.isPickable=false;cast(mesh);
  parts.push({mesh,base:new B.Vector3(...pos),explode:new B.Vector3(0,explode??0,0)});
  return mesh;
 }
 part('chassis',[4.16,.3,1.94],[0,.35,0],trim,0);
 part('body',[3.96,.34,1.84],[0,.64,0],paint,1.05);
 part('cabin',[1.92,.62,1.58],[.16,1.11,0],glass,1.9);
 part('roof sensor',[.34,.13,.52],[.1,1.5,0],trim,2.45);
 for(const side of [-1,1])part(side<0?'sill left':'sill right',[4.2,.16,.18],[0,.26,side*1.0],trim,.45);
 for(const [x,z] of [[1.38,.98],[1.38,-.98],[-1.38,.98],[-1.38,-.98]]){
  const pivot=new B.TransformNode('wheel pivot',scene);pivot.position.set(x,.36,z);pivot.parent=root;
  const axle=new B.TransformNode('axle',scene);axle.rotation.x=Math.PI/2;axle.parent=pivot;
  const tyre=B.MeshBuilder.CreateCylinder('tyre',{diameter:.72,height:.3,tessellation:28},scene);tyre.material=rubber;tyre.parent=axle;tyre.receiveShadows=true;cast(tyre);
  const disc=B.MeshBuilder.CreateCylinder('rim',{diameter:.44,height:.32,tessellation:20},scene);disc.material=rimMat;disc.parent=axle;
  wheelPivots.push(pivot);wheelSpin.push(axle);
 }
 let markers=new Map(),arcCount=0,arcBatches=[],packets=[],snapshot=null,selected=null,additionalSelection=new Set(),view='xray',asset=null,assetRoot=null,explode=0,explodeTarget=0;
 // Observed readings bound to ECU identities, supplied by the caller from an
 // admitted measurement projection. Empty by default, so the twin never shows an
 // observation it was not given. `unobserved` counts twin identities that were
 // offered a binding but reported no valid reading.
 const observedIndications=new Map();
 let observedUnobserved=0;
 const observedIndicationState=()=>({count:observedIndications.size,unobserved:observedUnobserved,
  entries:[...observedIndications.entries()].map(([id,indication])=>({id,value:indication.value,normalized:indication.normalized,quality:indication.quality,outOfRange:indication.outOfRange,clamped:indication.clamped})),
  classification:'OBSERVED_VALUES_ONLY'});
 let authoredKind=null,authoredDetail=null,desiredDetail='standard',componentId='',componentIsolated=false,authoredParts=[],authoredMaterials=new Map(),roleFamily=new Map(),authoredTextures=[],topologyKey=null,groupFilter='',orbit=false,projection='perspective',userReduced=false;
 function setProjection(value){wake();if(!['perspective','orthographic'].includes(value))throw Error('Invalid projection');projection=value;camera.mode=value==='orthographic'?B.Camera.ORTHOGRAPHIC_CAMERA:B.Camera.PERSPECTIVE_CAMERA;updateOrtho();}
 function updateOrtho(){if(projection!=='orthographic')return;const ratio=Math.max(.1,engine.getRenderWidth()/Math.max(1,engine.getRenderHeight())),height=camera.radius*.42;camera.orthoTop=height;camera.orthoBottom=-height;camera.orthoLeft=-height*ratio;camera.orthoRight=height*ratio;}
 function clearAuthored(){for(const p of authoredParts){shadows?.removeShadowCaster(p.mesh);p.mesh.dispose();}for(const m of authoredMaterials.values()){opacityTargets.delete(m.material);m.material.dispose();}for(const texture of authoredTextures)texture.dispose();authoredTextures=[];authoredParts=[];authoredMaterials.clear();authoredKind=null;authoredDetail=null;}
 // S05-34: material families are consumed by the live authored material construction. The
 // w2-render-material-families profiles supply authored (never measured) metallic-roughness
 // coefficients; only the scalar coefficients are applied to the engine material
 // (albedo/metallic/roughness/clearCoat/sheen). Anisotropy and parallax lobe fields stay
 // kernel-level (the w2 module documents them) and are never claimed as rendered here.
 const FAMILY_APPLIED_FIELDS=Object.freeze(['albedo','metallic','roughness','clearCoat','sheen']);
 function applyMaterialFamily(material,family){
  const profile=MATERIAL_FAMILY_PROFILES[family];
  material.albedoColor=new B.Color3(...profile.albedoColor);
  material.metallic=profile.metallic;
  material.roughness=profile.roughness;
  if(profile.clearCoat!==undefined){material.clearCoat.isEnabled=profile.clearCoat>0;material.clearCoat.intensity=profile.clearCoat;}
  if(profile.sheenIntensity!==undefined&&material.sheen){material.sheen.isEnabled=true;material.sheen.intensity=profile.sheenIntensity;}
 }
 function restoreMaterialCoefficients(entry){
  const spec=entry.spec;
  entry.material.albedoColor=new B.Color3(...spec.baseColor.slice(0,3));
  entry.material.metallic=spec.metallic;
  entry.material.roughness=spec.roughness;
 }
 function materialFamilyState(){
  return Object.freeze({configured:Object.freeze(Object.fromEntries(roleFamily)),available:[...MATERIAL_FAMILY_IDS],
   basis:'authored coefficient profiles over the authored PBR materials; anisotropy/parallax lobe fields stay kernel-level; not measured material data; pixel realism is only observable in a verified browser runtime'});
 }
 function buildAuthored(kind){
  if(!authoredGeometry||(kind===authoredKind&&desiredDetail===authoredDetail))return;
  const geometry=createVehicleGeometry(kind,{detail:desiredDetail}),sameKind=kind===authoredKind;
  clearAuthored();
  if(!sameKind){groupFilter='';componentId='';componentIsolated=false;}
  if(!geometry.components.some(p=>p.id===componentId)){componentId='';componentIsolated=false;}
  if(!geometry.components.some(p=>p.group===groupFilter))groupFilter='';
  for(const [role,spec] of Object.entries(geometry.materials)){const material=new B.PBRMaterial('authored-'+role,scene);material.albedoColor=new B.Color3(...spec.baseColor.slice(0,3));material.metallic=spec.metallic;material.roughness=spec.roughness;material.backFaceCulling=!spec.doubleSided;material.twoSidedLighting=spec.doubleSided;if(spec.emissive){material.emissiveColor=new B.Color3(...spec.emissive);material.emissiveIntensity=1;}if(role==='paint'){material.clearCoat.isEnabled=true;material.clearCoat.intensity=.7;material.clearCoat.roughness=.09;}if(['paint','rubber','interior','grille','trim'].includes(role)){try{const texture=authoredNormalTexture(B,scene,role);material.bumpTexture=texture;material.bumpTexture.level=role==='paint'?.12:role==='rubber'?.65:.35;authoredTextures.push(texture);const scaleBias=role==='paint'?[.008,.004]:role==='rubber'?[.03,.015]:[.015,.008];configureParallax(B,material,{enabled:true,occlusion:false,scaleBias});}catch{}}const configuredFamily=roleFamily.get(role);if(configuredFamily)applyMaterialFamily(material,configuredFamily);authoredMaterials.set(role,{material,alpha:spec.baseColor[3],spec});}
  for(const part of geometry.components){const mesh=new B.Mesh('authored-'+part.id,scene);applyMirroredSurface(B,mesh,part);const base=new B.Vector3(part.transform.translation[0],part.transform.translation[1],-part.transform.translation[2]),offset=new B.Vector3(part.explodeOffset[0],part.explodeOffset[1],-part.explodeOffset[2]);mesh.position.copyFrom(base);mesh.material=authoredMaterials.get(part.role).material;mesh.parent=part.wheel?root:shell;mesh.receiveShadows=true;mesh.isPickable=false;cast(mesh);authoredParts.push({mesh,base,offset,id:part.id,name:part.name,group:part.group,role:part.role,wheel:part.wheel??null,triangles:part.indices.length/3});}authoredKind=kind;authoredDetail=geometry.detail;applyConfiguration();}
 const opacityTargets=new Map();let walkthrough=false,videoSize=null,videoCapture=null;
 // S46-08: the declared-occluder cell visibility solver wired into live viewport culling.
 // Cells are the authored part groups; occluders are the other groups' merged world AABBs.
 // A group whose every cell centre is occluded is hidden (mesh.isVisible=false). The estimate
 // is coarse — a segment estimate, never a hardware occlusion query — so the pass stays OFF
 // by default until browser read-back evidence is recorded; every solve carries its basis.
 const CULLING_REFRESH_MS=500;
 let occlusionCullingEnabled=false,viewportCullingState=null,cullingRefreshAt=0;
 function refreshViewportCulling({force=false}={}){
  if(!occlusionCullingEnabled||!authoredParts.length){viewportCullingState=null;return null;}
  const now=performance.now();
  if(!force&&viewportCullingState&&now<cullingRefreshAt)return viewportCullingState;
  const groups=new Map();
  for(const part of authoredParts){
   part.mesh.computeWorldMatrix(true);
   const bounds=part.mesh.getBoundingInfo().boundingBox;
   const min=[bounds.minimumWorld.x,bounds.minimumWorld.y,bounds.minimumWorld.z];
   const max=[bounds.maximumWorld.x,bounds.maximumWorld.y,bounds.maximumWorld.z];
   const entry=groups.get(part.group)??{cells:[],min:min.slice(),max:max.slice()};
   entry.cells.push({id:part.id,min,max});
   for(let i=0;i<3;i++){entry.min[i]=Math.min(entry.min[i],min[i]);entry.max[i]=Math.max(entry.max[i],max[i]);}
   groups.set(part.group,entry);
  }
  const groupIds=[...groups.keys()].sort();
  const eye=camera.position.asArray();
  const results=[];
  for(const gid of groupIds){
   const entry=groups.get(gid);
   const occluders=groupIds.filter(o=>o!==gid).map(o=>({id:'group:'+o,min:groups.get(o).min.slice(),max:groups.get(o).max.slice()}));
   const solved=solveCellVisibility({eye,cells:entry.cells,occluders});
   const hidden=solved.total>0&&solved.results.every(r=>!r.visible);
   for(const part of authoredParts){if(part.group===gid)part.mesh.isVisible=!hidden;}
   results.push(Object.freeze({group:gid,cells:solved.total,visibleCells:solved.visibleCount,hidden}));
  }
  viewportCullingState=Object.freeze({enabled:true,groups:results,eye:[...eye],refreshMs:CULLING_REFRESH_MS,
   basis:'cell-centre segment estimate over the other groups\' world AABBs; not a hardware occlusion query',
   hardwareGpuQualification:'NOT ASSERTED'});
  cullingRefreshAt=now+CULLING_REFRESH_MS;
  return viewportCullingState;
 }
 const assetSurfaces=new Map(),assetTextures=new Map(),assetWheels=[],defaultAssetSurface=Object.freeze({name:'default glTF',baseColor:[1,1,1,1],metallic:1,roughness:1,doubleSided:false,texture:null,alphaMode:'OPAQUE'});let assetJob=null,disposed=false,textureStreamingPlan=null;
 let qualityMode='auto',qualityBaseScaling=1,flowLimit=MAX_FLOWS,flows=true,reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches??false;
 // S38-15: DPR-adaptive hardware scaling. The quality tier picks the base scaling; the
 // device pixel ratio (bounded to 2, matching the 2D chart cap in studio/app.mjs) divides it
 // so the 3D canvas renders at native display density. Absent DPR (headless/Node) degrades to
 // 1 and behaviour is unchanged. Video capture keeps forcing scaling 1 for exact resolutions.
 const dprScaling=()=>resolveHardwareScaling({baseScaling:qualityBaseScaling,devicePixelRatio:globalThis.devicePixelRatio});
 let scaling=dprScaling().scaling;
 if(scaling!==1){try{engine.setHardwareScalingLevel(scaling);}catch{scaling=1;}}
 let motionState=null,pitch=0,roll=0,degraded=false,idleEnabled=false,forcedContinuous=false,idle=false,wakeUntil=performance.now()+1500;
 let loopController=null;const pendingCaptures=new Set();
 const visibleViewport=()=>!document.hidden&&canvas.isConnected&&canvas.clientWidth>0&&canvas.clientHeight>0;
 function wake(ms=1000){if(disposed)return;wakeUntil=Math.max(wakeUntil,performance.now()+ms);if(visibleViewport())loopController?.resume();}
 const cameraWake=()=>wake(1500);for(const name of ['pointerdown','pointermove','pointerup','wheel','keydown'])canvas.addEventListener(name,cameraWake,{passive:true});
 const assetAlphaModes=new Map(),assetTextureUrls=new Set();
 function textureFor(binding){return binding?assetTextures.get(textureBindingKey(binding)):null;}
 function configureTexture(texture,binding){const wrap={33071:B.Texture.CLAMP_ADDRESSMODE,33648:B.Texture.MIRROR_ADDRESSMODE,10497:B.Texture.WRAP_ADDRESSMODE};texture.wrapU=wrap[binding.wrapS];texture.wrapV=wrap[binding.wrapT];texture.gammaSpace=binding.colorSpace==='srgb';if(binding.role==='normal')texture.level=binding.level;return texture;}
 function sampling(binding){const nearest=binding.magFilter===9728;return ({9728:nearest?B.Texture.NEAREST_NEAREST:B.Texture.LINEAR_NEAREST,9729:nearest?B.Texture.NEAREST_LINEAR:B.Texture.BILINEAR_SAMPLINGMODE,9984:nearest?B.Texture.NEAREST_NEAREST_MIPNEAREST:B.Texture.LINEAR_NEAREST_MIPNEAREST,9985:nearest?B.Texture.NEAREST_LINEAR_MIPNEAREST:B.Texture.LINEAR_LINEAR_MIPNEAREST,9986:nearest?B.Texture.NEAREST_NEAREST_MIPLINEAR:B.Texture.LINEAR_NEAREST_MIPLINEAR,9987:nearest?B.Texture.NEAREST_LINEAR_MIPLINEAR:B.Texture.TRILINEAR_SAMPLINGMODE})[binding.minFilter]??B.Texture.TRILINEAR_SAMPLINGMODE;}
 // Authored glTF materials are rendered as declared: base colour, metallic, roughness, texture,
 // double-sided culling and alpha mode. Nothing is re-guessed from mesh names.
 function assetMaterial(surface){
  surface=surface??defaultAssetSurface;
  if(assetSurfaces.has(surface))return assetSurfaces.get(surface).material;
  const material=new B.PBRMaterial('asset '+surface.name,scene);
  material.albedoColor=new B.Color3(...surface.baseColor.slice(0,3));
  material.metallic=surface.metallic;material.roughness=surface.roughness;
  material.backFaceCulling=!surface.doubleSided;material.twoSidedLighting=surface.doubleSided;
  const maps=surface.maps??{};
  material.albedoTexture=textureFor(maps.baseColor);
  material.metallicTexture=textureFor(maps.metallicRoughness);
  material.useRoughnessFromMetallicTextureAlpha=false;material.useRoughnessFromMetallicTextureGreen=true;material.useMetallnessFromMetallicTextureBlue=true;
  material.bumpTexture=textureFor(maps.normal);
  material.ambientTexture=textureFor(maps.occlusion);material.ambientTextureStrength=maps.occlusion?.level??1;material.useAmbientInGrayScale=true;
  material.emissiveTexture=textureFor(maps.emissive);material.emissiveColor=new B.Color3(...(surface.emissive??[0,0,0]));
  material.indexOfRefraction=surface.indexOfRefraction??1.5;
  if(surface.clearcoat?.factor>0){material.clearCoat.isEnabled=true;material.clearCoat.intensity=surface.clearcoat.factor;material.clearCoat.roughness=surface.clearcoat.roughness;}
  const baseAlpha=surface.alphaMode==='OPAQUE'?1:surface.baseColor[3];
  material.alphaCutOff=surface.alphaCutoff??.5;
  if(material.albedoTexture&&surface.alphaMode!=='OPAQUE'){material.albedoTexture.hasAlpha=true;material.useAlphaFromAlbedoTexture=true;}
  assetAlphaModes.set(material,{mode:surface.alphaMode,baseAlpha});
  assetSurfaces.set(surface,{material,baseAlpha,mode:surface.alphaMode});
  setAlpha(material,baseAlpha);
  return material;
 }
 function setAlpha(material,value){material.alpha=value;const declared=assetAlphaModes.get(material),faded=declared&&value<declared.baseAlpha-.001;material.transparencyMode=declared?.mode==='MASK'?(faded?B.Material.MATERIAL_ALPHATESTANDBLEND:B.Material.MATERIAL_ALPHATEST):declared?.mode==='BLEND'||value<1?B.Material.MATERIAL_ALPHABLEND:B.Material.MATERIAL_OPAQUE;}
 function targetAlpha(material,value){
  if(reduced||userReduced||!snapshot){opacityTargets.delete(material);setAlpha(material,value);}
  else if(Math.abs(material.alpha-value)>.002){opacityTargets.set(material,value);}
  else {opacityTargets.delete(material);setAlpha(material,value);}
 }
 function apply(){
  wake();if(!snapshot)return;
  const wire=view==='wireframe',solid=view==='solid'||view==='photorealistic'||wire,overlay=['power','allocation','services'].includes(view),alpha=view==='transparent'?.30:(view==='xray'||overlay)?.24:view==='exploded'?.6:solid?1:view==='isolated'?.2:0,glassAlpha=view==='solid'||view==='photorealistic'?.45:view==='exploded'?.38:.18;
  targetAlpha(paint,alpha);targetAlpha(glass,glassAlpha);for(const mat of [trim,rubber,rimMat])targetAlpha(mat,view==='transparent'?.30:1);for(const material of [paint,glass,trim,rubber,rimMat])material.wireframe=wire;
  for(const surface of assetSurfaces.values()){surface.material.wireframe=wire;targetAlpha(surface.material,Math.min(1,(solid?1:alpha)*surface.baseAlpha));}
  const procedural=!asset&&view!=='network'&&view!=='isolated';
  for(const p of parts)p.mesh.setEnabled(procedural&&!authoredParts.length);
  for(const w of wheelPivots)w.setEnabled(procedural&&!authoredParts.length);
  for(const p of authoredParts){
   const chosen=p.id===componentId;
   p.mesh.setEnabled(procedural&&(!groupFilter||p.group===groupFilter)&&(!componentIsolated||chosen));
   p.mesh.renderOutline=chosen;p.mesh.outlineColor=new B.Color3(1,.72,.24);p.mesh.outlineWidth=.008;
  }
  for(const [role,m] of authoredMaterials){m.material.wireframe=wire;const transparent=['paint','glass','interior'].includes(role);targetAlpha(m.material,view==='transparent'?Math.min(m.alpha,.30):transparent?(view==='xray'||overlay?Math.min(m.alpha,role==='paint'?.16:.22):view==='exploded'?Math.min(m.alpha,.7):m.alpha):m.alpha);}
  if(assetRoot)assetRoot.setEnabled(Boolean(asset)&&view!=='network'&&view!=='isolated');
  explodeTarget=view==='exploded'?1:0;
  const hideMarkers=view==='solid'||view==='photorealistic',ecuMap=new Map(snapshot.ecus.map(e=>[e.id,e])),servicesByEcu=new Map(),serviceMap=new Map(),serviceMemo=new Map();for(const s of snapshot.services){serviceMap.set(s.id,s);let group=servicesByEcu.get(s.ecu);if(!group){group=[];servicesByEcu.set(s.ecu,group);}group.push(s);}const serviceAvailable=key=>{if(serviceMemo.has(key))return serviceMemo.get(key);const s=serviceMap.get(key),v=!!s&&ecuMap.get(s.ecu)?.enabled===true&&s.requires.every(serviceAvailable);serviceMemo.set(key,v);return v;};
  for(const [id,marker] of markers){marker.setEnabled(!hideMarkers&&(view!=='isolated'||id===selected||additionalSelection.has(id)));if(authoredGeometry){const ecu=ecuMap.get(id);let material=ecu.enabled?accent:offline;if(ecu.enabled&&view==='allocation'){const amount=(servicesByEcu.get(id)??[]).reduce((sum,s)=>sum+s.cpu,0),ratio=ecu.cpu>0?amount/ecu.cpu:null;material=ratio===null?(amount>0?allocationOver:offline):ratio>1?allocationOver:ratio>=.8?allocationHigh:ratio>=.5?allocationMid:allocationLow;}if(ecu.enabled&&view==='services'){const services=servicesByEcu.get(id)??[];material=services.length===0?offline:services.every(s=>serviceAvailable(s.id))?allocationLow:services.some(s=>serviceAvailable(s.id))?allocationHigh:allocationOver;}if(observedIndications.has(id)){const {normalized}=observedIndications.get(id);material=normalized===null?allocationMid:normalized>=.8?allocationOver:normalized>=.5?allocationHigh:normalized>=.2?allocationMid:allocationLow;}marker.material=id===selected||additionalSelection.has(id)?selectedMat:material;}}
  const showArcs=view==='xray'||view==='network'||view==='power';
  for(const batch of arcBatches)batch.mesh.setEnabled(showArcs&&(view!=='power'||batch.kind==='power'));
  for(const [index,packet] of packets.entries())packet.mesh.setEnabled(showArcs&&view!=='power'&&flows&&!reduced&&!userReduced&&index<flowLimit);
  const electronics=engineeringAssembly?.active()===true;root.setEnabled(!electronics);if(electronics&&assetRoot)assetRoot.setEnabled(false);dais.setEnabled(!electronics&&view!=='network'&&lighting==='engineering');
 }
 function sync(p,id){
  const key=JSON.stringify([p.kind,p.ecus.map(e=>[e.id,e.xyz,e.enabled]),p.links]);snapshot=p;selected=id;if(authoredGeometry)buildAuthored(p.kind);
  if(key===topologyKey){for(const e of p.ecus){const m=markers.get(e.id);if(m)m.material=e.id===id?selectedMat:e.enabled?accent:offline;}apply();return;}
  topologyKey=key;clearHover();for(const m of markers.values()){shadows?.removeShadowCaster(m);shadowCasters.delete(m);m.dispose();}markers=new Map();
  for(const batch of arcBatches)batch.mesh.dispose();arcCount=0;arcBatches=[];const arcs=[];
  for(const packet of packets)packet.mesh.dispose();packets=[];
  let markerPrototype=null,packetPrototype=null;
  for(const e of p.ecus){
   const m=markerPrototype?.clone('ECU '+e.id,null,true)??B.MeshBuilder.CreateCylinder('ECU '+e.id,{diameter:.34,height:.11,tessellation:24},scene);markerPrototype??=m;
   m.position.set(e.xyz[0],e.xyz[1],e.xyz[2]);m.parent=root;m.metadata={ecu:e.id,y:e.xyz[1]};m.material=e.id===id?selectedMat:e.enabled?accent:offline;m.isPickable=true;cast(m);
   markers.set(e.id,m);
  }
  const limit=Math.min(p.links.length,MAX_ARCS),ecuMap=new Map(p.ecus.map(e=>[e.id,e]));
  for(let i=0;i<limit;i++){
   const link=p.links[i],a=ecuMap.get(link.from),b=ecuMap.get(link.to);
   if(!a||!b)continue;
   const start=new B.Vector3(...a.xyz),end=new B.Vector3(...b.xyz),mid=B.Vector3.Center(start,end);
   mid.y+=.28+start.subtract(end).length()*.12;
   const curve=B.Curve3.CreateQuadraticBezier(start,mid,end,16),points=curve.getPoints();
   const mesh=B.MeshBuilder.CreateTube('flow',{path:points,radius:.012,tessellation:6,cap:B.Mesh.CAP_NONE},scene);
   mesh.material=a.enabled&&b.enabled?accent:offline;mesh.isPickable=false;mesh.alpha=.55;
   arcs.push({link,mesh,points});
   if(packets.length<MAX_FLOWS){
    const sphere=packetPrototype?.clone('packet',null,true)??B.MeshBuilder.CreateSphere('packet',{diameter:.075,segments:6},scene);packetPrototype??=sphere;
    sphere.parent=root;sphere.material=a.enabled&&b.enabled?accent:offline;sphere.isPickable=false;
    packets.push({mesh:sphere,points,t:i/(limit||1),speed:.22+((i*37)%9)*.01});
   }
  }
  // Non-pickable static tubes with identical material and visibility are safe to batch.
  // Merge before parenting so the current vehicle world transform is not baked twice.
  arcCount=arcs.length;arcBatches=batchStaticLinks(arcs,accent,root,typeof B.Mesh.MergeMeshes==='function'?meshes=>B.Mesh.MergeMeshes(meshes,false,true):null);
  apply();
 }
 function disposeAsset(){
  for(const surface of assetSurfaces.values()){opacityTargets.delete(surface.material);assetAlphaModes.delete(surface.material);surface.material.dispose();}assetSurfaces.clear();
  for(const texture of assetTextures.values())texture.dispose();assetTextures.clear();for(const url of assetTextureUrls)URL.revokeObjectURL(url);assetTextureUrls.clear();textureStreamingPlan=null;
  if(assetRoot&&probeRig)for(const mesh of assetRoot.getChildMeshes())probeRig.removeMesh(mesh);
  if(assetRoot)for(const mesh of assetRoot.getChildMeshes()){shadows?.removeShadowCaster(mesh);shadowCasters.delete(mesh);mesh.dispose();}
  for(const wheel of assetWheels)wheel.pivot.dispose();assetWheels.length=0;
  if(!assetRoot)return;
  assetRoot.dispose();assetRoot=null;asset=null;
 }
 async function loadAsset(file,{signal:externalSignal,onProgress=()=>{}}={}){
  if(disposed)throw Error('Renderer disposed');
  if(assetJob)throw Error('Asset import already in progress');
  if(!file||!Number.isSafeInteger(file.size)||file.size<=0||typeof file.arrayBuffer!=='function')throw Error('No local asset selected');
  if(file.size>MAX_ASSET_BYTES)throw Error('Asset exceeds the admitted size limit');
  const controller=new AbortController(),signal=controller.signal,started=performance.now(),timings={readMs:null,parseAndDigestMs:null,textureDecodeMs:null,geometryUploadMs:null,geometryBatches:0,totalMs:null};
  const cancel=()=>controller.abort();
  if(externalSignal?.aborted)cancel();
  externalSignal?.addEventListener('abort',cancel,{once:true});
  assetJob=controller;wake();
  try{
   checkAssetSignal(signal);onProgress('reading',0);
   const bytes=new Uint8Array(await readLocalAsset(file,signal,onProgress));timings.readMs=performance.now()-started;
   checkAssetSignal(signal);
   if(bytes.byteLength!==file.size||bytes.byteLength>MAX_ASSET_BYTES)throw Error('Asset length changed');
   onProgress('validating',null);
   const parseStart=performance.now();const {value:parsed,sha256,decodedSha256,compression,decodedBytes,execution:assetProcessing}=await processLocalAsset(bytes,{signal});timings.parseAndDigestMs=performance.now()-parseStart;
   checkAssetSignal(signal);
   groupFilter='';componentId='';componentIsolated=false;disposeAsset();
   assetRoot=new B.TransformNode('asset',scene);assetRoot.parent=shell;assetRoot.setEnabled(false);
   const bindings=parsed.texturePlan.bindings;onProgress('textures',bindings.length?0:1);
   // S46-12: bounded texture-streaming reference plan over the declared bindings. Footprints
   // come from the admitted source-image dimensions; access order is binding order. Stream
   // identifiers are stable per-binding slugs (the stream primitive admits [a-z][a-z0-9-]*,
   // not the JSON binding keys). The decode loop below stays eager for this import — the plan
   // is the bounded LRU reference model (capacity, resident/eviction counts included) that an
   // async upload scheduler would run against, never an upload-streaming claim by itself.
   const streamId=(binding,index)=>'binding-'+index+'-source-'+binding.source;
   textureStreamingPlan=bindings.length?planTextureStreaming({textures:bindings.map((binding,index)=>{const image=parsed.images[binding.source];return {id:streamId(binding,index),width:image.width,height:image.height};}),accessOrder:bindings.map(streamId)}):null;
   let decoded=0;const textureStart=performance.now();
   // Decode only admitted embedded images; do not make a remote request.
   for(const binding of bindings){
    const image=parsed.images[binding.source];
    checkAssetSignal(signal);
    await new Promise((resolve,reject)=>{
     let settled=false,timer=null,url=null;
     const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);if(error)reject(error);else resolve();};
     const abort=()=>finish(new DOMException('Asset import cancelled','AbortError'));
     signal.addEventListener('abort',abort,{once:true});
     timer=setTimeout(()=>finish(Error('Asset texture decode timed out')),15000);
     try{url=URL.createObjectURL(new Blob([image.bytes],{type:image.mimeType}));assetTextureUrls.add(url);const texture=new B.Texture(url,scene,[9728,9729].includes(binding.minFilter),false,sampling(binding),()=>finish(),()=>finish(Error('Asset texture decode failed')));assetTextures.set(binding.key,texture);configureTexture(texture,binding);}catch(e){finish(e);}
    });
    checkAssetSignal(signal);onProgress('textures',++decoded/bindings.length);
   }
   timings.textureDecodeMs=performance.now()-textureStart;onProgress('geometry',0);
  const geometryStart=performance.now();let batchStart=geometryStart,uploaded=0;
  for(const geometry of parsed.meshes){
   checkAssetSignal(signal);
   const mesh=new B.Mesh(geometry.name,scene);mesh.parent=assetRoot;
   applyMirroredSurface(B,mesh,geometry);
   mesh.material=assetMaterial(geometry.material);mesh.receiveShadows=true;mesh.isPickable=false;cast(mesh);probeRig?.addMesh(mesh);
   if(geometry.wheel){
    const [px,py,pz]=geometry.wheel.pivot,pivot=new B.TransformNode('wheel pivot '+geometry.name,scene);
    pivot.position.set(px,py,-pz);pivot.parent=assetRoot;mesh.parent=pivot;mesh.position.set(-px,-py,pz);
    assetWheels.push({pivot,axis:geometry.wheel.axle,sign:geometry.wheel.axle==='z'?-1:1,radius:geometry.wheel.radius});
   }else mesh.parent=assetRoot;
   uploaded++;if(uploaded===parsed.meshes.length||uploaded%4===0||performance.now()-batchStart>=8){timings.geometryBatches++;onProgress('geometry',uploaded/parsed.meshes.length);if(uploaded<parsed.meshes.length){await new Promise(resolve=>setTimeout(resolve,0));checkAssetSignal(signal);batchStart=performance.now();}}
  }
  timings.geometryUploadMs=performance.now()-geometryStart;checkAssetSignal(signal);
  timings.totalMs=performance.now()-started;asset={description:describeAsset(parsed),sha256,decodedSha256,compression,decodedBytes,assetProcessing,processingTimings:{...timings},title:parsed.title,revision:parsed.revision,units:parsed.units,triangles:parsed.triangles,materials:parsed.materials,images:parsed.images.length,textureBindings:bindings.length,textureBindingPixels:parsed.texturePlan.pixels,wheels:assetWheels.length,anchors:parsed.anchors.map(a=>({ecuId:a.ecuId,xyz:[a.xyz[0],a.xyz[1],-a.xyz[2]]}))};
  apply();
  report();
  onProgress('complete',1);
  return {...asset};
  }catch(e){if(!disposed){disposeAsset();apply();report();}throw e;}
  finally{externalSignal?.removeEventListener('abort',cancel);if(assetJob===controller)assetJob=null;}
 }
 function applyQuality(settings){wake();desiredDetail=referenceDetailForTier(settings.tier,qualityMode);
  if(!videoSize){qualityBaseScaling=settings.scaling;const effective=dprScaling().scaling;if(scaling!==effective){scaling=effective;engine.setHardwareScalingLevel(scaling)}}
  updateAO();
  degraded=settings.tier>0;
  if(pipeline&&pipeline.bloomEnabled!==settings.bloom)pipeline.bloomEnabled=settings.bloom;
  if(shadows){try{shadows.getShadowMap().refreshRate=settings.dynamicShadows?B.RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME:B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE}catch(e){}}
  if(flowLimit!==settings.flowLimit){flowLimit=settings.flowLimit;apply()}
 }
 function setQuality(mode){
  qualityMode=['auto','high','medium','low','battery','engineering','ultra','cinematic','software'].includes(mode)?mode:'auto';
  // Every quality mode now selects one of the seven named mission §5 configurations; 'auto'
  // resolves from capability probes. Unattainable requests fall back with recorded reasons.
  configuration=selectRenderConfiguration({capabilities,requested:CONFIGURATION_QUALITY_MODES[qualityMode]??'auto'});
  applyConfiguration();
  applyQuality(adaptive.setMode(qualityMode));report();
 }
 function report(fps){
  if(fps!==undefined)lastFps=Math.max(0,Math.round(fps));
  if(typeof onStats!=='function')return;
  onStats({backend,idle,fps:lastFps,quality:degraded?'reduced':'full',mode:qualityMode,scaling,flows:flows&&!reduced?Math.min(packets.length,flowLimit):0,links:arcCount,linkDrawMeshes:arcBatches.length,triangles:asset?.triangles??authoredParts.reduce((n,p)=>n+p.triangles,0),materials:asset?.materials??authoredMaterials.size,wheels:asset?.wheels??0,asset:asset?.title??null,detail:asset?null:authoredDetail,lighting,environmentMode,ambientOcclusion:aoState,walkthrough,videoResolution:videoSize?{width:videoSize.width,height:videoSize.height}:null,webGPUExposed:Boolean(globalThis.navigator?.gpu&&B.WebGPUEngine),webGPUProbe:{...webGPUProbe},renderedFrames:totalFrames,meanFrameIntervalMs:totalIntervals?visibleFrameMs/totalIntervals:null,maxFrameIntervalMs:totalIntervals?maxIntervalMs:null,recentFrameIntervals:intervalStats,hardwareHints:adaptive.hints,qualityTier:adaptive.settings().tier,configuration:configuration.configuration,requestedAvailable:configuration.requestedAvailable});
 }
 let lastFrame=null,lastFps=0,sinceCheck=0,frameCount=0,totalFrames=0,totalIntervals=0,visibleFrameMs=0,maxIntervalMs=0;
 scene.onBeforeRenderObservable.add(()=>{
  const now=performance.now(),raw=lastFrame===null?null:Math.max(.0001,(now-lastFrame)/1000),dt=Math.min(.05,raw??1/60);lastFrame=now;
  for(const [material,target] of opacityTargets){const value=approachOpacity(material.alpha,target,dt,reduced||userReduced);setAlpha(material,value);if(value===target)opacityTargets.delete(material);}
  explode+=(explodeTarget-explode)*(reduced||userReduced?1:Math.min(1,dt*6));if(orbit&&!reduced&&!userReduced)camera.alpha+=dt*.15;updateOrtho();
  if(dofState&&pipeline?.depthOfField)pipeline.depthOfField.focusDistance=Math.max(500,camera.radius*1000);
  for(const p of parts){if(Math.abs(p.explode.y)>0&&p.mesh.isEnabled())p.mesh.position.y=p.base.y+p.explode.y*explode}
  for(const p of authoredParts)if(p.mesh.isEnabled()){p.mesh.position.set(p.base.x+p.offset.x*explode,p.base.y+p.offset.y*explode,p.base.z+p.offset.z*explode);if(p.wheel&&motionState)p.mesh.rotation.z=wheelRotationForTravel(motionState.position,p.wheel.radius,-1);}
  for(const [id,marker] of markers){marker.position.y=marker.metadata.y+explode*.95+(observedIndications.get(id)?.normalized??0)*.28;if(!reduced&&!userReduced)marker.rotation.y+=dt*.6;const pulse=(id===selected||additionalSelection.has(id))&&!reduced&&!userReduced?1+Math.sin(now/260)*.08:1;marker.scaling.set(pulse,1,pulse);}
  if(motionState){
   const targetPitch=clamp(-motionState.acceleration*.012,-.05,.05),targetRoll=clamp(-motionState.steering*motionState.speed*.0014,-.07,.07);
   pitch+=(targetPitch-pitch)*(reduced||userReduced?1:Math.min(1,dt*4));roll+=(targetRoll-roll)*(reduced||userReduced?1:Math.min(1,dt*4));
   shell.rotation.x=pitch;shell.rotation.z=roll;root.rotation.y=motionState.heading;
   // Travel is determined by the model's logical position, not wall-clock render frames.
   for(const axle of wheelSpin)axle.rotation.y=wheelRotationForTravel(motionState.position,.36);
   for(const pivot of wheelPivots)pivot.rotation.y=-motionState.steering*.42;
   for(const wheel of assetWheels)wheel.pivot.rotation[wheel.axis]=wheelRotationForTravel(motionState.position,wheel.radius,wheel.sign);
  }
  if(flows&&!reduced&&!userReduced)for(let i=0,n=Math.min(packets.length,flowLimit);i<n;i++){const packet=packets[i];
   packet.t=(packet.t+dt*packet.speed)%1;
   const position=packet.t*(packet.points.length-1),index=Math.min(packet.points.length-2,Math.floor(position)),fraction=position-index;
   B.Vector3.LerpToRef(packet.points[index],packet.points[index+1],fraction,packet.mesh.position);
  }
  totalFrames++;
  if(raw!==null){frameCount++;sinceCheck+=raw;totalIntervals++;visibleFrameMs+=raw*1000;maxIntervalMs=Math.max(maxIntervalMs,raw*1000);frameWindow.push(raw*1000)}
  if(sinceCheck>=1){
   const fps=frameCount/sinceCheck;frameCount=0;sinceCheck=0;intervalStats=frameWindow.stats();
   const prior=adaptive.settings();const next=videoSize?prior:adaptive.sample(fps);
   if(prior!==next)applyQuality(next);
   report(fps);
  }
 });
 // ---- Pointer hover feedback ---------------------------------------------------
 // Babylon's additive HighlightLayer over the single picked mesh is the hover mechanism:
 // it is independent of the selection material swap and the selection outline, so hover
 // can never overwrite selection feedback, and it works for all three declared metadata
 // classes without per-mesh action-manager wiring across rebuild lifecycles. The
 // highlight is a static state, not an animation: no pulse, no per-frame clock and no
 // entry in the frame loop's animated predicate, so a hovered marker cannot defeat idle
 // suspension, and prefers-reduced-motion is respected by construction — the feedback
 // contains no motion at all. Hover state changes only arrive with pointer movement,
 // which already wakes the render loop; the highlight covers one mesh, so its cost stays
 // inside every quality tier regardless of flowLimit or MAX_ARCS. Babylon picks the mesh
 // under the pointer for POINTERMOVE events itself (skipPointerMovePicking stays false),
 // so the handler consumes the engine's own pick and adds no extra ray. A runtime that
 // cannot construct the layer records an honest status and simply offers no highlight.
 let hoverLayer=null,hoverLayerStatus='off',hoverMesh=null,hovered=null;
 try{hoverLayer=new B.HighlightLayer('pointer-hover',scene,{blurHorizontalSize:1,blurVerticalSize:1});hoverLayerStatus='enabled';}catch(e){hoverLayerStatus='unavailable: '+e.message;}
 const hoverHighlightColor=new B.Color3(.36,.85,1);
 function clearHover(){if(hoverMesh&&hoverLayer)try{hoverLayer.removeMesh(hoverMesh);}catch{}hoverMesh=null;hovered=null;}
 function updateHover(mesh,identity){
  if(mesh&&typeof mesh.isDisposed==='function'&&mesh.isDisposed())mesh=null;
  if(mesh&&identity&&mesh===hoverMesh&&hovered&&hovered.kind===identity.kind&&hovered.id===identity.id)return;
  clearHover();
  if(!mesh||!identity||!hoverLayer)return;
  try{hoverLayer.addMesh(mesh,hoverHighlightColor);hoverMesh=mesh;hovered=identity;wake();}catch{hoverLayerStatus='unavailable: highlight rejected';}
 }
 scene.onPointerObservable.add(info=>{
  if(info.type===B.PointerEventTypes.POINTERMOVE){
   const mesh=info.pickInfo?.pickedMesh??null;
   updateHover(mesh,mesh?hoverEntityIdentity(mesh.metadata):null);
   return;
  }
  if(info.type!==B.PointerEventTypes.POINTERPICK)return;
  const sceneEntityId=info.pickInfo?.pickedMesh?.metadata?.sceneEntity;
  if(sceneEntityId&&typeof onScenePick==='function'){onScenePick(sceneEntityId);return;}
  const engineeringId=info.pickInfo?.pickedMesh?.metadata?.engineeringId;
   if(engineeringId&&typeof onEngineeringPick==='function'){onEngineeringPick(engineeringId);return;}
  const id=info.pickInfo?.pickedMesh?.metadata?.ecu;
  if(id&&typeof onPick==='function')onPick(id);
 });
 // ---- Scene editor (W1-SCENE) -------------------------------------------------
 // The authoritative scene document lives in the project (lab/scene-model.mjs).
 // The renderer mirrors it: one TransformNode per entity carrying the declared
 // transform, a primitive mesh child at the mesh offset, optional wireframe
 // collision proxies (declared metadata only — no physics here), optional
 // bounding-box visualization and Babylon gizmos for translate/rotate/scale.
 // Gizmo drags drive the node directly; the committed transform is handed to
 // the caller through onSceneTransform, which routes it into the project
 // transaction so every edit is undoable and persisted. Locked entities never
 // receive a gizmo. NullEngine does not instantiate gizmo meshes, so drag
 // behaviour is only observable in a real rendering context.
 const sceneRoot=new B.TransformNode('scene-editor',scene);
 let sceneEditor=null,gizmoManager=null;
 const sceneWire=new WeakSet();
 function ensureGizmoManager(){
  if(disposed||gizmoManager)return gizmoManager;
  try{
   gizmoManager=new B.GizmoManager(scene);
   gizmoManager.usePointerToAttachGizmos=false;
   gizmoManager.clearGizmoOnEmptyPointerEvent=false;
  }catch{gizmoManager=null;}
  return gizmoManager;
 }
 function wireGizmoObservables(){
  if(!gizmoManager)return;
  for(const key of ['positionGizmo','rotationGizmo','scaleGizmo']){
   const gizmo=gizmoManager[key];
   if(!gizmo||sceneWire.has(gizmo))continue;
   sceneWire.add(gizmo);
   gizmo.onDragObservable.add(()=>{
    const node=gizmoManager?.attachedNode,snap=sceneEditor?.snap;
    if(!node||!snap)return;
    if(key==='positionGizmo'){
     if(snap.position!==null&&snap.position!==undefined)node.position.set(snapValue(node.position.x,snap.position),snapValue(node.position.y,snap.position),snapValue(node.position.z,snap.position));
     if(snap.ground!==null&&snap.ground!==undefined)node.position.y=snap.ground;
    }else if(key==='rotationGizmo'&&snap.rotation!==null&&snap.rotation!==undefined){
     const radians=snap.rotation*Math.PI/180;
     node.rotation.set(Math.round(node.rotation.x/radians)*radians,Math.round(node.rotation.y/radians)*radians,Math.round(node.rotation.z/radians)*radians);
    }
   });
   gizmo.onDragEndObservable.add(()=>{
    const node=gizmoManager?.attachedNode;
    if(!node||typeof onSceneTransform!=='function')return;
    const id=node.metadata?.sceneEntity;
    if(!id)return;
    onSceneTransform(id,{position:node.position.asArray(),rotation:node.rotation.asArray(),scaling:node.scaling.asArray()});
   });
  }
 }
 function snapValue(v,step){return Number.isFinite(step)&&step>0?Math.round(v/step)*step:v;}
 function sceneEntityMaterial(entity){
  const spec=entity.material;
  const material=new B.PBRMaterial('scene entity '+entity.id,scene);
  material.albedoColor=B.Color3.FromHexString(spec?.albedo??'#8a97a6');
  material.metallic=spec?.metallic??.2;material.roughness=spec?.roughness??.6;
  if(spec&&spec.alpha<1){material.alpha=spec.alpha;material.transparencyMode=B.Material.MATERIAL_ALPHABLEND;material.backFaceCulling=false;}
  return material;
 }
 function disposeSceneEntry(entry){
  for(const proxy of entry.proxies)proxy.dispose();
  entry.mesh?.dispose();entry.node.dispose();entry.material?.dispose();
 }
 function buildSceneEntity(entity,layerVisible,state){
  const node=new B.TransformNode('scene:'+entity.id,scene);
  node.metadata={sceneEntity:entity.id};
  let mesh=null,material=null;
  if(entity.kind!=='group'){
   if(entity.kind==='box')mesh=B.MeshBuilder.CreateBox('scene mesh '+entity.id,{width:entity.dimensions.width,height:entity.dimensions.height,depth:entity.dimensions.depth},scene);
   else if(entity.kind==='sphere')mesh=B.MeshBuilder.CreateSphere('scene mesh '+entity.id,{diameter:entity.dimensions.diameter,segments:16},scene);
   else if(entity.kind==='cylinder')mesh=B.MeshBuilder.CreateCylinder('scene mesh '+entity.id,{diameter:entity.dimensions.diameter,height:entity.dimensions.height,tessellation:24},scene);
   else mesh=B.MeshBuilder.CreateTorus('scene mesh '+entity.id,{diameter:entity.dimensions.diameter,thickness:entity.dimensions.thickness,tessellation:32},scene);
   material=sceneEntityMaterial(entity);
   mesh.parent=node;mesh.position.set(...entity.meshOffset);mesh.material=material;
   mesh.isPickable=true;mesh.receiveShadows=true;mesh.metadata={sceneEntity:entity.id};
   mesh.showBoundingBox=Boolean(state.showBounds);
  }
  node.position.set(...entity.position);node.rotation.set(...entity.rotation);node.scaling.set(...entity.scaling);
  node.setEnabled(entity.visible&&layerVisible);
  const proxies=[];
  if(state.showCollision&&entity.collision){
   for(const shape of entity.collision.shapes){
    let proxy=null;
    if(shape.kind==='box')proxy=B.MeshBuilder.CreateBox('scene collision '+entity.id,{width:shape.size[0],height:shape.size[1],depth:shape.size[2]},scene);
    else if(shape.kind==='sphere')proxy=B.MeshBuilder.CreateSphere('scene collision '+entity.id,{diameter:shape.radius*2,segments:12},scene);
    else proxy=B.MeshBuilder.CreateCapsule('scene collision '+entity.id,{radius:shape.radius,height:shape.height},scene);
    if(!proxy)continue;
    proxy.parent=node;proxy.position.set(...shape.offset);proxy.isPickable=false;
    const proxyMaterial=new B.StandardMaterial('scene collision material '+entity.id,scene);
    proxyMaterial.wireframe=true;proxyMaterial.emissiveColor=new B.Color3(.2,.9,.6);proxyMaterial.disableLighting=true;
    proxy.material=proxyMaterial;proxies.push(proxy);
   }
  }
  return {node,mesh,material,proxies,signature:sceneEntitySignature(entity,layerVisible,state)};
 }
 function sceneEntitySignature(entity,layerVisible,state){
  return JSON.stringify([entity.kind,entity.dimensions??null,entity.position,entity.rotation,entity.scaling,entity.meshOffset,entity.visible,entity.locked,entity.layerId,entity.parent,entity.material??null,entity.collision??null,Boolean(state.showBounds),Boolean(state.showCollision),layerVisible]);
 }
 function setSceneEditor(state){
  if(disposed)throw Error('Renderer disposed');
  // Entity rebuilds dispose their meshes, so any hover highlight on them is stale.
  clearHover();
  const sceneDocument=state?.scene;
  validateScene(sceneDocument);
  const selection=Array.isArray(state?.selection)?[...new Set(state.selection)]:[];
  const gizmo=state?.gizmo??{tool:'none',space:'world',snap:{position:null,ground:null,rotation:null}};
  if(!['none','position','rotation','scale'].includes(gizmo.tool))throw Error('Unknown gizmo tool');
  if(!['world','local'].includes(gizmo.space))throw Error('Unknown gizmo coordinate space');
  const snap=gizmo.snap??{};
  if(snap.position!==null&&snap.position!==undefined&&!(Number.isFinite(snap.position)&&snap.position>0&&snap.position<=100))throw Error('Invalid snap step');
  if(snap.rotation!==null&&snap.rotation!==undefined&&!(Number.isFinite(snap.rotation)&&snap.rotation>=.1&&snap.rotation<=90))throw Error('Invalid rotation snap');
  const nextState={scene:sceneDocument,selection,showBounds:Boolean(state?.showBounds),showCollision:Boolean(state?.showCollision),gizmo,snap:{position:snap.position??null,ground:snap.ground??null,rotation:snap.rotation??null}};
  const layerVisible=new Map(sceneDocument.layers.map(layer=>[layer.id,layer.visible]));
  const entities=new Map(sceneDocument.entities.map(entity=>[entity.id,entity]));
  const previous=sceneEditor??{nodes:new Map()};
  const nodes=new Map();
  for(const [id,entry] of previous.nodes){
   const entity=entities.get(id);
   if(!entity){disposeSceneEntry(entry);continue;}
   const signature=sceneEntitySignature(entity,layerVisible.get(entity.layerId)??true,nextState);
   if(signature===entry.signature){nodes.set(id,entry);continue;}
   disposeSceneEntry(entry);
   nodes.set(id,buildSceneEntity(entity,layerVisible.get(entity.layerId)??true,nextState));
  }
  for(const [id,entity] of entities){
   if(nodes.has(id))continue;
   nodes.set(id,buildSceneEntity(entity,layerVisible.get(entity.layerId)??true,nextState));
  }
  // Parent links resolve after every node exists so declaration order is free.
  for(const [id,entry] of nodes){
   const entity=entities.get(id);
   entry.node.parent=entity.parent&&nodes.has(entity.parent)?nodes.get(entity.parent).node:sceneRoot;
  }
  sceneEditor={...nextState,nodes};
  for(const [id,entry] of nodes){
   if(!entry.mesh)continue;
   const chosen=selection.includes(id);
   entry.mesh.renderOutline=chosen;entry.mesh.outlineColor=new B.Color3(1,.72,.24);entry.mesh.outlineWidth=.01;
  }
  const manager=ensureGizmoManager();
  if(manager){
   wireGizmoObservables();
   manager.positionGizmoEnabled=gizmo.tool==='position';
   manager.rotationGizmoEnabled=gizmo.tool==='rotation';
   manager.scaleGizmoEnabled=gizmo.tool==='scale';
   manager.coordinatesMode=gizmo.space==='local'?B.GizmoCoordinatesMode.Local:B.GizmoCoordinatesMode.World;
   const primary=selection.find(id=>{const entity=entities.get(id);return entity&&!entity.locked&&nodes.get(id);});
   manager.attachToNode(primary?nodes.get(primary).node:null);
  }
  wake();
 }
 let firstProjectFrame=false;
 const frame=()=>{if(!visibleViewport()){lastFrame=null;loopController.suspend();return;}const animated=opacityTargets.size>0||orbit&&!reduced&&!userReduced||(['xray','network'].includes(view)&&flows&&!reduced&&!userReduced&&packets.length>0);const shouldRender=!idleEnabled||forcedContinuous||animated||assetJob!==null||videoSize!==null||pendingCaptures.size>0||performance.now()<wakeUntil;if(!shouldRender){if(!idle){idle=true;lastFrame=null;sinceCheck=0;frameCount=0;frameWindow.reset();intervalStats=frameWindow.stats();report(0);}loopController.suspend();return;}if(idle){idle=false;lastFrame=null;sinceCheck=0;frameCount=0;}if(authoredGeometry&&snapshot&&authoredDetail!==desiredDetail){buildAuthored(snapshot.kind);apply();report();}refreshViewportCulling();scene.render();videoCapture?.submit(performance.now());if(snapshot&&!firstProjectFrame){firstProjectFrame=true;performance.mark('studio-first-project-frame');}};
 loopController=createRenderLoopController(engine,frame);if(visibleViewport())loopController.resume();
 const visibility=()=>{lastFrame=null;sinceCheck=0;frameCount=0;lastFps=0;adaptive.reset();frameWindow.reset();intervalStats=frameWindow.stats();if(visibleViewport()){if(!videoSize)engine.resize();wake();}else loopController.suspend();};
 document.addEventListener('visibilitychange',visibility);
 const resize=()=>{if(visibleViewport()){if(!videoSize){const effective=dprScaling().scaling;if(scaling!==effective){scaling=effective;engine.setHardwareScalingLevel(effective);}engine.resize();}updateOrtho();wake();}else loopController.suspend();};
 globalThis.addEventListener('resize',resize);
 const viewportObserver=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;viewportObserver?.observe(canvas);
 // PRD-290: this subscription only woke the loop on restore, so the renderer could never report the
 // loss its own taxonomy lists. The recorder now sees 'context-lost' from the engine observables and
 // from the canvas events (the canvas path is the one that works when an engine opts out of Babylon's
 // own context handling, as studio/demo-shell.mjs does), and the restart attempt is confirmed here so
 // the loop wake stays the single recovery action on this path.
 const contextRecovery=createRendererFailureRecovery({rendererId:'studio-viewport'});
 const contextLoss=attachContextLossRecovery({engine,canvas,recovery:contextRecovery,onRestored:()=>wake(1500)});
 applyQuality(adaptive.settings());
 applyConfiguration();
 // ---- W1-ENV-WORLD: generated environment worlds. The environment document
 // and condition contract are consumed through lab/de-environment-view.mjs;
 // the meshes, tints, lighting, fog and signal states below are that view's
 // declarative fixtures applied to the real scene. The world is scaled onto a
 // bounded studio stage and the scale is reported honestly — no claim that the
 // stage is the full-extent world.
 const ENV_WORLD_STAGE_M=48;
 const TERRAIN_TINTS={grass:'#4f7d3f',dirt:'#7a5f43',gravel:'#8b8578',rock:'#6f6a63',snow:'#e6ecf1',sand:'#c9b787',pavement:'#9aa0a6'};
 const ROAD_TINTS={'dry-asphalt':'#31353b','wet-asphalt':'#2b2f34',snow:'#dde4ea',ice:'#cfe0ea',gravel:'#7d7668',dirt:'#6d573f'};
 const BUILDING_TINTS={residential:'#a8896b',commercial:'#7d8a99',industrial:'#6b7280',laboratory:'#8a93a3',garage:'#5d646d',warehouse:'#75705f',civic:'#93a1b0',portal:'#4a4f57'};
 const VEGETATION_TINTS={'fresh-green':'#6fae5a','deep-green':'#3f7d33',amber:'#b98a3a',dormant:'#8a8f7d'};
 const SIGNAL_TINTS={green:'#39d353',amber:'#e8b339',red:'#e5484d'};
 let envWorldView=null,envWorldRoot=null,envWorldMaterials=[],envWorldReport=null,envWorldScale=1;
 function disposeEnvironmentWorld(){
  if(envWorldRoot){for(const mesh of envWorldRoot.getChildMeshes(false))mesh.dispose();envWorldRoot.dispose();}
  envWorldRoot=null;
  for(const material of envWorldMaterials)material.dispose();
  envWorldMaterials=[];envWorldView=null;envWorldScale=1;
  scene.fogMode=B.Scene.FOGMODE_NONE;
 }
 function applyEnvironmentWorldLighting(){
  if(!envWorldView)return;
  const l=envWorldView.lighting;
  hemi.intensity=.10+.42*l.lightingIntensity;
  key.intensity=.4+2.2*l.lightingIntensity;
  const d=l.sunDirectionM;
  key.direction=new B.Vector3(-d[0],-Math.max(d[1],.2),-d[2]).normalize();
  const daylight=.25+.75*l.lightingIntensity;
  scene.clearColor=new B.Color4(.026*daylight,.043*daylight,.066*daylight,1);
  if(l.fog.enabled){
   scene.fogMode=B.Scene.FOGMODE_EXP2;
   scene.fogDensity=Math.max(l.fog.extinctionPerM/envWorldScale,1e-5);
   scene.fogColor=B.Color3.FromHexString(l.fog.colorHex);
  }else scene.fogMode=B.Scene.FOGMODE_NONE;
 }
 function applyEnvironmentWorld(document,conditions){
  // Validate and derive the full view before touching the live scene, so a
  // rejected environment never strips the previous one.
  const view=buildEnvironmentView(document,conditions);
  disposeEnvironmentWorld();
  envWorldView=view;
  try{
   envWorldScale=ENV_WORLD_STAGE_M/view.world.halfExtentM;
   envWorldRoot=new B.TransformNode('environment world',scene);
   envWorldRoot.scaling.setAll(envWorldScale);
   const material=(name,hex,roughness=.8)=>{const m=new B.PBRMaterial(name,scene);m.albedoColor=B.Color3.FromHexString(hex);m.metallic=0;m.roughness=roughness;envWorldMaterials.push(m);return m;};
   const applyMesh=(meshData,name,mat)=>{
    const mesh=new B.Mesh(name,scene);
    const vertexData=new B.VertexData();
    vertexData.positions=meshData.positions;vertexData.normals=meshData.normals;vertexData.indices=meshData.indices;
    vertexData.applyToMesh(mesh);
    mesh.material=mat;mesh.parent=envWorldRoot;mesh.isPickable=false;
    return mesh;
   };
   applyMesh(view.terrain.mesh,'environment terrain',material('environment terrain',TERRAIN_TINTS[view.terrain.material]??'#4f7d3f',.94));
   const roadTint=view.lighting.roadTint;
   const roadMat=material('environment roads',roadTint?roadTint.tintHex:'#31353b',roadTint?roadTint.roughness:.6);
   for(const road of view.roads)applyMesh(road.mesh,'environment road '+road.id,roadMat);
   const buildingMats=new Map();
   for(const building of view.buildings){
    let mat=buildingMats.get(building.use);
    if(!mat){mat=material('environment building '+building.use,BUILDING_TINTS[building.use]??'#7d8a99',.7);buildingMats.set(building.use,mat);}
    const mesh=B.MeshBuilder.CreateBox('environment building '+building.id,{width:2*building.halfExtentsM.xM,height:building.heightM,depth:2*building.halfExtentsM.zM},scene);
    mesh.position.set(building.centerM.xM,building.baseElevationM+building.heightM/2,building.centerM.zM);
    mesh.material=mat;mesh.parent=envWorldRoot;mesh.isPickable=false;
   }
   const vegetationTint=VEGETATION_TINTS[view.appearance.vegetationTint]??'#3f7d33';
   for(const feature of view.features){
    const hex=feature.category==='vegetation'?vegetationTint:feature.category==='obstacle'?'#8a5560':'#9aa0a6';
    const mat=material('environment feature '+feature.id,hex,.75);
    const {widthM,heightM,depthM}=feature.dimensionsM;
    const mesh=feature.primitive==='cylinder'
     ?B.MeshBuilder.CreateCylinder('environment feature '+feature.id,{diameter:widthM,height:heightM,tessellation:10},scene)
     :B.MeshBuilder.CreateBox('environment feature '+feature.id,{width:widthM,height:heightM,depth:depthM},scene);
    mesh.position.set(feature.position.xM,feature.baseElevationM+heightM/2,feature.position.zM);
    mesh.material=mat;mesh.parent=envWorldRoot;mesh.isPickable=false;
   }
   const signMat=material('environment signs','#d8d8d8',.5);
   for(const sign of view.signs){
    const mesh=B.MeshBuilder.CreateBox('environment sign '+sign.id,{width:.6,height:.9,depth:.08},scene);
    mesh.position.set(sign.position.xM,sign.baseElevationM+2.2,sign.position.zM);
    mesh.material=signMat;mesh.parent=envWorldRoot;mesh.isPickable=false;
   }
   const signalHour=typeof conditions?.timeH==='number'?conditions.timeH:(view.lighting.timeH??12);
   for(const signal of view.signals){
    const pole=B.MeshBuilder.CreateCylinder('environment signal pole '+signal.id,{diameter:.18,height:5,tessellation:8},scene);
    pole.position.set(signal.position.xM,signal.baseElevationM+2.5,signal.position.zM);
    pole.material=material('environment signal pole '+signal.id,'#3a3f45',.6);pole.parent=envWorldRoot;pole.isPickable=false;
    const state=signalPhaseAt(signal,signalHour);
    const head=B.MeshBuilder.CreateBox('environment signal head '+signal.id,{width:.5,height:.5,depth:.3},scene);
    head.position.set(signal.position.xM,signal.baseElevationM+5.2,signal.position.zM);
    const headMat=material('environment signal head '+signal.id,SIGNAL_TINTS[state],.4);
    headMat.emissiveColor=B.Color3.FromHexString(SIGNAL_TINTS[state]).scale(.6);
    head.material=headMat;head.parent=envWorldRoot;head.isPickable=false;
   }
   const pedestrianMat=material('environment pedestrian areas','#6f7883',.85);
   for(const area of view.pedestrianAreas){
    const mesh=B.MeshBuilder.CreateBox('environment pedestrian area '+area.id,{width:area.rect.widthM,height:.05,depth:area.rect.depthM},scene);
    mesh.position.set(area.rect.xM+area.rect.widthM/2,area.baseElevationM+.03,area.rect.zM+area.rect.depthM/2);
    mesh.material=pedestrianMat;mesh.parent=envWorldRoot;mesh.isPickable=false;
   }
   applyEnvironmentWorldLighting();
   envWorldReport=Object.freeze({
    kind:view.kind,name:view.name,digest:view.digest,scale:envWorldScale,
    season:view.appearance.season,
    conditions:Object.freeze({weather:view.lighting.weather,dayPhase:view.lighting.dayPhase,
     lightingIntensity:view.lighting.lightingIntensity,headlightsOn:view.lighting.headlightsOn,
     visibilityM:view.lighting.visibilityM,surfaceState:view.lighting.surfaceState,
     temperatureC:view.lighting.temperatureC,windMps:view.lighting.windMps,
     fogEnabled:view.lighting.fog.enabled}),
    meshes:envWorldRoot.getChildMeshes(false).length,
    triangles:view.terrain.mesh.triangleCount+view.roads.reduce((n,road)=>n+road.mesh.triangleCount,0),
    features:{rendered:view.features.length,dropped:view.featuresDropped},
    signals:{count:view.signals.length,coloredAtHour:signalHour},
    interpretation:'Studio-stage preview of a simulated generated environment; scaled to a bounded stage, declarative fixtures, not photorealism and not a real-world map'
   });
   wake();report();
   return {...envWorldReport};
  }catch(error){
   disposeEnvironmentWorld();envWorldReport=null;
   throw Error('Environment world construction failed; previous environment retained: '+error.message);
  }
 }
 if(environmentWorld)applyEnvironmentWorld(environmentWorld.document,environmentWorld.conditions);
 return {
  backend,
  sync,
  setEngineeringAssembly,
  setSceneEditor,
  focusSceneEntity(id){
   wake();const entry=sceneEditor?.nodes.get(id);
   if(!entry)throw Error('Unknown scene entity');
   entry.node.computeWorldMatrix(true);camera.setTarget(entry.node.getAbsolutePosition().clone());camera.radius=2.6;updateOrtho();
  },
  sceneEntityCount(){return sceneEditor?.nodes.size??0;},
  loadAsset,
  // Binary indications only, never provider health or physical motion.
  indicateNativeGrant(values){
   if(!values||Object.keys(values).length!==5||markers.size!==5||!['front','rear','body','power','hpc'].every(id=>markers.has(id)&&(values[id]===0||values[id]===1)))throw Error('Invalid native indication');
   for(const [id,marker] of markers){const material=values[id]===1?accent:offline;if(marker.material!==material)marker.material=material}wake();
  },
  // Observed-reading indications: the marker brightness follows the admitted
  // observation value, not an animation clock. An unavailable reading removes
  // the indication entirely instead of holding the previous value.
  indicateObserved(bindings){
   if(disposed)throw Error('Renderer disposed');
   const bound=bindObservedIndications(bindings,[...markers.keys()]);
   observedIndications.clear();observedUnobserved=0;
   for(const entry of bound){
    const {id,indication}=entry;
    if(indication.value===null){observedUnobserved++;continue;}
    observedIndications.set(id,indication);
   }
   apply();wake();report();
   return observedIndicationState();
  },
  observedIndicationState,
  clearObservedIndications(){observedIndications.clear();observedUnobserved=0;if(!disposed){apply();report();}return observedIndicationState();},
  cancelAsset(){assetJob?.abort();},
  clearAsset(){assetJob?.abort();disposeAsset();apply();report()},
  setFlows(enabled){flows=Boolean(enabled);apply()},
  setView(v){if(!VEHICLE_VIEWS.includes(v))throw Error('Unknown view');view=v;apply()},
  setSelection(ids){if(!Array.isArray(ids)||ids.some(id=>!markers.has(id)))throw Error('Invalid ECU selection');additionalSelection=new Set(ids);apply();},
  // Current pointer-over identity: {kind:'ecu'|'engineering'|'sceneEntity',id} or null.
  // Hover feedback is view-local presentation state; it is never engineering state.
  hovered(){return hovered?Object.freeze({kind:hovered.kind,id:hovered.id}):null;},
  focusEcu(id){wake();const marker=markers.get(id);if(!marker)throw Error('Unknown ECU');marker.computeWorldMatrix(true);camera.setTarget(marker.getAbsolutePosition().clone());camera.radius=2.1;updateOrtho();},
  geometryInventory(){return asset?[]:authoredParts.map(p=>({id:p.id,name:p.name,group:p.group,material:p.role,triangles:p.triangles,visible:p.mesh.isVisible}));},
  setOcclusionCulling(enabled){occlusionCullingEnabled=Boolean(enabled);if(!occlusionCullingEnabled){for(const part of authoredParts)part.mesh.isVisible=true;viewportCullingState=null;}else{refreshViewportCulling({force:true});}wake();return occlusionCullingEnabled;},
  viewportCulling(){return occlusionCullingEnabled?refreshViewportCulling({force:true}):null;},
  setMaterialFamily(role,family){
   if(!authoredMaterials.has(role))throw Error('Unknown authored material role');
   const entry=authoredMaterials.get(role);
   if(family===null||family===undefined){if(!roleFamily.delete(role))return null;restoreMaterialCoefficients(entry);wake();return null;}
   if(!Object.hasOwn(MATERIAL_FAMILY_PROFILES,family))throw Error('Unknown material family');
   roleFamily.set(role,family);
   applyMaterialFamily(entry.material,family);
   wake();
   const profile=MATERIAL_FAMILY_PROFILES[family];
   return Object.freeze({role,family,albedo:profile.albedoColor,metallic:profile.metallic,roughness:profile.roughness,
    applied:[...FAMILY_APPLIED_FIELDS],
    lobeFieldsDeferred:Object.keys(profile).filter(key=>['anisotropy','parallax'].includes(key)&&Boolean(profile[key])),
    note:profile.note,
    basis:'authored coefficient profile applied to the live PBR material; not measured material data; pixel realism is only observable in a verified browser runtime'});
  },
  materialFamilies(){return materialFamilyState();},
  setComponent(id,isolate=false){
   if(typeof id!=='string'||(id!==''&&(asset||!authoredParts.some(p=>p.id===id))))throw Error('Unknown reference component');
   componentId=id;componentIsolated=Boolean(id&&isolate);
   if(id)groupFilter='';
   apply();
  },
  componentSelection(){return {id:componentId,isolated:componentIsolated};},
  setProjection,
  setConfiguration(id){if(disposed)throw Error('Renderer disposed');
   if(!Object.hasOwn(RENDER_CONFIGURATIONS,id))throw Error('Unknown rendering configuration');
   configuration=selectRenderConfiguration({capabilities,requested:id});applyConfiguration();report();return {...configuration,features:featureStatus()};},
  configuration(){return {...configuration,features:featureStatus()};},
  setWalkthrough(enabled){wake();enabled=Boolean(enabled);if(enabled===walkthrough)return;walkthrough=enabled;if(walkthrough){orbit=false;setProjection('perspective');camera.detachControl();camera.inertialAlphaOffset=camera.inertialBetaOffset=camera.inertialRadiusOffset=camera.inertialPanningX=camera.inertialPanningY=0;}else camera.attachControl(canvas,true);},
  walk(action,step){if(!walkthrough)throw Error('Enable walkthrough first');wake();const next=advanceWalkPose({alpha:camera.alpha,beta:camera.beta,radius:camera.radius,target:camera.target.asArray()},action,step);camera.setTarget(new B.Vector3(...next.target));camera.alpha=next.alpha;camera.beta=next.beta;camera.radius=next.radius;},
  async probeWebGPU(){webGPUProbe=await inspectWebGPU();if(!disposed)report();return {...webGPUProbe,activeBackend:backend,webGPUStartup:'not-admitted; local compiler dependencies not packaged'};},
  setEnvironment(mode){if(disposed)throw Error('Renderer disposed');
   // Validate the request completely BEFORE disturbing any in-flight environment
   // load: an invalid mode or an unavailable capability must never abort a
   // running change (beginEnvironmentChange aborts the previous request).
   if(!['ldr','hdr'].includes(mode))throw Error('Unknown environment mode');
   const caps=engine.getCaps();if(mode==='hdr'&&(!caps.textureFloat||!caps.textureFloatLinearFiltering))throw Error('Floating-point filtered environment unavailable; LDR retained');
   wake();beginEnvironmentChange();let texture;try{texture=studioEnvironment(B,scene,mode==='hdr');}catch(e){texture?.dispose();throw Error('Environment creation failed; previous environment retained');}const prior=scene.environmentTexture;scene.environmentTexture=texture;refreshRefractionTexture(texture);prior?.dispose();environmentMode='procedural-'+mode;environmentProvenance=null;report();return environmentMode;},
  async loadEnvironment(file,{source,license,attribution=null}={}){
   if(disposed)throw Error('Renderer disposed');if(!file||!Number.isSafeInteger(file.size)||file.size<32||file.size>8388608||typeof file.arrayBuffer!=='function')throw Error('HDRI file outside size budget');
   if(typeof source!=='string'||!source.trim()||source.length>500||typeof license!=='string'||!license.trim()||license.length>250||attribution!==null&&(typeof attribution!=='string'||attribution.length>500))throw Error('Declare HDRI source and licence before import');
   checkEnvironmentCapability();const generation=beginEnvironmentChange(),bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)throw Error('HDRI byte length changed');
   const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   return installEnvironment(bytes,{classification:'USER_SUPPLIED_UNVERIFIED',file:String(file.name??'local.hdr'),bytes:bytes.length,sha256,source:source.trim(),license:license.trim(),attribution,licenseVerified:false},'local-hdri',generation);
  },
  async loadBundledEnvironment(){
   if(disposed)throw Error('Renderer disposed');checkEnvironmentCapability();
   const generation=beginEnvironmentChange(),controller=new AbortController();environmentRequest=controller;
   const timeout=setTimeout(()=>controller.abort(),15000);
   try{const {bytes,metadata}=await readBundledStudioEnvironment({signal:controller.signal});
    return installEnvironment(bytes,{...metadata,classification:'BUNDLED_LICENSED_ASSET',attribution:metadata.author,licenseVerified:true},'bundled-studio',generation);
   }finally{clearTimeout(timeout);if(environmentRequest===controller)environmentRequest=null;}
  },
  environmentProvenance(){return environmentProvenance?{...environmentProvenance}:null;},
  // W1-ENV-WORLD: generated environment world consumption. The document and
  // condition contract flow through lab/de-environment-view.mjs into real
  // scene meshes, condition-driven lighting/fog and declarative tints.
  setEnvironmentWorld(document,conditions){
   if(disposed)throw Error('Renderer disposed');
   wake();
   return applyEnvironmentWorld(document,conditions);
  },
  environmentWorldReport(){return envWorldReport?{...envWorldReport,conditions:{...envWorldReport.conditions},features:{...envWorldReport.features},signals:{...envWorldReport.signals}}:null;},
  setAmbientOcclusion(enabled){aoRequested=Boolean(enabled);updateAO();wake();report();return aoState;},
  beginVideo(width){if(videoSize||pendingCaptures.size)throw Error('Capture already active');const size=videoDimensions(width);videoSize=size;try{engine.setHardwareScalingLevel(1);scaling=1;engine.setSize(size.width,size.height,true);if(engine.getRenderWidth()!==size.width||engine.getRenderHeight()!==size.height)throw Error('Requested render resolution unavailable');updateOrtho();wake();scene.render();return {...size};}catch(e){videoSize=null;applyQuality(adaptive.settings());engine.resize();throw e;}},
  openVideoCapture(){if(!videoSize||videoCapture)throw Error('Video capture is not available');videoCapture=createRenderedVideoCapture(canvas,videoSize);return videoCapture;},
  endVideo(){videoCapture?.close();videoCapture=null;if(!videoSize)return;videoSize=null;applyQuality(adaptive.settings());engine.resize();updateOrtho();wake();},
  setSection(axis,offset){wake();if(!['off','x','y','z'].includes(axis)||!Number.isFinite(offset)||Math.abs(offset)>3)throw Error('Invalid section');scene.clipPlane=axis==='off'?null:new B.Plane(axis==='x'?1:0,axis==='y'?1:0,axis==='z'?1:0,-offset);},
  groups(){return asset?[]:[...new Set(authoredParts.map(p=>p.group))].sort()},
  groupSelection(){return groupFilter;},
  setGroup(group){if(group!==''&&(asset||!authoredParts.some(p=>p.group===group)))throw Error('Unknown reference group');groupFilter=group;componentId='';componentIsolated=false;apply()},
  setLighting(value){
   if(!['engineering','softbox','night'].includes(value))throw Error('Unknown studio lighting');
   lighting=value;
   const preset={
    engineering:{background:[.026,.043,.066],floor:'#ffffff',key:2.6,fill:.4,rim:.7,ambient:.42,environment:1.15,roughness:.94},
    softbox:{background:[.18,.21,.25],floor:'#64717d',key:3.1,fill:1.1,rim:1.0,ambient:.65,environment:1.35,roughness:.62},
    night:{background:[.009,.013,.024],floor:'#1a2333',key:1.9,fill:.18,rim:1.55,ambient:.22,environment:.85,roughness:.72}
   }[value];
   scene.clearColor=new B.Color4(...preset.background,1);
   ground.material.albedoTexture=value==='engineering'?grid:null;ground.material.albedoColor=B.Color3.FromHexString(preset.floor);ground.material.roughness=preset.roughness;
   // Extend the neutral studio floor beyond the camera's framing without rescaling the engineering grid.
   ground.scaling.x=ground.scaling.z=value==='engineering'?1:8;
   key.intensity=preset.key;fill.intensity=preset.fill;rim.intensity=preset.rim;hemi.intensity=preset.ambient;scene.environmentIntensity=preset.environment;
   // An active generated environment world keeps its condition-driven lighting;
   // the studio preset applies to the vehicle stage only.
   if(envWorldView)applyEnvironmentWorldLighting();
   apply();
  },
  setExposure(value){wake();if(!Number.isFinite(value)||value<.5||value>2)throw Error('Invalid exposure');if(pipeline)pipeline.imageProcessing.exposure=value;else scene.imageProcessingConfiguration.exposure=value;},
  setSceneFog(config){
   wake();
   const state=applyNativeSceneFog(B,scene,config);
   nativeFogState=state;
   return state;
  },
  setHeightFog(config){
   wake();
   if(heightFog){try{heightFog.dispose();}catch(e){}heightFog=null;}
   if(config===null||config===undefined){return null;}
   heightFog=createHeightFogPostProcess(B,camera,config);
   return {density:heightFog.density(),configuration:heightFog.configuration};
  },
  setMotionBlur(config){
   wake();
   if(config===null||config===undefined){
    if(motionBlurRig){motionBlurRig.dispose();motionBlurRig=null;motionBlurStatus='off';}
    return null;
   }
   const rig=ensureMotionBlur(config);
   if(!rig)throw Error('Motion blur unavailable: '+motionBlurStatus);
   return {status:motionBlurStatus,state:rig.state};
  },
  setScreenSpaceReflections(config){
   wake();
   if(config===null||config===undefined){
    if(ssrRig){ssrRig.dispose();ssrRig=null;ssrStatus='off';}
    return null;
   }
   const rig=ensureScreenSpaceReflections(config);
   if(!rig)throw Error('Screen-space reflections unavailable: '+ssrStatus);
   return {status:ssrStatus,state:rig.state};
  },
  setReducedMotion(value){wake();userReduced=Boolean(value);if(userReduced)orbit=false;},
  setIdleRendering(value){idleEnabled=Boolean(value);wake();},setContinuous(value){forcedContinuous=Boolean(value);wake();},
  setOrbit(enabled){wake();if(enabled&&(reduced||userReduced||walkthrough))throw Error('Orbit unavailable with reduced motion or walkthrough');orbit=Boolean(enabled);},
  viewpoint(){return {alpha:Math.atan2(Math.sin(camera.alpha),Math.cos(camera.alpha)),beta:camera.beta,radius:camera.radius,target:camera.target.asArray(),projection}},
  restoreViewpoint(v){if(!v||![v.alpha,v.beta,v.radius,...(v.target??[])].every(Number.isFinite)||v.target?.length!==3||v.beta<.05||v.beta>Math.PI-.05||v.radius<1.2||v.radius>24||v.target.some(n=>Math.abs(n)>100))throw Error('Invalid viewpoint');camera.setTarget(new B.Vector3(...v.target));camera.alpha=v.alpha;camera.beta=v.beta;camera.radius=v.radius;setProjection(v.projection);},
  captureImage(width){
   if(disposed||!IMAGE_WIDTHS.includes(width)||!visibleViewport())throw Error('Open the visible viewport before exporting');
   if(videoSize||pendingCaptures.size)throw Error('Capture already active');
   if(typeof B.Tools.CreateScreenshotUsingRenderTarget!=='function')throw Error('Screenshot unavailable on this renderer');
   return new Promise((resolve,reject)=>{
    let settled=false,timeout=null;
    const finish=(error,data)=>{if(settled)return;settled=true;clearTimeout(timeout);pendingCaptures.delete(cancel);if(error)reject(error);else resolve(data);};
    const cancel=()=>finish(Error('Renderer disposed before screenshot completed'));
    pendingCaptures.add(cancel);wake();timeout=setTimeout(()=>finish(Error('Renderer did not return an image')),20000);
    // Babylon 7.54.3 accepts a customDumpData callback after customizeTexture.
    // Keep the existing render target, camera, sample count, deadline and image dimensions.
    const dump=(w,h,pixels,onImage,mimeType,_fileName,invertY,toArrayBuffer)=>{
     if(settled)return;
     try{
      if(w!==width||h!==width*9/16||mimeType!=='image/png'||toArrayBuffer)throw Error('Unexpected screenshot readback format');
      onImage(encodeRenderedPng(w,h,pixels,invertY));
     }catch(e){finish(e);}
    };
    try{B.Tools.CreateScreenshotUsingRenderTarget(engine,camera,{width,height:width*9/16},data=>{if(typeof data!=='string'||!data.startsWith('data:image/png;base64,'))finish(Error('Invalid renderer image'));else finish(null,data);},'image/png',1,false,undefined,false,false,true,undefined,undefined,dump);}catch(e){finish(e);}
   });
  },
  setCamera(v){wake();
   if(v==='engineering'){camera.setTarget(new B.Vector3(0,.7,0));camera.alpha=-Math.PI/3.4;camera.beta=1.12;camera.radius=6.0;}
   else if(v==='chase'){camera.setTarget(new B.Vector3(0,.7,0));camera.alpha=Math.PI;camera.beta=1.2;camera.radius=6.4;}
   else if(v==='top'){camera.setTarget(new B.Vector3(0,.7,0));camera.alpha=-Math.PI/2;camera.beta=.06;camera.radius=7;}
   else if(v==='side'){camera.setTarget(new B.Vector3(0,.7,0));camera.alpha=-Math.PI/2;camera.beta=Math.PI/2;camera.radius=7;}
   else if(v==='front'){camera.setTarget(new B.Vector3(0,.7,0));camera.alpha=0;camera.beta=Math.PI/2;camera.radius=6;}
   else if(v==='rear'){camera.setTarget(new B.Vector3(0,.7,0));camera.alpha=Math.PI;camera.beta=Math.PI/2;camera.radius=6.5;}
   else if(v==='low-front'){camera.setTarget(new B.Vector3(.2,.65,0));camera.alpha=-Math.PI/5;camera.beta=1.43;camera.radius=7;}
   else if(v==='cockpit'){camera.setTarget(new B.Vector3(-.6,1.2,0));camera.alpha=0;camera.beta=1.45;camera.radius=1.5;}
   else if(v==='interior'){const commercial=snapshot?.kind==='Commercial',hybrid=snapshot?.kind==='Hybrid';const eye=new B.Vector3(commercial?.98:-.40,commercial?1.82:hybrid?1.42:1.24,.32);camera.setTarget(eye.add(new B.Vector3(1.5,0,0)));camera.alpha=Math.PI;camera.beta=Math.PI/2;camera.radius=1.5;setProjection('perspective');}else throw Error('Unknown camera preset');updateOrtho();
  },
  quality:setQuality,
  motion(state){if(state!==motionState)wake(700);motionState=state},
  stats(){const info=engine.getGlInfo?.()??{};return {backend,idle,renderLoopRunning:loopController.running,contextLoss:{losses:contextLoss.losses(),restores:contextLoss.restores(),state:contextRecovery.snapshot().state},mode:qualityMode,scaling,degraded,asset:asset?.title??null,detail:asset?null:authoredDetail,lighting,environmentMode,environmentWorld:envWorldReport?{...envWorldReport}:null,ambientOcclusion:aoState,walkthrough,videoResolution:videoSize?{width:videoSize.width,height:videoSize.height}:null,webGPUExposed:Boolean(globalThis.navigator?.gpu&&B.WebGPUEngine),webGPUProbe:{...webGPUProbe},triangles:asset?.triangles??authoredParts.reduce((n,p)=>n+p.triangles,0),materials:asset?.materials??authoredMaterials.size,proceduralNormalTextures:asset?0:authoredTextures.length,assetProcessing:asset?.assetProcessing??null,assetProcessingTimings:asset?.processingTimings?{...asset.processingTimings}:null,links:arcCount,linkDrawMeshes:arcBatches.length,flows:flows&&!reduced?Math.min(packets.length,flowLimit):0,renderedFrames:totalFrames,fps:lastFps,meanFrameIntervalMs:totalIntervals?visibleFrameMs/totalIntervals:null,maxFrameIntervalMs:totalIntervals?maxIntervalMs:null,recentFrameIntervals:intervalStats,recentFrameSamplesMs:frameWindow.samples(),renderWidth:engine.getRenderWidth(),renderHeight:engine.getRenderHeight(),hardwareHints:adaptive.hints,qualityTier:adaptive.settings().tier,graphics:{vendor:String(info.vendor??'unknown').slice(0,256),renderer:String(info.renderer??'unknown').slice(0,256),version:String(info.version??'unknown').slice(0,256)},hardwareGpuQualification:'NOT ASSERTED',gpuMemoryBudget:gpuBudgetReport(),gpuUsageProbe:gpuUsageProbe.summary(),resourceReleasePlan:releasePlan(),viewportCulling:viewportCullingState,materialFamilies:materialFamilyState(),textureStreamingPlan,instancingPlan:instancingPlan,observedIndications:observedIndicationState(),configuration:{...configuration,features:featureStatus()},engineFeatureSupport,capabilityClassification:capabilities.classification}},
  dispose(){
   disposed=true;videoCapture?.close();videoCapture=null;beginEnvironmentChange();opacityTargets.clear();observedIndications.clear();observedUnobserved=0;try{disposeNamedRenderPipeline(scene.postProcessRenderPipelineManager,'studio-ao',ao);}catch{}ao=null;loopController.dispose();viewportObserver?.disconnect();if(restored)engine.onContextRestoredObservable?.remove(restored);for(const cancel of [...pendingCaptures])cancel();
   contextLoss.close();globalThis.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);for(const name of ['pointerdown','pointermove','pointerup','wheel','keydown'])canvas.removeEventListener(name,cameraWake);
   assetJob?.abort();engineeringAssembly?.dispose();disposeAsset();clearAuthored();
   disposeEnvironmentWorld();envWorldReport=null;
   if(gizmoManager){try{gizmoManager.dispose();}catch{}gizmoManager=null;}
   if(sceneEditor)for(const entry of sceneEditor.nodes.values())disposeSceneEntry(entry);
   sceneEditor=null;sceneRoot.dispose();
   for(const p of parts)p.mesh.dispose();
   for(const batch of arcBatches)batch.mesh.dispose();
   for(const packet of packets)packet.mesh.dispose();
   for(const m of markers.values())m.dispose();
   ground.material?.dispose();
   ground.dispose();dais.dispose();
   for(const mat of [paint,trim,glass,rubber,rimMat,accent,ringMat,offline,selectedMat,allocationLow,allocationMid,allocationHigh,allocationOver])mat.dispose();
   disposeCascadeRig();shadowCasters.clear();
   sky?.dispose();sky=null;skyStatus='off';
   vls?.dispose();vls=null;vlsStatus='off';vlsEmitter?.dispose();vlsEmitter=null;vlsGlowMaterial?.dispose();vlsGlowMaterial=null;
   probeRig?.dispose();probeRig=null;probeStatus='off';
   if(heightFog){try{heightFog.dispose();}catch(e){}heightFog=null;}
   if(motionBlurRig){try{motionBlurRig.dispose();}catch(e){}motionBlurRig=null;motionBlurStatus='off';}
   if(ssrRig){try{ssrRig.dispose();}catch(e){}ssrRig=null;ssrStatus='off';}
   particles?.dispose();particles=null;particlesStatus='off';
   decalRig?.dispose();decalRig=null;
   studMesh?.dispose();studMesh=null;studStatus='off';
   clearHover();try{hoverLayer?.dispose();}catch{}hoverLayer=null;hoverLayerStatus='off';
   try{scene.dispose()}catch(e){}
   engine.dispose();
  }
 };
}
