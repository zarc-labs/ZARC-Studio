/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-026 SystemView interoperability: ingest and parse a documented,
   synthetic "SystemView-style" event stream. Honest boundary: this module
   performs format ingestion and projection only. It does not read SEGGER's
   binary SystemView recording format, does not run SEGGER hardware or tooling
   and makes no conformance or certification claim. SEGGER SystemView is a
   trademark of SEGGER Microcontroller GmbH; the stream format below is a
   ZARC-documented JSONL envelope inspired by public SystemView concepts. */

export const SYSTEMVIEW_LIMITS=Object.freeze({maxStreamChars:2000000,maxLines:4096,maxNameLength:64,maxPriority:31,maxNestingDepth:8});
export const SYSTEMVIEW_STREAM_SCHEMA='zarc.systemview-style-stream/1';
export const SYSTEMVIEW_EVENT_KINDS=Object.freeze(['task-create','task-ready','task-run','task-block','task-exit','irq-enter','irq-exit']);
export const SYSTEMVIEW_BOUNDARY=Object.freeze({
 interoperability:'format-ingestion-and-projection-only',
 seggerBinaryFormat:'NOT READ',
 seggerHardware:'NOT PRESENT',
 certifiedFormatClaim:'NONE',
 statement:'Documented ZARC synthetic JSONL event stream only; no SEGGER conformance, certification or hardware claim.'
});

const fail=message=>{throw new Error('SystemView interop: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const EVENT_KEYS=Object.freeze({
 'task-create':['k','id','name','priority','t'],
 'task-ready':['k','id','t'],
 'task-run':['k','id','t'],
 'task-block':['k','id','t'],
 'task-exit':['k','id','t'],
 'irq-enter':['k','irq','t','context'],
 'irq-exit':['k','irq','t']
});

function closedEvent(line){
 check(plain(line),'Event line is not a JSON object');
 check(typeof line.k==='string'&&Object.hasOwn(EVENT_KEYS,line.k),'Unknown or malformed SystemView-style event kind');
 const keys=EVENT_KEYS[line.k];
 check(Object.keys(line).length===keys.length&&keys.every(key=>Object.hasOwn(line,key)),'Event carries undeclared or missing fields');
 check(uint(line.t),'Event clock must be a nonnegative integer');
 if(line.k==='task-create'){
  check(ident(line.id),'Invalid task id');
  check(typeof line.name==='string'&&line.name.length>0&&line.name.length<=SYSTEMVIEW_LIMITS.maxNameLength&&!/[\x00-\x1f\x7f]/.test(line.name),'Invalid task name');
  check(Number.isSafeInteger(line.priority)&&line.priority>=0&&line.priority<=SYSTEMVIEW_LIMITS.maxPriority,'Invalid task priority');
 }else if(line.k.startsWith('task-'))check(ident(line.id),'Invalid task id');
 else{
  check(ident(line.irq),'Invalid interrupt id');
  if(line.k==='irq-enter')check(line.context==='thread'||line.context==='isr','Invalid interrupt context');
 }
 return line;
}

/* Parse a bounded JSONL stream: one header line declaring schema/origin/
   datasetId/clockDomain, then event lines. Fail-closed on malformed JSON,
   unknown kinds, undeclared fields, backwards clocks, unknown task or
   interrupt references and unbalanced interrupt nesting. */
