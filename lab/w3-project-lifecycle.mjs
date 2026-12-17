// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Wave W3 project-lifecycle support: templates, duplication, recent-project
// registry, dependency resolution over explicit external asset references,
// version compatibility, archiving and integrity checking. Pure data and
// rules; no filesystem, no runtime authority. Portable project documents
// themselves stay in lab/project.mjs; native backup/restore and autosave stay
// in services/storage.mjs and cli/project-autosave.mjs. Every document is
// schema-tagged, canonically serialized and re-validated on load, so a
// tampered or drifted document fails closed instead of loading silently.
import {createProject,parseProject,serializeProject,MAX_PROJECT_BYTES} from './project.mjs';

const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const clone=value=>JSON.parse(JSON.stringify(value));
const need=(ok,message)=>{if(!ok)throw Error(message)};
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value);
const ident=value=>text(value,96)&&/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value);
const sha=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;

/* Named, curated starting points. Each id maps onto the admitted vehicle
   kinds and architectures of lab/domain.mjs, so a template can never widen
   the validated project configuration surface. */
export const PROJECT_TEMPLATES=Object.freeze([
 {id:'ev-zonal-reference',kind:'EV',architecture:'zonal',label:'EV virtual reference on a zonal architecture'},
 {id:'ev-domain-reference',kind:'EV',architecture:'domain',label:'EV virtual reference on a domain architecture'},
 {id:'ice-distributed-reference',kind:'ICE',architecture:'distributed',label:'ICE virtual reference on a distributed architecture'},
 {id:'hybrid-centralized-reference',kind:'Hybrid',architecture:'centralized',label:'Hybrid virtual reference on a centralized architecture'},
 {id:'commercial-hybrid-reference',kind:'Commercial',architecture:'hybrid',label:'Commercial virtual reference on a hybrid architecture'}
].map(entry=>Object.freeze(entry)));

export function findProjectTemplate(templateId){
 const found=PROJECT_TEMPLATES.filter(entry=>entry.id===templateId);
 need(found.length===1,'Unknown project template: '+JSON.stringify(templateId));
 return found[0];
}
export function createProjectFromTemplate(templateId,{name}={}){
 const template=findProjectTemplate(templateId);
 return createProject({name,kind:template.kind,architecture:template.architecture});
}

/* Duplicate an existing validated configuration under a new name. The source
   document is re-admitted first, so a corrupt or unsupported source never
   produces a duplicate; edits the source carries are preserved. */
export function duplicateProject(project,newName){
 const source=parseProject(serializeProject(project));
 const title=typeof newName==='string'?newName.trim():'';
 need(title&&title.length<=100,'Duplicate project name must be 1-100 characters after trimming whitespace');
 const copy=clone(source);
 copy.name=title;
 return parseProject(serializeProject(copy));
}

/* External asset references live beside the configuration, never inside it:
   portable project documents keep the admitted version-1 configuration only.
   A manifest binds one project document to a bounded list of declared asset
   references. An asset record carries an optional expected SHA-256; the
   manifest never claims an asset is present, only what the project needs. */
export const PROJECT_MANIFEST_SCHEMA='zarc-studio.project-manifest/1';
export const MAX_MANIFEST_ASSETS=64;
export const ASSET_KINDS=Object.freeze(['model','measurement','requirement','document','simulation']);
export const MAX_MANIFEST_BYTES=MAX_PROJECT_BYTES+131072;

