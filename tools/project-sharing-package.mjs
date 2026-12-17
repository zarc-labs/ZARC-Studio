/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PRJ-022: local configuration-only sharing, not an exchange-conformance record.
import {createHash} from 'node:crypto';
import {openSync,readSync,closeSync,fstatSync,constants} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject,serializeProject,MAX_PROJECT_BYTES} from '../lab/project.mjs';

export const MAX_SHARING_BYTES=MAX_PROJECT_BYTES*6+1024;
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const fail=m=>{throw Error('Project sharing package: '+m)};

export function createProjectSharingPackage(projectText){
 const canonical=serializeProject(parseProject(projectText));
 const result=JSON.stringify({schema:'zarc-studio.project-sharing/1',scope:'CONFIGURATION_ONLY',projectSha256:hash(canonical),projectText:canonical});
 if(Buffer.byteLength(result,'utf8')>MAX_SHARING_BYTES)fail('byte limit');
 return result;
}
export function inspectProjectSharingPackage(packageText,expectedProjectSha256){
 if(!digest(expectedProjectSha256))fail('Explicit expected project digest required');
 if(typeof packageText!=='string'||Buffer.byteLength(packageText,'utf8')>MAX_SHARING_BYTES)fail('invalid or oversized input');
 const e=JSON.parse(packageText);
 if(!exact(e,['schema','scope','projectSha256','projectText'])||e.schema!=='zarc-studio.project-sharing/1'||e.scope!=='CONFIGURATION_ONLY'||!digest(e.projectSha256)||typeof e.projectText!=='string')fail('Unsupported or invalid envelope');
 if(e.projectSha256!==expectedProjectSha256||hash(e.projectText)!==expectedProjectSha256)fail('Project digest mismatch');
 const snapshot=parseProject(e.projectText);
 if(serializeProject(snapshot)!==e.projectText)fail('Noncanonical or out-of-scope project data');
 return {schema:'zarc-studio.project-sharing-inspection/1',scope:'CONFIGURATION_ONLY',projectSha256:expectedProjectSha256,configuration:snapshot,integrity:'DIGEST_MATCH',sourceAuthentication:'NOT VERIFIED',acceptance:'NOT RUN'};
}
function readLocal(path,max){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NONBLOCK??0));
 try{
  if(!fstatSync(fd).isFile())throw Error('Expected regular input file');
  const bytes=Buffer.alloc(max+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got;}
  if(n>max)throw Error('Input exceeds byte limit');
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(0,n));
 }finally{closeSync(fd);}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  if(args[0]==='create'&&args.length===2)console.log(createProjectSharingPackage(readLocal(args[1],MAX_PROJECT_BYTES)));
  else if(args[0]==='inspect'&&args.length===3)console.log(JSON.stringify(inspectProjectSharingPackage(readLocal(args[1],MAX_SHARING_BYTES),args[2]),null,2));
  else throw Error('Usage: node tools/project-sharing-package.mjs create project.json | inspect package.json EXPECTED_PROJECT_SHA256');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
