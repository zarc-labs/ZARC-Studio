/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S50-02: packaged versioned SDK distribution. Builds a deterministic SDK
   directory from the tracked tree: every public module (core/, contracts/,
   the CLI entry and the domain-layer lab modules) plus the transitive
   relative-import closure it needs, a manifest pinning version, revision,
   per-module exported symbols and per-file digests, and the developer guide.
   Nothing is published, signed or qualified here: the SDK is the repository's
   development base packaged for reuse, and the manifest says so.

   DETERMINISM: sdk-manifest.json is package CONTENT and is the file every
   consumer reads its digests from, so it must be a pure function of the input
   tree. That excludes any run clock: `generated` is the commit date of the
   pinned revision (`git show -s --format=%cI <rev>`, the revision's own
   timezone, never the host's), so the same revision rebuilds byte-for-byte on
   any day. The build instant is still recorded for the audit trail, but only
   where it is not digest-pinned: in the JSON summary this tool prints to
   stdout, which CI captures in its job log and which the commit message of the
   regeneration PR quotes. tests/de-sdk-surface.test.mjs forbids any extra file
   inside the package directory, so no sidecar is written into the package. */
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync,statSync,existsSync} from 'node:fs';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';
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
 // The manifest date is derived from the pinned revision, never from the clock.
 // %cI is the commit date in strict ISO 8601 with the COMMITTER's own offset, so
 // it does not move with the timezone or the wall clock of the build host.
 const commitDate=spawnSync('git',['-C',root,'show','-s','--format=%cI',rev],{encoding:'utf8'});
 if(commitDate.status!==0)throw new Error(`git commit date unavailable for ${rev}`);
 const generated=(commitDate.stdout??'').trim().slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(generated))throw new Error(`git commit date for ${rev} is not an ISO calendar date: ${commitDate.stdout}`);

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
 // The developer guide lives in docs/ and links to its sibling documents. The
   // packaged copy is written at the package ROOT and the package ships no
   // docs/ tree, so no relative prefix can make those targets resolve inside
   // the package: rebasing them onto ../docs/ (as this generator used to) aimed
   // every one of them outside the shipped SDK, which is 12 dead links in
   // sdk/DEVELOPER-GUIDE.md (issue #468). Links whose target ships inside the
   // package are left untouched. Any other link is de-linked and named by its
   // path in the source repository, and the packaged copy states that those
   // documents live there. tests/de-sdk-surface.test.mjs rejects any relative
   // link in the packaged guide that does not resolve inside sdk/.
   const guidePath=join(root,'docs','developer-guide.md');
   let guide=readFileSync(guidePath,'utf8');
   // A target counts as shipped only when it resolves INSIDE the package.
   // existsSync alone is not enough: ../CONTRIBUTING.md resolves to a real file
   // in a working tree and to nothing at all in a downloaded package.
   const shippedInPackage=target=>{
    const abs=resolve(packageDir,target);
    const rel=relative(packageDir,abs);
    if(rel===''||rel.startsWith('..')||isAbsolute(rel))return false;
    return existsSync(abs);
   };
   const unshipped=[];
   guide=guide.replace(/\[([^\]\n]*)\]\(([^)\s]+?\.md)(?:#[^)\s]*)?\)/g,(whole,label,target)=>{
    if(/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(target))return whole; // absolute URL or mailto:
    if(shippedInPackage(target))return whole; // the target ships in this package
    const repoPath=relative(root,resolve(dirname(guidePath),target)).replaceAll('\\','/');
    if(!existsSync(join(root,repoPath)))return whole; // already broken upstream; leave it visible
    unshipped.push(repoPath);
    return `${label} (\`${repoPath}\`)`;
   });
   if(unshipped.length)guide+=`\n\n## Repository documents not shipped in this package\n\n`+
    `This guide is generated from \`docs/developer-guide.md\` in the ZARC-Studio repository. `+
    `The ${unshipped.length} document references rewritten above (${unshipped.map(p=>`\`${p}\``).join(', ')}) `+
    `are not part of this SDK package. They are named by their path in that repository, which holds the canonical copy.\n`;
   writeFileSync(join(packageDir,'DEVELOPER-GUIDE.md'),guide);
 const manifest={
  schema:1,product:'zarc-studio-sdk',version:pkg.version,revision:rev,
  // `generated` is a property of the pinned revision, not of this run: see the
  // determinism note in the file header. The build instant is reported on
  // stdout only, because package content is digest-audited.
  generated,
  generatedFrom:`commit date of revision ${rev}; reproducible, not a build timestamp`,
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
  honestNote:`Packaged SDK of ZARC Studio ${pkg.version}. This package is not signed, not independently reviewed and not qualified; it makes no conformity or certification claim, and it packages the tracked source base at the recorded revision.`,
 };
 writeFileSync(join(packageDir,'sdk-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 return {out,version:manifest.version,revision:rev,generated:manifest.generated,
  // Audit trail for THIS run, deliberately outside the package bytes: CI keeps
  // it in the job log and the regeneration commit message quotes it.
  buildInstant:new Date().toISOString(),
  publicModules:publicModules.length,internalFiles:manifest.internalFiles.length,bareSpecifiers:manifest.bareSpecifiers};
}

async function main(){
 const index=process.argv.indexOf('--out');
 const out=index>=0&&process.argv[index+1]?resolve(process.argv[index+1]):join(ROOT,'sdk');
 const summary=await buildSdk({out});
 process.stdout.write(JSON.stringify(summary,null,2)+'\n');
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-sdk-package.mjs'))main().catch(error=>{process.stderr.write(String(error?.message??error)+'\n');process.exitCode=1;});