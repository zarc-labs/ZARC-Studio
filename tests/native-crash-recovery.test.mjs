// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createWindowManager} from '../desktop/window-manager.mjs';
const origin='http://127.0.0.1:8760',display={id:1,workArea:{x:0,y:0,width:1920,height:1080}};
function fixture(){const sessions=new Map(),grants=new Set(),changes=[];let choice=0,fail=false,sequence=0;
 class Window extends EventEmitter{
  constructor(opts){super();if(fail)throw Error('Window creation failed');this.opts=opts;this.bounds=Object.fromEntries(['x','y','width','height'].map(k=>[k,opts[k]]));const wc=this.webContents=new EventEmitter(),key=opts.webPreferences.partition;let s=sessions.get(key);if(!s){s=new EventEmitter();s.setPermissionRequestHandler=()=>{};s.setPermissionCheckHandler=()=>{};s.webRequest={onBeforeRequest:()=>{}};sessions.set(key,s);}wc.session=s;wc.setWindowOpenHandler=()=>{};}
  getNormalBounds(){return this.bounds;}isDestroyed(){return Boolean(this.destroyed);}loadURL(url){this.url=url;return Promise.resolve();}show(){}destroy(){this.destroyed=true;this.emit('closed');}
 }
 const manager=createWindowManager({BrowserWindow:Window,dialog:{showMessageBoxSync:()=>choice},screen:{getPrimaryDisplay:()=>display,getAllDisplays:()=>[display]},origin,workspaceAuthority:{grant:wc=>grants.add(wc),revoke:wc=>grants.delete(wc)},workspacePreload:'/fixture/preload.cjs',uuid:()=>'00000000-0000-0000-0000-'+String(++sequence).padStart(12,'0'),onChange:s=>changes.push(s)});
 return {manager,grants,changes,choose:n=>choice=n,fail:()=>fail=true};
}
test('failed renderer revokes grant; explicit replacement keeps identity, profile and fresh grant',()=>{const f=fixture(),old=f.manager.open('software'),before=f.manager.records();assert.throws(()=>f.manager.recoverCrashed(old),/failed workspace/);old.webContents.emit('render-process-gone');assert.equal(f.grants.has(old.webContents),false);assert.equal(f.manager.recoverCrashed(old),null);assert.equal(old.isDestroyed(),false);f.choose(1);const next=f.manager.recoverCrashed(old);assert.notEqual(next,old);assert.equal(old.isDestroyed(),true);assert.equal(next.opts.webPreferences.partition,old.opts.webPreferences.partition);assert.deepEqual(f.manager.records(),before);assert.equal(f.manager.size(),1);assert.equal(f.grants.has(next.webContents),true);assert.equal(f.grants.has(old.webContents),false);assert.equal(next.webContents.session.listenerCount('will-download'),1);old.emit('closed');assert.equal(f.manager.size(),1);assert.equal(next.webContents.session.listenerCount('will-download'),1);});
test('failed replacement retains original window record without restoring revoked authority',()=>{const f=fixture(),old=f.manager.open('vehicle'),before=f.manager.records();old.webContents.emit('render-process-gone');f.choose(1);f.fail();assert.throws(()=>f.manager.recoverCrashed(old),/creation failed/);assert.equal(old.isDestroyed(),false);assert.deepEqual(f.manager.records(),before);assert.equal(f.grants.has(old.webContents),false);});
