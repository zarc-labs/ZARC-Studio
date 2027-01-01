# Agent instructions

These are the measured rules of this repository, not general advice. Every statement below
cites something in-tree. Read `GOVERNANCE.md`, `CONTRIBUTING.md` and `SECURITY.md` for the full
versions.

## Honesty boundary (applies to everything an agent writes)

- An agent-authored record is **not** an independent human review, and never becomes one by being
  committed, merged or repeated. Do not describe agent work as reviewed, approved, audited,
  certified, qualified or compliant.
- Do not record a human being as reviewer, approver or decision-maker unless that person actually
  acted. When no human supplied one, write it: `docs/governance/runtime-data-lifecycle-audit-2026-12-18.md:5`
  states "No reviewer, approver or review date is recorded here; none was supplied."
- Do not make a legal determination. `tools/licence-compatibility.mjs:54` is the pattern:
  "Mechanical SPDX expression validation only; not a legal determination and not an approval."
- Gates and tools must state their own limits. `tools/safety-approval.mjs:17`,
  `tools/qa-release-gate.mjs:10` and `tools/dependency-change-gate.mjs` each carry an explicit
  limitations string; a passing result is not approval.
- Provenance convention: a dated `DELEGATED_AGENT_<KIND>_<YYYY-MM-DD>` token in the record header
  and a matching `Provenance:` commit trailer. Existing tokens:
  `docs/governance/delegated-decision-records-2026-12-18.md:3`,
  `docs/governance/module-graph-dead-code-disposition-2026-12-18.md:3`.
- Never print, log or commit a credential value, token or key. Refusals are expected to fail
  closed: `services/collaboration-credentials.mjs` returns `null` rather than a subject when the
  registry is unreadable, and `tools/de-leak-detect.mjs` exists to catch secret-shaped content.

## Branch and CI model

- Branch from and target `pre-main`; promote reviewed integrated changes to `main` in a separate
  PR, and preserve `pre-main` after promotion — `CONTRIBUTING.md:47` (branch creation at
  `CONTRIBUTING.md:26-29`).
- There is no `pull_request` CI in this repository. `main-verification-pilot.yml` is the only
  workflow triggered automatically, on push to `main` — self-documented at
  `.github/workflows/main-verification-pilot.yml:24` ("Estate CI model: no pull_request triggers
  anywhere; this runs on push to main") and `CONTRIBUTING.md:49`. Verification comes from focused
  local runs or an existing workflow invoked manually.
- `tests/ci-main-consolidation.test.mjs` enforces that model: every file in
  `.github/workflows/` must be reachable from `main-verification-pilot.yml` via `uses:`, and every
  non-pilot workflow must declare `workflow_call` + `workflow_dispatch` and must not declare
  `push`, `pull_request`, `schedule`, `workflow_run` or `repository_dispatch`. Adding a standalone
  workflow requires wiring it into the pilot or an explicit owner decision to relax that test.
  One exemption exists and is enumerated by name, not by pattern: `shared-free-quality-review.yml`
  is an advisory `workflow_dispatch`-only caller of an organisation-pinned reusable workflow, and
  the test requires an exempt file to stay uncallable (`no workflow_call`), read-only in
  `permissions:`, single-`uses:` and 40-hex-pinned. `docs/dependency-change-gate.md` §13 records the
  measurement and the reason it was not wired into the pilot's admitted legs. The number of admitted
  legs is pinned in three sites that must move together, so cite the pins rather than restating the
  count here: the inventory guard `if len(results) != <n>` in `required-verdict`
  (`.github/workflows/main-verification-pilot.yml:196`), the assertion that the pilot still carries
  that exact guard (``/if len\(results\) != <n>/`` at `tests/ci-main-consolidation.test.mjs:126`), and
  `assert.equal(admitted.length,<n>,…)` (`tests/ci-main-consolidation.test.mjs:443`). The third site is
  the count of `uses:` calls the test finds; the second exists because a guard edited out of the pilot
  would otherwise leave the count assertion agreeing with an aggregation that no longer checks it.
  Measured 2027-01-01: the earlier text in this file said two sites and `24` at
  `tests/ci-main-consolidation.test.mjs:217`; the tree held three sites reading `28`, and the
  `next-surface` leg moved all three to `29`. Re-pointed 2027-01-01
  (`Provenance: DELEGATED_AGENT_REMEDIATION_2027-01-01`): that leg left the two numbers above at
  `:193` and `:408`; the tree now holds the guard at pilot `:196` and the length assertion at `:443`.
  The numbers are pointers, the rule is unchanged.
- Keep verification consolidated; do not remove required checks before their replacement paths and
  branch rules are reviewed — `CONTRIBUTING.md:49`.

## Generated and locked artefacts (do not hand-edit)

- `sdk/` is a digest-pinned generated mirror, not a source of truth.
- `.github/workflows/verify.yml` is byte-locked by source trace —
  `tests/source-hygiene.test.mjs:8-11` explains both, and `tests/source-trace.test.mjs:42-70`
  pins its blobs. These files are changed one at a time with the pin gates re-run, never by mass
  reformatting.
- `docs/architecture-boundaries.md` is writer-generated: "Published by `tools/architecture.py` from
  `architecture/boundaries.json` and the resolved import graph … edit the manifest or the code,
  never this file" (`docs/architecture-boundaries.md:3`).
- `evidence/test-manifest.json` must equal live discovery —
  `tests/de-test-manifest.test.mjs:35` asserts the committed file byte-for-byte against
  `buildTestManifest()`. After adding or renaming a suite, regenerate with
  `node tools/de-test-manifest.mjs` and commit the result in the same change.
- Dependency and contract surfaces (`package.json`, `package-lock.json`, `contracts/`, `schemas/`,
  `architecture/boundaries.json`) need an OWNER approval record; a `DELEGATED_AGENT` record does not
  satisfy `tools/dependency-change-gate.mjs` — see `docs/dependency-change-gate.md`. Do not add a
  runtime dependency, and do not write an owner record on an owner's behalf.

## Evidence and records

- Evidence is append-only history. Dated records under `evidence/` and `docs/governance/` describe
  the state at their revision. Do not rewrite a dated record's conclusion; add a clearly dated
  correction section next to it and cross-reference the original — the pattern at
  `docs/governance/module-graph-dead-code-disposition-2026-12-18.md:260` ("Nothing here rewrites the
  original findings silently").
- `docs/security-review-phase-n.md` and its ratings are a 2026-12-12 review record; correct it by
  dated addendum, not by editing its table.
- Label what was not run. Manifests carry `acceptance:'NOT RUN'`
  (`tools/de-test-manifest.mjs`), and the AI broker marks its usage "provider-reported, not billing
  evidence" (`services/assistant-broker.mjs`).

## Code and test conventions

- ES modules with the `.mjs` extension, SPDX header lines in every file, imperative subject lines
  — `CONTRIBUTING.md` "Code Standards".
- Add or update tests for any behavioural change; `npm test` discovers `*.test.mjs` recursively
  under `tests/`, and specialised browser/native/packaging suites keep their explicit invocations —
  `CONTRIBUTING.md` "Code Standards".
- Import direction follows the layer table in `docs/architecture-boundaries.md`; `core/` may not
  use Node built-ins.
- No CRLF, valid UTF-8, and a final newline are required; the hygiene register lists recorded
  offenders, and regressions fail — `tests/source-hygiene.test.mjs`.
- Do not weaken an existing check to make a change land. If a control cannot run on a platform or
  in a context, say so in machine-readable form and document the residual risk —
  `docs/credential-file-mode-platform-limitation.md` is the worked example.
