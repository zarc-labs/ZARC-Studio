/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Headless container distribution definition and verification (PKG-019).
//
// Produces an OCI-style artifact definition for the headless container
// (containers/zarc-studio-headless/Dockerfile) that pins the exact input
// bytes by SHA-256, verifies those pins on re-read (tamper detection), and
// attempts a local image build ONLY when a Docker CLI is actually present.
// When Docker is unavailable the tool records an honest refusal; it never
// claims an image was built, scanned, signed or pushed. Image publication is
// out of scope and no registry credentials are handled.
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {basename,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const SCHEMA='zarc-studio.container-distribution/1';
const DOCKERFILE='containers/zarc-studio-headless/Dockerfile';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export function validateDockerfile(source){
 check(typeof source==='string'&&source.length>0&&source.length<=65536,'Dockerfile missing or oversized');
 const lines=source.split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('#'));
 const froms=lines.filter(line=>/^FROM\s/i.test(line));
 check(froms.length>=1,'Dockerfile declares no base image');
 // Refuse remote script execution and remote file fetches inside the build.
 for(const line of lines){
  check(!/\b(curl|wget)\b[^|]*\|\s*(sa?sh|bash|sh)\b/i.test(line),'Dockerfile pipes a remote script into a shell; refused');
  check(!/^ADD\s+(https?|ftp):/i.test(line),'Dockerfile fetches remote content with ADD; refused');
 }
 return {baseImages:froms.map(line=>line.replace(/^FROM\s+/i,'')),lines:lines.length};
}

// Build the definition from exact input bytes. The source distribution zip is
// optional metadata; the Dockerfile digest is always pinned.
export function buildDefinition({root,zipPath,revision}){
 check(typeof revision==='string'&&/^[0-9a-f]{7,40}$/.test(revision),'Exact source revision required');
 const dockerfile=readFileSync(join(root,DOCKERFILE));
 const inputs=[{path:DOCKERFILE,sha256:sha(dockerfile),bytes:dockerfile.length}];
 if(zipPath){
  const zip=readFileSync(resolve(zipPath));
  inputs.push({path:basename(zipPath),sha256:sha(zip),bytes:zip.length,role:'source-distribution'});
 }
 return {schema:SCHEMA,image:'zarc-studio-headless',revision,inputs,
  build:{dockerfile:DOCKERFILE,context:'containers/zarc-studio-headless',tag:'zarc-studio-headless:'+revision.slice(0,12)},
  built:false,pushed:false,
  note:'Definition only. built/pushed stay false until an actual local build is attempted and recorded; publication is out of scope.'};
}

export function verifyDefinition({definition,root}){
 check(definition&&definition.schema===SCHEMA,'Invalid container distribution definition');
 check(definition.built===false||definition.built===true,'Definition build claim must be boolean');
 check(definition.pushed===false,'Definition claims a push; publication is never performed by this tool');
 check(Array.isArray(definition.inputs)&&definition.inputs.length>=1,'Definition pins no inputs');
 const seen=new Set();
 for(const input of definition.inputs){
  check(typeof input.path==='string'&&!input.path.startsWith('/')&&!input.path.includes('..')&&!seen.has(input.path),'Unsafe or duplicate pinned input');
  seen.add(input.path);
  check(digest(input.sha256)&&Number.isSafeInteger(input.bytes),'Pinned input lacks a digest or size');
  const path=join(root,input.path);
  check(existsSync(path),'Pinned input is missing: '+input.path);
  const bytes=readFileSync(path);
  check(bytes.length===input.bytes&&sha(bytes)===input.sha256,'Pinned input digest mismatch: '+input.path);
 }
 const dockerfile=definition.inputs.find(input=>input.path===DOCKERFILE);
 check(dockerfile,'Definition does not pin the Dockerfile');
 validateDockerfile(readFileSync(join(root,DOCKERFILE),'utf8'));
 return {schema:'zarc-studio.container-verification-result/1',verified:true,inputs:definition.inputs.length,
  built:definition.built===true,pushed:false,acceptance:'NOT RUN'};
}

// Attempt a local build only when the Docker CLI exists and the daemon
// answers. Records an honest refusal otherwise. Never pushes.
export function attemptBuild({definition,root,docker='docker',timeoutMs=300000}){
 verifyDefinition({definition,root});
 const probe=spawnSync(docker,['version','--format','{{.ServerVersion}}'],{encoding:'utf8',timeout:15000});
 if(probe.error||probe.status!==0){
  return {schema:'zarc-studio.container-build-result/1',built:false,pushed:false,
   refusal:`Docker CLI or daemon unavailable (${probe.error?probe.error.message:String(probe.stderr||'non-zero exit').trim().slice(0,200)}); no image was built or pushed`};
 }
 const result=spawnSync(docker,['build','--tag',definition.build.tag,'--file',join(root,definition.build.dockerfile),resolve(root,definition.build.context)],
  {cwd:root,encoding:'utf8',timeout:timeoutMs});
 return {schema:'zarc-studio.container-build-result/1',built:result.status===0,pushed:false,
  exitStatus:result.status??null,
  refusal:result.status===0?undefined:'Local docker build failed; no image was published'};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const [command,...rest]=process.argv.slice(2);
  const repoRoot=resolve(new URL('..',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));
  const values=parseArgs({args:rest,allowPositional:false,options:{
   root:{type:'string'},zip:{type:'string'},revision:{type:'string'},definition:{type:'string'},
   out:{type:'string'},docker:{type:'string'}}}).values;
  const root=resolve(values.root??repoRoot);
  const definitionPath=values.definition?resolve(values.definition):undefined;
  let output;
  if(command==='define'){
   const definition=buildDefinition({root,zipPath:values.zip,revision:values.revision});
   const text=JSON.stringify(definition,null,2)+'\n';
   if(values.out){const {writeFileSync}=await import('node:fs');writeFileSync(resolve(values.out),text);output={definition:resolve(values.out),...definition};}
   else output=definition;
  }else if(command==='verify'&&definitionPath){
   output=verifyDefinition({definition:JSON.parse(readFileSync(definitionPath,'utf8')),root});
  }else if(command==='build'&&definitionPath){
   output=attemptBuild({definition:JSON.parse(readFileSync(definitionPath,'utf8')),root,docker:values.docker??'docker'});
  }else{
   throw Error('Usage: define --root REPO [--zip DIST.zip] --revision SHA [--out FILE] | verify --definition FILE [--root REPO] | build --definition FILE [--root REPO] [--docker docker]');
  }
  process.stdout.write(JSON.stringify(output,null,2)+'\n');
 }catch(error){process.stderr.write('Container distribution refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}