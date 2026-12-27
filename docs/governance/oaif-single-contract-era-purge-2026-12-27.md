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

## Correction, 2026-12-28 — one overstatement and one defect in the surface above

- The third bullet of *What replaced it* says the zonal and conformance surfaces "are wired to that
  carrier". For `studio/oaif5-conformance.mjs` and `studio/oaif5-contract.mjs` that was true as
  written. For `studio/oaif5-zonal.mjs` it was not: measured at `8c482cbd`, that module still authored
  its own refusal words — `consumer_cutover: 'NOT_AUTHORIZED'` and `qualification: 'NOT_RUN'` as
  literals at two returns, four occurrences in all. The values were correct; the authority for them was
  not the carrier, so "one carrier" held for the bytes and not for the vocabulary. Both returns now
  restate `CARRIER_CONSUMER_CUTOVER` and `CARRIER_QUALIFICATION`. `compatibility: 'NOT_REPORTED'` stays
  a literal because it is Studio's own refusal and the carrier declares no token for it. Re-measured
  after the change, the refused values are authored in exactly one first-party place —
  `tools/oaif5-pin.mjs`, which writes them into `docs/oaif-5.0.0-release-pin.json` — and reach the UI by
  one path: the carrier generator reads that pin (`readReleaseRefusals`, over the six fields
  `consumer_cutover`, `normative_admission`, `release_authorization`, `rights_clearance`,
  `independent_review`, `qualification`), emits `CARRIER_REFUSALS` in `studio/oaif5-authority.mjs`, and
  each OAIF 5 surface reads the constants instead of restating them. In
  `studio/oaif5-zonal.mjs`, `studio/oaif5-zonal-lab.mjs`, `studio/oaif5-contract.mjs`,
  `studio/oaif5-conformance.mjs` and `studio/oaif-review-panel.mjs`, the only remaining quoted
  occurrences of `NOT_AUTHORIZED` and `NOT_RUN` are inside comments. The refusals Studio owns outright
  stay literals by design — `compatibility: 'NOT_REPORTED'` and `type_resolution: 'NOT_PERFORMED_IN_STUDIO'`
  — because upstream declares no such field. This is the narrower claim the earlier bullet should have
  made; it says nothing about other surfaces, and unrelated `NOT_RUN` values elsewhere in `tools/` and
  `tests/` — release acceptance, product acceptance, campaign modes — are separate states with their own
  writers.
- A defect in the lab module, found while extending the browser instrument rather than by any gate: the
  evolution defaults named the profiles `core` and `observability`, and neither is among the 19 profiles
  the pinned release declares. The Architecture page therefore opened on `REFUSED`, with `undeclared
  profile: core` in its detail row, which a viewer reads as the classifier declining a real pair instead
  of as Studio supplying an example the release does not contain — the confusion this wave exists to
  remove. The defaults are now derived from `zonalVocabulary().profiles`, and because the derived pair
  both drops and adds a profile they open `CLASSIFIED — profile_removed`, which is the case OAIF2-084
  makes subtraction outrank addition for. No vocabulary member was invented to get there.
- Coverage extended in the same direction; no claim above is contradicted by this, because the record made
  none about the browser. `tools/browser-smoke.mjs` exercised only the review-record path of the OAIF 5
  surfaces. The normative-declaration path and the whole zonal lab — vocabulary and placement census,
  admission, a deliberate bad-zone refusal, restore, and the canonicalisation corpus score — were covered
  by Node suites only. Both paths are now walked in the browser, with every expected string recomputed in
  Node from the same carrier and modules the page imports, so no revision, format, or refusal word is
  duplicated into an assertion.
- The stale-reference census in *Registers that had to move with it* — "2,762 of 3,112 tracked paths" —
  was itself the index-state artifact that bullet warns about, caught on re-measurement rather than by a
  gate: the register that commit published enumerated 8 paths more than its own tree carried (3,112
  against 3,104; `git ls-tree -r` measures 3,104 at both revisions of this branch from the retirement
  commit onward). Re-derived against the tree here it reads 2,754 of 3,104, with the same 24
  rows and the same disposition split (6 / 7 / 2 / 9 / 0), so the conclusion is unchanged and only the
  denominator was wrong. The superseded pair is kept above as written rather than rewritten. The same
  regeneration caught up two manifest digests recorded before their suites were last edited
  (`tests/i18n-lint.test.mjs`, `tests/zarc-contract-package.test.mjs`) and replaced the row for the retired
  `tests/oaif4-consumer.test.mjs` with the 10 titles of `tests/oaif5-contract.test.mjs` — 510 suites
  either way, 3,550 declared titles becoming 3,555. Two figures in that same bullet move for the same
  reason: the published studio layer is 54 files, not the 56 recorded there — that 56 still enumerated the
  three `studio/oaif4-*.mjs` modules `8c482cbd` retires and did not yet carry `studio/oaif5-contract.mjs`
  from `2f949dbc`, so the publication was taken from a tree earlier in the wave than the commit publishing
  it — and the graph is 976 classified files over 14 layers and 1,729 edges, not 978 / 1,721. `core` 20,
  `services` 21, `tooling` 132 and `test` 509 hold as written.
- What this correction does not claim: it changes no authorization state. `consumer_cutover`,
  `qualification`, `normative_admission`, `release_authorization`, `rights_clearance` and
  `independent_review` hold the same refused values they held before, `reviewer` stays `NOT_RECORDED`,
  and no human review of this wave exists. Verification is the hosted consolidated run for the revision
  this lands on. What was executed locally is disclosed rather than hidden: `node --check` on the changed
  sources, import-and-call of the pure zonal and contract modules to derive the assertions quoted above
  (no DOM, no server, no network, no install), and the static gate comparisons for the reuse catalog, the
  i18n ratchet rows and the first-load preload closure. None of these is evidence about browser behaviour,
  and no suite was run locally.
