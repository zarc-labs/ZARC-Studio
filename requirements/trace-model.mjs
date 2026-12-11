export function buildTrace(register, trace, evidence, features, baseline) {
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
  const upstream=new Set(baseline.ids.requirements);
  if(upstream.size!==baseline.ids.requirements.length) throw Error("duplicate baseline requirement IDs");
  for(const [id,t] of links) {
    const r=req.get(id);
    if(!r||t.verification_id!==r.verification_id||t.method!==r.method||t.evidence!==r.evidence) throw Error(`inconsistent trace: ${id}`);
  }
  for(const id of results.keys()) if(!ver.has(id)) throw Error(`orphan evidence: ${id}`);
  const reverse=new Map([...req.keys()].map(id=>[id,[]]));
  const baselineReverse=new Map([...upstream].map(id=>[id,[]]));
  for(const f of caps.values()){
    if(!Array.isArray(f.requirements)||!Array.isArray(f.baseline)||!Array.isArray(f.tests)) throw Error(`invalid feature: ${f.id}`);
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
    return {
      id:r.id,domain:r.domain,statement:r.statement,acceptance:r.acceptance,
      verificationId:r.verification_id,method:r.method,status:r.status,recordedEvidence:r.evidence,
      tracePresent:links.has(r.id),evidencePresent:!!e,evidenceRecord:e?JSON.parse(JSON.stringify(e)):null,
      featureIds,tests:[...new Set(featureIds.flatMap(id=>caps.get(id).tests))].sort(),
      gaps:[...(!links.has(r.id)?["MISSING_TRACE"]:[]),...(!e?["MISSING_EVIDENCE_RECORD"]:[]),...(!featureIds.length?["NO_FEATURE_LINK"]:[])],
      integrity:e?"NOT CHECKED":"NO RECORD"
    };
  }).sort((a,b)=>a.id.localeCompare(b.id));
  const upstreamRows=[...baselineReverse].map(([id,ids])=>({id,featureIds:ids.sort(),disposition:ids.length?"FEATURE LINK ONLY":"NO FEATURE LINK"})).sort((a,b)=>a.id.localeCompare(b.id));
  return {version:register.version,traceStatus:trace.status,upstreamAllocation:trace.upstream_allocation,upstreamApproval:baseline.approval?.status??"UNKNOWN",
    rows,upstreamRows,counts:{requirements:rows.length,traceRecords:links.size,evidenceRecords:results.size,missingTrace:rows.filter(r=>!r.tracePresent).length,missingEvidence:rows.filter(r=>!r.evidencePresent).length,noFeatureLink:rows.filter(r=>!r.featureIds.length).length,upstreamRequirements:upstream.size,upstreamLinked:upstreamRows.filter(r=>r.featureIds.length).length}};
}

export function filterRows(rows,{query="",domain="",gap=""}={}){
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(r=>(!domain||r.domain===domain)&&(!gap||r.gaps.includes(gap))&&words.every(w=>[r.id,r.domain,r.statement,r.acceptance,r.verificationId,...r.featureIds,...r.tests].join(" ").toLowerCase().includes(w)));
}

export function exportCsv(rows){
  const fields=["id","domain","statement","acceptance","verificationId","method","status","recordedEvidence","tracePresent","evidencePresent","featureIds","tests","gaps","integrity"];
  const cell=v=>{
    let s=Array.isArray(v)?v.join("; "):String(v??"");
    if(/^[\s]*[=+\-@]|^[\t\r\n]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return fields.map(cell).join(",")+"\r\n"+rows.map(r=>fields.map(k=>cell(r[k])).join(",")).join("\r\n")+"\r\n";
}
