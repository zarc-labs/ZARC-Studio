// SPDX-License-Identifier: Apache-2.0
// Portable domain catalog declarations and finite numerical witnesses only.
import { OAIFValueError } from "./oaif-values.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { matchOaifDeclarationStructure } from "./oaif-timing.mjs";
import { admitNamedValue } from "./oaif-value-document.mjs";
import { artifactDocumentDigest } from "./oaif-artifact-identity.mjs";

const names=["records","transforms","nodes","connections","joints","resources","allocations",
  "models","mappings","transformTrials","exchangeTrials"];
const fail=code=>{throw new OAIFValueError(code,"Domain catalog declaration refused");};
const sameSet=(a,b)=>a.size===b.size&&[...a].every(x=>b.has(x));
const pair=r=>[BigInt(r.numerator),BigInt(r.denominator)];
const equal=([a,b],[c,d])=>a*d===c*b;
const add=([a,b],[c,d])=>[a*d+c*b,b*d];
function rational(r) {
  const [n,d]=pair(r);
  if (n< -(1n<<63n)||n>=(1n<<63n)||d<1n||d>=(1n<<64n)) fail("SEM_RATIONAL_BOUND");
  let a=n<0n?-n:n,b=d; while(b!==0n) [a,b]=[b,a%b];
  if (a!==1n) fail("SEM_RATIONAL_REDUCED");
  return [n,d];
}
function memory(value) {
  const n=BigInt(value); if(n<=0n||n>=(1n<<64n)) fail("DOMAIN_CAPACITY"); return n;
}
function table(items,code) {
  const result=new Map(items.map(item=>[item.id,item]));
  if (result.size!==items.length) fail(code); return result;
}
function lookup(table,key,code) { if(!table.has(key)) fail(code); return table.get(key); }
function acyclic(graph) {
  const degree=new Map([...graph.keys()].map(id=>[id,0]));
  for (const children of graph.values()) for (const child of children) degree.set(child,degree.get(child)+1);
  const queue=[...degree].filter(([,n])=>n===0).map(([id])=>id);
  for (let i=0;i<queue.length;i++) for (const child of graph.get(queue[i])) {
    const n=degree.get(child)-1; degree.set(child,n); if(!n) queue.push(child);
  }
  if(queue.length!==graph.size) fail("DOMAIN_JOINT");
}
function sameValue(a,b) {
  if (a===b) return true;
  if (typeof a!==typeof b||a===null||b===null||typeof a!=="object") return false;
  if (Array.isArray(a)!==Array.isArray(b)) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameValue(a[k],b[k]));
}

