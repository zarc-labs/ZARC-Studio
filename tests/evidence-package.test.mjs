// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,mkdtempSync,mkdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {generateSigningKeyPair,signPackage,packageBytes,PACKAGE_SCHEMA,PACKAGE_LABEL} from '../tools/evidence-package-sign.mjs';
import {verifyPackage,verifyPackageFile} from '../tools/evidence-package-verify.mjs';

const artifacts=()=>[
 {path:'evidence/tasks/qa-033.txt',content:Buffer.from('QA-033 -- Request required independent assessments.\nInternal executed evidence, not acceptance or physical qualification.\n')},
 {path:'evidence/tasks/acc-023.txt',content:Buffer.from('ACC-023 -- Generate a signed evidence package.\nInternal executed evidence.\n')}
];
// A fresh temporary root that materialises the bundled artefacts on disk, so the
// independent verification path re-digests real bytes exactly as it would in the
// repository.
const materialiseRoot=()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'zarc-package-root-'));
 for(const artifact of artifacts()){
  const file=path.join(dir,artifact.path);
  mkdirSync(path.dirname(file),{recursive:true});
  writeFileSync(file,artifact.content);
 }
 return dir;
};
const signed=()=>{
 const keys=generateSigningKeyPair();
 return signPackage({artifacts:artifacts(),privateKeyPem:keys.privateKeyPem,publicKeyPem:keys.publicKeyPem,signerId:'wave-signer'});
};

test('the package is generated, labelled CANDIDATE and Ed25519-signed',()=>{
 const {package:pkg}=signed();
 assert.equal(pkg.schema,PACKAGE_SCHEMA);
 assert.equal(pkg.label,PACKAGE_LABEL);
 assert.match(pkg.trust,/not a public trust chain/);
 assert.equal(pkg.manifest.artifacts.length,2);
 assert.ok(pkg.manifest.artifacts.every(artifact=>/^[a-f0-9]{64}$/.test(artifact.sha256)));
 assert.match(pkg.signature,/^[A-Za-z0-9+/]+=*$/);
 assert.equal(pkg.keySha256.length,64);
});

test('the verification round trip passes and is labelled INTERNAL',()=>{
 const {package:pkg}=signed();
 const result=verifyPackage(pkg,{rootDirectory:materialiseRoot()});
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.signatureVerified,true);
 assert.equal(result.allArtefactDigestsMatch,true);
 assert.equal(result.independent,false);
 assert.match(result.verification,/INTERNAL/);
 assert.match(result.verification,/owner decision 5/);
 assert.equal(result.artifacts,2);
});

test('signing is deterministic: the same inputs and key reproduce the same bytes',()=>{
 const keys=generateSigningKeyPair();
 const first=signPackage({artifacts:artifacts(),privateKeyPem:keys.privateKeyPem,publicKeyPem:keys.publicKeyPem,signerId:'wave-signer'});
 const second=signPackage({artifacts:artifacts(),privateKeyPem:keys.privateKeyPem,publicKeyPem:keys.publicKeyPem,signerId:'wave-signer'});
 assert.equal(packageBytes(first.package),packageBytes(second.package));
});

test('tampered artefacts, manifests and signatures are refused',()=>{
 const {package:pkg}=signed();
 // Changed artefact bytes on disk.
 const dir=materialiseRoot();
 for(const artifact of pkg.manifest.artifacts){
  writeFileSync(path.join(dir,artifact.path),'tampered content\n');
 }
 assert.equal(verifyPackage(pkg,{rootDirectory:dir}).code,'ARTEFACT_DIGEST_MISMATCH');
 // Missing artefact.
 assert.equal(verifyPackage(pkg,{rootDirectory:tmpdir()}).code,'ARTEFACT_MISSING');
 // Changed manifest content.
 const altered=JSON.parse(JSON.stringify(pkg));
 altered.manifest.artifacts[0].sha256='f'.repeat(64);
 assert.equal(verifyPackage(altered).code,'MANIFEST_DIGEST_MISMATCH');
 // Forged signature.
 const forged=JSON.parse(JSON.stringify(pkg));
 forged.signature=Buffer.alloc(64).toString('base64');
 assert.equal(verifyPackage(forged).code,'SIGNATURE_INVALID');
 // Non-candidate label.
 const claimed=JSON.parse(JSON.stringify(pkg));
 claimed.label='APPROVED';
 assert.equal(verifyPackage(claimed).code,'LABEL_MISMATCH');
});

test('a key pair mismatch and malformed packages are refused',()=>{
 const keys=generateSigningKeyPair();
 const other=generateSigningKeyPair();
 assert.throws(()=>signPackage({artifacts:artifacts(),privateKeyPem:keys.privateKeyPem,publicKeyPem:other.publicKeyPem,signerId:'wave-signer'}),/does not belong/);
 for(const bad of [null,{},[],{schema:'other'}]){
  assert.equal(verifyPackage(bad).ok,false);
 }
 assert.throws(()=>verifyPackageFile('relative/path.json'),/absolute/);
});

test('the file round trip verifies a written package',()=>{
 const dir=materialiseRoot();
 const {package:pkg}=signed();
 const file=path.join(dir,'package.json');
 writeFileSync(file,packageBytes(pkg));
 const result=verifyPackageFile(file,{rootDirectory:dir});
 assert.equal(result.ok,true,JSON.stringify(result));
});