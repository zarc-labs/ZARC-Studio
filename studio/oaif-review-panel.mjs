/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {inspectPinnedReview,ENFORCED_TARGET,OAIF_2_0_0_DISPOSITION} from '../lab/oaif-review-inspection.mjs';
import {openOaifContract} from './oaif5-contract.mjs';
import {decodeSourceBytes,parseStrictJson,sha256Hex} from '../core/oaif-canonical.mjs';
import {EDITION6_SOURCE,BUNDLE_SCHEMA_TEXT,SPEED_EXAMPLE_TEXT,GENESIS_EXAMPLE_TEXT,checkEdition6Structure,edition6CanonicalText,checkEdition6CoreRules,compareEdition6Bundles,checkEdition6ResultStructure,edition6MappingCatalogue,migrateEdition6TemperatureSubset,restoreEdition6TemperatureSubset} from './edition6-candidate-schema.mjs';

export const MAX_REVIEW_BYTES=2*1024*1024;
const PAGE_SIZE=50;

// SIBLING-CHECKOUT DEPENDENCY: NONE (measured 2026-12-19). This panel is a
// browser presentation of bytes the user selects locally plus a pin they supply
// separately. It resolves no repository path and reads no OAIF checkout, so it
// has no silent-degradation path to close; what it must not do is leave a reader
// to infer that a verified 1.0.0 review identity says anything about 2.0.0, or that
// an admitted release declaration says anything about consumption or admission.
// render() therefore states the enforced epoch and the recorded candidate
// dispositions on every successful load, and the refusal set from the release pin
// on every admitted declaration.

// Candidate structural validation and source identity only: the upstream
// semantic admission and realized provider remain external to this workbench.
const EDITION6_FORMAT='oaif/6.0.0';
// A read-only view over declared topology. Node labels are abstract; no
// emulator, actual allocation, timing sample, or runtime provider is inferred.
export function describeEdition6Topology(bundle,contractDigest){
 if(!bundle||!Array.isArray(bundle.contract?.members))return null;
 const nodes=Array.isArray(bundle.node)?bundle.node:[];
 const deployments=Array.isArray(bundle.deployment)?bundle.deployment:[];
 const services=Array.isArray(bundle.service)?bundle.service:[];
 const members=new Map(bundle.contract.members.filter(row=>row&&typeof row.name==='string').map(row=>[row.name,row]));
 const nodeIds=new Set(nodes.filter(row=>row&&typeof row.id==='string').map(row=>row.id));
 if(!nodes.length&&!deployments.length&&!services.length)return null;
 const value=v=>typeof v==='string'||typeof v==='number'?String(v):'—';
 const nodeRows=nodes.map(row=>[value(row?.id),value(row?.zone),value(row?.platform),value(row?.cpu),value(row?.memory),value(row?.bandwidth)]);
 const deploymentRows=deployments.map(row=>[value(row?.node),nodeIds.has(row?.node)?'Declared node':'Unresolved node',
  value(row?.contract),row?.contract===contractDigest?'MATCH':'MISMATCH',value(row?.cpu),value(row?.memory),value(row?.bandwidth),value(row?.evidence)]);
 const serviceRows=services.map(row=>[value(row?.provider),nodeIds.has(row?.provider)?'Declared node':'No matching node declaration',
  value(row?.member),value(members.get(row?.member)?.kind),value(members.get(row?.member)?.unit),value(members.get(row?.member)?.meaning)]);
 return {status:'DECLARATION_ONLY',nodeRows,deploymentRows,serviceRows,runtime:'NOT_RUN'};
}
export async function inspectEdition6Candidate(bytes,pin){
 const sourceSha256=await sha256Hex(bytes);
 if(sourceSha256!==pin)throw new TypeError('SOURCE_DIGEST_MISMATCH');
 const sourceText=decodeSourceBytes(bytes);
 const bundle=parseStrictJson(sourceText,{edition6Numbers:true});
 if(bundle.format!==EDITION6_FORMAT)throw new TypeError('EDITION6_FORMAT_REQUIRED');
 const structure=checkEdition6Structure(bundle);
 const core=checkEdition6CoreRules(bundle,structure);
 const c=bundle.contract;
 const text=value=>typeof value==='string'?value:'—';
 const members=(Array.isArray(c?.members)?c.members:[]).map(member=>
  [text(member?.name),text(member?.kind),text(member?.type),text(member?.unit),text(member?.meaning),text(member?.access)]);
 const sections=Object.entries(bundle).filter(([key])=>key!=='format'&&key!=='contract').map(([key,value])=>
  [key,Array.isArray(value)?String(value.length):value&&typeof value==='object'?String(Object.keys(value).length):'1']);
 const encoder=new TextEncoder();
 const bundleDigest=await sha256Hex(encoder.encode(edition6CanonicalText(bundle)));
 const contractDigest=c&&typeof c==='object'&&!Array.isArray(c)?await sha256Hex(encoder.encode(edition6CanonicalText(c))):null;
 return {kind:'EDITION6_CANDIDATE_PREVIEW',format:bundle.format,identity:text(c?.id),revision:text(c?.version),
  source_sha256:sourceSha256,source_text:sourceText,sections,members,type_count:Array.isArray(c?.types)?c.types.length:0,
  bundle_digest:'sha256:'+bundleDigest,contract_digest:contractDigest?'sha256:'+contractDigest:null,structure,core,
  source_pin_verified:true,admission:'NOT_RUN',qualification:'NOT_RUN',
  topology:structure.status==='STRUCTURE_ACCEPTED'?describeEdition6Topology(bundle,contractDigest?'sha256:'+contractDigest:null):null};
}
export async function analyseEdition6Draft(source){
 const bytes=new TextEncoder().encode(source);
 if(bytes.length>MAX_REVIEW_BYTES)throw new TypeError('DRAFT_SIZE_LIMIT');
 const model=await inspectEdition6Candidate(bytes,await sha256Hex(bytes));
 // A draft's locally derived digest is not a separately supplied source pin.
 return {...model,source_pin_verified:false};
}
export function edition6CandidateView(model,filter='',page=0){
 const query=String(filter).slice(0,128).toLowerCase();
 const filtered=model.members.filter(row=>row.some(value=>value.toLowerCase().includes(query)));
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
 const current=Math.min(pages-1,Math.max(0,Number.isSafeInteger(page)?page:0));
 return {headers:['Member','Kind','Type','Unit','Meaning','Access'],rows:filtered.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE),
  count:filtered.length,page:current,pages};
}
// Session-local undo/redo for exact source, including syntactically invalid
// drafts. Bound both the number of snapshots and the retained character count.
export function createEdition6DraftHistory(initial='',maxEntries=40,maxCharacters=4*1024*1024){
 let current=initial,undo=[],redo=[];
 const prune=stack=>{
  let count=stack.reduce((sum,value)=>sum+value.length,0);
  while(stack.length>maxEntries||count>maxCharacters){count-=stack.shift().length;}
 };
 return Object.freeze({
  get value(){return current;},
  get canUndo(){return undo.length>0;},
  get canRedo(){return redo.length>0;},
  set(value){
   if(typeof value!=='string')throw new TypeError('DRAFT_SOURCE_REQUIRED');
   if(value===current)return current;
   undo.push(current);prune(undo);redo=[];current=value;return current;
  },
  undo(){if(undo.length){redo.push(current);prune(redo);current=undo.pop();}return current;},
  redo(){if(redo.length){undo.push(current);prune(undo);current=redo.pop();}return current;}
 });
}
// Draft recovery is distinct from independently pinned input inspection.
// Keep invalid JSON editable, but do not silently change its line endings.
export async function readEdition6DraftFile(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_REVIEW_BYTES)
  throw new TypeError('DRAFT_FILE_SIZE');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes.length!==file.size)throw new TypeError('DRAFT_FILE_SIZE_CHANGED');
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 const text=source.replace(/\r\n?/g,'\n');
 return {text,line_endings_normalized:text!==source};
}
const draftSchema=JSON.parse(BUNDLE_SCHEMA_TEXT);
export const EDITION6_EDITABLE_SECTIONS=Object.freeze(['contract.types',
 ...Object.entries(draftSchema.properties).filter(([,value])=>value.type==='array').map(([key])=>key)]);
