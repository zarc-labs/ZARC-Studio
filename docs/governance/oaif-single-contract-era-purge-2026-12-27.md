# OAIF single-contract era purge — owner directive of 2026-12-27

Status: a record of work executed under an owner directive, written by
`DELEGATED_AGENT_OAIF5_SINGLE_CONTRACT_2026-12-27`. **Review status: `NOT_RECORDED`** — this file names no
reviewer, no approver and no review date, and an agent-authored record is not an independent review.
Nothing here is an approval, a sign-off, a qualification, a conformance result or a release decision.
OAIF itself was kept read-only throughout: no OAIF branch, tag, release, issue or comment was created,
changed or deleted by this work.

## The directive

The owner's words, issued 2026-12-27:

> Goal is to make zarc and zarc studio working with latest OAIF main. No backward compatibility needed.
> Just remove all historical, compatibility wraps, legacy stuff, junk files, temp files, old files etc
> from these two repos. … Everything must work with oaif. Implement everything remaining fully and there
> must not have fake or mock implementation.

Applied to this repository, that authorises removing the OAIF 2.0.0-era consumption surface outright
rather than keeping it behind a shim, and it forbids replacing a retired probe with a stub that reports
success. It does not authorise a release, a tag, a deployment or a review disposition, and those remain
absent.

## What left the tree

Measured against `1260c4f4` (the `pre-main` tip this wave started from), across 19 commits ending at
`d8fbd752`:

| Class | Count | Note |
| --- | --- | --- |
| tracked paths deleted | 47 | 16 `core/`+`sdk/` era modules, 17 test suites, 4 fixture corpora, 7 tools, 3 consumer modules |
| tracked paths added | 92 | 76 of them are the vendored release bytes under `examples/oaif-5.0.0/`; the rest are the 5.0.0 carrier tools, the pin, and six new suites |
| tracked paths modified | 33 | retargeted citations, generated surfaces, governance registers |
| tracked paths renamed | 2 | — |
| test suites retired | 17 holding 207 tests | `evidence/test-manifest.json` at `1260c4f4` |
| test suites added | 6 holding 31 tests | `evidence/test-manifest.json` at `d8fbd752` |
| manifest totals | 521 suites / 3,724 tests → 510 / 3,550 | two surviving suites moved their counts by +2 in total |

The retired population is the *era*, not a capability: the 2.0.0 candidate readers
(`core/oaif200-*.mjs`, `core/oaif2-*.mjs` and their `sdk/` mirror copies), the sibling-checkout consumers
(`studio/oaif-consumer.mjs`, `services/oaif-deep-consumer.mjs`), the cross-repo binding probe
(`tools/xrepo-sdk-bindings.mjs`) and the suites that could only run against a retired layout. Each
retirement names the subject it verified in the register that records the omission
(`docs/governance/test-skip-disclosure-2026-12-19.json`), so a retired probe cannot be mistaken for a
passing one.

No deletion in this wave moved a cap the other way: the skip register's `unguarded` and `option_form`
totals fell or held, and `tools/run-tests.mjs`'s honest-bridge count was re-derived from the discovery
module rather than typed.

## What replaced it

One authority, one carrier, vendored bytes:

- `docs/oaif-5.0.0-release-pin.json` (`zarc-studio.oaif500-release-pin/1`) is the single home for the
  consumed identity: origin `zarc-labs/OAIF`, commit `f449a24253748631d7f4e4328a13a9897238bc16`, tree
  `0209f4d6e6722ae3fb5472566213f774213a2fc6`, release 5.0.0, interface format `oaif/3.0.0`, canonical
  profile `oaif-canonical-json/1` at 4.0.0, and 76 per-file `{bytes, sha256}` rows. Its authorization
  fields state the measured absences: `consumer_cutover NOT_AUTHORIZED`, `normative_admission false`,
  `release_authorization NOT_GRANTED`, `rights_clearance NOT_RECORDED`, `independent_review NOT_RUN`,
  `qualification NOT_RUN`, `reviewer NOT_RECORDED`.
- `examples/oaif-5.0.0/` carries those bytes verbatim, written only by `tools/oaif5-pin.mjs`;
  `tools/oaif5-authority.mjs` is the reader every consumer resolves through, so nothing reads a sibling
  checkout or a moving branch at run time.
- The zonal and conformance surfaces (`studio/oaif5-zonal.mjs`, `studio/oaif5-zonal-lab.mjs`,
  `studio/oaif5-conformance.mjs`) are wired to that carrier, and `core/oaif-canonical.mjs` is the single
  canonicaliser behind them.

## Registers that had to move with it

- `docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json`: 49 rows → 24. The sweep now
  covers 2,762 of 3,112 tracked paths and finds 24 rows with hits — 6 `MIGRATED_CANDIDATE`,
  7 `PRESERVE_AUTHORIZED_PATH`, 2 `BLOCKED_PENDING_APPROVAL`, 9 `HISTORICAL_IMMUTABLE`, 0 `UNCLASSIFIED`.
  Regenerating it required committing the deletions first: the generator reads the index, and an
  unstaged deletion still enumerates as a live path. The scope had to be re-derived a second time
  after this own record became a tracked path — a dated governance file added to the tree is itself
  swept — while the 24 rows and their dispositions did not move.
- Retargeting `tests/oaif200-stale-reference.test.mjs` found a defect in that suite's own
  `citations` object: `'core/canonical-order.mjs'` was a key twice, so JavaScript kept only the second
  assertion and the first citation had never executed. Both entries are replaced by three independent
  measurements (the row is absent, neither candidate revision appears in the module's bytes, and the
  importer census is pinned to the 12 non-test modules that reach it).
- `docs/governance/ci-force-open-gates-2026-12-24.json`: `ZARC_REQUIRE_OAIF_SIBLING` is recorded as
  `RETIRED_WITH_ITS_CONSUMER` in a dated `corrections[]` entry, and its gate row left the `gates` array,
  because the census `tests/ci-main-consolidation.test.mjs` re-derives now has four members. The
  variable appears in no test file and no workflow.
- `sdk/sdk-manifest.json`, `architecture/boundaries.json`, `architecture/reuse-catalog.json`,
  `docs/maturity-ladder.json`, `evidence/completion-dashboard.json` and `evidence/test-manifest.json`
  were re-derived through `node tools/de-generate-all.mjs` as the last commit of the wave, so no
  published surface describes the retired tree. Measured there: core 28→20 modules, studio 57→56,
  services 22→21, tooling 139→132, test 524→509, over 978 files / 14 layers / 1,721 edges.

## Verification, and what it does not claim

- The consolidated CI on `pre-main` and the promoted `main` run are the verification channel for this
  repository. Nothing was built, installed or packaged locally beyond reading and measuring.
- A local `npm test` at `d8fbd752` reported 3,526 tests, 3,452 pass, 32 fail. All 32 are the suites that
  import `babylonjs` or read `node_modules/`, which this assignment may not install locally; they are
  environment-bound, not purge damage, and CI provisions the dependency. The executed 3,526 differs from
  the manifest's 3,550 declared titles because the two are different measurements — the manifest counts
  extracted test titles per file, the runner counts executed top-level tests plus the bridge's own
  accounting.
- No claim is made here that the automotive end-to-end stack, any physical target, or any supplier
  dependency changed state. This wave is a contract-consumer consolidation.
- `normative_admission` and `release_authorization` stay where upstream put them: refused. Vendoring
  5.0.0's bytes and consuming them for validation is not admission of the contract, and nothing in this
  wave should be read as cutover.
