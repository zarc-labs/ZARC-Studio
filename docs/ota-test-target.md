# Signed OTA test target

The trusted Node module `services/ota-admission.mjs` implements a host-side
test target with two image slots. It validates real bytes and Ed25519
signatures. It does not flash a device, deploy a process or implement Uptane.
The existing browser Mission OTA controls remain a behavioral simulation.

Run the local signed demonstration:

    node cli/ota-test-target.mjs demo
    node --test tests/ota-admission.test.mjs

The demo creates ephemeral release and recovery keys, stages and confirms an
initial image, rejects a tampered image, activates a second image and recovers
with a separately signed authorization. Its JSON output is host-test evidence.
It never persists private keys.

An operator can validate an externally prepared image without activating it:

    node cli/ota-test-target.mjs verify POLICY.json MANIFEST.json SIGNATURE.json IMAGE

The operator must select and protect the policy. Its JSON contains `target`,
`releaseKeys` and `recoveryKeys` as objects mapping key IDs to PEM public-key
strings, `dependencies` as target-to-security-version numbers and optional
`securityFloor`. The signature envelope contains `keyId` and a canonical
base64 Ed25519 signature. Sign the bytes returned by `canonicalManifest`.

The closed manifest schema is `zarc.ota.manifest/1` with target, version
(three numeric components), securityVersion (nonnegative integer), sha256
(lowercase hex), size (bytes, at most 32 MiB), and dependencies. Each dependency
has target and minSecurityVersion. Canonicalization orders fields and sorts
dependencies by target. Recovery authorization uses a separate key set and
`canonicalRecovery` with schema `zarc.ota.recovery/1`, target, from and to
image digests, nonce and expiresMs. The trusted caller supplies the current
time. Recovery must match the active and previous images and never lowers the
confirmed security floor.

The API exposes stage, activate, confirm, recover and snapshot. A failed
replacement clears any staged image. Confirmation advances the security floor.
The event buffer is bounded and reports dropped events. The caller must
persist and protect the floor, used nonces, keys and slot state before a
production implementation can provide crash-safe anti-rollback. The current
test target is in-memory and resets on process exit. Device installation,
power-loss recovery, key rotation/revocation, authenticated UI routing and
standards qualification require separate integration and verification.

