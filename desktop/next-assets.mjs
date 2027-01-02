// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {readdir,lstat,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const MAX_ASSET=32*1024*1024;
const ASSET_NAME=/^[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/;

// Snapshot and verify the actual build output. Never route arbitrary requests
// into the source tree, dist directories, sourcemaps, or symlinked files.
export async function nextBuildAssets(dist){
 const root=resolve(dist),index=join(root,'index.html'),assetDir=join(root,'assets');
 async function directory(path){const info=await lstat(path);if(!info.isDirectory()||info.isSymbolicLink())throw Error('React build directory is not an ordinary directory')}
 async function file(path){const info=await lstat(path);if(!info.isFile()||info.isSymbolicLink()||info.size>MAX_ASSET)throw Error('React build contains an unsafe asset');return info}
 await directory(root);await directory(assetDir);const indexInfo=await file(index);
 const directoryEntries=await readdir(assetDir,{withFileTypes:true});
 const routes=new Map();
 for(const entry of directoryEntries){
  if(!entry.isFile()||!ASSET_NAME.test(entry.name))throw Error('Unexpected artifact in React assets output: '+entry.name);
  const path=join(assetDir,entry.name);await file(path);routes.set('/assets/'+entry.name,path);
 }
 if(routes.size===0)throw Error('Build contains no JavaScript/CSS assets');
 const html=(await readFile(index)).toString('utf8');
 if(indexInfo.size>65536||!html.includes('data-next-workbench'))throw Error('Invalid React build entrypoint');
 const references=[...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(match=>match[1]);
 if(!references.some(path=>path.endsWith('.js')&&routes.has(path))||references.some(path=>!routes.has(path)))throw Error('Unresolved or foreign build asset reference');
 routes.set('/',index);routes.set('/index.html',index);return routes;
}
