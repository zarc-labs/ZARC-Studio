/* Optional native candidate. Electron is operator supplied; no renderer bridge. */
import {app,BrowserWindow,dialog,Menu,screen} from 'electron';
import {randomBytes,randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {mkdirSync} from 'node:fs';
import {createWorkspaceServer} from './main.mjs';
import {createWindowManager,localWorkspaceOrigin,workspacePages} from './window-manager.mjs';
import {openNativeSession} from './native-session.mjs';

app.enableSandbox();
const primary=app.requestSingleInstanceLock();
if(!primary)app.quit();
else app.whenReady().then(start).catch(error=>{dialog.showErrorBox('ZARC Studio startup refused',String(error.message));app.quit();});
async function start(){
 const {values}=parseArgs({args:process.argv.slice(app.isPackaged?1:2),options:{'studio-url':{type:'string'},port:{type:'string',default:'8760'}}});
 let host=null,origin;
 if(values['studio-url'])origin=localWorkspaceOrigin(values['studio-url']);
 else{
  const port=Number(values.port);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a local port from 1024 to 65535');
  // The offline candidate exposes no runtime or native storage authority. The
  // normal separately authorized host is required for those capabilities.
  const deny=()=>{throw Error('Native runtime is not configured');};
  const scope={workspaceId:randomUUID(),projectId:'offline-reference',sessionGeneration:0};
  const router=Object.freeze({profileIds:[],getScope:()=>scope,invoke:deny,observe:deny,recoverable:deny,recover:deny,hasPending:()=>false,close:()=>{}});
  host=await createWorkspaceServer({router,scope,token:randomBytes(32).toString('hex'),port});origin=host.origin;
 }
 let quitting=false,finished=false,retained=null,pending=null,lastNonempty=null;
 const directory=app.getPath('userData');mkdirSync(directory,{recursive:true});const store=openNativeSession(directory);
 try{retained=store.read();}catch{dialog.showErrorBox('Native layout recovery unavailable','The retained display layout could not be validated. It will not be restored.');}
 function flush(value){clearTimeout(pending);pending=null;try{store.save(value);}catch(error){console.error('Native layout save failed: '+error.message);}}
 const manager=createWindowManager({BrowserWindow,dialog,screen,origin,onKeepEditing:()=>{quitting=false;},onChange:value=>{if(quitting)return;if(!value.windows.length){if(lastNonempty)flush(lastNonempty);return;}lastNonempty=value;clearTimeout(pending);pending=setTimeout(()=>flush(value),250);}});
 const open=page=>{try{manager.open(page);}catch(error){dialog.showErrorBox('Workspace window refused',error.message);}};
 const menu=[...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{label:'File',submenu:[{label:'New workspace window',accelerator:'CmdOrCtrl+Shift+N',click:()=>open('vehicle')},{label:'Close window',role:'close'},...(process.platform==='darwin'?[]:[{role:'quit'}])]},
 {label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
 {label:'Workspace',submenu:workspacePages.map(page=>({label:'Open '+page[0].toUpperCase()+page.slice(1)+' in new window',click:()=>open(page)}))},
 {label:'Window',submenu:[{role:'minimize'},{role:'zoom'},{label:'Next workspace window',accelerator:'CmdOrCtrl+Alt+PageDown',click:()=>manager.cycle(1)},{label:'Previous workspace window',accelerator:'CmdOrCtrl+Alt+PageUp',click:()=>manager.cycle(-1)},{label:'Recover visible window positions',click:()=>manager.recoverDisplays()}]}];
 Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
 for(const name of ['display-added','display-removed','display-metrics-changed'])screen.on(name,()=>manager.recoverDisplays());
 if(retained?.windows.length&&dialog.showMessageBoxSync({type:'question',buttons:['Start new workspace','Restore window layout'],defaultId:0,cancelId:0,message:'Restore previous window positions and starting perspectives? Engineering artifacts require their own explicit recovery.'})===1)manager.restore(retained);
 else open('vehicle');
 app.on('second-instance',()=>{const win=BrowserWindow.getAllWindows()[0];if(win){if(win.isMinimized())win.restore();win.focus();}else open('vehicle');});
 app.on('activate',()=>{if(!manager.size())open('vehicle');});
 app.on('before-quit',()=>{quitting=true;const snapshot=manager.records();if(snapshot.windows.length)flush(snapshot);});
 app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
 app.on('will-quit',event=>{if(!host||finished)return;event.preventDefault();clearTimeout(pending);host.close().catch(error=>console.error('Offline host shutdown failed: '+error.message)).finally(()=>{finished=true;app.quit();});});
}
