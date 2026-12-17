/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-020 Thread visualization: bounded thread/task visualization data and
   view projections over admitted task-state timelines. Reuses the measurement
   view conventions of lab/instruments.mjs: explicit scope, bounded lanes and
   segments, visible truncation, no interpolation and no invented segments.
   Virtual observation data only; no host thread introspection, no scheduler
   authority and no physical timing claim. */
import {validateRtosObservations} from './rtos-observation.mjs';
import {systemViewThreadTimeline as deriveSystemViewTimeline} from './systemview-interop.mjs';

export const THREAD_VIEW_LIMITS=Object.freeze({maxLanes:16,maxSegments:512,maxPoints:256,maxWindowMs:3600000});
export const THREAD_VIEW_STATES=Object.freeze(['DORMANT','READY','RUNNING','BLOCKED','SUSPENDED','EXITED']);
const VIEW_SCOPE='VIRTUAL_THREAD_TIMELINE';
const fail=message=>{throw new Error('Thread visualization: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const boundedInteger=(value,name,min,max)=>{check(Number.isSafeInteger(value)&&value>=min&&value<=max,'Invalid '+name);return value;};

/* Admitted thread timeline: caller-declared tasks plus explicit state
   segments on one clock domain. Overlapping segments for one task, unknown
   task references and backwards segment clocks are refused. */
export function createThreadTimeline({clockDomain,tasks,segments}={}){
 check(ident(clockDomain),'Invalid clock domain');
 check(Array.isArray(tasks)&&tasks.length>=1&&tasks.length<=THREAD_VIEW_LIMITS.maxLanes,'Invalid task population (1 to '+THREAD_VIEW_LIMITS.maxLanes+' tasks)');
 const byId=new Map();
 for(const task of tasks){
  check(exact(task,['id','name']),'Invalid task declaration; expected closed id/name fields');
  check(ident(task.id),'Invalid task id');
  check(typeof task.name==='string'&&task.name.length>0&&task.name.length<=64&&!/[\x00-\x1f\x7f]/.test(task.name),'Invalid task name');
  check(!byId.has(task.id),'Duplicate task id '+task.id);
  byId.set(task.id,task);
 }
 check(Array.isArray(segments)&&segments.length>=1&&segments.length<=THREAD_VIEW_LIMITS.maxSegments,'Invalid segment population');
 const admitted=segments.map(segment=>{
  check(exact(segment,['taskId','state','startMs','endMs']),'Invalid segment; expected closed taskId/state/startMs/endMs fields');
  check(byId.has(segment.taskId),'Unknown task reference '+String(segment.taskId));
  check(THREAD_VIEW_STATES.includes(segment.state),'Invalid segment state');
  check(uint(segment.startMs)&&(segment.endMs===null||uint(segment.endMs))&&(segment.endMs===null||segment.endMs>=segment.startMs),'Invalid segment clock');
  return Object.freeze({taskId:segment.taskId,state:segment.state,startMs:segment.startMs,endMs:segment.endMs});
 });
 for(const task of byId.keys()){
  const mine=admitted.filter(s=>s.taskId===task).sort((a,b)=>a.startMs-b.startMs);
  for(let i=1;i<mine.length;i++)check(mine[i].startMs>=(mine[i-1].endMs??-1),'Segments of task '+task+' overlap or move backwards');
 }
 return Object.freeze({
  schema:'zarc-studio.thread-timeline/1',origin:'VIRTUAL',informationClass:'SIMULATED',clockDomain,
  tasks:[...byId.values()].map(t=>Object.freeze({...t})),
  segments:admitted,acceptance:'NOT RUN'
 });
}

/* Build a thread timeline from admitted virtual RTOS observations. Open
   segments keep endMs null; DORMANT tasks with no segments stay visible as
   empty lanes rather than being dropped. */
export function rtosThreadTimeline(record){
 const admitted=validateRtosObservations(record);
 return createThreadTimeline({clockDomain:admitted.clockDomain,tasks:admitted.tasks.map(t=>({id:t.id,name:t.name})),segments:admitted.segments});
}

/* Build a thread timeline from an ingested SystemView-style stream via the
   documented derivation rules of lab/systemview-interop.mjs. */
export function systemViewThreadTimeline(ingest){
 check(plain(ingest)&&ingest.schema==='zarc-studio.systemview-ingest/1','Invalid SystemView ingest result');
 const derived=deriveSystemViewTimeline(ingest);
 return createThreadTimeline({clockDomain:derived.clockDomain,tasks:derived.tasks.map(t=>({id:t.id,name:t.name})),segments:derived.segments});
}

/* Bounded view projection: one lane per task over a shared time base.
   Segments outside the window are excluded; segments beyond the per-lane
   bound drop from the oldest end with a visible truncated flag. A lane with
   no admitted segments is an explicit empty lane, never an invented state. */
export function threadVisualizationView(timeline,{windowMs=null,anchorMs=null,maxSegments=THREAD_VIEW_LIMITS.maxPoints}={}){
 check(plain(timeline)&&timeline.schema==='zarc-studio.thread-timeline/1'&&timeline.origin==='VIRTUAL','Invalid thread timeline');
 boundedInteger(maxSegments,'maxSegments',1,THREAD_VIEW_LIMITS.maxPoints);
 if(windowMs!==null)boundedInteger(windowMs,'windowMs',1,THREAD_VIEW_LIMITS.maxWindowMs);
 const last=timeline.segments.reduce((max,s)=>Math.max(max,s.endMs??s.startMs),0);
 check(anchorMs===null||uint(anchorMs),'Invalid anchor');
 const end=anchorMs??last;
 const start=windowMs===null?0:Math.max(0,end-windowMs);
 const lanes=timeline.tasks.map(task=>{
  const inWindow=timeline.segments.filter(s=>s.taskId===task.id&&s.startMs>=start&&s.startMs<=end);
  const drawn=inWindow.length>maxSegments?inWindow.slice(inWindow.length-maxSegments):inWindow;
  const runningMs=drawn.filter(s=>s.state==='RUNNING').reduce((total,s)=>total+(s.endMs??end)-s.startMs,0);
  return {taskId:task.id,name:task.name,
   segments:drawn.map(s=>({state:s.state,startMs:s.startMs,endMs:s.endMs,open:s.endMs===null})),
   segmentCount:inWindow.length,drawnCount:drawn.length,truncated:inWindow.length>drawn.length,
   observedRunningMs:runningMs,shareOfWindow:end===start?null:runningMs/(end-start)};
 });
 return Object.freeze({
  schema:'zarc-studio.thread-view/1',origin:'VIRTUAL',view:'thread',scope:VIEW_SCOPE,
  clockDomain:timeline.clockDomain,windowMs,
  timeBase:{startMs:start,endMs:end,spanMs:end-start},lanes,
  acceptance:'NOT RUN',
  interpretation:'VIRTUAL_THREAD_TIMELINE_VIEW',
  note:'Lane projection of an admitted virtual thread timeline over retained segments; open segments stay open and out-of-window segments are excluded, never interpolated.'
 });
}