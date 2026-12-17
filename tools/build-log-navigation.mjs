/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Structured build-log capture and navigation (BLD-022).
// Captures bounded structured build events (JSONL), indexes them, and provides a
// navigation surface: event indices, severity filtering and jump-to-error.
// Bounded and purely observational: nothing here evaluates or claims build
// success, and acceptance always stays NOT RUN.
import {createHash} from 'node:crypto';

const SEVERITIES=Object.freeze(['info','warning','error','note']);
const MAX_EVENTS=10_000,MAX_MESSAGE=4096,MAX_BYTES=8*1024*1024;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);

function normalize(raw,index){
 if(raw===null||typeof raw!=='object'||Array.isArray(raw))throw Error(`Event ${index} is not an object`);
 if(!SEVERITIES.includes(raw.severity))throw Error(`Event ${index} has unknown severity ${JSON.stringify(raw.severity)}`);
 if(typeof raw.message!=='string'||!raw.message.length||raw.message.length>MAX_MESSAGE)throw Error(`Event ${index} message is outside the bounded range`);
 const event={index,severity:raw.severity,message:raw.message};
 if(raw.unit!==undefined){if(!ident(raw.unit))throw Error(`Event ${index} unit is not a valid identifier`);event.unit=raw.unit;}
 if(raw.file!==undefined){if(!ident(raw.file))throw Error(`Event ${index} file is not a valid identifier`);event.file=raw.file;}
 if(raw.line!==undefined){if(!Number.isSafeInteger(raw.line)||raw.line<0)throw Error(`Event ${index} line is not a non-negative integer`);event.line=raw.line;}
 return event;
}

// Capture structured events into an indexed log. Every event keeps its zero-based
// index; the capture digest binds the normalized event sequence.
export function captureBuildLog(events){
 if(!Array.isArray(events)||!events.length||events.length>MAX_EVENTS)throw Error(`Build log capture requires 1..${MAX_EVENTS} events`);
 const captured=events.map(normalize);
 const digestInput=JSON.stringify(captured);
 const counts={info:0,warning:0,error:0,note:0};
 for(const event of captured)counts[event.severity]++;
 return {schema:1,captureSha256:sha(Buffer.from(digestInput,'utf8')),eventCount:captured.length,counts,events:captured,acceptance:'NOT RUN'};
}

// Parse a retained JSONL build log with a bounded byte budget. Malformed lines
// are refused fail-closed with their line number stated.
export function indexBuildLog(text,budget={}){
 if(typeof text!=='string')throw Error('Build log text required');
 const cap=Number.isSafeInteger(budget.maxBytes)&&budget.maxBytes>0?Math.min(budget.maxBytes,MAX_BYTES):MAX_BYTES;
 const bytes=Buffer.byteLength(text,'utf8');
 if(bytes>cap)throw Error('Build log exceeds the bounded byte budget');
 const lines=text.split('\n').filter(line=>line.length);
 if(!lines.length||lines.length>MAX_EVENTS)throw Error(`Build log holds ${lines.length} events; 1..${MAX_EVENTS} admitted`);
 let events;
 try{events=lines.map(line=>JSON.parse(line));}catch{throw Error('Build log contains a malformed JSON line');}
 return captureBuildLog(events);
}

// Severity filtering returns the admitted indices for each requested severity.
export function filterBySeverity(log,severities){
 if(!log||log.schema!==1||!Array.isArray(log.events))throw Error('A captured build log is required');
 if(!Array.isArray(severities)||!severities.length)throw Error('At least one severity is required');
 for(const severity of severities)if(!SEVERITIES.includes(severity))throw Error(`Unknown severity ${JSON.stringify(severity)}`);
 const wanted=new Set(severities);
 return log.events.filter(event=>wanted.has(event.severity)).map(event=>event.index);
}

// Jump-to-error navigation: the first error event at or after `from` (default 0),
// or null when the retained log holds no error at or after that position.
export function jumpToError(log,from=0){
 if(!log||log.schema!==1||!Array.isArray(log.events))throw Error('A captured build log is required');
 if(!Number.isSafeInteger(from)||from<0||from>log.eventCount)throw Error('Jump position is outside the retained log');
 const found=log.events.find(event=>event.index>=from&&event.severity==='error');
 return found?{index:found.index,event:found}:null;
}

// Bounded window around an event index for log viewers.
export function windowAround(log,index,span=20){
 if(!log||log.schema!==1||!Array.isArray(log.events))throw Error('A captured build log is required');
 if(!Number.isSafeInteger(index)||index<0||index>=log.eventCount)throw Error('Window index is outside the retained log');
 if(!Number.isSafeInteger(span)||span<1||span>200)throw Error('Window span must be an integer in 1..200');
 const start=Math.max(0,index-span),end=Math.min(log.eventCount-1,index+span);
 return {start,end,events:log.events.slice(start,end+1)};
}