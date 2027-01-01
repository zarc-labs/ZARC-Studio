/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,mkdtempSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const workflowDir=fileURLToPath(new URL('../.github/workflows/',import.meta.url));
const REPO_ROOT=fileURLToPath(new URL('..',import.meta.url));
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
 // An advisory caller is deliberately NOT reachable from the pilot: wiring it in would make the
 // organisation-owned review an admitted leg of the verdict, so an upstream edit or a free-quota
 // refusal could turn consolidated verification red for a surface that records no approval. It is
 // enumerated by name, not matched by pattern, so a second workflow cannot join it silently, and the
 // reachability assertion below drops exactly these names. Measured basis and residual risk:
 // docs/dependency-change-gate.md §13.
 const advisoryOnly=new Set(['shared-free-quality-review.yml']);
 assert.ok([...advisoryOnly].every(name=>contents.has(name)),
  'advisory exemption names a workflow that no longer exists: '+
  [...advisoryOnly].filter(name=>!contents.has(name)).join(', '));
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
 assert.deepEqual([...seen].sort(),files.filter(name=>!advisoryOnly.has(name)));
 assert.match(triggerBlock(contents.get(main)),/^on:\n  push:\n    branches: \[main\]\n  workflow_dispatch:\s*$/);
 // PR #630 (commit 27382aa) deliberately added pull_request triggers so
 // Foundation and browser verification report on pull requests, matching the
 // gates main pushes receive. Those two workflows may therefore carry
 // pull_request alongside workflow_call and workflow_dispatch; every other
 // standalone workflow stays call/dispatch-only and main-verification-pilot.yml
 // remains the only workflow triggered automatically by push.
 const prTriggered=new Set(['verify.yml','lab-browser.yml']);
 // The generated-surface drift gate is the one workflow the consolidation admits a push trigger
 // for, and only on pre-main. Enumerated by name, never matched by pattern, exactly like the
 // advisory exemption above: a second workflow cannot join it silently. The reason it exists is
 // measured, not theoretical — on this base revision the pilot fires only on push to main, so the
 // branch CONTRIBUTING.md tells everyone to target receives no CI signal at all, and three separate
 // generated-surface strandings were discovered by hand instead. Nothing here relaxes the main
 // verdict: main-verification-pilot.yml stays the only workflow that runs automatically on main.
 const preMainPushGate=new Set(['generated-surface-drift.yml']);
 assert.ok([...preMainPushGate].every(name=>contents.has(name)),
  'the pre-main push exception names a workflow that no longer exists: '+
  [...preMainPushGate].filter(name=>!contents.has(name)).join(', '));
 assert.ok(![...preMainPushGate].some(name=>advisoryOnly.has(name)),
  'one workflow cannot be both an admitted leg and an advisory exemption');
 for(const name of files.filter(name=>name!==main)){
  const events=triggerBlock(contents.get(name));
  if(preMainPushGate.has(name)){
   // The traded guarantee, asserted instead of assumed. Exact text rather than a looser regex, so
   // the exception cannot widen by accretion: push is confined to one branch, and every other
   // event a workflow could self-trigger with stays absent.
   assert.equal(events,'on:\n  push:\n    branches: [pre-main]\n  workflow_call:\n  workflow_dispatch:',
    name+' must trigger on a push to pre-main and on nothing else');
   const source=contents.get(name);
   // The hazard is the interpolation, not the word: this file documents why it avoids it. The exact
   // group pin below is what actually guarantees the group cannot key on the caller's name.
   assert.doesNotMatch(source,/\$\{\{\s*github\.workflow\s*\}\}/,
    name+' must not interpolate github.workflow: inside a called workflow it evaluates to the CALLER name,'
    +' so a concurrency group keyed on it collides with main-verification-pilot.yml and cancels the parent run');
   assert.match(source,/^ {2}group: studio-generated-surface-drift-\$\{\{ github\.ref \}\}\n {2}cancel-in-progress: false\s*$/m,
    name+' must serialise on a literal group prefix and must not discard a drift report for the commit that made it');
   assert.match(source,/^permissions:\n {2}contents: read\s*$/m,name+' must stay read-only');
   assert.doesNotMatch(source,/\b(secrets\.|id-token: write|contents: write|pull-requests: write|deploy|release)\b/,
    name+' must grant nothing and publish nothing');
   assert.match(source,/^ {2}generated-surface-drift:\n {4}name: Regenerate every published surface and compare\s*$/m,
    name+' must keep the single job the pilot reports on');
  }
  const forbidden=preMainPushGate.has(name)
   // push is the admitted exception and is pinned by the exact text above; every other automatic
   // or impersonating event stays forbidden for this file just as it is for the others.
   ?/\b(?:pull_request|pull_request_target|schedule|workflow_run|repository_dispatch)\b/
   :prTriggered.has(name)
   ?/\b(?:push|pull_request_target|schedule|workflow_run|repository_dispatch)\b/
   :/\b(?:push|pull_request|pull_request_target|schedule|workflow_run|repository_dispatch)\b/;
  assert.doesNotMatch(events,forbidden,name);
  if(advisoryOnly.has(name)){
   // The traded guarantee, asserted rather than assumed: an advisory caller must stay inert to the
   // verdict (no workflow_call, so the pilot cannot admit it) and must carry no capability beyond
   // reading this repository while delegating to one organisation workflow pinned to a full revision.
   assert.doesNotMatch(events,/\bworkflow_call\b/,name+' must not be callable by the pilot');
   assert.match(events,/\bworkflow_dispatch\b/,name);
   const source=contents.get(name);
   assert.match(source,/^permissions:\n {2}contents: read\s*$/m,name+' must stay read-only');
   assert.equal((source.match(/^\s+uses:/gm)??[]).length,1,name+' must delegate exactly once');
   assert.match(source,/^ {4}uses: [^\s./][^\s]*\.ya?ml@[0-9a-f]{40}\s*$/m,
    name+' must delegate to one pinned reusable workflow, not a local or floating call');
   assert.doesNotMatch(source,/\b(secrets\.|id-token:|contents: write|pull-requests: write|deploy|release)\b/,
    name+' must grant nothing and publish nothing');
   continue;
  }
  assert.match(events,/\bworkflow_call\b/,name);
  assert.match(events,/\bworkflow_dispatch\b/,name);
 }
});
test('consolidation retains manual linked execution and scopes deployment to main',()=>{
 const read=name=>readFileSync(join(workflowDir,name),'utf8');
 const caller=read(main),linked=read('linked-unit-campaign.yml'),site=read('public-information-site.yml');
 const gate=read('dependency-change-gate.yml'),dist=read('release-distribution.yml');
 assert.match(caller,/linked-unit-campaign:\n    uses: .*linked-unit-campaign\.yml\n    with:\n      execute: false/);
 assert.match(caller,/STRUCTURAL_PASS; upstream selectors NOT_RUN \(execute:false\)/);
 assert.match(caller,/GITHUB_STEP_SUMMARY/);
 assert.match(caller,/if len\(results\) != 29/);
 assert.match(caller,/result\.get\("result"\) != "success"/);
 // The drift leg is admitted, not merely reachable: a called workflow that the verdict does not
 // need can be deleted from the graph without any count moving. 23 -> 24 here tracks that reality.
 assert.match(caller,/generated-surface-drift:\n    uses: \.\/\.github\/workflows\/generated-surface-drift\.yml/);
 // The next-surface leg is admitted on the same terms, 28 -> 29 on 2027-01-01. Both halves are
 // pinned because the inventory count alone cannot see a leg removed from `needs:` (the verdict
 // would then simply expect 28 again), and the `needs:` entry alone cannot see the call deleted.
 // Nothing in the estate executed `next/` before this: tools/run-tests.mjs:119 discovers suites
 // under tests/ only, so these suites and journeys were verified locally and never on a runner.
 assert.match(caller,/next-surface:\n    uses: \.\/\.github\/workflows\/next-surface\.yml/);
 assert.match(caller,/^ {6}- next-surface$/m,'the next-surface leg must stay an admitted call');
 const next=read('next-surface.yml');
 // Measured on 2027-01-01: the first version of this leg declared EVIDENCE from `${{ runner.temp }}`
 // in the job `env:` map and GitHub refused to parse it — workflow_dispatch returned HTTP 422
 // "Unrecognized named-value: 'runner'. Located at position 1 within expression: runner.temp", and
 // the push that carried it recorded a failing run for the unparseable file. The `runner` context is
 // not available to a job-level env map, so the path comes from the RUNNER_TEMP shell variable inside
 // a step, which is the form every other leg in this repository uses. Both directions of that pin
 // were measured against the job's real 4/6-space indentation: it matches the `${{ runner.temp }}`
 // declaration and does not match the committed step form (an earlier draft written at 6/8 spaces
 // matched neither and was therefore not a control).
 assert.doesNotMatch(next,/^ {4}env:\n(?: {6}[\w-]+: .*\n)* {6}EVIDENCE: \$\{\{ runner\./m,
  'GitHub cannot parse a job-level env map that references the runner context; the leg must not regress into it');
 assert.match(next,/mkdir -p "\$RUNNER_TEMP\/next-surface"\n {10}echo "EVIDENCE=\$RUNNER_TEMP\/next-surface" >> "\$GITHUB_ENV"/,
  'the evidence root must stay derived from RUNNER_TEMP so the steps and the artifact upload agree on it');
 assert.match(next,/- uses: actions\/checkout@[0-9a-f]{40} # v[0-9.]+\n {8}with:\n {10}persist-credentials: false/,
  'the next leg must not leave a write-scoped credential in the checkout it audits');
 assert.match(next,/working-directory: next\n[\s\S]{0,400}?npm install --ignore-scripts --no-audit --no-fund/,
  'the candidate dependencies must be installed from next/package.json with scripts disabled');
 assert.match(next,/working-directory: next\n {8}run: \|\n {10}set -euo pipefail\n {10}npm test 2>&1 \| tee/,
  'the next/ suites must run through the surface own test entrypoint, not an invented command');
 assert.match(next,/working-directory: next\n[\s\S]{0,300}?npm run build 2>&1 \| tee/,
  'the TypeScript and bundling build must be executed; the journeys below drive its output');
 assert.match(next,/JOURNEYS: accessibility advanced environment genesis native-build parity recovery/,
  'the leg must enumerate every browser journey under next/tests, none dropped');
 assert.match(next,/browser_\$\{name\/\/-\/_\}_smoke\.py/,'the leg must invoke the committed journey scripts by path');
 assert.match(next,/http\.server 4173 --bind 127\.0\.0\.1 --directory next\/dist/,
  'the journeys must drive the built preview, not a dev server or a fixture page');
 assert.match(next,/python3 -m pip install --disable-pip-version-check --only-binary=:all: 'playwright==1\.58\.0'/,
  'the Python Playwright fixture toolchain must stay pinned, as in standalone-python-regressions.yml');
 assert.match(next,/- name: Record the candidate supply-path inventory as evidence\n {8}if: always\(\)/,
  'the dependency inventory must stay reported evidence; committing it needs an owner record (.gitignore:16-23)');
 assert.match(next,/if-no-files-found: error/,'a leg that produced no evidence must fail, not pass quietly');
 assert.match(next,/Product acceptance: NOT RUN/,'the leg must state its own limit in the run summary');
 assert.doesNotMatch(next,/\b(secrets\.|contents: write|id-token: write|pull-requests: write|git push|deploy|release)\b/,
  'the next leg grants nothing and publishes nothing');
 assert.match(linked,/workflow_dispatch:\n[\s\S]*?execute:\n[\s\S]*?default: true/);
 // The owner-record gate executes inside the consolidated run so the promoted range is
 // checked; the release leg executes too (X2-013): the pilot admits it with execute:true so
 // the distribution build, the artifact re-verification and the published-release reproduction
 // run on every push. Nothing is published by the leg; it uploads run-scoped artifacts only.
 assert.match(caller,/dependency-change-gate:\n    uses: .*dependency-change-gate\.yml\n    with:\n      execute: true/);
 assert.match(caller,/OWNER_RECORD_PRESENCE; promoted sensitive-surface range checked/);
 assert.match(caller,/release-distribution:\n    uses: .*release-distribution\.yml\n    with:\n      execute: true/);
 assert.match(caller,/WORKFLOW_SUCCESS; the distribution was built, re-verified and the published release reproduced inside this run/);
 for(const [name,source] of [['dependency-change-gate.yml',gate],['release-distribution.yml',dist]]){
  assert.match(source,/workflow_call:\n[\s\S]*?execute:\n[\s\S]*?default: false/,name);
  assert.match(source,/workflow_dispatch:\n[\s\S]*?execute:\n[\s\S]*?default: true/,name);
  assert.match(source,/^ {2}(?:gate|build):$/m,name+' must gate its job on inputs.execute');
  assert.match(source,/if: inputs\.execute/,name);
 }
 assert.match(dist,/- name: Reproduce the distribution from the published tag\n {8}if: inputs\.tag != ''/);
 // X2-013: the published-release reproduction is unconditional inside the executed leg. Its three
 // constants used to be literals here, which pinned a date rather than a rule: the owner-authorized
 // stale sweep of 2027-01-01 deleted the tag v1.0.0, its Release and its eight assets, so the
 // literals named a publication with no published bytes and the leg died at its own clone
 // ("fatal: Remote branch v1.0.0 not found in upstream origin", run 53145754360 job 164573451521).
 // They are now read from the publication register, which is the record that says which Release
 // still has assets on the remote to compare against. Deleting the step, drifting a constant, or
 // pointing the leg at an identity the register does not record as published each fail here.
 const publicationRegister=JSON.parse(readFileSync(join(REPO_ROOT,'evidence/release-publication-register-2026-12-24.json'),'utf8'));
 const reproTarget=publicationRegister['correction_2027-01-01']?.reproductionLegNowTargets;
 assert.ok(reproTarget,'the publication register must record which release the reproduction leg targets');
 const literal=(value)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 // The correction may retarget the leg, it may not invent a publication: every field must agree with
 // the register's own publishedReleases entry, which is what tests/release-publication-narrative
 // reconciles against the live remote.
 const reproRelease=publicationRegister.publishedReleases.find((each)=>each.tag===reproTarget.tag);
 assert.ok(reproRelease,'the reproduction target '+reproTarget.tag+' is not a release this register records as published');
 const reproAsset=reproRelease.assets.find((asset)=>asset.name===reproTarget.asset);
 assert.ok(reproAsset,'the reproduction asset '+reproTarget.asset+' is not an asset of the recorded '+reproRelease.tag+' publication');
 assert.equal(reproRelease.tagTargetCommit,reproTarget.revision,'the reproduction revision disagrees with the commit '+reproRelease.tag+' tags');
 assert.equal(reproRelease.releaseId,reproTarget.releaseId,'the reproduction release id disagrees with the register');
 assert.equal(reproRelease.builtByRun,reproTarget.builtByRun,'the reproduction build run disagrees with the register');
 assert.equal(reproAsset.sha256,reproTarget.assetSha256,'the reproduction asset digest disagrees with the register');
 assert.equal(reproAsset.size,reproTarget.assetSize,'the reproduction asset size disagrees with the register');
 assert.match(dist,new RegExp('- name: '+literal(reproTarget.step)));
 assert.match(dist,new RegExp('REPRODUCE_TAG: '+literal(reproTarget.tag)+'\\n'));
 assert.match(dist,new RegExp('REPRODUCE_REVISION: '+literal(reproTarget.revision)+'\\n'));
 assert.match(dist,new RegExp('REPRODUCE_ASSET: '+literal(reproTarget.asset)+'\\n'));
 assert.match(dist,/REPRODUCTION MISMATCH/);
 assert.match(dist,/REPRODUCTION REFUSED/);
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
// PRD-283: a force-open gate nobody can trip is the same defect as a missing gate, but invisible,
// because the suite reports a named skip and the summary stays green. This test re-derives the whole
// ZARC_REQUIRE_* census from this checkout — the omission sites in the test corpus and the command
// lines in the workflows that set them — and compares it with docs/governance/ci-force-open-gates-2026-12-24.json.
// It is a bidirectional pin: a new variable with no row, a row whose enforcing workflow lost its
// command line, and a silently dropped `assert.fail` guard each turn it red. An UNENFORCED row is
// allowed, but only with a machine-readable reason and residual risk, so an unenforced gate is
// declared instead of implied.
test('every ZARC_REQUIRE_* force-open gate is recorded as enforced or as declared residual risk',()=>{
 const record=JSON.parse(readFileSync(join(REPO_ROOT,'docs/governance','ci-force-open-gates-2026-12-24.json'),'utf8'));
 assert.equal(record.schema,'zarc-studio.ci-force-open-gates/1');
 const NAME=/ZARC_REQUIRE_[A-Z0-9_]+/g;
 const COMMAND=/(?:^|\s)(?:npm test|node --test)\b/;
 const suites=[];
 const walk=directory=>{
  for(const entry of readdirSync(directory,{withFileTypes:true})){
   const path=join(directory,entry.name);
   if(entry.isDirectory())walk(path);
   else if(entry.name.endsWith('.test.mjs'))suites.push(path);
  }
 };
 walk(join(REPO_ROOT,'tests'));
 const sites=new Map(),guarded=new Map(),enforced=new Map();
 const add=(map,key,value)=>{
  if(!map.has(key))map.set(key,new Set());
  map.get(key).add(value);
 };
 for(const file of suites){
  const rel='tests/'+relative(join(REPO_ROOT,'tests'),file).split(sep).join('/');
  for(const line of readFileSync(file,'utf8').split(/\r?\n/)){
   for(const match of line.matchAll(NAME)){
    add(sites,match[0],rel);
    // The convention that makes a skip honest: the same line escalates to a failed assertion instead
    // of only omitting. Both shapes exist in the corpus — assert.fail for a bare capability skip, and
    // an exact assertion for a probe whose result must then hold (native-development.test.mjs:73).
    if(/assert\./.test(line))add(guarded,match[0],rel);
   }
  }
 }
 for(const name of readdirSync(workflowDir).filter(wfName=>/\.ya?ml$/.test(wfName))){
  for(const line of readFileSync(join(workflowDir,name),'utf8').split(/\r?\n/)){
   if(!COMMAND.test(line))continue;
   for(const match of line.matchAll(NAME))add(enforced,match[0],name);
  }
 }
 const variables=[...new Set([...sites.keys(),...enforced.keys(),...record.gates.map(row=>row.variable)])].sort();
 // Re-measured 2026-12-27: the OAIF-sibling flag retired with the 2.0.0-era suite that read it, and
 // the record's dated corrections entry keeps its substance. The floor is a tripwire against a silent
 // mass drop; the deepEqual below is what pins the set to the census exactly.
 assert.ok(variables.length>=4,'expected the measured four force-open variables, found '+variables.length);
 assert.deepEqual(record.gates.map(row=>row.variable),variables,
  'the register must enumerate exactly the variables the census finds');
 // A row may not outlive the surface it describes: every recorded omission site must still be a tracked
 // file. This is the drift that the retired sibling flag reached — a row citing a retired suite.
 for(const row of record.gates){
  assert.ok(row.testFiles.length>0,row.variable+' records no test file, so its capability claim is unchecked');
  for(const file of row.testFiles){
   assert.ok(existsSync(join(REPO_ROOT,file)),
    row.variable+' is recorded against '+file+', which is not on disk; retire the row and state the '
    + 'disposition in the record\'s dated corrections instead of leaving a dangling omission site');
  }
 }
 // The other direction: a correction may only retire a variable that genuinely stopped existing, so the
 // corrections array cannot be used to park a live gate out of the census.
 for(const entry of record.corrections??[]){
  assert.ok(!variables.includes(entry.variable),
   'corrections retire '+entry.variable+' but the census still finds it');
  for(const file of [entry.supersededTestFile??[]].flat()){
   assert.ok(!existsSync(join(REPO_ROOT,file)),
    'corrections retire '+entry.variable+' while '+file+' is still on disk');
  }
  assert.ok((entry.date??'').length>=10,'a correction must be dated, retiring '+entry.variable);
 }
 for(const variable of variables){
  const row=record.gates.find(entry=>entry.variable===variable);
  assert.ok(row,'no register row for '+variable);
  assert.deepEqual([...(sites.get(variable)??[])].sort(),row.testFiles.slice().sort(),
   variable+' is used by a different set of suites than the register records');
  const live=[...(enforced.get(variable)??[])].sort();
  assert.deepEqual(live,row.enforcedIn.slice().sort(),
   variable+' is set by a different set of workflows than the register records: live '+JSON.stringify(live));
  assert.equal(row.state,live.length?'ENFORCED':'UNENFORCED',
   variable+' must be ENFORCED exactly where a workflow command line sets it');
  if(!live.length){
   assert.ok(row.reason&&row.reason.length>40,variable+' is unenforced and must state why');
   assert.ok(row.residualRisk&&row.residualRisk.length>40,
    variable+' is unenforced and must state the residual risk it leaves');
  }
  assert.ok((guarded.get(variable)??new Set()).size>0,
   variable+' has no assert.fail escalation at its omission site, so its skip can never become a failure');
 }
});

// PRD-296: the SBOM and the platform-support declaration were regenerated and diff-compared only
// inside release-distribution.yml's build job, which is gated on `if: inputs.execute` — and the pilot
// then called that leg with execute:false, so on every push it reported "skipped" and neither document
// was compared with anything. The fast, read-only half of that gate now runs in the admitted drift leg.
// (Scoped 2026-12-29, DELEGATED_AGENT_REL6_2026-12-29: "then" is the operative word. 43d4199f9
// [X2-013, 2026-12-25] admits the leg with execute:true, so the heavy build and its own SBOM comparison
// do run on every consolidated push. The drift leg stays for the reason given further below: these are
// the fast checks that must fail before promotion, not a duplicate of the build.)
// This pin is what stops the wiring from disappearing again: a step deleted from the drift workflow
// turns it red even though the verdict itself would stay green.
test('the admitted drift leg carries the committed-metadata freshness checks the release leg cannot',()=>{
 const caller=readFileSync(join(workflowDir,main),'utf8');
 const drift=readFileSync(join(workflowDir,'generated-surface-drift.yml'),'utf8');
 const dist=readFileSync(join(workflowDir,'release-distribution.yml'),'utf8');
 // Admitted, not merely reachable: without this the leg could be dropped from the verdict silently.
 assert.match(caller,/^      - generated-surface-drift$/m,'the drift leg must stay an admitted call');
 assert.match(drift,/node tools\/w3-delivery-sbom\.mjs --out "\$\{RUNNER_TEMP\}\/software-bill-of-materials\.json"/,
  'the shipped dependency inventory must be re-derived on the required path');
 assert.match(drift,/diff -u docs\/software-bill-of-materials\.json "\$\{RUNNER_TEMP\}\/software-bill-of-materials\.json"/,
  'the re-derived SBOM must be compared with the committed bytes');
 assert.match(drift,/node tools\/w3-delivery-platform-support\.mjs --check docs\/platform-support-declaration\.json/,
  'the platform-support digest and trigger claim must be recomputed on the required path');
 // Read-only by construction: writing the shipped file would leave the working tree holding the
 // regenerated bytes, which is what the release leg has to guard against with an upload ordering.
 assert.doesNotMatch(drift,/npm run sbom -- --out docs\/software-bill-of-materials\.json/,
  'the drift leg must not mutate the shipped SBOM');
 assert.match(drift,/- name: Re-derive the committed metadata and reject drift\n {8}run: \|\n {10}set -euo pipefail/,
  'the freshness step must fail on the first drifting command');
 // The generated patch is only a repair candidate. A failed gate stays failed and the
 // artifact is bounded, scoped to generated files and bound to the exact input revision.
 assert.match(drift,/if: failure\(\) && steps\.drift\.outcome == 'failure'/);
 assert.match(drift,/node tools\/de-generate-all\.mjs/);
 // The repair step must outlive its own verdict. `de-generate-all` exits with the GATE result, and
 // the only route into this step is a gate that has just gone red, so the bare command returns
 // non-zero on precisely the path that needs a patch: under `set -e` it ended the step before
 // mkdir / `git add -N` / the patch write, which made the upload guard below unreachable in exactly
 // the condition it names. The exit code is captured as data and shipped beside the patch instead.
 assert.match(drift,/regenerate_exit=0\n {10}node tools\/de-generate-all\.mjs \|\| regenerate_exit=\$\?/,
  'the repair step must capture the regeneration verdict rather than inherit it');
 assert.match(drift,/echo "\$regenerate_exit" > "\$output\/regenerate-exit\.txt"/,
  'the captured verdict has to leave the runner with the patch');
 assert.match(drift,/mkdir -p "\$output"\n {10}echo "\$regenerate_exit"/,
  'the output directory must be created before anything is written into it');
 assert.match(drift,/test -s "\$output\/generated\.patch"/,
  'an empty patch must fail the step so the upload guard cannot fire on nothing');
 assert.match(drift,/git rev-parse HEAD > "\$output\/source-revision\.txt"/);
 assert.match(drift,/git diff --binary -- "\$\{paths\[@\]\}" > "\$output\/generated\.patch"/);
 assert.match(drift,/20971520/);
 assert.match(drift,/if: failure\(\) && steps\.regenerate\.outcome == 'success'/);
 assert.doesNotMatch(drift,/continue-on-error:\s*true|contents:\s*write|git push/);
 // The heavy build now also executes on the required path (X2-013), but the fast read-only
 // checks stay here: the pre-main push leg is the only place they run before promotion, and the
 // drift job does not need a full distribution build to catch a stale SBOM or declaration.
 assert.match(dist,/if: inputs\.execute/);
 assert.match(caller,/release-distribution:\n    uses: .*release-distribution\.yml\n    with:\n      execute: true/);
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
// Executed, not regex-pinned: run 50368970494 at main b0d2590b failed the verdict with
// 'Consolidated verification incomplete: {"release-distribution": "skipped"}' while all 22 other
// admitted calls succeeded, because a called workflow whose only job is gated on inputs.execute
// reports "skipped" and can never report "success". X2-013 closed that trade from the other side:
// the release leg is admitted with execute:true, so its designed state is now success and a skip,
// failure or cancellation of it must fail the verdict. The guard below runs the verdict program
// itself so no future edit can turn the release leg back into a self-certifying skip.
test('the consolidated verdict requires the release leg to execute and refuses any gap in it',()=>{
 const caller=readFileSync(join(workflowDir,main),'utf8');
 const lines=caller.split(/\r?\n/);
 const verdict=lines.findIndex(line=>line.includes('- name: Require every admitted verification call to succeed'));
 assert.ok(verdict>=0,'the verdict step must exist');
 assert.equal(lines[verdict+1].trim(),'run: |','the verdict logic must stay a literal block scalar');
 const block=[];
 for(const line of lines.slice(verdict+2)){
  if(line.trim()==='')continue;
  if(!line.startsWith('          '))break;
  block.push(line.slice(10));
 }
 assert.ok(block[0].startsWith('python3 - <<'),'the verdict must feed python a heredoc');
 assert.equal(block[block.length-1],'PY','the heredoc must stay terminated');
 const code=block.slice(1,block.length-1).join('\n');
 const needs=lines.lastIndexOf('    needs:',verdict);
 assert.ok(needs>=0,'the verdict job must declare its admitted calls');
 const admitted=[];
 for(let index=needs+1;index<lines.length;index+=1){
  const match=/^      - (.+)$/.exec(lines[index]);
  if(!match)break;
  admitted.push(match[1]);
 }
 assert.equal(admitted.length,29,'the verdict job and its inventory check must agree');
 assert.ok(admitted.includes('release-distribution'),'the release leg must stay admitted');
 const python=process.platform==='win32'?'python':'python3';
 const summary=join(mkdtempSync(join(tmpdir(),'studio-verdict-')),'summary.md');
 const run=(overrides={},omit=[])=>{
  const results={};
  for(const name of admitted){
   if(omit.includes(name))continue;
   results[name]={result:'success'};
  }
  Object.assign(results,overrides);
  const child=spawnSync(python,['-c',code],{encoding:'utf8',timeout:30000,maxBuffer:4194304,
   env:{...process.env,CALL_RESULTS:JSON.stringify(results),GITHUB_STEP_SUMMARY:summary}});
  return {status:child.status,text:(child.stdout??'')+(child.stderr??'')};
 };
 const table=()=>readFileSync(summary,'utf8');
 const green=run();
 assert.equal(green.status,0,'a run where every call succeeds must pass: '+green.text);
 assert.match(table(),/WORKFLOW_SUCCESS; the distribution was built, re-verified and the published release reproduced inside this run/);
 assert.match(table(),/Admitted non-success states \(machine-readable\): \{\}/);
 const inert=run({'release-distribution':{result:'skipped'}});
 assert.notEqual(inert.status,0,'a skipped release leg must fail the verdict: the build and reproduction did not run');
 assert.match(inert.text,new RegExp('"release-distribution": "skipped"'));
 for(const state of ['failure','cancelled','timed_out','action_required','neutral','missing']){
  const refused=run({'release-distribution':{result:state}});
  assert.notEqual(refused.status,0,'release-distribution reporting '+state+' must fail the verdict');
  assert.match(refused.text,new RegExp('"release-distribution": "'+state+'"'));
 }
 const otherSkip=run({'verify':{result:'skipped'}});
 assert.notEqual(otherSkip.status,0,'a skip on any other admitted call must fail the verdict');
 assert.match(otherSkip.text,/"verify": "skipped"/);
 const both=run({'verify':{result:'skipped'},'release-distribution':{result:'failure'}});
 assert.notEqual(both.status,0);
 assert.match(both.text,/Consolidated verification incomplete: \{"release-distribution": "failure", "verify": "skipped"\}/);
 const short=run({},['verify']);
 assert.notEqual(short.status,0,'a missing admitted call is a measurement failure, not a pass');
 assert.match(short.text,/Incomplete consolidated verification inventory/);
});
