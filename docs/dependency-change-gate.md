# Dependency and contract change gate

Provenance: `DELEGATED_AGENT_FIX_2026-12-18`. No reviewer, approver or review date is recorded
here; none was supplied. Written by a delegated agent under delegated authority. This is not an
independent security assessment, not a certification, and not a legal determination.

## 1. The measured gap

Before this change nothing in the repository required an approval record when the supply path
changed, and no test asserted owner coverage:

- The change surfaces have no gate: `package.json`, `package-lock.json`, `contracts/`,
  `schemas/`, `architecture/boundaries.json`.
- A search over `tests/` and `tools/` for approval logic finds only product-runtime approval
  (for example `tools/safety-approval.mjs`, which is a virtual role-gated record for safety
  analyses). None of it inspects repository changes.
- `CODEOWNERS` (42 lines, measured at `04b27c34`) has **no entry** for `package.json`,
  `package-lock.json`, `contracts/`, `schemas/` or `architecture/boundaries.json`. It does cover
  `/architecture/`, `/services/`, `/tests/`, `/tools/` and `/.github/workflows/`. So GitHub would
  not even request an owner automatically for most of these paths.

## 2. What was added

| Path | Role |
|---|---|
| `tools/dependency-change-gate.mjs` | The gate. Read-only git diff plus record evaluation. |
| `.github/workflows/dependency-change-gate.yml` | Runner: `workflow_call` (executed by `main-verification-pilot.yml`) plus `workflow_dispatch`. No `pull_request` trigger exists in this repository by design, and `tests/ci-main-consolidation.test.mjs` forbids a second automatically triggered workflow. |
| `tests/dependency-change-gate.test.mjs` | 16 tests over the pure decision logic, the change-commit binding of §10 and the measured CODEOWNERS gaps. |

Run it locally against any two refs:

```
node tools/dependency-change-gate.mjs --base origin/pre-main --head HEAD
node tools/dependency-change-gate.mjs --base <sha> --head <sha> --records <dir> [--json]
```

Exit codes: `0` pass, `1` gate failure, `2` the gate could not evaluate (unresolvable ref, bad
argument, or a base that resolves to the same commit as head). Code `2` is deliberately not a pass.

## 3. Enforced versus policy-intent

**Enforced by code:**

- A change to a sensitive path must be covered by a record file (`*.json`) in the records
  directory, default `evidence/dependency-approvals/`, that validates against
  `zarc-studio.dependency-approval/1`.
- The record must bind the revision it approves, exactly. Two bindings are accepted, and §10
  explains why one is not enough: the evaluated range (`merge-base`..`head`), or the commit that
  last modified the covered path within the range plus that commit's first parent. A record that
  addresses a sensitive path in this run and matches neither is rejected as
  `APPROVAL_REVISION_MISMATCH`. A record that addresses **no** sensitive path in this run cannot be
  relied upon by it, so it is reported on its own line as unused and does not fail the gate.
  Measured reason for that scope: a record cannot bind a range that did not exist when it was
  written, so refusing unused history made every approval ever committed fail every later run — on
  2026-12-18 the gate exited 1 on a range carrying zero sensitive changes, once per committed
  record. The refusal is untouched where it protects something: `a stale record that DOES address
  the changed sensitive path still refuses to authorize` and
  `an unrelated stale record does not mask the missing record for a sensitive change` in
  `tests/dependency-change-gate.test.mjs`, and §12 records the measured commands and outputs
  for the failing range, the still-passing authorized range, and the same range against an
  empty records directory.
- `authority` must be exactly `OWNER` or `DELEGATED_AGENT`. `OWNER` requires `ownerHandle`,
  `decidedAt` and `evidenceRef`, and must not carry `humanReview:false`.
- `DELEGATED_AGENT` records **never satisfy the gate** (see section 4).
- `paths` may only name sensitive surfaces (or the literal `**`), so an agent cannot write a
  record that nominally covers an unrelated file to satisfy some other check.

**Policy intent only, not enforced by code:**

- Whether an `OWNER` record was really written by the owner it names. Nothing authenticates it.
- Whether the dependency is safe, licence-compatible or CVE-free. This gate reads records, not
  packages; the existing licence tooling (`tools/licence*.mjs`) issues its own records and states
  it is not an approval.
