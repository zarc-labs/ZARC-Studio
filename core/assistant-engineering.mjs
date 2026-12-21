// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Deterministic engineering analysis over explicitly admitted context.
   No network, execution, persistence or authority to attest verification. */
import {ASSISTANCE_CLASSIFICATION} from './assistant-policy.mjs';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const arr=x=>Array.isArray(x)?x:[];
const records=x=>arr(x).filter(obj);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const instruction=q=>{try{return JSON.parse(q);}catch{return null;}};
const str=x=>typeof x==='string'?x:'';
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const short=(x,n=320)=>str(x).slice(0,n);
const parse=x=>{try{const v=JSON.parse(x.text);return obj(v)?v:null;}catch{return null;}};
const untrusted=x=>!x.text.startsWith('[REDACTED:');
const terms=q=>[...new Set(q.toLowerCase().match(/[\p{L}\p{N}_-]{2,80}/gu)??[])].slice(0,32);
function excerpts(items,question){
 const t=terms(question);
 return items.map(x=>({x,n:t.filter(k=>(x.label+' '+x.text).toLowerCase().includes(k)).length}))
 .filter(v=>v.n).sort((a,b)=>b.n-a.n||a.x.id.localeCompare(b.x.id)).slice(0,6).map(v=>v.x);
}
/* Verification-gap explanation boundary (task: verification-gap-explanation).
   Reports declared gaps on admitted trace rows (buildTrace()/filterRows() row
   shape, as loaded by the studio host) and never renders a verdict. House
   pattern: exported limitations string and doesNotClaim list. */
