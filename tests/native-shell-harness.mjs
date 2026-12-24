/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Test-only stub harness for the native-shell composition root.
   Electron stays a candidate-only dependency and is NOT installed on this host; this harness
   answers the bare 'electron' import inside desktop/native-shell.mjs with recorded in-process
   stubs and wraps only the shell's direct store/server/authority/session dependencies so a
   lifecycle test can observe call ordering. Production modules are not modified. */
import {EventEmitter} from 'node:events';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {registerHooks,createRequire} from 'node:module';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const abs=rel=>new URL('../'+rel,import.meta.url).href;
export const REAL={shell:abs('desktop/native-shell.mjs'),workspace:abs('desktop/native-workspace.mjs'),dock:abs('desktop/native-dock.mjs'),storage:abs('services/storage.mjs'),server:abs('desktop/main.mjs'),session:abs('desktop/native-session.mjs')};
export const CTX=globalThis.__ZARC_NS_CTX??={};
globalThis.__ZARC_NS_CTX=CTX;
const J=JSON.stringify;

const H=globalThis.__ZARC_NS_H??={
 log(id,type,payload){const C=CTX[id];C.log.push([type,payload]);C.lastAt=Date.now()},
 cfg(id){return CTX[id].cfg},
 authority(name,a,id){return Object.freeze({
  invoke:(...args)=>a.invoke(...args),
  grant(wc){H.log(id,name+':grant',wc);return a.grant(wc)},
  revoke(wc){H.log(id,name+':revoke',wc);return a.revoke(wc)},
  closeAdmission(){H.log(id,name+':closeAdmission');return a.closeAdmission()},
 })},
 storeWrap(name,s,id){return {...s,close(){H.log(id,name+':close');const p=Promise.resolve().then(()=>s.close());const q=H.cfg(id).failStore?p.then(()=>{throw Error(name+' close refused')}):p;return q.then(v=>{H.log(id,name+':closed');return v},e=>{H.log(id,name+':closed');throw e})}}},
 serverWrap(h,id){return {...h,close(){H.log(id,'host:close');const p=Promise.resolve().then(()=>h.close());const q=H.cfg(id).failHost?p.then(()=>{throw Error('host close refused')}):p;return q.then(v=>{H.log(id,'host:closed');return v},e=>{H.log(id,'host:closed');throw e})}}},
 sessionWrap(s,id){return {...s,save(v){H.log(id,'session:save',structuredClone(v));return s.save(v)},read(){H.log(id,'session:read');return s.read()}}},
};
globalThis.__ZARC_NS_H=H;

function wrapperSource(id,resolved){
 if(resolved===REAL.workspace)return `import * as real from ${J(REAL.workspace)};const H=globalThis.__ZARC_NS_H,I=${J(id)};export const nativeWorkspaceChannel=real.nativeWorkspaceChannel;export const createNativeWorkspaceAuthority=o=>H.authority('ws',real.createNativeWorkspaceAuthority(o),I);`;
 if(resolved===REAL.dock)return `import * as real from ${J(REAL.dock)};const H=globalThis.__ZARC_NS_H,I=${J(id)};export const createNativeDockAuthority=o=>H.authority('dock',real.createNativeDockAuthority(o),I);export const nativeDockChannel=real.nativeDockChannel;`;
 if(resolved===REAL.storage)return `import * as real from ${J(REAL.storage)};const H=globalThis.__ZARC_NS_H,I=${J(id)};export const readPortableProjectFile=real.readPortableProjectFile;export const readPortableWorkspaceFile=real.readPortableWorkspaceFile;export const openWorkspaceStore=async d=>H.storeWrap('wsstore',await real.openWorkspaceStore(d),I);`;
 if(resolved===REAL.server)return `import * as real from ${J(REAL.server)};const H=globalThis.__ZARC_NS_H,I=${J(id)};export const createWorkspaceServer=async o=>H.serverWrap(await real.createWorkspaceServer(o),I);`;
 if(resolved===REAL.session)return `import * as real from ${J(REAL.session)};const H=globalThis.__ZARC_NS_H,I=${J(id)};export const openNativeSession=d=>H.sessionWrap(real.openNativeSession(d),I);`;
 return null;
}

export function nsResolve(specifier,context,nextResolve){
 let id=null;
 if(context.parentURL)try{id=new URL(context.parentURL).searchParams.get('ns')}catch{id=null}
 if(!id)return nextResolve(specifier,context);
 if(specifier==='electron'){
  const src=`const c=globalThis.__ZARC_NS_CTX[${J(id)}];export const app=c.app,BrowserWindow=c.BrowserWindow,dialog=c.dialog,Menu=c.Menu,screen=c.screen,ipcMain=c.ipcMain;`;
  return {url:'data:text/javascript;charset=utf-8,'+encodeURIComponent(src),format:'module',shortCircuit:true};
 }
 const r=nextResolve(specifier,context);
 const src=wrapperSource(id,r.url);
 return src?{url:'data:text/javascript;charset=utf-8,'+encodeURIComponent(src),format:'module',shortCircuit:true}:r;
}

