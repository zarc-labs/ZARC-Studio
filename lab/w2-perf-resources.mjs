// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE (§46 performance engineering): bounded GPU resource budgeting, cell visibility
// solving, generalized instancing planning, texture-streaming planning and a browser-runtime
// GPU usage probe for the admitted Babylon.js 7.54.3 build.
//
// HONESTY RULES ENFORCED HERE:
//  * every memory figure is a SIMULATED REFERENCE MODEL over declared inputs — never a hardware
//    measurement and never a hardware qualification (hardwareGpuQualification stays NOT ASSERTED);
//  * the visibility solver is a declared-geometry segment estimate, never a hardware occlusion
//    query result;
//  * the GPU usage probe collects counters only where a real browser GL context exposes them;
//    headless runs report unavailability and nothing is invented.

import {instanceBatches,estimateOcclusion} from './w3-perf-scene.mjs';
import {createStreamWindow} from './w3-perf-stream.mjs';

export {instanceBatches,estimateOcclusion};

const finite=(name,value,min,max)=>{
 if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid '+name);
 return value;};
const vec3=(name,value)=>{
 if(!Array.isArray(value)||value.length!==3||!value.every(n=>Number.isFinite(n)))throw Error('Invalid '+name);
 return Object.freeze([...value]);};
const aabb=(name,box)=>{
 if(!box||typeof box!=='object')throw Error('Invalid '+name);
 const min=vec3(name+' min',box.min),max=vec3(name+' max',box.max);
 if(min.some((v,i)=>v>max[i]))throw Error('Invalid '+name+' extents');
 return Object.freeze({min,max});};

// ---------------------------------------------------------------------------
// S46-02: GPU memory budget + resource-release policy (simulated reference model)
// ---------------------------------------------------------------------------

// Bytes-per-texel assumptions for the reference model (authored constants, clearly labelled).
export const GPU_BUDGET_MODEL=Object.freeze({
 rgba8BytesPerTexel:4,rgba16FloatBytesPerTexel:8,rgbaFloatBytesPerTexel:16,
 depthBytesPerTexel:4,shadowMapOverheadBytes:65536,geometryBytesPerVertex:48,
 model:'SIMULATED REFERENCE MODEL — authored per-resource byte estimates over declared counts; '
  +'never a hardware measurement, never a hardware qualification'});

// Estimate the GPU memory footprint of declared renderer resources and check it against a
// budget. Pure arithmetic over declared inputs; the label travels with the result.
export function estimateGpuMemoryBudget({textures=[],renderTargets=[],cascadeMaps=[],geometryVertices=0,
 budgetBytes=256*1024*1024}={}){
 if(!Array.isArray(textures)||!Array.isArray(renderTargets)||!Array.isArray(cascadeMaps))throw Error('Invalid resource lists');
 finite('budget bytes',budgetBytes,1024*1024,16*1024*1024*1024);
 finite('geometry vertices',geometryVertices,0,50_000_000);
 const texelBytes=t=>{
  const format=t?.format??'rgba8';
  if(format==='rgba8')return GPU_BUDGET_MODEL.rgba8BytesPerTexel;
  if(format==='rgba16float')return GPU_BUDGET_MODEL.rgba16FloatBytesPerTexel;
  if(format==='rgbafloat')return GPU_BUDGET_MODEL.rgbaFloatBytesPerTexel;
  throw Error('Unknown texture format: '+String(format));};
 let textureBytes=0;
 for(const texture of textures){
  finite('texture width',texture.width,1,16384);
  finite('texture height',texture.height,1,16384);
  const mipFactor=texture.mipmaps===false?1:4/3;
  textureBytes+=Math.ceil(texture.width*texture.height*texelBytes(texture)*mipFactor);}
 let renderTargetBytes=0;
 for(const target of renderTargets){
  finite('render target width',target.width,1,16384);
  finite('render target height',target.height,1,16384);
  renderTargetBytes+=Math.ceil(target.width*target.height*GPU_BUDGET_MODEL.depthBytesPerTexel);}
 const cascadeBytes=cascadeMaps.reduce((a,m)=>{
  finite('cascade map size',m.size,256,4096);
  return a+GPU_BUDGET_MODEL.shadowMapOverheadBytes+m.size*m.size*GPU_BUDGET_MODEL.rgba8BytesPerTexel;},0);
 const geometryBytes=geometryVertices*GPU_BUDGET_MODEL.geometryBytesPerVertex;
 const estimatedBytes=textureBytes+renderTargetBytes+cascadeBytes+geometryBytes;
 return Object.freeze({estimatedBytes,textureBytes,renderTargetBytes,cascadeBytes,geometryBytes,
  budgetBytes,withinBudget:estimatedBytes<=budgetBytes,headroomBytes:budgetBytes-estimatedBytes,
  model:GPU_BUDGET_MODEL.model,hardwareGpuQualification:'NOT ASSERTED'});
}

