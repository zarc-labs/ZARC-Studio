// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
export function buildTrace(register, trace, evidence, features, baseline, applicability=null) {
  function index(items,key,label) {
    if(!Array.isArray(items)) throw Error(`${label}: expected array`);
    const map=new Map();
    for(const row of items) {
      const id=row?.[key];
      if(typeof id!=="string"||!id.trim()||map.has(id)) throw Error(`${label}: invalid or duplicate ${key}: ${id}`);
      map.set(id,row);
    }
    return map;
  }
  const req=index(register.requirements,"id","requirements");
  const ver=index(register.requirements,"verification_id","verification IDs");
  const links=index(trace.records,"requirement_id","trace");
  const results=index(evidence.records,"verification_id","evidence");
  const caps=index(features.features,"id","features");
  if(!Array.isArray(baseline.ids?.requirements)) throw Error("baseline requirement IDs missing");
  if(!Array.isArray(baseline.ids.clauses)) throw Error("baseline clause IDs missing");
  const upstream=new Set(baseline.ids.requirements);
  const clauses=new Set(baseline.ids.clauses);
  if(upstream.size!==baseline.ids.requirements.length||clauses.size!==baseline.ids.clauses.length||[...clauses].some(id=>upstream.has(id))) throw Error("duplicate baseline obligation IDs");
  const obligations=new Set([...upstream,...clauses]);
  for(const [id,t] of links) {
    const r=req.get(id);
    if(!r||t.verification_id!==r.verification_id||t.method!==r.method||t.evidence!==r.evidence) throw Error(`inconsistent trace: ${id}`);
  }
  for(const id of results.keys()) if(!ver.has(id)) throw Error(`orphan evidence: ${id}`);
  const reverse=new Map([...req.keys()].map(id=>[id,[]]));
  const baselineReverse=new Map([...obligations].map(id=>[id,[]]));
  // Feature relationships are discovery context, never direct allocations.
  // Only the independently identity-checked applicability ledger may supply direct links.
  const directByLocal=new Map([...req.keys()].map(id=>[id,[]]));
  const directByUpstream=new Map();
  if(applicability!==null){
    if(applicability.authority!=="CANDIDATE ONLY"||!(applicability.byId instanceof Map)||applicability.byId.size!==obligations.size) throw Error("invalid direct applicability");
    for(const id of obligations){
      const a=applicability.byId.get(id);
      if(!a||a.id!==id||a.kind!==(clauses.has(id)?"clause":"requirement")||!["APPLICABLE","PARTIAL","NOT_APPLICABLE","PENDING"].includes(a.disposition)||
         !Array.isArray(a.studio_requirement_ids)||new Set(a.studio_requirement_ids).size!==a.studio_requirement_ids.length||
         a.studio_requirement_ids.some(local=>!req.has(local))||
         Boolean(a.studio_requirement_ids.length)!==["APPLICABLE","PARTIAL"].includes(a.disposition)) throw Error("invalid direct applicability: "+id);
      directByUpstream.set(id,a);
      for(const local of a.studio_requirement_ids) directByLocal.get(local).push(id);
    }
  }
  const indexes={features:new Map(),upstream:new Map(),featureUpstream:new Map(),verificationIds:new Map(),candidateTests:new Map(),supportingDocs:new Map(),recordedEvidenceInputs:new Map(),directSources:new Map(),directSourceAnchors:new Map(),directTests:new Map(),directDesigns:new Map(),directWorkflows:new Map()};
  function add(map,key,id){
    if(typeof key!=="string"||!key.trim()) throw Error("invalid reverse trace key");
    if(!map.has(key)) map.set(key,new Set());
    map.get(key).add(id);
  }
  for(const f of caps.values()){
    if(!Array.isArray(f.requirements)||!Array.isArray(f.baseline)||!Array.isArray(f.tests)||!Array.isArray(f.docs)) throw Error(`invalid feature: ${f.id}`);
    for(const values of [f.requirements,f.baseline,f.tests,f.docs]) if(new Set(values).size!==values.length) throw Error(`duplicate feature link: ${f.id}`);
    for(const id of new Set(f.requirements)){
      if(!reverse.has(id)) throw Error(`unknown Studio requirement: ${id}`);
      reverse.get(id).push(f.id);
    }
    for(const id of new Set(f.baseline)){
      if(!baselineReverse.has(id)) throw Error(`unknown baseline requirement: ${id}`);
      baselineReverse.get(id).push(f.id);
    }
  }
  const rows=[...req.values()].map(r=>{
    const e=results.get(r.verification_id);
    const featureIds=reverse.get(r.id).sort();
    const featureUpstreamIds=[...new Set(featureIds.flatMap(id=>caps.get(id).baseline))].sort();
    const directUpstreamIds=applicability===null?null:directByLocal.get(r.id).sort();
    const tests=[...new Set(featureIds.flatMap(id=>caps.get(id).tests))].sort();
    const docs=[...new Set(featureIds.flatMap(id=>caps.get(id).docs))].sort();
    const evidenceInputs=Object.keys(e?.source?.files??{}).sort();
    add(indexes.verificationIds,r.verification_id,r.id);
    for(const id of featureIds) add(indexes.features,id,r.id);
    for(const id of featureUpstreamIds) add(indexes.featureUpstream,id,r.id);
    for(const id of directUpstreamIds??[]) add(indexes.upstream,id,r.id);
    for(const path of tests) add(indexes.candidateTests,path,r.id);
    for(const path of docs) add(indexes.supportingDocs,path,r.id);
    for(const path of evidenceInputs) add(indexes.recordedEvidenceInputs,path,r.id);
    const sourceTrace=links.get(r.id)?.source_trace??null;
    const directSourcePaths=[...new Set((sourceTrace?.source??[]).map(x=>x.path))].sort();
    const directTestSelectors=(sourceTrace?.tests??[]).map(x=>x.path+"::"+x.selector).sort();
    for(const a of sourceTrace?.source??[]){add(indexes.directSources,a.path,r.id);add(indexes.directSourceAnchors,a.path+"::"+a.selector,r.id);}
    for(const key of directTestSelectors)add(indexes.directTests,key,r.id);
    if(sourceTrace){add(indexes.directDesigns,sourceTrace.design.path,r.id);add(indexes.directWorkflows,sourceTrace.workflow.path+"::"+sourceTrace.workflow.job,r.id);}
    return {
      id:r.id,domain:r.domain,statement:r.statement,acceptance:r.acceptance,
      verificationId:r.verification_id,method:r.method,status:r.status,recordedEvidence:r.evidence,
      tracePresent:links.has(r.id),evidencePresent:!!e,evidenceRecord:e?JSON.parse(JSON.stringify(e)):null,
      featureIds,featureUpstreamIds,directUpstreamIds,tests,docs,evidenceInputs,sourceTrace,directSourcePaths,directTestSelectors,
      gaps:[...(!links.has(r.id)?["MISSING_TRACE"]:[]),...(!e?["MISSING_EVIDENCE_RECORD"]:[]),...(!featureIds.length?["NO_FEATURE_LINK"]:[]),...(!sourceTrace?["NO_DIRECT_SOURCE_TRACE"]:[])],
      integrity:e?"NOT CHECKED":"NO RECORD"
    };
  }).sort((a,b)=>a.id.localeCompare(b.id));
  const upstreamRows=[...baselineReverse].map(([id,ids])=>({id,kind:clauses.has(id)?"clause":"requirement",featureIds:ids.sort(),featureStudioRequirementIds:[...(indexes.featureUpstream.get(id)??[])].sort(),studioRequirementIds:applicability===null?null:[...(directByUpstream.get(id)?.studio_requirement_ids??[])].sort(),directDisposition:directByUpstream.get(id)?.disposition??"UNAVAILABLE",disposition:ids.length?"FEATURE LINK ONLY":"NO FEATURE LINK"})).sort((a,b)=>a.id.localeCompare(b.id));
  const reverseIndexes=Object.fromEntries(Object.entries(indexes).map(([name,map])=>[name,Object.fromEntries([...map].sort(([a],[b])=>a.localeCompare(b)).map(([key,ids])=>[key,[...ids].sort()]))]));
  return {version:register.version,traceStatus:trace.status,upstreamAllocation:trace.upstream_allocation,upstreamApproval:baseline.approval?.status??"UNKNOWN",
    rows,upstreamRows,reverse:reverseIndexes,directApplicability:applicability===null?"UNAVAILABLE":"CANDIDATE ONLY",counts:{requirements:rows.length,traceRecords:links.size,evidenceRecords:results.size,missingTrace:rows.filter(r=>!r.tracePresent).length,directSourceLinked:rows.filter(r=>r.sourceTrace!==null).length,missingEvidence:rows.filter(r=>!r.evidencePresent).length,noFeatureLink:rows.filter(r=>!r.featureIds.length).length,upstreamRequirements:upstream.size,upstreamLinked:upstreamRows.filter(r=>r.kind==="requirement"&&r.featureIds.length).length,upstreamClauses:clauses.size,upstreamClausesLinked:upstreamRows.filter(r=>r.kind==="clause"&&r.featureIds.length).length}};
}

export function filterRows(rows,{query="",domain="",gap=""}={}){
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(r=>(!domain||r.domain===domain)&&(!gap||r.gaps.includes(gap))&&words.every(w=>[r.id,r.domain,r.statement,r.acceptance,r.verificationId,...r.featureIds,...r.featureUpstreamIds,...(r.directUpstreamIds??[]),...r.tests,...r.docs,...r.evidenceInputs,...r.directSourcePaths,...r.directTestSelectors].join(" ").toLowerCase().includes(w)));
}

export function exportCsv(rows){
  const fields=["id","domain","statement","acceptance","verificationId","method","status","recordedEvidence","tracePresent","evidencePresent","featureIds","featureUpstreamIds","directUpstreamIds","tests","docs","evidenceInputs","directSourcePaths","directTestSelectors","gaps","integrity"];
  const cell=v=>{
    let s=Array.isArray(v)?v.join("; "):String(v??"");
    if(/^[\s]*[=+\-@]|^[\t\r\n]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return fields.map(cell).join(",")+"\r\n"+rows.map(r=>fields.map(k=>cell(r[k])).join(",")).join("\r\n")+"\r\n";
}