- Whether a human actually reviewed the change. A complete `OWNER` record makes the gate pass; it
  does not evidence review.
- `ownerCoverage` output is a simplified CODEOWNERS matcher (exact file or directory prefix, no
  globbing) presented as a diagnostic. It never turns a pass into a fail.

## 4. The authority boundary (why an agent cannot unblock itself)

`DELEGATED_AGENT` is accepted as a *record* and rejected as *authority*:

- (i) no record → `APPROVAL_RECORD_MISSING` + `NO_APPROVAL_RECORDS` → FAIL
- (ii) `OWNER` record missing owner fields → `APPROVAL_RECORD_INVALID` → FAIL
- (iii) `DELEGATED_AGENT` record covering the change → `OWNER_APPROVAL_OUTSTANDING` → FAIL, with
      the message naming self-approval as the thing being refused

There is no authority value an agent can choose that passes. The gate does not inspect *who
committed* the record, because it cannot authenticate that, so it refuses the entire
`DELEGATED_AGENT` class instead of pretending to check authorship.

## 5. Proof of behaviour: two real runs

> Runs recorded at the pre-§10 revision. The finding codes and exit codes still hold; the report now
> additionally prints an `author …` line per sensitive path (§10.1), so the transcript below is not
> the current byte-for-byte output.

Both runs below are real invocations of `tools/dependency-change-gate.mjs` against a synthetic
scratch repository (created in a temp directory and deleted afterwards) containing a
`package.json` dependency addition. The temp directory path is elided where it names a local user.
The change touches `package.json` only.

Run 1 — sensitive change, no approval record (exit code 1):

```
Dependency/contract change gate: FAIL
Approval records directory: <temp>/depgate/approvals
Base...head sensitive changes: 1
  changed  package.json
  CODEOWNERS NO ENTRY for package.json
  GATE_FAIL APPROVAL_RECORD_MISSING (package.json): No approval record covers package.json
  GATE_FAIL NO_APPROVAL_RECORDS: No approval records found in the records directory
  Scope: Record-presence gate only. No cryptographic verification is performed or implied: there
  is no signature scheme in this tool and none is claimed. It cannot prove that a record was
  authored by the owner it names. It is not a dependency vulnerability scan, a licence
  determination, an approval, or product acceptance.
```

Run 2 — same change, a `DELEGATED_AGENT` record covering `package.json` (exit code 1):

```
Dependency/contract change gate: FAIL
Approval records directory: <temp>/depgate/approvals
Base...head sensitive changes: 1
  changed  package.json
  CODEOWNERS NO ENTRY for package.json
  record   delegated-agent-record.json authority=DELEGATED_AGENT valid=true satisfiesGate=false
  GATE_FAIL OWNER_APPROVAL_OUTSTANDING (package.json): Only a DELEGATED_AGENT record covers
  package.json. A delegated agent cannot self-approve a dependency or contract change; owner
  approval is outstanding.
  Scope: Record-presence gate only. No cryptographic verification is performed or implied: ...
```

Control run on this pull request's own branch (`04b27c34...HEAD`, exit code 0) shows the gate does
not fire on non-sensitive work:

```
Dependency/contract change gate: PASS
Approval records directory: <repo>/evidence/dependency-approvals (absent)
Base...head sensitive changes: none
  Scope: Record-presence gate only. ...
```

## 6. No approval record was added

> Superseded in fact on 2026-12-18 by §11. The paragraph below is left as written and was true of the
> revision it describes: at that revision the directory did not exist.

`evidence/dependency-approvals/` does not exist in this repository and no record file was created
in it. Supplying an `OWNER` record requires a human owner; no human owner supplied one, and an
agent-authored record cannot satisfy the gate by design. Any future record must state its own
provenance and must not name a person who did not act.

## 7. Cryptographic verification is explicitly out of scope

No signature scheme is implemented, invented or claimed. Records are plain JSON checked for shape,
revision binding and authority. `tools/artifact-signing.mjs` and the Ed25519 pattern in
`tools/safety-approval.mjs` exist elsewhere in the repository; this gate deliberately does not
reuse them, because a signature an agent can produce is not owner authority either. Verifying that
a record was signed by a particular owner is a separate, unimplemented piece of work.

