// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {createSignalCatalog,signalKey} from "../../lab/measurement.mjs";
import {createBindingSet,LIMITS} from "../../lab/sdv-bindings.mjs";
export type SignalDefinition={namespace:string;schemaVersion:number;localId:string;sourceId:string;clockDomain:string;type:string;unit:string;min:number|null;max:number|null;staleAfterMs:number|null};
export type Catalog=SignalDefinition[];
type BindingSet=ReturnType<typeof createBindingSet>;
type Binding=ReturnType<BindingSet["bindings"]>[number];
type Declaration=Parameters<BindingSet["bind"]>[0];
type Event={type:string;timestamp:{clockDomain:string;timeMs:number};payload:{signalKey?:string;quality?:string;value?:unknown}};
const SCHEMA="zarc.studio.next.sdv-layout/1";
const plain=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const fields=(v:unknown,k:string[]):v is Record<string,unknown>=>plain(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const definitionShape=["namespace","schemaVersion","localId","sourceId","clockDomain","type","unit","min","max","staleAfterMs"];
function signature(catalog:Catalog){return JSON.stringify(createSignalCatalog(catalog).map(d=>definitionShape.map(k=>d[k])).sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0))}
function declaration(b:Binding):Declaration{return {id:b.id,kind:b.kind,label:b.label,signal:b.signal,widget:b.widget}}
export function rebuildBindings(catalog:Catalog,rows:readonly Binding[],edit?:{remove?:string;replace?:Declaration}){
 const set=createBindingSet(catalog);
 let replaced=false;
 for(const row of rows){
  if(row.id===edit?.remove)continue;
  if(edit?.replace&&row.id===edit.replace.id){set.bind(edit.replace);replaced=true}else set.bind(declaration(row));
 }
 if(edit?.replace&&!replaced)set.bind(edit.replace);
 return set;
}
export function exportCockpit(catalog:Catalog,bindings:BindingSet){
 return JSON.stringify({schema:SCHEMA,catalog:createSignalCatalog(catalog),bindings:bindings.bindings()},null,2);
}
export function importCockpit(text:string,catalog:Catalog){
 if(typeof text!=="string"||new TextEncoder().encode(text).length>2_000_000)throw Error("Cockpit layout exceeds local size limit");
 const raw:unknown=JSON.parse(text);
 if(!fields(raw,["schema","catalog","bindings"])||raw.schema!==SCHEMA||!Array.isArray(raw.catalog)||!Array.isArray(raw.bindings)||raw.bindings.length>LIMITS.bindings)throw Error("Invalid cockpit layout");
 if(signature(raw.catalog)!==signature(catalog))throw Error("Cockpit layout signal definitions differ from the loaded recording");
 const set=createBindingSet(catalog);
 for(const row of raw.bindings){
  if(!fields(row,["id","kind","label","signal","signalKey","widget"]))throw Error("Invalid cockpit binding row");
  const admitted=set.bind({id:row.id,kind:row.kind,label:row.label,signal:row.signal,widget:row.widget});
  if(admitted.signalKey!==row.signalKey)throw Error("Cockpit binding identity mismatch");
 }
 return set;
}
/** Read the latest retained sample, even if its quality invalidates an older valid value. */
export function cockpitObservations(catalog:Catalog,bindings:BindingSet,events:readonly Event[]){
 const defs=new Map(createSignalCatalog(catalog).map(d=>[signalKey(d),d]));
 const latest=new Map<string,Event>();
 for(const event of events)if(event.type==="signal"&&event.payload.signalKey&&defs.get(event.payload.signalKey)?.clockDomain===event.timestamp.clockDomain)latest.set(event.payload.signalKey,event);
 return bindings.bindings().map(b=>{
  const definition=defs.get(b.signalKey),sample=latest.get(b.signalKey);
  const result=bindings.resolve(b.id,sample?{value:sample.payload.value??null,quality:sample.payload.quality??"unknown"}:null);
  const numeric=typeof result.value==="number"&&typeof definition?.min==="number"&&typeof definition?.max==="number"&&definition.max>definition.min;
  return {binding:b,definition,result,timeMs:sample?.timestamp.timeMs??null,quality:sample?.payload.quality??"missing",gauge:numeric?{min:definition.min,max:definition.max,value:result.value}:null};
 });
}
