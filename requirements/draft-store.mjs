// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {importDraftJSON} from './draft-model.mjs';

/* One explicit local draft slot per browser origin. No operator credentials,
   host files, or normative baseline records are stored. IndexedDB read/write
   transactions serialize the compare-and-swap across tabs. */
const DATABASE='zarc-studio-local-requirements-v1', STORE='drafts', SLOT='local-project';
const LIMIT=5000000;
const bounded=text=>{
 if(typeof text!=='string'||new TextEncoder().encode(text).length>LIMIT)throw Error('Local project exceeds 5 MB UTF-8 limit');
 return importDraftJSON(text);
};
export function openDraftStore(indexedDB=globalThis.indexedDB,{slot=SLOT,database=DATABASE}={}){
 if(typeof slot!=='string'||!slot.trim()||slot.length>80||typeof database!=='string'||!database.trim())throw Error('Invalid local storage slot');
 if(!indexedDB)throw Error('Local browser storage unavailable');
 const open=()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open(database,1);
  let settled=false;
  request.onupgradeneeded=()=>{request.result.createObjectStore(STORE)};
  request.onerror=()=>{settled=true;reject(request.error??Error('Cannot open local store'))};
  request.onblocked=()=>{settled=true;reject(Error('Local store upgrade blocked'))};
  request.onsuccess=()=>{if(settled){request.result.close();return}settled=true;request.result.onversionchange=()=>request.result.close();resolve(request.result)};
 });
 const operation=async(mode,work)=>{
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
   let result,reason;
   tx.oncomplete=()=>resolve(result);
   tx.onabort=()=>reject(reason??tx.error??Error('Local storage transaction aborted'));
   tx.onerror=()=>{reason??=tx.error};
   const get=store.get(slot);
   get.onsuccess=()=>{
    try{
     const current=get.result??null;
     if(current!==null&&typeof current!=='string')throw Error('Invalid stored local project');
     result=work(store,current);
    }catch(error){reason=error;tx.abort()}
   };
  })}finally{db.close()}
 };
 const checkExpected=(current,expected)=>{if(current!==expected)throw Error('Stored draft changed in another session or has not been loaded. Load or export before replacing it.')};
 return {
  async load(){return operation('readonly',(_store,current)=>current===null?null:{token:current,draft:bounded(current)})},
  async save(draft,expected=null){
   const text=JSON.stringify(draft);bounded(text);
   return operation('readwrite',(store,current)=>{checkExpected(current,expected);store.put(text,slot);return text});
  },
  async remove(expected){return operation('readwrite',(store,current)=>{checkExpected(current,expected);store.delete(slot);return null})}
 };
}
