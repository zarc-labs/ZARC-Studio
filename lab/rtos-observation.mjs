/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {createExecutionIdentity} from '../core/contracts.mjs';
/* DBG-019 RTOS task awareness: a bounded, deterministic virtual RTOS task
   model over caller-declared ticks. Fixed-priority preemptive scheduling with
   an explicit, documented tie-break; every state change is an observation with
   a stated reason. No host processes, no real RTOS kernel, no physical timing
   claim, and no scheduler authority: the environment declares what is ready
   and what is blocked, and this module only models the resulting transitions. */

export const RTOS_LIMITS=Object.freeze({maxTasks:32,maxPriority:31,maxTicks:2048,maxNameLength:64,maxReasonLength:200,maxObservedEvents:8192});
export const RTOS_STATES=Object.freeze(['DORMANT','READY','RUNNING','BLOCKED']);
export const RTOS_TRANSITION_REASONS=Object.freeze(['initial','scheduled','preempted','yielded','blocked','unblocked']);

const fail=message=>{throw new Error('RTOS observation: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const taskKeys=Object.freeze(['id','name','priority']);
const tickKeys=Object.freeze(['timeMs','ready','blocked']);

function validateTasks(tasks){
 check(Array.isArray(tasks)&&tasks.length>=1&&tasks.length<=RTOS_LIMITS.maxTasks,'Invalid task population (1 to '+RTOS_LIMITS.maxTasks+' tasks)');
 const byId=new Map();
 for(const task of tasks){
  check(exact(task,taskKeys),'Invalid task declaration; expected closed id/name/priority fields');
  check(ident(task.id),'Invalid task id');
  check(typeof task.name==='string'&&task.name.length>0&&task.name.length<=RTOS_LIMITS.maxNameLength&&!/[\x00-\x1f\x7f]/.test(task.name),'Invalid task name');
  check(Number.isSafeInteger(task.priority)&&task.priority>=0&&task.priority<=RTOS_LIMITS.maxPriority,'Invalid task priority');
  check(!byId.has(task.id),'Duplicate task id '+task.id);
  byId.set(task.id,task);
 }
 return byId;
}

function validateTicks(ticks,byId){
 check(Array.isArray(ticks)&&ticks.length>=1&&ticks.length<=RTOS_LIMITS.maxTicks,'Invalid tick population (1 to '+RTOS_LIMITS.maxTicks+' ticks)');
 let previous=-1;
 return ticks.map(tick=>{
  check(exact(tick,tickKeys),'Invalid tick; expected closed timeMs/ready/blocked fields');
  check(uint(tick.timeMs)&&tick.timeMs>previous,'Tick clock must advance and stay within uint32');
  previous=tick.timeMs;
  for(const field of ['ready','blocked']){
   check(Array.isArray(tick[field])&&tick[field].length<=byId.size,'Invalid '+field+' list');
   check(new Set(tick[field]).size===tick[field].length,'Duplicate task in '+field+' list');
   for(const id of tick[field])check(byId.has(id),'Unknown task id '+id+' in '+field+' list');
  }
  for(const id of tick.ready)check(!tick.blocked.includes(id),'Task '+id+' cannot be ready and blocked in the same tick');
  return {timeMs:tick.timeMs,ready:tick.ready.slice(),blocked:tick.blocked.slice()};
 });
}

/* Deterministic fixed-priority scheduler: the highest priority (lowest number)
   ready task runs; ties break on the lexicographically smallest task id. At
   most one task transitions into RUNNING per tick. Every transition names its
   reason; nothing is inferred beyond the declared environment. */
export function runVirtualSchedule({tasks,ticks,clockDomain='virtual-rtos'}={}){
 check(typeof clockDomain==='string'&&ident(clockDomain),'Invalid clock domain');
 const byId=validateTasks(tasks),admitted=validateTicks(ticks,byId);
 const state=new Map([...byId.keys()].map(id=>[id,'DORMANT']));
 const observations=[],segments=new Map([...byId.keys()].map(id=>[id,[]]));
 let sequence=0;
 const open=new Map();
 const close=(taskId,timeMs)=>{
  if(open.has(taskId)){const entry=open.get(taskId);entry.endMs=timeMs;open.delete(taskId);}
 };
 const transition=(taskId,timeMs,to,reason)=>{
  const from=state.get(taskId);
  close(taskId,timeMs);
  state.set(taskId,to);
  const segment={taskId,state:to,startMs:timeMs,endMs:null};
  segments.get(taskId).push(segment);
  open.set(taskId,segment);
  observations.push(Object.freeze({sequence:sequence++,timeMs,taskId,from,to,reason}));
 };
 for(const tick of admitted){
  for(const id of tick.blocked){
   const current=state.get(id);
   if(current!=='BLOCKED')transition(id,tick.timeMs,'BLOCKED','blocked');
  }
  for(const id of tick.ready){
   const current=state.get(id);
   if(current==='DORMANT')transition(id,tick.timeMs,'READY','initial');
   else if(current==='BLOCKED')transition(id,tick.timeMs,'READY','unblocked');
  }
  // The runner is the highest-priority (lowest number) ready task; the
  // currently running task continues only while it stays ready and no
  // higher-priority task is ready. Ties break on the lexicographic id.
  let runner=null;
  for(const id of [...byId.keys()].sort()){
   const current=state.get(id);
   const eligible=current==='READY'||(current==='RUNNING'&&tick.ready.includes(id));
   if(!eligible)continue;
   if(runner===null||byId.get(id).priority<byId.get(runner).priority)runner=id;
  }
  for(const id of [...open.keys()]){
   if(id===runner||state.get(id)!=='RUNNING')continue;
   transition(id,tick.timeMs,'READY',tick.ready.includes(id)?'preempted':'yielded');
  }
  if(runner!==null&&state.get(runner)!=='RUNNING'){
   transition(runner,tick.timeMs,'RUNNING',state.get(runner)==='DORMANT'?'initial':'scheduled');
  }
 }
 const finalTime=admitted.at(-1).timeMs;
 const transitionsByReason=Object.fromEntries(RTOS_TRANSITION_REASONS.map(reason=>[reason,observations.filter(o=>o.reason===reason).length]));
 const perTask=[...byId.keys()].map(id=>{
  const slices=observations.filter(o=>o.taskId===id&&o.to==='RUNNING').length;
  return Object.freeze({taskId:id,name:byId.get(id).name,priority:byId.get(id).priority,slices,shareOfTicks:slices/admitted.length});
 });
 return Object.freeze({
  schema:'zarc-studio.rtos-task-observations/1',origin:'VIRTUAL',informationClass:'SIMULATED',clockDomain,
  tasks:[...byId.values()].map(t=>Object.freeze({id:t.id,name:t.name,priority:t.priority})),
  observations:observations.map(o=>Object.freeze({...o})),
  segments:[...segments.entries()].flatMap(([taskId,list])=>list.map(s=>Object.freeze({taskId,...s}))),
  summary:Object.freeze({tickCount:admitted.length,firstTimeMs:admitted[0].timeMs,lastTimeMs:finalTime,contextSwitches:observations.filter(o=>o.to==='RUNNING').length,transitionsByReason:Object.freeze(transitionsByReason),perTask:Object.freeze(perTask)}),
  acceptance:'NOT RUN',
  interpretation:'VIRTUAL_FIXED_PRIORITY_SCHEDULING_MODEL',
  note:'Deterministic virtual scheduling model over caller-declared ticks; no real RTOS kernel, no physical timing claim and no scheduler authority.'
 });
}

export function validateRtosObservations(record){
 check(exact(record,['schema','origin','informationClass','clockDomain','tasks','observations','segments','summary','acceptance','interpretation','note']),'Invalid RTOS observation record');
 check(record.schema==='zarc-studio.rtos-task-observations/1'&&record.origin==='VIRTUAL'&&record.informationClass==='SIMULATED'&&record.acceptance==='NOT RUN','Only virtual simulated RTOS observations are admitted');
 check(ident(record.clockDomain),'Invalid clock domain');
 check(Array.isArray(record.tasks)&&record.tasks.length>=1&&record.tasks.length<=RTOS_LIMITS.maxTasks,'Invalid task population');
 validateTasks(record.tasks.map(t=>({id:t.id,name:t.name,priority:t.priority})));
 check(Array.isArray(record.observations)&&record.observations.length<=RTOS_LIMITS.maxObservedEvents,'Invalid observation population');
 for(const [index,o] of record.observations.entries()){
  check(exact(o,['sequence','timeMs','taskId','from','to','reason']),'Invalid RTOS observation');
  check(o.sequence===index&&uint(o.timeMs)&&ident(o.taskId),'Invalid RTOS observation identity or clock');
  check(RTOS_STATES.includes(o.from)&&RTOS_STATES.includes(o.to)&&RTOS_TRANSITION_REASONS.includes(o.reason),'Invalid RTOS transition');
 }
 check(Array.isArray(record.segments),'Invalid segment inventory');
 for(const s of record.segments){
  check(exact(s,['taskId','state','startMs','endMs']),'Invalid RTOS segment');
  check(RTOS_STATES.includes(s.state)&&uint(s.startMs)&&(s.endMs===null||uint(s.endMs))&&(s.endMs===null||s.endMs>=s.startMs),'Invalid RTOS segment clock');
 }
 check(exact(record.summary,['tickCount','firstTimeMs','lastTimeMs','contextSwitches','transitionsByReason','perTask'])&&uint(record.summary.tickCount)&&uint(record.summary.firstTimeMs)&&uint(record.summary.lastTimeMs)&&uint(record.summary.contextSwitches),'Invalid RTOS summary');
 return JSON.parse(JSON.stringify(record));
}

/* Measurement integration: each scheduling observation becomes an admitted
   lifecycle observed event (kind 'task') for a caller-owned MeasurementSession.
   The caller supplies the execution identity; nothing here invents a session. */
export function rtosObservedEvents(record,{identity,sourceId='virtual-rtos'}={}){
 const admitted=validateRtosObservations(record);
 const id=createExecutionIdentity(identity);
 return admitted.observations.map(o=>Object.freeze({
  version:1,identity:id,sequence:o.sequence,
  timestamp:{clockDomain:admitted.clockDomain,timeMs:o.timeMs},
  type:'lifecycle',
  payload:{schema:'zarc-studio.observed-event/1',kind:'task',sourceId,
   eventId:'task-'+o.taskId+'-'+o.sequence,quality:'valid',sender:null,receiver:null,channel:null,
   label:'Virtual RTOS task '+o.taskId+' '+o.from+' -> '+o.to+' ('+o.reason+')'}
 }));
}