export function editEdition6Section(source,section,sectionSource){
 const bundle=draftObject(source);
 if(!EDITION6_EDITABLE_SECTIONS.includes(section))throw new TypeError('DRAFT_SECTION_UNKNOWN');
 const owner=section==='contract.types'?bundle.contract:bundle;
 const key=section==='contract.types'?'types':section;
 if(sectionSource===null)delete owner[key];
 else{
  if(typeof sectionSource!=='string'||new TextEncoder().encode(sectionSource).length>MAX_REVIEW_BYTES)
   throw new TypeError('DRAFT_SECTION_SIZE');
  const value=parseStrictJson(sectionSource,{edition6Numbers:true});
  if(!Array.isArray(value))throw new TypeError('DRAFT_SECTION_ARRAY_REQUIRED');
  owner[key]=value;
 }
 const output=JSON.stringify(bundle,null,2)+'\n';
 if(new TextEncoder().encode(output).length>MAX_REVIEW_BYTES)throw new TypeError('DRAFT_SIZE_LIMIT');
 return output;
}
const editableFields=['name','kind','type','unit','meaning','access'];
function draftObject(source){
 if(new TextEncoder().encode(source).length>MAX_REVIEW_BYTES)throw new TypeError('DRAFT_SIZE_LIMIT');
 const bundle=parseStrictJson(source,{edition6Numbers:true});
 if(bundle?.format!==EDITION6_FORMAT||!Array.isArray(bundle.contract?.members))
  throw new TypeError('EDITION6_MEMBER_ARRAY_REQUIRED');
 return bundle;
}
// Target one member by its ordered index; preserve every non-edited property
// and side section. Renaming a member may affect references, so the visual
// editor only names new members. Rename remains an explicit source edit.
export function editEdition6Draft(source,index,values,identity){
 const bundle=draftObject(source);
 if(!identity||typeof identity.id!=='string'||typeof identity.version!=='string')
  throw new TypeError('DRAFT_IDENTITY_REQUIRED');
 if(values===null){
  if(!Number.isSafeInteger(index)||index<0||index>=bundle.contract.members.length)
   throw new TypeError('DRAFT_MEMBER_INDEX');
  bundle.contract.members.splice(index,1);
 }else{
  if(!values||editableFields.some(key=>typeof values[key]!=='string'))
   throw new TypeError('DRAFT_MEMBER_FIELDS_REQUIRED');
  const next=Object.fromEntries(editableFields.map(key=>[key,values[key]]));
  if(index===-1)bundle.contract.members.push(next);
  else{
   if(!Number.isSafeInteger(index)||index<0||index>=bundle.contract.members.length)
    throw new TypeError('DRAFT_MEMBER_INDEX');
   const previous=bundle.contract.members[index];
   if(previous?.name!==next.name)throw new TypeError('DRAFT_RENAME_REQUIRES_SOURCE_EDIT');
   bundle.contract.members[index]={...previous,...next};
  }
 }
 bundle.contract.id=identity.id;bundle.contract.version=identity.version;
 const output=JSON.stringify(bundle,null,2)+'\n';
 if(new TextEncoder().encode(output).length>MAX_REVIEW_BYTES)throw new TypeError('DRAFT_SIZE_LIMIT');
 return output;
}
export function edition6CatalogueView(filter=''){
 const query=String(filter).slice(0,128).toLowerCase();
 const rows=edition6MappingCatalogue().map(row=>[row.id,row.target,row.edition,row.kind,row.scope,row.loss,row.inverse,row.pattern,row.example]);
 return rows.filter(row=>row.some(value=>value.toLowerCase().includes(query)));
}
// Import a result as a read-only record. Referenced evidence paths are displayed
// as text and are never opened; producer and reviewer statements are unverified.
export async function inspectEdition6Result(bytes,pin){
 const source_sha256=await sha256Hex(bytes);
 if(source_sha256!==pin)throw new TypeError('SOURCE_DIGEST_MISMATCH');
 const record=parseStrictJson(decodeSourceBytes(bytes),{edition6Numbers:true});
 const structure=checkEdition6ResultStructure(record);
 const valid=structure.status==='RESULT_STRUCTURE_ACCEPTED';
 const rows=[];
 if(valid){
  for(const item of record.checks)rows.push(['Check',item.id,item.expected,item.observed]);
  for(const item of record.evidence)rows.push(['Evidence',item.kind,item.path,item.digest]);
  for(const item of record.limitations)rows.push(['Limitation',item,'—','—']);
  if(record.target)rows.push(['Target',record.target.name,record.target.edition,record.target.direction]);
  for(const item of record.participants??[])rows.push(['Participant',item.implementation,item.organization,item.revision]);
  if(record.review)rows.push(['Review',record.review.reviewer,record.review.decision,record.review.subject]);
 }
 return {kind:'EDITION6_RESULT_PREVIEW',source_sha256,structure,rows,
  specification:valid?record.specification:null,verifier:valid?record.verifier:null,
  contract:valid?record.contract:null,bundle:valid?record.bundle:null,profiles:valid?record.profiles:[],
  level:valid?record.level:null,outcome:valid?record.outcome:null,run:valid?record.run:null,attempt:valid?record.attempt:null,
  evidence_verification:'NOT_RUN',admission:'NOT_RUN',qualification:'NOT_RUN'};
}
export function edition6ResultView(model,filter='',page=0){
 const query=String(filter).slice(0,128).toLowerCase();
 const filtered=model.rows.filter(row=>row.some(value=>value.toLowerCase().includes(query)));
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
 const current=Math.min(pages-1,Math.max(0,Number.isSafeInteger(page)?page:0));
 return {headers:['Record kind','Identifier','Expected / detail','Observed / reference'],rows:filtered.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE),
  count:filtered.length,page:current,pages};
}
// Different record families must not be reinterpreted as a new dialect.
export async function inspectPinnedInput(bytes,pin){
 let preview;
 try{preview=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 catch{throw new TypeError('Invalid local JSON record.');}
 if(preview&&Object.hasOwn(preview,'format')){
  try{
   if(preview.format===EDITION6_FORMAT)return await inspectEdition6Candidate(bytes,pin);
   if(preview.format==='oaif.result/1')return await inspectEdition6Result(bytes,pin);
   const contract=await openOaifContract(bytes,{sourceSha256:pin});
   return {kind:'NORMATIVE_CONTRACT',...contract.inspect(),source_text:decodeSourceBytes(bytes)};
  }catch(error){throw new TypeError(error.message);}
 }
 return inspectPinnedReview(bytes,pin);
}
export function contractView(model,filter='',page=0){
 const query=String(filter).slice(0,128).toLowerCase();
 const all=Object.entries(model.interactions).map(([name,member])=>
  [name,member.kind,member.availability,Object.entries(member.roles).map(([role,typ])=>role+': '+typ).join(' · ')]);
 const filtered=all.filter(row=>row.some(value=>value.toLowerCase().includes(query)));
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
 const current=Math.min(pages-1,Math.max(0,Number.isSafeInteger(page)?page:0));
 return {headers:['Interaction','Kind','Availability','Typed roles'],rows:filtered.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE),count:filtered.length,page:current,pages};
}

