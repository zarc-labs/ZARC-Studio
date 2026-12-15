/* SPDX-License-Identifier: Apache-2.0 */
// Repeatable read-only CTL-011/012 candidate projection. No support or hardware qualification.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const HOST_MATRIX_INPUTS=Object.freeze(['docs/governance/cr-011-host-support-direction.json','architecture/platform-stack.json']);

export function buildHostSupportMatrix(direction,stack){
 const require=(condition,message)=>{if(!condition)throw Error(message);};
 require(direction?.schema==='zarc.host-support-direction/1'&&direction.change_request==='CR-011'&&direction.status==='OWNER_DIRECTION_CONFIRMED','Unrecognized host support direction');
 require(direction.formal_change_request_disposition==='OPEN'&&direction.acceptance==='NOT RUN','Host direction has changed; review matrix projection');
 require(stack?.schema===1&&stack.selection==='browser-node-loopback'&&stack.qualification?.hostMatrix==='NOT_QUALIFIED','Platform stack has changed; review matrix projection');
 const expected=[['HOST-1','Linux','x86-64'],['HOST-2','Linux','ARM64'],['HOST-3','Windows','x86-64'],['HOST-4','Windows','ARM64'],['HOST-5','macOS','x86-64'],['HOST-6','macOS','ARM64']];
 const fields=['id','os','architecture','candidate_scope','os_release','minimum_cpu','minimum_ram_bytes','minimum_storage_bytes','gpu_browser_requirements','toolchain_manifest_sha256','network_cache_policy','configuration_sha256','qualification','timed_onboarding','evidence'];
 const rows=direction.candidate_host_matrix;
 require(Array.isArray(rows)&&rows.length===expected.length,'Incomplete candidate host inventory');
 const byId=new Map();
 for(const row of rows){
  require(row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===fields.length&&fields.every(key=>Object.hasOwn(row,key)),'Invalid host row fields');
  require(!byId.has(row.id),'Duplicate host identifier');
  byId.set(row.id,row);
 }
 const profiles=expected.map(([id,os,architecture])=>{
  const row=byId.get(id);
  require(row&&row.os===os&&row.architecture===architecture,'Unexpected candidate host combination: '+id);
  require(typeof row.candidate_scope==='string'&&row.candidate_scope.trim(),'Missing candidate scope: '+id);
  require(row.qualification==='NOT ASSESSED'&&row.timed_onboarding==='NOT RUN'&&row.evidence===null,'Changed host evidence requires separate review: '+id);
  const optionalText=['os_release','minimum_cpu','gpu_browser_requirements','network_cache_policy'];
  for(const field of optionalText)require(row[field]===null||typeof row[field]==='string'&&row[field].trim(),'Invalid host allocation: '+id+' '+field);
  for(const field of ['minimum_ram_bytes','minimum_storage_bytes'])require(row[field]===null||Number.isSafeInteger(row[field])&&row[field]>0,'Invalid host resource allocation: '+id+' '+field);
  for(const field of ['toolchain_manifest_sha256','configuration_sha256'])require(row[field]===null||typeof row[field]==='string'&&/^[a-f0-9]{64}$/.test(row[field]),'Invalid host digest: '+id+' '+field);
  const allocationFields=fields.slice(4,12);
  return {...Object.fromEntries(fields.map(field=>[field,row[field]])),support:'NOT QUALIFIED',unallocated:allocationFields.filter(field=>row[field]===null)};
 });
 return {schema:'zarc.studio.host-support-matrix/1',scope:'CANDIDATE HOST INVENTORY ONLY',stack:stack.selection,productAcceptance:'NOT RUN',profiles,qualifiedHosts:0,unqualifiedHosts:profiles.length};
}

export function readHostSupportMatrix(){
 const data=HOST_MATRIX_INPUTS.map(path=>readFileSync(new URL('../'+path,import.meta.url)));
 const report=buildHostSupportMatrix(...data.map(bytes=>JSON.parse(bytes.toString('utf8'))));
 return {...report,inputSha256:Object.fromEntries(HOST_MATRIX_INPUTS.map((path,index)=>[path,createHash('sha256').update(data[index]).digest('hex')]))};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  if(process.argv.length!==2)throw Error('Usage: node tools/host-support-matrix.mjs');
  console.log(JSON.stringify(readHostSupportMatrix(),null,2));
 }catch(error){console.error('Host support matrix: '+error.message);process.exitCode=1;}
}
