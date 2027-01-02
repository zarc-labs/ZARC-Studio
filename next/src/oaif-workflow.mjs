// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// React workbench data boundary; the frozen core is the only OAIF admission authority.
import {admitBrowserBytes,digestBytes,OAIF_RELEASE} from '../../core/oaif-browser-admission.mjs';
import {decodeOaifDocument} from '../../core/oaif-encoding.mjs';
import {SCHEMA_TEXT} from '../../core/oaif-schema-bundle.mjs';
import {inspectPinnedReview} from '../../lab/oaif-review-inspection.mjs';

const MAX_OAIF_BYTES=2*1024*1024;
const schemas=Object.fromEntries(Object.entries(SCHEMA_TEXT).map(([key,text])=>[key,JSON.parse(text)]));
export const OAIF_FAMILIES=Object.freeze(Object.entries(schemas).map(([key,schema])=>Object.freeze({
 key,format:schema.properties.format.const,title:schema.title,required:Object.freeze([...schema.required]),
 library:['composition','interaction','representations'].includes(key),timing:key==='interaction'
})));
export {OAIF_RELEASE};
const pinPattern=/^[a-f0-9]{64}$/;
function bytes(raw){
 if(!(raw instanceof Uint8Array)||raw.length<1||raw.length>MAX_OAIF_BYTES)throw new TypeError('Expected nonempty OAIF bytes within 2 MiB.');
 return raw;
}
export async function readOaifFile(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_OAIF_BYTES)throw new TypeError('Choose a nonempty local JSON file of at most 2 MiB.');
 const raw=new Uint8Array(await file.arrayBuffer());if(raw.length!==file.size)throw new TypeError('Selected file size changed.');
 return bytes(raw);
}
export function oaifDraftBytes(text){
 if(typeof text!=='string'||text.length>MAX_OAIF_BYTES)throw new TypeError('Draft exceeds the local byte limit.');
 return bytes(new TextEncoder().encode(text));
}
// Scaffolds are drafts, not automatically selected authority or valid samples.
// Only the core can decide if a supplied draft satisfies its schema and semantics.
export function oaifScaffold(key){
 const schema=schemas[key];if(!Object.hasOwn(schemas,key))throw new TypeError('Unknown OAIF document family.');
 const draft={};
 for(const name of schema.required){
  const property=schema.properties[name];
  draft[name]=name==='format'?property.const:name==='version'?'1.0.0':name==='id'||name==='library'&&key==='semantic-library'?'local.example':property.type==='array'?[]:null;
 }
 if(key==='engineering-package'){draft.namespace='local.example';draft.id='local.example.package';}
 if(key==='semantic-library')draft.library='local.example';
 return JSON.stringify(draft,null,2)+'\n';
}
export async function inspectOaifDeclaration(raw,{mode='pinned',pin='',libraryBytes,timingBytes}={}){
 const source=bytes(raw).slice();
 if(mode!=='pinned'&&mode!=='draft')throw new TypeError('Unknown admission mode.');
 if(mode==='pinned'&&(typeof pin!=='string'||!pinPattern.test(pin)))throw new TypeError('Enter the separately supplied lowercase SHA-256 pin.');
 const context={};
 if(libraryBytes!==undefined)context.libraryBytes=bytes(libraryBytes).slice();
 if(timingBytes!==undefined)context.timingBytes=bytes(timingBytes).slice();
 const sha256=await digestBytes(source);
 if(mode==='pinned'&&sha256!==pin)throw new TypeError('Source SHA-256 mismatch.');
 const verdict=await admitBrowserBytes(source,context);
 if(verdict!=='ADMIT')throw new TypeError('OAIF declaration refused: '+verdict);
 const document=decodeOaifDocument(source).document;
 return {kind:'OAIF7_DECLARATION',document,format:document.format,release:OAIF_RELEASE.version,oaifCommit:OAIF_RELEASE.commit,
  sha256,pinMatched:mode==='pinned',mode,bytes:source,
  contextDigests:Object.fromEntries(await Promise.all(Object.entries(context).map(async([name,data])=>[name,await digestBytes(data)])))};
}
export async function inspectHistoricalOaif(raw,pin){
 const source=bytes(raw).slice();
 if(typeof pin!=='string'||!pinPattern.test(pin))throw new TypeError('Enter the separately supplied lowercase SHA-256 pin.');
 return inspectPinnedReview(source,pin);
}
// Abort publication, not authority computation: stale async outcomes never replace a newer selection.
export function createOaifReviewSession(inspect=inspectOaifDeclaration){
 let generation=0,result=null;
 return {
  clear(){generation++;result=null;},
  get result(){return result;},
  async run(raw,options){
   const ticket=++generation;result=null;
   try{const next=await inspect(raw,options);if(ticket!==generation)return null;result=next;return next;}
   catch(error){if(ticket!==generation)return null;throw error;}
  }
 };
}
export function declarationPage(document,query='',page=0,pageSize=50){
 if(!document||typeof document!=='object'||Array.isArray(document)||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw new TypeError('Invalid declaration view.');
 const needle=String(query).slice(0,128).toLowerCase();
 const rows=Object.entries(document).flatMap(([name,value])=>Array.isArray(value)?value.length?value.map((item,index)=>[name+'['+index+']',JSON.stringify(item)]):[[name,'[]']]:[[name,JSON.stringify(value)]]).filter(row=>row.some(value=>value.toLowerCase().includes(needle)));
 const pages=Math.max(1,Math.ceil(rows.length/pageSize));const current=Math.max(0,Math.min(pages-1,Number.isSafeInteger(page)?page:0));
 return {rows:rows.slice(current*pageSize,(current+1)*pageSize),count:rows.length,pages,page:current};
}
export function historicalPage(review,query='',page=0,pageSize=50){
 if(!review||!Array.isArray(review.rows)||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw new TypeError('Invalid historical view.');
 const needle=String(query).slice(0,128).toLowerCase();
 const rows=review.rows.filter(row=>JSON.stringify(row).toLowerCase().includes(needle));
 const pages=Math.max(1,Math.ceil(rows.length/pageSize));const current=Math.max(0,Math.min(pages-1,Number.isSafeInteger(page)?page:0));
 return {rows:rows.slice(current*pageSize,(current+1)*pageSize),count:rows.length,page:current,pages};
}
// User-declared local association is intentionally NOT an OAIF binding or runtime evidence.
// A digest ties the association to the exact current snapshot serialization.
export async function createProjectAssociation({result,snapshot,entityKind,entityId,rationale}){
 if(result?.kind!=='OAIF7_DECLARATION'||!pinPattern.test(result.sha256)||!['ecu','service'].includes(entityKind))throw new TypeError('Select an admitted declaration and a project entity.');
 const collection=entityKind==='ecu'?snapshot.ecus:snapshot.services;
 if(!collection?.some(entity=>entity.id===entityId))throw new TypeError('Entity is not present in the selected project.');
 if(typeof rationale!=='string'||!rationale.trim()||rationale.length>500)throw new TypeError('Supply a bounded association rationale.');
 const serialized=JSON.stringify(snapshot);
 return {schema:'zarc.studio.oaif-local-association/1',declarationSha256:result.sha256,format:result.format,release:result.release,
  sourcePinMatched:result.pinMatched,project:{name:snapshot.name,snapshotSha256:await digestBytes(new TextEncoder().encode(serialized)),snapshotEncoding:'UTF-8 JSON.stringify of the active Workbench snapshot'},
  entity:{kind:entityKind,id:entityId},rationale:rationale.trim(),acceptance:'NOT RUN',interpretation:'User-declared local association only; no semantic compatibility, provider binding or runtime conformance established.'};
}
