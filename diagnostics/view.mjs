/* SPDX-License-Identifier: MIT */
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
