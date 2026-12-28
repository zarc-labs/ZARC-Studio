// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Local command over the vendored OAIF 6.0.0 release bytes.

   Reads a declaration the caller names from disk and admits it through
   studio/oaif5-contract.mjs, which takes its rules from the digest-pinned carrier in
   studio/oaif5-authority.mjs. Nothing here resolves an OAIF checkout, opens a socket, runs a
   provider, or executes a selected contract: the carrier is the only authority this command
   consults, and a refusal exits nonzero with the field it refused. */
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {OAIF_AUTHORITY} from '../studio/oaif5-authority.mjs';
import {openOaifContract} from '../studio/oaif5-contract.mjs';

export const usage='usage: node tools/oaif5-consume.mjs <inspect|canonical|admit> <file> [member] [--source-sha256 <hex>]';

/* The ceiling is the release's own read dialect, not a number this command prefers, and it is
   enforced while reading: a document past the limit never reaches the parser. */
async function readBounded(path,limit){
 const f=await open(path,'r');
 try{
  const result=Buffer.alloc(limit+1);let used=0;
  while(used<result.length){
   const {bytesRead}=await f.read(result,used,result.length-used,null);
   if(!bytesRead)break;used+=bytesRead;
  }
  if(used===0)throw Error('the selected file holds no bytes to admit: '+path);
  if(used>limit)throw Error('the read dialect this release declares admits at most '+limit+' bytes: '+path);
  return new Uint8Array(result.subarray(0,used));
 }finally{await f.close();}
}
function parseArgs(argv,count,allowed){
 const args=[],flags=Object.create(null);
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg.startsWith('--')){
   const eq=arg.includes('=');
   const name=eq?arg.slice(0,arg.indexOf('=')):arg;
   const value=eq?arg.slice(arg.indexOf('=')+1):argv[++i];
   if(!allowed.includes(name)||value===undefined||value===null||Object.hasOwn(flags,name))throw Error(usage);
   flags[name]=value;
  }else args.push(arg);
 }
 if(args.length!==count)throw Error(usage);
 return {args,flags};
}
export async function runOaif5Command(argv,{out=console.log,err=console.error}={}){
 try{
  const [command,...rest]=argv;
  if(!['inspect','canonical','admit'].includes(command))throw Error(usage);
  const limit=OAIF_AUTHORITY.limits.maxSourceBytes;
  const admit=command==='admit';
  const {args,flags}=parseArgs(rest,admit?2:1,['--source-sha256']);
  const contract=await openOaifContract(await readBounded(resolve(args[0]),limit),{sourceSha256:flags['--source-sha256']});
  if(command==='canonical'){out(contract.canonical());return 0;}
  out(JSON.stringify(admit?contract.admit(args[1]):contract.inspect()));
  return 0;
 }catch(error){err(JSON.stringify({status:'REFUSED',reason:error.message,type:error.type??null,field:error.field??null}));return 2;}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)process.exitCode=await runOaif5Command(process.argv.slice(2));
