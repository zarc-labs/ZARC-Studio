// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* SAF-WP-08 tool-confidence review exercise: the owned tools/tool_confidence.py
   runs against a synthetic assessment and the real owner direction, and every
   result must remain a declaration — never qualification or approval. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// Repo root from this module's URL, not the CWD (tests/ci-zarc-checkout-shared.test.mjs
// convention): the suite must pass when run from any working directory.
const repo=fileURLToPath(new URL('..',import.meta.url));
const python=process.platform==='win32'?'python':'python3';
const directionPath=join(repo,'docs/governance/cr-001-safety-qualification-direction.json');
const directionBytes=readFileSync(directionPath);
const directionSha=createHash('sha256').update(directionBytes).digest('hex');
const sha=v=>v.repeat(64);
const work=mkdtempSync(join(tmpdir(),'c13-tool-confidence-'));
const assessment=over=>({schema:'zarc-studio.tool-confidence-declarations/1',direction_sha256:directionSha,configuration_sha256:sha('b'),tools:[{id:'TOOL-CONF-1',name:'Synthetic analysis tool',version:'1.0.0',artifact_sha256:sha('c'),intended_use:'Offline review exercise only',possible_error:'Wrong declared digest',detection_method:'Byte comparison against the declared artifact',validation_plan:'Repeatable digest check in review',evidence_refs:['evidence/synthetic-1']}],...over});

function run(document){
 const file=join(work,'assessment.json');
 writeFileSync(file,JSON.stringify(document,null,2)+'\n');
 const result=spawnSync(python,[join(repo,'tools','tool_confidence.py'),file],{cwd:repo,encoding:'utf8'});
 return result;
}

test('a synthetic assessment produces a declaration-only confidence review',()=>{
 const result=run(assessment());
 assert.equal(result.status,0,result.stderr);
 const report=JSON.parse(result.stdout);
 assert.equal(report.schema,'zarc-studio.tool-confidence-review/1');
 assert.equal(report.work_product,'SAF-WP-08');
 assert.equal(report.direction_sha256,directionSha);
 assert.equal(report.configuration_sha256,sha('b'));
 assert.equal(report.tools.length,1);
 assert.equal(report.tools[0].evidence_refs.length,1);
 assert.equal(report.tools[0].evidence_status,'DECLARED_NOT_VERIFIED');
 assert.equal(report.tools[0].assessment_status,'INDEPENDENT REVIEW REQUIRED');
 assert.equal(report.execution,'NOT RUN');
 assert.equal(report.qualification,'NOT ASSESSED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.match(report.limitations,/declarations/);
});
test('missing evidence references are reported as missing, not implied',()=>{
 const result=run(assessment({tools:[{id:'TOOL-CONF-1',name:'Synthetic analysis tool',version:'1.0.0',artifact_sha256:sha('c'),intended_use:'Offline review exercise only',possible_error:'Wrong declared digest',detection_method:'Byte comparison',validation_plan:'Repeatable digest check',evidence_refs:[]}]}));
 assert.equal(result.status,0,result.stderr);
 const report=JSON.parse(result.stdout);
 assert.equal(report.tools[0].evidence_status,'MISSING');
});
test('stale identity, invalid declarations and duplicate evidence are refused',()=>{
 const stale=run(assessment({direction_sha256:sha('d')}));
 assert.equal(stale.status,1);
 assert.match(stale.stderr,/tool confidence/);
 const badId=run(assessment({tools:[{id:'tool-1',name:'x',version:'1',artifact_sha256:sha('c'),intended_use:'i',possible_error:'p',detection_method:'d',validation_plan:'v',evidence_refs:[]}]}));
 assert.equal(badId.status,1);
 assert.match(badId.stderr,/invalid or duplicate tool declaration/);
 const dupRefs=run(assessment({tools:[{id:'TOOL-CONF-1',name:'x',version:'1',artifact_sha256:sha('c'),intended_use:'i',possible_error:'p',detection_method:'d',validation_plan:'v',evidence_refs:['same','same']}]}));
 assert.equal(dupRefs.status,1);
 assert.match(dupRefs.stderr,/invalid evidence references/);
 const missing=run(assessment({schema:'other'}));
 assert.equal(missing.status,1);
 assert.match(missing.stderr,/invalid or stale assessment identity/);
});
test('the same assessment yields the same review report',()=>{
 const first=run(assessment()),second=run(assessment());
 assert.equal(first.status,0,first.stderr);
 assert.deepEqual(JSON.parse(first.stdout),JSON.parse(second.stdout));
});

test.after(()=>{rmSync(work,{recursive:true,force:true});});