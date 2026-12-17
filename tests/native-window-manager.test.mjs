// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import {localWorkspaceOrigin,workspaceURL,admittedNavigation,admittedRequest,validateWindowSession,createWindowManager,workspacePages} from '../desktop/window-manager.mjs';
const origin='http://127.0.0.1:8760',primary={id:1,workArea:{x:0,y:0,width:1920,height:1080}},left={id:2,workArea:{x:-1280,y:0,width:1280,height:1024}};
class Window extends EventEmitter{
 constructor(opts){super();this.opts=opts;this.bounds=Object.fromEntries(['x','y','width','height'].map(k=>[k,opts[k]]));const wc=this.webContents=new EventEmitter(),session=wc.session=new EventEmitter();session.setPermissionRequestHandler=fn=>session.request=fn;session.setPermissionCheckHandler=fn=>session.check=fn;session.webRequest={onBeforeRequest:fn=>session.filter=fn};wc.setWindowOpenHandler=fn=>wc.popup=fn;}
 getNormalBounds(){return this.bounds;}setBounds(v){this.bounds=v;this.emit('move');}loadURL(url){this.url=url;return Promise.resolve();}show(){this.shown=true;}isDestroyed(){return false;}
}
function fixture(){let screens=[primary,left],choice=0,sequence=0,changes=[];const m=createWindowManager({BrowserWindow:Window,dialog:{showMessageBoxSync:()=>choice},screen:{getPrimaryDisplay:()=>primary,getAllDisplays:()=>screens},origin,uuid:()=>'00000000-0000-0000-0000-'+String(++sequence).padStart(12,'0'),onChange:s=>changes.push(s)});return {m,changes,remove:()=>screens=[primary],choose:n=>choice=n};}
test('exact loopback URL and restricted navigation; no external or credential URL',()=>{assert.equal(localWorkspaceOrigin(origin+'/'),origin);for(const v of ['https://127.0.0.1:8760/','http://localhost:8760/','http://127.0.0.1:8760/?token=x','http://user@127.0.0.1:8760/','http://127.0.0.1:8760.evil/'])assert.throws(()=>localWorkspaceOrigin(v));assert.equal(workspaceURL(origin,'software'),origin+'/#workspace=software');assert.throws(()=>workspaceURL(origin,'bad'));assert.equal(admittedNavigation(origin,origin+'/#workspace=software'),true);for(const v of ['https://example.com/',origin+'/api/v1/session',origin+'/?x=1',origin+'/#bad','file:///tmp/x'])assert.equal(admittedNavigation(origin,v),false);assert.equal(admittedRequest(origin,origin+'/studio/app.mjs'),true);assert.equal(admittedRequest(origin,'blob:'+origin+'/id'),true);assert.equal(admittedRequest(origin,'blob:https://example.com/id'),false);assert.equal(admittedRequest(origin,'https://example.com/'),false);});
test('independent sandboxed windows and denied permissions, popup, external navigation and download',()=>{const {m}=fixture(),a=m.open('vehicle'),b=m.open('software');assert.equal(m.size(),2);assert.notEqual(a.opts.webPreferences.partition,b.opts.webPreferences.partition);assert.equal(a.opts.webPreferences.nodeIntegration,false);assert.equal(a.opts.webPreferences.sandbox,true);assert.equal(a.opts.webPreferences.contextIsolation,true);assert.equal(a.opts.webPreferences.preload,undefined);assert.equal(a.webContents.session.check(),false);let permission;a.webContents.session.request(null,'camera',v=>permission=v);assert.equal(permission,false);assert.deepEqual(a.webContents.popup(),{action:'deny'});let denied=0;const ev={preventDefault:()=>denied++};a.webContents.emit('will-navigate',ev,'https://example.com');a.webContents.emit('will-attach-webview',ev);a.webContents.session.emit('will-download',ev,{getURL:()=>origin+'/file'},a.webContents);assert.equal(denied,3);let result;a.webContents.session.filter({url:'https://example.com'},v=>result=v);assert.deepEqual(result,{cancel:true});a.emit('ready-to-show');assert.equal(a.shown,true);});
test('unsaved close requires affirmative operator decision',()=>{const {m,choose}=fixture(),a=m.open();let discarded=0;const event={preventDefault:()=>discarded++};a.webContents.emit('will-prevent-unload',event);assert.equal(discarded,0);choose(1);a.webContents.emit('will-prevent-unload',event);assert.equal(discarded,1);});
test('restore window identity and clamp disconnected display; close updates session',()=>{const {m,remove,changes}=fixture();const retained={version:1,windows:[{id:'00000000-0000-0000-0000-000000000001',page:'measurement',bounds:{x:-1200,y:100,width:1000,height:800}}]};m.restore(retained);assert.deepEqual(m.records(),retained);remove();m.recoverDisplays();assert.equal(m.records().windows[0].bounds.x,0);m.restore(retained);assert.equal(m.size(),1);assert.ok(changes.length>=2);assert.throws(()=>validateWindowSession({...retained,token:'secret'}));assert.throws(()=>validateWindowSession({version:1,windows:[...retained.windows,...retained.windows]}));});

