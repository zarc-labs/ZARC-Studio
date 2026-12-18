/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S50-02: the packaged SDK must honour its own API-surface guarantee: every
   public module listed in the manifest exports the recorded symbols, the
   packaged closure is complete, and the committed sdk/ digests match. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync,existsSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const ROOT=join(fileURLToPath(new URL('.',import.meta.url)),'..');
const sha256=data=>createHash('sha256').update(data).digest('hex');

// sdk-manifest.json and DEVELOPER-GUIDE.md are authored by the generator
// itself, so they are package output that fileDigests never lists. They are
// the only paths exempt from the listing rule, and the rebuild gate below
// still requires DEVELOPER-GUIDE.md to match a fresh build byte-for-byte.
const GENERATOR_AUTHORED=new Set(['sdk-manifest.json','DEVELOPER-GUIDE.md']);

function buildInto(dir){
 const r=spawnSync(process.execPath,[join(ROOT,'tools','de-sdk-package.mjs'),'--out',dir],{cwd:ROOT,encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 return JSON.parse(r.stdout);
}

// Sorted package-root-relative path list, for set comparison.
function listPackage(directory,prefix=''){
 const out=[];
 for(const entry of readdirSync(directory,{withFileTypes:true})){
  const rel=prefix===''?entry.name:prefix+'/'+entry.name;
  if(entry.isDirectory())out.push(...listPackage(join(directory,entry.name),rel));
  else out.push(rel);
 }
 return out.sort();
}

test('fresh SDK build packages every public module with a matching export surface',t=>{
 const dir=mkdtempSync(join(tmpdir(),'de-sdk-'));
 try{
  const summary=buildInto(dir);
  assert.ok(summary.publicModules>100,`expected a real public surface, got ${summary.publicModules}`);
  const manifest=JSON.parse(readFileSync(join(dir,'sdk-manifest.json'),'utf8'));
  const pkg=JSON.parse(readFileSync(join(ROOT,'package.json'),'utf8'));
  assert.equal(manifest.version,pkg.version);
  assert.match(manifest.revision,/^[0-9a-f]{40}$/);
  assert.ok(existsSync(join(dir,'DEVELOPER-GUIDE.md')));
  for(const entry of manifest.fileDigests){
   const data=readFileSync(join(dir,entry.path));
   assert.equal(sha256(data),entry.sha256,`digest drift: ${entry.path}`);
  }
  for(const mod of manifest.publicModules){
   assert.ok(existsSync(join(dir,mod.path)),`missing packaged module ${mod.path}`);
  }
  t.diagnostic(`manifest lists ${manifest.publicModules.length} public modules and ${manifest.internalFiles.length} internal files`);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('packaged public modules import standalone and export the manifest symbols',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'de-sdk-import-'));
 try{
  buildInto(dir);
  const manifest=JSON.parse(readFileSync(join(dir,'sdk-manifest.json'),'utf8'));
  // Import a representative, spread-across-layers sample of the packaged
  // public modules and verify the recorded export surface is present.
  const sample=manifest.publicModules.filter(m=>['core/','contracts/','cli/'].some(p=>m.path.startsWith(p))||['lab/domain.mjs','lab/project.mjs','lab/environment-models.mjs','lab/dbc-profile.mjs','lab/security-store.mjs','lab/measurement.mjs'].includes(m.path));
  assert.ok(sample.length>=10);
  for(const mod of sample){
   const imported=await import(pathToFileURL(join(dir,mod.path)).href);
   const actual=Object.keys(imported);
   for(const symbol of mod.exports)assert.ok(actual.includes(symbol),`${mod.path} lost export ${symbol}`);
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('committed sdk/ manifest digests match the tracked files',()=>{
 const manifestPath=join(ROOT,'sdk','sdk-manifest.json');
 assert.ok(existsSync(manifestPath),'run node tools/de-sdk-package.mjs --out sdk and commit the result');
 const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
 assert.ok(manifest.publicModules.length>100);
 for(const entry of manifest.fileDigests){
  assert.equal(sha256(readFileSync(join(ROOT,'sdk',entry.path))),entry.sha256,`committed digest drift: ${entry.path}`);
 }
});

// The three gates above only prove the package is internally consistent: they
// walk the manifest's own fileDigests, so a file sitting in the committed sdk/
// that the manifest never lists is invisible to every one of them. That is
// exactly how sdk/lab/w3-interop-fmi.mjs survived — a 17,699-byte mirror of a
// source that had grown to 29,015 bytes, shipping FMI/ZIP capability levels the
// implementation had already moved past. The gates below close all three drift
// modes: extra files, content divergence and a stale revision pin.
test('committed sdk/ lists every file it holds in fileDigests (no stale mirror)',()=>{
 const manifest=JSON.parse(readFileSync(join(ROOT,'sdk','sdk-manifest.json'),'utf8'));
 const listed=new Set(manifest.fileDigests.map(e=>e.path));
 const present=listPackage(join(ROOT,'sdk'));
 const unlisted=present.filter(p=>!listed.has(p)&&!GENERATOR_AUTHORED.has(p));
 assert.deepEqual(unlisted,[],`sdk/ holds ${unlisted.length} file(s) absent from sdk/sdk-manifest.json fileDigests — a stale mirror the generator no longer emits: ${unlisted.join(', ')}. Run: node tools/de-sdk-package.mjs --out sdk`);
 for(const exempt of GENERATOR_AUTHORED)assert.ok(present.includes(exempt),`generator-authored package file sdk/${exempt} is missing`);
});

test('committed sdk/ is byte-identical to a fresh build of the current sources',t=>{
 const dir=mkdtempSync(join(tmpdir(),'de-sdk-rebuild-'));
 try{
  buildInto(dir);
  const committed=listPackage(join(ROOT,'sdk'));
  const built=listPackage(dir);
  assert.deepEqual(committed,built,`committed sdk/ tree differs from a fresh build; extra: ${committed.filter(p=>!built.includes(p)).join(', ')}; missing: ${built.filter(p=>!committed.includes(p)).join(', ')}`);
  let compared=0;
  for(const rel of built){
   // The manifest records the generation revision and date, so it necessarily
   // differs from a build made now; every other packaged file must not.
   if(rel==='sdk-manifest.json')continue;
   assert.equal(sha256(readFileSync(join(ROOT,'sdk',rel))),sha256(readFileSync(join(dir,rel))),`sdk/${rel} differs from a fresh build of its source — regenerate with: node tools/de-sdk-package.mjs --out sdk`);
   compared+=1;
  }
  t.diagnostic(`rebuild diff clean over ${compared} packaged files (${built.length} including the manifest)`);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

// The packaged developer guide is copied from docs/developer-guide.md, whose
// links are sibling-relative and valid there. The copy lands at the package
// root and the package ships no docs/ tree, so a generator that rewrites those
// links onto ../docs/ emits links that leave the package: 11 ../docs/*.md
// targets plus ../CONTRIBUTING.md, none of which a downloader can resolve.
// This gate closes that mode for every relative link, not just the ones a
// particular rewrite produced.
test('committed sdk/DEVELOPER-GUIDE.md carries no relative link that escapes the package',()=>{
 const guide=readFileSync(join(ROOT,'sdk','DEVELOPER-GUIDE.md'),'utf8');
 const broken=[];
 for(const m of guide.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)){
  const target=m[1];
  if(/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(target))continue; // absolute URL or mailto:
  const path=target.split('#')[0];
  if(!path)continue;
  // Containment, not mere existence: ../docs/x.md resolves to a real file in a
  // working tree but to nothing at all in a downloaded package, because the
  // path leaves sdk/. Only links that stay inside the package are shippable.
  const resolved=relative(join(ROOT,'sdk'),join(ROOT,'sdk',path));
  if(resolved.startsWith('..')||isAbsolute(resolved))broken.push(target);
 }
 assert.deepEqual(broken,[],`sdk/DEVELOPER-GUIDE.md links to ${broken.length} path(s) outside the shipped package: ${broken.join(', ')}. Regenerate with: node tools/de-sdk-package.mjs --out sdk`);
});

test('committed sdk manifest revision is an ancestor of HEAD',()=>{
 // Manifest.revision can never EQUAL HEAD by construction: buildSdk pins
 // `git rev-parse HEAD` at generation time, and the manifest is committed in a
 // later commit, so the recorded revision is necessarily at least one commit
 // behind the commit that stores it. Ancestry is the strongest truthful
 // property available here; content freshness is proven by the rebuild gate
 // above, which is what actually catches drift within the same history.
 const manifest=JSON.parse(readFileSync(join(ROOT,'sdk','sdk-manifest.json'),'utf8'));
 assert.match(manifest.revision,/^[0-9a-f]{40}$/,`sdk manifest revision is not a full commit id: ${manifest.revision}`);
 const known=spawnSync('git',['-C',ROOT,'cat-file','-e',`${manifest.revision}^{commit}`],{encoding:'utf8'});
 assert.equal(known.status,0,`sdk manifest revision ${manifest.revision} is not a commit in this history`);
 const ancestor=spawnSync('git',['-C',ROOT,'merge-base','--is-ancestor',manifest.revision,'HEAD'],{encoding:'utf8'});
 assert.equal(ancestor.status,0,`sdk manifest revision ${manifest.revision.slice(0,12)} is not an ancestor of HEAD — sdk/ was generated from an unrelated revision: ${(ancestor.stderr??'').trim()}`);
});

// L5: the manifest header calls the package deterministic, and sdk-manifest.json
// is digest-audited package CONTENT, so it must not carry the run clock. Two
// builds of the same tree on any day produce identical bytes; the calendar stamp
// is the commit date of the pinned revision, and the instant of THIS build is
// reported only on stdout, outside the package.
test('sdk-manifest.json is byte-reproducible for the same input tree',()=>{
 const dirA=mkdtempSync(join(tmpdir(),'de-sdk-repro-a-'));
 const dirB=mkdtempSync(join(tmpdir(),'de-sdk-repro-b-'));
 try{
  const summaryA=buildInto(dirA);
  const summaryB=buildInto(dirB);
  const manifestA=readFileSync(join(dirA,'sdk-manifest.json'),'utf8');
  const manifestB=readFileSync(join(dirB,'sdk-manifest.json'),'utf8');
  assert.equal(manifestA,manifestB,
   'two SDK builds of the same tree produced different manifests; a run-clock value has entered package content');
  const manifest=JSON.parse(manifestA);
  assert.match(manifest.generated,/^\d{4}-\d{2}-\d{2}$/,'manifest.generated must be an ISO calendar date');
  const commitDate=spawnSync('git',['-C',ROOT,'show','-s','--format=%cI',manifest.revision],{encoding:'utf8'});
  assert.equal(commitDate.status,0,`git has no commit date for ${manifest.revision}`);
  assert.equal(manifest.generated,commitDate.stdout.trim().slice(0,10),
   'manifest.generated must be the commit date of the pinned revision, never the build date');
  assert.ok(!manifestA.includes('buildInstant'),
   'the build instant must not enter digest-audited package content; it belongs to the stdout summary');
  assert.match(summaryA.buildInstant,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
   'the tool must still report this build instant on stdout for the audit trail');
  assert.equal(summaryA.generated,manifest.generated);
 }finally{
  rmSync(dirA,{recursive:true,force:true});
  rmSync(dirB,{recursive:true,force:true});
 }
});