function assetRecord(asset){
 need(asset&&typeof asset==='object'&&!Array.isArray(asset),'Asset reference must be a JSON object');
 const keys=Object.keys(asset).sort();
 need(keys.length===5&&JSON.stringify(keys)===JSON.stringify(['expectedSha256','id','kind','label','required']),'Unsupported asset reference field');
 need(ident(asset.id),'Asset reference id must be 1-96 identifier characters');
 need(ASSET_KINDS.includes(asset.kind),'Unsupported asset reference kind');
 need(text(asset.label,256),'Asset reference label must be 1-256 characters');
 need(asset.expectedSha256===null||sha(asset.expectedSha256),'Asset reference checksum must be a lowercase SHA-256 or null');
 need(typeof asset.required==='boolean','Asset reference required flag must be boolean');
 return Object.freeze({id:asset.id,kind:asset.kind,label:asset.label,expectedSha256:asset.expectedSha256,required:asset.required});
}
export function createProjectManifest(project,assets=[]){
 const document=parseProject(serializeProject(project));
 need(Array.isArray(assets)&&assets.length<=MAX_MANIFEST_ASSETS,'Asset reference inventory limit is '+MAX_MANIFEST_ASSETS);
 const ids=new Set(),records=[];
 for(const asset of assets){
  const record=assetRecord(asset);
  need(!ids.has(record.id),'Duplicate asset reference id: '+record.id);
  ids.add(record.id);records.push(record);
 }
 return Object.freeze({schema:PROJECT_MANIFEST_SCHEMA,project:document,assets:Object.freeze(records)});
}
export function serializeProjectManifest(manifest){
 need(manifest&&manifest.schema===PROJECT_MANIFEST_SCHEMA,'Expected a project manifest');
 const canonical=JSON.stringify({schema:PROJECT_MANIFEST_SCHEMA,project:parseProject(serializeProject(manifest.project)),assets:(manifest.assets??[]).map(assetRecord)});
 need(size(canonical)<=MAX_MANIFEST_BYTES,'Project manifest exceeds the byte limit');
 return canonical;
}
export function parseProjectManifest(text){
 need(typeof text==='string','Project manifest must be JSON text');
 need(size(text)<=MAX_MANIFEST_BYTES,'Project manifest exceeds the byte limit');
 let source;
 try{source=JSON.parse(text)}catch{throw Error('Malformed project manifest JSON')}
 need(source&&typeof source==='object'&&!Array.isArray(source),'Project manifest must be a JSON object');
 const keys=Object.keys(source).sort();
 need(keys.length===3&&JSON.stringify(keys)===JSON.stringify(['assets','project','schema']),'Unsupported project manifest field');
 need(source.schema===PROJECT_MANIFEST_SCHEMA,'Unsupported project manifest schema');
 need(Array.isArray(source.assets)&&source.assets.length<=MAX_MANIFEST_ASSETS,'Asset reference inventory limit');
 const ids=new Set(),assets=[];
 for(const asset of source.assets){
  const record=assetRecord(asset);
  need(!ids.has(record.id),'Duplicate asset reference id: '+record.id);
  ids.add(record.id);assets.push(record);
 }
 return createProjectManifest(source.project,assets);
}

/* A frozen archive wraps a fully validated manifest with a bounded note and a
   caller-supplied sequence number. Restore re-admits the whole document; no
   field outside the archive schema can travel with it. */
export const PROJECT_ARCHIVE_SCHEMA='zarc-studio.project-archive/1';
export const MAX_ARCHIVE_NOTE=1000;
export function createProjectArchive(manifest,{note='',archivedSeq}={}){
 const canonical=serializeProjectManifest(manifest);
 need(typeof note==='string'&&note.length<=MAX_ARCHIVE_NOTE&&!/[\x00-\x1f\x7f]/.test(note),'Archive note must be at most '+MAX_ARCHIVE_NOTE+' characters');
 need(integer(archivedSeq),'Archive sequence must be a non-negative safe integer');
 const document={schema:PROJECT_ARCHIVE_SCHEMA,manifest:JSON.parse(canonical),note,archivedSeq};
 const text=JSON.stringify(document);
 need(size(text)<=MAX_MANIFEST_BYTES+4096,'Project archive exceeds the byte limit');
 return text;
}
export function parseProjectArchive(text){
 need(typeof text==='string','Project archive must be JSON text');
 let source;
 try{source=JSON.parse(text)}catch{throw Error('Malformed project archive JSON')}
 need(source&&typeof source==='object'&&!Array.isArray(source),'Project archive must be a JSON object');
 const keys=Object.keys(source).sort();
 need(keys.length===4&&JSON.stringify(keys)===JSON.stringify(['archivedSeq','manifest','note','schema']),'Unsupported project archive field');
 need(source.schema===PROJECT_ARCHIVE_SCHEMA,'Unsupported project archive schema');
 const manifest=parseProjectManifest(JSON.stringify(source.manifest));
 need(typeof source.note==='string'&&source.note.length<=MAX_ARCHIVE_NOTE&&!/[\x00-\x1f\x7f]/.test(source.note),'Invalid archive note');
 need(integer(source.archivedSeq),'Invalid archive sequence');
 return Object.freeze({manifest,note:source.note,archivedSeq:source.archivedSeq});
}

/* Recent projects: a bounded most-recently-used registry. The caller supplies
   a monotonic open sequence; the registry only orders and trims. Identity is
   the trimmed NFC-lowercased name, matching the workspace naming rule. */
