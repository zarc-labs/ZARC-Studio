/* Deterministic engineering analysis over explicitly admitted context.
   No network, execution, persistence or authority to attest verification. */
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const arr=x=>Array.isArray(x)?x:[];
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
    const ecus=arr(p.ecus),services=arr(p.services),links=arr(p.links),byId=new Map(ecus.map(e=>[e.id,e])),byService=new Map(services.map(s=>[s.id,s]));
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
      const load=assigned.reduce((n,s)=>n+s.cpu,0);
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
   case 'traceability':
   case 'test-suggestions':
    for(const [x,p] of reqs.slice(0,8)){
     cite(x,short(p.id,100)+': '+short(p.statement,600));
     if(request.task==='requirement-explanation')cite(x,'Declared acceptance: '+short(p.acceptance,500)+'; verification method: '+short(p.method,100)+'.');
     if(request.task==='traceability')cite(x,'Verification ID '+short(p.verificationId,100)+'; trace '+(p.tracePresent===true?'recorded':'not established')+'; evidence '+(p.evidencePresent===true?'record present':'not established')+'; integrity '+short(p.integrity,80)+'; gaps: '+arr(p.gaps).map(g=>short(g,80)).join(', ')+'.');
     if(request.task==='test-suggestions')cite(x,'NOT RUN — draft test: derive inputs, observable outputs and expected outcomes from '+short(p.acceptance,400)+'. Review boundary and invalid-input cases; record actual results independently.');
    }break;
   case 'architecture-explanation':case 'dependency-analysis':case 'configuration-review':case 'hardware-allocation':configReport(request.task);break;
   case 'code-explanation':
    for(const x of selected('source'))cite(x,short(x.label,160)+': '+x.text.split('\n').length+' lines; selected source excerpt:\n'+short(x.text,900)+'\nNo parsing, execution or behavioral proof performed.');break;
   case 'compiler-diagnostics':
    for(const x of selected('diagnostic')){const rows=x.text.split('\n').filter(l=>/\b(error|warning|note|fatal)\b/i.test(l)).slice(0,10);cite(x,rows.length?'Reported diagnostic lines:\n'+rows.map(l=>short(l,200)).join('\n'):'No recognized diagnostic markers in selected log.');}break;
   case 'measurement-interpretation':
    for(const x of selected('measurement')){const p=parse(x);if(!p)continue;const d=p.definition??{},s=p.statistics??{};cite(x,'Selected signal '+short(d.localId,100)+'; unit '+short(d.unit,80)+'; clock '+short(d.clockDomain,100)+'. Retained window samples '+(finite(p.retainedWindowSamples)?p.retainedWindowSamples:'unknown')+'; omitted from context '+(finite(p.omittedWindowSamples)?p.omittedWindowSamples:'unknown')+'.');
     for(const k of ['validSamples','retainedSamples','min','max','mean','rms','populationStdDev','recordingDroppedEvents'])if(finite(s[k]))cite(x,'Reported full-retained-signal statistic '+k+': '+s[k]+'.');}
    break;
   case 'simulation-explanation':
    for(const x of selected('simulation')){const p=parse(x);if(!p)continue;cite(x,'Synthetic scenario '+short(p.scenario,100)+'; retained frames '+(finite(p.frames)?p.frames:'unknown')+'; omitted frames '+(finite(p.dropped)?p.dropped:'unknown')+'. Acceptance NOT RUN.');if(obj(p.final))cite(x,'Reported final numeric values: '+Object.entries(p.final).filter(([,v])=>finite(v)).slice(0,12).map(([k,v])=>short(k,80)+'='+v).join(', ')+'.');}break;
   case 'review-summary':case 'documentation':
    for(const x of items.slice(0,8))cite(x,short(x.kind,80)+' — '+short(x.label,160)+'; selected excerpt: '+short(x.text,320));
    if(request.task==='documentation'){const x=selected('notes')[0];if(x){const after=x.text+'\n\nDraft engineering review (NOT RUN):\n'+lines.join('\n');if(after.length<=16000&&after!==x.text)proposal={kind:'notes',target:x.id,before:x.text,after,rationale:'Draft from explicitly selected context; human review required.'};}}break;
   case 'configuration-proposal':case 'source-proposal':
    for(const x of selected(request.task==='configuration-proposal'?'configuration':'source'))cite(x,'Selected change target: '+short(x.label,160)+'. Deterministic analysis cannot infer an engineering replacement from unrestricted natural language. Use the normal editor or a separately authorized model to draft a proposal.');break;
  }
  return {answer:(lines.length?lines.join('\n'):'No matching admitted context for this task. Select the corresponding engineering artifacts.').slice(0,12000),citations:[...citations],uncertainty:'Deterministic local analysis of selected, declared data only; not a language model. No test, build, physical measurement or safety verification was executed. Missing or omitted context may change conclusions.',proposal};
 }});
}
