// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {importDraftJSON} from '../requirements/draft-model.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';
// Offline functional safety engineering records; no qualification or approval inference.
const SCHEMA='zarc-studio.safety-project/1';
export const MAX_SAFETY_BYTES=1000000;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=m=>{throw new Error('Safety project: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
function array(a,label,max=1000){if(!Array.isArray(a)||a.length>max)fail('invalid '+label);return a}
function unique(a,label){const ids=new Set();for(const x of a){if(!id(x)||ids.has(x))fail('invalid or duplicate '+label);ids.add(x)}return ids}
function refs(a,known,label){for(const x of unique(array(a,label),label))if(!known.has(x))fail('unresolved '+label+': '+x)}
function checkSize(s){if(typeof s!=='string'||new TextEncoder().encode(s).length>MAX_SAFETY_BYTES)fail('input exceeds UTF-8 byte limit or is not text')}
export function createSafetyProject({projectId,title,scope,vehicleProjectSha256}={}){
 return validateSafetyProject({schema:SCHEMA,projectId,title,scope,vehicleProjectSha256,revision:0,items:[],hazards:[],goals:[]});
}
export function validateSafetyProject(p){
 if(!exact(p,['schema','projectId','title','scope','vehicleProjectSha256','revision','items','hazards','goals'])||p.schema!==SCHEMA||!id(p.projectId)||!text(p.title,128)||!text(p.scope)||!digest(p.vehicleProjectSha256)||!Number.isSafeInteger(p.revision)||p.revision<0)fail('invalid configuration or unsupported schema');
 const items=array(p.items,'items'),hazards=array(p.hazards,'hazards'),goals=array(p.goals,'goals');
 const itemIds=unique(items.map(x=>x?.id),'item ID'),hazardIds=unique(hazards.map(x=>x?.id),'hazard ID');
 unique(goals.map(x=>x?.id),'goal ID');
 for(const item of items){
  if(!exact(item,['id','name','function','boundary','assumptions'])||!text(item.name,128)||!text(item.function)||!text(item.boundary)||!text(item.assumptions))fail('invalid item definition');
 }
 for(const h of hazards){
  if(!exact(h,['id','itemId','description','operatingSituation','consequence','assessment'])||!itemIds.has(h.itemId)||!text(h.description)||!text(h.operatingSituation)||!text(h.consequence))fail('invalid hazard or item reference');
  if(h.assessment!==null){
   const a=h.assessment;
   if(!exact(a,['severity','exposure','controllability','rationale','proposedClassification'])||!['S0','S1','S2','S3'].includes(a.severity)||!['E0','E1','E2','E3','E4'].includes(a.exposure)||!['C0','C1','C2','C3'].includes(a.controllability)||!text(a.rationale)||![null,'QM','ASIL-A','ASIL-B','ASIL-C','ASIL-D'].includes(a.proposedClassification))fail('invalid advisory hazard assessment');
  }
 }
 for(const g of goals){
  if(!exact(g,['id','statement','hazardIds','requirementIds','architectureRefs','evidenceRefs'])||!text(g.statement))fail('invalid safety goal');
  refs(g.hazardIds,hazardIds,'hazard reference');
  if(!g.hazardIds.length)fail('goal requires a hazard reference');
  for(const key of ['requirementIds','architectureRefs','evidenceRefs']){
   const list=array(g[key],key);
   if(list.some(x=>!text(x,256))||new Set(list).size!==list.length)fail('invalid or duplicate '+key);
  }
  if(g.requirementIds.some(x=>!/^PRQ-[A-Z0-9][A-Z0-9-]{0,62}$/.test(x)))fail('goal must reference project requirement IDs only');
 }
 checkSize(JSON.stringify(p));
 return copy(p);
}
export function parseSafetyProject(s){checkSize(s);return validateSafetyProject(JSON.parse(s))}
export function serializeSafetyProject(p){const s=JSON.stringify(validateSafetyProject(p),null,2);checkSize(s);return s}
export function addSafetyRecord(p,collection,record,expectedRevision){
 const n=validateSafetyProject(p);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!['items','hazards','goals'].includes(collection))fail('unknown collection');
 n[collection].push(copy(record));n.revision++;
 return validateSafetyProject(n);
}
export function safetyProjectReport(p,{vehicleProjectSha256=null}={}){
 const n=validateSafetyProject(p);
 if(vehicleProjectSha256!==null&&!digest(vehicleProjectSha256))fail('invalid comparison digest');
 const linked=new Set(n.goals.flatMap(g=>g.hazardIds));
 return {schema:'zarc-studio.safety-report/1',projectId:n.projectId,revision:n.revision,
  vehicleProjectSha256:n.vehicleProjectSha256,
  vehicleIdentityCheck:vehicleProjectSha256===null?'NOT CHECKED':vehicleProjectSha256===n.vehicleProjectSha256?'DIGEST MATCH':'DIGEST MISMATCH',
  counts:{items:n.items.length,hazards:n.hazards.length,goals:n.goals.length},
  unassessedHazards:n.hazards.filter(h=>h.assessment===null).map(h=>h.id).sort(),
  hazardsWithoutGoal:n.hazards.filter(h=>!linked.has(h.id)).map(h=>h.id).sort(),
  goalsWithoutRequirements:n.goals.filter(g=>!g.requirementIds.length).map(g=>g.id).sort(),
  goalsWithoutArchitecture:n.goals.filter(g=>!g.architectureRefs.length).map(g=>g.id).sort(),
  goalsWithoutEvidence:n.goals.filter(g=>!g.evidenceRefs.length).map(g=>g.id).sort(),
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',classification:'USER-PROPOSED ONLY',
  limitations:'External links are declarations only. No ASIL calculation, certification, authorization, or safety verdict.'};
}

export const MAX_SAFETY_EDITS=100;
export function editSafetyRecords(p,expectedRevision,operations){
 const n=validateSafetyProject(p);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!Array.isArray(operations)||operations.length===0||operations.length>MAX_SAFETY_EDITS)fail('invalid edit count');
 checkSize(JSON.stringify(operations));
 const touched=new Set();
 for(const op of operations){
  if(!plain(op)||!['add','replace','remove'].includes(op.action)||!['items','hazards','goals'].includes(op.collection)||!id(op.id))fail('invalid edit operation');
  const removing=op.action==='remove';
  if(!exact(op,removing?['action','collection','id']:['action','collection','id','record']))fail('invalid edit fields');
  const key=op.collection+':'+op.id;
  if(touched.has(key))fail('duplicate edit target');
  touched.add(key);
  const a=n[op.collection],i=a.findIndex(r=>r.id===op.id);
  if(op.action==='add'&&i!==-1)fail('record already exists');
  if(op.action!=='add'&&i===-1)fail('record not found');
  if(removing){a.splice(i,1);continue}
  if(!plain(op.record)||op.record.id!==op.id)fail('record ID mismatch');
  if(op.action==='add')a.push(copy(op.record));else a[i]=copy(op.record);
 }
 n.revision++;
 // The entire candidate is validated before it is returned. A related set
 // of records may be removed together; dangling references are never admitted.
 return validateSafetyProject(n);
}
export function parseSafetyEdits(s){
 checkSize(s);const v=JSON.parse(s);
 if(!exact(v,['schema','expectedRevision','operations'])||v.schema!=='zarc-studio.safety-edits/1'||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0)fail('invalid edit document');
 return v;
}

