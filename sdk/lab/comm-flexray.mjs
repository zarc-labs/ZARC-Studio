/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual FlexRay cluster simulator: static/dynamic segment scheduling, cycle
// accounting and a documented violation-state model. In-process only: no
// sockets, no physical bus access, no hardware claims. Fidelity is documented,
// approximate and deterministic: every frame occupies exactly one declared
// minislot, cycles are whole declared microseconds and violations are counted
// against declared thresholds. This is not FlexRay (ISO 11898-4 / FlexRay
// Protocol Specification) conformance; no global-time synchronization, wake-up,
// startup or rate-correction behaviour is modelled.
import {BASIS,ISOLATION} from './comm-bus.mjs';

const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));

export const FLEXRAY_LIMITS=Object.freeze({maxNodes:14,maxStaticSlots:128,maxMinislots:4096,
 maxPayloadBytes:254,maxDynamicSlotsPerNode:8,maxFrames:4096});
export const FLEXRAY_NODE_STATES=Object.freeze(['active','passive']);
// Documented violation approximation. passiveThreshold mirrors the shape of the
// CAN error-counter model in comm-can.mjs: repeated schedule violations move a
// node to a reduced-bandwidth passive state; transmission from a passive node
// is then refused until an explicit declared recovery. No FlexRay protocol
// mechanism (passive-to-active convergence, listen-only, coldstart) is claimed.
export const FLEXRAY_VIOLATION_MODEL=Object.freeze({passiveThreshold:4,
 kinds:Object.freeze(['static-assignment-mismatch','payload-length','minislot-out-of-range','dynamic-limit','passive-transmission'])});

