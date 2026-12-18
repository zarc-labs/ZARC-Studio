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
| `tests/dependency-change-gate.test.mjs` | 11 tests over the pure decision logic and the measured CODEOWNERS gaps. |

Run it locally against any two refs:

```
node tools/dependency-change-gate.mjs --base origin/pre-main --head HEAD
node tools/dependency-change-gate.mjs --base <sha> --head <sha> --records <dir> [--json]
```

Exit codes: `0` pass, `1` gate failure, `2` the gate could not evaluate (unresolvable ref or bad
argument). Code `2` is deliberately not a pass.

## 3. Enforced versus policy-intent

**Enforced by code:**

- A change to a sensitive path must be covered by a record file (`*.json`) in the records
  directory, default `evidence/dependency-approvals/`, that validates against
  `zarc-studio.dependency-approval/1`.
- The record must bind the evaluated `baseSha` (merge-base) and `headSha`. A record written for a
  different revision is rejected as `APPROVAL_REVISION_MISMATCH`.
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
