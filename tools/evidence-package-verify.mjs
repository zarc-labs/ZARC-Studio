/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// ACC-024 — Independent verification path for the signed evidence package
// (owner decision 2026-12-17, decision 4 for signing, decision 5 for the
// verification label).
//
// This is a SEPARATE verification tool: it shares no code with the signing
// tool and re-derives every digest and signature check from the stored package
// and the artefact bytes on disk. Per decision 5 no external independent
// verifier exists, so the result is labelled INTERNAL verification; it verifies
// integrity and authorship within the local environment and claims no external
// independence and no public trust chain.
//
// Tamper detection: a changed artefact byte, a changed manifest, a broken
// digest chain or a forged signature is refused with a stated reason and a
// non-zero exit.
//
// Usage:
//   node tools/evidence-package-verify.mjs <package.json> [--root <dir>]
import {existsSync,readFileSync,statSync} from 'node:fs';
import {createHash,createPublicKey,verify} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const VERIFY_SCHEMA = 'zarc-studio.evidence-package-verification/1';
export const PACKAGE_SCHEMA = 'zarc-studio.evidence-package/1';

const MAX_PACKAGE_BYTES = 4_000_000;
const MAX_ARTIFACT_BYTES = 2_000_000;
const MAX_ARTIFACTS = 64;

const digest = value => createHash('sha256').update(value).digest('hex');
const refuse = (code, reason) => ({ ok: false, code, reason, verification: 'INTERNAL', independent: false });

