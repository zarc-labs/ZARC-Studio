// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Portable operator-maintained cross-dataset identity registry.
// Identity association is explicit and never evidence of physical equivalence.
import {isStrictPlainObject} from '../core/contracts.mjs';
export const REGISTRY_SCHEMA='studio.twin-asset-registry/1';
export const MAX_REGISTRY_BYTES=2097152;
const MAX_BINDINGS=10000;
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=512&&/^[A-Za-z0-9][A-Za-z0-9._:%/-]*$/.test(v);
const word=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const fields=(v,ks)=>isStrictPlainObject(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const key=b=>JSON.stringify([b.datasetId,b.revision,b.nodeId]);
const clone=x=>JSON.parse(JSON.stringify(x));
const size=s=>new TextEncoder().encode(s).length;
export function createAssetRegistry(input={schema:REGISTRY_SCHEMA,bindings:[]}){
 need(fields(input,['schema','bindings'])&&input.schema===REGISTRY_SCHEMA&&Array.isArray(input.bindings)&&input.bindings.length<=MAX_BINDINGS,'Invalid asset registry');
 const bindings=new Map(),assets=new Map();
 function insert(b){
  need(fields(b,['assetId','datasetId','revision','nodeId','kind','basis'])&&uuid(b.assetId)&&id(b.datasetId)&&word(b.revision,256)&&id(b.nodeId)&&word(b.kind,64)&&word(b.basis,256),'Invalid asset identity binding');
  need(!bindings.has(key(b)),'Duplicate revision-scoped binding');
  const same=assets.get(b.assetId);
  need(!same||same[0].kind===b.kind,'Asset kind mismatch; no implicit equivalence');
  const copied=clone(b);bindings.set(key(copied),copied);
  if(!same)assets.set(b.assetId,[copied]);else same.push(copied);
 }
 for(const b of input.bindings)insert(b);
 const document=()=>({schema:REGISTRY_SCHEMA,bindings:[...bindings.values()].map(clone)});
 const exportText=()=>{const s=JSON.stringify(document());need(size(s)<=MAX_REGISTRY_BYTES,'Registry exceeds portable limit');return s;};
 exportText();
 function coordinates(twin,nodeId){const d=twin.scope(),n=twin.node(nodeId);return {datasetId:d.datasetId,revision:d.revision,nodeId:n.id,kind:n.kind};}
 function bind(twin,nodeId,{assetId,basis}){
  const coordinate=coordinates(twin,nodeId),b={assetId,...coordinate,basis};
  need(bindings.size<MAX_BINDINGS,'Registry capacity reached');
  // Return a new validated registry; the original is unchanged on any failure.
  return createAssetRegistry({schema:REGISTRY_SCHEMA,bindings:[...bindings.values(),b]});
 }
 const lookup=(twin,nodeId)=>{const coord=coordinates(twin,nodeId),b=bindings.get(key(coord));return b&&b.kind===coord.kind?clone(b):null;};
 return Object.freeze({document,exportText,bind,lookup,aliases:assetId=>clone(assets.get(assetId)??[]),count:()=>bindings.size});
}
export function parseAssetRegistry(input){
 need(typeof input==='string'&&input.length<=MAX_REGISTRY_BYTES&&size(input)<=MAX_REGISTRY_BYTES,'Registry exceeds portable limit');
 return createAssetRegistry(JSON.parse(input));
}

// Additive merge. An existing coordinate may be repeated only with exactly the
// same association and stated basis. Never silently replace a disputed identity.
export function mergeAssetRegistries(base,incoming){
 const left=createAssetRegistry(base),right=createAssetRegistry(incoming);
 const bindings=left.document().bindings,known=new Map(bindings.map(b=>[key(b),b]));
 let added=0,repeated=0;
 for(const b of right.document().bindings){
  const prior=known.get(key(b));
  if(prior){
   need(['assetId','datasetId','revision','nodeId','kind','basis'].every(k=>prior[k]===b[k]),'Conflicting asset association; independent resolution required');
   repeated++;continue;
  }
  known.set(key(b),b);bindings.push(b);added++;
 }
 return {registry:createAssetRegistry({schema:REGISTRY_SCHEMA,bindings}),added,repeated};
}
