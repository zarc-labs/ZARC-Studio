/* SPDX-License-Identifier: Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createProject,serializeProject,MAX_PROJECT_BYTES} from '../lab/project.mjs';
import {previewProjectMigration} from '../tools/project-migration.mjs';
const sha=t=>createHash('sha256').update(t).digest('hex');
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
