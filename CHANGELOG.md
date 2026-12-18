# Changelog

All deterministic, versioned artifacts of this repository are documented here.
**No product has been released.** Nothing below is a release, a qualification
or an owner acceptance; entries record what was actually built and committed,
with the evidence that produced it. The package version is `0.3.0-rc.1`
(`package.json`). Tags: `pre-1.0.0` (pre-1.0.0 placeholder) and
`v0.3.0-candidate` (engineering candidate at `77bfac4e`, 2026-12-17 — not a
product release; signed with a locally generated key, trust LOCAL ENVIRONMENT
ONLY; product acceptance NOT RUN; see
`docs/governance/release-publication-prep-2026-12-17.md`).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Repository-wide `.gitattributes` enforcing LF line endings (`* text=auto
  eol=lf` with explicit text and binary rules); the index was renormalized so
  the 327 tracked files that carried CRLF now store LF (PR #714).
- `.pytest_cache/` entry in `.gitignore`.
- `SPDX-FileCopyrightText: © 2024-2026 ZARC Labs` lines adjacent to every
  first-party SPDX identifier (REUSE order: identifier first, copyright
  second; PR #716).
- Full two-line SPDX headers on the ~463 first-party source files that
  previously carried none (PR #716).

### Changed

- `package.json` version moved from `0.3.0-draft` to `0.3.0-rc.1`: a valid
  SemVer prerelease (`draft` is not a numeric/identifier ordering-stable tag;
  ASCII prerelease ordering placed it above `candidate`). The `sdk/` mirror
  and the maturity ladder publications were regenerated in the same commit.
  The historical `## [0.3.0-draft] - 2026-12-17` section below is unchanged.
- `tools/de-sdk-package.mjs` no longer rewrites the packaged
  `sdk/DEVELOPER-GUIDE.md` document links onto `../docs/`. The guide is written
  at the package root and the package ships no `docs/` tree, so that rebasing
  emitted 12 relative links (`../docs/*.md` plus `../CONTRIBUTING.md`) that all
  resolved outside the shipped SDK (issue #468). Links whose target ships inside
  the package are still left untouched; every other link is de-linked and named
  by its path in the source repository, and the packaged guide now carries a
  closing section stating that those documents live in the repository.
  `tests/de-sdk-surface.test.mjs` gained a gate rejecting any relative link in
  the packaged guide that escapes `sdk/`.
- Every first-party `SPDX-License-Identifier: MIT` unified to
  `Apache-2.0`, matching the repository's uniform Apache-2.0 license; zero
  MIT identifiers remain in tracked source (PR #716).
- `ZARC_STUDIO_MASTER_TODO.md` moved to `docs/internal/master-todo.md`
  (internal agent working state, generated from `requirements/tasks.json`);
  `tools/tasks.py`, `.github/workflows/task-queue.yml`, `tests/tasks.test.mjs`
  and `docs/governance.md` updated to the new path.
- `CHANGELOG` renamed to `CHANGELOG.md` and restructured to Keep a Changelog.
- `README.md` restructured to a standard skeleton; all caveat and
  qualification prose moved verbatim to `docs/status-and-claims.md`.
- `.github/dependabot.yml` added (npm and github-actions ecosystems, weekly).

## [0.3.0-draft] - 2026-12-17

Development base as of 2026-12-16 (main `18abc88` and closure-wave commits).

### Added

- Task-register campaign wave 2: wave-2 integration merged to main
  (`e5e25614`) — task register at 1193/1207 implemented or better, 9 blocked
  (hardware/simulation gates); at the candidate tag `77bfac4e` the count was
  1191/1207 (recorded in `docs/internal/master-todo.md` and
  `docs/governance/`).
- REL-031/REL-034 recorded: `v0.3.0-candidate` tag and GitHub release
  published (deterministic source distribution, archive SHA-256
  `ad952690...`, Ed25519-signed candidate record, local trust only);
  fresh-clone reproduction produced byte-identical artifacts.
- Readiness fixes merged (EXT-002 evidence, test inventory, maturity
  publication, render budget); maturity ladder and feature/benchmark
  publications regenerated against the merged sources.
- Governance registers: ecosystem repository register, cross-repository source
  census (Python/HTML/CSS included) and GitHub issue register across
  zarc-labs/ZARC, zarc-labs/ZARC-Studio and zarc-labs/OAIF
  (`tools/de-repo-register.mjs`, `tools/de-source-census.mjs`,
  `tools/de-issue-register.mjs`; snapshots in
  `docs/governance/audit-snapshots/`).
- Signed configuration store (HMAC-SHA-256 over canonical JSON, key rotation)
  and bounded secrets vault (AES-256-GCM, credential rotation, expiry,
  name-bound AAD) in `lab/security-store.mjs` with tests
  `tests/de-secure-config.test.mjs`, `tests/de-secrets.test.mjs`.
- Versioned SDK package: `tools/de-sdk-package.mjs` builds `sdk/` (public
  modules core/, contracts/, domain lab modules, CLI entry; per-module export
  surface and per-file digests in `sdk/sdk-manifest.json`); surface guaranteed
  by `tests/de-sdk-surface.test.mjs`.
- Delivery examples: standalone environment declaration
  (`examples/environment-standalone.json`), canonical DBC configuration
  (`examples/vehicle-network.dbc`) and the software-architecture example set
  (`examples/software-architecture/`) — all bound to the real consuming
  modules by `tests/de-delivery-examples.test.mjs`.
- Troubleshooting guide per failure domain (`docs/operations.md`).
- Deterministic source distribution packaging, SBOM and platform-support
  declaration (`tools/w3-delivery-package.mjs`, `npm run package`,
  `npm run sbom`); stored-ZIP, fixed timestamps, reproducible for the same
  revision. Not a signed release.

### Changed

- PR #709 (`wave/ag4-dbc-studio`) merged; pinned SDK package regenerated
  from current `lab/` sources.
- Upstream requirements baseline re-pinned to ZARC `057cd992` via
  `tools/baseline.py --record` (380 requirements / 46 clauses; baseline file
  digests unchanged; approval remains PENDING).
- Demo integration merges (#671-#674 lineage): mission/demo-ws1..ws4
  consolidated into main with resolved architecture files; demo evidence runs
  under `evidence/demo-*.json`.
- This CHANGELOG derived from version and revision artifacts.

### History before 0.3.0-draft

The repository began as a clean source-of-truth foundation (`0.1.0-draft`,
2026-12-10) and evolved through the mission closure waves; no intermediate
version was ever tagged or published. Requirement status, evidence and
acceptance live in `requirements/` and `docs/maturity-ladder.json`, generated
by the repository tooling — this file never claims requirement closure.

Engineering closure lineage (selected):

- Independent virtual architecture, simulation and telemetry domain
  (`41afa94`, 2026-12-10).
- Clean source-of-truth foundation at `0.1.0-draft` (`a37c20c`, 2026-12-10).
- Nested JavaScript suite discovery and Foundation trace reconciliation
  (#466, #471).