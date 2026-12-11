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
