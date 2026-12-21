// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Optional engineering assistant policy. No network, filesystem, execution or deployment authority. */
export const TASKS=Object.freeze(['document-search','requirement-explanation','architecture-explanation','dependency-analysis','configuration-review','hardware-allocation','code-explanation','compiler-diagnostics','measurement-interpretation','simulation-explanation','traceability','verification-gap-explanation','test-suggestions','documentation','review-summary','configuration-proposal','source-proposal','requirement-quality','architecture-suggestions','log-summary','evidence-search']);
/* Record-level honesty marker shared by every admitted answer, offline or provider.
   House pattern: the classification travels with an explicit limitations string and a
   doesNotClaim list; neither is a review, approval or verdict, and neither upgrades the record. */
export const ASSISTANCE_CLASSIFICATION='UNVERIFIED_ASSISTANCE';
export const ASSISTANCE_CLASSIFICATION_LIMITATIONS='The classification UNVERIFIED_ASSISTANCE stamps every admitted assistant answer, offline or provider, as unverified assistance. It marks the record; it does not upgrade it.';
export const ASSISTANCE_CLASSIFICATION_DOES_NOT_CLAIM=Object.freeze(['reviewer, approver or approval','verification, conformance, certification or acceptance','a verdict that a requirement is verified or unverified','independent evidence: cited records are declared references']);
const KINDS=new Set(['configuration','requirement','source','diagnostic','measurement','simulation','notes','document']);
const MAX_ITEMS=16,MAX_TEXT=16000,MAX_TOTAL=48000,MAX_QUESTION=1000;
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const closed=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
const bounded=(v,n)=>typeof v==='string'&&v.length<=n;
const copy=v=>JSON.parse(JSON.stringify(v));
const secret=/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:api[_ -]?key|access[_ -]?token|password|passwd|secret|authorization|credential)\s*["']?\s*[:=]|bearer\s+[a-z0-9._~+\/=-]+|(?:gh[pousr]_|github_pat_|sk-)[a-z0-9_-]{8,})/i;
export function redact(text){assert(typeof text==='string','Invalid text');return secret.test(text)?'[REDACTED: potentially sensitive artifact; entire item withheld]':text;}
export function context(items){
 assert(Array.isArray(items)&&items.length<=MAX_ITEMS,'Context item limit');
 const ids=new Set();let total=0;
 return items.map(v=>{
  assert(closed(v,['id','kind','label','revision','text'])&&bounded(v.id,100)&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(v.id)&&!secret.test(v.id)&&!ids.has(v.id)&&KINDS.has(v.kind)&&bounded(v.label,160)&&bounded(v.revision,160)&&bounded(v.text,MAX_TEXT),'Invalid or oversized context item');
  ids.add(v.id);total+=v.text.length;assert(total<=MAX_TOTAL,'Context size limit');
  return {id:v.id,kind:v.kind,label:redact(v.label),revision:redact(v.revision),text:redact(v.text)};
 });
}
export function validateOutput(value,request){
 const keys=['answer','citations','uncertainty','proposal'];
 assert((closed(value,keys)||closed(value,[...keys,'classification']))&&bounded(value.answer,12000)&&bounded(value.uncertainty,2000)&&value.uncertainty.trim()&&Array.isArray(value.citations)&&value.citations.length<=MAX_ITEMS,'Invalid provider response');
 if(Object.hasOwn(value,'classification'))assert(value.classification===ASSISTANCE_CLASSIFICATION,'Provider classification must be the unverified-assistance marker');
 const ids=new Set(request.context.filter(x=>!x.text.startsWith('[REDACTED:')).map(x=>x.id));
 assert(value.citations.every(id=>typeof id==='string'&&ids.has(id))&&new Set(value.citations).size===value.citations.length,'Unadmitted citation');
 let proposal=null;
 if(value.proposal!==null){
  const p=value.proposal;
  assert(closed(p,['kind','target','before','after','rationale'])&&['notes','configuration','source'].includes(p.kind)&&bounded(p.target,100)&&bounded(p.before,MAX_TEXT)&&bounded(p.after,MAX_TEXT)&&bounded(p.rationale,2000)&&!secret.test(p.before)&&!secret.test(p.after)&&!secret.test(p.rationale),'Invalid proposal');
  assert(({documentation:'notes','configuration-proposal':'configuration','source-proposal':'source'})[request.task]===p.kind,'Proposal type is not authorized by the selected task');
  const expected=request.context.find(x=>x.id===p.target&&x.kind===p.kind&&x.text===p.before&&!x.text.startsWith('[REDACTED:'));
  assert(expected&&p.before!==p.after,'Proposal is not bound to selected context');
  proposal=copy(p);
 }
 assert(!secret.test(value.answer)&&!secret.test(value.uncertainty),'Potential secret in provider response');
 return {classification:ASSISTANCE_CLASSIFICATION,answer:value.answer,citations:value.citations.map(id=>{const {text,...ref}=request.context.find(x=>x.id===id);return ref;}),uncertainty:value.uncertainty,proposal};
}
export function validateRequest(value){
 assert(closed(value,['task','question','context'])&&TASKS.includes(value.task)&&bounded(value.question,MAX_QUESTION)&&value.question.trim()&&!secret.test(value.question),'Invalid or potentially sensitive request');
 return {task:value.task,question:value.question,context:context(value.context)};
}
export function createMockProvider(){
 return Object.freeze({id:'deterministic-mock',local:true,async respond(request,signal){
  if(signal.aborted)throw Error('Cancelled');
  const terms=request.question.toLowerCase().split(/\s+/).filter(Boolean).slice(0,20);
  const hits=request.context.filter(x=>!x.text.startsWith('[REDACTED:')).map(x=>({x,score:terms.filter(t=>x.text.toLowerCase().includes(t)||x.label.toLowerCase().includes(t)).length})).filter(v=>v.score>0).sort((a,b)=>b.score-a.score||a.x.id.localeCompare(b.x.id)).slice(0,5).map(v=>v.x);
  const excerpt=x=>{const lower=x.text.toLowerCase(),offset=terms.map(t=>lower.indexOf(t)).filter(i=>i>=0).sort((a,b)=>a-b)[0]??0;return x.label+': '+x.text.slice(Math.max(0,offset-100),offset+220);};
  const notes=request.context.find(x=>x.kind==='notes'&&!x.text.startsWith('[REDACTED:'));
  const proposal=request.task==='documentation'&&notes&&notes.text.length<MAX_TEXT-100?{kind:'notes',target:notes.id,before:notes.text,after:notes.text+'\nEngineering review draft: verify selected artifacts against controlled requirements.',rationale:'Deterministic example only; review before adding to scratch notes.'}:null;
  return {classification:ASSISTANCE_CLASSIFICATION,answer:hits.length?'Local keyword matches:\n'+hits.map(excerpt).join('\n'):'No matching admitted context. No engineering conclusion can be drawn.',citations:hits.map(x=>x.id),uncertainty:'Deterministic mock, not a language model. No verification was executed. Engineering conclusions require human review.',proposal};
 }});
}
export function createAssistant({scope,providers=[createMockProvider()],notes=null,source=null,configuration=null,now=Date.now}){
 assert(typeof scope==='function'&&typeof now==='function','Missing scope or clock adapter');
 const registry=new Map();
 for(const p of providers){assert(p&&bounded(p.id,100)&&(p.local===true||p.authorized===true)&&typeof p.respond==='function'&&!registry.has(p.id),'Only explicitly admitted provider adapters allowed');registry.set(p.id,p);}
 let identity=scope(),enabled=false,provider=null,allowNotes=false,allowSource=false,allowConfiguration=false,limit=10,used=0,preview=null,result=null,undo=null,pending=null,seq=0,audit=[];
 const record=(event,details={})=>{audit.push({event,sequence:++seq,at:now(),...details});if(audit.length>100)audit.shift();};
 function reset(){pending?.abort();pending=null;preview=null;result=null;undo=null;enabled=false;provider=null;allowNotes=false;allowSource=false;allowConfiguration=false;used=0;audit=[];}
 function sync(){const current=scope();if(current!==identity){reset();identity=current;}return identity;}
 function configure(options){sync();assert((closed(options,['enabled','provider','allowNotes','limit'])||closed(options,['enabled','provider','allowNotes','allowSource','limit'])&&typeof options.allowSource==='boolean'||closed(options,['enabled','provider','allowNotes','allowSource','allowConfiguration','limit'])&&typeof options.allowSource==='boolean'&&typeof options.allowConfiguration==='boolean')&&typeof options.enabled==='boolean'&&typeof options.allowNotes==='boolean'&&Number.isInteger(options.limit)&&options.limit>=1&&options.limit<=50&&(!options.enabled||registry.has(options.provider)),'Invalid configuration');pending?.abort();pending=null;preview=null;result=null;enabled=options.enabled;provider=enabled?registry.get(options.provider):null;allowNotes=enabled&&options.allowNotes;allowSource=enabled&&options.allowSource===true;allowConfiguration=enabled&&options.allowConfiguration===true;limit=options.limit;record(enabled?'enabled':'disabled');}
 const validUntil=()=>{const expiry=provider?.validUntil?.()??Number.MAX_SAFE_INTEGER;return Number.isSafeInteger(expiry)?expiry:0;};
 const fresh=x=>Boolean(x&&Number.isSafeInteger(now())&&now()<x.expiresAt&&now()<validUntil());
 function prepare(task,question,items){sync();assert(enabled&&provider&&!pending&&now()<validUntil(),'Assistant disabled, busy or provider admission expired');assert(TASKS.includes(task)&&bounded(question,MAX_QUESTION)&&question.trim()&&!secret.test(question),'Invalid or potentially sensitive question');const request=validateRequest({task,question,context:items});preview={id:++seq,request,expiresAt:Math.min(now()+120000,validUntil())};result=null;record('context-preview');return copy(preview);}
 async function submit(id){const bound=sync();assert(enabled&&provider&&preview?.id===id&&fresh(preview)&&!pending&&used<limit,'Missing approval, disabled, busy or quota exhausted');const request=preview.request,providerId=provider.id;preview=null;const ctrl=new AbortController();pending=ctrl;used++;record('request-approved');try{
   let abortListener;const aborted=new Promise((_,reject)=>{abortListener=()=>reject(Error('Cancelled'));ctrl.signal.addEventListener('abort',abortListener,{once:true});});
   let output;try{output=await Promise.race([provider.respond(copy(request),ctrl.signal),aborted]);}finally{ctrl.signal.removeEventListener('abort',abortListener);}
   assert(sync()===bound&&pending===ctrl&&!ctrl.signal.aborted&&now()<validUntil(),'Request cancelled or stale');
   const admitted=validateOutput(output,request);if(admitted.proposal?.kind==='configuration'){assert(configuration&&configuration.validate(admitted.proposal),'Invalid or unsupported configuration proposal');}const createdAt=now();result={id:++seq,providerId,createdAt,expiresAt:Math.min(createdAt+300000,validUntil()),...admitted};record('response-admitted');return copy(result);
  }catch{if(sync()===bound&&pending===ctrl)record('request-failed');throw Error('Provider failed, cancelled or returned invalid data; no changes applied.');}
  finally{if(pending===ctrl)pending=null;}
 }
 function cancel(){sync();pending?.abort();pending=null;preview=null;result=null;record('cancelled');}
 const changeProvenance=r=>({classification:ASSISTANCE_CLASSIFICATION,responseId:r.id,providerId:r.providerId,responseCreatedAt:r.createdAt,proposalKind:r.proposal.kind,citationCount:r.citations.length});
 function applyNotes(id){sync();assert(enabled&&allowNotes&&notes&&result?.id===id&&fresh(result)&&result.proposal?.kind==='notes','Write not authorized');const p=result.proposal,provenance=changeProvenance(result);assert(notes.read()===p.before,'Scratch notes changed; proposal stale');notes.write(p.after);undo={kind:'notes',target:p.target,before:p.before,after:p.after,provenance};result=null;record('scratch-notes-applied',provenance);}
 function applySource(id){sync();assert(enabled&&allowSource&&source&&result?.id===id&&fresh(result)&&result.proposal?.kind==='source','Source write not authorized');const p=result.proposal,provenance=changeProvenance(result);assert(source.read(p.target)===p.before,'Scratch source changed; proposal stale');source.write(p.target,p.after);undo={kind:'source',target:p.target,before:p.before,after:p.after,provenance};result=null;record('scratch-source-applied',provenance);}
 function applyConfiguration(id,mode='metadata'){sync();assert(['metadata','candidate'].includes(mode)&&enabled&&allowConfiguration&&configuration&&typeof configuration.apply==='function'&&result?.id===id&&fresh(result)&&result.proposal?.kind==='configuration','Configuration write not authorized');const p=result.proposal,provenance=changeProvenance(result);assert(configuration.validate(p)&&configuration.canApply(p,mode),'Configuration change is not eligible for assistant application');configuration.apply(p,mode);result=null;record(mode==='candidate'?'configuration-candidate-created':'configuration-metadata-applied',provenance);}
 function rollback(){sync();assert(enabled&&undo,'Rollback denied');const u=undo;if(u.kind==='notes'){assert(allowNotes&&notes&&notes.read()===u.after,'Rollback denied or stale');notes.write(u.before);}else{assert(allowSource&&source&&source.read(u.target)===u.after,'Rollback denied or stale');source.write(u.target,u.before);}undo=null;record('scratch-edit-rolled-back',u.provenance);}
 return Object.freeze({configure,prepare,submit,cancel,applyNotes,applySource,applyConfiguration,rollback,sync,close:reset,state(){sync();return {enabled,provider:provider?.id??null,used,limit,allowNotes,allowSource,allowConfiguration,busy:!!pending,providerAvailable:enabled&&now()<validUntil(),canApproveResult:fresh(result),canApprovePreview:fresh(preview),canRollback:!!undo,audit:copy(audit)};}});
}