## 8. Open item requiring an owner decision

> Resolved 2026-12-18 by §9. The disclosure below is left intact as it was written.

`tests/ci-main-consolidation.test.mjs` asserts, for every file in `.github/workflows/`:

- it is reachable from `main-verification-pilot.yml` through `uses:` calls
  (`assert.deepEqual([...seen].sort(),files)`), and
- its trigger block contains `workflow_call` and `workflow_dispatch` and does **not** contain
  `push`.

The requested standalone gate conflicts with both: it must run on push to `pre-main` (there is no
`pull_request` CI here) and it is intentionally not part of the main verification fan-out. Adding
the file therefore makes that existing test fail, verified locally:

```
✖ exactly one automatic main workflow reaches every existing standalone verification workflow
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
  + actual - expected
  -   'dependency-change-gate.yml',
```

Resolving it needs a change this package is not permitted to make — either wire the workflow into
`main-verification-pilot.yml` (which keeps the `push` conflict), or grant an explicit exemption in
`tests/ci-main-consolidation.test.mjs`, or move the gate off `push` and run it only on demand. An
agent should not silently relax a CI-consolidation invariant, so the conflict is disclosed here for
the owner to decide instead of being worked around.

## 9. Resolution — 2026-12-18 (`DELEGATED_AGENT_EXECUTED_2026-12-18`)

> Partly superseded the same day by §10: the `execute: true` wiring decided here is kept, but the
> revision binding in force at this revision made that leg impossible to pass on a promotion. The
> decision text below is left intact as it was written.

The owner delegated this campaign's integration decisions in full, so the conflict was settled
without relaxing the invariant. Two of the three disclosed options were combined:

- the `push: [pre-main, main]` trigger was removed, so
  `tests/ci-main-consolidation.test.mjs` still sees exactly one automatically triggered workflow;
- the leg is called by `main-verification-pilot.yml` with `execute: true`. The pilot now
  aggregates 23 calls (21 before, plus this leg and the inert `release-distribution` leg), and the
  pinned inventory count in its verdict step moved to 23 with the test's assertion;
- on a push the called leg inherits `github.event.before`, the previous `main` tip, so the gate
  evaluates the range that was actually promoted instead of an empty self-comparison.

What this does not restore: `pre-main` pushes are no longer gated automatically, because this
repository has no non-pilot automatic trigger and no `pull_request` CI. A sensitive-surface change
therefore reaches `main` with the owner-record check running *at* promotion, not before it; a
change without an owner record is disclosed by the consolidated verdict rather than prevented from
landing. Evaluate a `pre-main` range on demand before promoting:

```sh
gh workflow run dependency-change-gate.yml -R zarc-labs/ZARC-Studio \
  -f base=<sha> -f head=<sha> -f execute=true
```

Provenance: agent-authored under the owner's standing delegation for this campaign. Not an
independent human review, and a passing gate is not a dependency, licence or security review.
No reviewer, approver or review date is recorded here; none was supplied.

## 10. Correction — the §9 wiring was unsatisfiable as written (`DELEGATED_AGENT_FIX_2026-12-18`)

§9 runs the leg with `execute: true` so the promoted range is owner-record-checked at promotion. At
that revision the binding rule made the leg **impossible to pass** whenever the promoted range
contained a sensitive change. It therefore did not enforce owner approval; it guaranteed a red
consolidated verdict for any such promotion. §8 and §9 are left as written; this section records the
measurement and the repair.

The reason is structural: a record has to live in `head`'s tree, because `loadRecords` reads the
checked-out working tree, and the rule demanded `headSha` equal the evaluated head. On a push, head
*is* the commit being pushed, and a commit SHA cannot be written into a file inside that commit.

Measured in a scratch repository (`git init` in a temp directory, deleted afterwards; path elided
where it names a local user). Commits: `BASE` → `A` (adds `schemas/x.json`) → `B` (adds an `OWNER`
record) → `C` (modifies `schemas/x.json` again). Tool at `e08dbf15`, i.e. before this correction:

