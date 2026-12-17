// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded local-only retrieval and non-safety configuration admission. */
import {redact} from './assistant-policy.mjs';
const MAX_DOCUMENTS=64,MAX_DOCUMENT_CHARS=128000,MAX_CORPUS_CHARS=2000000;
const require=(condition,message)=>{if(!condition)throw Error(message);};
const tokens=s=>[...new Set(s.toLowerCase().match(/[\p{L}\p{N}_-]{2,80}/gu)??[])].slice(0,32);
export function createEngineeringCorpus({hash}){
 require(typeof hash==='function','Digest adapter required');
 const documents=new Map();let total=0,generation=0;
 async function add(name,text){
  require(typeof name==='string'&&name.length>0&&name.length<=120&&!/[\x00-\x1f\\/]/.test(name)&&redact(name)===name,'Invalid document name');
  require(typeof text==='string'&&text.length>0&&text.length<=MAX_DOCUMENT_CHARS&&redact(text)===text,'Sensitive or oversized document refused');
  const g=generation,digest=await hash(text);
  require(g===generation&&typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest),'Corpus changed or invalid digest');
  if(documents.has(digest))return false;
  require(documents.size<MAX_DOCUMENTS&&total+text.length<=MAX_CORPUS_CHARS,'Corpus capacity exceeded');
  const chunks=[];for(let start=0;start<text.length;start+=1600){const end=Math.min(text.length,start+1800);const excerpt=text.slice(start,end);chunks.push({start,end,text:excerpt,lower:excerpt.toLowerCase()});}
  documents.set(digest,{name,digest,chunks,length:text.length});total+=text.length;return true;
 }
 function search(query,{limit=6}={}){
  require(typeof query==='string'&&query.length<=1000&&Number.isInteger(limit)&&limit>=1&&limit<=8,'Invalid corpus query');
  const terms=tokens(query);if(!terms.length)return [];
  const matches=[];for(const doc of documents.values())for(const c of doc.chunks){
   const score=terms.reduce((n,t)=>n+(c.lower.includes(t)?1:0)+(doc.name.toLowerCase().includes(t)?1:0),0);
   if(score)matches.push({score,id:'doc:'+doc.digest+':'+c.start,kind:'document',label:doc.name,revision:'sha256:'+doc.digest,text:c.text,start:c.start,end:c.end});
  }
  return matches.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,limit).map(({score,start,end,...x})=>({...x,label:x.label+' ['+start+'–'+end+']'}));
 }
 return Object.freeze({add,search,list:()=>[...documents.values()].map(({name,digest,length})=>({name,digest,length})),clear(){generation++;documents.clear();total=0;}});
}
export function admitMetadataChange(before,after,parse){
 const a=parse(before),b=parse(after);
 require(typeof b.name==='string'&&b.name.trim()===b.name&&b.name.length>0&&b.name.length<=100&&a.name!==b.name,'Only a nonempty changed project display name is eligible');
 require(JSON.stringify({...a,name:b.name})===JSON.stringify(b),'Engineering configuration changes require normal human engineering review');
 return b;
}
