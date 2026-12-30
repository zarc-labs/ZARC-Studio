# Portable evidence packages

The host-side tool creates and independently checks a versioned JSON envelope.
Its SHA-256 binds the canonical payload and manifest. A self-consistent envelope
can be rewritten by anyone who controls it. Obtain the expected package digest
through an independent trusted channel and pass it with `--pin` to detect such
rewrites. This tool does not authenticate a producer, sign a package, approve
acceptance or certify a vehicle.

```sh
node tools/evidence-package.mjs pack input.json > package.json
node tools/evidence-package.mjs verify package.json
node tools/evidence-package.mjs verify package.json --pin <trusted-sha256> --artifacts <directory>
node tools/evidence-package.mjs mission mission-export.json <session-id> <studio-commit-sha> > projected.json
node --test tests/sdv-evidence-envelope.test.mjs
```

The artifact directory contains files named exactly by their bounded artifact
IDs. Verification checks the declared length and SHA-256 of every declared
artifact when the directory is supplied. Without it, only the envelope is
checked. Inputs and individual artifact files are limited to 32 MiB.
Commands return 0 for consistent output and 2 on refusal.

The existing repository Ed25519 candidate signer and verifier can also protect
the envelope file. Generate and protect keys outside the repository using the
existing `tools/evidence-package-sign.mjs keygen` command, then run

```sh
node tools/sdv-evidence-signature.mjs sign envelope.json private.pem public.pem signer-id > signed.json
node tools/sdv-evidence-signature.mjs verify signed.json <envelope-directory> <trusted-key-sha256>
```

The signed manifest binds the envelope basename and bytes. The verifier requires
an independently obtained public-key fingerprint and checks the envelope
itself after verifying the signature. Verify the envelope's underlying artifact
bytes separately with `--artifacts` when they are available. Key custody and
authorization remain operator responsibilities.

## Input dialect

An input contains `session`, `studioRevision` (40 lowercase hex), 
`upstreamRevision` (40 lowercase hex or null), and arrays `sources`, `events`,
`checks` and `artifacts`. Sources contain `id`, `origin` (NATIVE, SIMULATED,
REPLAY, SUPPLIED or PLANNED), `revision` and `artifactSha256`. Native sources
require both a revision and a digest declared in the artifact inventory. Other
sources may use null for either. Events contain increasing integer `sequence`,
nonnegative integer `timeMs`, `source`, `kind` and `cause` (an earlier sequence
or null). Supported kinds are LIFECYCLE, SIGNAL, FRAME, FAULT, RECOVERY, UPDATE,
CHECK, COMMAND and OTHER. Checks contain `id`, `status` (PASS, FAIL, SKIPPED,
NOT_RUN or INCOMPLETE) and `source` (an ID or null). Artifacts contain `id`,
`sha256` and byte count `bytes`. IDs use a bounded ASCII token format.

The mission projection exports only event categories and logical times and
marks the source SIMULATED. It deliberately omits command arguments, arbitrary
text, paths and raw captures. It does not infer native provenance or test
verdicts. Use an authorized host exporter to supply independently captured
native observations and the matching artifact inventory. This closed schema
reduces accidental disclosure. Review identifiers and exported files before
sharing because identifiers can still contain sensitive information.

The verifier reports source origin declarations and check counts, including
skips and failures. A CONSISTENT result describes integrity only. Native origin
declarations, source authenticity, execution and acceptance require separate
trusted evidence. Raw artifacts should remain in the appropriate access
boundary.
