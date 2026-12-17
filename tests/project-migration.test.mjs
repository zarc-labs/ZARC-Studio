/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createProject,serializeProject,MAX_PROJECT_BYTES} from '../lab/project.mjs';
import {previewProjectMigration,applyProjectMigration} from '../tools/project-migration.mjs';
const sha=t=>createHash('sha256').update(t).digest('hex');
const legacyDocument=project=>{const legacy={...project};delete legacy.scene;delete legacy.environment;return legacy};
test('versioned migration admission preserves a valid v1 configuration and exact input identity',()=>{
 const project=createProject({name:'Migration fixture',kind:'EV',architecture:'zonal'});
 const text=JSON.stringify(project),result=previewProjectMigration(text,1);
 assert.deepEqual(result,previewProjectMigration(text,1));
 assert.equal(result.from,1);assert.equal(result.to,1);assert.deepEqual(result.steps,[]);
 assert.equal(result.status,'VALIDATED_SAME_VERSION');assert.deepEqual(result.configuration,project);
 assert.equal(result.sourceSha256,sha(text));assert.equal(result.candidateSha256,sha(serializeProject(project)));
 assert.equal(result.acceptance,'NOT RUN');
});
test('migration admission refuses invented versions, unsupported targets and malformed configurations',()=>{
 const project=createProject({name:'Migration fixture'});
 for(const value of [null,[],{...project,version:0},{...project,version:2},{...project,version:'1'},{...project,name:' '},{...project,ecus:[]},{...project,notes:'must not silently disappear'}]){
  assert.throws(()=>previewProjectMigration(JSON.stringify(value),1));
 }
 for(const target of [0,2,1.5,'1',NaN])assert.throws(()=>previewProjectMigration(JSON.stringify(project),target));
 assert.throws(()=>previewProjectMigration('{',1));
 assert.throws(()=>previewProjectMigration('x'.repeat(MAX_PROJECT_BYTES+1),1),/byte limit/);
});
test('the legacy nine-field configuration migrates deterministically through studio admission',()=>{
 const project=createProject({name:'Migration fixture',kind:'EV',architecture:'zonal'});
 const legacy=legacyDocument(project);
 assert.equal(Object.keys(legacy).length,9);
 const result=previewProjectMigration(JSON.stringify(legacy),1);
 assert.equal(result.status,'MIGRATION_PREVIEW');
 assert.deepEqual(result.steps,['materialize-scene-default','materialize-environment-default']);
 assert.equal(result.from,1);assert.equal(result.to,1);
 assert.deepEqual(result.configuration,project);
 assert.equal(result.sourceSha256,sha(JSON.stringify(legacy)));
 assert.equal(result.candidateSha256,sha(serializeProject(project)));
 assert.deepEqual(previewProjectMigration(JSON.stringify(legacy),1),result);
});
test('apply writes the canonical candidate, verifies its digest and refuses an existing output',()=>{
 const project=createProject({name:'Migration fixture',kind:'EV',architecture:'zonal'});
 const legacy=legacyDocument(project);
 const directory=mkdtempSync(join(tmpdir(),'prj-migration-'));
 try{
  const output=join(directory,'migrated.json');
  const result=applyProjectMigration(JSON.stringify(legacy),output,1);
  assert.equal(result.schema,'zarc-studio.project-migration-result/1');
  assert.equal(result.status,'MIGRATION_PREVIEW');
  assert.equal(result.verified,true);
  assert.equal(result.writtenSha256,result.candidateSha256);
  assert.equal(readFileSync(output,'utf8'),serializeProject(project));
  assert.throws(()=>applyProjectMigration(JSON.stringify(legacy),output,1),/refuse to overwrite/);
  const current=applyProjectMigration(JSON.stringify(project),join(directory,'current.json'),1);
  assert.equal(current.status,'VALIDATED_SAME_VERSION');
  assert.equal(current.writtenSha256,current.candidateSha256);
  assert.throws(()=>applyProjectMigration(JSON.stringify(legacy),null,1),/Explicit output path/);
 }finally{rmSync(directory,{recursive:true,force:true})}
});
test('the command line previews, applies and reports usage errors',()=>{
 const project=createProject({name:'Migration fixture',kind:'EV',architecture:'zonal'});
 const legacy=legacyDocument(project);
 const tool=fileURLToPath(new URL('../tools/project-migration.mjs',import.meta.url));
 const directory=mkdtempSync(join(tmpdir(),'prj-migration-cli-'));
 try{
  const input=join(directory,'input.json');
  writeFileSync(input,JSON.stringify(legacy));
  const preview=spawnSync(process.execPath,[tool,input,'1'],{encoding:'utf8'});
  assert.equal(preview.status,0);
  const parsed=JSON.parse(preview.stdout);
  assert.equal(parsed.status,'MIGRATION_PREVIEW');
  assert.deepEqual(parsed.steps,['materialize-scene-default','materialize-environment-default']);
  const output=join(directory,'migrated.json');
  const applied=spawnSync(process.execPath,[tool,input,'1','--apply',output],{encoding:'utf8'});
  assert.equal(applied.status,0);
  assert.equal(JSON.parse(applied.stdout).verified,true);
  assert.equal(readFileSync(output,'utf8'),serializeProject(project));
  const usage=spawnSync(process.execPath,[tool],{encoding:'utf8'});
  assert.equal(usage.status,1);
  assert.match(usage.stderr,/Usage: node tools\/project-migration\.mjs/);
 }finally{rmSync(directory,{recursive:true,force:true})}
});
