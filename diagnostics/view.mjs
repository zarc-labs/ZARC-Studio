/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {validateDataset,createDiagnosticReview} from './review.mjs';
const MAX_BYTES=1000000;
export function parseDatasetText(source){
 if(typeof source!=='string'||source.length>MAX_BYTES||new TextEncoder().encode(source).length>MAX_BYTES)throw new TypeError('Dataset exceeds the local import limit');
 return validateDataset(JSON.parse(source));
}
export function buildReviewModel(input){
 const review=createDiagnosticReview(input);
 try{
  const inventory=review.read('inventory'),faults=review.read('faults'),freezeFrames=review.read('freeze-frames'),messages=review.read('communication-log'),session=review.read('session-status'),catalog=review.read('catalog');
  return {datasetId:catalog.datasetId,origin:catalog.origin,acceptance:catalog.acceptance,session,inventory,faults,freezeFrames,messages,definitions:catalog.definitions,audit:review.audit()};
 }finally{review.close();}
}
export function compareDatasets(left,right){
 const a=validateDataset(left),b=validateDataset(right),changes=[];
 for(const [section,key] of [['ecus','id'],['definitions','code'],['faults','id'],['messages','sequence']]){
  const before=new Map(a[section].map(x=>[x[key],x])),after=new Map(b[section].map(x=>[x[key],x]));
  const keys=[...new Set([...before.keys(),...after.keys()])].sort((x,y)=>typeof x==='number'?x-y:x<y?-1:x>y?1:0);
  for(const id of keys){
   const old=before.get(id)??null,next=after.get(id)??null;
   if(JSON.stringify(old)!==JSON.stringify(next))changes.push({section,id,kind:old===null?'ADDED':next===null?'REMOVED':'CHANGED',before:old,after:next});
  }
 }
 return {schema:'zarc-studio.synthetic-comparison/1',origin:'SYNTHETIC',left:a.datasetId,right:b.datasetId,changes,acceptance:'NOT RUN'};
}
export function buildTraceTimeline(input){
 const data=validateDataset(input);
 const events=[];
 for(const message of data.messages){
  events.push({type:'communication',sequence:message.sequence,timeMs:message.timeMs,ecu:message.ecu,label:message.label});
 }
 // Fault records contain no occurrence time. Do not equate unrelated ECU
 // communication timestamps with a fault transition.
 const untimedFaults=data.faults.map(fault=>({type:'fault',timeMs:null,ecu:fault.ecu,faultId:fault.id,state:fault.state,code:fault.code,timestampStatus:'UNAVAILABLE'}));
 events.sort((a,b)=>a.timeMs-b.timeMs||a.sequence-b.sequence);
 return {schema:'zarc-studio.trace-timeline/1',origin:'SYNTHETIC',datasetId:data.datasetId,events,untimedFaults,acceptance:'NOT RUN'};
}
export function renderReview(root,model){
 const doc=root.ownerDocument;
 const element=(tag,value)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=String(value);return node;};
 const section=(title,headers,rows)=>{
  const part=element('section'),table=element('table'),head=element('thead'),body=element('tbody'),row=element('tr');
  part.append(element('h2',title));for(const header of headers)row.append(element('th',header));head.append(row);
  for(const values of rows){const tr=element('tr');for(const value of values)tr.append(element('td',value));body.append(tr);}
  if(!rows.length)part.append(element('p','No records in this dataset.'));
  table.append(head,body);part.append(table);return part;
 };
 root.replaceChildren(element('h2',model.datasetId),element('p',`${model.origin} · ${model.session.state} · Physical health: ${model.session.physicalHealth} · Acceptance: ${model.acceptance}`),
 section('ECU inventory',['Identifier','Label','State'],model.inventory.map(x=>[x.id,x.label,x.state])),
 section('Local definitions',['Code','Description'],model.definitions.map(x=>[x.code,x.label])),
 section('Faults',['ID','ECU','Code','State','Interpretation'],model.faults.map(x=>[x.id,x.ecu,x.code,x.state,x.description??'Unknown code'])),
 section('Freeze frames',['Fault','Availability','Samples'],model.freezeFrames.map(x=>[x.faultId,x.availability,x.samples===null?'Unavailable':x.samples.map(s=>`${s.name}: ${s.value} ${s.unit}`).join('; ')])),
 section('Communication history',['Sequence','Time (ms)','ECU','Record'],model.messages.map(x=>[x.sequence,x.timeMs,x.ecu,x.label])),
 section('Volatile audit',['Sequence','Operation','Result'],model.audit.map(x=>[x.sequence,x.operation,x.result])));
}
// DBG-019/DBG-021 debug-view surfacing over admitted virtual observation
// records produced by lab/rtos-observation.mjs and
// lab/interrupt-visualization.mjs. This read-only view re-validates the closed
// record shape locally (the diagnostics layer imports nothing across layers)
// and never invents scheduler or interrupt behaviour of its own.
const VIEW_RECORD_LIMITS={maxTasks:32,maxEvents:4096,maxNestingDepth:8};
const viewClosed=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const viewIdent=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const viewUint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const VIEW_STATES=['DORMANT','READY','RUNNING','BLOCKED'];
const VIEW_REASONS=['initial','scheduled','preempted','yielded','blocked','unblocked'];
export function buildRtosDebugView(observations){
 if(!viewClosed(observations,['schema','origin','informationClass','clockDomain','tasks','observations','segments','summary','acceptance','interpretation','note']))throw new TypeError('Invalid RTOS observation record');
 if(observations.schema!=='zarc-studio.rtos-task-observations/1'||observations.origin!=='VIRTUAL'||observations.acceptance!=='NOT RUN')throw new TypeError('Only admitted virtual RTOS observations are surfaced');
 if(!viewIdent(observations.clockDomain)||!Array.isArray(observations.tasks)||observations.tasks.length<1||observations.tasks.length>VIEW_RECORD_LIMITS.maxTasks)throw new TypeError('Invalid RTOS observation population');
 for(const task of observations.tasks){
  if(!viewClosed(task,['id','name','priority'])||!viewIdent(task.id)||!viewUint(task.priority))throw new TypeError('Invalid RTOS task');
 }
 if(!Array.isArray(observations.observations))throw new TypeError('Invalid RTOS observation inventory');
 for(const [index,o] of observations.observations.entries()){
  if(!viewClosed(o,['sequence','timeMs','taskId','from','to','reason'])||o.sequence!==index||!viewUint(o.timeMs)||!VIEW_STATES.includes(o.from)||!VIEW_STATES.includes(o.to)||!VIEW_REASONS.includes(o.reason))throw new TypeError('Invalid RTOS transition');
 }
 if(!Array.isArray(observations.segments))throw new TypeError('Invalid RTOS segment inventory');
 for(const s of observations.segments){
  if(!viewClosed(s,['taskId','state','startMs','endMs'])||!VIEW_STATES.includes(s.state)||!viewUint(s.startMs)||!(s.endMs===null||viewUint(s.endMs)))throw new TypeError('Invalid RTOS segment');
 }
 if(!viewClosed(observations.summary,['tickCount','firstTimeMs','lastTimeMs','contextSwitches','transitionsByReason','perTask'])||!Array.isArray(observations.summary.perTask))throw new TypeError('Invalid RTOS summary');
 const rows=observations.tasks.map(task=>({
  taskId:task.id,name:task.name,priority:task.priority,
  transitions:observations.observations.filter(o=>o.taskId===task.id).map(o=>({sequence:o.sequence,timeMs:o.timeMs,from:o.from,to:o.to,reason:o.reason})),
  segments:observations.segments.filter(s=>s.taskId===task.id).map(s=>({state:s.state,startMs:s.startMs,endMs:s.endMs})),
  slices:observations.summary.perTask.find(p=>p.taskId===task.id)?.slices??0,
  shareOfTicks:observations.summary.perTask.find(p=>p.taskId===task.id)?.shareOfTicks??null
 }));
 return {schema:'zarc-studio.rtos-debug-view/1',origin:'VIRTUAL',clockDomain:observations.clockDomain,rows,
  summary:{tickCount:observations.summary.tickCount,contextSwitches:observations.summary.contextSwitches,transitionsByReason:observations.summary.transitionsByReason},
  interpretation:'VIRTUAL_SCHEDULING_OBSERVATIONS',acceptance:'NOT RUN',
  note:'Debug-view projection of admitted virtual RTOS scheduling observations; no real kernel behaviour is claimed.'};
}
export function buildInterruptDebugView(surface){
 if(!viewClosed(surface,['schema','origin','informationClass','classes','sources','events','stats','distinction','acceptance','interpretation','note']))throw new TypeError('Invalid interrupt surface record');
 if(surface.schema!=='zarc-studio.interrupt-surface/1'||surface.origin!=='VIRTUAL'||surface.acceptance!=='NOT RUN')throw new TypeError('Only admitted virtual interrupt surfaces are surfaced');
 if(!Array.isArray(surface.sources)||surface.sources.length>VIEW_RECORD_LIMITS.maxTasks)throw new TypeError('Invalid interrupt source population');
 const ids=new Set(surface.sources.map(s=>{
  if(!viewClosed(s,['id','kind','priority'])||!viewIdent(s.id))throw new TypeError('Invalid interrupt source');
  return s.id;
 }));
 if(ids.size!==surface.sources.length)throw new TypeError('Duplicate interrupt source');
 if(!Array.isArray(surface.events)||surface.events.length>VIEW_RECORD_LIMITS.maxEvents)throw new TypeError('Invalid interrupt event population');
 for(const e of surface.events){
  if(!viewClosed(e,['sequence','kind','sourceId','timeMs','assertionMs','latencyMs','context','nestingDepth'])||!ids.has(e.sourceId)||!viewUint(e.timeMs)||(e.kind!=='enter'&&e.kind!=='exit'))throw new TypeError('Invalid interrupt event');
 }
 const lanes=surface.sources.map(source=>({
  sourceId:source.id,kind:source.kind,priority:source.priority,
  entries:surface.events.filter(e=>e.sourceId===source.id&&e.kind==='enter').map(e=>({timeMs:e.timeMs,latencyMs:e.latencyMs,nestingDepth:e.nestingDepth})),
  enterCount:surface.events.filter(e=>e.sourceId===source.id&&e.kind==='enter').length,
  exitCount:surface.events.filter(e=>e.sourceId===source.id&&e.kind==='exit').length
 }));
 const maxNesting=Math.max(0,...surface.events.filter(e=>e.kind==='enter').map(e=>e.nestingDepth));
 if(!viewUint(maxNesting)||maxNesting>VIEW_RECORD_LIMITS.maxNestingDepth)throw new TypeError('Interrupt nesting exceeds the admitted bound');
 return {schema:'zarc-studio.interrupt-debug-view/1',origin:'VIRTUAL',lanes,
  distinction:surface.distinction,maxNestingDepth:maxNesting,
  interpretation:'VIRTUAL_INTERRUPT_OBSERVATIONS_DISTINCT_FROM_FAULT_INJECTION',acceptance:'NOT RUN',
  note:'Debug-view projection of an admitted virtual interrupt surface; interrupts are not diagnostic fault-injection kinds.'};
}

