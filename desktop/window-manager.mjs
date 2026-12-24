// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Native candidate lifecycle; optional one-shot document delivery, no runtime grant. */
import {randomUUID} from 'node:crypto';
import {recoverWindowBounds,desktopWorkspacePages} from './workspace-layout.mjs';
const pages=desktopWorkspacePages;
export const workspacePages=pages;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function localWorkspaceOrigin(value){
 if(typeof value!=='string')throw Error('Local workspace URL required');
 const u=new URL(value);if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash||value!==u.origin+'/')throw Error('Use an exact http://127.0.0.1:PORT/ URL');return u.origin;
}
export function workspaceURL(origin,page){if(!pages.includes(page))throw Error('Unknown workspace');return localWorkspaceOrigin(origin+'/')+'/#workspace='+page;}
export function admittedRequest(origin,value){
 try{const u=new URL(value);return (u.protocol==='http:'&&u.origin===origin&&!u.username&&!u.password)||(u.protocol==='blob:'&&u.origin===origin)||u.protocol==='data:';}catch{return false;}
}
export function admittedNavigation(origin,value){try{const u=new URL(value);return u.origin===origin&&u.protocol==='http:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&(!u.hash||u.hash==='#workbench'||pages.some(p=>u.hash==='#workspace='+p));}catch{return false;}}
export function validateWindowRecord(v){
 if(!exact(v,['id','page','bounds'])||typeof v.id!=='string'||!idPattern.test(v.id)||!pages.includes(v.page))throw Error('Invalid window record');
 return {id:v.id,page:v.page,bounds:recoverWindowBounds(v.bounds,[v.bounds])};
}
export function validateWindowSession(v){
 if(!exact(v,['version','windows'])||v.version!==1||!Array.isArray(v.windows)||v.windows.length>10)throw Error('Invalid window session');
 const windows=Array.from(v.windows,validateWindowRecord);if(new Set(windows.map(w=>w.id)).size!==windows.length)throw Error('Duplicate window identity');return {version:1,windows};
}
export function createWindowManager({BrowserWindow,dialog,screen,origin,onChange=()=>{},onKeepEditing=()=>{},onPerformance=null,documentInbox=null,documentPreload=null,workspaceAuthority=null,workspacePreload=null,uuid=randomUUID}){
 localWorkspaceOrigin(origin+'/');if(workspaceAuthority&&!workspacePreload)throw Error('Missing native workspace preload');const windows=new Map();let recovering=false,performanceSequence=0;
 const displays=()=>{const p=screen.getPrimaryDisplay(),all=screen.getAllDisplays();return [p,...all.filter(d=>d.id!==p.id)].map(d=>d.workArea);};
 function records(){return validateWindowSession({version:1,windows:[...windows.values()].map(({win,id,page})=>({id,page,bounds:win.getNormalBounds()}))});}
 function changed(){if(!recovering)onChange(records());}
 function open(page='vehicle',retained=null,initialDocument=null){
  if(initialDocument&&(!documentInbox||!documentPreload||page!=='project'||retained))throw Error('Native document window unavailable');
  if(windows.size>=10)throw Error('Native window limit reached');
  const initial=retained?validateWindowRecord(retained):validateWindowRecord({id:uuid(),page,bounds:{x:displays()[0].x+40,y:displays()[0].y+40,width:1440,height:900}});
  if(windows.has(initial.id))throw Error('Window already open');
  const {id}=initial;page=initial.page;const bounds=recoverWindowBounds(initial.bounds,displays());
  const win=new BrowserWindow({...bounds,minWidth:320,minHeight:240,show:false,title:'ZARC Studio',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,devTools:false,partition:'persist:zarc-studio-window-'+id,...(workspaceAuthority?{preload:workspacePreload,additionalArguments:initialDocument?['--zarc-initial-document']:[]}:initialDocument?{preload:documentPreload}:{})}});
  const wc=win.webContents,s=wc.session,performanceId=++performanceSequence,entry={win,id,page,failed:false};
  const mark=phase=>{try{onPerformance?.(phase,performanceId);}catch{/* observations cannot break window lifecycle */}};mark('window-created');wc.on('dom-ready',()=>mark('dom-ready'));wc.on('did-finish-load',()=>mark('load-finished'));
  try{workspaceAuthority?.grant(wc);if(initialDocument)documentInbox.stage(wc,initialDocument);}catch(error){workspaceAuthority?.revoke(wc);documentInbox?.discard(wc);win.destroy();throw error;}wc.on('render-process-gone',()=>{entry.failed=true;mark('renderer-gone');workspaceAuthority?.revoke(wc);documentInbox?.discard(wc);});
  s.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));s.setPermissionCheckHandler(()=>false);
  s.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!admittedRequest(origin,details.url)}));
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  for(const name of ['will-navigate','will-redirect','will-frame-navigate'])wc.on(name,(event,url)=>{if(!admittedNavigation(origin,event.url??url))event.preventDefault();});
  wc.on('will-attach-webview',event=>event.preventDefault());
  // This is the native half of the unsaved-work guard: the page cancels the unload (the product's
  // only beforeunload handler is studio/app.mjs:1655, gated on hasUnsavedSessionState), Electron
  // raises will-prevent-unload, and no window goes without an affirmative operator discard. The
  // two destroy() calls below are the only bypass and both are reachably empty: the grant-failure
  // path tears down a window that never loaded, and recoverCrashed requires entry.failed, so the
  // renderer process is gone or its document never loaded. A main-process query of the unsaved
  // flags instead would need a new window->host IPC channel.
  wc.on('will-prevent-unload',event=>{const choice=dialog.showMessageBoxSync(win,{type:'warning',buttons:['Keep editing','Discard and close'],defaultId:0,cancelId:0,message:'This workspace may have unsaved engineering changes or active work. Close anyway?'});if(choice===1)event.preventDefault();else onKeepEditing();});
  const onDownload=(event,item,source)=>{const url=item.getURL();if(source!==wc||!(url.startsWith('blob:')&&admittedRequest(origin,url)||url.length<=45000000&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(url))){event.preventDefault();return;}item.setSaveDialogOptions({title:'Export ZARC Studio artifact'});};s.on('will-download',onDownload);
  windows.set(id,entry);wc.on('did-navigate-in-page',(_event,url,isMainFrame)=>{if(!isMainFrame||!admittedNavigation(origin,url))return;const page=new URL(url).hash.slice(11);if(pages.includes(page)){entry.page=page;changed();}});win.on('move',changed);win.on('resize',changed);win.on('closed',()=>{mark('window-closed');workspaceAuthority?.revoke(wc);documentInbox?.discard(wc);s.removeListener('will-download',onDownload);if(windows.get(id)===entry){windows.delete(id);changed();}});
  win.once('ready-to-show',()=>{mark('ready-to-show');win.show();});win.loadURL(workspaceURL(origin,page)).catch(()=>{entry.failed=true;mark('load-failed');workspaceAuthority?.revoke(wc);documentInbox?.discard(wc);if(!win.isDestroyed())dialog.showMessageBox(win,{type:'error',message:'Workspace host unavailable. Check the trusted local host and reopen the window.'});});changed();return win;
 }
 function recoverCrashed(win){
  const entry=[...windows.values()].find(e=>e.win===win);if(!entry||!entry.failed||win.isDestroyed())throw Error('Focus a failed workspace window first');
  const choice=dialog.showMessageBoxSync(win,{type:'warning',buttons:['Cancel','Reopen window'],defaultId:0,cancelId:0,message:'Reopen the failed workspace with its retained local profile? Uncheckpointed edits and interrupted execution cannot be recovered automatically.'});
  if(choice!==1)return null;if(windows.get(entry.id)!==entry||win.isDestroyed())throw Error('Failed window no longer current');
  const retained=validateWindowRecord({id:entry.id,page:entry.page,bounds:win.getNormalBounds()});recovering=true;windows.delete(entry.id);
  try{let replacement;try{replacement=open(entry.page,retained);}catch(error){if(!win.isDestroyed())windows.set(entry.id,entry);throw error;}win.destroy();return replacement;}finally{recovering=false;changed();}
 }
 function recoverDisplays(){const work=displays();const updates=[...windows.values()].map(({win})=>({win,current:win.getNormalBounds()})).map(({win,current})=>({win,current,next:recoverWindowBounds(current,work)}));recovering=true;try{for(const {win,current,next} of updates){if(Object.keys(next).some(k=>next[k]!==current[k]))win.setBounds(next);}}finally{recovering=false;changed();}}
 function cycle(direction=1){if(direction!==1&&direction!==-1)throw Error('Invalid window cycle direction');const list=[...windows.values()].map(e=>e.win);if(!list.length)return false;const current=list.findIndex(win=>win.isFocused()),index=current<0?(direction===1?0:list.length-1):(current+direction+list.length)%list.length;const next=list[index];if(next.isMinimized())next.restore();next.focus();return true;}
 function restore(session){const v=validateWindowSession(session),pending=v.windows.filter(record=>!windows.has(record.id));if(windows.size+pending.length>10)throw Error('Native window limit reached');const work=displays();for(const record of pending)recoverWindowBounds(record.bounds,work);recovering=true;try{for(const record of pending)open(record.page,record);}finally{recovering=false;changed();}}
 return Object.freeze({open,records,recoverDisplays,recoverCrashed,restore,cycle,entries:()=>[...windows.values()].map(({win,page})=>({win,page})),size:()=>windows.size});
}