export function ingestSystemViewStyleStream(text){
 check(typeof text==='string'&&text.length>0&&text.length<=SYSTEMVIEW_LIMITS.maxStreamChars,'Invalid or oversized SystemView-style stream');
 const lines=text.split('\n').filter(line=>line.length>0);
 check(lines.length>=2&&lines.length<=SYSTEMVIEW_LIMITS.maxLines+1,'Invalid stream line population');
 let header;
 try{header=JSON.parse(lines[0]);}catch{fail('Header line is not valid JSON');}
 check(plain(header)&&Object.keys(header).length===4&&['schema','origin','datasetId','clockDomain'].every(k=>Object.hasOwn(header,k)),'Invalid stream header');
 check(header.schema===SYSTEMVIEW_STREAM_SCHEMA,'Unsupported SystemView-style stream schema');
 check(header.origin==='SYNTHETIC','Only synthetic recorded streams are admitted');
 check(ident(header.datasetId)&&ident(header.clockDomain),'Invalid stream identity or clock domain');
 const tasks=new Map(),events=[];
 let lastTimeMs=-1,activeIrqs=[],maxNestingDepth=0;
 for(const [index,line] of lines.slice(1).entries()){
  let parsed;
  try{parsed=JSON.parse(line);}catch{fail('Event line '+index+' is not valid JSON');}
  const event=closedEvent(parsed);
  check(event.t>=lastTimeMs,'Stream clock moved backwards at event '+index);
  lastTimeMs=event.t;
  const sequence=events.length;
  if(event.k==='task-create'){
   check(!tasks.has(event.id),'Task '+event.id+' created twice');
   tasks.set(event.id,{id:event.id,name:event.name,priority:event.priority,state:'created',exited:false});
  }else if(event.k.startsWith('task-')){
   const task=tasks.get(event.id);
   check(task,'Unknown task reference '+event.id+' at event '+index);
   check(!task.exited,'Exited task '+event.id+' referenced at event '+index);
   if(event.k==='task-run')check(task.state!=='blocked','Blocked task '+event.id+' ran without becoming ready');
   task.state={'task-ready':'ready','task-run':'running','task-block':'blocked','task-exit':'exited'}[event.k];
   if(event.k==='task-exit')task.exited=true;
  }else if(event.k==='irq-enter'){
   check(events.length<SYSTEMVIEW_LIMITS.maxLines,'Stream event budget exhausted');
   check(activeIrqs.length<SYSTEMVIEW_LIMITS.maxNestingDepth,'Interrupt nesting depth exceeds the admitted bound');
   const nestingDepth=activeIrqs.length+1;
   maxNestingDepth=Math.max(maxNestingDepth,nestingDepth);
   activeIrqs.push(event.irq);
  }else{
   check(activeIrqs.length>0,'Interrupt exit without a matching entry at event '+index);
   check(activeIrqs.at(-1)===event.irq,'Interrupt exits must be last-in first-out; innermost active source is '+activeIrqs.at(-1));
   activeIrqs.pop();
  }
  events.push(Object.freeze({sequence,timeMs:event.t,kind:event.k,...(event.k.startsWith('task-')?{taskId:event.id}:{irqId:event.irq}),...(event.k==='task-create'?{name:event.name,priority:event.priority}:{}),...(event.k==='irq-enter'?{context:event.context,nestingDepth:activeIrqs.length}:{})}));
 }
 check(activeIrqs.length===0,'Stream ends with '+activeIrqs.length+' unclosed interrupt entr'+(activeIrqs.length===1?'y':'ies'));
 const eventsByKind=Object.fromEntries(SYSTEMVIEW_EVENT_KINDS.map(kind=>[kind,events.filter(e=>e.kind===kind).length]));
 return Object.freeze({
  schema:'zarc-studio.systemview-ingest/1',origin:'SYNTHETIC',informationClass:'RECORDED_SIMULATION',
  datasetId:header.datasetId,clockDomain:header.clockDomain,
  boundary:Object.freeze({...SYSTEMVIEW_BOUNDARY}),
  events:events.map(e=>Object.freeze({...e})),
  tasks:[...tasks.values()].map(t=>Object.freeze({id:t.id,name:t.name,priority:t.priority})),
  stats:Object.freeze({eventCount:events.length,taskCount:tasks.size,eventsByKind:Object.freeze(eventsByKind),maxNestingDepth,finalTimeMs:lastTimeMs}),
  acceptance:'NOT RUN',
  interpretation:'FORMAT_INGESTION_AND_PROJECTION_ONLY',
  note:'Documented synthetic event stream ingestion; no SEGGER format, hardware or certification claim.'
 });
}

/* Thread-timeline projection: derive per-task state segments from the
   ingested stream with explicit derivation rules. A task-run opens a RUNNING
   segment; task-block opens BLOCKED; task-ready opens READY; a run of another
   task implicitly closes the previous RUNNING segment (preemption), and
   task-exit closes the task's segment. The last open segment stays open
   (endMs null) rather than inventing an end. */
