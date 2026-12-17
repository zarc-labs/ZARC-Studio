/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Append-only diagnostic event history and diagnostic logs (mission §32).
// Persistence is delegated to an injected sink so the module stays free of
// Node built-ins and works in browser and tooling contexts alike. Every entry
// carries an explicit information class; entries are never rewritten.
import {INFORMATION_CLASSES} from './session.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const clock=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const boundedText=value=>typeof value==='string'&&value.length>0&&value.length<=500&&!/[\x00-\x1f\x7f]/.test(value);

export const HISTORY_KINDS=Object.freeze(['fault-injected','fault-detected','fault-cleared','recovery-verified','session-event','dtc-event','health-event','custom']);
export const LOG_LEVELS=Object.freeze(['info','warning','error']);

export function validateDiagnosticHistoryEntry(entry){
 check(fields(entry,['schema','sequence','timeMs','kind','informationClass','payload'])&&entry.schema==='zarc-studio.diagnostic-history-entry/1'&&Number.isSafeInteger(entry.sequence)&&entry.sequence>=0&&clock(entry.timeMs)&&HISTORY_KINDS.includes(entry.kind)&&INFORMATION_CLASSES.includes(entry.informationClass)&&plain(entry.payload),'Invalid diagnostic history entry');
 return copy(entry);
}

export function createDiagnosticHistory({historyId,capacity=4096,sink=null}={}){
 check(identifier(historyId),'Invalid history identifier');
 check(Number.isSafeInteger(capacity)&&capacity>=1&&capacity<=100000,'Invalid history capacity');
 check(sink===null||(plain(sink)&&typeof sink.append==='function'),'Invalid history sink');
 const entries=[];let previousClock=-1,appended=0;
 function append({timeMs,kind,informationClass,payload}){
  check(clock(timeMs),'Explicit caller-declared clock time required');
  check(timeMs>=previousClock,'History clock moved backwards');
  previousClock=timeMs;
  check(HISTORY_KINDS.includes(kind),'Unknown history kind');
  check(INFORMATION_CLASSES.includes(informationClass),'Invalid information class');
  check(plain(payload),'Invalid history payload');
  // The sequence is the global append ordinal and survives in-memory capacity
  // trimming: the persisted file is the truth and its lines stay in order.
  const entry={schema:'zarc-studio.diagnostic-history-entry/1',sequence:appended++,timeMs,kind,informationClass,payload:copy(payload)};
  validateDiagnosticHistoryEntry(entry);
  entries.push(entry);
  if(entries.length>capacity)entries.splice(0,entries.length-capacity);
  if(sink)sink.append(entry);
  return copy(entry);
 }
 function page(offset=0,limit=1000){
  check(Number.isSafeInteger(offset)&&offset>=0&&offset<=entries.length&&Number.isSafeInteger(limit)&&limit>=1&&limit<=10000,'Invalid history page');
  return copy({schema:'zarc-studio.diagnostic-history-page/1',historyId,offset,totalEntries:entries.length,entries:entries.slice(offset,offset+limit)});
 }
 function exportAll(){
  return copy({schema:'zarc-studio.diagnostic-history/1',historyId,informationClasses:[...INFORMATION_CLASSES],totalEntries:entries.length,appendOnly:true,entries:copy(entries),interpretation:'Append-only virtual diagnostic history; persistence is delegated to the injected sink',acceptance:'NOT RUN'});
 }
 return Object.freeze({append,page,exportAll,get length(){return entries.length;}});
}

export function createDiagnosticLog({capacity=1024}={}){
 check(Number.isSafeInteger(capacity)&&capacity>=1&&capacity<=10000,'Invalid log capacity');
 const records=[];let previousClock=-1;
 function write({level,message,timeMs,informationClass='SYNTHETIC'}){
  check(LOG_LEVELS.includes(level),'Invalid log level');
  check(boundedText(message),'Invalid log message');
  check(clock(timeMs),'Explicit caller-declared clock time required');
  check(timeMs>=previousClock,'Log clock moved backwards');
  previousClock=timeMs;
  check(INFORMATION_CLASSES.includes(informationClass),'Invalid information class');
  const record={sequence:records.length,level,message,timeMs,informationClass};
  records.push(record);
  if(records.length>capacity)records.shift();
  return copy(record);
 }
 function read({limit=100}={}){
  check(Number.isSafeInteger(limit)&&limit>=1&&limit<=capacity,'Invalid log read limit');
  return copy(records.slice(-limit));
 }
 return Object.freeze({write,read,get length(){return records.length;}});
}

export function importDiagnosticHistory(text){
 check(typeof text==='string'&&text.length<=4000000,'Invalid or oversized history document');
 const doc=JSON.parse(text);
 check(fields(doc,['schema','historyId','informationClasses','totalEntries','appendOnly','entries','interpretation','acceptance'])&&doc.schema==='zarc-studio.diagnostic-history/1'&&identifier(doc.historyId)&&doc.appendOnly===true&&Array.isArray(doc.entries)&&doc.entries.length<=100000,'Invalid diagnostic history document');
 check(doc.entries.every((entry,index)=>{validateDiagnosticHistoryEntry(entry);return entry.sequence===index;}),'Diagnostic history sequence violation');
 check(doc.totalEntries===doc.entries.length,'Diagnostic history count mismatch');
 return copy(doc);
}