test('restore capacity is checked before any additional window is opened',()=>{
 const {m,changes}=fixture();for(let i=0;i<9;i++)m.open('vehicle');
 const before=m.records(),n=changes.length;
 const record=i=>({id:'10000000-0000-0000-0000-'+String(i).padStart(12,'0'),page:'software',bounds:{x:0,y:0,width:900,height:600}});
 assert.throws(()=>m.restore({version:1,windows:[record(1),record(2)]}),/limit/);
 assert.equal(m.size(),9);assert.deepEqual(m.records(),before);assert.equal(changes.length,n);
 m.restore({version:1,windows:[record(1)]});assert.equal(m.size(),10);
 m.restore({version:1,windows:[record(1)]});assert.equal(m.size(),10);
});
test('retained native sessions reject sparse records and non-string identities',()=>{
 const record={id:'00000000-0000-0000-0000-000000000001',page:'vehicle',bounds:{x:0,y:0,width:900,height:600}};
 assert.throws(()=>validateWindowSession({version:1,windows:Array(1)}));
 assert.throws(()=>validateWindowSession({version:1,windows:[{...record,id:[record.id]}]}));
 assert.throws(()=>validateWindowSession({version:1,windows:[{...record,id:{toString:()=>record.id}}]}));
 assert.deepEqual(validateWindowSession({version:1,windows:[record]}),{version:1,windows:[record]});
});
test('display recovery uses one consistent display snapshot for every window',()=>{
 let calls=0,sequence=0,removed=false;const changes=[];
 const m=createWindowManager({BrowserWindow:Window,dialog:{showMessageBoxSync:()=>0},screen:{getPrimaryDisplay:()=>primary,getAllDisplays:()=>{calls++;return removed?[primary]:[primary,left];}},origin,uuid:()=>'00000000-0000-0000-0000-'+String(++sequence).padStart(12,'0'),onChange:s=>changes.push(s)});
 const a=m.open(),b=m.open('measurement');a.setBounds({x:-1100,y:20,width:900,height:600});b.setBounds({x:-1000,y:40,width:900,height:600});
 removed=true;calls=0;const n=changes.length;m.recoverDisplays();assert.equal(calls,1);assert.equal(changes.length,n+1);
 assert.equal(a.getNormalBounds().x,0);assert.equal(b.getNormalBounds().x,0);
});

test('keyboard window cycling wraps and restores minimized targets',()=>{const {m}=fixture();assert.equal(m.cycle(),false);const a=m.open('vehicle'),b=m.open('software'),c=m.open('measurement');let focused=a;for(const win of [a,b,c]){win.isFocused=()=>focused===win;win.focus=()=>{focused=win;};win.minimized=false;win.isMinimized=()=>win.minimized;win.restore=()=>{win.minimized=false;};}b.minimized=true;assert.equal(m.cycle(1),true);assert.equal(focused,b);assert.equal(b.minimized,false);m.cycle(1);assert.equal(focused,c);m.cycle(1);assert.equal(focused,a);m.cycle(-1);assert.equal(focused,c);assert.throws(()=>m.cycle(0));});

test('native perspective catalog tracks actual modern frontend and admits assistant window records',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),pages=[...html.matchAll(/data-page="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual([...workspacePages].sort(),pages.sort());assert.equal(workspaceURL(origin,'assistant'),origin+'/#workspace=assistant');
 assert.equal(admittedNavigation(origin,origin+'/#workspace=assistant'),true);
 const {m}=fixture(),w=m.open('assistant');assert.equal(w.url,origin+'/#workspace=assistant');assert.equal(m.records().windows[0].page,'assistant');
 assert.equal(w.opts.webPreferences.nodeIntegration,false);assert.equal(w.opts.webPreferences.sandbox,true);
});
