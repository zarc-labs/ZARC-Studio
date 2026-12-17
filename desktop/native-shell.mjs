// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Optional native candidate. Only owned-host document windows get one-shot data delivery. */
import {app,BrowserWindow,dialog,Menu,screen,ipcMain} from 'electron';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readPortableProjectFile,readPortableWorkspaceFile,openWorkspaceStore} from '../services/storage.mjs';
import {parseNativeLaunch,readNativeDocument,createNativeDocumentInbox,nativeDocumentChannel} from './native-documents.mjs';
import {createNativeWorkspaceAuthority,nativeWorkspaceChannel} from './native-workspace.mjs';
import {createNativeDockAuthority,nativeDockChannel} from './native-dock.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createNativePerformanceRecorder} from './native-performance.mjs';
import {createWorkspaceServer} from './main.mjs';
import {createWindowManager,localWorkspaceOrigin,workspacePages,admittedNavigation} from './window-manager.mjs';
import {openNativeSession} from './native-session.mjs';

const moduleEntry=performance.now();
app.enableSandbox();
const queuedDocuments=[];let associatedDocument=null;
app.on('open-file',(event,path)=>{event.preventDefault();if(associatedDocument)void associatedDocument(path);else if(queuedDocuments.length<10)queuedDocuments.push(path);});
const primary=app.requestSingleInstanceLock();
if(!primary)app.quit();
else app.whenReady().then(start).catch(error=>{dialog.showErrorBox('ZARC Studio startup refused',String(error.message));app.quit();});
async function start(){
 const launch=parseNativeLaunch(process.argv.slice(app.isPackaged?1:2));
 const diagnostics=launch.performanceDiagnostics?createNativePerformanceRecorder({metrics:()=>app.getAppMetrics(),started:0,identity:{appVersion:app.getVersion(),electron:process.versions.electron,chrome:process.versions.chrome,node:process.versions.node}}):null;
 let diagnosticTimer=null,diagnosticSaving=false;
 if(diagnostics){diagnostics.mark('module-entry',null,moduleEntry);diagnostics.mark('app-ready');diagnostics.sample();diagnosticTimer=setInterval(()=>diagnostics.sample(),30000);diagnosticTimer.unref?.();app.getGPUInfo('basic').then(info=>diagnostics.gpuInfo(info)).catch(()=>{});app.once('will-quit',()=>{clearInterval(diagnosticTimer);});}
 async function exportPerformance(){if(!diagnostics||diagnosticSaving)return;diagnosticSaving=true;try{const result=await dialog.showSaveDialog({title:'Export opt-in native performance observations',defaultPath:'zarc-native-performance.json',filters:[{name:'JSON report',extensions:['json']}]});if(result.canceled||!result.filePath)return;diagnostics.sample();writeFileSync(result.filePath,JSON.stringify(diagnostics.report(),null,2)+'\n',{mode:0o600});}catch(error){dialog.showErrorBox('Performance export failed',String(error.message));}finally{diagnosticSaving=false;}}
 let host=null,origin,sharedStore=null,workspaceAuthority=null,dockAuthority=null,finished=false,pending=null;
 app.on('will-quit',event=>{if(finished||(!host&&!sharedStore))return;event.preventDefault();clearTimeout(pending);dockAuthority?.closeAdmission();workspaceAuthority?.closeAdmission();Promise.allSettled([sharedStore?.close(),host?.close()]).then(results=>{for(const result of results)if(result.status==='rejected')console.error('Native shutdown failed:',result.reason);finished=true;app.quit();});});
 if(launch.studioURL)origin=localWorkspaceOrigin(launch.studioURL);
 else{
  const port=Number(launch.port);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a local port from 1024 to 65535');
  // The owned HTTP host exposes no native runtime or storage authority. An
  // explicitly chosen store, if any, is reachable only through granted windows.
  const deny=()=>{throw Error('Native runtime is not configured');};
  const scope={workspaceId:randomUUID(),projectId:'offline-reference',sessionGeneration:0};
  const router=Object.freeze({profileIds:[],getScope:()=>scope,invoke:deny,observe:deny,recoverable:deny,recover:deny,hasPending:()=>false,close:()=>{}});
  host=await createWorkspaceServer({router,scope,token:randomBytes(32).toString('hex'),port});origin=host.origin;
 }
 diagnostics?.mark('host-ready');diagnostics?.sample();
 let quitting=false,retained=null,lastNonempty=null;
 if(launch.chooseWorkspace){const choice=await dialog.showOpenDialog({title:'Choose a local shared workspace folder',properties:['openDirectory']});if(!choice.canceled&&choice.filePaths.length===1){sharedStore=await openWorkspaceStore(choice.filePaths[0]);workspaceAuthority=createNativeWorkspaceAuthority({store:sharedStore,admitURL:url=>admittedNavigation(origin,url)});ipcMain.handle(nativeWorkspaceChannel,workspaceAuthority.invoke);}}
 const directory=app.getPath('userData');mkdirSync(directory,{recursive:true});const store=openNativeSession(directory);
 try{retained=store.read();}catch{dialog.showErrorBox('Native layout recovery unavailable','The retained display layout could not be validated. It will not be restored.');}
 function flush(value){clearTimeout(pending);pending=null;try{store.save(value);}catch(error){console.error('Native layout save failed: '+error.message);}}
 const documentInbox=host?createNativeDocumentInbox(origin):null;
 if(documentInbox)ipcMain.handle(nativeDocumentChannel,documentInbox.take);
 let manager;
 const entryFor=contents=>manager.entries().find(e=>e.win.webContents===contents&&!e.win.isDestroyed());
 if(workspaceAuthority){
  dockAuthority=createNativeDockAuthority({read:()=>sharedStore.read(),admitURL:url=>admittedNavigation(origin,url),
   confirmDetach:async(contents,page)=>{const entry=entryFor(contents);if(!entry)return false;const answer=await dialog.showMessageBox(entry.win,{type:'question',buttons:['Cancel','Detach saved perspective'],defaultId:0,cancelId:0,message:'Detach '+page+' into a new window? Only the saved project is shared. Local scratch stays in the source window.'});return answer.response===1;},
   chooseTarget:async(contents,page)=>{const entry=entryFor(contents),targets=manager.entries().filter(e=>e.win.webContents!==contents&&!e.win.isDestroyed());if(!entry||!targets.length)return null;const answer=await dialog.showMessageBox(entry.win,{type:'question',buttons:['Cancel',...targets.map((e,i)=>'Window '+(i+1)+' · '+e.page)],defaultId:0,cancelId:0,message:'Reattach '+page+' to a window bound to the same saved project. The source window closes only after acceptance and normal unsaved-work checks.'});const target=targets[answer.response-1];if(!target||target.win.isDestroyed())return null;if(target.win.isMinimized())target.win.restore();target.win.focus();return target.win.webContents;},
   openWindow:page=>manager.open(page).webContents,closeWindow:contents=>{const entry=entryFor(contents);if(!entry)throw Error('Source window unavailable');entry.win.close();}});
  ipcMain.handle(nativeDockChannel,dockAuthority.invoke);
 }
 const combinedAuthority=workspaceAuthority?{grant:wc=>{workspaceAuthority.grant(wc);dockAuthority.grant(wc);},revoke:wc=>{workspaceAuthority.revoke(wc);dockAuthority.revoke(wc);}}:null;
 manager=createWindowManager({BrowserWindow,dialog,screen,origin,onPerformance:diagnostics?(phase,id)=>diagnostics.mark(phase,id):null,workspaceAuthority:combinedAuthority,workspacePreload:workspaceAuthority?fileURLToPath(new URL('./native-workspace-preload.cjs',import.meta.url)):null,documentInbox,documentPreload:documentInbox?fileURLToPath(new URL('./native-document-preload.cjs',import.meta.url)):null,onKeepEditing:()=>{quitting=false;},onChange:value=>{if(quitting)return;if(!value.windows.length){if(lastNonempty)flush(lastNonempty);return;}lastNonempty=value;clearTimeout(pending);pending=setTimeout(()=>flush(value),250);}});
 const open=page=>{try{manager.open(page);}catch(error){dialog.showErrorBox('Workspace window refused',error.message);}};
 let documentBusy=false;
 async function openDocument(path,explicit=null,confirmAssociation=false){
  if(documentBusy||quitting)return;
  documentBusy=true;try{
   if(!documentInbox)throw Error('Native document import requires the owned local host');
   if(confirmAssociation){const answer=await dialog.showMessageBox({type:'question',buttons:['Cancel','Open in new window'],defaultId:0,cancelId:0,message:'Open the selected ZARC portable document in a new local engineering window?'});if(answer.response!==1)return;}
   const document=await readNativeDocument(path,{explicit,readProject:readPortableProjectFile,readWorkspace:readPortableWorkspaceFile});
   if(!quitting)manager.open('project',null,document);
  }catch(error){dialog.showErrorBox('Portable document refused',String(error.message));}finally{documentBusy=false;}
 }
 associatedDocument=path=>openDocument(path,null,true);
 async function chooseDocument(kind){
  if(!documentInbox||documentBusy||quitting)return;
  try{const options={title:'Open ZARC '+kind,properties:['openFile'],filters:[{name:'ZARC '+kind+' configuration',extensions:['zarc-'+kind,'json']}]};const parent=BrowserWindow.getFocusedWindow(),result=await (parent?dialog.showOpenDialog(parent,options):dialog.showOpenDialog(options));if(!result.canceled&&result.filePaths.length===1)await openDocument(result.filePaths[0],kind);}
  catch(error){dialog.showErrorBox('Portable document refused',String(error.message));}
 }
 const menu=[...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{label:'File',submenu:[{label:'New workspace window',accelerator:'CmdOrCtrl+Shift+N',click:()=>open('vehicle')},{label:'Open project configuration…',accelerator:'CmdOrCtrl+O',enabled:Boolean(documentInbox),click:()=>void chooseDocument('project')},{label:'Open workspace configuration…',enabled:Boolean(documentInbox),click:()=>void chooseDocument('workspace')},{label:'Close window',role:'close'},...(process.platform==='darwin'?[]:[{role:'quit'}])]},
 {label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
 {label:'Workspace',submenu:workspacePages.map(page=>({label:'Open '+page[0].toUpperCase()+page.slice(1)+' in new window',click:()=>open(page)}))},
 ...(diagnostics?[{label:'Performance',submenu:[{label:'Export native performance report…',click:()=>void exportPerformance()}]}]:[]),
 {label:'Window',submenu:[{role:'minimize'},{role:'zoom'},{label:'Next workspace window',accelerator:'CmdOrCtrl+Alt+PageDown',click:()=>manager.cycle(1)},{label:'Previous workspace window',accelerator:'CmdOrCtrl+Alt+PageUp',click:()=>manager.cycle(-1)},{label:'Recover visible window positions',click:()=>manager.recoverDisplays()},{label:'Reopen failed workspace window…',click:()=>{try{manager.recoverCrashed(BrowserWindow.getFocusedWindow());}catch(error){dialog.showErrorBox('Workspace recovery unavailable',String(error.message));}}}]}];
 Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
 for(const name of ['display-added','display-removed','display-metrics-changed'])screen.on(name,()=>manager.recoverDisplays());
 if(retained?.windows.length&&dialog.showMessageBoxSync({type:'question',buttons:['Start new workspace','Restore window layout'],defaultId:0,cancelId:0,message:'Restore previous window positions and starting perspectives? Engineering artifacts require their own explicit recovery.'})===1)manager.restore(retained);
 else open('vehicle');
 app.on('second-instance',(_event,argv)=>{try{const next=parseNativeLaunch(argv.slice(app.isPackaged?1:2));if(next.chooseWorkspace)throw Error('Close Studio before choosing a different shared workspace.');if(next.document){void associatedDocument(next.document);return;}}catch(error){dialog.showErrorBox('Portable document refused',String(error.message));return;}const win=BrowserWindow.getAllWindows()[0];if(win){if(win.isMinimized())win.restore();win.focus();}else open('vehicle');});
 if(launch.document)queuedDocuments.unshift(launch.document);
 for(const path of queuedDocuments.splice(0,10))await associatedDocument(path);
 app.on('activate',()=>{if(!manager.size())open('vehicle');});
 app.on('before-quit',()=>{diagnostics?.mark('before-quit');diagnostics?.sample();quitting=true;const snapshot=manager.records();if(snapshot.windows.length)flush(snapshot);});
 app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
}