// Resource-release policy: a deterministic disposal order (post-processes -> render targets ->
// cascade rigs -> probes -> textures -> geometry) so release is systematic, not opportunistic.
export const RESOURCE_RELEASE_ORDER=Object.freeze(['post-processes','render-targets','cascade-rigs',
 'reflection-probes','shadows','textures','geometry']);
export function planResourceRelease({present=[]}={}){
 if(!Array.isArray(present))throw Error('Invalid present-resource list');
 const known=present.filter(r=>RESOURCE_RELEASE_ORDER.includes(r));
 const unknown=present.filter(r=>!RESOURCE_RELEASE_ORDER.includes(r));
 if(unknown.length)throw Error('Unknown resource kinds in release plan: '+unknown.join(', '));
 return Object.freeze({order:RESOURCE_RELEASE_ORDER.filter(r=>known.includes(r)),
  note:'deterministic release ordering over declared resources; the renderer disposes in this order'});
}

// ---------------------------------------------------------------------------
// S46-08: cell/portal visibility solver (declared-geometry estimate)
// ---------------------------------------------------------------------------

// Solve which declared cells are visible from an eye point: a cell is visible when no declared
// occluder volume blocks the eye-to-cell-centre segment. Deterministic segment estimates over
// declared geometry — NOT hardware occlusion queries and NOT a full portal solver.
export function solveCellVisibility({eye,cells,occluders=[]}={}){
 const origin=vec3('eye',eye);
 if(!Array.isArray(cells)||!cells.length)throw Error('Invalid cell list');
 if(!Array.isArray(occluders))throw Error('Invalid occluder list');
 const results=[];
 for(const cell of cells){
  if(!cell||typeof cell!=='object'||typeof cell.id!=='string'||!cell.id.length)throw Error('Invalid cell');
  const centre=aabb('cell '+cell.id,cell).min.map((v,i)=>(v+aabb('cell '+cell.id,cell).max[i])/2);
  const occlusion=estimateOcclusion({eye:origin,target:centre,occluders});
  results.push(Object.freeze({id:cell.id,visible:!occlusion.occluded,occludedBy:occlusion.occludedBy,
   basis:'declared-occluder segment estimate; not a hardware occlusion query'}));
 }
 return Object.freeze({results,visibleCount:results.filter(r=>r.visible).length,total:results.length,
  basis:'cell-centre segment visibility estimate over declared occluders'});
}

// ---------------------------------------------------------------------------
// S46-11: generalized instancing plan over geometry-keyed batches
// ---------------------------------------------------------------------------

// Turn w3-perf-scene instanceBatches output into a thin-instance draw plan gated on real caps.
// caps.instancedArrays !== true -> the plan refuses GPU instancing and keeps merge batching.
export function planInstancingBatches({batches,caps={},maxInstancesPerBatch=4096}={}){
 if(!Array.isArray(batches))throw Error('Invalid batch list');
 finite('max instances per batch',maxInstancesPerBatch,1,65536);
 const instanced=caps?.instancedArrays===true;
 const plans=batches.map(batch=>{
  if(!batch||!Array.isArray(batch.instanceIds))throw Error('Invalid instancing batch');
  const count=batch.instanceIds.length;
  if(count<2)return Object.freeze({geometryKey:batch.geometryKey,count,mode:'single',
   reason:'a single instance does not benefit from instancing'});
  if(!instanced)return Object.freeze({geometryKey:batch.geometryKey,count,mode:'merge',
   reason:'engine caps report no instanced-arrays support; merge batching retained'});
  if(count>maxInstancesPerBatch)return Object.freeze({geometryKey:batch.geometryKey,count,mode:'split',
   reason:'batch exceeds the per-batch instance cap and must be split by the caller'});
  return Object.freeze({geometryKey:batch.geometryKey,count,mode:'thin-instance',instanceIds:[...batch.instanceIds]});});
 return Object.freeze({plans,instanced,
  note:'thin-instance mode requires a real engine caps probe (instancedArrays===true); '
   +'headless runs never report thin-instance as operational without that probe'});
}