// Explicit causal observations. Parent IDs must be supplied by the recorder.
export function inspectCausalTrace(events, focus=null){
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(x);
 const fail=()=>{throw new TypeError('Invalid causal trace');};
 if(!Array.isArray(events)||events.length>10000)fail();
 const index=new Map(),children=new Map();
 for(const e of events){
  if(!e||!id(e.id)||!id(e.source)||!id(e.clockDomain)||!Number.isSafeInteger(e.timeMs)||e.timeMs<0||
     !Array.isArray(e.parents)||e.parents.length>64||!e.parents.every(id)||new Set(e.parents).size!==e.parents.length||
     index.has(e.id))fail();
  index.set(e.id,{id:e.id,source:e.source,clockDomain:e.clockDomain,timeMs:e.timeMs,parents:[...e.parents]});
  children.set(e.id,[]);
 }
 const degrees=new Map();
 for(const e of index.values()){
  degrees.set(e.id,e.parents.length);
  for(const p of e.parents){
   const parent=index.get(p);
   if(!parent||p===e.id||parent.clockDomain===e.clockDomain&&parent.timeMs>e.timeMs)fail();
   children.get(p).push(e.id);
  }
 }
 const queue=[...degrees].filter(([,n])=>n===0).map(([k])=>k);
 for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])){
  degrees.set(child,degrees.get(child)-1);if(degrees.get(child)===0)queue.push(child);
 }
 if(queue.length!==index.size)fail();
 if(focus!==null&&!index.has(focus))fail();
 const ancestors=new Set(),pending=focus===null?[]:[focus];
 while(pending.length){const k=pending.pop();if(ancestors.has(k))continue;ancestors.add(k);pending.push(...index.get(k).parents);}
 return {schema:'zarc-studio.causal-trace/1',order:queue,events:queue.map(k=>index.get(k)),
   focus,ancestors:queue.filter(k=>ancestors.has(k)),interpretation:'EXPLICIT_PARENT_LINKS_ONLY',acceptance:'NOT RUN'};
}

