/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const workflowDir=fileURLToPath(new URL('../.github/workflows/',import.meta.url));
const main='main-verification-pilot.yml';
function triggerBlock(source){
 const lines=source.split(/\r?\n/),start=lines.findIndex(line=>line.startsWith('on:'));
 assert.ok(start>=0,'Workflow must declare its events');
 let end=start+1;
 while(end<lines.length&&(/^\s/.test(lines[end])||lines[end]===''))end++;
 return lines.slice(start,end).join('\n');
}
function calls(source){
 return Array.from(source.matchAll(/^\s+uses: \.\/\.github\/workflows\/([A-Za-z0-9_.-]+\.ya?ml)\s*$/gm),match=>match[1]);
}
test('exactly one automatic main workflow reaches every existing standalone verification workflow',()=>{
 const files=readdirSync(workflowDir).filter(name=>/\.ya?ml$/.test(name)).sort();
 const contents=new Map(files.map(name=>[name,readFileSync(join(workflowDir,name),'utf8')]));
 assert.ok(contents.has(main));
 const seen=new Set(),active=new Set();
 function visit(name){
  assert.ok(contents.has(name),'Missing called workflow: '+name);
  assert.ok(!active.has(name),'Recursive workflow: '+name);
  assert.ok(!seen.has(name),'Duplicate workflow execution: '+name);
  seen.add(name);active.add(name);
  for(const child of calls(contents.get(name)))visit(child);
  active.delete(name);
 }
 visit(main);
 assert.deepEqual([...seen].sort(),files);
 assert.match(triggerBlock(contents.get(main)),/^on:\n  push:\n    branches: \[main\]\n  workflow_dispatch:\s*$/);
 // PR #630 (commit 27382aa) deliberately added pull_request triggers so
 // Foundation and browser verification report on pull requests, matching the
 // gates main pushes receive. Those two workflows may therefore carry
 // pull_request alongside workflow_call and workflow_dispatch; every other
 // standalone workflow stays call/dispatch-only and main-verification-pilot.yml
 // remains the only workflow triggered automatically by push.
 const prTriggered=new Set(['verify.yml','lab-browser.yml']);
 for(const name of files.filter(name=>name!==main)){
  const events=triggerBlock(contents.get(name));
  assert.match(events,/\bworkflow_call\b/,name);
  assert.match(events,/\bworkflow_dispatch\b/,name);
  const forbidden=prTriggered.has(name)
   ?/\b(?:push|pull_request_target|schedule|workflow_run|repository_dispatch)\b/
   :/\b(?:push|pull_request|pull_request_target|schedule|workflow_run|repository_dispatch)\b/;
  assert.doesNotMatch(events,forbidden,name);
 }
});
test('consolidation retains manual linked execution and scopes deployment to main',()=>{
 const read=name=>readFileSync(join(workflowDir,name),'utf8');
 const caller=read(main),linked=read('linked-unit-campaign.yml'),site=read('public-information-site.yml');
 const gate=read('dependency-change-gate.yml'),dist=read('release-distribution.yml');
 assert.match(caller,/linked-unit-campaign:\n    uses: .*linked-unit-campaign\.yml\n    with:\n      execute: false/);
 assert.match(caller,/STRUCTURAL_PASS; upstream selectors NOT_RUN \(execute:false\)/);
 assert.match(caller,/GITHUB_STEP_SUMMARY/);
 assert.match(caller,/if len\(results\) != 23/);
 assert.match(caller,/result\.get\("result"\) != "success"/);
 assert.match(linked,/workflow_dispatch:\n[\s\S]*?execute:\n[\s\S]*?default: true/);
 // The owner-record gate executes inside the consolidated run so the promoted range is
 // checked; the release leg stays reachable but inert, because a verification run must not
 // publish anything. Both keep the manual dispatch route with execute defaulting to true.
 assert.match(caller,/dependency-change-gate:\n    uses: .*dependency-change-gate\.yml\n    with:\n      execute: true/);
 assert.match(caller,/OWNER_RECORD_PRESENCE; promoted sensitive-surface range checked/);
 assert.match(caller,/release-distribution:\n    uses: .*release-distribution\.yml\n    with:\n      execute: false/);
 assert.match(caller,/STRUCTURAL_PASS; distribution build NOT_RUN \(execute:false\)/);
 for(const [name,source] of [['dependency-change-gate.yml',gate],['release-distribution.yml',dist]]){
  assert.match(source,/workflow_call:\n[\s\S]*?execute:\n[\s\S]*?default: false/,name);
  assert.match(source,/workflow_dispatch:\n[\s\S]*?execute:\n[\s\S]*?default: true/,name);
  assert.match(source,/^ {2}(?:gate|build):$/m,name+' must gate its job on inputs.execute');
  assert.match(source,/if: inputs\.execute/,name);
 }
 assert.match(dist,/- name: Reproduce the distribution from the published tag\n {8}if: inputs\.tag != ''/);
 assert.match(dist,/Signatures: NOT RUN/);
 assert.match(dist,/Product acceptance: NOT RUN/);
 assert.match(dist,/uses: actions\/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7\.0\.2/);
 assert.match(dist,/if-no-files-found: error/);
 // Hardening measured on 2026-12-18: the release leg was the one checkout in the estate that kept
 // the job credential, and a workflow_dispatch input must reach the shell through the environment
 // rather than through interpolation into the script text.
 assert.match(dist,/persist-credentials: false/);
 assert.equal((dist.match(/\$\{\{ inputs\.tag \}\}/g)??[]).length,2,
  'inputs.tag may appear in env: blocks only');
 assert.match(dist,/TAG: \$\{\{ inputs\.tag \}\}/);
 assert.doesNotMatch(dist,/--branch "\$\{\{ inputs\.tag \}\}/);
 assert.match(dist,/set -euo pipefail/);
 assert.match(site,/if: github\.ref == 'refs\/heads\/main' && needs\.validate\.outputs\.publish == 'true'/);
 assert.match(site,/git diff --quiet "\$BEFORE" "\$AFTER" -- public-site \.github\/workflows\/public-information-site\.yml/);
 assert.match(caller,/actual-renode-measurement:\n[\s\S]*?actions: read/);
 assert.match(caller,/public-information-site:\n[\s\S]*?pages: write\n      id-token: write/);
});
// Estate-wide, not per-file: a checkout that keeps the job token leaves write-scoped credentials in
// .git/config for the rest of the job, which is what the workflow's own `permissions:` cannot undo.
test('every checkout step in every workflow drops the job credential',()=>{
 const files=readdirSync(workflowDir).filter(name=>/\.ya?ml$/.test(name)).sort();
 let steps=0;
 for(const name of files){
  const lines=readFileSync(join(workflowDir,name),'utf8').split(/\r?\n/);
  for(let index=0;index<lines.length;index+=1){
   const match=/^(\s*)- uses: actions\/checkout@/.exec(lines[index]);
   if(!match)continue;
   steps+=1;
   const indent=match[1].length;
   let found=false;
   for(let next=index+1;next<lines.length;next+=1){
    const line=lines[next];
    if(line.trim()==='')continue;
    if(/^\s*/.exec(line)[0].length<=indent)break;
    if(/persist-credentials:\s*false/.test(line)){found=true;break;}
   }
   assert.ok(found,name+':'+(index+1)+' checkout must set persist-credentials: false');
  }
 }
 // A floor, not an equality: the scan must keep seeing steps. A zero-count census is a measurement
 // failure, never a clean verdict.
 assert.ok(steps>=27,'expected the measured 27+ checkout steps, scanned '+steps);
});
