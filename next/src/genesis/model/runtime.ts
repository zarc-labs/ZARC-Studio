// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import { RUNTIMES } from "./genesis";
import type { Contract, SignalSpec } from "../types";

export const SCENARIO_ID = "genesis-nominal-120s/v1";
export const DURATION_MS = 120000;
export const TICK_MS = 100;
export const MAX_EVENTS = 512;
export type RuntimeMode = "stopped" | "running" | "paused";
export type RuntimeAction = "stop" | "start" | "inject-offline" | "recover";
export type RuntimeEvent = { id: number; timeMs: number; node: string; action: RuntimeAction };
export type RuntimeState = { time: number; mode: RuntimeMode; rate: number; replay: boolean; events: RuntimeEvent[] };
export const newRuntime = (): RuntimeState => ({time:0,mode:"stopped",rate:1,replay:false,events:[]});

const knownNodes = new Set(RUNTIMES.map(r=>r.nodeId));
export function nodeState(events: RuntimeEvent[], node: string, timeMs: number) {
 let stopped=false, fault=false;
 for(const e of events){
  if(e.timeMs>timeMs)break;
  if(e.node!==node)continue;
  if(e.action==="stop")stopped=true;
  if(e.action==="start")stopped=false;
  if(e.action==="inject-offline")fault=true;
  if(e.action==="recover")fault=false;
 }
 return {stopped,fault,available:!stopped&&!fault};
}
export function eventSeverity(event: RuntimeEvent): "info"|"warning"|"error" {
 return event.action==="inject-offline"?"error":event.action==="stop"?"warning":"info";
}
export function recordEvent(state: RuntimeState, node: string, action: RuntimeAction): RuntimeState {
 if(state.mode==="stopped"||state.replay)throw Error("Start a live fixture session before changing runtime state");
 if(!knownNodes.has(node))throw Error("Unknown fixture runtime");
 if(state.events.length>=MAX_EVENTS)throw Error("Fixture event limit reached; export trace or start a fresh session");
 const current=nodeState(state.events,node,state.time);
 if((action==="stop"&&current.stopped)||(action==="start"&&!current.stopped)||(action==="inject-offline"&&current.fault)||(action==="recover"&&!current.fault))throw Error("Fixture transition not applicable");
 if(state.events.at(-1)&&state.time<state.events.at(-1)!.timeMs)throw Error("Cannot change a past fixture timeline");
 return {...state,events:[...state.events,{id:state.events.length+1,timeMs:state.time,node,action}]};
}
export function advanceRuntime(state: RuntimeState): RuntimeState {
 if(state.mode!=="running")return state;
 const time=Math.min(DURATION_MS,state.time+TICK_MS);
 return {...state,time,mode:time===DURATION_MS?"paused":"running"};
}
export function stepRuntime(state: RuntimeState): RuntimeState {
 if(state.mode==="running")return state;
 return {...state,time:Math.min(DURATION_MS,state.time+TICK_MS),mode:"paused"};
}
export function seekRuntime(state: RuntimeState, time: number): RuntimeState {
 if(!Number.isFinite(time))throw Error("Invalid fixture cursor");
 return {...state,time:Math.max(0,Math.min(DURATION_MS,Math.round(time/TICK_MS)*TICK_MS)),mode:"paused",replay:true};
}
export function replayRuntime(state: RuntimeState): RuntimeState {
 return {...state,time:0,mode:"running",replay:true};
}

// Half-open availability intervals on the logical clock. Count projected
// publication instants in the interval analytically, not individual messages.
export function publicationProjection(events: RuntimeEvent[], node: string, timeMs: number, periodMs: number){
 if(!Number.isInteger(periodMs)||periodMs<1)throw Error("Invalid signal period");
 let available=true, stopped=false, fault=false, start=0, count=0;
 const countInterval=(end:number)=>Math.max(0,Math.ceil(end/periodMs)-Math.ceil(start/periodMs));
 for(const e of events){
  if(e.timeMs>timeMs)break;
  if(e.node!==node)continue;
  if(e.action==="stop")stopped=true;
  if(e.action==="start")stopped=false;
  if(e.action==="inject-offline")fault=true;
  if(e.action==="recover")fault=false;
  const nextAvailable=!stopped&&!fault;
  if(available&&!nextAvailable)count+=countInterval(e.timeMs);
  if(!available&&nextAvailable)start=e.timeMs;
  available=nextAvailable;
 }
 if(available)count+=countInterval(timeMs+1);
 const lastScheduled=Math.floor(timeMs/periodMs)*periodMs;
 return {count,sampleTime:available&&lastScheduled>=start?lastScheduled:null};
}
export function nominalValue(id:string,t:number):number|string|null{
 const s=t/1000;
 switch(id){
 case "sig-speed":return Math.max(0,62+28*Math.sin(s/9)+6*Math.sin(s/2.3));
 case "sig-brake-p":return Math.max(0,46*Math.sin(s/9+2.2)-8);
 case "sig-pad-t":return Math.round(182+60*Math.sin(s/30)+s*.4);
 case "sig-rdr-range":return 84+40*Math.sin(s/7);
 case "sig-rdr-count":return Math.round(6+3*Math.sin(s/5));
 case "sig-cam-fps":return s%17<.6?27:30;
 case "sig-cam-lane":return .18*Math.sin(s/3.1);
 case "sig-soc":return 78.4-s*.021;
 case "sig-cell-t":return 31+2*Math.sin(s/40)+s*.012;
 case "sig-pack-v":return 742+6*Math.sin(s/4)-s*.05;
 case "sig-chg-i":return 0;
 case "sig-torque":return 120*Math.sin(s/9+.5)+30*Math.sin(s/1.7);
 case "sig-motor-t":return 64+s*.03+1.5*Math.sin(s/11);
 case "sig-hl-l":case "sig-hl-r":return s<30?"LOW":s<75?"HIGH":"LOW";
 case "sig-door":return s<15?"UNLOCKED":"LOCKED";
 case "sig-chg-st":return "LOCKED";
 default:return null;
 }
}
function quality(spec:SignalSpec,value:number|string|null){
 if(value===null)return "Unavailable";
 if(typeof value==="number"&&(spec.type==="enum"||spec.type==="bool"||value<spec.min||value>spec.max))return "Outside declared range/type";
 if(typeof value==="string"&&(spec.type!=="enum"||!spec.enumValues.includes(value)))return "Outside declared range/type";
 return "Synthetic";
}
export function projectSignals(state:RuntimeState,contracts:Contract[],referenceContracts:Contract[]){
 return contracts.flatMap(c=>c.signals.map(s=>{
  const reference=referenceContracts.find(r=>r.id===c.id)?.signals.find(r=>r.id===s.id);
  // A changed semantic declaration must not simply relabel the old formula.
  const formulaMatches=!!reference&&reference.name===s.name&&reference.unit===s.unit&&reference.type===s.type&&c.provider===referenceContracts.find(r=>r.id===c.id)?.provider;
  const projection=state.mode==="stopped"||!formulaMatches?{count:0,sampleTime:null}:publicationProjection(state.events,c.provider,state.time,s.periodMs);
  const value=projection.sampleTime===null?null:nominalValue(s.id,projection.sampleTime);
  return {id:s.id,contract:c.name,provider:c.provider,consumers:c.consumers.join(", "),name:s.name,unit:s.unit,value,quality:quality(s,value),
   age: value===null||projection.sampleTime===null?null:state.time-projection.sampleTime,count:value===null&&!formulaMatches?0:projection.count};
 }));
}
