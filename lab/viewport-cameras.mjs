// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Viewport camera contract (STU-3D-007) and graphics fallback resolution
   (STU-3D-006). Pure preset math, deterministic transition frames and XR /
   viewport-mode decisions that mirror the Babylon bindings in lab/renderer.mjs
   and the probe states of inspectWebGPU. XR is optional and separately
   qualified; this module never claims qualification. */
function createViewportCameras(){
 const fail=m=>{throw new Error(m)};
 const PI=Math.PI;
 const finite=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
 const orbit=(alpha,beta,radius,target=[0,.7,0])=>Object.freeze({alpha,beta,radius,target:target.slice(),projection:"perspective"});
 // Values match lab/renderer.mjs setCamera presets exactly.
 const CAMERA_PRESETS=Object.freeze({
  engineering:orbit(-PI/3.4,1.12,6.0),
  chase:orbit(PI,1.2,6.4),
  top:orbit(-PI/2,.06,7),
  side:orbit(-PI/2,PI/2,7),
  front:orbit(0,PI/2,6),
  rear:orbit(PI,PI/2,6.5),
  "low-front":orbit(-PI/5,1.43,7,[.2,.65,0]),
  cockpit:orbit(0,1.45,1.5,[-.6,1.2,0])
 });
 const INTERIOR_EYE=Object.freeze({EV:[-.4,1.24,.32],ICE:[-.4,1.24,.32],Hybrid:[-.4,1.42,.32],Commercial:[.98,1.82,.32]});
 function validateViewpoint(v){
  if(!v||!finite(v.alpha,-10000,10000)||!finite(v.beta,.04,PI-.04)||!finite(v.radius,1.2,24)||!Array.isArray(v.target)||v.target.length!==3||!v.target.every(n=>finite(n,-100,100))||!["perspective","orthographic"].includes(v.projection))fail("Invalid viewpoint");
  return Object.freeze({alpha:v.alpha,beta:v.beta,radius:v.radius,target:v.target.slice(),projection:v.projection});
 }
 function interiorPose(kind){
  if(!Object.hasOwn(INTERIOR_EYE,kind))fail("Unknown vehicle kind: "+String(kind));
  const eye=INTERIOR_EYE[kind];
  return orbit(PI,PI/2,1.5,[eye[0]+1.5,eye[1],eye[2]]);
 }
 function cameraPreset(name,kind=null){
  if(name==="interior")return validateViewpoint(interiorPose(kind));
  if(typeof name!=="string"||!Object.hasOwn(CAMERA_PRESETS,name))fail("Unknown camera preset: "+String(name));
  return validateViewpoint(CAMERA_PRESETS[name]);
 }
 function transition(from,to,options={}){
  const a=validateViewpoint(from),b=validateViewpoint(to);
  const {reducedMotion=false,durationMs=600,steps=24}=options??{};
  if(typeof reducedMotion!=="boolean")fail("Reduced motion must be a boolean");
  if(!Number.isSafeInteger(durationMs)||durationMs<0||durationMs>5000)fail("Invalid transition duration");
  if(!Number.isSafeInteger(steps)||steps<1||steps>240)fail("Invalid transition steps");
  // Reduced motion must not animate: one frame at the destination, mirroring renderer.setReducedMotion.
  if(reducedMotion)return Object.freeze([Object.freeze({...b,target:b.target.slice()})]);
  const frames=[],denom=steps>1?steps-1:1;
  for(let i=0;i<steps;i++){
   const t=i/denom,lerp=(x,y)=>x+(y-x)*t;
   frames.push(Object.freeze({alpha:lerp(a.alpha,b.alpha),beta:lerp(a.beta,b.beta),radius:lerp(a.radius,b.radius),target:[lerp(a.target[0],b.target[0]),lerp(a.target[1],b.target[1]),lerp(a.target[2],b.target[2])],projection:b.projection}));
  }
  return Object.freeze(frames);
 }
 const PROBE_STATES=Object.freeze(["unavailable","no-adapter","timeout","adapter-present","adapter-error"]);
 function resolveViewportMode(probe,preferences={}){
  if(!probe||typeof probe!=="object"||Array.isArray(probe)||!PROBE_STATES.includes(probe.state))fail("Unknown graphics probe state: "+String(probe?.state));
  if(typeof preferences!=="object"||preferences===null||Array.isArray(preferences))fail("Invalid viewport preferences");
  if(preferences.textMode!==undefined&&typeof preferences.textMode!=="boolean")fail("Text mode preference must be a boolean");
  // Mirrors studio/app.mjs twinTextMode: the text-focused workspace is an explicit non-3D mode.
  if(preferences.textMode===true)return Object.freeze({mode:"text",reason:"Text-focused workspace requested"});
  if(probe.state==="adapter-present")return Object.freeze({mode:"3d",fallbackAdapter:probe.fallbackAdapter===true});
  // Mirrors the renderFallback notice: engineering controls and descriptions remain available.
  return Object.freeze({mode:"fallback",reason:"3D graphics unavailable ("+probe.state+"); explorer, inspector and text workspace remain available"});
 }
 function xrMode(capabilities){
  if(!capabilities||typeof capabilities!=="object"||Array.isArray(capabilities))fail("XR availability must be declared explicitly");
  if(!("immersiveXR" in capabilities))fail("XR availability must be declared explicitly");
  if(typeof capabilities.immersiveXR!=="boolean")fail("XR availability must be a boolean");
  const qualified=capabilities.qualified===true;
  if(capabilities.immersiveXR)return Object.freeze({mode:"immersive",qualified,notice:"XR is optional and separately qualified; presentation here does not claim vestibular qualification"});
  return Object.freeze({mode:"fallback",qualified:false,reason:"XR not available on this host"});
 }
 return {CAMERA_PRESETS,INTERIOR_EYE,validateViewpoint,interiorPose,cameraPreset,transition,PROBE_STATES,resolveViewportMode,xrMode};
}
export const {CAMERA_PRESETS,INTERIOR_EYE,validateViewpoint,interiorPose,cameraPreset,transition,PROBE_STATES,resolveViewportMode,xrMode}=createViewportCameras();