# Optional self-hosted deployment (PKG-020)

This document describes the optional self-hosted deployment path for ZARC
Studio source distributions. It is grounded in the existing offline-install
evidence pattern (`tools/verify-offline-install.sh`): every deployed byte is
verified against the deterministic distribution manifest and SHA256SUMS before
the layout is materialised, the deployment records stage/exit-code evidence
files, and post-deployment verification re-checks every deployed digest.

This is a static verified layout only. There is no daemon, service registration,
network fetch, platform signing or product acceptance claim. The distribution
itself remains the unsigned, reproducible source distribution produced by
`tools/w3-delivery-package.mjs` (see `docs/wp03-native-release-verification.md`
for the native candidate release process and owner decision 2026-12-17 item 4
for Ed25519 candidate artifact signing).

## Deployment layout

```
DEPLOY_ROOT/
  app/                          deployed distribution tree (verified bytes)
  evidence/
    deployment-receipt.json     what was deployed, with digests and status
    deployment-manifest.json    the retained distribution manifest
    stage.txt                   final stage of the deployment run
    exit-code.txt               exit code of the deployment run
    archive-sha256.txt          archive digest line as recorded in SHA256SUMS
```

## Deploying

From the repository root, with a directory holding one built distribution
(`*-source.zip`, `*.manifest.json`, `*.SHA256SUMS.txt`):

    node tools/self-host-deploy.mjs deploy --dist DIST_DIR --root DEPLOY_ROOT

The tool refuses when:

- the distribution directory holds no built distribution;
- the archive digest does not match the manifest, or an entry digest differs;
- SHA256SUMS does not cover the archive;
- the deployment root already exists and is not empty (an existing deployment
  is never overwritten; remove or replace it through a separately authorized
  operator action).

## Verifying an existing deployment

    node tools/self-host-deploy.mjs verify --root DEPLOY_ROOT

Verification recomputes every deployed file digest against the retained
manifest and refuses any drift, missing file or coverage difference.

## Honest scope

- A successful receipt says `DEPLOYED_VERIFIED` with `signing: NOT_SIGNED`;
  deployment of a signed candidate (PKG-011/CI-026/REL-019 Ed25519 records)
  adds local integrity and authorship information only, not a public trust
  chain.
- No container image, service, auto-update or platform installation is claimed
  (container distribution is PKG-019; verified updates are PKG-014).
- Product acceptance remains NOT RUN.