// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Public, versioned declarative extension SDK. No file, network, process or device authority.
import {Project,validatePackage} from './domain.mjs';

export const EXTENSION_SDK_V1=Object.freeze({
  apiVersion:1,capability:'signal-definitions',maxManifestBytes:128_000,
  maxDiscoveryBytes:2_000_000,maxDocuments:32,maxSourceBytes:256,
  executable:false,signatureVerification:false
});
const bytes=value=>new TextEncoder().encode(value).length;
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).sort().join(',')===keys;
const freeze=value=>{
  if(value!==null&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
};
function checkedText(text){
  if(typeof text!=='string'||text.length>EXTENSION_SDK_V1.maxManifestBytes||
    bytes(text)>EXTENSION_SDK_V1.maxManifestBytes)throw new TypeError('Invalid or oversized extension manifest text');
  return text;
}

// Intersection of the current runtime admission policy and published schema.
// Legacy project compatibility is unchanged.
export function parseExtensionManifestV1(text){
  let manifest;
  try{manifest=JSON.parse(checkedText(text))}catch(error){throw new TypeError('Extension manifest: '+error.message)}
  validatePackage(manifest);
  for(const signal of manifest.signals){
    if(!exact(signal,'id,schemaVersion,type,unit')||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(signal.id)||
      [...signal.unit].length>32)throw new TypeError('Signal outside public extension SDK v1 profile');
  }
  for(const type of manifest.ecuTypes??[]){
    if(!exact(type,'cost,cpu,id,name'))throw new TypeError('ECU type outside public extension SDK v1 profile');
  }
  return freeze(manifest);
}

// The caller supplies already-authorized text; source is a display label,
// never interpreted as a filesystem path or URL. No plugin code is loaded.
export function discoverExtensionsV1(documents){
  if(!Array.isArray(documents)||documents.length<1||documents.length>EXTENSION_SDK_V1.maxDocuments)
    throw new TypeError('Expected 1-32 extension manifest documents');
  let total=0;
  const ids=new Set(),sources=new Set(),records=[];
  for(const document of documents){
    if(!exact(document,'source,text')||typeof document.source!=='string'||!document.source.trim()||
      bytes(document.source)>EXTENSION_SDK_V1.maxSourceBytes||sources.has(document.source))
      throw new TypeError('Invalid or duplicate extension source label');
    const text=checkedText(document.text);
    total+=bytes(text);
    if(total>EXTENSION_SDK_V1.maxDiscoveryBytes)throw new RangeError('Extension discovery byte limit exceeded');
    const manifest=parseExtensionManifestV1(text);
    if(ids.has(manifest.id))throw new TypeError('Conflicting extension namespace: '+manifest.id);
    sources.add(document.source);ids.add(manifest.id);
    records.push({
      source:document.source,manifest,
      signals:manifest.signals.map(signal=>({
        id:manifest.id+'/v'+signal.schemaVersion+'/'+signal.id,
        originalId:signal.id,unit:signal.unit,schemaVersion:signal.schemaVersion,
        providerVersion:manifest.version,source:manifest.id
      })),
      admission:'MANIFEST_VALIDATED_ONLY',signatureVerified:false,executable:false
    });
  }
  records.sort((a,b)=>a.manifest.id<b.manifest.id?-1:a.manifest.id>b.manifest.id?1:0);
  return freeze({apiVersion:1,records});
}

// Snapshot-only lifecycle: callers must explicitly save any replacement project.
export function installExtensionV1(snapshot,text){
  const project=new Project(snapshot);
  project.install(parseExtensionManifestV1(text));
  return project.snapshot();
}
export function removeExtensionV1(snapshot,id){
  const project=new Project(snapshot);
  if(typeof id!=='string'||!project.snapshot().packages.some(m=>m.id===id))
    throw new TypeError('Unknown installed extension namespace');
  project.uninstall(id);
  return project.snapshot();
}