// Bounded virtual FlexRay cluster. Static slots must be explicitly assigned at
// construction; dynamic transmissions are declared per cycle. Timing uses whole
// microseconds so every instant is an exact integer nanosecond value.
export function createFlexRayCluster({channel,cycleTimeUs,minislotUs,staticSlots,staticSlotPayloadBytes,
 dynamicSlotsPerNode,nodes,staticAssignments=[]}){
 check(txt(channel),'Invalid channel');
 check(Number.isSafeInteger(cycleTimeUs)&&cycleTimeUs>0&&1_000_000%cycleTimeUs===0,'Cycle time must be a positive integer of whole microseconds dividing 1e6');
 check(Number.isSafeInteger(minislotUs)&&minislotUs>0&&cycleTimeUs%minislotUs===0,'Minislot time must divide the cycle time exactly');
 const minislotCount=cycleTimeUs/minislotUs;
 check(minislotCount<=FLEXRAY_LIMITS.maxMinislots,'Minislot budget exceeded');
 check(Number.isSafeInteger(staticSlots)&&staticSlots>=0&&staticSlots<=FLEXRAY_LIMITS.maxStaticSlots&&staticSlots<minislotCount,'Invalid static slot count');
 check(Number.isSafeInteger(staticSlotPayloadBytes)&&staticSlotPayloadBytes>=1&&staticSlotPayloadBytes<=FLEXRAY_LIMITS.maxPayloadBytes,'Invalid static payload length');
 check(Number.isSafeInteger(dynamicSlotsPerNode)&&dynamicSlotsPerNode>=1&&dynamicSlotsPerNode<=FLEXRAY_LIMITS.maxDynamicSlotsPerNode,'Invalid dynamic slot budget per node');
 check(Array.isArray(nodes)&&nodes.length>=2&&nodes.length<=FLEXRAY_LIMITS.maxNodes&&nodes.every(n=>txt(n))&&new Set(nodes).size===nodes.length,'Invalid node population');
 check(Array.isArray(staticAssignments)&&staticAssignments.length<=staticSlots,'Too many static assignments');
 const assignmentByNode=new Map();
 const usedSlots=new Set();
 for(const a of staticAssignments){
  check(a&&txt(a.nodeId)&&nodes.includes(a.nodeId),'Static assignment references an unknown node');
  check(Number.isSafeInteger(a.slot)&&a.slot>=0&&a.slot<staticSlots,'Static slot outside the static segment');
  check(!assignmentByNode.has(a.nodeId),'Node already holds a static slot');
  check(!usedSlots.has(a.slot),'Static slot already assigned');
  assignmentByNode.set(a.nodeId,a.slot);
  usedSlots.add(a.slot);
 }
 const cycleNs=cycleTimeUs*1000,minislotNs=minislotUs*1000;
 const nodeState=new Map(nodes.map(n=>[n,{nodeId:n,state:'active',violationCount:0,passivatedAtCycle:null,recoveredAtCycle:null}]));
 let currentCycle=0;
 const frames=[],violations=[];

 function recordViolation({nodeId,cycle,kind,detail}){
  check(FLEXRAY_VIOLATION_MODEL.kinds.includes(kind),'Unsupported violation kind');
  const state=nodeState.get(nodeId);
  check(state,'Unknown node');
  state.violationCount+=1;
  const event=Object.freeze({schema:'zarc-studio.virtual-flexray-violation/1',interpretation:'simulated FlexRay schedule violation (documented approximation)',
   measurementBasis:BASIS,isolation:ISOLATION,sequence:violations.length,cycle,nodeId,kind,detail,
   violationCount:state.violationCount,passiveThreshold:FLEXRAY_VIOLATION_MODEL.passiveThreshold});
  violations.push(event);
  if(state.state==='active'&&state.violationCount>=FLEXRAY_VIOLATION_MODEL.passiveThreshold){
   state.state='passive';state.passivatedAtCycle=cycle;
  }
  return event;
 }
 function payloadBytes(bytes,expected,label){
  check(Array.isArray(bytes)&&bytes.every(b=>Number.isSafeInteger(b)&&b>=0&&b<=255),label+' invalid payload bytes');
  check(bytes.length===expected,label+' payload length mismatch');
 }
 function emit({cycle,segment,minislot,nodeId,payload}){
  const startNs=cycle*cycleNs+minislot*minislotNs;
  const frame=Object.freeze({schema:'zarc-studio.virtual-flexray-frame/1',interpretation:'simulated FlexRay frame; one declared minislot per frame, no bit-level model',
   measurementBasis:BASIS,isolation:ISOLATION,sequence:frames.length,cycle,segment,nodeId,minislot,
   payload:copy(payload),startNs,endNs:startNs+minislotNs});
  frames.push(frame);
  check(frames.length<=FLEXRAY_LIMITS.maxFrames,'Frame record budget exceeded');
  return frame;
 }
 // Run one complete communication cycle: declared static slots first, then the
 // declared dynamic transmissions. Any invalid declaration refuses the whole
 // cycle (fail-closed); per-node limits and passive states refuse individual
 // transmissions with a recorded violation. Deterministic: identical inputs
 // produce identical frame logs.
 function runCycle({dynamicTransmissions=[]}={}){
  check(Array.isArray(dynamicTransmissions)&&dynamicTransmissions.length<=nodes.length*dynamicSlotsPerNode,'Too many dynamic transmissions');
  const cycle=currentCycle;
  const emitted=[],refused=[];
  const dynamicUsed=new Map(nodes.map(n=>[n,0]));
  // Validate every declaration before emitting anything: a cycle is atomic.
  const seen=new Set();
  for(const t of dynamicTransmissions){
   check(t&&nodes.includes(t.nodeId),'Dynamic transmission references an unknown node');
   check(Number.isSafeInteger(t.minislot)&&t.minislot>=staticSlots&&t.minislot<minislotCount,'Dynamic minislot outside the dynamic segment');
   const key=t.nodeId+':'+t.minislot;
   check(!seen.has(key),'Duplicate dynamic minislot declaration');
   seen.add(key);
  }
  for(let slot=0;slot<staticSlots;slot++){
   const nodeId=[...assignmentByNode.entries()].find(([,s])=>s===slot)?.[0];
   if(nodeId===undefined)continue; // unused static slot: silent, as declared
   const state=nodeState.get(nodeId);
   if(state.state==='passive'){refused.push({segment:'static',nodeId,minislot:slot,reason:'passive-transmission'});recordViolation({nodeId,cycle,kind:'passive-transmission',detail:'static slot '+slot});continue;}
   emitted.push(emit({cycle,segment:'static',minislot:slot,nodeId,payload:new Array(staticSlotPayloadBytes).fill(0)}));
  }
  for(const t of dynamicTransmissions){
   const state=nodeState.get(t.nodeId);
   if(state.state==='passive'){refused.push({segment:'dynamic',nodeId:t.nodeId,minislot:t.minislot,reason:'passive-transmission'});recordViolation({nodeId:t.nodeId,cycle,kind:'passive-transmission',detail:'dynamic minislot '+t.minislot});continue;}
   if(dynamicUsed.get(t.nodeId)>=dynamicSlotsPerNode){
    refused.push({segment:'dynamic',nodeId:t.nodeId,minislot:t.minislot,reason:'dynamic-limit'});
    recordViolation({nodeId:t.nodeId,cycle,kind:'dynamic-limit',detail:'minislot '+t.minislot});
    continue;
   }
   check(Array.isArray(t.bytes)&&t.bytes.length>=1&&t.bytes.length<=FLEXRAY_LIMITS.maxPayloadBytes,'Dynamic payload length outside 1..'+FLEXRAY_LIMITS.maxPayloadBytes);
   payloadBytes(t.bytes,t.bytes.length,'Dynamic');
   dynamicUsed.set(t.nodeId,dynamicUsed.get(t.nodeId)+1);
   emitted.push(emit({cycle,segment:'dynamic',minislot:t.minislot,nodeId:t.nodeId,payload:t.bytes}));
  }
  currentCycle=cycle+1;
  return Object.freeze({schema:'zarc-studio.virtual-flexray-cycle/1',interpretation:'simulated FlexRay communication cycle',measurementBasis:BASIS,isolation:ISOLATION,
   cycle,startNs:cycle*cycleNs,endNs:(cycle+1)*cycleNs,frames:copy(emitted),refused:copy(refused)});
 }
 // A static transmission declared outside its assigned slot is refused and
 // recorded as a violation; it never lands on the bus.
 function transmitStatic({nodeId,slot,bytes}){
  check(nodeState.has(nodeId),'Unknown transmitting node');
  const state=nodeState.get(nodeId);
  check(Number.isSafeInteger(slot)&&slot>=0&&slot<staticSlots,'Static slot outside the static segment');
  const assigned=assignmentByNode.get(nodeId);
  if(assigned===undefined||assigned!==slot){
   recordViolation({nodeId,cycle:currentCycle,kind:'static-assignment-mismatch',detail:'declared slot '+slot+', assigned '+(assigned??'none')});
   throw new TypeError('Static transmission refused: node '+nodeId+' is not assigned to slot '+slot);
  }
  payloadBytes(bytes,staticSlotPayloadBytes,'Static');
  if(state.state==='passive'){
   recordViolation({nodeId,cycle:currentCycle,kind:'passive-transmission',detail:'slot '+slot});
   throw new TypeError('Static transmission refused: node '+nodeId+' is passive');
  }
  return emit({cycle:currentCycle,segment:'static',minislot:slot,nodeId,payload:bytes});
 }
 // Declared recovery approximation (mirrors the CAN fast-error-activation
 // shape): a passive node returns to active with a cleared violation count at a
 // declared cycle at or after passivation.
 function recoverNode({nodeId,atCycle}){
  check(nodeState.has(nodeId),'Unknown node');
  const state=nodeState.get(nodeId);
  check(state.state==='passive','Node '+nodeId+' is not passive');
  check(Number.isSafeInteger(atCycle)&&atCycle>=(state.passivatedAtCycle??0),'Recovery cycle precedes passivation');
  state.state='active';state.violationCount=0;state.recoveredAtCycle=atCycle;
  return Object.freeze({schema:'zarc-studio.virtual-flexray-recovery/1',interpretation:'declared passive-to-active recovery approximation',
   measurementBasis:BASIS,isolation:ISOLATION,nodeId,atCycle});
 }
 return Object.freeze({
  channel,cycleTimeUs,minislotUs,minislotCount,staticSlots,staticSlotPayloadBytes,dynamicSlotsPerNode,nodes:[...nodes],
  runCycle,transmitStatic,recoverNode,
  nodeState:nodeId=>{check(nodeState.has(nodeId),'Unknown node');return copy(nodeState.get(nodeId));},
  frames:()=>copy(frames),
  violations:()=>copy(violations),
  currentCycle:()=>currentCycle,
  summary:()=>Object.freeze({schema:'zarc-studio.virtual-flexray-summary/1',interpretation:'simulated FlexRay cluster summary',measurementBasis:BASIS,isolation:ISOLATION,
   channel,cyclesRun:currentCycle,frameCount:frames.length,violationCount:violations.length,
   passiveNodes:nodes.filter(n=>nodeState.get(n).state==='passive')}),
 });
}