export const VERIFICATION_GAP_LIMITATIONS='Verification-gap explanation is a deterministic report over explicitly admitted trace records only. Missing links remain gaps, not passing evidence. Recorded evidence values are declared references, not independently verified evidence.';
export const VERIFICATION_GAP_DOES_NOT_CLAIM=Object.freeze(['a verdict that a requirement is verified or unverified','reviewer, approver or approval','verification, conformance, certification or acceptance','independent execution, build, test or measurement results','digest binding for host session-scoped revisions']);
const GAP_MEANING=Object.freeze({MISSING_TRACE:'no trace record links this requirement to a verification ID in the loaded trace',MISSING_EVIDENCE_RECORD:'no evidence record is registered under the verification ID in the loaded trace',NO_FEATURE_LINK:'no feature links this requirement in the loaded trace',NO_DIRECT_SOURCE_TRACE:'no direct source trace is recorded for this requirement in the loaded trace'});
export function createEngineeringProvider(){
 return Object.freeze({id:'local-engineering',local:true,async respond(request,signal){
  if(signal.aborted)throw Error('Cancelled');
  const items=request.context.filter(untrusted),citations=new Set(),lines=[];
  const cite=(x,line)=>{if(lines.length<32){citations.add(x.id);lines.push(line);}};
  const selected=kind=>items.filter(x=>x.kind===kind);
  const configs=selected('configuration').map(x=>[x,parse(x)]).filter(([,p])=>p&&Array.isArray(p.ecus)&&Array.isArray(p.services));
  const reqs=selected('requirement').map(x=>[x,parse(x)]).filter(([,p])=>p);
  const configReport=task=>{
   for(const [x,p] of configs){
    const ecus=records(p.ecus),services=records(p.services),links=records(p.links),byId=new Map(ecus.map(e=>[e.id,e])),byService=new Map(services.map(s=>[s.id,s]));
    cite(x,'Declared project: '+short(p.name,100)+'; architecture '+short(p.architecture,80)+'; '+ecus.length+' ECUs, '+services.length+' services, '+links.length+' links.');
    if(task==='architecture-explanation')for(const e of ecus.slice(0,12))cite(x,short(e.id,80)+' — '+(e.enabled===true?'enabled':'not enabled')+'; assigned services '+services.filter(s=>s.ecu===e.id).length+'.');
    if(task==='dependency-analysis'||task==='configuration-review'){
     const missing=services.filter(s=>!byId.has(s.ecu)||arr(s.requires).some(id=>!byService.has(id)));
     cite(x,'Declared unresolved host/dependency references: '+missing.length+'. This is a reference check, not a runtime observation.');
     for(const s of services.filter(s=>arr(s.requires).length).slice(0,10))cite(x,short(s.id,80)+' requires '+arr(s.requires).map(v=>short(v,60)).join(', ').slice(0,300)+'.');
    }
    if(task==='hardware-allocation'||task==='configuration-review'){
     for(const e of ecus.slice(0,12)){
      const assigned=services.filter(s=>s.ecu===e.id);
      if(!finite(e.cpu)||assigned.some(s=>!finite(s.cpu))){cite(x,short(e.id,80)+': declared CPU capacity or load unavailable.');continue;}
      const load=assigned.reduce((n,s)=>n+s.cpu,0);if(!finite(load)||!finite(e.cpu-load)){cite(x,short(e.id,80)+': declared load outside numeric range.');continue;}
      cite(x,short(e.id,80)+': declared assigned CPU '+load+' / '+e.cpu+'; remaining '+(e.cpu-load)+'. No physical utilization inferred.');
     }
     if(task==='hardware-allocation')cite(x,'Review enabled status, declared simulation capability, capacity and dependency constraints before changing allocations. No physical suitability or safety approval is inferred.');
    }
   }
  };
  let proposal=null;
  switch(request.task){
   case 'document-search':for(const x of excerpts(items,request.question))cite(x,short(x.label,160)+': '+short(x.text,600));break;
   case 'requirement-explanation':
   case 'requirement-quality':
   case 'traceability':
   case 'test-suggestions':
    for(const [x,p] of reqs.slice(0,8)){
     cite(x,short(p.id,100)+': '+short(p.statement,600));
     if(request.task==='requirement-explanation')cite(x,'Declared acceptance: '+short(p.acceptance,500)+'; verification method: '+short(p.method,100)+'.');
     if(request.task==='requirement-quality'){
      const statement=str(p.statement),acceptance=str(p.acceptance);
      const ambiguous=[...new Set((statement+' '+acceptance).match(/\b(?:appropriate|adequate|reasonable|suitable|fast|easy|robust|efficient|as needed|where possible|etc)\b/gi)??[])];
      cite(x,'Draft quality review: '+(!statement.trim()?'missing statement; ':'')+(!acceptance.trim()?'missing acceptance criterion; ':'')+(!/\bshall\b/i.test(statement)?'normative SHALL not detected; ':'')+(ambiguous.length?'review potentially ambiguous terms: '+ambiguous.slice(0,8).join(', ')+'; ':'')+'check measurable conditions, boundaries, observable outcomes and verification method. This heuristic does not establish a requirements defect or modify the baseline.');
     }
     if(request.task==='traceability')cite(x,'Verification ID '+short(p.verificationId,100)+'; trace '+(p.tracePresent===true?'recorded':'not established')+'; evidence '+(p.evidencePresent===true?'record present':'not established')+'; integrity '+short(p.integrity,80)+'; gaps: '+arr(p.gaps).map(g=>short(g,80)).join(', ')+'.');
     if(request.task==='test-suggestions')cite(x,'NOT RUN — draft test: derive inputs, observable outputs and expected outcomes from '+short(p.acceptance,400)+'. Review boundary and invalid-input cases; record actual results independently.');
    }break;
   case 'verification-gap-explanation':{
    const digestBound=x=>/^sha256:[a-f0-9]{64}$/.test(x.revision);
    const broken=selected('requirement').filter(x=>!parse(x));
    if(!reqs.length&&!broken.length){lines.push('Refused: no admitted requirement trace record was supplied. "Why is this requirement unverified?" cannot be answered from empty context; select the loaded controlled trace rows. Missing links remain gaps, not passing evidence.');break;}
    for(const x of broken.slice(0,4))cite(x,'Record refused: the admitted text is not a parseable trace row, so no gap explanation was computed. This is a refusal, not a degraded answer.');
    for(const [x,p] of reqs.slice(0,8)){
     if(typeof p.id!=='string'||typeof p.verificationId!=='string'){cite(x,'Record refused: admitted trace row is missing an id or verificationId, so no gap explanation was computed. This is a refusal, not a degraded answer.');continue;}
     const evidence=short(p.recordedEvidence,100)||'unrecorded',gaps=arr(p.gaps);
     cite(x,short(p.id,100)+' (verification '+short(p.verificationId,100)+', method '+short(p.method,100)+'): recorded evidence '+evidence+'; integrity '+short(p.integrity,80)+'; revision '+short(x.revision,100)+(digestBound(x)?' is sha256 digest-bound':' is a host session revision, not digest-bound')+'.');
     if(evidence==='NOT RUN')cite(x,'Declared gap behind '+short(p.id,100)+': evidence status NOT RUN — the declared verification method has no recorded execution evidence in the loaded trace. This reports the declared gap; it is not a verdict.');
     for(const g of gaps)cite(x,'Declared gap '+short(g,80)+': '+(Object.hasOwn(GAP_MEANING,g)?GAP_MEANING[g]:'gap code not interpreted; reported as recorded')+'.');
     if(!gaps.length&&evidence!=='unrecorded'&&evidence!=='NOT RUN')cite(x,'No declared gaps on this record; recorded evidence "'+evidence+'" is a declared reference, not independently verified evidence.');
    }
    for(const x of excerpts(selected('document'),request.question))cite(x,'Indexed excerpt ('+short(x.revision,80)+', '+short(x.label,160)+'): '+short(x.text,300)+' Recorded reference only; not independently verified evidence.');
    lines.push(VERIFICATION_GAP_LIMITATIONS+' acceptance: NOT RUN.');
    break;}
   case 'architecture-explanation':case 'dependency-analysis':case 'configuration-review':case 'hardware-allocation':configReport(request.task);break;
   case 'architecture-suggestions':
    configReport('configuration-review');
    for(const [x,p] of configs){
     const ecus=records(p.ecus),services=records(p.services);
     for(const e of ecus.filter(e=>e.enabled!==true&&services.some(s=>s.ecu===e.id)).slice(0,8))cite(x,'Review services assigned to non-enabled declared ECU '+short(e.id,80)+'. Consider availability and dependency impacts before moving them.');
     for(const service of services.slice(0,8)){
      if(!finite(service.cpu)||service.cpu<0)continue;
      const candidates=ecus.filter(e=>e.id!==service.ecu&&e.enabled===true&&arr(e.capabilities).includes('simulation')&&finite(e.cpu)&&e.cpu>=0).map(e=>{const assigned=services.filter(s=>s.ecu===e.id);return {e,headroom:assigned.every(s=>finite(s.cpu)&&s.cpu>=0)?e.cpu-assigned.reduce((n,s)=>n+s.cpu,0):NaN};}).filter(v=>finite(v.headroom)&&v.headroom>=service.cpu).sort((a,b)=>b.headroom-a.headroom);
      if(candidates.length)cite(x,'Declared-capacity comparison for '+short(service.id,80)+': '+candidates.slice(0,3).map(v=>short(v.e.id,80)+' remaining after hypothetical move '+(v.headroom-service.cpu)).join('; ')+'. Not an admitted allocation; review dependencies, links, timing and safety separately.');
     }
    }break;
   case 'code-explanation':
    for(const x of selected('source'))cite(x,short(x.label,160)+': '+x.text.split('\n').length+' lines; selected source excerpt:\n'+short(x.text,900)+'\nNo parsing, execution or behavioral proof performed.');break;
   case 'compiler-diagnostics':
    for(const x of selected('diagnostic')){const rows=x.text.split('\n').filter(l=>/\b(error|warning|note|fatal)\b/i.test(l)).slice(0,10);cite(x,rows.length?'Reported diagnostic lines:\n'+rows.map(l=>short(l,200)).join('\n'):'No recognized diagnostic markers in selected log.');}break;
   case 'log-summary':
    for(const x of selected('diagnostic').concat(selected('document'))){const rows=x.text.split(/\r?\n/),counts={fatal:0,error:0,warning:0,note:0,info:0,unclassified:0},examples=[];for(const row of rows){const m=row.match(/\b(fatal|error|warning|note|info)\b/i);const k=m?m[1].toLowerCase():'unclassified';counts[k]++;if(m&&examples.length<6)examples.push(short(row,200));}cite(x,'Selected log lines '+rows.length+'; keyword categories (not verified severity): '+Object.entries(counts).map(([k,v])=>k+'='+v).join(', ')+'.');if(examples.length)cite(x,'Selected reported examples:\n'+examples.join('\n'));}break;
   case 'evidence-search':
    for(const [x,p] of reqs.slice(0,8)){cite(x,short(p.id,100)+' verification '+short(p.verificationId,100)+'; recorded status '+short(p.recordedEvidence,100)+'; integrity '+short(p.integrity,80)+'. References do not establish acceptance.');for(const v of arr(p.evidenceInputs).concat(arr(p.directTestSelectors)).filter(v=>typeof v==='string').slice(0,6))cite(x,'Recorded reference: '+short(v,250));}
    for(const x of excerpts(selected('document'),request.question))cite(x,'Indexed excerpt (unverified evidence): '+short(x.label,160)+': '+short(x.text,450));break;
   case 'measurement-interpretation':
    for(const x of selected('measurement')){const p=parse(x);if(!p)continue;const d=p.definition??{},s=p.statistics??{};cite(x,'Selected signal '+short(d.localId,100)+'; unit '+short(d.unit,80)+'; clock '+short(d.clockDomain,100)+'. Retained window samples '+(finite(p.retainedWindowSamples)?p.retainedWindowSamples:'unknown')+'; omitted from context '+(finite(p.omittedWindowSamples)?p.omittedWindowSamples:'unknown')+'.');
     for(const k of ['validSamples','retainedSamples','min','max','mean','rms','populationStdDev','recordingDroppedEvents'])if(finite(s[k]))cite(x,'Reported full-retained-signal statistic '+k+': '+s[k]+'.');}
    break;
   case 'simulation-explanation':
    for(const x of selected('simulation')){const p=parse(x);if(!p)continue;cite(x,'Synthetic scenario '+short(p.scenario,100)+'; retained frames '+(finite(p.frames)?p.frames:'unknown')+'; omitted frames '+(finite(p.dropped)?p.dropped:'unknown')+'. Acceptance NOT RUN.');if(obj(p.final))cite(x,'Reported final numeric values: '+Object.entries(p.final).filter(([,v])=>finite(v)).slice(0,12).map(([k,v])=>short(k,80)+'='+v).join(', ')+'.');}break;
   case 'review-summary':case 'documentation':
    for(const x of items.slice(0,8))cite(x,short(x.kind,80)+' — '+short(x.label,160)+'; selected excerpt: '+short(x.text,320));
    if(request.task==='documentation'){const x=selected('notes')[0];if(x){const after=x.text+'\n\nDraft engineering review (NOT RUN):\n'+lines.join('\n');if(after.length<=16000&&after!==x.text)proposal={kind:'notes',target:x.id,before:x.text,after,rationale:'Draft from explicitly selected context; human review required.'};}}break;
   case 'configuration-proposal':{
    const x=selected('configuration'),cmd=instruction(request.question);
    if(x.length!==1||!exact(cmd,['name'])||typeof cmd.name!=='string'||!cmd.name.trim()||cmd.name.trim()!==cmd.name||cmd.name.length>100){for(const v of x)cite(v,'For a deterministic display-name proposal, select exactly one configuration and enter a JSON object with the single name field. Broader engineering changes require an authorized model or normal editor.');break;}
    const p=parse(x[0]);if(p&&typeof p.name==='string'&&p.name!==cmd.name){const after=JSON.stringify({...p,name:cmd.name},null,2);if(after.length<=16000){cite(x[0],'Draft display-name change only: '+short(p.name,100)+' → '+cmd.name+'. Separate approval and domain admission required.');proposal={kind:'configuration',target:x[0].id,before:x[0].text,after,rationale:'Exact operator-specified display-name draft; no engineering field changes.'};}}break;}
   case 'source-proposal':{
    const x=selected('source'),cmd=instruction(request.question);
    if(x.length!==1||!exact(cmd,['find','replace'])||typeof cmd.find!=='string'||!cmd.find.length||cmd.find.length>512||typeof cmd.replace!=='string'||cmd.replace.length>512||cmd.find===cmd.replace){for(const v of x)cite(v,'Select exactly one scratch source and enter a JSON object with find and replace fields for an exact, unique literal replacement. No inferred code changes.');break;}
    const v=x[0],offset=v.text.indexOf(cmd.find);if(offset<0||v.text.indexOf(cmd.find,offset+1)>=0){cite(v,'Literal replacement refused: expected exactly one matching occurrence.');break;}
    const after=v.text.slice(0,offset)+cmd.replace+v.text.slice(offset+cmd.find.length);
    if(after.length<=16000){cite(v,'One literal replacement proposed at character offset '+offset+'. No compile or execution performed.');proposal={kind:'source',target:v.id,before:v.text,after,rationale:'Exact operator-specified scratch replacement; separate approval required.'};}break;}
  }
  return {classification:ASSISTANCE_CLASSIFICATION,answer:(lines.length?lines.join('\n'):'No matching admitted context for this task. Select the corresponding engineering artifacts.').slice(0,12000),citations:[...citations],uncertainty:'Deterministic local analysis of selected, declared data only; not a language model. No test, build, physical measurement or safety verification was executed. Missing or omitted context may change conclusions.',proposal};
 }});
}
