/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {inspectPinnedReview,ENFORCED_TARGET,OAIF_2_0_0_DISPOSITION} from '../lab/oaif-review-inspection.mjs';
import {openOaifContract} from './oaif5-contract.mjs';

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

// Different record families must not be reinterpreted as a new dialect. The preview
// parse is only a dispatcher: WHICH dialect the release admits is decided by
// studio/oaif5-contract.mjs against the carried grammar bytes, never by a dialect
// constant restated here. Restating one is exactly what made this panel refuse
// `oaif/3.0.0`, the only declaration format the OAIF 6.0.0 release writes.
export async function inspectPinnedInput(bytes,pin){
 let preview;
 try{preview=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 catch{throw new TypeError('Invalid local JSON record.');}
 if(preview&&Object.hasOwn(preview,'format')){
  try{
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
  if(!m)return;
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
 render();
 return session;
}

if(typeof document!=='undefined'){
 const root=document.getElementById('oaifReviewPanel');if(root)mountReviewPanel(root);
}