export function haraReviewReport(p,requirementsDraft=null){
 const n=validateSafetyProject(p);
 let draft=null;
 if(requirementsDraft!==null){
  if(typeof requirementsDraft!=='string'||new TextEncoder().encode(requirementsDraft).length>1000000)fail('requirements draft byte limit or invalid text');
  draft=importDraftJSON(requirementsDraft);
 }
 const known=draft===null?null:new Map(draft.records.map(r=>[r.id,r]));
 let charged=0;
 const charge=value=>{charged+=new TextEncoder().encode(JSON.stringify(value)).length;if(charged>MAX_SAFETY_BYTES)fail('review output byte limit');return value};
 const sorted=xs=>[...xs].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const goalsByHazard=new Map(n.hazards.map(h=>[h.id,[]]));
 for(const g of sorted(n.goals))for(const hazardId of g.hazardIds)goalsByHazard.get(hazardId).push(g.id);
 const hazardsByItem=new Map(n.items.map(i=>[i.id,[]]));
 const hazards=sorted(n.hazards).map(h=>{
  hazardsByItem.get(h.itemId).push(h.id);
  const a=h.assessment,goalIds=goalsByHazard.get(h.id),gaps=[];
  if(a===null)gaps.push('ASSESSMENT_MISSING');
  else if(a.proposedClassification===null)gaps.push('CLASSIFICATION_NOT_PROPOSED');
  if(!goalIds.length)gaps.push('GOAL_MISSING');
  return charge({id:h.id,itemId:h.itemId,description:h.description,operatingSituation:h.operatingSituation,consequence:h.consequence,assessment:a,goalIds,gaps,classificationStatus:a?.proposedClassification?'USER_PROPOSED':'NOT_PROPOSED',review:'INDEPENDENT REVIEW REQUIRED'});
 });
 const items=sorted(n.items).map(i=>charge({id:i.id,name:i.name,hazardIds:hazardsByItem.get(i.id),gaps:hazardsByItem.get(i.id).length?[]:['HAZARD_IDENTIFICATION_MISSING']}));
 const goals=sorted(n.goals).map(g=>{
  const requirementLinks=[...g.requirementIds].sort().map(id=>{
   const r=known?.get(id);
   return charge({id,state:known===null?'NOT_CHECKED':r?'PRESENT_IN_SUPPLIED_DRAFT':'MISSING_IN_SUPPLIED_DRAFT',allocations:r?r.links.filter(l=>l.kind==='allocation').map(l=>l.target).sort():[]});
  });
  const gaps=[];
  if(!requirementLinks.length)gaps.push('REQUIREMENT_LINK_MISSING');
  if(requirementLinks.some(r=>r.state==='MISSING_IN_SUPPLIED_DRAFT'))gaps.push('REQUIREMENT_REFERENCE_UNRESOLVED');
  if(requirementLinks.some(r=>r.state==='NOT_CHECKED'))gaps.push('REQUIREMENT_REFERENCE_NOT_CHECKED');
  if(!g.architectureRefs.length)gaps.push('ARCHITECTURE_LINK_MISSING');
  if(!g.evidenceRefs.length)gaps.push('EVIDENCE_LINK_MISSING');
  const row=charge({id:g.id,statement:g.statement,hazardIds:[...g.hazardIds].sort(),architectureRefs:[...g.architectureRefs].sort(),evidenceRefs:[...g.evidenceRefs].sort(),gaps});
  return {...row,requirementLinks};
 });
 const report={schema:'zarc-studio.hara-review/1',projectId:n.projectId,revision:n.revision,vehicleProjectSha256:n.vehicleProjectSha256,
  requirementsDraft:draft===null?null:{revision:draft.revision,state:draft.state,recordCount:draft.records.length,identity:'CALLER_SUPPLIED; NOT AUTHENTICATED'},
  items,hazards,goals,openRecords:[...items,...hazards,...goals].filter(r=>r.gaps.length).length,
  classification:'USER-PROPOSED ONLY',review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',
  limitations:'Presence checks only; no independent approval, ASIL determination, methodology validation, architecture or evidence verification.'};
 checkSize(JSON.stringify(report));
 return report;
}


