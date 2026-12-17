// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Accessibility contract model (STU-UX-002, STU-UX-003). Pure, testable logic
   behind the browser bindings in studio/app.mjs, lab/instruments.mjs and
   lab/renderer.mjs: meaningful label validation, focus-order traversal,
   display-preference resolution (text scale, reduced motion) and non-color
   status encoding. No DOM access; the live app consumes these contracts. */
function createAccessibilityModel(){
 const fail=m=>{throw new Error(m)};
 const label=x=>typeof x==="string"&&x.trim().length>0&&x.trim().length<=120;
 function validateLabel(id,text){
  if(!label(text))fail("Meaningful accessible label required for "+String(id));
  return text.trim();
 }
 function createFocusOrder(ids=[]){
  if(!Array.isArray(ids)||ids.some(x=>!label(x)))fail("Invalid focus order registration");
  const order=ids.map(x=>x.trim()),stack=[];
  const index=id=>order.indexOf(id);
  if(new Set(order).size!==order.length)fail("Duplicate focus entry in initial order");
  return Object.freeze({
   get order(){return order.slice()},
   add(id){const t=validateLabel(id,id);if(index(t)>=0)fail("Duplicate focus entry: "+t);order.push(t);return order.length-1},
   remove(id){const t=validateLabel(id,id),i=index(t);if(i<0)fail("Unknown focus entry: "+t);order.splice(i,1);return i},
   next(id,shift=false){if(!order.length)return null;const t=validateLabel(id,id),i=index(t);if(i<0)fail("Unknown focus entry: "+t);return order[(i+(shift?-1:1)+order.length)%order.length]},
   push(id){const t=validateLabel(id,id);if(index(t)<0)fail("Unknown focus entry: "+t);stack.push(t);return t},
   restore(){return stack.pop()??order[0]??null}
  });
 }
 const TEXT_SCALE_STEPS=Object.freeze([100,115,130,150,200]);
 function resolveTextScale(value){
  const pct=Number(value);
  if(!TEXT_SCALE_STEPS.includes(pct))fail("Unsupported text scale: "+String(value));
  // Mirrors studio/app.mjs applyDisplay: root font size is 87.5% of the chosen percent.
  return Object.freeze({percent:pct,rootFontSizePercent:87.5*pct/100});
 }
 const MOTION_FEATURES=Object.freeze(["orbit","pulse","spin","flow"]);
 function resolveReducedMotion({systemReduced=false,userReduced=false}={}){
  if(typeof systemReduced!=="boolean"||typeof userReduced!=="boolean")fail("Reduced motion preferences must be booleans");
  const reduced=systemReduced||userReduced;
  return Object.freeze({reduced,source:systemReduced&&userReduced?"both":systemReduced?"system":userReduced?"user":"none",orbitEnabled:!reduced,animationEnabled:!reduced});
 }
 function assertMotion(policy,feature){
  if(!policy||typeof policy.reduced!=="boolean")fail("Invalid motion policy");
  if(!MOTION_FEATURES.includes(feature))fail("Unknown motion feature: "+String(feature));
  // Mirrors lab/renderer.mjs: reduced motion refuses orbit and freezes decorative animation.
  if(policy.reduced&&(feature==="orbit"||feature==="pulse"||feature==="spin"||feature==="flow"))fail("Motion unavailable with reduced motion: "+feature);
  return feature;
 }
 const STATUS_ENCODINGS=Object.freeze({
  valid:Object.freeze({label:"Valid",symbol:"●",pattern:"solid"}),
  stale:Object.freeze({label:"Stale",symbol:"◐",pattern:"dashed"}),
  invalid:Object.freeze({label:"Invalid",symbol:"✕",pattern:"cross"}),
  unavailable:Object.freeze({label:"Unavailable",symbol:"–",pattern:"none"})
 });
 function encodeStatus(quality,options={}){
  if(!Object.hasOwn(STATUS_ENCODINGS,quality))fail("Unknown status quality: "+String(quality));
  if(options&&typeof options!=="object")fail("Invalid status encoding options");
  // A color-only encoding is rejected: every status must carry label, glyph and pattern.
  if(options.colorOnly===true)fail("Color-only status encoding is not admitted");
  const e=STATUS_ENCODINGS[quality];
  return Object.freeze({quality,label:e.label,symbol:e.symbol,pattern:e.pattern,color:typeof options.color==="string"?options.color:null});
 }
 return {validateLabel,createFocusOrder,TEXT_SCALE_STEPS,resolveTextScale,MOTION_FEATURES,resolveReducedMotion,assertMotion,STATUS_ENCODINGS,encodeStatus};
}
export const {validateLabel,createFocusOrder,TEXT_SCALE_STEPS,resolveTextScale,MOTION_FEATURES,resolveReducedMotion,assertMotion,STATUS_ENCODINGS,encodeStatus}=createAccessibilityModel();