/* Only explicitly authorized owned-host shared workspace windows use this preload. */
'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame){
 const request=(action,fields={})=>ipcRenderer.invoke('zarc:native-workspace:request',{version:1,action,...fields});
 contextBridge.exposeInMainWorld('zarcNativeWorkspace',Object.freeze({read:()=>request('read'),revision:()=>request('revision'),save:(expectedSha256,text)=>request('save',{expectedSha256,text}),restore:expectedSha256=>request('restore',{expectedSha256}),selectionRead:()=>request('selection-read'),selectionPublish:selection=>request('selection-publish',{selection})}));
 if(process.argv.includes('--zarc-initial-document'))contextBridge.exposeInMainWorld('zarcNativeDocument',Object.freeze({take:()=>ipcRenderer.invoke('zarc:native-document:take')}));
}
