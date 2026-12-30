#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { canonicalManifest, canonicalRecovery, OtaTestTarget } from '../services/ota-admission.mjs';

const hash = b => createHash('sha256').update(b).digest('hex');
async function boundedFile(path, limit) {
  const s = await stat(path);
  if (!s.isFile() || s.size > limit) throw Error('INPUT_TOO_LARGE_OR_NOT_FILE');
  const bytes = await readFile(path);
  if (bytes.length > limit) throw Error('INPUT_TOO_LARGE');
  return bytes;
}
const json = async p => JSON.parse((await boundedFile(p, 65536)).toString('utf8'));

// Ephemeral keys and images are generated only for the local test target.
export function demonstration() {
  const release = generateKeyPairSync('ed25519'), recovery = generateKeyPairSync('ed25519');
  const pub = k => k.publicKey.export({type:'spki',format:'pem'});
  const target = new OtaTestTarget({target:'body',releaseKeys:new Map([['release',pub(release)]]),
    recoveryKeys:new Map([['recovery',pub(recovery)]]), dependencies:{gateway:1}});
  const envelope = (bytes, pair, keyId) => ({keyId,signature:sign(null,bytes,pair.privateKey).toString('base64')});
  const image = (version,securityVersion) => {
    const bytes=Buffer.from('test-image-' + version);
    const manifest={schema:'zarc.ota.manifest/1',target:'body',version,securityVersion,
      sha256:hash(bytes),size:bytes.length,dependencies:[{target:'gateway',minSecurityVersion:1}]};
    return {bytes,manifest,signature:envelope(canonicalManifest(manifest),release,'release')};
  };
  const stage = x => target.stage(x.manifest,x.signature,x.bytes);
  const old=image('1.0.0',1), next=image('2.0.0',2);
  stage(old);target.activate();target.confirm();
  try {target.stage(next.manifest,next.signature,Buffer.from('tampered'));} catch (e) {
    if (e.message !== 'IMAGE_MISMATCH') throw e;
  }
  stage(next);target.activate();
  const token={schema:'zarc.ota.recovery/1',target:'body',from:next.manifest.sha256,
    to:old.manifest.sha256,nonce:'demo-recovery',expiresMs:2000};
  target.recover(token,envelope(canonicalRecovery(token),recovery,'recovery'),1000);
  return target.snapshot();
}

export async function runOtaTestTarget(args) {
  if (args.length === 1 && args[0] === 'demo') return demonstration();
  if (args.length !== 5 || args[0] !== 'verify')
    throw Error('Usage: ota-test-target.mjs demo | verify POLICY.json MANIFEST.json SIGNATURE.json IMAGE');
  // Policy is operator-selected and trusted. Keys are PEM public key strings.
  const [,policyPath,manifestPath,signaturePath,imagePath]=args;
  const policy=await json(policyPath);
  const target=new OtaTestTarget({...policy,releaseKeys:new Map(Object.entries(policy.releaseKeys)),
    recoveryKeys:new Map(Object.entries(policy.recoveryKeys))});
  return target.stage(await json(manifestPath),await json(signaturePath),await boundedFile(imagePath,32*1024*1024));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runOtaTestTarget(process.argv.slice(2)).then(result=>process.stdout.write(JSON.stringify(result,null,2)+'\n'))
    .catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;});
}
