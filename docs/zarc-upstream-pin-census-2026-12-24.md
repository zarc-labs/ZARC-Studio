# ZARC upstream pin census — annotated, 2026-12-24

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-24`. No reviewer, approver or review date is recorded, and
none is implied. Transcribing actor: `DELEGATED_AGENT`. This is a dated report, not a gate: nothing here
asserts the counts, and no pin value was changed by it.

Finding key: stable `X1::X1-017`; register id at authoring time `PRD-021` (numeric ids move when the audit
register is consolidated, so the stable key is the durable one).

Measured trees: Studio `main` = `pre-main` = `0ae7930308a437a42ac9bb1716f83c4b0bed94cb` (this branch's
base); ZARC `main` = `pre-main` = `27994bcd6bfbc629b348055bcaeadd65d79fbc08`.

## 1. Method

Every figure below came from these commands, run in the two checkouts named above.

```
# the literals, per site set
grep -hoE '\b[0-9a-f]{40}\b' .github/workflows/upstream-candidate-plan.yml \
  .github/workflows/zarc-browser-cutover.yml .github/workflows/actual-native-measurement.yml \
  .github/workflows/actual-native-workspace.yml .github/workflows/actual-renode-measurement.yml \
  runtime/native-host-revision.txt | sort -u | wc -l          # -> 13
