/* SPDX-License-Identifier: MIT */
// Offline inspection only: this tool never starts a provider or claims live data.
import {openSync, fstatSync, readSync, closeSync} from 'node:fs';
import {resolve, extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TextDecoder} from 'node:util';
import {importMeasurementJSON, importMeasurementCSV, exportMeasurementJSON,
 exportMeasurementCSV, signalKey, signalSeries, eventTimeline, correlate, compareRuns} from '../lab/measurement.mjs';

const MAX_BYTES=16_000_000;
const usage='Usage: node tools/measurement-inspect.mjs <summary|series|timeline|flows|correlate|compare|convert> <record.json|record.csv> [arguments]\n'
 +'  summary\n  series <signal-key>\n  timeline <clock-domain> [communication|task|service|runtime]\n  flows <clock-domain>\n'
 +'  correlate <signal-key> <event-sequence> <window-ms>\n'
 +'  compare <second-record> <signal-key> --aligned\n  convert <json|csv>';
function requireArgs(ok){if(!ok)throw new Error(usage);}
function counter(value){
 if(typeof value!=='string'||!/^(0|[1-9][0-9]*)$/.test(value)||!Number.isSafeInteger(Number(value)))throw new Error('Expected nonnegative safe integer');
 return Number(value);
}
// Read a regular local file, rejecting excessive bytes even if it grows
// between stat and read. Decode UTF-8 strictly; no URL or format inference.
export function readRecording(path){
 const ext=extname(path).toLowerCase();
 if(ext!=='.json'&&ext!=='.csv')throw new Error('Expected .json or .csv recording');
 const fd=openSync(path,'r');
 try{
  const stat=fstatSync(fd);
  if(!stat.isFile()||stat.size>MAX_BYTES)throw new Error('Expected bounded regular recording file');
  const chunks=[];let total=0;
  while(true){
   const b=Buffer.alloc(Math.min(64*1024,MAX_BYTES-total+1));
   const n=readSync(fd,b,0,b.length,null);
   if(n===0)break;
   total+=n;
   if(total>MAX_BYTES)throw new Error('Recording exceeds byte limit');
   chunks.push(b.subarray(0,n));
  }
  const input=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,total));
  return ext==='.json'?importMeasurementJSON(input):importMeasurementCSV(input);
 }finally{closeSync(fd);}
}
function retention(record){
 return {capacity:record.capacity,retained:record.events.length,dropped:record.dropped,
  firstSequence:record.events[0]?.sequence??null,lastSequence:record.events.at(-1)?.sequence??null};
}
export function summarize(record){
 const clocks=new Map(),quality=new Map(),types=new Map();
 for(const event of record.events){
  const {clockDomain,timeMs}=event.timestamp;
  const entry=clocks.get(clockDomain)??{clockDomain,firstTimeMs:timeMs,lastTimeMs:timeMs,count:0};
  entry.lastTimeMs=timeMs;entry.count++;clocks.set(clockDomain,entry);
  const q=event.payload.quality;quality.set(q,(quality.get(q)??0)+1);
  types.set(event.type,(types.get(event.type)??0)+1);
 }
 return {schema:'zarc-studio.measurement-inspection/1',interpretation:'retained recording only; not live execution or physical qualification',
  identity:record.identity,provenance:record.provenance,...retention(record),
  clocks:[...clocks.values()],quality:Object.fromEntries(quality),eventTypes:Object.fromEntries(types),
  catalog:record.catalog.map(definition=>({key:signalKey(definition),definition}))};
}

/* Only explicit, retained communication observations. Direction and source
   identity are never inferred from labels or paired across clock domains. */
export function summarizeFlows(record,clockDomain){
 const rows=eventTimeline(record,clockDomain,{kind:'communication'});
 const groups=new Map();
 for(const {event} of rows){
  const {sourceId,sender,receiver,channel,quality}=event.payload;
  const key=JSON.stringify([sourceId,sender,receiver,channel]);
  let group=groups.get(key);
  if(!group){
   group={sourceId,sender,receiver,channel,observations:0,quality:{},firstSequence:event.sequence,lastSequence:event.sequence,
    firstTimeMs:event.timestamp.timeMs,lastTimeMs:event.timestamp.timeMs,sequences:[]};
   groups.set(key,group);
  }
  group.observations++;
  group.quality[quality]=(group.quality[quality]??0)+1;
  group.lastSequence=event.sequence;
  group.lastTimeMs=event.timestamp.timeMs;
  group.sequences.push(event.sequence);
 }
 return {schema:'zarc-studio.communication-inspection/1',interpretation:'retained observed events only; counts are not packet counts, throughput, latency or network loss',
  identity:record.identity,provenance:record.provenance,clockDomain,
  retention:{...retention(record),droppedSignals:record.droppedSignals},
  observedEvents:rows.length,flows:[...groups.values()]};
}

export function inspect(args,read=readRecording){
 if(args.length===1&&args[0]==='--help')return usage+'\n';
 const [command,path,...rest]=args;
 requireArgs(typeof path==='string'&&['summary','series','timeline','flows','correlate','compare','convert'].includes(command));
 const valid=command==='summary'?rest.length===0:(command==='series'||command==='flows')?rest.length===1:command==='timeline'?rest.length===1||rest.length===2:command==='correlate'?rest.length===3:command==='compare'?rest.length===3&&rest[2]==='--aligned':rest.length===1&&['json','csv'].includes(rest[0]);
 requireArgs(valid);
 const record=read(path);
 let result;
 switch(command){
  case 'summary':result=summarize(record);break;
  case 'flows':result=summarizeFlows(record,rest[0]);break;
  case 'series':result={...signalSeries(record,rest[0]),retention:retention(record)};break;
  case 'timeline':result={identity:record.identity,provenance:record.provenance,dropped:record.dropped,retention:retention(record),clockDomain:rest[0],events:eventTimeline(record,rest[0],{kind:rest[1]??null})};break;
  case 'correlate':result={identity:record.identity,dropped:record.dropped,retention:retention(record),...correlate(record,rest[0],counter(rest[1]),counter(rest[2]))};break;
  case 'compare':{
   const right=read(rest[0]);
   result=compareRuns(record,right,rest[1],{aligned:true});
   result={...result,left:{...result.left,retention:retention(record)},right:{...result.right,retention:retention(right)}};
   break;
  }
  case 'convert':return rest[0]==='json'?exportMeasurementJSON(record)+'\n':exportMeasurementCSV(record);
 }
 return JSON.stringify(result,null,2)+'\n';
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{process.stdout.write(inspect(process.argv.slice(2)));}
 catch(error){process.stderr.write('Measurement inspection failed: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,c=>c==='\n'?'\n':'?')+'\n');process.exitCode=1;}
}