| Evaluated range | Record binds | Result |
| --- | --- | --- |
| `BASE..A` | `BASE..BASE` (record written inside the change commit) | exit 1 — `APPROVAL_REVISION_MISMATCH` + `APPROVAL_RECORD_MISSING` |
| `BASE..B` | `BASE..A` (record written correctly, in the next commit) | exit 1 — same two findings. **This is the promotion shape; it could never pass.** |
| `BASE..A` | `BASE..A` | exit 0 — reachable only when the caller pins `--head` to the recorded commit |

The middle row is what a promotion push does: `dependency-change-gate.yml` defaults
`HEAD_REF` to `github.sha` and the pilot passes no `base`/`head` inputs, so every sensitive promotion
landed in the unsatisfiable case.

Also measured, and disclosed rather than used: before this correction, dispatching
`main-verification-pilot.yml` at the tip `main` already sat on made the leg pass **vacuously**. With
no `github.event.before` on a dispatch, `base` falls back to `origin/main`, which equals `head`, the
range is empty, and "no sensitive changes" reports `PASS` at the same commit whose push run had just
failed. That is a route around the leg, not a verification. §10.2 closes it.

### 10.1 The repair

A record may now bind the **change** as well as the evaluated range: `headSha` = the commit that
last modified the covered path inside the range (`git log -1 --format=%H%n%P` over
`merge-base..head`), `baseSha` = that commit's first parent. `run()` computes the bindings for every
sensitive path and passes them to `evaluateChange`; a plumbing failure degrades to the stricter
range-only behaviour rather than to a pass. The report prints an
`author   <path> <- commit <sha> (parent <sha>)` line per sensitive path so an approver binds real
SHAs instead of guessing them, and `--json` exposes them as `changeBindings`.

This is not a relaxation of what may be approved: the authority classes, the field validation, the
`paths` restriction and the refusal of `DELEGATED_AGENT` are untouched, and each binding is still
compared exactly.

### 10.2 What still fails, and the new refusals

- `DELEGATED_AGENT` authority still never satisfies the gate. Measured end-to-end after the repair:
  the same well-formed, correctly change-bound record with only `authority` swapped returns
  exit 1 with `OWNER_APPROVAL_OUTSTANDING`, and the pure test pins that it yields that finding
  **alone** — the binding change does not smuggle an agent record through.
- A record bound to a **superseded** change commit still fails (measured exit 1): once a later commit
  touches the path, the recorded delta no longer describes it, so an approval cannot survive an
  unauthorised follow-up edit.
- A degenerate range is now refused instead of passed: when base and head resolve to the same commit
  the tool prints `Dependency/contract change gate: NOT EVALUATED` and exits `2` (measured), closing
  the vacuous-dispatch route above.
- Partial path coverage still fails per path, and a record covering one sensitive path cannot cover
  another (both pinned by tests).

### 10.3 Measured after the repair

Same scratch construction, same four invocations, tool as corrected here:

| Case | Result |
| --- | --- |
| promotion shape: record in the child commit binding the change commit, evaluated at the new tip | exit 0 `PASS`, with the `author` line naming the change commit |
| same record, path re-modified by a later commit | exit 1 `APPROVAL_REVISION_MISMATCH` + `APPROVAL_RECORD_MISSING` |
| same record, `authority` = `DELEGATED_AGENT` | exit 1 `OWNER_APPROVAL_OUTSTANDING` |
| no record at all | exit 1 `APPROVAL_RECORD_MISSING` + `NO_APPROVAL_RECORDS` |

`node --test tests/dependency-change-gate.test.mjs`: 16 pass, 0 fail.

### 10.4 Limits this leaves

- A change spread across several commits is bound to the last one that touched the path. Earlier
  commits in the range are represented only by that final delta; per-commit provenance still means
  reading `git log -- <path>`.
- Nothing authenticates who wrote a record (§7 unchanged). Binding makes a record *specific*; it does
  not make it *attributable*.
- The leg still runs at promotion rather than before it — §9's residual stands. Evaluating a
  `pre-main` range on demand is still the pre-promotion route, and it works against a record bound to
  the change commit.

