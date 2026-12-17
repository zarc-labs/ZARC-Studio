// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-019 safety case management: a structured claims/arguments/evidence graph
// (GSN-style) bound to a project revision, with SHA-256 pinned evidence
// references. Stale evidence (pinned against a different project revision than
// the case is bound to) is refused: the case can never evaluate as SUPPORTED.
// Not certification, not ISO 26262 conformance, and physical qualification is
// out of scope.
const SCHEMA='zarc-studio.safety-case/1';
export const LIMITATIONS='Internal safety-case structure over virtual declarations only. Not certification, not ISO 26262 conformance. Physical qualification is out of scope.';
export const NODE_KINDS=Object.freeze(['claim','argument','evidence']);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=m=>{throw new Error('Safety case: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
export function createSafetyCase({caseId,projectId,projectRevision,projectSha256}={}){
 if(!id(caseId)||!id(projectId)||!Number.isSafeInteger(projectRevision)||projectRevision<0||!digest(projectSha256))fail('invalid case binding');
 return validateSafetyCase({schema:SCHEMA,caseId,projectId,projectRevision,projectSha256,revision:0,nodes:[]});
}
export function validateSafetyCase(c){
 if(!exact(c,['schema','caseId','projectId','projectRevision','projectSha256','revision','nodes'])||c.schema!==SCHEMA||!id(c.caseId)||!id(c.projectId)||!Number.isSafeInteger(c.projectRevision)||c.projectRevision<0||!digest(c.projectSha256)||!Number.isSafeInteger(c.revision)||c.revision<0)fail('invalid case or unsupported schema');
 if(!Array.isArray(c.nodes)||c.nodes.length>500)fail('invalid node list');
 const ids=new Set();
 for(const node of c.nodes){
  if(!exact(node,['id','kind','statement','children','evidencePin'])||!id(node.id)||ids.has(node.id))fail('invalid or duplicate node');
  ids.add(node.id);
  if(!NODE_KINDS.includes(node.kind)||!text(node.statement))fail('invalid node kind or statement');
  if(!Array.isArray(node.children)||node.children.length>20)fail('invalid children list');
  const seen=new Set();
  for(const child of node.children){if(!id(child)||seen.has(child))fail('invalid or duplicate child reference');seen.add(child)}
  if(node.kind==='evidence'){
   if(!exact(node.evidencePin,['sha256','revision'])||!digest(node.evidencePin.sha256)||!Number.isSafeInteger(node.evidencePin.revision)||node.evidencePin.revision<0)fail('evidence node requires a SHA-256 pinned reference');
   if(node.children.length)fail('evidence node cannot have children');
  }else if(node.evidencePin!==null)fail('only evidence nodes carry an evidence pin');
 }
 return copy(c);
}
export function addSafetyCaseNode(c,node,expectedRevision){
 const n=validateSafetyCase(c);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!id(node?.id)||n.nodes.some(x=>x.id===node.id))fail('invalid or duplicate node');
 n.nodes.push(copy(node));n.revision++;
 return validateSafetyCase(n);
}
// Evaluate the graph from the top-level claim nodes (claims referenced by no
// other node). Verdicts: SUPPORTED when every claim is fully backed by
// arguments/evidence pinned at the case project revision; REFUSED_STALE_EVIDENCE
// when any required evidence pin references another revision; REFUSED_UNSUPPORTED
// when references are unresolved or arguments lack support.
export function evaluateSafetyCase(c){
 const n=validateSafetyCase(c);
 const byId=new Map(n.nodes.map(node=>[node.id,node]));
 for(const node of n.nodes)for(const child of node.children)if(!byId.has(child))return {schema:'zarc-studio.safety-case-evaluation/1',caseId:n.caseId,verdict:'REFUSED_UNSUPPORTED',reasons:['UNRESOLVED_CHILD:'+node.id+':'+child],review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
 const referenced=new Set();
 for(const node of n.nodes)for(const child of node.children)referenced.add(child);
 const roots=n.nodes.filter(node=>node.kind==='claim'&&!referenced.has(node.id));
 if(!roots.length)return {schema:'zarc-studio.safety-case-evaluation/1',caseId:n.caseId,verdict:'REFUSED_UNSUPPORTED',reasons:['NO_TOP_LEVEL_CLAIM'],review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
 const reasons=new Set();let stale=false;
 const visiting=new Set();
 const evaluate=node=>{
  if(node.kind==='evidence'){
   if(node.evidencePin.revision!==n.projectRevision){stale=true;return false}
   return true;
  }
  // Cycles are refused: a node on the current path may not be re-entered.
  if(visiting.has(node.id)){reasons.add('CYCLIC_SUPPORT:'+node.id);return false}
  // A claim or argument is supported only when it is justified by children;
  // an empty justification is refused as unsupported.
  if(!node.children.length){reasons.add('UNSUPPORTED_NODE:'+node.id);return false}
  visiting.add(node.id);
  const supported=node.children.every(child=>evaluate(byId.get(child)));
  visiting.delete(node.id);
  return supported;
 };
 for(const root of roots)evaluate(root);
 const verdict=stale?'REFUSED_STALE_EVIDENCE':reasons.size?'REFUSED_UNSUPPORTED':'SUPPORTED';
 return {schema:'zarc-studio.safety-case-evaluation/1',caseId:n.caseId,projectRevision:n.projectRevision,caseRevision:n.revision,
  verdict,reasons:[...reasons].sort(),rootClaims:roots.map(r=>r.id).sort(),
  staleEvidence:[...n.nodes].filter(node=>node.kind==='evidence'&&node.evidencePin.revision!==n.projectRevision).map(node=>node.id).sort(),
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
}