# which of them are ZARC revisions at all, and how far behind
git -C <ZARC checkout> merge-base --is-ancestor <hex> main    # 0 = reachable from ZARC main
git -C <ZARC checkout> rev-list --count <hex>..main           # lag
```

Of the 13 distinct 40-hex literals in those six files, **6 are ZARC revisions** and 7 are GitHub Action
pins (`actions/checkout@3d3c42e5…`, `setup-node@8fccf151…`, `setup-python@6d4fd22b…`, and repeats). Each
ZARC revision is reachable from ZARC `main` (`--is-ancestor` exit 0), so none of them is an orphan.

## 2. Census: 6 distinct ZARC coordinates across 8 pin sites in 7 files

| # | Site | Key | ZARC coordinate | Behind ZARC `main` | Divergence reason | Re-anchor owner |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `.github/workflows/upstream-candidate-plan.yml:12` | `ZARC_COMMIT` | `5fb3c33e011c…` | 31 | **No divergence**: equals `source.commit` of `requirements/upstream-baseline.json`, enforced by `tests/upstream-pin-consistency.test.mjs` | the baseline record, not this file |
| 2 | `.github/workflows/linked-unit-campaign.yml:31` | `ZARC_COMMIT` (dispatch fallback) | `5fb3c33e011c…` | 31 | **No divergence**: same record, same test | the baseline record, not this file |
| 3 | `.github/workflows/zarc-browser-cutover.yml:30` | `ZARC_COMMIT` | `389270685037…` | 805 | Recorded at lines 18-29 of that file: retargeted 2026-12-18 to the revision certified for 1.0.0 so this gate and `runtime/native-host-revision.txt` agree on one tree; older pins cannot build the publication after the pre-1.0.0 tag namespace was retired | repository owner, jointly with site 8 |
| 4 | `.github/workflows/zarc-browser-cutover.yml:31` | `ZARC_BASE` | `d17fce3d5d81…` | 842 | Comparison basis, not a checkout target: line 51 diffs this revision against site 3 over the requirements and runtime paths, so the assertion's meaning is the **pair** | repository owner, jointly with site 3 |
| 5 | `.github/workflows/actual-native-measurement.yml:14` | `ZARC_COMMIT` | `1498b75786f6…` | 1766 | Recorded on the preceding line: live provider execution requires a revision advertising a compatible protocol (`provider-protocol.json`, read at line 30); "not a change to the historical requirements baseline" | repository owner, with site 6 |
| 6 | `.github/workflows/actual-native-workspace.yml:14` | `ZARC_COMMIT` | `1498b75786f6…` | 1766 | Same revision and same reason as site 5 | repository owner, with site 5 |
| 7 | `.github/workflows/actual-native-workspace.yml:43,44` | checkout argument and `ZARC_PROJECT_BUILD_COMMIT` | `9051aff318e8…` | 2074 | Build-checkpoint basis: line 44 sets `ZARC_REQUIRE_BUILD_CHECKPOINT=1`, so the workspace scenario needs a tree that already produced that checkpoint | repository owner, with whatever revision carries a retained build checkpoint |
| 8 | `.github/workflows/actual-renode-measurement.yml:13` | `ZARC_COMMIT` | `9800eea6666e…` | 2564 | Retained-evidence leg: line 26 fetches run `48842832341` and line 27 requires its `head_sha`, so the measurement basis is historical. **No reason for this revision was written in this repository before 2026-12-24** | repository owner, with the retained run |
| 9 | `runtime/native-host-revision.txt:1` | file contents | `389270685037…` | 805 | Same tree as site 3 by deliberate design (see that file's own comment at lines 22-25) | repository owner, jointly with site 3 |

Sites 3 and 9 hold one coordinate, so the count is 6 distinct ZARC revisions over 9 pin occurrences in
7 files. `requirements/upstream-baseline.json` is the authority record behind sites 1-2, not a seventh pin.

## 3. Corrections to the finding as registered

- The row lists **five** distinct coordinates. This tree carries **six**: the row's site list omits
  `ZARC_BASE` `d17fce3d5d81123957d68b63d05fc99b0854ee1d` at `zarc-browser-cutover.yml:31`, which is the
  pre-cutover basis of the diff assertion at line 51. The row's lag set (31/805/1766/2074/2564) is
  reproduced; the missing entry measures 842.
- The row's "24 distinct 40-hex strings across those files" does not reproduce: the exact census of the
  six named files at `0ae79303` is **13** distinct literals, 6 ZARC + 7 action pins. Counting the whole
  Studio workflow set, or counting repeats per file rather than `sort -u`, reaches a larger number; the
  figure above is the one this method produces.
- Part of the acceptance is already met, for two sites only: `tests/upstream-pin-consistency.test.mjs`
  emits the census mechanically for sites 1-2 and pins them to `requirements/upstream-baseline.json`
  (`node --test tests/upstream-pin-consistency.test.mjs` → `tests 3 / pass 3 / fail 0` at `0ae79303`).
  Sites 3-9 have no such check, so this document is the report for them; a check over them would be a new
  gate and is outside the free action.

## 4. Why the annotations are placed the way they are

- **No pin value changed.** Sites 1-9 hold the same revisions they held at `0ae79303`. Collapsing them
  onto one coordinate stays an owner decision: each is a different measurement basis, and sites 4 and 7 in
  particular encode a *pair* (diff basis, build checkpoint) rather than a checkout target.
- **Comments sit above the pin line, and never carry a full revision literal.**
  `tests/upstream-pin-consistency.test.mjs` `boundRevisions()` counts every 40-hex literal on a line
  containing the env key, and asserts an exact count per file (`upstream-candidate-plan.yml` → 1,
  `linked-unit-campaign.yml` → 3). An inline census would therefore have failed a green gate. Abbreviations
  in the comments resolve to the full values in §2.
- **`runtime/native-host-revision.txt` carries no inline annotation.** Its consumers read the file whole:
  `desktop/README.md:14` and `:33` and `docs/status-and-claims.md:53` all run
  `export ZARC_COMMIT=$(cat runtime/native-host-revision.txt)`, so any comment line would become part of
  the revision. Its divergence reason is therefore recorded here (site 9) and in the comment block it is
  tied to at `zarc-browser-cutover.yml:22-25`.
- **Gate surfaces were checked before editing.** `tools/dependency-change-gate.mjs:39-40` reads verbatim:
  `SENSITIVE_EXACT=Object.freeze(['package.json','package-lock.json','architecture/boundaries.json'])` and
  `SENSITIVE_PREFIXES=Object.freeze(['contracts/','schemas/'])`, so `.github/workflows/**` is not a
  sensitive path for that record-presence gate, and Studio carries no per-workflow digest register
  (`docs/qa/2026-12-16-exact-main-review-register.json` is a dated snapshot bound to
  `source_commit 306e9d80415202ffe21dcb856a9ed6950d768491` with `scope: REVIEW_INPUT_NOT_ACCEPTANCE`, and
  no workflow consumes it).

## 5. Not claimed

That the six coordinates should be one, that any of these legs is green, or that the lags are acceptable
as a trend. The lags are tip-relative and decay: re-measure with the commands in §1 before repeating any
figure from this file.
