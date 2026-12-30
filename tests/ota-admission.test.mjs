// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { canonicalManifest, canonicalRecovery, OtaTestTarget } from '../services/ota-admission.mjs';

const hash = b => createHash('sha256').update(b).digest('hex');
function fixture() {
  const release = generateKeyPairSync('ed25519'), recovery = generateKeyPairSync('ed25519');
  const target = new OtaTestTarget({target:'body', releaseKeys:new Map([['release',release.publicKey.export({type:'spki',format:'pem'})]]),
    recoveryKeys:new Map([['recovery',recovery.publicKey.export({type:'spki',format:'pem'})]]), dependencies:{gateway:3}});
  const envelope = (bytes, pair, keyId) => ({keyId,signature:sign(null,bytes,pair.privateKey).toString('base64')});
  const image = (v, sec) => {
    const bytes = Buffer.from('firmware-' + v);
    const manifest = {schema:'zarc.ota.manifest/1',target:'body',version:v,securityVersion:sec,
      sha256:hash(bytes),size:bytes.length,dependencies:[{target:'gateway',minSecurityVersion:3}]};
    return {bytes,manifest,signature:envelope(canonicalManifest(manifest),release,'release')};
  };
  const stage = x => target.stage(x.manifest,x.signature,x.bytes);
  const token = (from,to,nonce='recovery-1',expiresMs=1000) => {
    const value = {schema:'zarc.ota.recovery/1',target:'body',from,to,nonce,expiresMs};
    return [value,envelope(canonicalRecovery(value),recovery,'recovery')];
  };
  return {target,image,stage,token,envelope,release};
}
test('signed images activate, confirm and recover with bound authorization', () => {
  const f=fixture(), a=f.image('1.0.0',1), b=f.image('2.0.0',2);
  f.stage(a); f.target.activate(); f.target.confirm();
  f.stage(b); f.target.activate();
  assert.equal(f.target.snapshot().active.sha256,b.manifest.sha256);
  const [token,sig]=f.token(b.manifest.sha256,a.manifest.sha256);
  assert.throws(()=>f.target.recover(token,sig,1001),/RECOVERY_NOT_AUTHORIZED/);
  assert.equal(f.target.recover(token,sig,999).active.sha256,a.manifest.sha256);
  assert.throws(()=>f.target.recover(token,sig,999),/NO_RECOVERY_IMAGE/);
});
test('rejects tampering, incompatible targets, dependencies and unknown keys', () => {
  const f=fixture(), a=f.image('1.0.0',1);
  f.stage(a);
  assert.throws(()=>f.target.stage(a.manifest,a.signature,Buffer.from('bad')),/IMAGE_MISMATCH/);
  assert.throws(()=>f.target.activate(),/NO_ADMITTED_STAGE/);
  assert.throws(()=>f.target.stage({...a.manifest,version:'9.0.0'},a.signature,a.bytes),/SIGNATURE_REJECTED/);
  assert.throws(()=>f.target.stage(a.manifest,{...a.signature,keyId:'other'},a.bytes),/UNTRUSTED_KEY/);
  for (const [changes,reason] of [[{target:'other'},/TARGET_MISMATCH/],
    [{dependencies:[{target:'gateway',minSecurityVersion:4}]},/DEPENDENCY_MISMATCH/]]) {
    const m={...a.manifest,...changes};
    assert.throws(()=>f.target.stage(m,f.envelope(canonicalManifest(m),f.release,'release'),a.bytes),reason);
  }
});
test('confirmation raises the floor, recovery requires separate authority and never lowers it', () => {
  const f=fixture(), a=f.image('1.0.0',1), b=f.image('2.0.0',2);
  f.stage(a);f.target.activate();f.target.confirm();f.stage(b);f.target.activate();f.target.confirm();
  assert.throws(()=>f.stage(a),/ANTI_ROLLBACK/);
  const [token,sig]=f.token(b.manifest.sha256,a.manifest.sha256);
  assert.throws(()=>f.target.recover(token,{...sig,keyId:'release'},10),/UNTRUSTED_KEY/);
  f.target.recover(token,sig,10);
  assert.equal(f.target.snapshot().securityFloor,2);
  assert.throws(()=>f.stage(a),/ANTI_ROLLBACK/);
});
test('canonicalization rejects ambiguous fields and dependency duplicates', () => {
  const f=fixture(), a=f.image('1.0.0',1);
  assert.throws(()=>canonicalManifest({...a.manifest,extra:true}),/INVALID_MANIFEST/);
  assert.throws(()=>canonicalManifest({...a.manifest,dependencies:[...a.manifest.dependencies,...a.manifest.dependencies]}),/INVALID_DEPENDENCY/);
  assert.deepEqual(canonicalManifest({...a.manifest,dependencies:[{minSecurityVersion:3,target:'gateway'}]}),canonicalManifest(a.manifest));
});
