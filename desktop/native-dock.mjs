// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit presentation handoff between granted saved-workspace windows. */
import {randomUUID} from 'node:crypto';
import {desktopWorkspacePages} from '../core/desktop-layout.mjs';
export const nativeDockChannel='zarc:native-dock:request';
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const ticket=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function validateDockRequest(v){
 if(v?.version!==1)throw Error('Invalid native dock request');
 switch(v.action){
  case 'detach':case 'reattach':if(exact(v,['version','action','page','sha256','index'])&&desktopWorkspacePages.includes(v.page)&&sha(v.sha256)&&Number.isInteger(v.index)&&v.index>=0&&v.index<8)return {...v};break;
  case 'take':if(exact(v,['version','action']))return {...v};break;
  case 'ack':if(exact(v,['version','action','ticket','accepted'])&&ticket(v.ticket)&&typeof v.accepted==='boolean')return {...v};break;
  case 'close':if(exact(v,['version','action','ticket'])&&ticket(v.ticket))return {...v};break;
 }
 throw Error('Invalid native dock request');
}
export function createNativeDockAuthority({read,admitURL,confirmDetach,chooseTarget,openWindow,closeWindow,timeoutMs=30000}){
 if(![read,admitURL,confirmDetach,chooseTarget,openWindow,closeWindow].every(v=>typeof v==='function')||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw Error('Native docking dependencies unavailable');
 const granted=new WeakSet(),outgoing=new Map(),incoming=new Map(),receipts=new WeakMap();let closing=false;
 const allowed=e=>!closing&&e?.sender&&e.senderFrame&&granted.has(e.sender)&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===e.sender.getURL()&&admitURL(e.senderFrame.url);
 async function requireRevision(v){const r=await read();if(r?.state!=='VALID'||r.sha256!==v.sha256||r.workspace?.active!==v.index||!r.workspace.projects?.[v.index])throw Error('Saved workspace revision changed; no docking transfer');}
 function finish(tx,status){if(tx.done)return;tx.done=true;clearTimeout(tx.timer);if(outgoing.get(tx.source)===tx)outgoing.delete(tx.source);if(incoming.get(tx.target)===tx)incoming.delete(tx.target);if(status==='accepted'&&tx.offer.mode==='reattach')receipts.set(tx.source,{offer:tx.offer,target:tx.target,expires:Date.now()+30000});tx.resolve?.({version:1,status,ticket:tx.offer.ticket});}
 function grant(contents){if(closing||!contents||typeof contents!=='object')throw Error('Dock grant unavailable');granted.add(contents);}
 function revoke(contents){granted.delete(contents);receipts.delete(contents);for(const tx of [outgoing.get(contents),incoming.get(contents)])if(tx)finish(tx,'refused');}
 async function start(event,v){
  const source=event.sender;if(outgoing.has(source)||incoming.has(source))throw Error('Another dock transfer is active');receipts.delete(source);
  const tx={source,target:null,offer:{ticket:randomUUID(),mode:v.action,page:v.page,sha256:v.sha256,index:v.index},done:false,taken:false};outgoing.set(source,tx);
  try{
   await requireRevision(v);if(!allowed(event)||tx.done)throw Error('Dock source no longer current');
   let target=null;
   if(v.action==='detach'){if(!await confirmDetach(source,v.page))return {version:1,status:'cancelled',ticket:tx.offer.ticket};if(!allowed(event)||tx.done)throw Error('Dock source no longer current');await requireRevision(v);if(!allowed(event)||tx.done)throw Error('Dock source no longer current');target=openWindow(v.page);}
   else target=await chooseTarget(source,v.page);
   if(!target)return {version:1,status:'cancelled',ticket:tx.offer.ticket};
   if(!allowed(event)||tx.done||target===source||!granted.has(target)||outgoing.has(target)||incoming.has(target))throw Error('Dock destination unavailable');
   await requireRevision(v);if(!allowed(event)||tx.done||!granted.has(target)||incoming.has(target)||outgoing.has(target))throw Error('Dock transfer no longer current');
   tx.target=target;incoming.set(target,tx);
   return await new Promise(resolve=>{tx.resolve=resolve;tx.timer=setTimeout(()=>finish(tx,'timeout'),timeoutMs);});
  }finally{if(!tx.done)finish(tx,'refused');}
 }
 async function invoke(event,request,...extra){
  if(extra.length||!allowed(event))throw Error('Native dock grant refused');const v=validateDockRequest(request),sender=event.sender;
  if(v.action==='detach'||v.action==='reattach')return start(event,v);
  if(v.action==='take'){const tx=incoming.get(sender);if(!tx||tx.taken)return {version:1,offer:null};tx.taken=true;return {version:1,offer:{...tx.offer}};}
  if(v.action==='ack'){
   const tx=incoming.get(sender);if(!tx||!tx.taken||tx.offer.ticket!==v.ticket||tx.acknowledging)throw Error('Unknown dock offer');tx.acknowledging=true;
   if(v.accepted){try{await requireRevision(tx.offer);}catch{finish(tx,'refused');return {version:1,status:'refused'};}}
   if(!allowed(event)||tx.done||!granted.has(tx.source))throw Error('Dock offer expired');const status=v.accepted?'accepted':'refused';finish(tx,status);return {version:1,status};
  }
  const receipt=receipts.get(sender);if(!receipt||receipt.offer.ticket!==v.ticket||receipt.expires<Date.now()||!granted.has(receipt.target))throw Error('No current reattachment receipt');receipts.delete(sender);await requireRevision(receipt.offer);if(!allowed(event)||!granted.has(receipt.target))throw Error('Dock source or destination no longer current');closeWindow(sender);return {version:1,status:'closing'};
 }
 return Object.freeze({grant,revoke,invoke,closeAdmission(){closing=true;for(const tx of outgoing.values())finish(tx,'refused');}});
}
