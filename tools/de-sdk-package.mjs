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
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync,statSync,existsSync,mkdtempSync} from 'node:fs';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const sha256=data=>createHash('sha256').update(data).digest('hex');
const gitText=(root,argv)=>{
 const run=spawnSync('git',['-C',root,...argv],{encoding:'utf8'});
 return run.status===0?run.stdout:null;
};

// The manifest fields that name the revision being packaged rather than describing the
// mirrored source. `revision` is whatever HEAD is at generation time, `generated` is that
// revision's commit date and `generatedFrom` quotes both, so all three move on every commit
// even when no mirrored file changed. Measured at 2da64103: a clean tree regenerates a
// manifest whose ONLY differences from the committed one are these two pointer lines.
// A content gate that compared them would therefore be red on every commit after the last
// regeneration, which is not a drift signal and would only train people to ignore the gate.
// checkSdk normalizes exactly these three fields and nothing else, and reports them so the
// pointer state stays visible; it does not claim the mirror is up to date with HEAD.
export const REVISION_POINTER_FIELDS=Object.freeze(['revision','generated','generatedFrom']);

function listFiles(dir,prefix=''){
 const out=new Map();
 for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1)){
  const rel=prefix?prefix+'/'+entry.name:entry.name;
  if(entry.isDirectory())for(const [k,v] of listFiles(join(dir,entry.name),rel))out.set(k,v);
  else out.set(rel,readFileSync(join(dir,entry.name)));
 }
 return out;
}

const normalizeManifest=bytes=>{
 const manifest=JSON.parse(bytes.toString('utf8'));
 for(const field of REVISION_POINTER_FIELDS)delete manifest[field];
 return JSON.stringify(manifest,null,2)+'\n';
};

/* Prove the committed mirror against a rebuild, without writing to it.
   The rebuild goes to a fresh temporary directory OUTSIDE the repository; both trees are then
   compared file-for-file, and the manifest is compared with its revision pointers normalized
   (see REVISION_POINTER_FIELDS). Any file present on one side only is drift: that is how a
   module that left the public closure would otherwise survive as a stale mirror, which is the
   failure the prune in buildSdk exists to prevent. Nothing here mutates the repository: the
   temporary tree is removed and the committed bytes are only ever read. */
export async function checkSdk({root=ROOT,committed=join(ROOT,'sdk')}={}){
 const target=resolve(committed);
 if(!existsSync(join(target,'sdk-manifest.json')))throw new Error('No committed sdk manifest at '+target);
 const committedManifest=JSON.parse(readFileSync(join(target,'sdk-manifest.json'),'utf8'));
 // Identity guard. The comparison below is a union over file paths, so pointing --check at a
 // directory that is not an SDK mirror would "pass" by finding zero shared files to disagree on.
 // The mirror's own product tag is the cheapest claim that it is the surface this tool publishes.
 if(committedManifest.product!=='zarc-studio-sdk'||committedManifest.schema!==1){
  throw new Error('Not an SDK mirror manifest (schema 1 / product zarc-studio-sdk): '+join(target,'sdk-manifest.json'));
 }
 if(!/^[0-9a-f]{40}$/.test(committedManifest.revision??'')){
  return {ok:false,diff:['sdk-manifest.json revision is not a 40-hex commit id: '+String(committedManifest.revision).slice(0,12)],
   revision:committedManifest.revision,pointerFields:[],files:0,temporary:'not created'};
 }
 const scratch=mkdtempSync(join(tmpdir(),'zarc-sdk-check-'));
 const escaped=relative(resolve(root),resolve(scratch));
 if(!escaped.startsWith('..')&&!isAbsolute(escaped))throw new Error('Refusing to rebuild the SDK mirror inside the repository');
 const staging=join(scratch,'sdk');
 try{
  await buildSdk({root,out:staging,revision:committedManifest.revision,
   // The pointer date is normalized away below; supplying it keeps a content check working on
   // a tree that is not a git checkout (a source export) without inventing a clock value.
   commitDate:(committedManifest.generated??'')+'T00:00:00+00:00'});
  const before=listFiles(target),after=listFiles(staging);
  const diff=[];
  for(const path of [...new Set([...before.keys(),...after.keys()])].sort()){
   if(!after.has(path)){diff.push('missing from the rebuild (stale mirror file): sdk/'+path);continue}
   if(!before.has(path)){diff.push('not in the committed mirror (regeneration owed): sdk/'+path);continue}
   if(!Buffer.compare(before.get(path),after.get(path)))continue;
   if(path==='sdk-manifest.json'){
    if(normalizeManifest(before.get(path))!==normalizeManifest(after.get(path))){
     diff.push('sdk/sdk-manifest.json content differs beyond its revision pointers');continue;
    }
    // Only the revision pointers moved: the mirror content corresponds to the tree. Reported
    // as state, never as drift; see REVISION_POINTER_FIELDS.
    continue;
   }
   diff.push('sdk/'+path+' differs byte-for-byte');
  }
  const kept=diff.filter(Boolean);
  return {ok:kept.length===0,diff:kept,revision:committedManifest.revision,
   pointerFields:REVISION_POINTER_FIELDS.map(field=>field+'='+String(committedManifest[field])),
   files:before.size,temporary:'removed'};
 }finally{rmSync(scratch,{recursive:true,force:true})}
}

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

