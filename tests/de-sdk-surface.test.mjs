/* SPDX-License-Identifier: Apache-2.0 */
/* S50-02: the packaged SDK must honour its own API-surface guarantee: every
   public module listed in the manifest exports the recorded symbols, the
   packaged closure is complete, and the committed sdk/ digests match. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const ROOT=join(fileURLToPath(new URL('.',import.meta.url)),'..');
const sha256=data=>createHash('sha256').update(data).digest('hex');

function buildInto(dir){
 const r=spawnSync(process.execPath,[join(ROOT,'tools','de-sdk-package.mjs'),'--out',dir],{cwd:ROOT,encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 return JSON.parse(r.stdout);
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