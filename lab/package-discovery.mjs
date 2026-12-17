// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Offline local/private package discovery: scan a declared local directory for
// declarative extension manifests and return admitted candidates with licensing
// metadata. Filesystem reads only; no network, no execution, no signature trust.
// Admission is manifest validation via the public SDK v1 profile, identical to
// discoverExtensionsV1 records: MANIFEST_VALIDATED_ONLY.
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {EXTENSION_SDK_V1,parseExtensionManifestV1} from './extension-sdk-v1.mjs';

const MAX_CANDIDATES=64,MAX_SOURCE_LABEL=256;
const need=(ok,msg)=>{if(!ok)throw new Error(msg)};

export function discoverLocalPackages(root,options={}){
 if(typeof root!=='string'||!root)throw new Error('A declared local directory is required');
 if(options===null||typeof options!=='object'||Array.isArray(options))throw new Error('Invalid discovery options');
 const allowed=new Set(['source']);
 for(const key of Object.keys(options))need(allowed.has(key),'Unsupported discovery option: '+key);
 let source='local directory';
 if(options.source!==undefined){
  need(typeof options.source==='string'&&options.source.trim()&&
   new TextEncoder().encode(options.source).length<=MAX_SOURCE_LABEL,'Invalid discovery source label');
  source=options.source;
 }
 let entries;
 try{entries=readdirSync(root,{withFileTypes:true})}
 catch{throw new Error('Declared local directory is not readable: '+root)}
 const candidates=entries.filter(e=>e.isFile()&&e.name.endsWith('.json'))
  .map(e=>e.name).sort();
 need(candidates.length<=MAX_CANDIDATES,'Too many candidate manifests in '+root);
 const admitted=[],rejected=[];
 for(const name of candidates){
  const path=join(root,name);
  try{
   need(statSync(path).size<=EXTENSION_SDK_V1.maxManifestBytes,'Manifest exceeds the SDK byte limit');
   const manifest=parseExtensionManifestV1(readFileSync(path,'utf8'));
   admitted.push(Object.freeze({source,id:manifest.id,version:manifest.version,path,
    license:manifest.license??null,licenseDeclared:manifest.license!==undefined,
    signalCount:manifest.signals.length,admission:'MANIFEST_VALIDATED_ONLY',
    signatureVerified:false,executable:false}));
  }catch(error){rejected.push(Object.freeze({source,path,reason:error.message}))}
 }
 admitted.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 rejected.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 return Object.freeze({apiVersion:1,origin:'local-directory',source,
  admitted:Object.freeze(admitted),rejected:Object.freeze(rejected)});
}