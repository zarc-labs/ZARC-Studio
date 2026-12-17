/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * Explicit, bounded local configuration autosave; no implicit retention. */
import {setTimeout as delay} from 'node:timers/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openProjectStore,openWorkspaceStore,readPortableProjectFile,readPortableWorkspaceFile} from '../services/storage.mjs';
const digest=/^[a-f0-9]{64}$/;
function bounds(samples,intervalMs){
 if(!Number.isInteger(samples)||samples<1||samples>600||!Number.isInteger(intervalMs)||intervalMs<100||intervalMs>60000||(samples-1)*intervalMs>3600000)throw Error('Invalid autosave sample count, interval or window');
}
export async function* autosaveRevisions(store,readInput,{expectedSha256,samples=1,intervalMs=1000,wait=delay}={}){
 bounds(samples,intervalMs);
 if(expectedSha256!==null&&(typeof expectedSha256!=='string'||!digest.test(expectedSha256)))throw Error('Explicit expected SHA-256 or null required');
 if(typeof store?.save!=='function'||typeof readInput!=='function'||typeof wait!=='function')throw Error('Valid local store and input reader required');
 let expected=expectedSha256;
 for(let index=0;index<samples;index++){
  if(index)await wait(intervalMs);
  const input=await readInput();
  const result=await store.save(input,expected);
  if(result.state!=='VALID'||typeof result.sha256!=='string'||!digest.test(result.sha256)||typeof result.changed!=='boolean')throw Error('Invalid save result; reload before continuing');
  expected=result.sha256;
  yield {sample:index+1,sha256:expected,changed:result.changed,durability:result.durability};
 }
}
export async function runProjectAutosave(args,{out=process.stdout,err=process.stderr}={}){
 let store,failed;
 try{
  if(args.length!==6||!['project','workspace'].includes(args[0])||!args[1]||args[1].startsWith('-')||!args[2]||args[2].startsWith('-'))throw Error('Usage: project-autosave project|workspace DIRECTORY INPUT_FILE EXPECTED_SHA256_OR_none SAMPLES INTERVAL_MS');
  const [kind,directory,input,pin,count,interval]=args;
  if(!/^\d+$/.test(count)||!/^\d+$/.test(interval))throw Error('Samples and interval must be decimal integers');
  const samples=Number(count),intervalMs=Number(interval),expectedSha256=pin==='none'?null:pin;
  bounds(samples,intervalMs);
  if(expectedSha256!==null&&!digest.test(expectedSha256))throw Error('Explicit expected SHA-256 or none required');
  const readInput=kind==='project'?readPortableProjectFile:readPortableWorkspaceFile;
  store=await (kind==='project'?openProjectStore:openWorkspaceStore)(resolve(directory));
  for await(const event of autosaveRevisions(store,()=>readInput(resolve(input)),{expectedSha256,samples,intervalMs}))out.write(JSON.stringify(event)+'\n');
 }catch(error){failed=error}
 finally{if(store)try{await store.close()}catch(error){failed=failed??error}}
 if(failed){err.write('project-autosave: '+failed.message+'\n');return 1}
 return 0;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 process.exitCode=await runProjectAutosave(process.argv.slice(2));
