/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared provisioning-script gate. Three Studio CI workflows each carried a byte-identical
// copy of two recipes: the exact-upstream Zephyr/SDK/Renode firmware provisioning (with its
// verified-revision check, tarball digest check and GITHUB_ENV exports) and the bubblewrap
// AppArmor policy probe-and-load. Byte-identical copies are one edit away from divergence,
// and a divergence here would silently drop a digest check from one workflow while another
// kept it. The recipes now live once in tools/ci-provision-firmware-stack.sh and
// tools/ci-provision-bubblewrap-policy.sh, so no workflow can quietly stop verifying what it
// provisions. Same class of repair as tools/ci-checkout-zarc-revision.sh (issue #778).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const repoRoot=fileURLToPath(new URL('..',import.meta.url));
const workflowDir=join(repoRoot,'.github','workflows');
const firmwareScript=join(repoRoot,'tools','ci-provision-firmware-stack.sh');
const policyScript=join(repoRoot,'tools','ci-provision-bubblewrap-policy.sh');
const CALLERS=[
 'native-grant.yml',
 'runtime-bridge.yml',
 'runtime-lockstep.yml',
];
// Recipe markers: a string each recipe contains exactly once, and nowhere else in the estate.
const FIRMWARE_MARKER=/west init -m https:\/\/github\.com\/zephyrproject-rtos\/zephyr --mr v4\.2\.0/g;
const POLICY_MARKER=/bwrap-userns-restrict/g;

test('the shared provisioning scripts fail closed and pin the exact upstream identities',()=>{
 for(const script of [firmwareScript,policyScript]){
  assert.ok(existsSync(script),script+' is missing');
  const text=readFileSync(script,'utf8');
  assert.match(text,/# SPDX-License-Identifier: Apache-2\.0/,script+' lacks its SPDX header');
  assert.match(text,/set -euxo pipefail/,script+' must fail fast with the same trace the inline blocks used');
 }
 const firmware=readFileSync(firmwareScript,'utf8');
 // The runner-provided inputs the recipe reads must be validated, not assumed (ci-checkout-zarc-revision.sh style).
 assert.match(firmware,/: "\$\{RUNNER_TEMP:\?/,firmwareScript+' must refuse to run without RUNNER_TEMP');
 assert.match(firmware,/: "\$\{ZARC_SOURCE:\?/,firmwareScript+' must refuse to run without the pinned ZARC source');
 // The three identities the inline copies verified, now provable in exactly one place.
 assert.match(firmware,/verify-dependency-source\.sh" zephyr 413b789deb391d3a37d06b463288a5fe765ee57e/);
 assert.match(firmware,/ac94177678f0ad8f76f0a95bb1b8ad666b448d9a71545b1a06c80b3a847f8d9c  renode\.tar\.gz/);
 assert.match(firmware,/pip install west==1\.4\.0/);
 // Every output the inline blocks wrote must survive the move.
 assert.match(firmware,/ZARC_FIRMWARE_WORKSPACE=%s\\nZARC_FIRMWARE_SDK=%s\\nZARC_NATIVE_FIRMWARE=1\\n/);
 assert.match(firmware,/ZARC_QEMU_BINARY=%s\\nZARC_NATIVE_QEMU_SHA256=%s\\nZARC_RENODE_SHA256=%s\\n/);
 assert.match(firmware,/echo "\$RUNNER_TEMP\/renode" >> "\$GITHUB_PATH"/);
 const policy=readFileSync(policyScript,'utf8');
 // Probe, load the distribution profile, then re-probe: the final assertion is the gate.
 const probes=policy.match(/bwrap --unshare-pid --unshare-net --die-with-parent --bind \/ \/ --dev \/dev --proc \/proc -- \/usr\/bin\/true/g)??[];
 assert.equal(probes.length,2,policyScript+' must probe before and after loading the profile');
 assert.match(policy,/sudo apparmor_parser -r "\$profile"/);
 assert.match(policy,/never disable global user namespace policy/);
});

test('every workflow that provisions firmware routes through the shared scripts',()=>{
 for(const name of CALLERS){
  const text=readFileSync(join(workflowDir,name),'utf8');
  assert.match(text,/bash tools\/ci-provision-firmware-stack\.sh/,`${name} no longer uses the shared firmware provisioning`);
  assert.match(text,/bash tools\/ci-provision-bubblewrap-policy\.sh/,`${name} no longer uses the shared bubblewrap policy provisioning`);
  assert.doesNotMatch(text,FIRMWARE_MARKER,`${name} still hand-rolls the Zephyr provisioning`);
  assert.doesNotMatch(text,POLICY_MARKER,`${name} still hand-rolls the AppArmor policy load`);
 }
});

test('only the shared scripts hand-roll the provisioning recipes',()=>{
 // Estate-wide census, not a per-file check: a fourth workflow cannot re-inline a recipe
 // silently. The marker census carries a floor, so a scan that sees nothing is a failure,
 // never a clean verdict.
 const inlineWorkflows=[];
 for(const file of readdirSync(workflowDir)){
  if(!file.endsWith('.yml'))continue;
  const text=readFileSync(join(workflowDir,file),'utf8');
  const firmwareHits=(text.match(FIRMWARE_MARKER)||[]).length;
  const policyHits=(text.match(POLICY_MARKER)||[]).length;
  if(firmwareHits||policyHits)inlineWorkflows.push(`${file}:${firmwareHits}/${policyHits}`);
 }
 assert.deepEqual(inlineWorkflows,[],'provisioning recipes were inlined back into workflows');
 const scriptDir=join(repoRoot,'tools');
 const toolFiles=readdirSync(scriptDir).filter(f=>statSync(join(scriptDir,f)).isFile());
 const firmwareHolders=toolFiles.filter(f=>(readFileSync(join(scriptDir,f),'utf8').match(FIRMWARE_MARKER)||[]).length);
 const policyHolders=toolFiles.filter(f=>(readFileSync(join(scriptDir,f),'utf8').match(POLICY_MARKER)||[]).length);
 assert.deepEqual(firmwareHolders,['ci-provision-firmware-stack.sh'],'the Zephyr recipe must live in exactly one tools script');
 assert.deepEqual(policyHolders,['ci-provision-bubblewrap-policy.sh'],'the AppArmor recipe must live in exactly one tools script');
});
