# ZARC Studio — Visual vehicle engineering and simulation

[![Consolidated main verification](https://github.com/zarc-labs/ZARC-Studio/actions/workflows/main-verification-pilot.yml/badge.svg)](https://github.com/zarc-labs/ZARC-Studio/actions/workflows/main-verification-pilot.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
![Version: 6.0.1](https://img.shields.io/badge/version-6.0.1-green)

![ZARC Studio — visual digital twin for vehicle engineering](public-site/zarc-studio-hero.webp)

ZARC Studio is a vendor-neutral, local-first visual engineering environment
for authorized synthetic and recorded vehicle information:
software-defined vehicle (SDV) engineering, virtual vehicle exploration,
vehicle signals, electrical/electronic (E/E) architecture visualization and
reproducible software verification. The local synthetic demonstration and
virtual lab provide a starting point for students, embedded software
developers and automotive engineers. Existing engineering services are reused
directly, and the upstream [ZARC project](https://github.com/zarc-labs/ZARC)
remains a separate product with its own scope.

## Quick start

Requires Node.js 22+ and Python 3.10+.

```sh
npm ci --ignore-scripts   # installs the single admitted dependency (Babylon.js 7.54.3)
npm start                 # loopback host for the browser workspace (Python handler, uncompressed)
node tools/serve.mjs 8760 # same tree, same loopback port, gzip/brotli negotiation, no new dependency
```

Open `http://127.0.0.1:8760/` for the workspace. The browser loads its 3D
engine at runtime from `node_modules/babylonjs/babylon.js`, so the install
step is required before `npm start`. `npm start` is the declared default
(`package.json` → `productEntrypoint.default`) and it is the **unhardened**
path: the Python handler sends the module graph with no Content-Encoding, no
validator and no security headers. The trusted local host additionally
provides admitted runtime and native storage operations, and it is the
hardened serving path — measured 2026-12-24 over the admitted module graph:
3,491,874 bytes identity against 840,097 brotli (75.9% less), a content-digest
ETag that answers a reload with a bodyless 304, and a Content-Security-Policy
on every response (the runtime engine
is never vendored, and the dependency step above is
`npm ci --ignore-scripts`). That 2026-12-24 pair excludes
`node_modules/babylonjs/babylon.js`; re-derived 2026-12-25 from the host's own
allowlist it is 136 files / 12,681,787 identity bytes against 3,879,767 as the
host actually serves them, and a live browser first load through the running
host is 1,974,697 wire bytes against 10,132,664 decoded
([getting started](docs/getting-started.md)).
That path is `npm run start:workspace`. Promoting it to the documented default is a
product-entrypoint change that `tools/dependency-change-gate.mjs` reserves to
an OWNER approval record, and it needs operator arguments the plain quick start
does not supply; no such record exists, so the numbers are stated here and the
default is unchanged. Usage boundaries and server-safety qualifications
are collected in [status and claims](docs/status-and-claims.md).

The compressing form of that loopback server is the documented path for a first
load, and the browser leg of CI now starts it. Measured 2026-12-25 in this
checkout by a live Playwright chromium navigation to
`http://127.0.0.1:8760/` (Resource Timing over the eager first load, not a
static import graph): `python -m http.server` answered 113 responses with
`Content-Encoding` absent on every one, 10,132,664 bytes decoded and the same
10,132,664 bytes on the wire; `node tools/serve.mjs 8760` answered those same
113 responses with `Content-Encoding: br`, the same 10,132,664 decoded bytes
carried as 2,016,598 wire bytes (2,050,198 including response headers) — 80.1%
fewer bytes. A socket-level census of the whole served graph
(`node tools/first-load-census.mjs --with-server=python,serve`) agrees: 116
unique GETs, 10,292,924 B identity against 2,489,842 B gzip (75.8% less) and
2,052,669 B brotli (80.1% less). What did **not** improve on this host:
`studio-renderer-ready` measured 2,725 ms uncompressed against 3,035 ms
compressed in the same single run, so the byte saving is not claimed as a
latency win on loopback — it is a transfer saving, and it is what makes the
payload survivable on a throttled or remote host. `tools/browser-smoke.mjs`
records the negotiated state per source and refuses a server that advertises
compression and then returns identity; `tests/dev-server-compression.test.mjs`
pins the 3 MB acceptance and the CI serve command.

## Features

- Eleven integrated engineering perspectives with shared project/ECU selection:
  authored fictional vehicle geometry, bounded local glTF/GLB import,
  synthetic simulation, recording and replay inspection, project storage and
  builds, requirements and verification — see
  [implementation scope](docs/next-generation-implementation-increment-01.md)
  and [features](docs/features.md).
- [Extension SDK](docs/extensions.md), [signal and timing
  contracts](docs/signals.md), [virtual vehicle](docs/simulation.md).
- [UX](docs/experience.md), [trust and privacy](docs/trust.md),
  [verification](docs/verification.md).
- Offline recipient delivery preview CLI — see
  [status and claims](docs/status-and-claims.md#offline-recipient-delivery-preview).
- Optional trusted [Source Workbench](docs/source-workbench-candidate.md)
  for bounded clangd symbol queries, native portable-runtime compilation and
  local GDB debugging.
- [Native runtime bridge](runtime/README.md) for revision-pinned upstream
  ZARC execution on a Linux host.

## Genesis guided evaluation

Use the existing Demo Center and its six-node Genesis project for the
[local synthetic evaluator walkthrough](docs/virtual-demo-coverage.md#genesis-evaluator-walkthrough-local-synthetic-candidate).
It documents the guided virtual controller comparison, report export and
restoration; it is not normative OAIF conformance or a hardware demonstration.

## OAIF contract consumption

A declaration in the pinned `oaif/3.0.0` format can be checked offline against the OAIF 6.0.0 candidate bytes carried by
`studio/oaif5-authority.mjs`: load it in the Measurement page's OAIF panel, or run
`node tools/oaif5-consume.mjs <inspect|canonical|admit> <file> [member] [--source-sha256 <hex>]`.
The revision this carrier was built from is [docs/oaif-6.0.0-release-pin.json](docs/oaif-6.0.0-release-pin.json),
and [docs/oaif-offline-review-inspection.md](docs/oaif-offline-review-inspection.md) covers the separate
historical review-record path. That pin records consumer cutover `NOT_AUTHORIZED`, normative admission
`false`, release authorisation `NOT_GRANTED`, rights clearance `NOT_RECORDED`, independent review
`NOT_RUN` and qualification `NOT_RUN`; nothing here claims a runtime cutover, an acceptance or a
qualification, and the carrier states those refusals rather than inventing replacements.

## Architecture

- [System architecture](docs/architecture.md), [technology
  decisions](docs/decisions.md), [platform stack](docs/platform-stack.md).
- Layered source (`core/`, `contracts/`, `cli/`, `lab/`, `services/`)
  mirrored into the generated [sdk/](sdk/) package with per-file digests in
  [sdk/sdk-manifest.json](sdk/sdk-manifest.json).
- Browser workspace (`studio/`) plus the trusted Node loopback host
  (`desktop/`); see [ADR-002](docs/adr/ADR-002-browser-node-loopback.md).

## Status, scope and claims

ZARC Studio 6.0.1 is the product declaration of the frozen engineering baseline
recorded in this repository. It supersedes the `3.0.0`, `3.0.1`, `4.0.0` and
`6.0.0` declarations of the same baseline: all five name the same engineering
content, 6.0.1 adds no feature and no qualification, and none of those four
superseded declarations was ever published as a GitHub Release. The authority
moved from `6.0.0` to the value in the badge above on 2026-12-31, under the owner
decision of that date to publish `v6.0.1` GitHub Releases for ZARC and ZARC-Studio
at their post-Genesis green tips; the tag was cut at the green revision on
2026-12-31, so **the annotated tag `v6.0.1` and a GitHub Release naming it exist**,
and the tag object, target commit, release id, asset digests and the verdict that
authorised them are recorded — with their re-measurement commands — in
[evidence/release-publication-register-2026-12-24.json](evidence/release-publication-register-2026-12-24.json),
which is the authority for this paragraph rather than this sentence. Its version is
declared in exactly one place — the top-level `version`
field of
[package.json](package.json) — and every other product-version site either
derives from it (`package-lock.json`, `sdk/sdk-manifest.json`,
`docs/software-bill-of-materials.json`) or is validated against it by
[tests/product-version-authority.test.mjs](tests/product-version-authority.test.mjs).
Tagging and publication are separate, owner-gated steps, and both were taken for
`6.0.1` on 2026-12-31 in that order: the Consolidated main verification push run
`52893921838` concluded green at exactly the commit the tag names before the tag or
the Release was created. What publication does not supply is a binary product: no
installer, package-registry entry, update channel or signature exists for `6.0.1`,
and its Release distributes an unsigned source archive. For the superseded `6.0.0`
only the first step was taken — no Release and no signature exists for `v6.0.0` —
and `v1.0.0` remains published and immutable, so two unsigned source distributions
are published for this repository. A tag asserts none of those things.
It is not
an independently reviewed release (independent review
NOT RUN), carries no ZARC conformance or certification claim, and no hardware
target or platform qualification is claimed by it. All status, qualification and
claim-limiting statements are collected verbatim in
[docs/status-and-claims.md](docs/status-and-claims.md).

Continuous integration is Linux-only. Every `runs-on:` declaration under
`.github/workflows/` names an Ubuntu runner and no Windows or macOS job exists,
so no verdict this repository produces qualifies a non-Linux host. Test files
that cannot execute off Linux carry a platform skip rather than failing
(`tests/runtime-bridge.test.mjs:13` is `{skip:process.platform!=='linux'}`), so
a green verdict is silent about them; the recorded skip sites are disclosed in
[the omission register](docs/governance/test-skip-disclosure-2026-12-19.json). A
Windows or multi-monitor office deployment is therefore unverified. See
[platform stack](docs/platform-stack.md).

Reopening a project restores validated configurations, not session work:
notes, local source text, recordings, captures, drafts and layout are
deliberately outside the persisted scope, and Studio names whatever is at
risk in a visible footer warning plus the close, replace and install
prompts. Optional browser recovery and the scratch checkpoint are opt-in and
configuration-limited. See [session state and
restart](docs/project-storage.md#session-state-and-restart).

## Desktop candidate

The native Electron shell is candidate-only: `package.json` keeps `main` at
`desktop/native-shell.mjs` and declares `mainStatus: candidate-only`.
`npm run start:desktop-candidate` requires an operator-supplied Electron
executable, and Electron binary admission is pending owner review, so the
candidate cannot start from a clean clone and is not qualified. See
[desktop setup](desktop/README.md) and
[status and claims](docs/status-and-claims.md).

## Project status and documentation

- [Generated requirements](docs/requirements.md) ·
  [generated task dashboard](docs/studio-progress.md) ·
  [feature-status snapshot](docs/feature-status.md)
- [Internal agent working state](docs/internal/master-todo.md), generated
  from [the task register](requirements/tasks.json), and
  [task progress](docs/studio-progress.md)
- [Vision and scope](docs/vision.md) · [roadmap](docs/roadmap.md) ·
  [governance](docs/governance.md) · [operations](docs/operations.md) ·
  [interoperability](docs/interoperability.md) ·
  [risk register](docs/risks.md)
- [Official public information
  site](https://zarc-labs.github.io/ZARC-Studio/) (static project
  information) · [ZARC engineering portal](https://zarc-labs.github.io/ZARC/)
  · [ZARC Labs organization](https://github.com/zarc-labs)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The test suite runs with
`npm test`. New dependencies require review under the
[dependency admission policy](docs/licences.md).

## Licensing

Eligible first-party ZARC Studio material is governed by
[Apache License 2.0](LICENSE). Existing third-party code, assets,
dependencies and applicable notices retain their original terms; see
[dependency licences](docs/licences.md).

[Feature status](docs/feature-status.md) · [Internal verification
evidence](evidence/README.md) · [Trace register](requirements/trace.json) ·
[Status and claims](docs/status-and-claims.md)