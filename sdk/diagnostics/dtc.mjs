/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Diagnostic trouble code representation and a bounded virtual DTC memory
// (mission §32). Codes, status bits and occurrence counters are a virtual
// representation for the virtual environment; no standard fault-code meaning
// is claimed. Every record carries an explicit information class.
import {statusMaskToInterpretation,interpretationToStatusMask,STATUS_BITS,INFORMATION_CLASSES} from './session.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const code=value=>typeof value==='string'&&/^(?:[0-9A-F]{6}|[PBC][0-9A-F]{4,5})$/.test(value);
const clock=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const counter=value=>Number.isSafeInteger(value)&&value>=0;

export function validateDtcCode(value){return code(value);}
export function validateFreezeFrame(samples){
 check(Array.isArray(samples)&&samples.length>=1&&samples.length<=16,'Invalid freeze-frame population');
 const names=new Set();
 return Array.from(samples,s=>{
  check(fields(s,['name','value','unit'])&&typeof s.name==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(s.name)&&!names.has(s.name)&&typeof s.value==='number'&&Number.isFinite(s.value)&&Math.abs(s.value)<=1e9&&typeof s.unit==='string'&&s.unit.length>0&&s.unit.length<=40,'Invalid freeze-frame sample');
  names.add(s.name);
  return {name:s.name,value:s.value,unit:s.unit};
 });
}

const COUNTERS=Object.freeze(['testFailedCounter','operationCycleCounter','testFailedSinceClearCounter']);

export function createDtcMemory({informationClass='SIMULATED'}={}){
 check(INFORMATION_CLASSES.includes(informationClass),'Invalid information class');
 const entries=new Map();let previousClock=-1;
 function entryFor(codeValue,label){
  if(!entries.has(codeValue))entries.set(codeValue,{
   code:codeValue,label:label??null,
   statusMask:0,
   occurrences:Object.fromEntries(COUNTERS.map(c=>[c,0])),
   firstSeenTimeMs:null,lastSeenTimeMs:null,
   freezeFrame:null,freezeFrameTimeMs:null,
   history:[]
  });
  return entries.get(codeValue);
 }
 function raise({codeValue,label=null,statusMask=0,freezeFrame=null,timeMs}){
  check(code(codeValue),'Invalid DTC code');
  check(clock(timeMs),'Explicit caller-declared clock time required');
  check(timeMs>=previousClock,'DTC memory clock moved backwards');
  previousClock=timeMs;
  check(Number.isSafeInteger(statusMask)&&statusMask>=0&&statusMask<=0xff,'Invalid status mask');
  check(entries.size<256||entries.has(codeValue),'DTC memory capacity exceeded');
  const entry=entryFor(codeValue,label===null?undefined:label);
  if(label!==null)entry.label=label;
  entry.statusMask|=statusMask|1; // testFailed is always set on a raise
  entry.occurrences.testFailedCounter++;
  // Every raise is a test failure since the last clear; clear() resets this
  // counter, so it never stays vacuously at zero.
  entry.occurrences.testFailedSinceClearCounter++;
  entry.lastSeenTimeMs=timeMs;
  if(entry.firstSeenTimeMs===null)entry.firstSeenTimeMs=timeMs;
  if(freezeFrame!==null&&entry.freezeFrame===null){
   // Freeze frame is captured once, on the first fault occurrence.
   entry.freezeFrame=validateFreezeFrame(freezeFrame);
   entry.freezeFrameTimeMs=timeMs;
  }
  entry.history.push({timeMs,statusMask:entry.statusMask,testFailedCounter:entry.occurrences.testFailedCounter,freezeFrameCaptured:entry.freezeFrame!==null});
  entry.history.length<=64||entry.history.shift();
  return copy({...entry,statusInterpretation:statusMaskToInterpretation(entry.statusMask)});
 }
 function completeOperationCycle(){
  // Deterministic virtual rule: a pending fault that failed this cycle is
  // confirmed; the pending indication is then retired and per-cycle bits
  // reset. No real cycle timing is claimed.
  for(const entry of entries.values()){
   const pending=Boolean(entry.statusMask&(1<<2)),failed=Boolean(entry.statusMask&(1<<1));
   if(pending&&failed){entry.statusMask|=(1<<3);entry.statusMask&=~(1<<2);}
   entry.statusMask&=~((1<<1)|(1<<4));
   entry.occurrences.operationCycleCounter++;
  }
  return copy([...entries.values()].map(entry=>({...entry,statusInterpretation:statusMaskToInterpretation(entry.statusMask)})));
 }
 function clear(){
  const cleared=copy([...entries.values()].map(entry=>({code:entry.code,clearedStatusMask:entry.statusMask,occurrences:copy(entry.occurrences)})));
  for(const entry of entries.values()){
   entry.statusMask&=~((1<<2)|(1<<3)|(1<<6));
   entry.occurrences.testFailedSinceClearCounter=0;
   entry.freezeFrame=null;entry.freezeFrameTimeMs=null;
  }
  return cleared;
 }
 function snapshot(){
  return copy({schema:'zarc-studio.dtc-memory/1',informationClass,
   entries:[...entries.values()].map(entry=>({...entry,statusInterpretation:statusMaskToInterpretation(entry.statusMask)})),
   interpretation:'Virtual DTC memory; occurrence counters and status bits are simulated, not measured',
   acceptance:'NOT RUN'});
 }
 return Object.freeze({raise,completeOperationCycle,clear,snapshot,
  get size(){return entries.size;},
  get(codeValue){return entries.has(codeValue)?copy({...entries.get(codeValue),statusInterpretation:statusMaskToInterpretation(entries.get(codeValue).statusMask)}):null;}});
}

export function statusBitNames(){return copy(STATUS_BITS);}
export {statusMaskToInterpretation,interpretationToStatusMask};