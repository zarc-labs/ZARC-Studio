/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared pinned-ZARC checkout gate. Studio CI cloned the pinned upstream revision in
// twelve places, written by hand each time, and the copies had already diverged: nine
// asserted that the detached checkout equalled the requested revision and three did not,
// two validated the SHA shape and ten did not. The recipe now lives once in
// tools/ci-checkout-zarc-revision.sh, so a job cannot quietly stop proving that the
// source it tested is the source it pinned.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const repoRoot=fileURLToPath(new URL('..',import.meta.url));
const workflowDir=join(repoRoot,'.github','workflows');
const script=join(repoRoot,'tools','ci-checkout-zarc-revision.sh');
const CALLERS=[
 'actual-native-measurement.yml',
 'actual-native-workspace.yml',
 'linked-unit-campaign.yml',
 'native-grant.yml',
 'native-gateway-campaign.yml',
 'native-ipc.yml',
 'paired-native.yml',
 'runtime-bridge.yml',
 'runtime-host-router.yml',
 'runtime-lockstep.yml',
 'zarc-browser-cutover.yml',
];
// These two clone without checking a revision out: they hand the clone to a tool that
// resolves the commit itself, so the shared script does not describe them.
const CLONE_ONLY=['upstream-candidate-plan.yml','upstream-obligations.yml'];
const CLONE=/git clone --no-checkout https:\/\/github\.com\/zarc-labs\/ZARC\.git/g;

test('the shared checkout script proves the revision it was given',()=>{
 assert.ok(existsSync(script),'tools/ci-checkout-zarc-revision.sh is missing');
 const text=readFileSync(script,'utf8');
 assert.match(text,/set -euo pipefail/);
 assert.match(text,/\[\[ ! "\$revision" =~ \^\[0-9a-f\]\{40\}\$ \]\]/);
 assert.match(text,/test "\$\(git -C "\$target" rev-parse HEAD\)" = "\$revision"/);
});

test('every workflow that pins a revision routes through the script',()=>{
 for(const name of CALLERS){
  const text=readFileSync(join(workflowDir,name),'utf8');
  assert.match(text,/bash tools\/ci-checkout-zarc-revision\.sh/,`${name} no longer uses the shared checkout`);
  assert.doesNotMatch(text,CLONE,`${name} still hand-rolls the upstream clone`);
 }
});

test('only the documented clone-only workflows hand-roll a clone',()=>{
 const handRolled=[];
 for(const file of readdirSync(workflowDir)){
  if(!file.endsWith('.yml')) continue;
  const count=(readFileSync(join(workflowDir,file),'utf8').match(CLONE)||[]).length;
  if(!count) continue;
  const declared=CLONE_ONLY.includes(file);
  if(!declared) handRolled.push(`${file}:${count}`);
  if(declared) assert.equal(count,1,`${file} clones more than once; re-derive the allowlist`);
 }
 assert.deepEqual(handRolled,[]);
});
