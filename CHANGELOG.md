# Changelog

All deterministic, versioned artifacts of this repository are documented here.
`1.0.0` (2026-12-18) is the first product release of the frozen engineering
baseline recorded in this repository; nothing below is a qualification, a
certification or an owner acceptance unless the entry states one, and each
entry records what was actually built and committed with the evidence that
produced it. The product version authority is the single top-level `version`
field of `package.json`; every other product-version site either derives from
it or is validated against it by `tests/product-version-authority.test.mjs`.
The package version is `1.0.0` (`package.json`). Tags: `pre-1.0.0` (pre-1.0.0 placeholder) and
`v0.3.0-candidate` (engineering candidate at `77bfac4e`, 2026-12-17 — not a
product release; signed with a locally generated key, trust LOCAL ENVIRONMENT
ONLY; product acceptance NOT RUN; see
`docs/governance/release-publication-prep-2026-12-17.md`). Measured at the `1.0.0`
base commit `05cb1132`, `git ls-remote --tags origin` returned nothing: none of the
tags named above was present in the repository at that revision. Re-measured on
2026-12-18 at `39f0387c`, the remote carries **23** tags, every one of them under
`archive/2026-12-18/…` rescue refs from the workspace recovery of that date, and
**no** release tag: `pre-1.0.0`, `v0.3.0-candidate`, `v0.1.0` and `v0.3.0-rc.1` are
all absent, and `gh api repos/zarc-labs/ZARC-Studio/releases` returns an empty
collection. `v1.0.0` is cut at the `main` tip carrying this commit and is an
**unsigned candidate**: no signing key is enrolled, signing is `NOT RUN`, and
neither the tag nor any GitHub Release attached to it asserts a signature, an
attestation or a trust chain. Measured on the remote after publication: tag object
`cd41a66e719867bf0ab287bfec2d82cb34292615` resolves to commit `ff791807d560bf997780f740a1fa5927b6fa16d4`,
the `main` tip whose "Consolidated main verification" push run `50373533717` concluded `success`
(29 jobs, 0 non-green); GitHub Release id `488400521` carries exactly the eight assets produced by
the "Release distribution build and reproduction" run `50375187471` (a `workflow_dispatch` with
`execute: true` and `tag: v1.0.0`, concluded `success`, including the first execution of its
tag-reproduction step). Those identities are recorded here and in the dated addenda to
`evidence/tasks/rel-031.txt` and `evidence/tasks/rel-034.txt` rather than in the annotated tag,
because the tag is cut before that run exists and a run that does not yet exist is not evidence.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

Merged to `pre-main` after the `v1.0.0` tag commit, therefore **not present in the published
`v1.0.0` artifact**. The tag names a commit that is an ancestor of the current branch tips; the
gap is measured with `git rev-list --count "v1.0.0^{commit}..main"` rather than restated here as a
number, which would rot on the next landing.

### Added

- The shared zero-cost advisory quality review caller,
  `.github/workflows/shared-free-quality-review.yml` (blob
  `83e1acfc4090cc937a9aee4be9be56b4acffce06`, 264 bytes), delegating to
  `zarc-labs/.github/.github/workflows/shared-free-quality-review.yml@c274b6b43efcc26043f8bc4026ad30e547c53c19`.
  It declares `workflow_dispatch` only, asks for `permissions: contents: read`, is named in no
  `uses:` in this repository, and the job it delegates to writes a step summary and counts findings
  without failing them - so it can neither pass nor fail consolidated verification. PR #787.

- `tests/oaif2-canonical-order.test.mjs` exercises the ordering and identity claims of the Node
  OAIF 2.0.0 canonical core `core/oaif2-canonical.mjs` that the discovery suite left unproven,
  against the frozen candidate's own published vectors: the C-02 pair that actually separates
  code-point from code-unit member order, the total-order and numeric-key-slot cases, the
  non-finite / negative-zero / out-of-range refusals, both of the candidate's depth units, the
  node and byte ceilings, JSON-versus-controlled-YAML agreement, canonicalisation as a fixed
  point, and the measured scope of agreement across Studio's three `core.md:26` implementations.
  Measured falsifiability: reverting `sortedKeys` to the default `Array.prototype.sort` leaves all
  14 tests of `tests/oaif2-canonical.test.mjs` green - that suite's astral leg uses U+1F4A9 against
  U+1F600, whose lead surrogates are equal, so the two orders coincide there - while two legs of the
  new suite turn red.

### Changed

- `core/oaif2-canonical.mjs` `parseStrictJson` now runs the candidate's text-level nesting scan
  (`scan_json_depth`, exported here as `scanJsonNesting`) before it parses, so the JSON reader
  refuses the same 49-level documents the reference reader refuses. The module already carried the
  separate tree-depth limit; the two are not equivalent, because `check_tree` walks a root at depth 1
  and counts object keys as nodes. No digest moved: the 13 pinned upstream example digests and the
  vendored golden-vector set reproduce unchanged.
- OAIF 2.0.0 canonical ordering and the strict-JSON nesting guard are separate
  changes to `core/oaif2-canonical.mjs`; the entry below is the ordering migration landed with #826.

