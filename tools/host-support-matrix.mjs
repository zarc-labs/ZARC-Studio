// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// CTL-012: read-only projection of the existing owner-directed host matrix.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function reportHostSupport(direction,stack){
 const require=(condition,message)=>{if(!condition)throw Error(message);};
 require(direction?.schema==='zarc.host-support-direction/1'&&direction.change_request==='CR-011'&&direction.status==='OWNER_DIRECTION_CONFIRMED','Unexpected host direction schema or state');
 require(direction.formal_change_request_disposition==='OPEN'&&direction.acceptance==='NOT RUN','Host direction requires a fresh qualification review');
 require(stack?.schema===1&&stack.selection==='browser-node-loopback'&&stack.qualification?.hostMatrix==='NOT_QUALIFIED','Host stack requires a fresh qualification review');
 const expected=[['HOST-1','Linux','x86-64'],['HOST-2','Linux','ARM64'],['HOST-3','Windows','x86-64'],['HOST-4','Windows','ARM64'],['HOST-5','macOS','x86-64'],['HOST-6','macOS','ARM64']];
 const fields=['id','os','architecture','candidate_scope','os_release','minimum_cpu','minimum_ram_bytes','minimum_storage_bytes','gpu_browser_requirements','toolchain_manifest_sha256','network_cache_policy','configuration_sha256','qualification','timed_onboarding','evidence'];
 const rows=direction.candidate_host_matrix;
 require(Array.isArray(rows)&&rows.length===expected.length,'Incomplete host candidate matrix');
 const byId=new Map();
 for(const row of rows){
  require(row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===fields.length&&fields.every(key=>Object.hasOwn(row,key)),'Invalid host row fields');
  require(!byId.has(row.id),'Duplicate host identifier');
  byId.set(row.id,row);
 }
 const missingFields=fields.slice(4,12).concat('evidence');
 const hosts=expected.map(([id,os,architecture])=>{
  const row=byId.get(id);
  require(row&&row.os===os&&row.architecture===architecture,'Unexpected candidate host combination: '+id);
  require(typeof row.candidate_scope==='string'&&row.candidate_scope.trim(),'Missing host scope: '+id);
  require(row.qualification==='NOT ASSESSED'&&row.timed_onboarding==='NOT RUN'&&row.evidence===null,'Host verdict or evidence needs an independently reviewed reporting revision: '+id);
  for(const field of ['os_release','minimum_cpu','gpu_browser_requirements','network_cache_policy'])require(row[field]===null||typeof row[field]==='string'&&row[field].trim(),'Invalid host allocation: '+id+' '+field);
  for(const field of ['minimum_ram_bytes','minimum_storage_bytes'])require(row[field]===null||Number.isSafeInteger(row[field])&&row[field]>0,'Invalid host resource allocation: '+id+' '+field);
  for(const field of ['toolchain_manifest_sha256','configuration_sha256'])require(row[field]===null||typeof row[field]==='string'&&/^[a-f0-9]{64}$/.test(row[field]),'Invalid host digest: '+id+' '+field);
  return {id:row.id,os:row.os,architecture:row.architecture,scope:row.candidate_scope,osRelease:row.os_release,qualification:row.qualification,timedOnboarding:row.timed_onboarding,support:'NOT QUALIFIED',allocations:Object.fromEntries(missingFields.map(key=>[key,row[key]])),missing:missingFields.filter(key=>row[key]===null)};
 });
 return {schema:1,scope:'Source-backed candidate inventory; not platform qualification',selection:stack.selection,developmentToolchain:stack.toolchain,qualifiedHosts:0,unqualifiedHosts:hosts.length,hosts};
}

export function readHostSupport(){
 const paths=['docs/governance/cr-011-host-support-direction.json','architecture/platform-stack.json'];
 const bytes=paths.map(path=>readFileSync(new URL('../'+path,import.meta.url)));
 const report=reportHostSupport(...bytes.map(value=>JSON.parse(value.toString('utf8'))));
 return {...report,inputSha256:Object.fromEntries(paths.map((path,index)=>[path,createHash('sha256').update(bytes[index]).digest('hex')]))};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{console.log(JSON.stringify(readHostSupport(),null,2))}
 catch(error){console.error('host support matrix: '+error.message);process.exitCode=1}
}