export function systemViewThreadTimeline(ingest){
 check(plain(ingest)&&ingest.schema==='zarc-studio.systemview-ingest/1','Invalid SystemView ingest result');
 const byId=new Map(ingest.tasks.map(t=>[t.id,t]));
 const segments=[],open=new Map();
 const close=(taskId,timeMs)=>{if(open.has(taskId)){open.get(taskId).endMs=timeMs;open.delete(taskId);}};
 const start=(taskId,state,timeMs)=>{
  for(const id of [...open.keys()])close(id,timeMs);
  const segment={taskId,state,startMs:timeMs,endMs:null};
  segments.push(segment);open.set(taskId,segment);
 };
 for(const event of ingest.events){
  if(event.kind==='task-run')start(event.taskId,'RUNNING',event.timeMs);
  else if(event.kind==='task-block')start(event.taskId,'BLOCKED',event.timeMs);
  else if(event.kind==='task-ready')start(event.taskId,'READY',event.timeMs);
  else if(event.kind==='task-exit')close(event.taskId,event.timeMs);
 }
 return Object.freeze({
  schema:'zarc-studio.thread-timeline/1',origin:'SYNTHETIC',clockDomain:ingest.clockDomain,
  tasks:ingest.tasks.map(t=>Object.freeze({...t})),
  segments:segments.map(s=>Object.freeze({...s})),
  derivation:'task-run opens RUNNING; task-block opens BLOCKED; task-ready opens READY; another task-run closes the prior RUNNING segment; task-exit closes the task',
  acceptance:'NOT RUN'
 });
}

/* Interrupt projection: map ingested irq-enter/irq-exit pairs into the
   normalized interrupt-surface event class used by the interrupt views. */
export function systemViewInterruptSurface(ingest){
 check(plain(ingest)&&ingest.schema==='zarc-studio.systemview-ingest/1','Invalid SystemView ingest result');
 const irqs=[...new Set(ingest.events.filter(e=>e.kind==='irq-enter').map(e=>e.irqId))];
 const sources=irqs.map(id=>Object.freeze({id,kind:'external',priority:0}));
 const surfaceEvents=[];
 let sequence=0,lastTimeMs=-1;
 const depth=new Map();
 for(const event of ingest.events){
  if(event.kind!=='irq-enter'&&event.kind!=='irq-exit')continue;
  check(event.timeMs>=lastTimeMs,'Projected interrupt clock moved backwards');
  lastTimeMs=event.timeMs;
  if(event.kind==='irq-enter'){
   depth.set(event.irqId,(depth.get(event.irqId)??0)+1);
   surfaceEvents.push(Object.freeze({sequence:sequence++,kind:'enter',sourceId:event.irqId,timeMs:event.timeMs,assertionMs:null,latencyMs:null,context:event.context,nestingDepth:depth.get(event.irqId)}));
  }else{
   check((depth.get(event.irqId)??0)>0,'Projected interrupt exit without a matching entry');
   depth.set(event.irqId,depth.get(event.irqId)-1);
   surfaceEvents.push(Object.freeze({sequence:sequence++,kind:'exit',sourceId:event.irqId,timeMs:event.timeMs,assertionMs:null,latencyMs:null,context:null,nestingDepth:depth.get(event.irqId)+1}));
  }
 }
 const perSource=irqs.map(id=>{
  const enters=surfaceEvents.filter(e=>e.kind==='enter'&&e.sourceId===id);
  const exits=surfaceEvents.filter(e=>e.kind==='exit'&&e.sourceId===id);
  return Object.freeze({sourceId:id,kind:'external',priority:0,enterCount:enters.length,exitCount:exits.length,
   minLatencyMs:null,maxLatencyMs:null,meanLatencyMs:null,latencySamples:0,
   meanMethod:'no admitted assertion clock in the stream; latency is not observable'});
 });
 return Object.freeze({
  schema:'zarc-studio.interrupt-surface/1',origin:'VIRTUAL',informationClass:'RECORDED_SIMULATION',
  classes:Object.freeze(['virtual-interrupt-observation','distinct-from-fault-injection','projected-from-systemview-style-stream']),
  sources,
  events:surfaceEvents,
  stats:Object.freeze({eventCount:surfaceEvents.length,maxNestingDepth:ingest.stats.maxNestingDepth,perSource:Object.freeze(perSource)}),
  distinction:'Projected virtual interrupt observation; deliberately distinct from the diagnostic fault-injection kinds',
  acceptance:'NOT RUN',
  interpretation:'VIRTUAL_INTERRUPT_SURFACE_NOT_HARDWARE',
  note:'Interrupt structure projected from a synthetic stream; no assertion clock exists in the stream, so no latency is claimed. Source kinds are a declared default (external); the stream does not declare source kinds.'
 });
}