export const RECENT_PROJECTS_SCHEMA='zarc-studio.recent-projects/1';
export const MAX_RECENT_ENTRIES=16;
const recentIdentity=project=>project.name.trim().normalize('NFC').toLowerCase();
export function createRecentProjects({limit=MAX_RECENT_ENTRIES}={}){
 need(Number.isInteger(limit)&&limit>0&&limit<=MAX_RECENT_ENTRIES,'Recent-project limit must be 1-'+MAX_RECENT_ENTRIES);
 let entries=[],lastSeq=null;
 function publish(next){
  entries=next.slice(0,limit);
 }
 return Object.freeze({
  list:()=>entries.map(entry=>({...entry})),
  record({name,kind,architecture,openedSeq}){
   need(text(name,100),'Recent project name must be 1-100 characters');
   need(text(kind,32)&&text(architecture,32),'Invalid recent project kind or architecture');
   need(integer(openedSeq),'Recent open sequence must be a non-negative safe integer');
   need(lastSeq===null||openedSeq>lastSeq,'Recent open sequence must advance monotonically');
   lastSeq=openedSeq;
   const identity=recentIdentity({name}),entry=Object.freeze({name:name.trim(),kind,architecture,openedSeq,identity});
   publish([entry,...entries.filter(existing=>existing.identity!==identity)]);
   return {...entry};
  },
  remove(name){
   const identity=recentIdentity({name});
   const next=entries.filter(entry=>entry.identity!==identity);
   need(next.length!==entries.length,'Recent project is not in the registry');
   publish(next);
  },
  exportText(){
   const canonical=JSON.stringify({schema:RECENT_PROJECTS_SCHEMA,entries});
   need(size(canonical)<=65536,'Recent-project registry exceeds the byte limit');
   return canonical;
  },
  restore(input){
   need(typeof input==='string','Recent-project registry must be JSON text');
   need(size(input)<=65536,'Recent-project registry exceeds the byte limit');
   let source;
   try{source=JSON.parse(input)}catch{throw Error('Malformed recent-project registry JSON')}
   need(source&&typeof source==='object'&&!Array.isArray(source),'Recent-project registry must be a JSON object');
   const keys=Object.keys(source).sort();
   need(keys.length===2&&JSON.stringify(keys)===JSON.stringify(['entries','schema']),'Unsupported recent-project registry field');
   need(source.schema===RECENT_PROJECTS_SCHEMA,'Unsupported recent-project registry schema');
   need(Array.isArray(source.entries)&&source.entries.length<=limit,'Recent-project registry inventory limit');
   const identities=new Set(),next=[];
   for(const entry of source.entries){
    need(entry&&typeof entry==='object'&&!Array.isArray(entry),'Invalid recent-project entry');
    const entryKeys=Object.keys(entry).sort();
    need(entryKeys.length===5&&JSON.stringify(entryKeys)===JSON.stringify(['architecture','identity','kind','name','openedSeq']),'Unsupported recent-project entry field');
    need(text(entry.name,100)&&text(entry.kind,32)&&text(entry.architecture,32)&&integer(entry.openedSeq),'Invalid recent-project entry');
    const identity=recentIdentity(entry);
    need(identity===entry.identity,'Recent-project identity does not match its name');
    need(!identities.has(identity),'Duplicate recent-project entry');
    identities.add(identity);
    next.push(Object.freeze({name:entry.name,kind:entry.kind,architecture:entry.architecture,openedSeq:entry.openedSeq,identity}));
   }
   publish(next);
   return entries.map(entry=>({...entry}));
  }
 });
}

/* Dependency resolution over explicit asset references. The caller supplies
   the asset inventory it can actually see; the resolution never invents an
   asset. An entry resolves only when the inventory holds its id and, when the
   reference declares an expected SHA-256, that exact checksum. Anything else
   is reported as missing or mismatched — never silently satisfied. */