export async function buildSdk({root=ROOT,out,revision,commitDate}={}){
 const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
 const boundaries=JSON.parse(readFileSync(join(root,'architecture','boundaries.json'),'utf8'));
 // The revision and its commit date may be supplied by a caller that is proving the
 // package CONTENT of an existing mirror (see checkSdk) rather than stamping a fresh one;
 // a content check runs on trees that are not git checkouts at all, so git is consulted
 // only when the caller did not name the revision. Write mode passes neither, so the
 // bytes an `--out` caller receives are exactly what this tool always produced.
 const rev=(revision??gitText(root,['rev-parse','HEAD'])??'').trim();
 if(!rev)throw new Error('git revision unavailable');
 // The manifest date is derived from the pinned revision, never from the clock.
 // %cI is the commit date in strict ISO 8601 with the COMMITTER's own offset, so
 // it does not move with the timezone or the wall clock of the build host.
 const dateText=(commitDate??gitText(root,['show','-s','--format=%cI',rev])??'').trim();
 if(!dateText)throw new Error(`git commit date unavailable for ${rev}`);
 const generated=dateText.slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(generated))throw new Error(`git commit date for ${rev} is not an ISO calendar date: ${dateText}`);

 /* A dirty tree must not be packaged into the repository. Every byte below is a
    WORKTREE read (`readFileSync(file)`), but the manifest stamps `revision` as a
    commit, and nothing else in the package records which state produced the
    bytes. Package an uncommitted tree and the committed `sdk/sdk-manifest.json`
    names a revision whose blobs are not the `fileDigests` it lists: the mirror
    ships bytes no commit has ever held, while asserting it is the base at HEAD.
    No later gate can see it — the surface tests read their digests from that same
    manifest, so a false pair is self-consistent and green.

    WHAT COUNTS AS DIRTY. The claim this guard defends is exactly "the shipped
    bytes are the bytes HEAD holds", so the paths that can falsify it are the paths
    this build READS: the transitive packaged closure plus the three configuration
    inputs below. Measured at `02b25bd89`, refusing on any working-tree difference
    at all made `node tools/de-generate-all.mjs` unrunnable twice in a row — its own
    successful first run stamps `sdk/sdk-manifest.json` and `docs/maturity-ladder.json`
    at HEAD, so the second run aborted at `sdk-mirror` and reported four legs "not
    run" for files that have no bearing on a packaged byte. The measurement is
    `git status` before the walk (so the state judged is the state the reads see);
    the decision is taken after the closure exists and still before the first write,
    so a refusal leaves the previous package byte-intact.

    `--untracked-files=all`, not `no`: `layerFiles` enumerates directories, so an
    untracked file under a public layer is packaged into the mirror too, and HEAD
    does not hold it either. Ignored paths stay out of the comparison (no
    `--ignored`), since they are neither tracked nor packaged. `core.quotepath=off`
    keeps a non-ASCII path readable enough to compare with the closure.

    SCOPE. This guards a destination INSIDE the repository, which is the only
    destination that can become a committed artifact. A rebuild written outside
    the tree is a comparison, not a publication, and it is the mechanism that
    detects dirt: `--check` rebuilds `sdk/` into a temporary directory precisely
    to disagree with the committed mirror when the sources move. Refusing there
    would blind the drift gate to the failure this guard prevents. */
 const packageDir=resolve(out);
 const destination=relative(resolve(root),packageDir);
 const insideRepository=destination!==''&&!destination.startsWith('..')&&!isAbsolute(destination);
 const dirtyPaths=[];
 if(insideRepository){
  const status=spawnSync('git',['-C',root,'-c','core.quotepath=off','status','--porcelain','--untracked-files=all'],{encoding:'utf8'});
  if(status.status!==0)throw new Error(`git status unavailable, so the tree the SDK package is built from cannot be proved clean: ${(status.stderr??'').trim()||'git status exited '+status.status}`);
  for(const entry of status.stdout.split('\n')){
   if(entry.trim()==='')continue;
   // Porcelain v1 is two status columns, a space, then the path; a rename carries
   // `old -> new` and the NEW name is the path a later read would resolve.
   const field=entry.slice(3).split(' -> ').pop().replace(/^"|"$/g,'');
   dirtyPaths.push(field.replaceAll('\\','/'));
  }
 }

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

 // The decision the header above scopes. A packaged path that differs from HEAD is
 // a false `revision`; a path this build never reads cannot falsify anything, so it
 // is reported below rather than refused. CONFIG_INPUTS are read by name above and
 // are therefore decisive even though they are outside the import closure.
 const CONFIG_INPUTS=['package.json','architecture/boundaries.json','docs/developer-guide.md'];
 const packaged=new Set([...included].map(([file])=>relative(root,file).replaceAll('\\','/')));
 const decisive=[...new Set(dirtyPaths.filter(path=>packaged.has(path)||CONFIG_INPUTS.includes(path)))];
 if(decisive.length){
  const named=decisive.slice(0,10);
  throw new Error('Refusing to package the SDK at '+destination.replaceAll('\\','/')
   +' from a dirty tree: '+decisive.length+' packaged path(s) differ from the revision this manifest pins ('+rev+'): '
   +named.join(', ')+(decisive.length>named.length?', and '+(decisive.length-named.length)+' more':'')
   +'. The package bytes are working-tree reads while sdk-manifest.json names a commit, so commit or revert them first; a rebuild for comparison goes outside the repository (see --check).');
 }
 // Named in the run summary so the waiver is visible instead of inferred.
 const unpackagedDirty=[...new Set(dirtyPaths)].filter(path=>!packaged.has(path));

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
  // Working-tree differences this build saw and did not read. Reported so a run
  // that proceeds past a dirty tree still says which dirt it ignored; an empty
  // array is the ordinary case for a clean checkout.
  unpackagedDirtyPaths:unpackagedDirty,
  publicModules:publicModules.length,internalFiles:manifest.internalFiles.length,bareSpecifiers:manifest.bareSpecifiers};
}

async function main(){
 const index=process.argv.indexOf('--out');
 const out=index>=0&&process.argv[index+1]?resolve(process.argv[index+1]):join(ROOT,'sdk');
 if(process.argv.includes('--check')){
  // Check mode is read-only: it rebuilds into a temporary directory and compares. It never
  // takes --out as a write target, so an argument-ordering mistake cannot publish anything.
  const result=await checkSdk({committed:out});
  process.stdout.write(JSON.stringify({mode:'check',ok:result.ok,revision:result.revision,
   mirrorFiles:result.files,pointerFields:result.pointerFields,diff:result.diff},null,2)+'\n');
  if(!result.ok){
   process.stderr.write('sdk mirror drift: regenerate with `node tools/de-sdk-package.mjs`\n');
   process.exitCode=1;return;
  }
  process.stdout.write('sdk mirror content matches a rebuild from this tree\n');
  return;
 }
 const summary=await buildSdk({out});
 process.stdout.write(JSON.stringify(summary,null,2)+'\n');
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-sdk-package.mjs'))main().catch(error=>{process.stderr.write(String(error?.message??error)+'\n');process.exitCode=1;});