/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {inspectPinnedReview,ENFORCED_TARGET,OAIF_2_0_0_DISPOSITION} from '../lab/oaif-review-inspection.mjs';
import {openOaifContract} from './oaif5-contract.mjs';
import {decodeSourceBytes,parseStrictJson,sha256Hex} from '../core/oaif-canonical.mjs';
import {EDITION6_SOURCE,SPEED_EXAMPLE_TEXT,checkEdition6Structure,edition6CanonicalText,checkEdition6CoreRules,compareEdition6Bundles,checkEdition6ResultStructure} from './edition6-candidate-schema.mjs';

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
  source_pin_verified:true,admission:'NOT_RUN',qualification:'NOT_RUN'};
}
export async function analyseEdition6Draft(source){
 const bytes=new TextEncoder().encode(source);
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
   return {kind:'NORMATIVE_CONTRACT',...contract.inspect()};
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
 function render(){
  const m=session.model;
  result.replaceChildren();filter.disabled=previous.disabled=next.disabled=!m;
  const useSource=get('edition6DraftUseSource');if(useSource)useSource.disabled=m?.kind!=='EDITION6_CANDIDATE_PREVIEW';
  if(!m)return;
  if(m.kind==='EDITION6_CANDIDATE_PREVIEW'){
   const v=edition6CandidateView(m,filter.value,page);page=v.page;
   result.append(el('h3',m.identity+' · '+m.revision));
   result.append(el('p',m.format+' · '+m.structure.status+' · '+m.core.status+' · SEMANTIC_ADMISSION_NOT_RUN'));
   result.append(el('p','Source SHA-256: '+m.source_sha256));
   result.append(el('p','OAIF revision: '+EDITION6_SOURCE.revision));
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
 function reset(message){session.clear();page=0;filter.value='';render();status.textContent=message;}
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
   render();status.textContent='Local input verified against supplied digest. Source authenticity and product acceptance are not established.';
  }catch(error){if(ticket===request){render();status.textContent=error instanceof TypeError?error.message:'Review inspection failed.';}}
 });
 const draftText=get('edition6DraftText'),draftStatus=get('edition6DraftStatus'),draftResult=get('edition6DraftResult'),
  draftExport=get('edition6DraftExport'),draftExample=get('edition6DraftExample'),draftUseSource=get('edition6DraftUseSource'),
  draftCheck=get('edition6DraftCheck'),draftClear=get('edition6DraftClear');
 if(draftText&&draftStatus&&draftResult&&draftExport&&draftExample&&draftUseSource&&draftCheck&&draftClear){
  let draftGeneration=0;
  function resetDraft(){
   draftGeneration++;draftResult.replaceChildren();draftStatus.textContent='NOT CHECKED';
   draftExport.disabled=!draftText.value.trim();
  }
  function setDraft(source){
   draftText.value=source;resetDraft();
  }
  draftText.addEventListener('input',resetDraft);
  draftExample.addEventListener('click',()=>setDraft(SPEED_EXAMPLE_TEXT));
  draftUseSource.addEventListener('click',()=>{
   if(session.model?.kind==='EDITION6_CANDIDATE_PREVIEW')setDraft(session.model.source_text);
  });
  draftClear.addEventListener('click',()=>setDraft(''));
  draftCheck.addEventListener('click',async()=>{
   const generation=++draftGeneration;
   draftStatus.textContent='CHECKING';draftResult.replaceChildren();
   try{
    const m=await analyseEdition6Draft(draftText.value);
    if(generation!==draftGeneration)return;
    draftStatus.textContent=m.structure.status+' · '+m.core.status+' · SEMANTIC_ADMISSION_NOT_RUN';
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

    const overview=edition6CandidateView(m);
    draftResult.append(table(overview.headers,overview.rows,'Members · '+overview.count));
   }catch(error){if(generation===draftGeneration)draftStatus.textContent=error instanceof Error?error.message:'CHECK_FAILED';}
  });
  draftExport.addEventListener('click',()=>{
   if(!draftText.value.trim())return;
   const url=URL.createObjectURL(new Blob([draftText.value],{type:'application/json'}));
   const a=el('a');a.href=url;a.download='oaif6-draft.json';root.ownerDocument.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),0);
  });
 }
 render();
 return session;
}

if(typeof document!=='undefined'){
 const root=document.getElementById('oaifReviewPanel');if(root)mountReviewPanel(root);
}
