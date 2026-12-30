// SPDX-License-Identifier: Apache-2.0
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createEvidencePackage,verifyEvidencePackage,projectMissionEvidence} from './evidence-package-core.mjs';

const LIMIT=32*1024*1024;
async function readBounded(path,limit=LIMIT){
  const file=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
    const stat=await file.stat();
    if(!stat.isFile()||stat.size>limit)throw Error('INVALID_FILE_SIZE');
    const buf=Buffer.alloc(stat.size);let pos=0;
    while(pos<buf.length){const {bytesRead}=await file.read(buf,pos,buf.length-pos,pos);if(!bytesRead)break;pos+=bytesRead;}
    if(pos!==buf.length)throw Error('FILE_CHANGED');
    return buf;
  }finally{await file.close();}
}
export async function runEvidenceCommand(args,{out=console.log,err=console.error}={}){
  try{
    const [command,file,...rest]=args;
    if(!file||!['pack','mission','verify'].includes(command))throw Error('USAGE');
    const input=JSON.parse((await readBounded(resolve(file))).toString('utf8'));
    if(command==='pack'){
      if(rest.length)throw Error('USAGE');
      out(JSON.stringify(createEvidencePackage(input)));return 0;
    }
    if(command==='mission'){
      if(rest.length!==2)throw Error('USAGE');
      out(JSON.stringify(projectMissionEvidence(input,{session:rest[0],studioRevision:rest[1]})));return 0;
    }
    const flags={};
    for(let i=0;i<rest.length;i+=2){
      const flag=rest[i],value=rest[i+1];
      if(!['--pin','--artifacts'].includes(flag)||!value||Object.hasOwn(flags,flag))throw Error('USAGE');
      flags[flag]=value;
    }
    const first=verifyEvidencePackage(input,{expectedSha256:flags['--pin']});
    if(first.status!=='CONSISTENT'){out(JSON.stringify(first));return 2;}
    let artifacts;
    if(flags['--artifacts']){
      artifacts=new Map();
      for(const a of input.payload.artifacts){
        if(a.bytes>LIMIT)throw Error('ARTIFACT_TOO_LARGE');
        artifacts.set(a.id,await readBounded(join(resolve(flags['--artifacts']),a.id),a.bytes));
      }
    }
    const report=verifyEvidencePackage(input,{expectedSha256:flags['--pin'],artifacts});
    out(JSON.stringify(report));return report.status==='CONSISTENT'?0:2;
  }catch(error){err(JSON.stringify({status:'REFUSED',reason:error.message}));return 2;}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  process.exitCode=await runEvidenceCommand(process.argv.slice(2));

