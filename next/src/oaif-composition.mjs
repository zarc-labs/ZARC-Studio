// SPDX-License-Identifier: Apache-2.0
// Static declarative assembly composition, not runtime component execution.
import { OAIFValueError } from "./oaif-values.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { matchOaifDeclarationStructure } from "./oaif-timing.mjs";

const numeric=new Set(["int8","int16","int32","int64","uint8","uint16","uint32","uint64","float16","float32","float64"]);
const fail=code=>{throw new OAIFValueError(code,"Composition declaration refused");};
const pair=(a,b)=>JSON.stringify([a,b]);
function table(items,code="CMP_DUPLICATE_ID") {
  const result=new Map(items.map(item=>[item.id,item]));
  if (result.size!==items.length) fail(code);
  return result;
}
function lookup(table,id,code) {
  if (!table.has(id)) fail(code);
  return table.get(id);
}
function bounds(port) {
  const {minimum,maximum}=port.cardinality??{minimum:0,maximum:port.direction==="in"?1:4096};
  if (minimum>maximum || (port.direction==="in"&&maximum>1)) fail("CMP_CARDINALITY");
  return [minimum,maximum];
}
function acyclic(graph,code) {
  const degrees=new Map([...graph].map(([id,deps])=>[id,deps.size]));
  const parents=new Map([...graph.keys()].map(id=>[id,[]]));
  for (const [id,deps] of graph) for (const dep of deps) parents.get(dep).push(id);
  const queue=[...degrees].filter(([,n])=>n===0).map(([id])=>id);
  for (let i=0;i<queue.length;i++) for (const parent of parents.get(queue[i])) {
    const n=degrees.get(parent)-1; degrees.set(parent,n); if (!n) queue.push(parent);
  }
  if (queue.length!==graph.size) fail(code);
}
export function admitComposition(document,library,schemas) {
  if (!matchOaifDeclarationStructure(document,schemas.composition)) return "SCHEMA";
  const outcome=admitSemanticLibrary(library,schemas["semantic-library"]);
  if (outcome!=="ADMIT") return outcome;
  try {
    if (document.library.id!==library.library||document.library.version!==library.version) fail("CMP_LIBRARY");
    const groups=table(document.groups), instances=table(document.instances), links=table(document.links);
    const configs=table(document.configurations??[]), views=table(document.viewpoints??[]);
    const components=new Map(document.components.map(c=>[pair(c.id,c.version),c]));
    if (components.size!==document.components.length) fail("CMP_DUPLICATE_ID");
    const groupGraph=new Map([...groups.keys()].map(id=>[id,new Set()]));
    for (const [id,g] of groups) if (Object.hasOwn(g,"parent")) {
      lookup(groups,g.parent,"CMP_GROUP_REFERENCE"); groupGraph.get(id).add(g.parent);
    }
    acyclic(groupGraph,"CMP_GROUP_CYCLE");
    const [units,quantities,frames,types]=["units","quantities","frames","types"].map(name=>table(library[name]));
    const componentPorts=new Map();
    for (const [key,c] of components) {
      const ports=table(c.ports,"CMP_DUPLICATE_PORT"); componentPorts.set(key,ports);
      for (const port of ports.values()) {
        const token=port.type, named=token.startsWith("@")?lookup(types,token.slice(1),"CMP_TYPE"):null;
        const hasQuantity=Object.hasOwn(port,"quantity"),hasUnit=Object.hasOwn(port,"unit");
        if (hasQuantity!==hasUnit) fail("CMP_QUANTITY_PAIR");
        if (hasQuantity) {
          const q=lookup(quantities,port.quantity,"CMP_QUANTITY_REFERENCE");
          const u=lookup(units,port.unit,"CMP_QUANTITY_REFERENCE");
          if (q.dimension.length!==u.dimension.length||q.dimension.some((v,i)=>v!==u.dimension[i])) fail("CMP_DIMENSION");
          if (!numeric.has(token)&&named?.kind!=="fixed") fail("CMP_QUANTITY_TYPE");
        }
        if (Object.hasOwn(port,"frame")) lookup(frames,port.frame,"CMP_FRAME");
        bounds(port);
      }
    }
    const instancePorts=new Map();
    for (const [id,item] of instances) {
      lookup(groups,item.group,"CMP_GROUP_REFERENCE");
      instancePorts.set(id,lookup(componentPorts,pair(item.component,item.version),"CMP_COMPONENT_REFERENCE"));
    }
    const edges=new Map(), graph=new Map([...instances.keys()].map(id=>[id,new Set()])), producers=new Set();
    for (const [id,link] of links) {
      const a=link.source,b=link.target;
      const sp=lookup(lookup(instancePorts,a.instance,"CMP_ENDPOINT"),a.port,"CMP_ENDPOINT");
      const tp=lookup(lookup(instancePorts,b.instance,"CMP_ENDPOINT"),b.port,"CMP_ENDPOINT");
      if (sp.direction!=="out"||tp.direction!=="in") fail("CMP_DIRECTION");
      if (a.instance===b.instance) fail("CMP_SELF_LINK");
      if (["type","quantity","unit","frame"].some(k=>sp[k]!==tp[k])) fail("CMP_LINK_SEMANTICS");
      const target=pair(b.instance,b.port);
      if (producers.has(target)) fail("CMP_MULTIPLE_PRODUCERS");
      producers.add(target); graph.get(a.instance).add(b.instance); edges.set(id,[a,b]);
    }
    acyclic(graph,"CMP_LINK_CYCLE");
    function cardinality(selectedInstances,selectedLinks) {
      const counts=new Map();
      for (const link of selectedLinks) for (const ep of edges.get(link)) {
        const k=pair(ep.instance,ep.port); counts.set(k,(counts.get(k)??0)+1);
      }
      for (const id of selectedInstances) for (const [portId,port] of instancePorts.get(id)) {
        const [lo,hi]=bounds(port),n=counts.get(pair(id,portId))??0;
        if (n<lo||n>hi) fail("CMP_CARDINALITY");
      }
    }
    cardinality(instances.keys(),links.keys());
    function selection(item,refCode,closureCode) {
      const selected=new Set(item.instances),selectedLinks=new Set(item.links);
      if ([...selected].some(id=>!instances.has(id))||[...selectedLinks].some(id=>!links.has(id))) fail(refCode);
      for (const link of selectedLinks) if (edges.get(link).some(ep=>!selected.has(ep.instance))) fail(closureCode);
      return [selected,selectedLinks];
    }
    for (const item of configs.values()) cardinality(...selection(item,"CMP_CONFIGURATION_REFERENCE","CMP_CONFIGURATION_CLOSURE"));
    for (const item of views.values()) {
      if (item.groups.some(id=>!groups.has(id))) fail("CMP_VIEW_REFERENCE");
      selection(item,"CMP_VIEW_REFERENCE","CMP_VIEW_CLOSURE");
    }
    return "ADMIT";
  } catch(error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
