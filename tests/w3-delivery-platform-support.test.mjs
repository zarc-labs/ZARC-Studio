/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: honest platform-support declaration regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {probeTarget,declarePlatformSupport,declarationText} from '../tools/w3-delivery-platform-support.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const AT='2026-12-16T00:00:00.000Z';
const windowsProbe={os:'win32',arch:'x64',node:'v26.13.0',python:'Python 3.13.1'};
const workflowBytes=readFileSync(resolve(ROOT,'.github/workflows/verify.yml'));
const workflowSha=createHash('sha256').update(workflowBytes).digest('hex');
const ciEvidence=[{
 target:'linux-x64',
 workflow:'.github/workflows/verify.yml',
 sha256:workflowSha,
 claim:'GitHub Actions ubuntu-latest runs the Foundation gate battery.',
}];

const byId=declaration=>Object.fromEntries(declaration.targets.map(target=>[target.id,target]));

test('probeTarget maps hosts onto declared targets and refuses others',()=>{
 assert.equal(probeTarget({os:'win32',arch:'x64'}),'windows-x64');
 assert.equal(probeTarget({os:'darwin',arch:'arm64'}),'macos-arm64');
 assert.throws(()=>probeTarget({os:'freebsd',arch:'x64'}),/outside the declared target set/);
 assert.throws(()=>probeTarget({os:'win32',arch:'riscv'}),/outside the declared target set/);
 assert.throws(()=>probeTarget(null),/Probe required/);
});

test('a local probe verifies only the running target',()=>{
 const declaration=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 const targets=byId(declaration);
 assert.equal(targets['windows-x64'].status,'VERIFIED');
 assert.equal(targets['windows-arm64'].status,'PENDING');
 assert.equal(targets['linux-x64'].status,'VERIFIED'); // via CI evidence, not the probe
 assert.equal(targets['macos-x64'].status,'PENDING');
 assert.equal(targets['macos-arm64'].status,'PENDING');
 assert.equal(targets['linux-arm64'].status,'PENDING');
 const local=targets['windows-x64'].evidence.find(item=>item.kind==='local-probe');
 assert.equal(local.host.os,'win32');
 assert.ok(!targets['macos-x64'].evidence.some(item=>item.kind==='local-probe'));
});

test('without any evidence every target stays pending',()=>{
 const declaration=declarePlatformSupport({probe:{os:'freebsd',arch:'x64'},ciEvidence:[],recordedAt:AT});
 for(const target of declaration.targets)assert.equal(target.status,'PENDING');
 assert.match(declaration.probeError,/outside the declared target set/);
});

test('CI evidence must name a real workflow hash and claim',()=>{
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  ciEvidence:[{target:'linux-x64',workflow:'x.yml',sha256:'short',claim:'c'}]}),/SHA-256/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  ciEvidence:[{target:'plan9-x64',workflow:'x.yml',sha256:workflowSha,claim:'c'}]}),/undeclared platform/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  ciEvidence:[{target:'linux-x64',workflow:'',sha256:workflowSha,claim:'c'}]}),/workflow file/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:''}),/recordedAt/);
});

test('the declaration never claims qualification and is deterministic',()=>{
 const a=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 const b=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 assert.equal(declarationText(a),declarationText(b));
 const text=declarationText(a);
 assert.ok(!/QUALIFIED(?!')/.test(text.replace(/NOT_RUN|not platform qualification|QUALIFIED by this document/g,'')));
 assert.match(a.refusal,/not platform qualification/);
 for(const target of a.targets){
  assert.ok(!/signed|installer|installation package/i.test(target.notes));
  if(target.status==='PENDING')assert.match(target.notes,/do not treat as supported/);
 }
});