function installHooks(){
 if(globalThis.__ZARC_NS_HOOKS)return;
 globalThis.__ZARC_NS_HOOKS=true;
 if(typeof registerHooks!=='function'){
  // Fallback for Node releases without synchronous in-thread hooks: run the same pure resolver
  // through a registered loader. The resolver never touches per-case state, so it is thread-safe.
  createRequire(import.meta.url)('node:module').register(new URL('./native-shell-hooks.mjs',import.meta.url),{});
 }else registerHooks({resolve:nsResolve});
}

const primary={id:1,workArea:{x:0,y:0,width:1920,height:1080}},left={id:2,workArea:{x:-1280,y:0,width:1280,height:1024}};

export function createCase(id,cfg={}){
 installHooks();
 if(CTX[id])throw Error('duplicate harness case '+id);
 const root=mkdtempSync(join(tmpdir(),'zarc-shell-harness-'));
 const userData=join(root,'userData'),workspaceDir=join(root,'workspace');
 mkdirSync(userData,{recursive:true});mkdirSync(workspaceDir,{recursive:true});
 if(cfg.retained)writeFileSync(join(userData,'zarc-native-windows-v1.json'),JSON.stringify(cfg.retained));
 const C={id,cfg,log:[],lastAt:Date.now(),ipc:new Map(),windows:[],focused:null,root,userData,workspaceDir,quits:0,menu:null,ready:null};
 CTX[id]=C;

 const app=new EventEmitter();
 app.enableSandbox=()=>H.log(id,'app:enableSandbox');
 app.on=(name,fn)=>{H.log(id,'app:on',name);return EventEmitter.prototype.on.call(app,name,fn)};
 app.once=(name,fn)=>{H.log(id,'app:once',name);return EventEmitter.prototype.once.call(app,name,fn)};
 app.requestSingleInstanceLock=()=>{H.log(id,'app:single-instance-lock');return cfg.singleInstance!==false};
 C.ready=new Promise(resolve=>{C.resolveReady=resolve});
 app.whenReady=()=>{H.log(id,'app:whenReady');return C.ready};
 app.quit=()=>{H.log(id,'app:quit');C.quits++};
 app.isPackaged=false;
 app.getPath=name=>{H.log(id,'app:getPath',name);return userData};
 app.getVersion=()=>'0.0.0-harness';
 app.getAppMetrics=()=>[{pid:process.pid,type:'Browser',cpu:{percentCPUUsage:1.5,cumulativeCPUUsage:2},memory:{workingSetSize:1000,peakWorkingSetSize:2000,privateBytes:500}}];
 app.getGPUInfo=()=>Promise.resolve({gpuDevice:[]});

 const dialog={
  showErrorBox:(title,message)=>H.log(id,'dialog:error',title+' | '+message),
  showOpenDialog:async(...args)=>{const options=args.at(-1);H.log(id,'dialog:open',options.title);if(typeof cfg.openDialog==='function')return cfg.openDialog(options);return options.title==='Choose a local shared workspace folder'?{canceled:false,filePaths:[C.workspaceDir]}:{canceled:true,filePaths:[]}},
  showMessageBox:async(...args)=>{H.log(id,'dialog:question',args.at(-1).message);return {response:cfg.messageBox??0}},
  showMessageBoxSync:(...args)=>{H.log(id,'dialog:sync',args.at(-1).message??args.at(-1).title);return cfg.messageBoxSync??0},
  showSaveDialog:async options=>{H.log(id,'dialog:save',options.title);return cfg.saveDialog??{canceled:true}},
 };

 const screen=new EventEmitter();
 screen.getPrimaryDisplay=()=>primary;
 screen.getAllDisplays=()=>[primary,left];

 const ipcMain={handle:(channel,listener)=>{H.log(id,'ipc:handle',channel);C.ipc.set(channel,listener)}};

 class Window extends EventEmitter{
  constructor(options){super();this.opts=options;this.bounds=Object.fromEntries(['x','y','width','height'].map(k=>[k,options[k]]));const wc=this.webContents=new EventEmitter(),session=wc.session=new EventEmitter();session.setPermissionRequestHandler=fn=>session.request=fn;session.setPermissionCheckHandler=fn=>session.check=fn;session.webRequest={onBeforeRequest:fn=>session.filter=fn};wc.setWindowOpenHandler=fn=>wc.popup=fn;wc.getURL=()=>this.url??'';C.windows.push(this);H.log(id,'window:new',this)}
  getNormalBounds(){return {...this.bounds}}
  setBounds(value){this.bounds={...this.bounds,...value};this.emit('move');this.emit('resize')}
  loadURL(url){this.url=url;return Promise.resolve()}
  show(){this.shown=true}
  isDestroyed(){return !!this.destroyed}
  destroy(){this.destroyed=true}
  close(){this.destroyed=true;this.emit('closed')}
  focus(){C.focused=this}
  restore(){this.minimized=false}
  isMinimized(){return !!this.minimized}
  isFocused(){return C.focused===this}
 }
 Window.getFocusedWindow=()=>C.focused;
 Window.getAllWindows=()=>C.windows.filter(w=>!w.isDestroyed());

 const Menu={buildFromTemplate:template=>{H.log(id,'menu:build');C.menu=template;return {template}},setApplicationMenu:menu=>{H.log(id,'menu:set',menu)}};

 C.app=app;C.dialog=dialog;C.screen=screen;C.ipcMain=ipcMain;C.BrowserWindow=Window;C.Menu=Menu;
 return C;
}

