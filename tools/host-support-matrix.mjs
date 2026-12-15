// SPDX-License-Identifier: Apache-2.0
// CTL-012: read-only projection of the existing owner-directed host matrix.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function reportHostSupport(direction, stack) {
 const require=(condition,message)=>{if(!condition)throw new Error(message)};
 require(direction?.schema==='zarc.host-support-direction/1'&&direction.status==='OWNER_DIRECTION_CONFIRMED','Unexpected host direction schema or state');
 require(stack?.selection==='browser-node-loopback'&&stack.qualification?.hostMatrix==='NOT_QUALIFIED','Host stack requires a fresh qualification review');
 const targets=['Linux','Windows','macOS'].flatMap(os=>['x86-64','ARM64'].map(arch=>`${os}/${arch}`));
 const rows=direction.candidate_host_matrix;
 require(Array.isArray(rows)&&rows.length===targets.length,'Incomplete host candidate matrix');
 const missingFields=['os_release','minimum_cpu','minimum_ram_bytes','minimum_storage_bytes','gpu_browser_requirements','toolchain_manifest_sha256','network_cache_policy','configuration_sha256','evidence'];
 const ids=new Set(),pairs=new Set();
 const hosts=rows.map(row=>{
  require(row&&typeof row.id==='string'&&row.id.length>0&&!ids.has(row.id),'Duplicate or absent host ID');
  ids.add(row.id);
  const pair=`${row.os}/${row.architecture}`;
  require(targets.includes(pair)&&!pairs.has(pair),'Duplicate or unsupported host target');
  pairs.add(pair);
  require(typeof row.candidate_scope==='string'&&row.candidate_scope.trim().length>0,'Missing host scope');
  require(missingFields.every(key=>Object.hasOwn(row,key)),'Incomplete host evidence fields');
  require(row.qualification==='NOT ASSESSED'&&row.timed_onboarding==='NOT RUN'&&row.evidence===null,'Host verdict or evidence needs an independently reviewed reporting revision');
  return {id:row.id,os:row.os,architecture:row.architecture,scope:row.candidate_scope,osRelease:row.os_release,qualification:row.qualification,timedOnboarding:row.timed_onboarding,missing:missingFields.filter(key=>row[key]===null)};
 });
 return {schema:1,scope:'Source-backed candidate inventory; not platform qualification',selection:stack.selection,developmentToolchain:stack.toolchain,qualifiedHosts:0,hosts};
}

export function readHostSupport(){
 const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
 return reportHostSupport(read('docs/governance/cr-011-host-support-direction.json'),read('architecture/platform-stack.json'));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{console.log(JSON.stringify(readHostSupport(),null,2))}
 catch(error){console.error('host support matrix: '+error.message);process.exitCode=1}
}
