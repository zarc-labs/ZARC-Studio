/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * Explicit local, bounded revision observation; no file content is emitted. */
import {setTimeout as delay} from 'node:timers/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openProjectStore,openWorkspaceStore} from '../services/storage.mjs';
import {t} from './cli-i18n.mjs';

export function validateWatchBounds(samples,intervalMs){
 if(!Number.isInteger(samples)||samples<1||samples>600)throw Error(t('cliWatchSamples'));
 if(!Number.isInteger(intervalMs)||intervalMs<100||intervalMs>60000)throw Error(t('cliWatchInterval'));
 if((samples-1)*intervalMs>3600000)throw Error(t('cliWatchWindow'));
}
export async function* observeRevisions(store,{samples=1,intervalMs=1000,wait=delay}={}){
 validateWatchBounds(samples,intervalMs);
 if(typeof store?.read!=='function'||typeof wait!=='function')throw Error(t('cliWatchStore'));
 let previous=null;
 for(let index=0;index<samples;index++){
  if(index)await wait(intervalMs);
  const {state,sha256}=await store.read();
  if(!['MISSING','VALID','CORRUPT'].includes(state)||(state==='MISSING'?sha256!==null:typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256)))throw Error(t('cliWatchObservation'));
  if(!previous||previous.state!==state||previous.sha256!==sha256){
   const event={sample:index+1,state,sha256};
   previous={state,sha256};
   yield event;
  }
 }
}
export async function runProjectWatch(args,{out=process.stdout,err=process.stderr}={}){
 let store,failed;
 try{
  if(args.length!==4||!['project','workspace'].includes(args[0])||!args[1]||args[1].startsWith('-'))throw Error(t('cliWatchUsage'));
  const [kind,directory,count,interval]=args;
  if(!/^\d+$/.test(count)||!/^\d+$/.test(interval))throw Error(t('cliWatchIntegers'));
  const samples=Number(count),intervalMs=Number(interval);
  validateWatchBounds(samples,intervalMs);
  store=await (kind==='project'?openProjectStore:openWorkspaceStore)(resolve(directory));
  for await(const event of observeRevisions(store,{samples,intervalMs}))out.write(JSON.stringify(event)+'\n');
 }catch(error){failed=error}
 finally{if(store)try{await store.close()}catch(error){failed=failed??error}}
 if(failed){err.write('project-watch: '+failed.message+'\n');return 1}
 return 0;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 process.exitCode=await runProjectWatch(process.argv.slice(2));