// ---------------------------------------------------------------------------
// S46-12: texture-streaming plan over the bounded LRU stream window
// ---------------------------------------------------------------------------

// Plan a streaming budget over declared textures: capacity is derived from the byte budget and
// the largest declared texture footprint; access follows the declared access order through the
// W3 stream window (load-on-miss, bounded residency, eviction accounting).
export function planTextureStreaming({textures,accessOrder,budgetBytes=64*1024*1024}={}){
 if(!Array.isArray(textures)||!textures.length)throw Error('Invalid texture list');
 if(!Array.isArray(accessOrder)||!accessOrder.length)throw Error('Invalid access order');
 finite('budget bytes',budgetBytes,1024,1024*1024*1024);
 const footprints=new Map();
 for(const texture of textures){
  finite('texture width',texture.width,1,16384);
  finite('texture height',texture.height,1,16384);
  if(typeof texture.id!=='string'||!texture.id.length)throw Error('Invalid texture id');
  footprints.set(texture.id,Math.ceil(texture.width*texture.height*GPU_BUDGET_MODEL.rgba8BytesPerTexel));}
 for(const id of accessOrder)if(!footprints.has(id))throw Error('Access order references unknown texture: '+id);
 const largest=Math.max(...footprints.values());
 const capacity=Math.max(1,Math.min(accessOrder.length,Math.floor(budgetBytes/largest)));
 const loaded=new Set();
 const window=createStreamWindow({capacity,load:id=>{
  if(!footprints.has(id))throw Error('Unknown texture: '+id);
  loaded.add(id);
  return {id,bytes:footprints.get(id)};}});
 for(const id of accessOrder)window.touch(id);
 return Object.freeze({capacity,budgetBytes,footprints:Object.freeze(Object.fromEntries(footprints)),
  stats:window.stats(),loaded:[...loaded].sort(),
  note:'bounded LRU streaming model over declared textures; the browser renderer may schedule real '
   +'async uploads against this plan but this module never claims upload streaming itself'});
}

// ---------------------------------------------------------------------------
// S46-22: browser-runtime GPU usage probe (bounded, honest)
// ---------------------------------------------------------------------------

// Sample-backed utilisation arithmetic (S46-22 completion): turns collected
// timer-query samples into a busy ratio against a DECLARED frame budget. With
// zero samples the ratio stays null — a number is never invented without
// samples, and a ratio is a planning figure, never a hardware measurement.
export function sampledUtilisation({samples,frameBudgetNs=16_666_667}={}){
 if(!Array.isArray(samples)||samples.length>64||samples.some(s=>!Number.isFinite(s)||s<0)){
  throw new TypeError('Invalid timer sample set (finite non-negative nanoseconds, at most 64 samples)');}
 if(!Number.isSafeInteger(frameBudgetNs)||frameBudgetNs<=0){
  throw new TypeError('Invalid frame budget (positive integer nanoseconds)');}
 const meanNs=samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:null;
 return Object.freeze({
  sampleCount:samples.length,
  meanNs,
  maxNs:samples.length?Math.max(...samples):null,
  frameBudgetNs,
  utilisationRatio:samples.length?Math.min(1,Math.max(0,meanNs/frameBudgetNs)):null,
  basis:samples.length
   ?'sample-backed mean timer-query duration over a declared frame budget; a planning ratio, not a hardware measurement'
   :'no samples collected; utilisation stays null and is never invented',
  hardwareGpuQualification:'NOT ASSERTED'});
}

