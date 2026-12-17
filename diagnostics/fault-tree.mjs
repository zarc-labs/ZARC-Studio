/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Fault-tree visualization data model (mission §32): a genuine tree structure
// of root cause -> branches -> observable symptoms with deterministic node
// states and a layout projection for a view. No rendering, no runtime access.
const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const NODE_KINDS=Object.freeze(['root-cause','branch','symptom']);
export const NODE_STATES=Object.freeze(['unexamined','suspected','confirmed','ruled-out','observed']);
const MAX_NODES=64,MAX_DEPTH=8;

export function createFaultTree(spec){
 check(fields(spec,['treeId','label','nodes'])&&identifier(spec.treeId)&&typeof spec.label==='string'&&spec.label.length>0&&spec.label.length<=200&&Array.isArray(spec.nodes)&&spec.nodes.length>=1&&spec.nodes.length<=MAX_NODES,'Invalid fault-tree specification');
 const byId=new Map();
 for(const node of spec.nodes){
  check(fields(node,['id','kind','label','children','evidence'])&&identifier(node.id)&&!byId.has(node.id)&&NODE_KINDS.includes(node.kind)&&typeof node.label==='string'&&node.label.length>0&&node.label.length<=200&&Array.isArray(node.children)&&node.children.length<=8&&node.children.every(identifier),'Invalid fault-tree node');
  check(new Set(node.children).size===node.children.length,'Duplicate child reference');
  if(node.kind==='symptom')check(node.children.length===0,'A symptom cannot have children');
  byId.set(node.id,node);
 }
 // Exactly one root: the node never referenced as a child; children resolve.
 const referenced=new Set();
 for(const node of spec.nodes)for(const child of node.children){check(byId.has(child),'Dangling child reference '+child);referenced.add(child);}
 const roots=spec.nodes.filter(n=>!referenced.has(n.id));
 check(roots.length===1,'Fault tree requires exactly one root');
 const depthOf=new Map();
 function depth(id,depthSeen){
  check(!depthSeen.has(id),'Fault tree contains a cycle');
  const node=byId.get(id),next=depthSeen.size+1;
  check(next<=MAX_DEPTH,'Fault tree exceeds depth budget');
  depthOf.set(id,next);
  for(const child of node.children)depth(child,new Set([...depthSeen,id]));
  return next;
 }
 depth(roots[0].id,new Set());
 check(depthOf.size===spec.nodes.length,'Unreachable fault-tree node');
 return copy({schema:'zarc-studio.fault-tree/1',informationClass:'SYNTHETIC',treeId:spec.treeId,label:spec.label,
  nodes:spec.nodes.map(n=>({...n,depth:depthOf.get(n.id)})),
  rootId:roots[0].id,
  interpretation:'Synthetic fault-tree data model; node evidence references are caller-declared',
  acceptance:'NOT RUN'});
}

export function evaluateFaultTree(tree,observations){
 check(tree&&tree.schema==='zarc-studio.fault-tree/1','Invalid fault tree');
 check(fields(observations,['dtcCodes','observedSymptoms','confirmedCauses','ruledOutCauses'])&&Array.isArray(observations.dtcCodes)&&observations.dtcCodes.length<=64&&observations.dtcCodes.every(c=>typeof c==='string'&&/^(?:[0-9A-F]{6}|[PBC][0-9A-F]{4,5})$/.test(c))&&Array.isArray(observations.observedSymptoms)&&observations.observedSymptoms.length<=MAX_NODES&&Array.isArray(observations.confirmedCauses)&&observations.confirmedCauses.length<=MAX_NODES&&Array.isArray(observations.ruledOutCauses)&&observations.ruledOutCauses.length<=MAX_NODES,'Invalid fault-tree observations');
 const byId=new Map(tree.nodes.map(n=>[n.id,n]));
 const confirmed=new Set(observations.confirmedCauses),ruledOut=new Set(observations.ruledOutCauses),observed=new Set(observations.observedSymptoms);
 check([...confirmed].every(id=>byId.has(id)&&byId.get(id).kind==='root-cause'),'Confirmed cause is not a known root cause');
 check([...observed].every(id=>byId.has(id)&&byId.get(id).kind==='symptom'),'Observed symptom is not a known symptom');
 check([...confirmed].every(id=>byId.get(id).kind==='root-cause')&&![...confirmed].some(id=>ruledOut.has(id)),'Conflicting cause observations');
 // DTC evidence marks symptom nodes whose evidence references the code.
 for(const node of tree.nodes){
  if(node.kind==='symptom'&&Array.isArray(node.evidence?.dtcCodes)&&node.evidence.dtcCodes.some(c=>observations.dtcCodes.includes(c)))observed.add(node.id);
 }
 const states=new Map();
 const ordered=[...tree.nodes].sort((a,b)=>b.depth-a.depth); // children before parents
 for(const node of ordered){
  let state='unexamined';
  if(node.kind==='symptom')state=observed.has(node.id)?'observed':'unexamined';
  else if(node.kind==='root-cause')state=confirmed.has(node.id)?'confirmed':ruledOut.has(node.id)?'ruled-out':'unexamined';
  else{
   const childStates=node.children.map(id=>states.get(id));
   if(childStates.includes('confirmed'))state='confirmed';
   else if(childStates.some(s=>s==='observed'||s==='suspected'))state='suspected';
   else if(childStates.every(s=>s==='ruled-out'))state='ruled-out';
  }
  states.set(node.id,state);
 }
 // A suspected/observed descendant path marks an unexamined root cause as suspected.
 const anyActiveDescendant=id=>{
  const node=byId.get(id),state=states.get(id);
  if(state==='observed'||state==='suspected')return true;
  return node.children.some(anyActiveDescendant);
 };
 for(const node of tree.nodes){
  if(node.kind==='root-cause'&&states.get(node.id)==='unexamined'&&node.children.some(anyActiveDescendant))states.set(node.id,'suspected');
 }
 // A confirmed root cause confirms every branch beneath it (single-root trees).
 if([...confirmed].some(id=>states.get(id)==='confirmed')){
  for(const node of tree.nodes)if(node.kind==='branch')states.set(node.id,'confirmed');
 }
 return copy({schema:'zarc-studio.fault-tree-evaluation/1',informationClass:'SYNTHETIC',treeId:tree.treeId,
  states:Object.fromEntries(states),
  confirmedCauses:[...confirmed],observedSymptoms:[...observed],ruledOutCauses:[...ruledOut],
  interpretation:'Deterministic state propagation over synthetic evidence; not a physical diagnosis',
  acceptance:'NOT RUN'});
}

// Visualization data model: levels for a top-down layout and explicit edges.
export function faultTreeLayout(tree,evaluation){
 check(tree&&tree.schema==='zarc-studio.fault-tree/1','Invalid fault tree');
 check(evaluation&&evaluation.schema==='zarc-studio.fault-tree-evaluation/1'&&evaluation.treeId===tree.treeId,'Evaluation does not match the tree');
 const levels=[];
 for(const node of tree.nodes)(levels[node.depth-1]??=[]).push(node.id);
 const edges=tree.nodes.flatMap(parent=>parent.children.map(child=>({from:parent.id,to:child.id})));
 return copy({schema:'zarc-studio.fault-tree-layout/1',informationClass:'SYNTHETIC',treeId:tree.treeId,
  nodes:tree.nodes.map(n=>({id:n.id,kind:n.kind,label:n.label,depth:n.depth,state:evaluation.states[n.id]??'unexamined'})),
  levels,edges,
  interpretation:'Layout projection of the evaluated fault tree; a view may render this data model',
  acceptance:'NOT RUN'});
}