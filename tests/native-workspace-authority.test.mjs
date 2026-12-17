// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeWorkspaceAuthority,validateNativeWorkspaceRequest} from '../desktop/native-workspace.mjs';
const origin='http://127.0.0.1:8760',url=origin+'/#workspace=project',sha='a'.repeat(64),next='b'.repeat(64),doc={schema:'fixture',active:0,projects:[{name:'Reference',ecus:[{id:'ecu-front'}]}]};
const request=(action,fields={})=>({version:1,action,...fields});
function view(){const frame={url},sender={mainFrame:frame,getURL:()=>frame.url};return {sender,senderFrame:frame};}
function fixture(){let record={state:'VALID',sha256:sha,workspace:doc},previous=null,calls=0;const store={read:async()=>structuredClone(record),save:async(text,expected)=>{calls++;if(expected!==record.sha256)throw Error('Stale revision');previous=record;record={state:'VALID',sha256:next,workspace:JSON.parse(text),changed:true,durability:'FILE_AND_DIRECTORY_SYNCED'};return structuredClone(record);},restorePrevious:async expected=>{if(expected!==record.sha256||!previous)throw Error('Stale revision');record=previous;return structuredClone(record);}};const authority=createNativeWorkspaceAuthority({store,admitURL:u=>u.startsWith(origin+'/#workspace=')});return {authority,calls:()=>calls};}
test('two granted native views share the single store and reject stale edits',async()=>{const {authority,calls}=fixture(),a=view(),b=view();authority.grant(a.sender);authority.grant(b.sender);assert.equal((await authority.invoke(a,request('read'))).sha256,sha);assert.equal((await authority.invoke(b,request('read'))).sha256,sha);const edited=structuredClone(doc);edited.projects[0].name='Edited';await authority.invoke(a,request('save',{expectedSha256:sha,text:JSON.stringify(edited)}));assert.equal((await authority.invoke(b,request('read'))).workspace.projects[0].name,'Edited');assert.deepEqual(await authority.invoke(b,request('revision')),{version:1,state:'VALID',sha256:next});await assert.rejects(authority.invoke(b,request('save',{expectedSha256:sha,text:JSON.stringify(doc)})),/Stale/);assert.equal(calls(),2);await authority.invoke(b,request('restore',{expectedSha256:next}));assert.equal((await authority.invoke(a,request('read'))).sha256,sha);});
test('granted views share only revision-bound selection; save clears selection',async()=>{const {authority}=fixture(),a=view(),b=view();authority.grant(a.sender);authority.grant(b.sender);const selected=await authority.invoke(a,request('selection-publish',{selection:{expectedSha256:sha,index:0,entityId:'ecu-front'}}));assert.deepEqual(await authority.invoke(b,request('selection-read')),selected);await authority.invoke(b,request('save',{expectedSha256:sha,text:JSON.stringify(doc)}));assert.deepEqual(await authority.invoke(a,request('selection-read')),{version:1,selection:null});await assert.rejects(authority.invoke(a,request('selection-publish',{selection:{expectedSha256:sha,index:0,entityId:'ecu-front'}})));});
test('ungranted, external, child-frame and revoked views and arbitrary actions refused',async()=>{const {authority,calls}=fixture(),a=view(),b=view();await assert.rejects(authority.invoke(a,request('read')),/grant refused/);authority.grant(a.sender);await assert.rejects(authority.invoke({...a,senderFrame:{url}},request('read')));a.senderFrame.url='https://example.com';await assert.rejects(authority.invoke(a,request('read')));a.senderFrame.url=url;for(const value of [request('execute'),request('read',{path:'/tmp/file'}),request('save',{expectedSha256:sha,text:'x'.repeat(8000001)}),request('save',{expectedSha256:'wrong',text:'{}'})])await assert.rejects(authority.invoke(a,value));assert.equal(calls(),0);authority.revoke(a.sender);await assert.rejects(authority.invoke(a,request('read')));authority.grant(b.sender);authority.closeAdmission();await assert.rejects(authority.invoke(b,request('read')));assert.throws(()=>authority.grant(a.sender));assert.throws(()=>validateNativeWorkspaceRequest(request('restore',{expectedSha256:sha,command:'arbitrary'})));});

test('revoked or replaced grants cannot publish a pending selection into another window',async()=>{
 for(const mode of ['revoke','regrant','navigate','close']){
  let finish;
  const store={read:()=>new Promise(resolve=>finish=resolve),save:async()=>{},restorePrevious:async()=>{}};
  const authority=createNativeWorkspaceAuthority({store,admitURL:u=>u.startsWith(origin+'/#workspace=')});
  const a=view(),b=view();authority.grant(a.sender);authority.grant(b.sender);
  const pending=authority.invoke(a,request('selection-publish',{selection:{expectedSha256:sha,index:0,entityId:'ecu-front'}}));
  if(mode==='navigate')a.senderFrame.url='https://example.com';
  else if(mode==='close')authority.closeAdmission();
  else{authority.revoke(a.sender);if(mode==='regrant')authority.grant(a.sender);}
  finish({state:'VALID',sha256:sha,workspace:doc});
  await assert.rejects(pending,/no longer current/);
  if(mode!=='close')assert.deepEqual(await authority.invoke(b,request('selection-read')),{version:1,selection:null});
 }
});
test('repeating a grant for the same live window does not invalidate its current operation',async()=>{
 let finish;
 const authority=createNativeWorkspaceAuthority({store:{read:()=>new Promise(resolve=>finish=resolve),save:async()=>{},restorePrevious:async()=>{}},admitURL:()=>true});
 const a=view();authority.grant(a.sender);
 const pending=authority.invoke(a,request('selection-publish',{selection:{expectedSha256:sha,index:0,entityId:'ecu-front'}}));
 authority.grant(a.sender);
 finish({state:'VALID',sha256:sha,workspace:doc});
 assert.equal((await pending).selection.entityId,'ecu-front');
});