export function admitDomainCatalog(document,schemas,isIntegerToken) {
  if (!matchOaifDeclarationStructure(document,schemas["domain-catalog"],[schemas["semantic-library"]])) return "SCHEMA";
  try {
    const libraries=table(document.libraries,"DOMAIN_LIBRARY_ID"),identities=new Set();
    for (const item of libraries.values()) {
      const key=JSON.stringify([item.document.library,item.document.version]);
      if(identities.has(key)) fail("DOMAIN_LIBRARY_ID"); identities.add(key);
    }
    const libtables=new Map();
    for (const [alias,item] of libraries) {
      const library=item.document, result=admitSemanticLibrary(library,schemas["semantic-library"]);
      if(result!=="ADMIT") return result;
      if(artifactDocumentDigest(library,isIntegerToken)!==item.digest) fail("DOMAIN_LIBRARY_DIGEST");
      libtables.set(alias,Object.fromEntries(["types","frames","units"].map(name=>[name,table(library[name],"SEM_DUPLICATE_ID")])));
    }
    const tables=Object.fromEntries(names.map(name=>[name,table(document[name]??[],"DOMAIN_DUPLICATE")]));
    function resolve(ref,kind) {
      return lookup(lookup(libtables,ref.library,"DOMAIN_REFERENCE")[kind],ref.member,"DOMAIN_REFERENCE");
    }
    function value(ref,data) {
      resolve(ref,"types");
      const admitted=admitNamedValue(libraries.get(ref.library).document,ref.member,data,isIntegerToken);
      if(admitted!=="ADMIT") fail(admitted);
    }
    for (const record of tables.records.values()) {
      const fields=table(record.fields,"DOMAIN_RECORD");
      if(!sameSet(new Set(Object.keys(record.value)),new Set(fields.keys()))) fail("DOMAIN_RECORD");
      for(const [key,f] of fields) value(f.type,record.value[key]);
    }
    const transformData=new Map();
    for(const t of tables.transforms.values()) {
      const a=resolve(t.from,"frames"),b=resolve(t.to,"frames"),u=resolve(t.unit,"units"),n=a.axes.length;
      if((t.from.library===t.to.library&&t.from.member===t.to.member)||n!==b.axes.length||
        t.axisMap.length!==n||!t.axisMap.map(Math.abs).sort((a,b)=>a-b).every((v,i)=>v===i+1)||
        t.translation.length!==n||!sameValue(u.dimension,[1,0,0,0,0,0,0])||
        !equal(rational(u.scale),[1n,1n])||!equal(rational(u.offset),[0n,1n])) fail("DOMAIN_TRANSFORM");
      transformData.set(t.id,{axis:t.axisMap,translation:t.translation.map(rational)});
    }
    const nodes=tables.nodes;
    for(const c of tables.connections.values()) {
      for(const ep of [c.from,c.to]) if(!lookup(nodes,ep.node,"DOMAIN_TOPOLOGY").ports.includes(ep.port)) fail("DOMAIN_TOPOLOGY");
      if(c.from.node===c.to.node) fail("DOMAIN_TOPOLOGY");
    }
    const graph=new Map([...nodes.keys()].map(id=>[id,new Set()])),children=new Set();
    for(const j of tables.joints.values()) {
      if(!nodes.has(j.parent)||!nodes.has(j.child)||j.parent===j.child||children.has(j.child)) fail("DOMAIN_JOINT");
      children.add(j.child); graph.get(j.parent).add(j.child);
    }
    acyclic(graph);
    const capacities=new Map(),allocated=new Map();
    for(const [key,r] of tables.resources) {
      if(lookup(nodes,r.node,"DOMAIN_RESOURCE").kind!=="compute") fail("DOMAIN_RESOURCE");
      capacities.set(key,[BigInt(r.slots),memory(r.memoryBytes)]); allocated.set(key,[0n,0n]);
    }
    for(const a of tables.allocations.values()) {
      const [limitSlots,limitMemory]=lookup(capacities,a.resource,"DOMAIN_RESOURCE");
      const used=allocated.get(a.resource); used[0]+=BigInt(a.slots); used[1]+=memory(a.memoryBytes);
      if(used[0]>limitSlots||used[1]>limitMemory) fail("DOMAIN_CAPACITY");
    }
    for(const model of tables.models.values()) {
      resolve(model.input,"types"); resolve(model.output,"types");
      if(model.state==="evaluated"&&!Object.hasOwn(model,"evidence")) fail("DOMAIN_MODEL");
    }
    for(const m of tables.mappings.values()) resolve(m.source,"types");
    for(const trial of tables.transformTrials.values()) {
      const {axis,translation}=lookup(transformData,trial.transform,"DOMAIN_TRANSFORM_TRIAL");
      if(trial.input.length!==axis.length||trial.output.length!==axis.length) fail("DOMAIN_TRANSFORM_TRIAL");
      const input=trial.input.map(rational),target=trial.output.map(rational);
      for(let i=0;i<axis.length;i++) {
        const [n,d]=input[Math.abs(axis[i])-1],actual=add([axis[i]<0?-n:n,d],translation[i]);
        if(!equal(actual,target[i])) fail("DOMAIN_TRANSFORM_RESULT");
      }
    }
    for(const trial of tables.exchangeTrials.values()) {
      const sref=trial.sourceType,tref=trial.targetType,s=resolve(sref,"types"),t=resolve(tref,"types");
      if(s.kind!=="record"||t.kind!=="record") fail("DOMAIN_EXCHANGE_TYPE");
      const sf=new Map(s.fields.map(f=>[f.name,f])),tf=new Map(t.fields.map(f=>[f.name,f]));
      if(trial.fields.length!==sf.size||trial.fields.length!==tf.size||
        !sameSet(new Set(trial.fields.map(p=>p.source)),new Set(sf.keys()))||
        !sameSet(new Set(trial.fields.map(p=>p.target)),new Set(tf.keys()))) fail("DOMAIN_EXCHANGE_FIELDS");
      for(const p of trial.fields) {
        const a=sf.get(p.source),b=tf.get(p.target),metadata=["quantity","unit","frame"];
        if(a.type!==b.type||a.optional!==b.optional||metadata.some(k=>a[k]!==b[k])) fail("DOMAIN_EXCHANGE_TYPE");
        if((a.type.startsWith("@")||metadata.some(k=>Object.hasOwn(a,k)))&&sref.library!==tref.library) fail("DOMAIN_EXCHANGE_TYPE");
      }
      value(sref,trial.source); value(tref,trial.target);
      for(const p of trial.fields) {
        if(Object.hasOwn(trial.source,p.source)!==Object.hasOwn(trial.target,p.target)||
            !sameValue(trial.source[p.source],trial.target[p.target])) fail("DOMAIN_EXCHANGE_VALUE");
      }
    }
    return "ADMIT";
  } catch(error) {
    if(error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