export async function openShell(t,id,cfg={}){
 const C=createCase(id,cfg);
 // Release the loopback server and store lock even when a test fails before its own teardown;
 // a second will-quit is a no-op once the shell's finished guard is set.
 t.after(async()=>{try{C.app.emit('will-quit',{preventDefault(){}});await new Promise(resolve=>setTimeout(resolve,50))}finally{rmSync(C.root,{recursive:true,force:true});delete CTX[id]}});
 const argv=process.argv;
 process.argv=[argv[0],argv[1],...(cfg.argv??[])];
 await import(REAL.shell+'?ns='+id);
 C.resolveReady();
 await new Promise(resolve=>setTimeout(resolve,0));
 process.argv=argv;
 if(cfg.expectStart==='refused')await waitFor(C,()=>C.log.some(([type])=>type==='app:quit'),'startup refusal');
 else if(cfg.expectStart!=='none')await waitFor(C,()=>C.log.some(([type,payload])=>type==='menu:set'&&payload)&&C.app.listenerCount('activate')===1&&C.app.listenerCount('before-quit')===1&&C.app.listenerCount('window-all-closed')===1,'shell start');
 return C;
}

export async function waitFor(C,predicate,label,ms=3000){
 const deadline=Date.now()+ms;
 while(Date.now()<deadline){const value=predicate();if(value)return value;await new Promise(resolve=>setTimeout(resolve,5))}
 throw Error('timed out waiting for '+label+'; observed: '+C.log.map(([type])=>type).join(','));
}

const SETTLE_SLACK_MS=150;

/* The shell coalesces layout writes with one timer (desktop/native-shell.mjs:
   `clearTimeout(pending);pending=setTimeout(()=>flush(value),250)`). The settle guard below has
   to outlast that interval, so it is read from the shell source instead of being duplicated
   here: a silent change to the debounce must move the guard with it rather than leave a test
   waiting on a deadline the product no longer uses. A missed pattern is a hard failure, not a
   fallback value. */
export function nativeDebounceMs(){
 const source=readFileSync(new URL('../desktop/native-shell.mjs',import.meta.url),'utf8');
 const match=source.match(/setTimeout\(\(\)=>flush\([A-Za-z_$][\w$]*\),\s*(\d+)\s*\)/);
 if(!match)throw Error('native-shell debounce literal not found; update nativeDebounceMs() before trusting a settle window');
 return Number(match[1]);
}

/* Settle guard for the negative lifecycle claims ("no further flush after X"). A bare sleep
   cannot name what it waits for and silently under-waits on a loaded machine, so this polls the
   recorded stub log: it returns once the shell has been quiet for longer than its own debounce
   deadline, and reports the observed log when activity keeps restarting that window. It does not
   assert — the caller still compares the recorded counts, which is what turns an unexpected event
   into a failure. */
export async function waitForQuiet(C,label,{quietForMs=nativeDebounceMs()+SETTLE_SLACK_MS,maxMs=3000}={}){
 const deadline=Date.now()+maxMs;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,5));
  if(Date.now()-C.lastAt>=quietForMs)return;
 }
 throw Error('timed out waiting for a quiet stub log after '+label+' (debounce '+nativeDebounceMs()
  +'ms + '+SETTLE_SLACK_MS+'ms slack); observed: '+C.log.map(([type])=>type).join(','));
}

export const logTypes=C=>C.log.map(([type])=>type);
export const logIndexOf=(C,type,from=0)=>C.log.findIndex((entry,index)=>index>=from&&entry[0]===type);
export const countLog=(C,type)=>logTypes(C).filter(t=>t===type).length;
export function menuSection(template,label){const item=template.find(entry=>entry.label===label);if(!item)throw Error('menu section missing: '+label);return item}

export function freePort(){return new Promise((resolve,reject)=>{const server=createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const {port}=server.address();server.close(()=>resolve(port))})})}