// Only validated projections reach this presentation model. Groups never
// combine different clocks, epochs, quantities, units or measurement IDs.
export function reviewView(model, filter='', page=0) {
 const diagnostic=model.target.contract==='draft.oaif.diagnostic-correlation/1';
 const groups=new Map(), query=String(filter).slice(0,128).toLowerCase();
 const totals={available:0,unavailable:0,valid:0,degraded:0,unknown:0};
 for(const row of model.rows){
  const key=diagnostic?[row.clock_domain,row.epoch]:[row.clock_domain,row.epoch,row.measurement,row.scope,row.origin,row.quantity,row.unit];
  const id=JSON.stringify(key);
  if(!groups.has(id))groups.set(id,{key,count:0,available:0,unavailable:0,valid:0,degraded:0,unknown:0});
  const group=groups.get(id), state=diagnostic?row.quality:row.status;
  group.count++;group[state]++;totals[state]++;
 }
 const headers=diagnostic?['Correlation','Producer','Clock domain','Epoch','Local time (ms)','Quality']:
  ['Measurement','Scope / origin','Quantity','Unit','Clock domain','Epoch','Interval start (ns)','Interval end (ns)','Status','Value / reason'];
 const all=model.rows.map(r=>diagnostic?
  [r.correlation,r.producer,r.clock_domain,r.epoch,String(r.timestamp_ms),r.quality]:
  [r.measurement,r.scope+' / '+r.origin,r.quantity,r.unit,r.clock_domain,r.epoch,String(r.interval_start),String(r.interval_end),r.status,r.status==='available'?String(r.value):r.reason]);
 const filtered=all.filter(row=>row.some(v=>v.toLowerCase().includes(query)));
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
 const current=Math.min(pages-1,Math.max(0,Number.isSafeInteger(page)?page:0));
 return {diagnostic,headers,rows:filtered.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE),count:filtered.length,
  page:current,pages,totals,groups:[...groups.values()]};
}

