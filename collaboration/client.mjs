// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Same-origin collaboration transport and portable, explicitly submitted outbox. */
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const HEX=/^[a-f0-9]{64}$/;
const actions=new Set(['workspace','read','workflow','event','commit-audited','export','presence','presence-read']);
const queued=new Set(['event','commit-audited']);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const isId=x=>typeof x==='string'&&ID.test(x);
const size=x=>new TextEncoder().encode(x).length;
export function createCollaborationClient({projectId,token,fetcher=globalThis.fetch}={}) {
 if(!isId(projectId)||typeof token!=='string'||!HEX.test(token)||typeof fetcher!=='function')throw Error('Valid project and token required');
 let credential=token;
 return Object.freeze({
  async call(action,body={}) {
   if(!credential||!actions.has(action)||!body||typeof body!=='object'||Object.hasOwn(body,'projectId'))throw Error('Invalid collaboration request');
   const res=await fetcher('/api/v1/collaboration/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential},
    credentials:'omit',cache:'no-store',redirect:'error',body:JSON.stringify({projectId,...body})});
   if(!res.ok)throw Object.assign(Error(res.status===409?'Conflict or unavailable project; reload and inspect before retrying':
    [401,403].includes(res.status)?'Access denied or expired':'Collaboration request refused'),{status:res.status});
   const value=await res.json();
   if(value?.version!==1)throw Error('Unsupported collaboration response');
   return value;
  },
  close(){credential=null;}
 });
}
function validateEntry(entry) {
 if(!exact(entry,['action','body'])||!queued.has(entry.action))throw Error('Invalid queued operation');
 const b=entry.action==='event'?entry.body?.request:entry.body;
 if(!exact(entry.body,entry.action==='event'?['request']:['operationId','expectedSequence','expectedSha256','text'])||
    !exact(b,entry.action==='event'?['operationId','expectedSequence','type','payload']:['operationId','expectedSequence','expectedSha256','text'])||
    !isId(b.operationId)||b.operationId.startsWith('sys:')||!Number.isSafeInteger(b.expectedSequence)||b.expectedSequence<0)
  throw Error('Invalid queued operation');
 if(entry.action==='commit-audited'&&(!HEX.test(b.expectedSha256)||typeof b.text!=='string'||size(b.text)>2_000_000))
  throw Error('Invalid queued configuration');
 if(entry.action==='event'&&(typeof b.type!=='string'||!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload)))
  throw Error('Invalid queued workflow action');
}
export function createCollaborationOutbox({projectId,subject}={}) {
 if(!isId(projectId)||!isId(subject))throw Error('Authenticated outbox scope required');
 let entries=[],sending=false;
 const portable=()=>({schema:'zarc.studio-collaboration-outbox/1',projectId,subject,entries:structuredClone(entries)});
 function validate(list) {
  if(!Array.isArray(list)||list.length>64)throw Error('Outbox limit exceeded');
  for(const entry of list)validateEntry(entry);
  const ids=list.map(x=>(x.action==='event'?x.body.request:x.body).operationId);
  if(new Set(ids).size!==ids.length||size(JSON.stringify(list))>4_000_000)throw Error('Outbox identity or size limit exceeded');
 }
 return Object.freeze({
  list:()=>structuredClone(entries),
  enqueue(action,body) {
   if(sending)throw Error('Outbox submission active');
   const next=[...entries,{action,body:structuredClone(body)}];validate(next);entries=next;
  },
  clear(){if(sending)throw Error('Outbox submission active');entries=[];},
  exportText:()=>JSON.stringify(portable(),null,2),
  importText(text) {
   if(sending||typeof text!=='string'||size(text)>4_500_000)throw Error('Invalid outbox file');
   const value=JSON.parse(text);
   if(!exact(value,['schema','projectId','subject','entries'])||value.schema!=='zarc.studio-collaboration-outbox/1'||
      value.projectId!==projectId||value.subject!==subject)throw Error('Outbox belongs to another project or subject');
   validate(value.entries);entries=structuredClone(value.entries);
  },
  async submit(client) {
   if(sending)throw Error('Outbox submission active');
   sending=true;const completed=[];
   try {
    while(entries.length) {
     const next=entries[0],result=await client.call(next.action,next.body);
     if(next.action==='commit-audited'&&result.receipt?.state!=='COMMITTED')
      throw Error('Commit was not confirmed; inspect the receipt and create a new operation explicitly');
     completed.push({action:next.action,result});entries.shift();
    }
    return completed;
   } finally {sending=false;}
  }
 });
}