// Compare caller-supplied offline revisions; dependencies are declarations,
// not verified safety evidence. Object key order is irrelevant; array order
// is conservatively treated as a change.
export function safetyChangeImpact(before,after){
 const a=validateSafetyProject(before),b=validateSafetyProject(after);
 if(a.projectId!==b.projectId||b.revision<=a.revision)fail('impact comparison requires newer revision of the same project');
 // Canonicalises to TEXT, not to a rebuilt object: an ECMAScript object enumerates
 // integer-like own keys numerically and ahead of all others whatever insertion order
 // Object.fromEntries used, so rebuilding after sortedMemberNames silently undoes the
 // code-point order that OAIF 2.0.0 specification/core.md:26 requires. Recorded as an
 // open limitation in docs/governance/oaif-200-canonical-order-2026-12-19.md and pinned
 // closed by tests/oaif200-canonical-depth.test.mjs. Escaping stays this module's own
 // JSON.stringify choice, so non-integer-keyed values compare exactly as before.
 const present=value=>value!==undefined&&typeof value!=='function'&&typeof value!=='symbol';
 const canonical=value=>{
  if(!present(value))return undefined;
  if(Array.isArray(value))return '['+value.map(child=>{const rendered=canonical(child);return rendered===undefined?'null':rendered}).join(',')+']';
  if(plain(value))return '{'+sortedMemberNames(value).filter(key=>present(value[key])).map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  return JSON.stringify(value);
 };
 const equal=(x,y)=>canonical(x)===canonical(y);
 const changes={},affected={items:new Set(),hazards:new Set(),goals:new Set()};
 for(const key of ['items','hazards','goals']){
  const old=new Map(a[key].map(r=>[r.id,r])),next=new Map(b[key].map(r=>[r.id,r]));
  const added=[...next.keys()].filter(id=>!old.has(id)).sort();
  const removed=[...old.keys()].filter(id=>!next.has(id)).sort();
  const modified=[...next.keys()].filter(id=>old.has(id)&&!equal(old.get(id),next.get(id))).sort();
  changes[key]={added,removed,modified};
  affected[key]=new Set([...added,...removed,...modified]);
 }
 const configurationChanged=['title','scope','vehicleProjectSha256'].filter(k=>a[k]!==b[k]);
 // A changed project binding or scope requires review of all declared records.
 if(configurationChanged.length)for(const p of [a,b])for(const key of ['items','hazards','goals'])for(const row of p[key])affected[key].add(row.id);
 // Consult both revisions, so deleted or redirected links are not forgotten.
 for(const p of [a,b])for(const h of p.hazards)if(affected.items.has(h.itemId))affected.hazards.add(h.id);
 for(const p of [a,b])for(const g of p.goals)if(g.hazardIds.some(id=>affected.hazards.has(id)))affected.goals.add(g.id);
 const links={requirementIds:new Set(),architectureRefs:new Set(),evidenceRefs:new Set()};
 for(const p of [a,b])for(const g of p.goals)if(affected.goals.has(g.id))for(const key of Object.keys(links))for(const value of g[key])links[key].add(value);
 const ordered=sets=>Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,[...v].sort()]));
 const report={schema:'zarc-studio.safety-change-impact/1',projectId:a.projectId,fromRevision:a.revision,toRevision:b.revision,
  configurationChanged,changes,affected:ordered(affected),declaredLinks:ordered(links),
  classification:'CANDIDATE DECLARATION IMPACT ONLY',review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',
  limitations:'Forward impact over supplied item, hazard and goal declarations only. No validated safety impact, source authentication or approval.'};
 checkSize(JSON.stringify(report));
 return report;
}