// A late completion cannot replace a newer selection or restore cleared data.
export function createReviewSession(inspect=inspectPinnedInput){
 let generation=0,model=null;
 return Object.freeze({
  clear(){generation++;model=null;},
  get model(){return model;},
  async load(file,pin){
   const ticket=++generation;model=null;
   if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_REVIEW_BYTES)throw new TypeError('Choose a nonempty local JSON contract or review record of at most 2 MiB.');
   if(typeof pin!=='string'||!/^[a-f0-9]{64}$/.test(pin))throw new TypeError('Enter the separately supplied lowercase SHA-256 pin.');
   try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(ticket!==generation)return false;
    if(bytes.length!==file.size||bytes.length>MAX_REVIEW_BYTES)throw new TypeError('Selected record size changed.');
    const next=await inspect(bytes,pin);
    if(ticket!==generation)return false;
    model=next;return true;
   }catch(error){if(ticket!==generation)return false;throw error;}
  }
 });
}

export function mountReviewPanel(root){
 const get=id=>root.querySelector('#'+id);
 const file=get('oaifReviewFile'),pin=get('oaifReviewPin'),load=get('oaifReviewLoad'),clear=get('oaifReviewClear'),
  status=get('oaifReviewStatus'),result=get('oaifReviewResult'),filter=get('oaifReviewFilter'),previous=get('oaifReviewPrev'),next=get('oaifReviewNext');
 const session=createReviewSession();let page=0;
 const el=(tag,value)=>{const n=root.ownerDocument.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
 const table=(headers,rows,caption)=>{
  const wrap=el('div');wrap.className='table-wrap';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',caption);
  const t=el('table');t.createCaption().textContent=caption;const hr=t.createTHead().insertRow();
  for(const name of headers){const th=el('th',name);th.scope='col';hr.append(th);}
  const body=t.createTBody();for(const row of rows){const tr=body.insertRow();for(const value of row)tr.append(el('td',value));}
  wrap.append(t);return wrap;
 };
 function renderTopology(target,topology){
  if(!topology)return;
  const section=el('details');section.append(el('summary','Declared topology · '+topology.nodeRows.length+' nodes · '+topology.serviceRows.length+' service rows'));
  section.append(el('p','Model declarations only. Platform, allocation and evidence labels are not runtime observations. Runtime NOT RUN.'));
  const groups=[
   ['Nodes',['Node','Zone','Abstract platform','CPU','Memory','Bandwidth'],topology.nodeRows],
   ['Deployment declarations',['Node','Node reference','Contract','Subject identity','CPU','Memory','Bandwidth','Recorded evidence label'],topology.deploymentRows],
   ['Service declarations',['Provider','Provider reference','Member','Kind','Unit','Meaning'],topology.serviceRows]
  ];
  for(const [label,headers,rows] of groups){
   if(!rows.length)continue;
   const pageSize=50;let current=0;const controls=el('div');controls.className='view-tools';
   const previous=el('button','Previous'),next=el('button','Next'),content=el('div');
   previous.type=next.type='button';
   function update(){
    previous.disabled=current===0;next.disabled=(current+1)*pageSize>=rows.length;
    content.replaceChildren(table(headers,rows.slice(current*pageSize,(current+1)*pageSize),label+' · '+(current+1)+' / '+Math.ceil(rows.length/pageSize)+' · '+rows.length+' entries'));
   }
   previous.addEventListener('click',()=>{current--;update();});next.addEventListener('click',()=>{current++;update();});
   controls.append(previous,next);section.append(controls,content);update();
  }
  target.append(section);
 }
 function render(){
  const m=session.model;
  result.replaceChildren();filter.disabled=previous.disabled=next.disabled=!m;
  const useSource=get('edition6DraftUseSource');if(useSource)useSource.disabled=!['EDITION6_CANDIDATE_PREVIEW','NORMATIVE_CONTRACT'].includes(m?.kind)||typeof m?.source_text!=='string';
  if(!m)return;
  if(m.kind==='EDITION6_CANDIDATE_PREVIEW'){
   const v=edition6CandidateView(m,filter.value,page);page=v.page;
   result.append(el('h3',m.identity+' · '+m.revision));
   result.append(el('p',m.format+' · '+m.structure.status+' · '+m.core.status+' · SEMANTIC_ADMISSION_NOT_RUN'));
   if(m.core.scope)result.append(el('p','Checked declaration subset: '+m.core.scope));
   result.append(el('p','Source SHA-256: '+m.source_sha256));
   result.append(el('p','OAIF revision: '+EDITION6_SOURCE.revision+' · '+EDITION6_SOURCE.artifact_count+' pinned candidate artifacts'));
   result.append(el('p','Schema SHA-256: '+EDITION6_SOURCE.schema_sha256));
   result.append(el('p','Bundle digest: '+m.bundle_digest));
   result.append(el('p','Contract digest: '+(m.contract_digest??'UNAVAILABLE')));
   const summary=el('div');summary.className='metric-grid';
   for(const [label,count] of [['Members',m.members.length],['Named types',m.type_count],['Additional sections',m.sections.length]]){
    const card=el('div');card.append(el('strong',count),el('p',label));summary.append(card);
   }
   result.append(summary);
   result.append(table(v.headers,v.rows,'Declared members — '+v.count+' · '+(page+1)+' / '+v.pages));
   result.append(table(['Section','Declared entries'],m.sections,'Additional sections'));
   renderTopology(result,m.topology);
   if(m.structure.issues.length)result.append(table(['Path','Code','Detail'],m.structure.issues.map(x=>[x.path||'/',x.code,x.detail]),'Structural issues'));
   if(m.core.issues.length)result.append(table(['Path','Code','Detail'],m.core.issues.map(x=>[x.path||'/',x.code,x.detail]),'Core rule issues'));
   previous.disabled=page===0;next.disabled=page+1>=v.pages;
   return;
  }
  if(m.kind==='EDITION6_RESULT_PREVIEW'){
   result.append(el('h3','Edition 6 result record'));
   result.append(el('p',m.structure.status+' · EVIDENCE_VERIFICATION_NOT_RUN · ADMISSION_NOT_RUN'));
   result.append(el('p','Source SHA-256: '+m.source_sha256));
   result.append(el('p','Result schema SHA-256: '+EDITION6_SOURCE.result_schema_sha256));
   if(m.structure.issues.length){
    result.append(table(['Path','Code','Detail'],m.structure.issues.map(x=>[x.path||'/',x.code,x.detail]),'Result structural issues'));
    filter.disabled=previous.disabled=next.disabled=true;
    return;
   }
   result.append(el('p','Recorded level '+m.level+' · recorded outcome '+m.outcome+' · run '+m.run+' · attempt '+m.attempt));
   result.append(el('p','Specification '+m.specification+(m.specification===EDITION6_SOURCE.revision?' (matches candidate revision)':' (different candidate revision)')));
   result.append(el('p','Verifier '+m.verifier+(m.verifier===EDITION6_SOURCE.verifier_revision?' (matches recorded pin)':' (different verifier revision)')));
   result.append(el('p','Contract '+m.contract),el('p','Bundle '+m.bundle),el('p','Profiles: '+m.profiles.join(', ')));
   const v=edition6ResultView(m,filter.value,page);page=v.page;
   result.append(table(v.headers,v.rows,'Recorded assertions and references — '+v.count+' · '+(page+1)+' / '+v.pages));
   previous.disabled=page===0;next.disabled=page+1>=v.pages;
   return;
  }
  if(m.kind==='NORMATIVE_CONTRACT'){
   const v=contractView(m,filter.value,page);page=v.page;
   result.append(el('p','OAIF declaration · '+m.identity+' · revision '+m.revision));
   result.append(el('p','Normative format '+m.format+' · release '+m.release+' · upstream '+m.oaif_commit));
   result.append(el('p','Admitted against the carried grammar '+m.grammar_origin_path+' · '+m.grammar_sha256));
   result.append(el('p','Exact source SHA-256: '+m.source_sha256+(m.source_pin_verified?' (matched the supplied pin)':' (no pin supplied)')));
   result.append(el('p','Canonical declaration SHA-256: '+m.declaration_sha256));
   // Every refusal below is the release pin's own recorded word, imported through the carrier.
   const r=m.refusals??{};
   result.append(el('p','Offline declaration admission only · consumer cutover '+r.consumer_cutover
    +' · normative admission '+r.normative_admission+' · release authorisation '+r.release_authorization
    +' · rights clearance '+r.rights_clearance+' · independent review '+r.independent_review
    +' · qualification '+r.qualification));
   result.append(table(v.headers,v.rows,'Declared interactions — '+v.count+' matching, page '+(page+1)+' of '+v.pages));
   previous.disabled=page===0;next.disabled=page+1>=v.pages;
   return;
  }
  const v=reviewView(m,filter.value,page);page=v.page;
  result.append(el('p','Review identity matched · '+m.target.contract+' · revision '+m.target.revision));
  result.append(el('p','Exact record SHA-256: '+m.source_record_sha256));
  result.append(el('p','Acceptance NOT RUN · Semantic equivalence NOT ESTABLISHED · Cross-domain time ordering NOT ESTABLISHED'));
  const epoch=m.target_identity_epoch??'NOT RECORDED',disposition=m.oaif_2_0_0_authority??{};
  result.append(el('p','Enforced review identity: '+epoch+' · commit '+ENFORCED_TARGET.commit+' at revision '+ENFORCED_TARGET.revision));
  result.append(el('p','OAIF 2.0.0 — this panel reads no sibling checkout and no 2.0.0 contract bytes. Candidate cutover '+
   (disposition.consumer_cutover??'NOT RECORDED')+' · normative admission '+(disposition.normative_admission??'NOT RECORDED')+
   ' · release authorisation '+(disposition.release_authorization??'NOT RECORDED')+' · independent review '+
   (disposition.independent_review??'NOT RECORDED')+'. A verified 1.0.0 review record is not 2.0.0 consumption.'));
  const summary=el('div');summary.className='metric-grid';
  for(const [label,count] of Object.entries(v.totals).filter(([k])=>v.diagnostic?!['available'].includes(k):['available','unavailable'].includes(k))){
   const card=el('div');card.append(el('strong',count),el('p',label));summary.append(card);
  }
  result.append(summary);
  // A bounded group preview prevents an unbounded DOM. The paginated
  // row table remains the complete inspection surface.
  const groups=v.groups.slice(0,50).map(g=>[g.key.join(' / '),String(g.count),v.diagnostic?String(g.valid):String(g.available),String(g.unavailable),v.diagnostic?String(g.degraded):'—',v.diagnostic?String(g.unknown):'—']);
  result.append(table(['Exact local group','Rows',v.diagnostic?'Valid':'Available','Unavailable','Degraded','Unknown'],groups,'Local clock and measurement groups (first 50 of '+v.groups.length+')'));
  result.append(table(v.headers,v.rows,'Review records — '+v.count+' matching, page '+(page+1)+' of '+v.pages));
  previous.disabled=page===0;next.disabled=page+1>=v.pages;
 }
 let onBaselineChanged=()=>{};
 function reset(message){session.clear();onBaselineChanged();page=0;filter.value='';render();status.textContent=message;}
 file.addEventListener('change',()=>reset('File selected. Verify its separately supplied pin before inspection.'));
 pin.addEventListener('input',()=>reset('Pin changed. Inspect again to verify.'));
 clear.addEventListener('click',()=>{file.value='';pin.value='';reset('No review loaded.');});
 filter.addEventListener('input',()=>{page=0;render();});
 previous.addEventListener('click',()=>{page--;render();});
 next.addEventListener('click',()=>{page++;render();});
 let request=0;
 // Track UI request identity separately from validation cancellation.
 for(const node of [file,pin,clear])node.addEventListener(node===file?'change':node===pin?'input':'click',()=>{request++;});
 load.addEventListener('click',async()=>{
  const ticket=++request;reset('Verifying local bytes and review identity…');
  try{const accepted=await session.load(file.files?.[0],pin.value);
   if(ticket!==request||!accepted)return;
   onBaselineChanged();render();status.textContent='Local input verified against supplied digest. Source authenticity and product acceptance are not established.';
  }catch(error){if(ticket===request){render();status.textContent=error instanceof TypeError?error.message:'Review inspection failed.';}}
 });
 const draftText=get('edition6DraftText'),draftStatus=get('edition6DraftStatus'),draftResult=get('edition6DraftResult'),
  draftExport=get('edition6DraftExport'),draftExample=get('edition6DraftExample'),draftUseSource=get('edition6DraftUseSource'),
  draftCheck=get('edition6DraftCheck'),draftClear=get('edition6DraftClear');
 if(draftText&&draftStatus&&draftResult&&draftExport&&draftExample&&draftUseSource&&draftCheck&&draftClear){
  let draftGeneration=0,editGeneration=0,importGeneration=0,formSource=null,formBundle=null;
  const history=createEdition6DraftHistory(draftText.value);
  const makeButton=(label,action)=>{const button=el('button',label);button.type='button';button.addEventListener('click',action);return button;};
  const textField=(label,parent,id,control=el('input'))=>{
   control.id=id;if(control.tagName==='INPUT')control.type='text';
   const field=el('label',label);field.htmlFor=id;field.append(control);parent.append(field);return control;
  };
  const editor=el('details');editor.append(el('summary','Visual member editor'));
  editor.append(el('p','Edit a member’s basic declaration or add a new member. Advanced fields stay in JSON. Removing a member may leave references that need review.'));
  const toolbar=el('div');toolbar.className='view-tools';
  const refresh=makeButton('Refresh from JSON',()=>refreshForm());toolbar.append(refresh);
  const undo=makeButton('Undo draft',()=>{draftText.value=history.undo();resetDraft();});
  const redo=makeButton('Redo draft',()=>{draftText.value=history.redo();resetDraft();});
  editor.append(toolbar);
  const historyTools=el('div');historyTools.className='view-tools';historyTools.append(undo,redo);
  const fields=el('div');fields.className='oaif-draft-fields';
  const identityId=textField('Contract ID',fields,'edition6VisualId');
  const identityVersion=textField('Contract version',fields,'edition6VisualVersion');
  const selector=textField('Member',fields,'edition6VisualMember',el('select'));
  const controls={};
  for(const field of editableFields){
   let input;
   if(field==='kind'||field==='access'){
    input=el('select');
    for(const value of (field==='kind'?['property','event','stream','operation']:['read','write','invoke','read-write'])){
     const option=el('option',value);option.value=value;input.append(option);
    }
   }else input=el('input');
   controls[field]=textField(field,fields,'edition6Visual_'+field,input);
  }
  editor.append(fields);
  const formActions=el('div');formActions.className='view-tools';
  const apply=makeButton('Apply to JSON',()=>applyForm(false));
  const remove=makeButton('Remove selected member',()=>applyForm(true));
  formActions.append(apply,remove);editor.append(formActions);
  const formStatus=el('p');formStatus.setAttribute('role','status');editor.append(formStatus);
  const draftLabel=root.querySelector('label[for="edition6DraftText"]')??draftText;
  const genesis=makeButton('Load annotated Genesis reference',()=>setDraft(GENESIS_EXAMPLE_TEXT));
  const importFile=el('input');importFile.type='file';importFile.accept='.json,application/json';
  const importLabel=el('label','Open local draft');importLabel.className='file-button';importLabel.append(importFile);
  const importStatus=el('p');importStatus.setAttribute('role','status');
  historyTools.append(genesis,importLabel);draftLabel.before(historyTools,importStatus,editor);
  importFile.addEventListener('change',async()=>{
   const ticket=++importGeneration,revision=editGeneration,selected=importFile.files?.[0];
   importFile.value='';
   if(!selected)return;
   importStatus.textContent='Reading local draft…';
   try{
    const recovered=await readEdition6DraftFile(selected);
    if(ticket!==importGeneration)return;
    if(revision!==editGeneration){importStatus.textContent='Draft changed while reading. Open the file again to replace it.';return;}
    setDraft(recovered.text);
    importStatus.textContent='Local draft opened; no independent source pin or admission. '+(recovered.line_endings_normalized?'Line endings normalized to LF.':'Source text retained.');
   }catch(error){if(ticket===importGeneration)importStatus.textContent=error instanceof Error?error.message:'DRAFT_OPEN_FAILED';}
  });
  const sections=el('details');sections.append(el('summary','Named types and declaration sections'));
  sections.append(el('p','Edit one schema-declared array at a time. Changes remain draft-only until checked. References are not rewritten.'));
  const sectionName=textField('Section',sections,'edition6SectionName',el('select'));
  for(const name of EDITION6_EDITABLE_SECTIONS){const option=el('option',name);option.value=name;sectionName.append(option);}
  const sectionSource=textField('Section JSON array',sections,'edition6SectionSource',el('textarea'));
  sectionSource.rows=8;sectionSource.spellcheck=false;
  const sectionStatus=el('p');sectionStatus.setAttribute('role','status');
  let sectionSnapshot=null;
  function refreshSection(){
   try{
    const bundle=draftObject(draftText.value),name=sectionName.value;
    const value=name==='contract.types'?bundle.contract.types:bundle[name];
    sectionSource.value=JSON.stringify(value??[],null,2);sectionSnapshot=draftText.value;
    sectionApply.disabled=sectionRemove.disabled=false;
    sectionStatus.textContent=value===undefined?'Section absent. Apply an array to add it.':'Editing selected section.';
   }catch(error){
    sectionSnapshot=null;sectionApply.disabled=sectionRemove.disabled=true;
    sectionStatus.textContent=error instanceof Error?error.message:'SECTION_LOAD_FAILED';
   }
  }
  function applySection(removing){
   try{
    if(sectionSnapshot!==draftText.value)throw new TypeError('DRAFT_CHANGED_REFRESH_REQUIRED');
    setDraft(editEdition6Section(draftText.value,sectionName.value,removing?null:sectionSource.value));
    refreshSection();sectionStatus.textContent='Draft updated. Check the complete bundle before export.';
   }catch(error){sectionStatus.textContent=error instanceof Error?error.message:'SECTION_EDIT_FAILED';}
  }
  const sectionApply=makeButton('Apply section',()=>applySection(false));
  const sectionRemove=makeButton('Remove section',()=>applySection(true));
  const sectionActions=el('div');sectionActions.className='view-tools';
  sectionActions.append(makeButton('Refresh section',refreshSection),sectionApply,sectionRemove);
  sections.append(sectionActions,sectionStatus);
  sectionName.addEventListener('change',refreshSection);
  sections.addEventListener('toggle',()=>{if(sections.open)refreshSection();});
  draftLabel.before(sections);
  function invalidateForm(){
   formSource=null;formBundle=null;apply.disabled=remove.disabled=true;
   formStatus.textContent='Refresh from the current JSON before editing.';
  }
  function showSelected(){
   if(!formBundle)return;
   const index=Number(selector.value),member=index===-1?{name:'',kind:'property',type:'float32',unit:'',meaning:'',access:'read'}:formBundle.contract.members[index];
   if(!member||typeof member!=='object'||editableFields.some(key=>typeof member[key]!=='string')){
    apply.disabled=remove.disabled=true;formStatus.textContent='This member must first be corrected in JSON.';return;
   }
   for(const key of editableFields)controls[key].value=member[key];
   controls.name.readOnly=index!==-1;
   apply.disabled=false;remove.disabled=index===-1;
   formStatus.textContent=index===-1?'New member: fill all fields before applying.':'Editing selected member. Existing names can be changed only in JSON.';
  }
  function refreshForm(selected=-1){
   try{
    formBundle=draftObject(draftText.value);formSource=draftText.value;
    identityId.value=typeof formBundle.contract.id==='string'?formBundle.contract.id:'';
    identityVersion.value=typeof formBundle.contract.version==='string'?formBundle.contract.version:'';
    selector.replaceChildren();const fresh=el('option','Add a new member');fresh.value='-1';selector.append(fresh);
    formBundle.contract.members.forEach((member,index)=>{
     const option=el('option',(index+1)+' · '+(typeof member?.name==='string'?member.name:'Invalid member'));option.value=String(index);selector.append(option);
    });
    selector.value=String(selected>=formBundle.contract.members.length?-1:selected);showSelected();
   }catch(error){invalidateForm();formStatus.textContent=error instanceof Error?error.message:'FORM_LOAD_FAILED';}
  }
  selector.addEventListener('change',showSelected);
  editor.addEventListener('toggle',()=>{if(editor.open&&formSource===null)refreshForm();});
  function applyForm(deleting){
   try{
    if(formSource!==draftText.value)throw new TypeError('DRAFT_CHANGED_REFRESH_REQUIRED');
    const index=Number(selector.value),values=deleting?null:Object.fromEntries(editableFields.map(key=>[key,controls[key].value]));
    if(values&&editableFields.some(key=>!values[key].trim()))throw new TypeError('Fill all member fields.');
    if(!identityId.value.trim()||!identityVersion.value.trim())throw new TypeError('Fill contract ID and version.');
    const length=formBundle.contract.members.length;
    const updated=editEdition6Draft(draftText.value,index,values,{id:identityId.value,version:identityVersion.value});
    setDraft(updated);refreshForm(deleting?-1:index===-1?length:index);
    formStatus.textContent='JSON updated. Check the draft before export.';
   }catch(error){formStatus.textContent=error instanceof Error?error.message:'FORM_EDIT_FAILED';}
  }
  const migration=el('details');migration.append(el('summary','Reversible legacy subset'));
  migration.append(el('p','Load historical source into the JSON editor separately. Enter a complete explicit name-to-meaning JSON object. No other legacy fields are converted. Keep the original file for rollback.'));
  const meaningField=textField('Explicit meanings JSON',migration,'edition6MigrationMeaning',el('textarea'));
  meaningField.rows=3;meaningField.spellcheck=false;meaningField.placeholder='{"temperature":"cabin-air-temperature"}';
  const migrationStatus=el('p');migrationStatus.setAttribute('role','status');
  const transform=restoring=>{
   try{
    const source=draftText.value;
    if(new TextEncoder().encode(source).length>MAX_REVIEW_BYTES||new TextEncoder().encode(meaningField.value).length>MAX_REVIEW_BYTES)
     throw new TypeError('DRAFT_SIZE_LIMIT');
    const input=parseStrictJson(source,{edition6Numbers:true}),meanings=parseStrictJson(meaningField.value,{edition6Numbers:true});
    const result=restoring?restoreEdition6TemperatureSubset(input,meanings):migrateEdition6TemperatureSubset(input,meanings);
    const output=JSON.stringify(result,null,2)+'\n';
    if(new TextEncoder().encode(output).length>MAX_REVIEW_BYTES)throw new TypeError('DRAFT_SIZE_LIMIT');
    setDraft(output);migrationStatus.textContent=restoring?'Historical semantic object restored; original formatting is not asserted.':'Candidate migrated. Semantic admission NOT RUN.';
   }catch(error){migrationStatus.textContent=error instanceof Error?error.message:'MIGRATION_REFUSED';}
  };
  const migrationActions=el('div');migrationActions.className='view-tools';
  migrationActions.append(makeButton('Migrate draft to Edition 6',()=>transform(false)),makeButton('Restore historical draft',()=>transform(true)));
  migration.append(migrationActions,migrationStatus);draftLabel.before(migration);
  const catalogue=el('details');catalogue.append(el('summary','Edition 6 mapping catalogue'));
  catalogue.append(el('p','Declaration metadata from the pinned schema, not implemented protocol support. Loss and inverse restrictions are shown explicitly.'));
  const catalogueQuery=textField('Search target, edition, scope or loss',catalogue,'edition6CatalogueQuery');
  const catalogueResult=el('div');catalogue.append(catalogueResult);draftText.after(catalogue);
  function renderCatalogue(){
   if(!catalogue.open)return;
   const rows=edition6CatalogueView(catalogueQuery.value);
   catalogueResult.replaceChildren(table(['Case','Target','Edition','Member kind','Scope','Loss','Inverse','Selector pattern','Example'],rows,'Catalogue · '+rows.length+' entries'));
  }
  catalogue.addEventListener('toggle',renderCatalogue);catalogueQuery.addEventListener('input',renderCatalogue);
  function resetDraft(){
   editGeneration++;draftGeneration++;draftResult.replaceChildren();draftStatus.textContent='NOT CHECKED';
   sectionSnapshot=null;sectionApply.disabled=sectionRemove.disabled=true;sectionStatus.textContent='Refresh from the current JSON before editing this section.';
   draftExport.disabled=!draftText.value.trim();
   draftExport.textContent='Export exact JSON';
   undo.disabled=!history.canUndo;redo.disabled=!history.canRedo;
   migrationStatus.textContent='';invalidateForm();
  }
  function setDraft(source){
   draftText.value=history.set(source);resetDraft();
  }
  draftText.addEventListener('input',()=>{history.set(draftText.value);resetDraft();});
  resetDraft();
  onBaselineChanged=()=>{
   draftGeneration++;draftResult.replaceChildren();draftStatus.textContent='NOT CHECKED · comparison input changed';
  };
  draftExample.addEventListener('click',()=>setDraft(SPEED_EXAMPLE_TEXT));
  draftUseSource.addEventListener('click',()=>{
   if(['EDITION6_CANDIDATE_PREVIEW','NORMATIVE_CONTRACT'].includes(session.model?.kind)&&typeof session.model.source_text==='string')setDraft(session.model.source_text);
  });
  draftClear.addEventListener('click',()=>setDraft(''));
  draftCheck.addEventListener('click',async()=>{
   const generation=++draftGeneration;
   draftStatus.textContent='CHECKING';draftResult.replaceChildren();
   try{
    const m=await analyseEdition6Draft(draftText.value);
    if(generation!==draftGeneration)return;
    draftStatus.textContent=m.structure.status+' · '+m.core.status+' · SEMANTIC_ADMISSION_NOT_RUN';
    if(m.core.scope)draftResult.append(el('p','Checked declaration subset: '+m.core.scope));
    draftResult.append(el('p','Bundle digest: '+m.bundle_digest),el('p','Contract digest: '+(m.contract_digest??'UNAVAILABLE')));
    if(m.structure.issues.length)draftResult.append(table(['Path','Code','Detail'],m.structure.issues.map(x=>[x.path||'/',x.code,x.detail]),'Structural issues'));
    if(m.core.issues.length)draftResult.append(table(['Path','Code','Detail'],m.core.issues.map(x=>[x.path||'/',x.code,x.detail]),'Core rule issues'));
    const baseline=session.model;
    if(baseline?.kind==='EDITION6_CANDIDATE_PREVIEW'){
     const before=parseStrictJson(baseline.source_text,{edition6Numbers:true});
     const after=parseStrictJson(m.source_text,{edition6Numbers:true});
     const diff=compareEdition6Bundles(before,after);
     draftResult.append(el('h4','Compatibility comparison'),el('p',diff.status+' · '+diff.member_result+' · ADMISSION_NOT_RUN'),
      el('p','Baseline SHA-256: '+baseline.source_sha256));
     if(diff.rows.length)draftResult.append(table(['Member / type','Change','Fields'],diff.rows.map(row=>[row.name,row.kind,row.fields.join(', ')]),'Declaration changes'));
     if(diff.side_sections.length)draftResult.append(table(['Section'],diff.side_sections.map(section=>[section]),'Side sections requiring reassessment'));
    }

    if(baseline?.kind==='EDITION6_RESULT_PREVIEW'&&baseline.structure.status==='RESULT_STRUCTURE_ACCEPTED'){
    const exactBundle=baseline.bundle===m.bundle_digest,exactContract=baseline.contract===m.contract_digest;
    draftResult.append(el('h4','Result subject comparison'),
     el('p','Contract identity '+(exactContract?'MATCH':'MISMATCH')+' · bundle identity '+(exactBundle?'MATCH':'MISMATCH')+' · EVIDENCE_VERIFICATION_NOT_RUN'));
   }
   const overview=edition6CandidateView(m);
    draftResult.append(table(overview.headers,overview.rows,'Members · '+overview.count));
    renderTopology(draftResult,m.topology);
   }catch(error){if(generation===draftGeneration)draftStatus.textContent=error instanceof Error?error.message:'CHECK_FAILED';}
  });
  draftExport.addEventListener('click',()=>{
   if(!draftText.value.trim())return;
   const url=URL.createObjectURL(new Blob([draftText.value],{type:'application/json'}));
   const a=el('a');a.href=url;a.download='oaif-draft.json';root.ownerDocument.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),0);
  });
 }
 render();
 return session;
}

if(typeof document!=='undefined'){
 const root=document.getElementById('oaifReviewPanel');if(root)mountReviewPanel(root);
}
