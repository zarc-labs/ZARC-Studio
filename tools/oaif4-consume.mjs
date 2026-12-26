// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Local command; no sibling discovery or execution of the supplied checkout.
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openOaifContract,releaseAuthority,verifyReleaseSource,verifyOaifCorpus} from '../studio/oaif4-contract.mjs';

export const usage='usage: node tools/oaif-consume.mjs <inspect|canonical|admit|check-release> ...';
async function readBounded(path,limit){
 const f=await open(path,'r');
 try{
  const result=Buffer.alloc(limit+1);let used=0;
  while(used<result.length){
   const {bytesRead}=await f.read(result,used,result.length-used,null);
   if(!bytesRead)break;used+=bytesRead;
  }
  if(used===0||used>limit)throw Error('JSON source byte limit: '+path);
  return new Uint8Array(result.subarray(0,used));
 }finally{await f.close();}
}
function parseArgs(argv, count, allowed){
 const args=[],flags=Object.create(null);
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg.startsWith('--')){
   if(!allowed.includes(arg)||Object.hasOwn(flags,arg)||i+1>=argv.length)throw Error(usage);
   flags[arg]=argv[++i];
  }else args.push(arg);
 }
 if(args.length!==count)throw Error(usage);
 return {args,flags};
}
export async function runOaif4Command(argv,{out=console.log,err=console.error}={}){
 try{
  const [command,...rest]=argv;
  if(!['inspect','canonical','admit','check-release'].includes(command))throw Error(usage);
  const authority=await releaseAuthority(),limit=authority.limits.source_bytes;
  let result;
  if(command==='check-release'){
   const {args:[root,corpus]}=parseArgs(rest,2,[]);
   const contracts=await verifyReleaseSource(path=>readBounded(resolve(root,path),limit));
   result=await verifyOaifCorpus(contracts,await readBounded(corpus,limit));
  }else{
   const admit=command==='admit';
   const {args,flags}=parseArgs(rest,admit?4:1,admit?['--source-sha256','--declaration-sha256']:['--source-sha256']);
   const contract=await openOaifContract(await readBounded(args[0],limit),{sourceSha256:flags['--source-sha256']??null});
   if(command==='canonical'){out(contract.canonical());return 0;}
   result=admit?await contract.admit(args[1],args[2],await readBounded(args[3],limit),{declarationSha256:flags['--declaration-sha256']}):contract.inspect();
  }
  out(JSON.stringify(result));return 0;
 }catch(error){err(JSON.stringify({status:'REFUSED',reason:error.message}));return 2;}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)process.exitCode=await runOaif4Command(process.argv.slice(2));