// Reconstruct a recorded projection at a causal boundary. This does not rewind
// native processes. Every mutation is supplied by the recorder.
export function replayCausalProjection(events,changes,focus=null){
 const trace=inspectCausalTrace(events,focus);
 if(!Array.isArray(changes)||changes.length>10000)throw new TypeError('Invalid projection changes');
 const byId=new Map(trace.events.map(e=>[e.id,e])),updates=new Map();
 for(const change of changes){
  if(!change||!byId.has(change.eventId)||updates.has(change.eventId)||!Array.isArray(change.values)||change.values.length>64)
   throw new TypeError('Invalid projection change');
  const keys=new Set();
  for(const entry of change.values){
   if(!entry||typeof entry.key!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(entry.key)||keys.has(entry.key)||
      !(entry.value===null||typeof entry.value==='boolean'||typeof entry.value==='string'&&entry.value.length<=256||Number.isFinite(entry.value)))
    throw new TypeError('Invalid projection value');
   keys.add(entry.key);
  }
  updates.set(change.eventId,change.values);
 }
 const selected=new Set(focus===null?trace.order:trace.ancestors),state=Object.create(null);
 for(const id of trace.order)if(selected.has(id)){
  const source=byId.get(id).source;
  if(!state[source])state[source]=Object.create(null);
  for(const entry of updates.get(id)??[])state[source][entry.key]=entry.value;
 }
 return {schema:'zarc-studio.causal-projection/1',focus,events:trace.order.filter(id=>selected.has(id)),
   state:JSON.parse(JSON.stringify(state)),interpretation:'RECORDED_PROJECTION_ONLY',acceptance:'NOT RUN'};
}
