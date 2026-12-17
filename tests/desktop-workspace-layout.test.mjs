// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDesktopLayout,editDesktopLayout,recoverWindowBounds,desktopWorkspacePages} from '../desktop/workspace-layout.mjs';
const rect={x:0,y:0,width:1200,height:800};
const initial=()=>({version:1,revision:0,windows:[{id:'main',bounds:rect,root:{kind:'group',id:'g',tabs:['vehicle','architecture','software'],active:'vehicle'}}]});
const apply=(v,a)=>editDesktopLayout(v,v.revision,a);
const split=(v,source,target,tab,s,g,direction='horizontal')=>apply(v,{kind:'split',source,target,tab,split:s,group:g,direction,side:'second'});
test('nested splits, resize, reorder and collapse on move',()=>{
 let v=split(initial(),'g','g','architecture','s','a');v=split(v,'g','a','software','s2','b','vertical');
 assert.equal(v.windows[0].root.second.direction,'vertical');
 v=apply(v,{kind:'resize',split:'s2',ratio:65});assert.equal(v.windows[0].root.second.ratio,65);
 v=apply(v,{kind:'move',source:'b',target:'a',tab:'software',index:0});assert.deepEqual(v.windows[0].root.second.tabs,['software','architecture']);
 v=apply(v,{kind:'move',source:'a',target:'a',tab:'software',index:1});assert.deepEqual(v.windows[0].root.second.tabs,['architecture','software']);
});
test('detach into independent layout and reattach without orphan or duplicate',()=>{
 const v=initial(),detached=apply(v,{kind:'detach',source:'g',tab:'software',window:'float',group:'f',bounds:{...rect,x:1920}});
 assert.equal(detached.windows.length,2);assert.equal(v.windows.length,1);assert.deepEqual(v.windows[0].root.tabs,['vehicle','architecture','software']);
 const back=apply(detached,{kind:'move',source:'f',target:'g',tab:'software',index:1});assert.equal(back.windows.length,1);assert.deepEqual(back.windows[0].root.tabs,['vehicle','software','architecture']);
});
test('stale revisions and malformed actions are rejected without mutation',()=>{
 const v=initial(),before=JSON.stringify(v);assert.throws(()=>editDesktopLayout(v,9,{kind:'activate',group:'g',tab:'vehicle'}),/Stale/);
 assert.throws(()=>split(v,'g','g','architecture','g','a'));
 assert.throws(()=>apply(v,{kind:'move',source:'g',target:'g',tab:'software',index:10}));
 assert.throws(()=>apply(v,{kind:'activate',group:'g',tab:'vehicle',command:'not admitted'}));assert.equal(JSON.stringify(v),before);
});
test('serialized layout rejects unknown fields, pages and duplicate ownership',()=>{
 const v=initial();assert.deepEqual(validateDesktopLayout(JSON.parse(JSON.stringify(v))),v);
 for(const invalid of [{...v,token:'secret'},{...v,revision:-1},{...v,windows:[]},{...v,windows:[...v.windows,...v.windows]}])assert.throws(()=>validateDesktopLayout(invalid));
 v.windows[0].root.tabs.push('vehicle');assert.throws(()=>validateDesktopLayout(v));
});
test('display recovery handles negative coordinates, removal and resolution changes',()=>{
 const primary={x:0,y:0,width:1920,height:1080},left={x:-1280,y:0,width:1280,height:1024};
 const r={x:-1200,y:100,width:1000,height:800};assert.deepEqual(recoverWindowBounds(r,[primary,left]),r);
 assert.deepEqual(recoverWindowBounds(r,[primary]),{...r,x:0});
 assert.deepEqual(recoverWindowBounds({x:900,y:700,width:1200,height:900},[rect]),{x:0,y:0,width:1200,height:800});
 assert.throws(()=>recoverWindowBounds(r,[]));assert.throws(()=>recoverWindowBounds({...r,width:Infinity},[primary]));
});

test('reattach entire detached split tree in one revision without losing tab state',()=>{
 let v=apply(initial(),{kind:'detach',source:'g',tab:'software',window:'float',group:'f',bounds:{...rect,x:1920}});
 v=split(v,'g','f','architecture','nested','a','vertical');
 const saved=JSON.parse(JSON.stringify(v)),detached=v.windows[1].root;
 const next=apply(v,{kind:'reattach-window',window:'float',target:'g',split:'dock',direction:'horizontal',side:'first',ratio:35});
 assert.equal(next.revision,v.revision+1);assert.equal(next.windows.length,1);
 assert.equal(next.windows[0].root.ratio,35);assert.deepEqual(next.windows[0].root.first,detached);
 assert.deepEqual(next.windows[0].root.second,v.windows[0].root);
 assert.deepEqual(v,saved);assert.deepEqual(validateDesktopLayout(next),next);
});
test('whole-window reattachment rejects self, unknown, collision, and invalid ratio',()=>{
 const v=apply(initial(),{kind:'detach',source:'g',tab:'software',window:'float',group:'f',bounds:rect});
 const before=JSON.stringify(v),action={kind:'reattach-window',window:'float',target:'g',split:'dock',direction:'vertical',side:'second',ratio:50};
 for(const invalid of [{...action,target:'f'},{...action,window:'missing'},{...action,split:'g'},{...action,split:'float'},{...action,ratio:91},{...action,side:'top'}])assert.throws(()=>apply(v,invalid));
 assert.throws(()=>editDesktopLayout(v,0,action),/Stale/);assert.equal(JSON.stringify(v),before);
});
test('display recovery updates every window atomically without changing layout trees',()=>{
 const v=apply(initial(),{kind:'detach',source:'g',tab:'software',window:'float',group:'f',bounds:{...rect,x:-1920,y:50}});
 const primary={x:0,y:0,width:800,height:600},left={x:-1920,y:0,width:1920,height:1080};
 const withLeft=apply(v,{kind:'recover-displays',displays:[primary,left]});
 assert.deepEqual(withLeft.windows[1].bounds,v.windows[1].bounds);
 const recovered=apply(v,{kind:'recover-displays',displays:[primary]});
 assert.equal(recovered.revision,v.revision+1);
 assert.deepEqual(recovered.windows.map(w=>w.bounds),[primary,primary]);
 assert.deepEqual(recovered.windows.map(w=>w.root),v.windows.map(w=>w.root));
 const before=JSON.stringify(v);assert.throws(()=>apply(v,{kind:'recover-displays',displays:[]}));
 assert.throws(()=>apply(v,{kind:'recover-displays',displays:[primary,{...left,width:0}]}));
 assert.equal(JSON.stringify(v),before);
});

test('shared desktop perspective catalog supports all eleven tabs and assistant detachment',()=>{
 const v=initial(),pages=desktopWorkspacePages.slice();
 v.windows[0].root.tabs=pages;v.windows[0].root.active='assistant';
 assert.equal(pages.length,11);assert.ok(Object.isFrozen(desktopWorkspacePages));assert.deepEqual(validateDesktopLayout(v),v);
 const detached=apply(v,{kind:'detach',source:'g',tab:'assistant',window:'assistant-window',group:'assistant-group',bounds:rect});
 assert.deepEqual(detached.windows[1].root.tabs,['assistant']);
 const back=apply(detached,{kind:'move',source:'assistant-group',target:'g',tab:'assistant',index:pages.indexOf('assistant')});
 assert.deepEqual(back.windows[0].root.tabs,pages);assert.equal(back.windows[0].root.active,'assistant');
 const invalid=initial();invalid.windows[0].root.tabs.push('unregistered');assert.throws(()=>validateDesktopLayout(invalid));
});
