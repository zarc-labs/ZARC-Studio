/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S50-02: packaged versioned SDK distribution. Builds a deterministic SDK
   directory from the tracked tree: every public module (core/, contracts/,
   the CLI entry and the domain-layer lab modules) plus the transitive
   relative-import closure it needs, a manifest pinning version, revision,
   per-module exported symbols and per-file digests, and the developer guide.
   Nothing is published, signed or qualified here: the SDK is the repository's
   development base packaged for reuse, and the manifest says so. */
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync,statSync,existsSync} from 'node:fs';
import {join,resolve,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const sha256=data=>createHash('sha256').update(data).digest('hex');

function relativeImports(text){
 const out=[];
 for(const m of text.matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+['"]([^'"]+)['"]/g))out.push(m[1]);
 for(const m of text.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g))out.push(m[1]);
 return out;
}

function layerFiles(boundaries,layerName,root){
 const layer=boundaries.layers.find(l=>l.id===layerName);
 if(!layer)throw new Error(`Unknown layer ${layerName}`);
 const out=[];
 for(const pattern of layer.files??[]){
  const star=pattern.indexOf('*');
  if(star<0){out.push(join(root,pattern));continue}
  const dir=join(root,pattern.slice(0,star));
  const suffix=pattern.slice(star+1);
  let entries=[];
  try{entries=readdirSync(dir,{withFileTypes:true})}catch{continue}
  for(const e of entries)if(e.isFile()&&e.name.endsWith(suffix))out.push(join(dir,e.name));
 }
 return out;
}

export async function buildSdk({root=ROOT,out}={}){
 const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
 const boundaries=JSON.parse(readFileSync(join(root,'architecture','boundaries.json'),'utf8'));
 const revision=spawnSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'});
 if(revision.status!==0)throw new Error('git revision unavailable');
 const rev=revision.stdout.trim();

 const publicSeeds=[
  ...layerFiles(boundaries,'core',root),
  ...layerFiles(boundaries,'contracts',root),
  ...layerFiles(boundaries,'domain',root),
  join(root,'cli','main.mjs'),
 ].filter(p=>{try{return statSync(p).isFile()}catch{return false}});

 // Transitive closure over relative imports only; bare specifiers are
 // recorded, never resolved (node built-ins are declared by the layers).
 const included=new Map();
 const bare=new Set();
 const queue=[...publicSeeds];
 while(queue.length){
  const file=queue.pop();
  if(included.has(file))continue;
  const text=readFileSync(file,'utf8');
  included.set(file,text);
  for(const spec of relativeImports(text)){
   if(spec.startsWith('.')){
    const target=resolve(dirname(file),spec);
    if(!target.startsWith(root))throw new Error(`Import escapes the repository: ${spec} from ${relative(root,file)}`);
    queue.push(target);
   }else bare.add(spec);
  }
 }

 const publicModules=[];
 for(const seed of publicSeeds.sort()){
  const mod=await import(pathToFileURL(seed).href);
  publicModules.push({path:relative(root,seed).replaceAll('\\','/'),exports:Object.keys(mod).sort()});
 }

 // Committed output must be a replacement, not an accumulation. Without the
 // prune, a module that leaves the public closure keeps its stale mirror in
 // sdk/ forever and every manifest digest still matches, because the manifest
 // only lists what this build emitted. That is precisely how
 // sdk/lab/w3-interop-fmi.mjs survived as a capability-lying phantom after
 // lab/w3-interop-fmi.mjs moved on; tests/de-sdk-surface.test.mjs now rejects
 // any sdk/ file the generator does not emit.
 const packageDir=resolve(out);
 if(packageDir===ROOT||packageDir===dirname(ROOT))throw new Error(`Refusing to prune ${packageDir}`);
 rmSync(packageDir,{recursive:true,force:true});
 mkdirSync(packageDir,{recursive:true});
 const files=[];
 for(const [file,text] of [...included].sort()){
  const rel=relative(root,file).replaceAll('\\','/');
  const dest=join(packageDir,rel);
  mkdirSync(dirname(dest),{recursive:true});
  writeFileSync(dest,text);
  files.push({path:rel,sha256:sha256(text)});
 }
 // The developer guide lives in docs/ and links to its sibling documents;
   // those links are valid there but break once the guide is copied to the
   // package root, so rebare them onto ../docs/ for the packaged copy.
   const guidePath=join(root,'docs','developer-guide.md');
   let guide=readFileSync(guidePath,'utf8');
   guide=guide.replace(/\]\((?!https?:\/\/|\.\.\/|mailto:)([^)\s]+?\.md)(?:#[^)]*)?\)/g,(whole,target)=>{
    if(existsSync(join(packageDir,target)))return whole;
    if(!existsSync(join(root,'docs',target)))return whole;
    return `](../docs/${target})`;
   });
   writeFileSync(join(packageDir,'DEVELOPER-GUIDE.md'),guide);
 const manifest={
  schema:1,product:'zarc-studio-sdk',version:pkg.version,revision:rev,
  generated:new Date().toISOString().slice(0,10),
  runtime:`node ${pkg.engines?.node??'>=20'}`,
  publicModules,
  internalFiles:files.filter(f=>!publicModules.some(p=>p.path===f.path)).map(f=>f.path),
  fileDigests:files,
  bareSpecifiers:[...bare].sort(),
  guarantees:[
   'Every public module listed here exports at least the symbols recorded in this manifest.',
   'Internal imports resolve inside the package; no repository file outside the listed paths is required.',
   'The API surface is the exported-symbol set per module; renames or removals are surface changes.',
  ],
  honestNote:'Not a released or signed product. No product has been released; this packages the current development base at the recorded revision.',
 };
 writeFileSync(join(packageDir,'sdk-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 return {out,version:manifest.version,revision:rev,publicModules:publicModules.length,internalFiles:manifest.internalFiles.length,bareSpecifiers:manifest.bareSpecifiers};
}

async function main(){
 const index=process.argv.indexOf('--out');
 const out=index>=0&&process.argv[index+1]?resolve(process.argv[index+1]):join(ROOT,'sdk');
 const summary=await buildSdk({out});
 process.stdout.write(JSON.stringify(summary,null,2)+'\n');
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-sdk-package.mjs'))main().catch(error=>{process.stderr.write(String(error?.message??error)+'\n');process.exitCode=1;});