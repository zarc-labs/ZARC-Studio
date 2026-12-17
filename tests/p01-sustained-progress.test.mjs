// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSoakProgress} from '../desktop/ipc.mjs';
import {configuredProfiles,configuredRuntimeScope} from '../desktop/main.mjs';
const pin='b'.repeat(64),value=n=>({schema:'zarc.p01-soak-progress/1',project_input_sha256:pin,requested_grants:3600,observed_grants:n,acceptance:'NOT RUN'});
test('sustained progress is bounded and not a sealed recording',()=>{
 const first=projectSoakProgress(value(1),pin),last=projectSoakProgress(value(3600),pin,first);
 assert.equal(last.observedGrants,3600);assert.equal(last.acceptance,'NOT RUN');
 assert.throws(()=>projectSoakProgress(value(0),pin));
 assert.throws(()=>projectSoakProgress(value(3601),pin));
 assert.throws(()=>projectSoakProgress(value(1),pin,last));
 assert.throws(()=>projectSoakProgress(value(1),'c'.repeat(64)));
});
test('dedicated sustained profile binds exact project pin',()=>{
 const p=configuredProfiles({profile:['p01-sustained'],'p01-project':'/trusted/plan.json','p01-project-sha256':pin});
 assert.equal(p[0].options.p01ProjectSha256,pin);
 assert.equal(configuredRuntimeScope(p,()=> 'test').projectId,'p01-'+pin);
});
