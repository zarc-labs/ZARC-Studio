/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Synthetic, offline diagnostic review. No transport, devices or commands.
const schema='zarc-studio.synthetic-diagnostics/1';
const operations=Object.freeze(['catalog','inventory','faults','freeze-frames','communication-log','session-status','report']);
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v);
const text=v=>typeof v==='string'&&v.length>0&&v.length<=256;
const uint=v=>Number.isSafeInteger(v)&&v>=0&&v<=0xffffffff;
const need=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
function shape(v,keys){need(v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),'Invalid diagnostic record');}
function list(v,max,read){need(Array.isArray(v)&&v.length<=max,'Invalid record population');return Array.from(v,read);}
function unique(v,key){need(new Set(v.map(x=>x[key])).size===v.length,'Duplicate diagnostic identifier');return v;}
function sample(v){shape(v,['name','value','unit']);need(id(v.name)&&typeof v.value==='number'&&Number.isFinite(v.value)&&Math.abs(v.value)<=1e9&&text(v.unit),'Invalid sample');return {name:v.name,value:v.value,unit:v.unit};}
export function validateDataset(v){
 shape(v,['schema','origin','datasetId','ecus','definitions','faults','messages']);
 need(v.schema===schema&&v.origin==='SYNTHETIC'&&id(v.datasetId),'Only synthetic datasets are admitted');
 const ecus=unique(list(v.ecus,32,e=>{shape(e,['id','label','state']);need(id(e.id)&&text(e.label)&&['AVAILABLE','UNAVAILABLE','UNKNOWN'].includes(e.state),'Invalid ECU');return {id:e.id,label:e.label,state:e.state};}),'id');
 const definitions=unique(list(v.definitions,128,d=>{shape(d,['code','label']);need(id(d.code)&&text(d.label),'Invalid local diagnostic definition');return {code:d.code,label:d.label};}),'code');
 const faults=unique(list(v.faults,256,f=>{shape(f,['id','ecu','code','state','freezeFrame']);need(id(f.id)&&ecus.some(e=>e.id===f.ecu)&&id(f.code)&&['ACTIVE','HISTORICAL','UNKNOWN'].includes(f.state),'Invalid fault');return {id:f.id,ecu:f.ecu,code:f.code,state:f.state,freezeFrame:f.freezeFrame===null?null:unique(list(f.freezeFrame,32,sample),'name')};}),'id');
 const messages=list(v.messages,512,(m,i)=>{shape(m,['sequence','timeMs','ecu','label']);need(m.sequence===i&&uint(m.timeMs)&&ecus.some(e=>e.id===m.ecu)&&text(m.label),'Invalid communication record');return {sequence:m.sequence,timeMs:m.timeMs,ecu:m.ecu,label:m.label};});
 need(messages.every((m,i)=>i===0||m.timeMs>=messages[i-1].timeMs),'Regressive communication time');
 return {schema,origin:'SYNTHETIC',datasetId:v.datasetId,ecus,definitions,faults,messages};
}
export function createDiagnosticReview(dataset,{maxAudit=64}={}){
 const data=validateDataset(dataset),audit=[];
 need(Number.isInteger(maxAudit)&&maxAudit>=1&&maxAudit<=256,'Invalid audit bound');
 let closed=false;
 const describe=()=>({schema:'zarc-studio.diagnostic-review/1',origin:'SYNTHETIC',datasetId:data.datasetId,operations:[...operations],writeAuthority:false,liveConnection:false,acceptance:'NOT RUN'});
 const faults=()=>data.faults.map(f=>({...f,description:data.definitions.find(d=>d.code===f.code)?.label??null,interpretation:data.definitions.some(d=>d.code===f.code)?'LOCAL_DEFINITION':'UNKNOWN_CODE'}));
 function read(operation){
  need(!closed,'Review closed');need(audit.length<maxAudit,'Audit limit reached');
  const allowed=operations.includes(operation);
  audit.push({sequence:audit.length,operation:allowed?operation:'UNSUPPORTED',result:allowed?'OK':'REFUSED'});
  need(allowed,'Unsupported diagnostic operation');
  const result=operation==='catalog'?{...describe(),definitions:data.definitions}:operation==='inventory'?data.ecus:operation==='faults'?faults():operation==='freeze-frames'?data.faults.map(f=>({faultId:f.id,availability:f.freezeFrame===null?'UNAVAILABLE':'RECORDED_SYNTHETIC',samples:f.freezeFrame})):operation==='communication-log'?data.messages:operation==='session-status'?{state:'OFFLINE_REVIEW',physicalHealth:'UNKNOWN',liveConnection:false}: {...describe(),inventory:data.ecus,faults:faults(),messages:data.messages,audit};
  return structuredClone(result);
 }
 return Object.freeze({describe,read,audit:()=>structuredClone(audit),close:()=>{closed=true;}});
}
export function runDiagnosticChecks(dataset,checks){
 const data=validateDataset(dataset);
 const items=list(checks,32,c=>{shape(c,['operation','expectedCount']);need(['inventory','faults','freeze-frames','communication-log'].includes(c.operation)&&uint(c.expectedCount),'Invalid read-only check');return {operation:c.operation,expectedCount:c.expectedCount};});
 need(items.length>0,'Empty diagnostic check sequence');
 const review=createDiagnosticReview(data);
 try{return {schema:'zarc-studio.diagnostic-checks/1',origin:'SYNTHETIC',datasetId:data.datasetId,checks:items.map(c=>{const actualCount=review.read(c.operation).length;return {...c,actualCount,result:actualCount===c.expectedCount?'PASS':'FAIL'};}),audit:review.audit(),acceptance:'NOT RUN'};}finally{review.close();}
}
