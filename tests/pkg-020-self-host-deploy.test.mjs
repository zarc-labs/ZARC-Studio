/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-020 optional self-hosted deployment: a deterministic source
// distribution is verified against its manifest and sums BEFORE the layout is
// materialised, the deployment records evidence files, and post-deployment
// verification re-checks every deployed digest. Tampering and unverified
// inputs are refused. Static layout only; no service or platform claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildDistribution} from '../tools/w3-delivery-package.mjs';
import {deployDistribution,verifyDeployment} from '../tools/self-host-deploy.mjs';

const work=()=>mkdtempSync(join(tmpdir(),'pkg020-'));

function distribution(root){
 const built=buildDistribution({files:{'README.txt':Buffer.from('fixture distribution\n'),'entry.txt':Buffer.from('entry\n')},
  version:'0.3.0-test',revision:'a88aca2f4eab5842144c736c9ba844581717b382'});
 const dist=join(root,'dist');
 mkdirSync(dist,{recursive:true});
 writeFileSync(join(dist,'zarc-studio-0.3.0-test-a88aca2f4eab-source.zip'),built.zip);
 writeFileSync(join(dist,'zarc-studio-0.3.0-test-a88aca2f4eab-source.manifest.json'),built.manifestText);
 writeFileSync(join(dist,'zarc-studio-0.3.0-test-a88aca2f4eab-source.SHA256SUMS.txt'),built.sums);
 return dist;
}

test('deployment verifies before materialising and validates after',()=>{
 const root=work();
 try{
  const dist=distribution(root);
  const deploy=join(root,'deploy');
  const receipt=deployDistribution({distDir:dist,deployRoot:deploy});
  assert.equal(receipt.status,'DEPLOYED_VERIFIED');
  assert.equal(receipt.fileCount,2);
  assert.equal(receipt.signing,'NOT_SIGNED');
  assert.ok(existsSync(join(deploy,'app','entry.txt')));
  assert.ok(existsSync(join(deploy,'evidence/deployment-receipt.json')));
  assert.equal(readFileSync(join(deploy,'evidence/exit-code.txt'),'utf8'),'0\n');
  const verified=verifyDeployment({deployRoot:deploy});
  assert.equal(verified.verified,true);
  assert.equal(verified.fileCount,2);
  // A second deployment into the same non-empty root is refused.
  assert.throws(()=>deployDistribution({distDir:dist,deployRoot:deploy}),/already exists/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('deployment refuses tampered archives, broken sums and drifted layouts',()=>{
 const root=work();
 try{
  const dist=distribution(root);
  // Tampered archive bytes: manifest verification refuses before any layout.
  const archive=join(dist,'zarc-studio-0.3.0-test-a88aca2f4eab-source.zip');
  const bytes=readFileSync(archive);
  writeFileSync(archive,Buffer.concat([bytes,Buffer.from('x')]));
  assert.throws(()=>deployDistribution({distDir:dist,deployRoot:join(root,'deploy1')}),/digest|Archive/i);
  assert.equal(existsSync(join(root,'deploy1')),false);
  // Restore, then break the sums coverage.
  writeFileSync(archive,bytes);
  const sums=join(dist,'zarc-studio-0.3.0-test-a88aca2f4eab-source.SHA256SUMS.txt');
  writeFileSync(sums,'0000000000000000000000000000000000000000000000000000000000000000  other.zip\n');
  assert.throws(()=>deployDistribution({distDir:dist,deployRoot:join(root,'deploy2')}),/SHA256SUMS/i);
  // A deployed layout that drifts from the retained manifest fails verification.
  const clean=distribution(join(root,'clean'));
  const deploy=join(root,'deploy3');
  deployDistribution({distDir:clean,deployRoot:deploy});
  writeFileSync(join(deploy,'app','entry.txt'),'drifted\n');
  assert.throws(()=>verifyDeployment({deployRoot:deploy}),/differs from the retained manifest/i);
  // Verification of a root with no deployment is refused.
  assert.throws(()=>verifyDeployment({deployRoot:join(root,'nothing')}),/no verified deployment/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});