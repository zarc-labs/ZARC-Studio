/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectContextIdentity,sameProjectContext,classifyBuildProjectBinding,BUILD_PROJECT_BINDINGS} from '../core/project-context.mjs';
const context={workspaceSha256:'a'.repeat(64),projectSha256:'b'.repeat(64),projectIndex:0,name:'Stored',architecture:'zonal',kind:'EV',sourceRevision:'c'.repeat(40)};
test('identity is detached, immutable and excludes unrelated fields',()=>{
 const raw={...context,acceptance:'NOT RUN',projectBuild:true};
 const value=projectContextIdentity(raw);
 assert.deepEqual(value,context);assert.ok(Object.isFrozen(value));
 raw.name='Changed';assert.equal(value.name,'Stored');
 assert.equal(classifyBuildProjectBinding(value,context),'MATCHED_STORED_REVISION');
});
test('every identity dimension participates in stale comparison',()=>{
 for(const [key,value] of Object.entries({workspaceSha256:'d'.repeat(64),projectSha256:'d'.repeat(64),projectIndex:1,name:'Another',architecture:'hybrid',kind:'ICE',sourceRevision:'e'.repeat(40)})){
  const changed={...context,[key]:value};assert.equal(sameProjectContext(context,changed),false,key);
  assert.equal(classifyBuildProjectBinding(context,changed),'STALE_STORED_REVISION',key);
 }
});
test('saved project identity admits the last slot and maximum name length only within bounds',()=>{
 const edge={...context,projectIndex:7,name:'x'.repeat(100)};
 assert.deepEqual(projectContextIdentity(edge),edge);
 assert.equal(classifyBuildProjectBinding(edge,context),'STALE_STORED_REVISION');
 for(const bad of [{...edge,projectIndex:8},{...edge,projectIndex:-1},{...edge,projectIndex:1.5},{...edge,name:''},{...edge,name:'x'.repeat(101)}]){
  assert.throws(()=>projectContextIdentity(bad),/Invalid saved project identity/);
  assert.equal(classifyBuildProjectBinding(edge,bad),'STORED_CONTEXT_UNAVAILABLE');
 }
});
test('unavailable current revision is not a match',()=>{
 for(const bad of [null,{},[],{...context,projectIndex:8},{...context,sourceRevision:'main'},{...context,projectSha256:123}]){
  assert.equal(classifyBuildProjectBinding(context,bad),'STORED_CONTEXT_UNAVAILABLE');
  assert.equal(classifyBuildProjectBinding(bad,context),'INVALID_BUILD_CONTEXT');
  assert.equal(sameProjectContext(bad,bad),false);
 }
 assert.equal(BUILD_PROJECT_BINDINGS.length,4);assert.ok(Object.isFrozen(BUILD_PROJECT_BINDINGS));
});
