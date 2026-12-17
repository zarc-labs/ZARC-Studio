// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit local workspace grant: existing durable store, never arbitrary file or runtime authority. */
import {createWorkspaceSelection,validateSelectionRequest} from '../core/workspace-selection.mjs';
const SHA=/^[a-f0-9]{64}$/,MAX_WORKSPACE_BYTES=8000000;
export const nativeWorkspaceChannel='zarc:native-workspace:request';
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const revision=v=>v===null||typeof v==='string'&&SHA.test(v);
export function validateNativeWorkspaceRequest(v){
 if(!v||v.version!==1)throw Error('Invalid native workspace request');
 switch(v.action){
  case 'read':case 'revision':case 'selection-read':if(!exact(v,['version','action']))throw Error('Unexpected workspace request fields');return {...v};
  case 'save':if(!exact(v,['version','action','expectedSha256','text'])||!revision(v.expectedSha256)||typeof v.text!=='string'||!v.text.length||Buffer.byteLength(v.text,'utf8')>MAX_WORKSPACE_BYTES)throw Error('Invalid workspace save');return {...v};
  case 'restore':if(!exact(v,['version','action','expectedSha256'])||!revision(v.expectedSha256))throw Error('Invalid workspace restore');return {...v};
  case 'selection-publish':if(!exact(v,['version','action','selection']))throw Error('Invalid selection request');return {version:1,action:v.action,selection:validateSelectionRequest(v.selection)};
  default:throw Error('Unknown native workspace operation');
 }
}
function result(record){
 if(!record||!['VALID','MISSING','CORRUPT'].includes(record.state)||!revision(record.sha256)||(record.state==='MISSING')!==(record.sha256===null)||(record.state==='VALID'?!record.workspace||typeof record.workspace!=='object'||Array.isArray(record.workspace):record.workspace!==null))throw Error('Invalid workspace store result');
 return {version:1,state:record.state,sha256:record.sha256,workspace:record.workspace===null?null:structuredClone(record.workspace),changed:record.changed??null,durability:record.durability??null};
}
export function createNativeWorkspaceAuthority({store,admitURL}){
 if(!store||!['read','save','restorePrevious'].every(k=>typeof store[k]==='function')||typeof admitURL!=='function')throw Error('Explicit trusted workspace store required');
 const granted=new WeakMap(),selection=createWorkspaceSelection(()=>store.read());
 let closing=false;
 const allowed=(event,token)=>{const sender=event?.sender,frame=event?.senderFrame;return !closing&&sender&&frame&&token&&granted.get(sender)===token&&frame===sender.mainFrame&&frame.url===sender.getURL()&&admitURL(frame.url);};
 function grant(contents){if(closing||!contents||typeof contents!=='object')throw Error('Workspace grant unavailable');if(!granted.has(contents))granted.set(contents,Object.freeze({}));}
 function revoke(contents){granted.delete(contents);}
 async function invoke(event,request,...extra){
  const token=granted.get(event?.sender),stillCurrent=()=>allowed(event,token);
  if(extra.length||!stillCurrent())throw Error('Native workspace grant refused');const v=validateNativeWorkspaceRequest(request);
  let response;
  if(v.action==='selection-read')response=selection.observe();
  else if(v.action==='selection-publish')response=await selection.publish(v.selection,stillCurrent);
  else{const record=v.action==='read'||v.action==='revision'?await store.read():v.action==='save'?await store.save(v.text,v.expectedSha256):await store.restorePrevious(v.expectedSha256);response=result(record);selection.revision(response.sha256);if(v.action==='revision')response={version:1,state:response.state,sha256:response.sha256};}
  if(!stillCurrent())throw Error('Native workspace grant no longer current');return response;
 }
 return Object.freeze({grant,revoke,invoke,closeAdmission(){closing=true;}});
}
