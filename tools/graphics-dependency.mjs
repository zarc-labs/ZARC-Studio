// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STUDIO-REV-000008: the browser loads its 3D engine from node_modules at runtime, which is
 gitignored, so the path string in studio/app.mjs and the admitted dependency are two facts that
 can drift apart silently. This tool binds them: the runtime path must name the sole declared
 dependency, that dependency must be pinned identically in package.json and package-lock.json, the
 installed package must actually provide the file the path resolves to, and README must state the
 install step that makes it exist. Run `node tools/graphics-dependency.mjs --check` after
 `npm ci --ignore-scripts`. It proves the wiring only: it never claims that a viewport rendered. */
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const remedy='npm ci --ignore-scripts';
export const sections=['runtime','documentation'];
const npmCommands=new Set(['ci','install','test','start','run','ls','list','exec','publish','pack']);

const defaultExists=rel=>existsSync(path.join(root,rel));
const defaultRead=rel=>{try{return readFileSync(path.join(root,rel),'utf8')}catch{return null}};

/* The engine literal is the single source of the runtime path inside the application module. */
export function engineLiteral(source){
 const found=[...String(source??'').matchAll(/const\s+graphicsEnginePath\s*=\s*'([^']+)'/g)];
 if(found.length!==1)return {path:null,problems:['studio/app.mjs must declare exactly one const graphicsEnginePath literal, found '+found.length]};
 return {path:found[0][1],problems:[]};
}

/* Split '../node_modules/<package>/<file>' into the parts the dependency inventory can be checked against. */
export function parseEnginePath(enginePath){
 const match=/^\.\.\/node_modules\/((?:@[^/]+\/)?[^/]+)\/([^/].*)$/.exec(String(enginePath??''));
 if(!match)return {pkg:null,file:null,problems:['the runtime engine path is not a ../node_modules/<package>/<file> reference: '+enginePath]};
 if(match[2].includes('..'))return {pkg:match[1],file:null,problems:['the runtime engine path escapes the dependency directory: '+enginePath]};
 return {pkg:match[1],file:match[2],problems:[]};
}