Provenance: `DELEGATED_AGENT_FIX_2026-12-18`, agent-authored under the owner's standing delegation.
This correction repairs a control that could not pass; it does not approve, review or assess any
dependency, contract or record. No reviewer, approver or review date is recorded here; none was
supplied.

## 11. First OWNER record in the directory — 2026-12-18 (`DELEGATED_AGENT_APPROVAL_TRANSCRIBED_2026-12-18`)

§6 was accurate for its revision. It no longer is: `evidence/dependency-approvals/` now exists and
holds one record, `2026-12-18-scenario-schema.json`, covering `schemas/scenario.schema.json` as changed
by `ef81fd2c5fbb353a4b03cf1f698f0331efa0382c` (PR #792) and bound to that commit plus its parent, which
is what §10 makes possible. The owner directed it in-channel and chose `ownerHandle: "@unlisted"` from
the options presented; the rationale, the non-claims and the conflict with the `agents.md` instruction
"do not write an owner record on an owner's behalf" are recorded in
[governance/dependency-approval-2026-12-18.md](governance/dependency-approval-2026-12-18.md).

Measured, on the real repository rather than a scratch tree:

```
$ node tools/dependency-change-gate.mjs --base origin/main --head origin/pre-main
Dependency/contract change gate: FAIL      # before the record existed, exit 1
  changed  schemas/scenario.schema.json
  author   schemas/scenario.schema.json <- commit ef81fd2c… (parent 08536350…)
  GATE_FAIL APPROVAL_RECORD_MISSING (schemas/scenario.schema.json): No approval record covers schemas/scenario.schema.json
  GATE_FAIL NO_APPROVAL_RECORDS: No approval records found in the records directory
Dependency/contract change gate: PASS      # after, exit 0
  record   2026-12-18-scenario-schema.json authority=OWNER valid=true satisfiesGate=true
  Owner records cover every sensitive change. No independent review, licence verdict or security assessment is implied.
```

That is the fail-then-pass sequence this gate exists to produce. What it still does not mean: the pass
is presence of an owner-shaped record, not a dependency, licence or security review, not proof that a
human read the diff, and not product acceptance. If a later commit touches the covered path the record
refuses itself by design, so the promotion-time check goes red again until a fresh record is authored —
and a `contracts/` delta from the contracts package will need its own record, because `paths` cannot
cover a file whose authoring commit is not the one bound.

## 12. The directory poisoned itself — 2026-12-18 (`DELEGATED_AGENT_EXECUTED_2026-12-18`)

Consolidated run 50364975777 at main `39f0387c` finished **failure with exactly one non-green
job**, `dependency-change-gate / gate`, plus the derived
`Required consolidated verification verdict`. The uploaded artifact
`dependency-change-gate-50364975777.txt` (artifact id 17258385345) is unambiguous:

```
Dependency/contract change gate: FAIL
Base...head sensitive changes: none
  GATE_FAIL APPROVAL_REVISION_MISMATCH: Record binds 81cfe2b5..23a8cea1, which is neither
    the evaluated 952cc24d..39f0387c nor the commit that made a covered sensitive change.
  GATE_FAIL APPROVAL_REVISION_MISMATCH: Record binds 08536350..ef81fd2c, ...
```

The range carried **zero** sensitive changes, and both cited records are the two §11 owner
records, which were valid and `satisfiesGate=true` on their own line. Cause:
`evaluateChange` pushed `APPROVAL_REVISION_MISMATCH` for every usable record whose bound range
was not the evaluated range, unconditionally, and `verdict` is `findings.length === 0 ? 'PASS' :
'FAIL'`. A record cannot bind a range that did not exist when it was written, so each approval
committed to `evidence/dependency-approvals/` made **every later run fail**, with no sensitive
change involved. The gate was not too strict; it was self-poisoning, and the only way to keep it
green would have been to delete evidence — which §"Evidence and records" in `AGENTS.md` forbids.

Reproduced and repaired. Measured, in this order:

| check | result |
| --- | --- |
| `node tools/dependency-change-gate.mjs --base 952cc24d --head 39f0387c` on the pre-fix tool | `FAIL`, **exit 1**, both `APPROVAL_REVISION_MISMATCH` messages byte-equal to the CI artifact |
| same command on the fixed tool | `PASS`, **exit 0**, each record printed as `unused …(binds a revision range outside this run; authorizes nothing here)` |
| `--base 81cfe2b5 --head 23a8cea1` (the range the first owner record was written for) | `PASS` with three real `changed contracts/…` paths covered — the authorized case still works |
| same authorized range with `--records <empty dir>` | `FAIL`, **exit 1**, per-path `APPROVAL_RECORD_MISSING` + `NO_APPROVAL_RECORDS` — the refusal is intact |
| `node --test tests/dependency-change-gate.test.mjs` with the pre-fix tool | **16 pass / 4 fail** |
| same suite with the fixed tool | **20 pass / 0 fail**, including the pre-existing `a stale record bound to other revisions does not authorize the change` |

`evidence/test-manifest.json` was regenerated in the same commit
(`node tools/de-test-manifest.mjs`): `testCount` 3016 → 3020 and the recorded bytes/sha256 of
`tests/dependency-change-gate.test.mjs` moved. `node --test tests/de-test-manifest.test.mjs`
passes 5/5, which is the gate that asserts the committed manifest equals live discovery.

Two things this does not do. It adds no approval record and changes no `authority`, so no
dependency, contract or schema change gains authorization from it — the two §11 records still
cover exactly the ranges they were written for and nothing else. And it does not weaken the
binding rule: a record that addresses a sensitive path in the run still must match the range or
the change commit, and §5, §10 and §11 above are left as written.

One correction to the file header while I am here: it says "Generated from
`tools/dependency-change-gate.mjs` … do not hand-edit", but the tool never writes this file
(`grep -n "writeFileSync" tools/dependency-change-gate.mjs` is empty; its only references to this
path are comment and limitations strings at lines 21, 30 and 273), and no test reads it either.
The header's determinism claim applies to the tool's output, not to this prose.

## 13. A dispatch-only advisory is not a verification leg — 2026-12-18 (`DELEGATED_AGENT_EXECUTED_2026-12-18`)

§8 disclosed the shape of this conflict for `dependency-change-gate.yml` and §9 resolved it by
wiring that leg into the pilot. PR #787 reproduced the conflict with a workflow for which §9's
resolution is wrong, so the third option §8 lists — "grant an explicit exemption in
`tests/ci-main-consolidation.test.mjs`" — is what was taken here, and this section records the
measurement instead of leaving the relaxation silent.

Adopted file, verbatim trigger and body (`.github/workflows/shared-free-quality-review.yml`):

```yaml
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  quality:
    uses: zarc-labs/.github/.github/workflows/shared-free-quality-review.yml@bdde780e70b84889f577b91e06fbb768715ab2cb
```

Dispatch `50381958449` ("Consolidated main verification", event `workflow_dispatch`, branch
`verify/main-candidate-2026-12-18` at head `599264d1`) concluded **failure** with three non-green
jobs: `verify / verify` (job 155436883501), `lab-browser / browser` (job 155436883922) and the
derived `Required consolidated verification verdict` (job 155447356523). Both test-carrying jobs
report the same single line, so this is one cause reaching two legs, not two defects:

```
not ok 239 - exactly one automatic main workflow reaches every existing standalone verification workflow
  location: '…/tests/ci-main-consolidation.test.mjs:23:1'
  + actual - expected
  -   'shared-free-quality-review.yml',
```

The file broke the invariant twice over: it is unreachable from `main-verification-pilot.yml` (the
`assert.deepEqual([...seen].sort(),files)` at :37) and it declares no `workflow_call` (the
`assert.match(events,/\bworkflow_call\b/)` at :48).

Wiring it in — the §9 answer — was rejected on measured grounds rather than taste. The pilot
aggregates exactly 23 admitted calls, and that count is pinned in two places:
`if len(results) != 23` in the verdict step and `assert.equal(admitted.length,23,…)` at :152. The
23rd is `release-distribution`, an inert leg whose only purpose is to be *structurally* reachable.
Making the advisory the 24th would convert an organisation-owned review that records no approval
into a state the verdict requires to succeed, so an upstream edit to `zarc-labs/.github`, a
free-quota refusal or a runner-image change could turn consolidated verification red on a surface
that gates nothing. ZARC adopted the same workflow as dispatch-only with an enumerated
isolated-set marker (`tests/test_workflow_actions.py`), which is the estate precedent for excluding
an advisory from the gating fan-out.

> **Correction, 2026-12-19.** The paragraph above is preserved verbatim; its counts and line
> citations are the state at that decision and have since moved. Measured at `f16b989a`, the pilot
> aggregates **24** admitted calls, pinned at `if len(results) != 24` in the verdict step
> (`tests/ci-main-consolidation.test.mjs:125`) and `assert.equal(admitted.length,24,…)` at `:217`.
> The `:152` citation above now lands on `assert.match(dist,/persist-credentials: false/)`.
> `release-distribution` is the 14th entry in the verdict's `needs:` list, so "the 23rd" names the
> leg that brought the count to 23 when it was admitted in `06b99290` ("ci: build and reproduce the
> release distribution on a runner"), not a list position. The recorded conclusion is unchanged:
> admitting the advisory would add a leg the verdict requires to succeed on a surface that gates
> nothing. Nothing here rewrites the original reasoning silently.

What the test now enforces, in place of the two dropped assertions, is **more** than before:

- `shared-free-quality-review.yml` is named in an enumerated `advisoryOnly` set, and the set is
  asserted against the directory, so deleting the workflow without editing the test fails. Nothing
  matches by glob; a second advisory cannot join silently.
- the reachability comparison now runs against `files.filter(name=>!advisoryOnly.has(name))`, so a
  *new* unreached workflow still fails exactly as it did before;
- an advisory member must **not** declare `workflow_call` (it must stay uncallable by the pilot),
  must declare `workflow_dispatch`, must not declare any automatic trigger;
- its `permissions:` block must be exactly `contents: read`;
- it must contain exactly one `uses:`, and that call must be a cross-repository reusable workflow
  pinned to a full 40-hex revision — an unpinned or `./`-local advisory fails;
- the file must not mention `secrets.`, `id-token:`, `contents: write`, `pull-requests: write`,
  `deploy` or `release`.

The pin was re-measured on the remote rather than inferred from a local clone: at
`zarc-labs/.github` the revision `c274b6b43efcc26043f8bc4026ad30e547c53c19` resolves, its
`.github/workflows/shared-free-quality-review.yml` blob is `3c0094d9d590e6c8cb2e30a5226bbe1e4ccbebe8`,
and `compare/main…c274b6b4` returns status `behind` (`behind_by: 1`) against `main` at
`01c4d647926e58850015604d4ac96a7f6fc44f86` — so the pinned object is an ancestor of `main` and
survives any branch prune.

2026-12-21 advance, recorded rather than silently applied: the wrapper now resolves
`bdde780e70b84889f577b91e06fbb768715ab2cb`, because the organisation workflow changed its checkout
step from `actions/checkout` v4.2.2 to v7.0.1 and the older pin meant that fix reached no execution.
Measured `git diff c274b6b4..bdde780` on the reusable file is that single `uses:` line; the rest of
the range is organisation documentation. The structural requirements above are unchanged at the new
revision, and the paragraph before this one is left as the dated measurement it is.

Measured controls (`node --test tests/ci-main-consolidation.test.mjs`, run then reverted):

| perturbation | result |
| --- | --- |
| tree as landed | 4 pass / 0 fail |
| advisory given `workflow_call` | the first test fails |
| a second dispatch-only workflow added, unlisted | fails on the deep-equal with `- 'another-advisory.yml'` |
| advisory `contents: read` changed to `contents: write` | fails: `shared-free-quality-review.yml must stay read-only` |

Regenerated in the same change: `evidence/test-manifest.json` via `node tools/de-test-manifest.mjs`
— recorded bytes/sha256 of `tests/ci-main-consolidation.test.mjs` moved 11390 → 13271 and
`600b85edcb22e26d…` → `d2382cd3c4ac73cd…`; `suiteCount` 462 and `testCount` 3021 are unchanged
because no suite was added, renamed or retitled. The writer was re-run after a later prose edit to
that same test file: the digest first recorded in this section was already stale as written, and
`tests/de-test-manifest.test.mjs:32` failed deterministically on it, which is the proof that the
assertion is live and not decorative. It passes 5/5 at the committed state,
which is the gate asserting the committed manifest equals live discovery. Re-run against the other
workflow-reading gates: `ci-zarc-checkout-shared` 3/3, `source-hygiene` 4/4, `source-trace` 2/2,
`w3-delivery-sbom-ci` 8/8, `w3-delivery-platform-support` 5/5. No record in
`requirements/evidence.json` pins any file touched here; the nine records pin
`requirements/authority.json`, `tools/register.py`, `tests/test_register_provenance.py`,
`lab/domain.mjs`, `lab/vendor.mjs`, `tests/evidence.test.mjs`, `tests/vendor.test.mjs` and
`docs/feature-status.md`.

Residual risk, stated rather than assumed away: **nothing verifies that the advisory works.** A
broken organisation-side workflow is invisible to this repository's verdict, by design, because the
advisory grants no approval and its findings are not evidence of review. The mitigation is the
pin revision plus the `contents: read` and single-`uses:` assertions above, which bound what that
file can do, not whether it succeeds. Nothing here records a reviewer, approver or review date;
none was supplied. An agent-authored decision is not an independent human review.

## 14. A covered path could still never be approved — 2026-12-21 (`DELEGATED_AGENT_FIX_2026-12-21`)

`§12` removed the unconditional stale-record finding for ranges carrying **no** sensitive change.
It did not remove the same poisoning for a range that does carry one, and that survived until it
was measured on 2026-12-21. `tools/dependency-change-gate.mjs` fired `APPROVAL_REVISION_MISMATCH`
for any record whose `paths` named a changed sensitive path, whether or not that record was the one
the run relied on. Because a record can never bind a range that did not exist when it was written,
the consequence is absolute: **the first approval for a sensitive path makes every later change to
that path unapprovable.**

Measured instance: this lane published `architecture/boundaries.json` (commit
`6422be58e155984baae385ddc4479afef8cdb8e4`, parent `4e5f8da3511a67381ded3c3b240f183d674c9091`) with
the correctly bound owner record
`evidence/dependency-approvals/2026-12-21-boundaries-cli-history.json`. Running
`node tools/dependency-change-gate.mjs --base abeab66e --head 2f1dea0e` reported that record as
`valid=true satisfiesGate=true` and still exited **1**, because
`evidence/dependency-approvals/2026-12-21-boundaries-wave4-integration.json` names the same path and
binds `0c1751e0..7a259952`.

The fix narrows the finding to the case the §12 comment already said was the only dangerous one: a
stale record is refused **only where it names a sensitive path that this run has not otherwise
authorized**. Coverage is computed first (`uncovered`), and a stale record naming only covered paths
is demoted to `unusedStaleRecords`, which the report prints rather than drops. Nothing about the
authorization rule moved: an unbound record still cannot authorize, a partial record set still fails
the uncovered path, and a `DELEGATED_AGENT` record still cannot substitute for an owner.

Proof the guard is live: `node --test tests/dependency-change-gate.test.mjs` → 21 pass at the
committed state. Replacing `couldBeReliedOn` with `addressesSensitive` — that is, deleting only the
new condition — turns exactly one test red,
`a stale record naming an already-authorized path is history, not a second failure`, and restoring it
returns 21/21. After the fix the same real window reads
`Dependency/contract change gate: PASS` with the wave-4 record listed as `unused`.

Note on the report field that misled the reading of this run:
`records[].satisfiesGate` is computed as `valid && authority === 'OWNER'`
(`tools/dependency-change-gate.mjs:228`), so it says a record is *shaped* like an approval, not that
it authorizes this change — a record can print `satisfiesGate=true` and be `unused` in the same run.
The gating predicate is the `covered`/`uncovered` computation, not that flag. Not changed here:
renaming a published report field is a contract edit and belongs to an owner decision.

No reviewer, approver or review date is recorded or implied, no assertion was deleted, and no
approval is claimed by this section; §30 baseline states are untouched.
