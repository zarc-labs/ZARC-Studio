// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-025 SOTIF workflow support: insufficient-performance and foreseeable-
// misuse scenario workflow structures on the virtual simulation surface. The
// categories follow the publicly documented SOTIF vocabulary as an internal
// exercise only: not certification, not ISO 21448 conformance, and physical
// qualification is out of scope.
const SCHEMA='zarc-studio.safety-sotif/1';
export const LIMITATIONS='Internal SOTIF workflow structures over virtual scenario declarations only. Not certification, not ISO 21448 conformance. Physical qualification is out of scope.';
export const SCENARIO_CATEGORIES=Object.freeze(['KNOWN_SAFE','KNOWN_UNSAFE','UNKNOWN_UNSAFE','UNKNOWN_SAFE']);
export const EVENT_STATUSES=Object.freeze(['IDENTIFIED','ANALYZED','MITIGATION_PROPOSED','CLOSED_DOCUMENTED']);
export const EVENT_TRANSITIONS=Object.freeze({IDENTIFIED:['ANALYZED'],ANALYZED:['MITIGATION_PROPOSED','IDENTIFIED'],MITIGATION_PROPOSED:['CLOSED_DOCUMENTED','ANALYZED'],CLOSED_DOCUMENTED:[]});
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const fail=m=>{throw new Error('Safety SOTIF: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
const sorted=xs=>[...xs].sort();
function textList(a,label,max=50){
 if(!Array.isArray(a)||a.length>max)fail('invalid '+label);
 for(const x of a)if(!text(x,512))fail('invalid '+label+' entry');
 return sorted(a);
}
export function createSafetySotifModel({modelId,simulationSurface}={}){
 if(!id(modelId)||!text(simulationSurface,128))fail('invalid model identity or virtual simulation surface');
 return validateSafetySotifModel({schema:SCHEMA,modelId,simulationSurface,revision:0,insufficiencies:[],misuses:[],scenarios:[],events:[]});
}
export function validateSafetySotifModel(m){
 if(!exact(m,['schema','modelId','simulationSurface','revision','insufficiencies','misuses','scenarios','events'])||m.schema!==SCHEMA||!id(m.modelId)||!text(m.simulationSurface,128)||!Number.isSafeInteger(m.revision)||m.revision<0)fail('invalid document or unsupported schema');
 for(const key of ['insufficiencies','misuses','scenarios','events'])if(!Array.isArray(m[key])||m[key].length>500)fail('invalid '+key+' list');
 const insufIds=new Set(m.insufficiencies.map(x=>{
  if(!exact(x,['id','description','performanceLimitation'])||!id(x.id)||!text(x.description)||!text(x.performanceLimitation,512))fail('invalid insufficiency');
  return x.id;
 }));
 if(insufIds.size!==m.insufficiencies.length)fail('duplicate insufficiency');
 const misuseIds=new Set(m.misuses.map(x=>{
  if(!exact(x,['id','actor','usage','description'])||!id(x.id)||!text(x.actor,128)||!text(x.usage,512)||!text(x.description))fail('invalid misuse');
  return x.id;
 }));
 if(misuseIds.size!==m.misuses.length)fail('duplicate misuse');
 const scenarioIds=new Set(),eventIds=new Set();
 for(const s of m.scenarios){
  if(!exact(s,['id','description','category','insufficiencyIds','misuseIds','triggeringConditions','eventIds'])||!id(s.id)||scenarioIds.has(s.id))fail('invalid or duplicate scenario');
  scenarioIds.add(s.id);
  if(!text(s.description)||!SCENARIO_CATEGORIES.includes(s.category))fail('invalid scenario description or category');
  for(const key of ['insufficiencyIds','misuseIds','triggeringConditions','eventIds'])textList(s[key],key);
  for(const r of s.insufficiencyIds)if(!insufIds.has(r))fail('unresolved insufficiency reference: '+r);
  for(const r of s.misuseIds)if(!misuseIds.has(r))fail('unresolved misuse reference: '+r);
 }
 for(const e of m.events){
  if(!exact(e,['id','description','sourceScenarioId','status'])||!id(e.id)||eventIds.has(e.id))fail('invalid or duplicate unsafe event');
  eventIds.add(e.id);
  if(!text(e.description)||!scenarioIds.has(e.sourceScenarioId))fail('invalid event description or unresolved source scenario');
  if(!EVENT_STATUSES.includes(e.status))fail('invalid event status');
 }
 return copy(m);
}
export function addSotifRecord(m,collection,record,expectedRevision){
 const n=validateSafetySotifModel(m);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!['insufficiencies','misuses','scenarios','events'].includes(collection))fail('unknown collection');
 const key=record?.id;
 if(!id(key)||n[collection].some(x=>x.id===key))fail('invalid or duplicate record');
 n[collection].push(copy(record));n.revision++;
 return validateSafetySotifModel(n);
}
// Documented workflow: events advance one status step at a time along
// EVENT_TRANSITIONS; regression is admitted only from ANALYZED back to
// IDENTIFIED; CLOSED_DOCUMENTED is terminal.
export function advanceSotifEvent(m,eventId,nextStatus,expectedRevision){
 const n=validateSafetySotifModel(m);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 const event=n.events.find(e=>e.id===eventId);
 if(!event)fail('unknown unsafe event: '+eventId);
 if(!EVENT_STATUSES.includes(nextStatus))fail('invalid event status');
 if(!EVENT_TRANSITIONS[event.status].includes(nextStatus))fail('invalid transition '+event.status+' -> '+nextStatus);
 event.status=nextStatus;
 n.revision++;
 return validateSafetySotifModel(n);
}
export function sotifReport(m){
 const n=validateSafetySotifModel(m);
 const unanalysed=n.scenarios.filter(s=>s.category==='UNKNOWN_UNSAFE'&&!n.events.some(e=>e.sourceScenarioId===s.id)).map(s=>s.id).sort();
 const byStatus=Object.fromEntries(EVENT_STATUSES.map(status=>[status,n.events.filter(e=>e.status===status).length]));
 return {schema:'zarc-studio.safety-sotif-report/1',modelId:n.modelId,simulationSurface:n.simulationSurface,revision:n.revision,
  scenarioCounts:Object.fromEntries(SCENARIO_CATEGORIES.map(c=>[c,n.scenarios.filter(s=>s.category===c).length])),
  events:sorted(n.events.map(e=>({id:e.id,status:e.status,sourceScenarioId:e.sourceScenarioId}))),
  eventStatusCounts:byStatus,unknownUnsafeScenariosWithoutEvents:unanalysed,
  transitions:Object.fromEntries(Object.entries(EVENT_TRANSITIONS).map(([k,v])=>[k,[...v]])),
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
}