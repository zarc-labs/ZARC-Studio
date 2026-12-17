// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// PRJ-018: read-only metadata inventory of explicitly selected collaboration ledger.
import {openSync,readSync,closeSync,fstatSync,constants} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseCollaborationMetadata,collaborationState,METADATA_LIMIT} from '../services/collaboration-metadata.mjs';

function artifactInventory(state,kind='all'){
 if(!['all','requirements','source'].includes(kind))throw Error('Unknown artifact kind');
 const anchored=state.revisionBinding==='ANCHORED',stable=anchored&&!state.pending;
 const items=state.artifacts.filter(a=>kind==='all'||a.kind===kind).map(a=>({
  id:a.artifactId,kind:a.kind,revision:a.revision,sha256:a.sha256,
  binding:!stable?'NOT RECONCILED':a.revision===state.headRevision?'MATCHES LEDGER HEAD':'HISTORICAL',
  requirementIds:[...a.requirementIds].sort(),sequence:a.sequence
 })).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return {schema:'zarc-studio.project-artifact-inventory/1',projectId:state.projectId,sequence:state.sequence,ledgerHead:state.headRevision,revisionBinding:state.revisionBinding,stableLedger:stable,kind,count:items.length,items,limitations:'Metadata from the supplied ledger only; no live project comparison, content execution, or approval.'};
}

export function browseProjectArtifacts(text,kind='all'){
 return artifactInventory(collaborationState(parseCollaborationMetadata(text)),kind);
}
function readLocal(path){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NONBLOCK??0));
 try{
  if(!fstatSync(fd).isFile())throw Error('Expected regular file');
  const bytes=Buffer.alloc(METADATA_LIMIT+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got}
  if(n>METADATA_LIMIT)throw Error('File exceeds byte limit');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n));
 }finally{closeSync(fd)}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  if(args.length<1||args.length>2)throw Error('Usage: project-artifacts LEDGER.json [all|requirements|source]');
  console.log(JSON.stringify(browseProjectArtifacts(readLocal(args[0]),args[1]),null,2));
 }catch(error){console.error('project-artifacts: '+error.message);process.exitCode=1}
}
