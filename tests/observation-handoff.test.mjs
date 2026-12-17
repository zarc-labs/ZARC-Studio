/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Suite for the issue-#473 observation-handoff record. The gate must fail
// closed on broken input (non-repository root, malformed pinned revision)
// and record exact identities on the real repository input.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

import {buildObservationHandoff,HANDOFF_SCHEMA,ZARC_REVISION_FILE,PINNED_OBSERVATION_FILES,HANDOFF_TARGET} from '../tools/observation-handoff.mjs';

const TOOL=resolve(fileURLToPath(new URL('../tools/observation-handoff.mjs',import.meta.url)));
const REPO_ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const sha256File=p=>createHash('sha256').update(readFileSync(p)).digest('hex');

function git(args,cwd){
 const run=spawnSync('git',['-C',cwd,...args],{encoding:'utf8'});
 assert.equal(run.status,0,'git '+args.join(' ')+' failed: '+run.stderr);
 return (run.stdout||'').trim();
}

test('the real repository input records exact revisions and digests',()=>{
 const handoff=buildObservationHandoff({repoRoot:REPO_ROOT});
 assert.equal(handoff.schema,HANDOFF_SCHEMA);
 assert.equal(handoff.studio.repository,'zarc-labs/ZARC-Studio');
 assert.match(handoff.studio.commit,/^[a-f0-9]{40}$/);
 assert.equal(handoff.studio.commit,git(['rev-parse','HEAD'],REPO_ROOT));
 assert.equal(handoff.studio.working_tree_dirty,
  git(['status','--porcelain'],REPO_ROOT).trim().length>0);
 assert.equal(handoff.zarc.repository,'zarc-labs/ZARC');
 assert.match(handoff.zarc.commit,/^[a-f0-9]{40}$/);
 assert.equal(handoff.zarc.commit,readFileSync(join(REPO_ROOT,ZARC_REVISION_FILE),'utf8').trim());
 assert.equal(handoff.zarc.pin_source,ZARC_REVISION_FILE);
 assert.equal(handoff.handoff_target.issue,1224);
 assert.equal(handoff.handoff_target.repository,'zarc-labs/ZARC');
 assert.ok(existsSync(join(REPO_ROOT,handoff.handoff_target.issue_title_source)));
 assert.equal(handoff.observations.length,PINNED_OBSERVATION_FILES.length);
 for(const observation of handoff.observations){
  assert.ok(PINNED_OBSERVATION_FILES.includes(observation.path));
  assert.equal(observation.sha256,sha256File(join(REPO_ROOT,observation.path)));
 }
 assert.equal(handoff.honesty.acceptance,'NOT RUN');
 assert.equal(handoff.honesty.qualificationAsserted,false);
 assert.equal(handoff.honesty.physical_deploy,false);
});

test('the record is deterministic: the same repository state reproduces the same bytes',()=>{
 const a=JSON.stringify(buildObservationHandoff({repoRoot:REPO_ROOT}),null,2);
 const b=JSON.stringify(buildObservationHandoff({repoRoot:REPO_ROOT}),null,2);
 assert.equal(a,b);
 assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(a),'no wall-clock content in the record');
});

test('the CLI fails closed on a non-repository root and records nothing',()=>{
 const directory=mkdtempSync(join(tmpdir(),'handoff-broken-'));
 try{
  const out=join(directory,'handoff.json');
  const run=spawnSync(process.execPath,[TOOL,'--out',out,'--repo-root',directory],{encoding:'utf8',timeout:60000});
  assert.equal(run.status,1);
  assert.match(run.stderr,/git repository root|rev-parse HEAD/);
  assert.equal(existsSync(out),false,'a refused handoff never leaves a placeholder record');
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('the CLI fails closed on a malformed pinned native-host revision',()=>{
 const directory=mkdtempSync(join(tmpdir(),'handoff-badrev-'));
 try{
  git(['init','-q'],directory);
  git(['-c','user.name=handoff-test','-c','user.email=handoff-test@example.invalid','commit','-q','--allow-empty','-m','seed'],directory);
  mkdirSync(join(directory,'runtime'),{recursive:true});
  writeFileSync(join(directory,ZARC_REVISION_FILE),'not-a-40-hex-revision\n','utf8');
  const out=join(directory,'handoff.json');
  const run=spawnSync(process.execPath,[TOOL,'--out',out,'--repo-root',directory],{encoding:'utf8',timeout:60000});
  assert.equal(run.status,1);
  assert.match(run.stderr,/40-hex revision/);
  assert.equal(existsSync(out),false);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('the CLI refuses to run without an explicit output path',()=>{
 const run=spawnSync(process.execPath,[TOOL],{encoding:'utf8',timeout:60000});
 assert.equal(run.status,2);
 assert.match(run.stderr,/usage/);
});

test('the CLI writes the record for the real repository input',()=>{
 const directory=mkdtempSync(join(tmpdir(),'handoff-real-'));
 try{
  const out=join(directory,'handoff.json');
  const run=spawnSync(process.execPath,[TOOL,'--out',out,'--repo-root',REPO_ROOT],{encoding:'utf8',timeout:120000});
  assert.equal(run.status,0,run.stderr);
  const handoff=JSON.parse(readFileSync(out,'utf8'));
  assert.equal(handoff.schema,HANDOFF_SCHEMA);
  assert.match(handoff.studio.commit,/^[a-f0-9]{40}$/);
  assert.equal(handoff.honesty.acceptance,'NOT RUN');
  const summary=JSON.parse(run.stdout);
  assert.equal(summary.acceptance,'NOT RUN');
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('the CLI resolves its own repository root by default (no --repo-root needed)',()=>{
 const directory=mkdtempSync(join(tmpdir(),'handoff-default-'));
 try{
  const out=join(directory,'handoff.json');
  const run=spawnSync(process.execPath,[TOOL,'--out',out],{encoding:'utf8',timeout:120000});
  assert.equal(run.status,0,run.stderr);
  const handoff=JSON.parse(readFileSync(out,'utf8'));
  assert.equal(handoff.studio.commit,git(['rev-parse','HEAD'],REPO_ROOT));
  assert.equal(handoff.zarc.commit,readFileSync(join(REPO_ROOT,ZARC_REVISION_FILE),'utf8').trim());
 }finally{rmSync(directory,{recursive:true,force:true});}
});