// Collect GPU capability + usage counters ONLY where a real browser GL context exposes them.
// Priority: WEBGL_timer_query extensions (disjoint timer query webgl2 / webgl) when the context
// supports them; otherwise engine instrumentation counters when a Babylon engine is supplied.
// Headless (no GL context) reports unavailability — nothing is invented, no qualification.
export function createGpuUsageProbe({gl=null,engine=null}={}){
 const extensions=()=>{
  try{return gl?.getSupportedExtensions?.()??null;}catch{return null;}};
 const list=extensions();
 const timerQuery=list?.includes('EXT_disjoint_timer_query_webgl2')?'EXT_disjoint_timer_query_webgl2'
  :list?.includes('EXT_disjoint_timer_query')?'EXT_disjoint_timer_query':null;
 if(!gl&&!engine)return Object.freeze({available:false,mode:'none',
  reason:'no GL context and no engine supplied (headless probe); GPU usage is never invented',
  hardwareGpuQualification:'NOT ASSERTED',summary:()=>Object.freeze({available:false,mode:'none'})});
 if(timerQuery&&gl){
  let active=null,results=[];
  return Object.freeze({available:true,mode:timerQuery,
   beginFrame(){if(active)return;try{
    const query=gl.createQuery?.();
    if(!query)return;
    // TIME_ELAPSED (0x8376) is the beginQuery/endQuery target for both timer-query extensions.
    gl.beginQuery?.(0x8376 /* TIME_ELAPSED */,query);
    active=query;}catch{active=null;}},
   endFrame(){if(!active)return;try{gl.endQuery?.(0x8376 /* TIME_ELAPSED */);}catch{}},
   poll(){if(!active)return Object.freeze({available:true,mode:timerQuery,pending:true,samples:[]});
    // EXT_disjoint_timer_query[_webgl2] spec constants: QUERY_RESULT_AVAILABLE=0x8767,
    // QUERY_RESULT=0x8766. (0x8376 is TIME_ELAPSED, not a result enum.)
    try{const available=gl.getQueryParameter?.(active,0x8767 /* QUERY_RESULT_AVAILABLE */);
     if(!available)return Object.freeze({available:true,mode:timerQuery,pending:true,samples:[]});
     const elapsed=gl.getQueryParameter?.(active,0x8766 /* QUERY_RESULT */);
     gl.deleteQuery?.(active);active=null;
     if(Number.isFinite(elapsed)){results=[...results,elapsed].slice(-64);
      return Object.freeze({available:true,mode:timerQuery,pending:false,sampleNs:elapsed,samples:[...results]});}
    }catch{
     // A failed result query (e.g. INVALID_ENUM) must not strand the query: drop it so
     // beginFrame can arm a fresh one instead of permanently no-opping and leaking.
     try{gl.deleteQuery?.(active);}catch{}active=null;}
    return Object.freeze({available:true,mode:timerQuery,pending:true,samples:[...results]});},
   summary(){return Object.freeze({available:true,mode:timerQuery,sampleCount:results.length,
    meanNs:results.length?results.reduce((a,b)=>a+b,0)/results.length:null,
    utilisation:sampledUtilisation({samples:[...results]}),
    hardwareGpuQualification:'NOT ASSERTED'});},
   note:'browser GPU timer-query counters where the runtime exposes them; host-measured in this '
    +'environment, never a hardware qualification'});
 }
 if(engine&&typeof engine.getFps==='function'){
  return Object.freeze({available:true,mode:'engine-instrumentation',
   summary(){return Object.freeze({available:true,mode:'engine-instrumentation',fps:engine.getFps?.()??null,
    drawCalls:engine._drawCalls?.current??null,hardwareGpuQualification:'NOT ASSERTED',
    note:'engine frame counters only; the admitted build exposes no GPU utilization counters'})},
   note:'Babylon engine instrumentation counters; the admitted UMD build exposes no GPU utilization '
    +'counters, so this reports frame/draw counters only'});
 }
 return Object.freeze({available:false,mode:'none',
  reason:'the GL context exposes no disjoint timer-query extension and no engine instrumentation '
   +'is available; GPU usage is never invented',hardwareGpuQualification:'NOT ASSERTED',
  summary:()=>Object.freeze({available:false,mode:'none'})});
}
