/* SPDX-License-Identifier: MIT */
// Additive topology API over the existing validated project and undo ledger.
import {Project as BaseProject,validate,availability} from './domain.mjs';
const fail=message=>{throw new Error(message)};
 // Declared topology inspection is independent of the simulator's service-availability
 // calculation. A network edge is a declaration, not measured connectivity or timing.
export function inspectArchitecture(p){
  validate(p);
  const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
  const ecus=[...p.ecus].sort(byId),services=[...p.services].sort(byId);
  const em=new Map(ecus.map(e=>[e.id,e])),available=availability(p);
  const adjacency=new Map(ecus.filter(e=>e.enabled).map(e=>[e.id,new Set()]));
  const links=p.links.map(l=>({from:l.from,to:l.to,kind:l.kind,
   endpointsEnabled:em.get(l.from).enabled&&em.get(l.to).enabled}))
   .sort((a,b)=>{const x=JSON.stringify([a.kind,a.from,a.to]),y=JSON.stringify([b.kind,b.from,b.to]);return x<y?-1:x>y?1:0});
  for(const l of links)if(l.kind==="network"&&l.endpointsEnabled){
   adjacency.get(l.from).add(l.to);adjacency.get(l.to).add(l.from);
  }
  const components=[],componentOf=new Map();
  for(const id of adjacency.keys()){
   if(componentOf.has(id))continue;
   const pending=[id],members=[];componentOf.set(id,components.length);
   for(let i=0;i<pending.length;i++){
    const current=pending[i];members.push(current);
    for(const next of adjacency.get(current))if(!componentOf.has(next)){
     componentOf.set(next,components.length);pending.push(next);
    }
   }
   components.push(members.sort());
  }
  const sm=new Map(services.map(s=>[s.id,s]));
  const dependencies=services.flatMap(s=>[...new Set(s.requires)].sort().map(id=>{
   const dependency=sm.get(id),from=dependency.ecu,to=s.ecu;
   const network=from===to?"same-host":!adjacency.has(from)||!adjacency.has(to)?"endpoint-disabled":
    componentOf.get(from)===componentOf.get(to)?"declared-path":"no-declared-path";
   return {fromService:id,toService:s.id,fromEcu:from,toEcu:to,network};
  }));
  return {
   schema:1,scope:"declared-virtual-topology",architecture:p.architecture,kind:p.kind,
   ecus:ecus.map(e=>{
    const hosted=services.filter(s=>s.ecu===e.id),allocated=hosted.reduce((sum,s)=>sum+s.cpu,0);
    return {id:e.id,name:e.name,enabled:e.enabled,xyz:[...e.xyz],declaredCpu:e.cpu,
     allocatedCpu:allocated,remainingCpu:e.cpu-allocated,declaredCost:e.cost,
     capabilities:[...e.capabilities].sort(),services:hosted.map(s=>s.id)};
   }),
   services:services.map(s=>({id:s.id,name:s.name,ecu:s.ecu,signal:s.signal,unit:s.unit,
    cpu:s.cpu,version:s.version,requires:[...s.requires].sort(),available:available[s.id]})),
   links,networkComponents:components,dependencies,
   warnings:dependencies.filter(d=>d.network==="no-declared-path"||d.network==="endpoint-disabled").map(d=>({
    code:d.network==="no-declared-path"?"NO_DECLARED_NETWORK_PATH":"DISABLED_ENDPOINT",fromService:d.fromService,toService:d.toService
   }))
  };
 }
export function compareArchitecture(before,after){
  const a=inspectArchitecture(before),b=inspectArchitecture(after);
  function diff(oldRows,newRows,key){
   const oldMap=new Map(oldRows.map(v=>[key(v),v])),newMap=new Map(newRows.map(v=>[key(v),v]));
   return {added:[...newMap.keys()].filter(k=>!oldMap.has(k)).sort(),
    removed:[...oldMap.keys()].filter(k=>!newMap.has(k)).sort(),
    changed:[...oldMap.keys()].filter(k=>newMap.has(k)&&JSON.stringify(oldMap.get(k))!==JSON.stringify(newMap.get(k))).sort()};
  }
  // Existing projects may contain repeated link declarations. Preserve multiplicity
  // by including the occurrence index in comparison identities.
  function indexedLinks(rows){
   const count=new Map();return rows.map(l=>{
    const identity=JSON.stringify([l.kind,l.from,l.to]),n=count.get(identity)??0;
    count.set(identity,n+1);return {...l,key:JSON.stringify([l.kind,l.from,l.to,n])};
   });
  }
  return {schema:1,scope:a.scope,
   architecture:{before:a.architecture,after:b.architecture},
   kind:{before:a.kind,after:b.kind},
   ecus:diff(a.ecus,b.ecus,v=>v.id),services:diff(a.services,b.services,v=>v.id),
   links:diff(indexedLinks(a.links),indexedLinks(b.links),v=>v.key),
   newlyUnavailable:a.services.filter(s=>s.available&&b.services.some(n=>n.id===s.id&&!n.available)).map(s=>s.id),
   newlyAvailable:b.services.filter(s=>s.available&&a.services.some(n=>n.id===s.id&&!n.available)).map(s=>s.id),
   warningsBefore:a.warnings,warningsAfter:b.warnings};
 }

export class ArchitectureProject extends BaseProject {
  architectureReport(){return inspectArchitecture(this.snapshot())}
  compareArchitecture(other){return compareArchitecture(this.snapshot(),other)}
  // A declared network edge is undirected: inspectArchitecture walks it both
  // ways, so the reversed pair names the same link. Match it in either order on
  // the way in, exactly as disconnect and the domain model already do, or a
  // reversed declaration would store a second edge that a single disconnect
  // leaves behind.
  connect(from,to,kind="network"){this.edit(p=>{if(p.links.some(l=>l.kind===kind&&((l.from===from&&l.to===to)||(l.from===to&&l.to===from))))fail("Duplicate link");p.links.push({from,to,kind})})}
  disconnect(from,to,kind="network"){this.edit(p=>{const index=p.links.findIndex(l=>l.kind===kind&&((l.from===from&&l.to===to)||(l.from===to&&l.to===from)));if(index<0)fail("Unknown link");p.links.splice(index,1)})}
}