- Canonical JSON member ordering now follows Unicode **code point** rather than UTF-16 code unit,
  per OAIF 2.0.0 `specification/core.md:26`, at thirteen digest-bearing sites across twelve
  production and test modules. The ordering lives in one new environment-neutral module,
  `core/canonical-order.mjs`, placed in a layer that imports nothing so it cannot form a cycle or
  become a second canonical model: it orders members and carries no serializer, no escaping policy
  and no digest. `contracts/schema-subset.mjs` is the one site left on code-unit order and is exempted
  by name, because `contracts/` is an owner-gated surface and its output feeds no digest in this tree.
  Measured: no pinned Studio digest moved - no tracked JSON document has a key set that separates the
  two orders, so the migration is a latent-divergence fix and not a re-baselining. The inventory, the
  two-suite falsifiability guard, the revert measurement and the remaining owner decision are in
  `docs/governance/oaif-200-canonical-order-2026-12-19.md`, which also carries the dated correction to
  the residual this closes.

- The pilot's reachability invariant now excludes that caller **by name** instead of leaving it
  undeclared, and in exchange asserts its ceiling: the exempted file must exist, must not be
  `workflow_call`-callable, must stay dispatch-only, must keep `permissions:` exactly
  `contents: read`, must delegate exactly once, must pin that delegation to a full 40-hex revision
  of the org's own `.github/workflows/` path, and must mention no `secrets.`, `id-token:`, write
  permission, `deploy` or `release`. Admitting the caller into the fan-out was rejected: the
  pilot's admitted-leg inventory is pinned at 23, and a surface that records no approval must not
  become a leg that can turn the verdict red. Measured basis, the run that showed the red, and the
  residual risk are in §13 of `docs/dependency-change-gate.md`. The matching assertions on the
  other side of the identical adoption are in the ZARC repository's
  `tests/test_workflow_actions.py`, merged with its PR #1507.

Neither entry records a review, an approval, a qualification or an acceptance. The organisation
profile repository is maintained under the same identity as this one, so the delegation is
first-party trust and not independent assessment.

## [1.0.0] - 2026-12-18

The first product release of ZARC Studio: the frozen engineering baseline
versioned from `0.3.0-rc.1` to `1.0.0` in one authority, the `package.json`
`version` field. That version was cut at `05cb1132` — the revision at which `main`
and `pre-main` were equal — but the `v1.0.0` tag names the release tip that carries
this commit, not `05cb1132`; the commits between them are the verification repairs
that made the tip green, and the gap is resolvable with
`git rev-list --count 05cb1132..v1.0.0` rather than restated as a fixed number that
would rot on the next landing. This release makes the baseline identifiable; it does
not add a feature, a dependency or a qualification. The branch equality is a statement
about `05cb1132`, not about the present: read current branch tips with
`gh api repos/zarc-labs/ZARC-Studio/branches/main --jq .commit.sha`.

### Not claimed by 1.0.0

- Independent review of this release: NOT RUN. No reviewer name and no review
  date is recorded here or anywhere else in this repository for it.
- No ZARC conformity, certification or standards-compliance claim is made.
- Hardware and target qualification: NOT_QUALIFIED. No physical target, board,
  controller or vehicle is qualified by this version, and no live hardware
  connection is supported.
- Product acceptance: NOT RUN. Platform, native-runtime and Electron admission
  dispositions are unchanged by this version bump, including the pending
  Electron runtime binary admission and the `candidate-only` native shell.
- No signature, attestation or trust chain is created by this release: signing is
  `NOT RUN`, no signing key is enrolled, and the published tag and GitHub Release
  are an unsigned candidate. `v1.0.0` is published as a tag and a release at the
  `main` tip carrying this commit; the recorded evidence for the earlier
  `v0.3.0-candidate` remains untouched as a historical record of the `77bfac4e`
  build, and that tag is itself no longer present on the remote (measured above).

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
- `tests/product-version-authority.test.mjs`: the product-version consistency
  gate. It fails closed when `package.json`, the two `package-lock.json`
  `version` fields, `sdk/sdk-manifest.json`, the README badge or the latest
  CHANGELOG heading disagree, when the authority carries an `-rc`,
  `-candidate` or `-draft` suffix, or when the historical strings
  `0.3.0-candidate` and `0.3.0-draft` stop appearing in `evidence/` unchanged.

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
- `package.json` version moved from `0.3.0-rc.1` to `1.0.0`, with the matching
  `package-lock.json` root fields; `sdk/sdk-manifest.json` was regenerated from
  it with `node tools/de-sdk-package.mjs --out sdk`, the maturity publications
  refreshed with `python tools/maturity.py --generate`, and
  `docs/software-bill-of-materials.json` regenerated with
  `node tools/w3-delivery-sbom.mjs --out docs/software-bill-of-materials.json`.
  Requirement/task identifiers, cross-repository baselines, dependency pins and
  every recorded evidence file are unchanged by this release.

### Fixed

- The consolidated verification verdict could not pass on any push. The release
  leg admitted in `06b99290` calls `release-distribution.yml` with `execute: false`
  so a verification run never builds or publishes a distribution, but that child's
  only job is gated on `inputs.execute`, so the call reports `skipped` and can
  never report `success`, while the verdict required `success` from all 23 admitted
  calls. Measured: run `50364975777` at `39f0387c` failed with
  `{"dependency-change-gate": "failure", "release-distribution": "skipped"}` and,
  after the gate was repaired, run `50368970494` at `b0d2590b` failed on
  `{"release-distribution": "skipped"}` alone with all 22 other calls successful.
  The verdict now names the admitted states for that one call in the step summary in
  machine-readable form, and `tests/ci-main-consolidation.test.mjs` executes the
  verdict program itself: it must pass the designed skip, must still refuse a
  `failure`, `cancelled`, `timed_out`, `action_required`, `neutral` or `missing`
  release leg, must still refuse a skip on any other admitted call, and must still
  refuse a short inventory. Nothing was narrowed to make a run green; the release
  distribution itself is still built and reproduced only by a
  `release-distribution.yml` dispatch with `execute: true`.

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