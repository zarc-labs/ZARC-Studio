/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createProject,serializeProject} from '../lab/project.mjs';
import {createProjectSharingPackage,inspectProjectSharingPackage,MAX_SHARING_BYTES} from '../tools/project-sharing-package.mjs';
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const fixture=()=>serializeProject(createProject({name:'Sharing example'}));
test('PRJ-022 shares only canonical admitted configuration with independently supplied digest',()=>{
 const source=fixture(),text=createProjectSharingPackage(source),e=JSON.parse(text);
 assert.equal(text,createProjectSharingPackage(source));
 assert.equal(e.projectSha256,hash(source));
 const report=inspectProjectSharingPackage(text,hash(source));
 assert.deepEqual(report.configuration,JSON.parse(source));
 assert.equal(report.sourceAuthentication,'NOT VERIFIED');assert.equal(report.acceptance,'NOT RUN');
 assert.deepEqual(report,inspectProjectSharingPackage(text,hash(source)));
});
test('PRJ-022 refuses mismatches, additional members, invalid project scope and oversized input',()=>{
 const source=fixture(),e=JSON.parse(createProjectSharingPackage(source)),d=hash(source);
 for(const v of [{...e,extra:true},{...e,scope:'ALL_FILES'},{...e,projectText:source+' '}])assert.throws(()=>inspectProjectSharingPackage(JSON.stringify(v),d),/Project sharing package/);
 assert.throws(()=>inspectProjectSharingPackage(JSON.stringify(e),'b'.repeat(64)),/digest mismatch/);
 assert.throws(()=>inspectProjectSharingPackage(JSON.stringify(e),'bad'),/expected project digest/);
 const noncanonical=source+' ';
 assert.throws(()=>inspectProjectSharingPackage(JSON.stringify({...e,projectText:noncanonical,projectSha256:hash(noncanonical)}),hash(noncanonical)),/Noncanonical/);
 assert.throws(()=>inspectProjectSharingPackage(' '.repeat(MAX_SHARING_BYTES+1),d),/oversized/);
 assert.throws(()=>createProjectSharingPackage('{}'));
});
