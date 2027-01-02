// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {admitBrowserBytes,digestBytes,OAIF_RELEASE} from '../core/oaif-browser-admission.mjs';

export const MAX_DOCUMENT_BYTES=2*1024*1024;
const copy=bytes=>{
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_DOCUMENT_BYTES)
  throw new TypeError('DOCUMENT_SIZE');
 return bytes.slice();
};
const cloneContext=context=>Object.fromEntries(['libraryBytes','timingBytes']
 .filter(key=>context[key]!==undefined).map(key=>[key,copy(context[key])]));
export async function readLocalDocument(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_DOCUMENT_BYTES)
  throw new TypeError('DOCUMENT_SIZE');
 const bytes=copy(new Uint8Array(await file.arrayBuffer()));
 if(bytes.length!==file.size)throw new TypeError('DOCUMENT_SIZE_CHANGED');
 return bytes;
}
const snapshot=record=>record&&{...record,bytes:record.bytes.slice(),context:cloneContext(record.context),
 contextDigests:{...record.contextDigests}};

// Validate original bytes, snapshot the explicit context and never mutate the
// committed artifact until a current, successful validation is explicitly applied.
export function createContractSession({admit=admitBrowserBytes,digest=digestBytes}={}){
 let generation=0,staged=null,validated=null,committed=null;
 return Object.freeze({
  get committed(){return snapshot(committed);},
  get validated(){return snapshot(validated);},
  get dirty(){return staged!==null;},
  stage(bytes,context={},name='document.json'){
   const next={bytes:copy(bytes),context:cloneContext(context),name:String(name)};
   generation++;validated=null;staged=next;
  },
  cancel(){generation++;staged=null;validated=null;},
  async validate(){
   if(!staged)throw new Error('NO_DRAFT');
   const ticket=++generation, candidate=staged;
   validated=null;
   const status=await admit(candidate.bytes.slice(),cloneContext(candidate.context));
   if(ticket!==generation)return {status:'SUPERSEDED'};
   if(status!=='ADMIT')return {status};
   const sha256=await digest(candidate.bytes);
   const contextDigests=Object.fromEntries(await Promise.all(Object.entries(candidate.context)
    .map(async([key,value])=>[key,await digest(value)])));
   if(ticket!==generation)return {status:'SUPERSEDED'};
   validated={...candidate,sha256,contextDigests,oaifCommit:OAIF_RELEASE.commit};
   return {status,sha256,contextDigests,changed:committed?.sha256!==sha256};
  },
  apply(){
   if(!validated)throw new Error('DRAFT_NOT_VALIDATED');
   committed=validated;generation++;staged=null;validated=null;
   return snapshot(committed);
  }
 });
}