function runtimeChecks(read,exists,requireInstalled){
 const problems=[],facts={};
 const appSource=read('studio/app.mjs')??'';
 const declared=engineLiteral(appSource);
 problems.push(...declared.problems);
 facts.enginePath=declared.path;
 if(!declared.path)return {problems,facts};
 if(appSource.split("'"+declared.path+"'",-1).length-1>1)problems.push('the runtime engine path literal appears more than once in studio/app.mjs; it must have one declared source');
 if(!/new\s+URL\(\s*graphicsEnginePath\s*,\s*import\.meta\.url\s*\)/.test(appSource))problems.push('studio/app.mjs does not resolve the engine URL from graphicsEnginePath against import.meta.url, so the checked literal is not the path that loads');
 const parsed=parseEnginePath(declared.path);
 problems.push(...parsed.problems);
 if(!parsed.pkg||!parsed.file)return {problems,facts};
 facts.pkg=parsed.pkg;facts.engineFile=parsed.file;facts.servedPath='node_modules/'+parsed.pkg+'/'+parsed.file;

 /* The engine must come from the installed dependency and never from a network location. */
 const remote=/https?:\/\/[^'"`\s]*(?:cdn|unpkg|jsdelivr|babylonjs\.com)/i;
 const assignments=[...appSource.matchAll(/\bscript\.src\s*=\s*([^;\n]*)/g)];
 if(!assignments.length)problems.push('studio/app.mjs no longer assigns script.src for the runtime engine; the checked path is not what loads');
 for(const assignment of assignments){
  if(!assignment[1].includes('graphicsEnginePath'))problems.push('studio/app.mjs assigns script.src from '+assignment[1].trim().slice(0,48)+', which is not the checked graphicsEnginePath literal');
 }
 if(remote.test(appSource))problems.push('studio/app.mjs contains a remote engine reference '+String(appSource.match(remote)?.[0]??'')+'; the admitted dependency is loaded from disk only');

 let pkg=null,lock=null;
 try{pkg=JSON.parse(read('package.json')??'');}catch{problems.push('package.json is missing or unreadable');}
 try{lock=JSON.parse(read('package-lock.json')??'');}catch{problems.push('package-lock.json is missing or unreadable');}
 const dependencies=pkg?.dependencies??{};
 facts.declaredNames=Object.keys(dependencies);
 if(facts.declaredNames.length!==1)problems.push('package.json must declare exactly one admitted dependency, found '+facts.declaredNames.length+': '+facts.declaredNames.join(', '));
 if(!(parsed.pkg in dependencies))problems.push('studio/app.mjs loads '+parsed.pkg+' at runtime, which package.json does not declare as an admitted dependency');

 const key='node_modules/'+parsed.pkg,entry=lock?.packages?.[key];
 if(!entry){
  problems.push('package-lock.json is missing the admitted dependency entry '+key);
  return {problems,facts};
 }
 const spec=String(dependencies[parsed.pkg]??''),lockVersion=String(entry.version??'');
 facts.declaredVersion=spec;facts.lockVersion=lockVersion;facts.resolved=entry.resolved;
 if(spec!==lockVersion)problems.push('version drift: package.json declares '+parsed.pkg+' '+spec+' but package-lock.json pins '+lockVersion);
 if(typeof entry.resolved!=='string'||!entry.resolved.includes('/'+parsed.pkg+'/-/'+parsed.pkg+'-'+lockVersion+'.tgz'))problems.push('package-lock.json does not resolve '+parsed.pkg+' '+lockVersion+' from a '+parsed.pkg+' tarball, so the installed file cannot be attributed to the admitted dependency');
 if(!/Apache-2\.0/.test(String(entry.license??'')))problems.push('the runtime-loaded engine is no longer the admitted Apache-2.0 dependency: '+String(entry.license??'absent'));

 const installedManifest=exists(key+'/package.json')?read(key+'/package.json'):null;
 facts.installed=installedManifest!==null;
 facts.engineFilePresent=exists(facts.servedPath);
 if(!facts.installed){
  const note='the admitted dependency is not installed in this checkout, so '+facts.servedPath+' does not exist and the documented start path renders nothing. Run `'+remedy+'`.';
  if(requireInstalled)problems.push(note);else facts.uninstalled=note;
 }else{
  let installed=null;
  try{installed=JSON.parse(installedManifest);}catch{problems.push('the installed '+key+'/package.json is not valid JSON')}
  facts.installedVersion=String(installed?.version??'unknown');
  if(facts.installedVersion!==lockVersion)problems.push('installed drift: '+key+'/package.json reports '+facts.installedVersion+' but package-lock.json pins '+lockVersion);
  if(!facts.engineFilePresent)problems.push('the runtime engine path resolves to '+facts.servedPath+', which the installed '+parsed.pkg+' '+facts.installedVersion+' does not provide');
 }
 /* node_modules/ is untracked, which is exactly why the documented install step is mandatory. */
 if(!/^\s*node_modules\/?\s*$/m.test(read('.gitignore')??''))problems.push('.gitignore no longer ignores node_modules/, so the assumption behind the runtime engine path has changed');
 return {problems,facts};
}

function documentationChecks(read,facts){
 const problems=[];
 const readme=read('README.md');
 if(readme===null)return ['README.md is missing'];
 let scripts={};
 try{scripts=JSON.parse(read('package.json')??'{}').scripts??{};}catch{scripts={};}
 if(!readme.includes(remedy))problems.push('README.md does not state the install step `'+remedy+'` that provides the runtime-loaded engine');
 if(facts.lockVersion&&!new RegExp('Babylon\\.js\\s*'+String(facts.lockVersion).replace(/\./g,'\\.'),'i').test(readme))problems.push('README.md does not name Babylon.js '+facts.lockVersion+', the version the runtime path loads');
 if(!/`npm start`/.test(readme))problems.push('README.md gives no `npm start` command for the documented start path');
 if(!('start'in scripts))problems.push('package.json declares no "start" script for the documented start command');
 const port=readme.match(/http:\/\/127\.0\.0\.1:(\d+)/)?.[1];
 if(!port)problems.push('README.md states no loopback http://127.0.0.1:<port> address for the documented start path');
 else if(!('start'in scripts))problems.push('README.md points at port '+port+' but package.json declares no "start" script');
 else{
  if(!scripts.start.includes(port))problems.push('README.md points at port '+port+' but the "start" script serves '+(scripts.start.match(/\s(\d{4,5})\b/)?.[1]??'another port'));
  if(!scripts.start.includes('127.0.0.1'))problems.push('the "start" script does not bind 127.0.0.1, contradicting the documented loopback address');
 }
 for(const match of readme.matchAll(/npm run ([A-Za-z0-9:_-]+)/g)){
  if(!(match[1]in scripts))problems.push('README.md tells the reader to run `npm run '+match[1]+'`, which package.json does not declare');
 }
 for(const match of readme.matchAll(/`npm ([a-z][a-z-]*)/g)){
  const command=match[1];
  if(command==='run')continue;
  if(!npmCommands.has(command)&&!(command in scripts))problems.push('README.md names `npm '+command+'`, which is neither an npm command handled here nor a declared script');
 }
 return problems;
}

export function inspectGraphicsDependency(options={}){
 const read=options.read??defaultRead,exists=options.exists??defaultExists;
 const wanted=options.sections??sections;
 /* The runtime facts always resolve, because the documentation section cites the locked version.
    Only the selected sections contribute problems, so a failing gate names the thing that broke. */
 const runtime=runtimeChecks(read,exists,options.requireInstalled!==false);
 const documentation=documentationChecks(read,runtime.facts);
 const problems=[],seen=new Set();
 for(const problem of (wanted.includes('runtime')?runtime.problems:[]).concat(wanted.includes('documentation')?documentation:[])){
  if(!seen.has(problem)){seen.add(problem);problems.push(problem);}
 }
 return {facts:runtime.facts,problems};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(!args.includes('--check')){console.error('usage: node tools/graphics-dependency.mjs --check [runtime|documentation] [--allow-uninstalled] [--json]');process.exit(2);}
 const wanted=args.filter(arg=>sections.includes(arg));
 const result=inspectGraphicsDependency({sections:wanted.length?wanted:sections,requireInstalled:!args.includes('--allow-uninstalled')});
 if(args.includes('--json'))console.log(JSON.stringify(result,null,2));
 else{
  console.log('runtime engine path: '+(result.facts.enginePath??'UNRESOLVED'));
  console.log('dependency: '+(result.facts.pkg??'?')+' declared '+(result.facts.declaredVersion??'?')+' locked '+(result.facts.lockVersion??'?')+' installed '+(result.facts.installedVersion??(result.facts.installed===false?'ABSENT':'?')));
  console.log('served file: '+(result.facts.servedPath??'?')+(result.facts.engineFilePresent?'':' (absent)'));
  for(const problem of result.problems)console.error('PROBLEM: '+problem);
  if(result.problems.length)console.error('The documented start path is not provable: fix the drift above, or run `'+remedy+'` if the dependency is simply not installed here.');
  else console.log('graphics dependency wiring: the runtime path, the admitted dependency and the documented commands agree'+(result.facts.installed?' and the engine file the app loads is present':' with the install state not required')+'. No rendering claim is made.');
 }
 process.exit(result.problems.length?1:0);
}