export function resolveDependencies(manifest,inventory){
 need(Array.isArray(inventory)&&inventory.length<=MAX_MANIFEST_ASSETS*4,'Asset inventory limit');
 const seen=new Map();
 for(const entry of inventory){
  need(entry&&typeof entry==='object'&&!Array.isArray(entry),'Invalid asset inventory entry');
  const entryKeys=Object.keys(entry).sort();
  need(entryKeys.length===2&&JSON.stringify(entryKeys)===JSON.stringify(['id','sha256']),'Unsupported asset inventory field');
  need(ident(entry.id)&&sha(entry.sha256),'Invalid asset inventory entry');
  need(!seen.has(entry.id),'Duplicate asset inventory id: '+entry.id);
  seen.set(entry.id,entry.sha256);
 }
 const resolved=[],missing=[],mismatched=[];
 for(const asset of manifest.assets){
  if(!seen.has(asset.id)){missing.push(asset.id);continue;}
  if(asset.expectedSha256!==null&&seen.get(asset.id)!==asset.expectedSha256){mismatched.push(asset.id);continue;}
  resolved.push(asset.id);
 }
 return Object.freeze({
  status:missing.length===0&&mismatched.length===0?'RESOLVED':'INCOMPLETE',
  order:Object.freeze(manifest.assets.map(asset=>asset.id)),
  resolved:Object.freeze(resolved),missing:Object.freeze(missing),mismatched:Object.freeze(mismatched)
 });
}
export function detectMissingAssets(manifest,inventory){
 return resolveDependencies(manifest,inventory).missing;
}

/* Version compatibility. The admitted portable configuration is version 1
   only; anything else is reported for the explicit migration review in
   tools/project-migration.mjs and never loaded as if it were compatible. */
export const SUPPORTED_PROJECT_VERSIONS=Object.freeze([1]);
export function checkProjectCompatibility(text){
 need(typeof text==='string','Project document must be JSON text');
 need(size(text)<=MAX_PROJECT_BYTES,'Project document exceeds the byte limit');
 let source;
 try{source=JSON.parse(text)}catch{throw Error('Malformed project JSON')}
 need(source&&typeof source==='object'&&!Array.isArray(source),'Project document must be a JSON object');
 const version=source.version;
 if(!SUPPORTED_PROJECT_VERSIONS.includes(version)){
  return Object.freeze({compatible:false,version:version===null?null:version,action:'MIGRATION_REVIEW_REQUIRED'});
 }
 parseProject(serializeProject(source));
 return Object.freeze({compatible:true,version,action:'ADMITTED'});
}

/* Integrity checking: the archive text must equal its own canonical
   re-serialization, and the wrapped manifest and project must re-admit. A
   whitespace drift, a reordered key or a field that no longer re-admits fails
   closed. A self-consistent rewrite (for example a changed note) is intact:
   integrity checks the document, not a remembered reference. */
export function checkProjectIntegrity(archiveText){
 const {manifest,note,archivedSeq}=parseProjectArchive(archiveText);
 const canonical=JSON.stringify({schema:PROJECT_ARCHIVE_SCHEMA,manifest:JSON.parse(serializeProjectManifest(manifest)),note,archivedSeq});
 need(canonical===archiveText,'Project archive drifted from its canonical form');
 return Object.freeze({status:'INTACT',projectName:manifest.project.name,assetCount:manifest.assets.length});
}
/* Atomic save-as: bind a new project identity in one operation. The duplicate
   is validated before anything mutates, the workspace addition and the store
   write form one transaction, and any refusal after the workspace mutation
   restores the previous workspace text so a failed save-as never leaves a
   half-bound state. The store is injected: this layer holds no filesystem and
   reports only what the store itself claims. */
export const SAVE_AS_SCHEMA='zarc-studio.save-as/1';
export async function saveProjectAs({project,newName,workspace,store,expectedSha256=null}={}){
 need(workspace&&typeof workspace.add==='function'&&typeof workspace.exportText==='function'&&typeof workspace.restore==='function'&&typeof workspace.list==='function','Save-as requires a project workspace');
 need(store&&typeof store.save==='function','Save-as requires a document store');
 const before=workspace.exportText();
 // Validate the copy first: nothing is mutated when the name is refused.
 const copy=duplicateProject(project,newName);
 const text=serializeProject(copy);
 workspace.add(text);
 const list=workspace.list();
 const index=list.findIndex(entry=>entry.name===copy.name);
 need(index>=0,'Save-as did not bind the duplicated project into the workspace');
 const workspaceText=workspace.exportText();
 let result;
 try{
  result=await store.save(workspaceText,expectedSha256);
  need(result&&result.state==='VALID','Save-as store did not report a valid document');
  need(typeof result.sha256==='string'&&sha(result.sha256),'Save-as store did not report a document checksum');
 }catch(error){
  // Roll the workspace back to the exact text it held before the operation.
  workspace.restore(before);
  throw error;
 }
 return Object.freeze({schema:SAVE_AS_SCHEMA,status:result.changed===false?'UNCHANGED':'SAVED',
  name:copy.name,index,sha256:result.sha256,changed:result.changed!==false,
  projectCount:list.length,acceptance:'NOT RUN'});
}
