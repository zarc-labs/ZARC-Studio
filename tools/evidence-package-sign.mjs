/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// ACC-023 — Signed evidence package generation (owner decision 2026-12-17,
// decision 4: Ed25519 signing with locally generated keys, following the
// requirements/artifact-signature.mjs and tools/measurement-review.mjs
// patterns).
//
// Bundles evidence artefacts, digests each one, builds a canonical manifest and
// signs it with an Ed25519 key generated per environment. Keys are never
// committed (the signing-keys/ directory is git-ignored). Signed packages are
// labelled CANDIDATE: signing establishes integrity and authorship within the
// local environment, not a public trust chain.
//
// Ed25519 signing is deterministic, so a second run with the same inputs and
// key reproduces the same package bytes.
//
// Usage:
//   node tools/evidence-package-sign.mjs keygen <dir>
//   node tools/evidence-package-sign.mjs sign <out.json> <private-key.pem> <signer-id> <artifact...>
import {existsSync,readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {createHash,createPrivateKey,createPublicKey,generateKeyPairSync,sign} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const PACKAGE_SCHEMA = 'zarc-studio.evidence-package/1';
export const PACKAGE_LABEL = 'CANDIDATE';
export const KEY_DIR = path.join(root, 'signing-keys');

const MAX_ARTIFACT_BYTES = 2_000_000;
const MAX_ARTIFACTS = 64;

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= 64 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const digest = value => createHash('sha256').update(value).digest('hex');
const relative = value => typeof value === 'string' && value.length <= 256 && !path.isAbsolute(value) &&
  !value.split(/[\\/]/).includes('..') && /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(value);

export function generateSigningKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' })
  };
}

// Explicit stable field order: the manifest digest covers exactly these bytes.
export function manifestBytes(manifest) {
  return Buffer.from(JSON.stringify({
    schema: manifest.schema,
    label: manifest.label,
    signerId: manifest.signerId,
    keySha256: manifest.keySha256,
    artifacts: manifest.artifacts.map(artifact => ({ path: artifact.path, sha256: artifact.sha256, bytes: artifact.bytes }))
  }), 'utf8');
}

export function signPackage({ artifacts, privateKeyPem, signerId, publicKeyPem }) {
  require(Array.isArray(artifacts) && artifacts.length >= 1 && artifacts.length <= MAX_ARTIFACTS, 'the package must bundle between 1 and 64 artefacts');
  require(id(signerId), 'signerId must be a bounded identifier');
  require(typeof privateKeyPem === 'string' && privateKeyPem.includes('-----BEGIN PRIVATE KEY-----'), 'a private key PEM is required');
  require(typeof publicKeyPem === 'string' && publicKeyPem.includes('-----BEGIN PUBLIC KEY-----'), 'a public key PEM is required');
  // The declared public half must be the public half of the signing private key.
  const publicKey = createPublicKey(createPrivateKey(privateKeyPem));
  require(publicKey.export({ type: 'spki', format: 'pem' }) === publicKeyPem, 'the public key does not belong to the signing private key');
  const manifestArtifacts = artifacts.map(artifact => {
    const artifactPath = typeof artifact === 'string' ? artifact : artifact.path;
    const content = typeof artifact === 'string' ? readFileSync(path.join(root, artifactPath)) : artifact.content;
    require(Buffer.isBuffer(content) && content.length <= MAX_ARTIFACT_BYTES, 'every artefact must be bounded regular bytes');
    require(relative(artifactPath), 'artifact paths must be repository-relative without traversal');
    return { path: artifactPath, sha256: digest(content), bytes: content.length };
  });
  if (new Set(manifestArtifacts.map(artifact => artifact.path)).size !== manifestArtifacts.length) fail('duplicate artifact path');
  // The key fingerprint commits to the DER public key, the same fingerprint the
  // independent verification path recomputes.
  const manifest = { schema: PACKAGE_SCHEMA, label: PACKAGE_LABEL, signerId, keySha256: digest(publicKey.export({ type: 'spki', format: 'der' })), artifacts: manifestArtifacts };
  const bytes = manifestBytes(manifest);
  const signature = sign(null, bytes, createPrivateKey(privateKeyPem)).toString('base64');
  return {
    package: {
      schema: PACKAGE_SCHEMA,
      label: PACKAGE_LABEL,
      trust: 'CANDIDATE — signing establishes integrity and authorship within the local environment, not a public trust chain',
      signerId,
      keySha256: manifest.keySha256,
      publicKeyPem,
      manifest,
      manifestSha256: digest(bytes),
      signature
    },
    manifestBytes: bytes
  };
}

export function packageBytes(pkg) {
  return JSON.stringify(pkg, null, 1) + '\n';
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'keygen') {
    const [dir] = rest;
    require(typeof dir === 'string' && path.isAbsolute(dir), 'keygen needs an explicit absolute directory');
    require(!existsSync(path.join(dir, 'signing-private.pem')), 'refusing to overwrite an existing signing key');
    const keys = generateSigningKeyPair();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const privatePath = path.join(dir, 'signing-private.pem');
    writeFileSync(privatePath, keys.privateKeyPem, { mode: 0o600 });
    writeFileSync(path.join(dir, 'signing-public.pem'), keys.publicKeyPem);
    console.log(`wrote ${privatePath} and signing-public.pem; the private key is never committed`);
    return;
  }
  if (command === 'sign') {
    const [out, keyPath, signerId, ...artifactPaths] = rest;
    require(typeof out === 'string' && path.isAbsolute(out), 'sign needs an explicit absolute output path');
    require(typeof keyPath === 'string' && path.isAbsolute(keyPath) && existsSync(keyPath), 'sign needs an existing absolute private key path');
    require(artifactPaths.length >= 1, 'sign needs at least one artefact path');
    const publicKeyPath = path.join(path.dirname(keyPath), 'signing-public.pem');
    require(existsSync(publicKeyPath), 'sign needs the matching signing-public.pem beside the private key');
    const { package: pkg } = signPackage({
      artifacts: artifactPaths,
      privateKeyPem: readFileSync(keyPath, 'utf8'),
      publicKeyPem: readFileSync(publicKeyPath, 'utf8'),
      signerId
    });
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, packageBytes(pkg));
    console.log(`wrote ${out}: ${pkg.manifest.artifacts.length} artefacts, manifest sha256 ${pkg.manifestSha256}, label ${pkg.label}`);
    return;
  }
  throw Error('Usage: node tools/evidence-package-sign.mjs keygen <dir> | sign <out.json> <private.pem> <signer-id> <artifact...>');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error('Signing refused: ' + error.message); process.exitCode = 1; }
}