export function verifyPackage(pkg, { rootDirectory = root } = {}) {
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return refuse('MALFORMED_PACKAGE', 'the package is not an object');
  if (pkg.schema !== PACKAGE_SCHEMA) return refuse('SCHEMA_MISMATCH', 'the package does not carry the evidence package schema');
  if (pkg.label !== 'CANDIDATE') return refuse('LABEL_MISMATCH', 'only CANDIDATE-labelled packages are admitted by this tool');
  if (typeof pkg.publicKeyPem !== 'string' || !pkg.publicKeyPem.includes('-----BEGIN PUBLIC KEY-----'))
    return refuse('MISSING_PUBLIC_KEY', 'the package must carry the signing public key PEM');
  if (typeof pkg.signerId !== 'string' || !pkg.signerId.trim() || pkg.signerId.length > 64)
    return refuse('MISSING_SIGNER', 'the package must name its signer');
  if (typeof pkg.manifestSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(pkg.manifestSha256))
    return refuse('MISSING_MANIFEST_DIGEST', 'the package must carry the manifest sha256');
  if (typeof pkg.signature !== 'string') return refuse('MISSING_SIGNATURE', 'the package must carry a signature');
  let signatureBytes;
  try { signatureBytes = Buffer.from(pkg.signature, 'base64'); } catch { return refuse('MALFORMED_SIGNATURE', 'the signature is not base64'); }
  if (signatureBytes.length !== 64 || signatureBytes.toString('base64') !== pkg.signature)
    return refuse('MALFORMED_SIGNATURE', 'the signature is not a canonical 64-byte Ed25519 signature');
  const manifest = pkg.manifest;
  if (!manifest || manifest.schema !== PACKAGE_SCHEMA || manifest.label !== 'CANDIDATE')
    return refuse('MANIFEST_MISMATCH', 'the manifest does not carry the package schema and candidate label');
  if (manifest.signerId !== pkg.signerId) return refuse('SIGNER_MISMATCH', 'the manifest signer differs from the package signer');
  if (!Array.isArray(manifest.artifacts) || manifest.artifacts.length < 1 || manifest.artifacts.length > MAX_ARTIFACTS)
    return refuse('ARTIFACT_COUNT', 'the manifest must list between 1 and 64 artefacts');
  if (new Set(manifest.artifacts.map(artifact => artifact?.path)).size !== manifest.artifacts.length)
    return refuse('DUPLICATE_ARTEFACT', 'the manifest repeats an artefact path');
  // Re-derive the manifest digest from canonical bytes, exactly as the signing
  // tool defines them, without importing the signing tool.
  const bytes = Buffer.from(JSON.stringify({
    schema: manifest.schema,
    label: manifest.label,
    signerId: manifest.signerId,
    keySha256: manifest.keySha256,
    artifacts: manifest.artifacts.map(artifact => ({ path: artifact.path, sha256: artifact.sha256, bytes: artifact.bytes }))
  }), 'utf8');
  if (digest(bytes) !== pkg.manifestSha256) return refuse('MANIFEST_DIGEST_MISMATCH', 'the manifest bytes do not reproduce the recorded manifest sha256');
  let publicKey;
  try { publicKey = createPublicKey(pkg.publicKeyPem); } catch { return refuse('INVALID_PUBLIC_KEY', 'the stored public key PEM is not readable'); }
  if (publicKey.asymmetricKeyType !== 'ed25519') return refuse('UNSUPPORTED_KEY', 'only Ed25519 keys are admitted by this verification path');
  if (typeof manifest.keySha256 !== 'string' || digest(publicKey.export({ type: 'spki', format: 'der' })) !== manifest.keySha256)
    return refuse('KEY_FINGERPRINT_MISMATCH', 'the manifest key fingerprint does not match the stored public key');
  if (!verify(null, bytes, publicKey, signatureBytes)) return refuse('SIGNATURE_INVALID', 'the signature does not verify against the manifest bytes');
  // Every bundled artefact is re-digested from the bytes actually on disk.
  for (const artifact of manifest.artifacts) {
    if (typeof artifact.path !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(artifact.path) || path.isAbsolute(artifact.path) ||
        artifact.path.split('/').includes('..'))
      return refuse('ARTEFACT_PATH', 'an artefact path is outside the bounded repository-relative profile');
    const file = path.join(rootDirectory, artifact.path);
    if (!existsSync(file)) return refuse('ARTEFACT_MISSING', 'the bundled artefact is absent: ' + artifact.path);
    const { size } = statSync(file);
    if (size > MAX_ARTIFACT_BYTES) return refuse('ARTEFACT_TOO_LARGE', 'the bundled artefact exceeds the published bound: ' + artifact.path);
    const content = readFileSync(file);
    if (content.length !== artifact.bytes || digest(content) !== artifact.sha256)
      return refuse('ARTEFACT_DIGEST_MISMATCH', 'the artefact bytes do not reproduce the recorded digest: ' + artifact.path);
  }
  return {
    ok: true,
    schema: VERIFY_SCHEMA,
    verification: 'INTERNAL — verified by repository tooling within the local environment; no external independent verifier was engaged (owner decision 5)',
    independent: false,
    trust: 'integrity and authorship within the local environment; not a public trust chain',
    signerId: pkg.signerId,
    keySha256: manifest.keySha256,
    manifestSha256: pkg.manifestSha256,
    artifacts: manifest.artifacts.length,
    signatureVerified: true,
    allArtefactDigestsMatch: true
  };
}

export function verifyPackageFile(file, { rootDirectory = root } = {}) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('an explicit absolute package path is required');
  if (!existsSync(file)) throw Error('the package file does not exist');
  const { size } = statSync(file);
  if (size > MAX_PACKAGE_BYTES) throw Error('the package file exceeds the published bound');
  let pkg;
  try { pkg = JSON.parse(readFileSync(file, 'utf8')); } catch { return refuse('MALFORMED_PACKAGE', 'the package file is not valid JSON'); }
  return verifyPackage(pkg, { rootDirectory });
}

function main(argv) {
  const [file, ...rest] = argv;
  let rootDirectory = root;
  if (rest[0] === '--root') {
    rootDirectory = rest[1];
    if (typeof rootDirectory !== 'string' || !path.isAbsolute(rootDirectory)) throw Error('--root needs an absolute directory');
  }
  const result = verifyPackageFile(file, { rootDirectory });
  process.stdout.write(JSON.stringify(result, null, 1) + '\n');
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error('Verification refused: ' + error.message); process.exitCode = 1; }
}