// Resolve each safety goal's declared evidence references against caller-supplied
// project-retained evidence metadata under one project identity. Matching is by
// retained reference id or sha256 only; a match reports that a declaration points
// at retained metadata, never that evidence exists, was executed or is accepted.
export function safetyEvidenceBinding(p,references,identity){
 const n=validateSafetyProject(p);
 const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
 if(!identity||typeof identity.projectId!=='string'||!identity.projectId.trim()||identity.projectId.length>128||!digest(identity.projectSha256))fail('invalid project identity');
 if(identity.projectSha256!==n.vehicleProjectSha256)fail('project identity differs from safety project vehicle configuration');
 if(!Array.isArray(references)||references.length>64)fail('invalid retained evidence references');
 const known=new Map();
 for(const reference of references){
  if(!reference||typeof reference!=='object'||Array.isArray(reference)||!digest(reference.sha256)||!digest(reference.configurationSha256))fail('invalid retained evidence reference');
  if(known.has(reference.sha256))fail('duplicate retained evidence reference');
  const entry={identityBound:reference.configurationSha256===identity.projectSha256};
  known.set(reference.sha256,entry);
  if(typeof reference.id==='string'&&reference.id&&reference.id.length<=256){if(known.has(reference.id))fail('duplicate retained evidence reference identity');known.set(reference.id,entry);}
 }
 const sortedGoals=[...n.goals].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const goals=sortedGoals.map(g=>{
  const evidenceLinks=g.evidenceRefs.map(ref=>{
   const match=known.get(ref);
   return {ref,state:match===undefined?'UNRESOLVED':match.identityBound?'RESOLVED_IDENTITY_BOUND':'RESOLVED_FOREIGN_IDENTITY'};
  });
  const gaps=[];
  if(!evidenceLinks.length)gaps.push('EVIDENCE_LINK_MISSING');
  if(evidenceLinks.some(link=>link.state==='UNRESOLVED'))gaps.push('EVIDENCE_REFERENCE_UNRESOLVED');
  if(evidenceLinks.some(link=>link.state==='RESOLVED_FOREIGN_IDENTITY'))gaps.push('EVIDENCE_REFERENCE_FOREIGN_IDENTITY');
  return {id:g.id,statement:g.statement,hazardIds:[...g.hazardIds].sort(),requirementIds:[...g.requirementIds].sort(),evidenceLinks,gaps};
 });
 const states=goals.flatMap(g=>g.evidenceLinks.map(l=>l.state));
 const report={schema:'zarc-studio.safety-evidence-binding/1',projectId:n.projectId,projectRevision:n.revision,vehicleProjectSha256:n.vehicleProjectSha256,
  identity:{projectId:identity.projectId,projectSha256:identity.projectSha256,retainedReferences:references.length},
  goals,counts:{goals:goals.length,goalsWithoutEvidence:goals.filter(g=>!g.evidenceLinks.length).length,resolvedIdentityBound:states.filter(s=>s==='RESOLVED_IDENTITY_BOUND').length,resolvedForeignIdentity:states.filter(s=>s==='RESOLVED_FOREIGN_IDENTITY').length,unresolved:states.filter(s=>s==='UNRESOLVED').length},
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',classification:'USER-DECLARED LINKS ONLY',
  limitations:'Resolution of declared goal evidence references against caller-supplied retained metadata under one project identity. No artifact bytes, authenticity, execution, requirement trace resolution or safety conclusion is verified.'};
 checkSize(JSON.stringify(report));
 return report;
}
