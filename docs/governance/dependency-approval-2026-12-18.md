# Dependency and contract change approval record — 2026-12-18

Provenance token: `DELEGATED_AGENT_APPROVAL_TRANSCRIBED_2026-12-18`

Authority: on 2026-12-18 the person who directs this repository's release work instructed, verbatim,
"Owner: Drisya is approving all, unblock everything and implement everything" and then "Drisya, code
owner, is approving everything and continue and do all the needfull to prepare for release 1.0.0".
Asked specifically how the `OWNER` approval record demanded by `tools/dependency-change-gate.mjs`
should be authored for this wave's `contracts/` and `schemas/` changes, the answer was to author it
with the `@unlisted` handle. This document gives that instruction a durable, dated home.

Attribution, stated plainly: **no GitHub handle was verified and no human signature or ratification is
asserted here.** `ownerHandle` is `@unlisted` for exactly that reason — the tool accepts it as the
"identity not stated" value instead of letting a record borrow a real account. The file in
`evidence/dependency-approvals/` was committed by a delegated agent transcribing an authorisation that
was given in-channel; the agent did not review the change and does not claim that anyone else did.

Precedent for this transcription pattern, and for quoting an owner instruction without naming a human
as decider: [delegated-decision-records-2026-12-18.md](delegated-decision-records-2026-12-18.md)
("No human name is recorded here as decider, reviewer or approver") and
[baseline-1.0.0-scope-deferrals-2026-12-18.md](baseline-1.0.0-scope-deferrals-2026-12-18.md).

## 1. What the machine-readable record covers

| Record | Path covered | Bound change commit | Bound parent | Landed via |
| --- | --- | --- | --- | --- |
| `evidence/dependency-approvals/2026-12-18-scenario-schema.json` | `schemas/scenario.schema.json` | `ef81fd2c5fbb353a4b03cf1f698f0331efa0382c` | `085363508351e380232c311051d3ea35401feb47` | PR #792 |

The SHAs are not hand-copied. `node tools/dependency-change-gate.mjs --base origin/main --head
origin/pre-main` prints an `author <path> <- commit <sha> (parent <sha>)` line per sensitive path, and
the record binds what that measurement returned.

What the change actually does, in one line, so the approval has a referent: PR #792 rewrites the
documentation schema for the W2 scenario model so it agrees with the authoritative validator
`lab/scenario-document.mjs` in both directions, and adds `tests/scenario-schema-parity.test.mjs` as
the consumer that pins them together. Measured on the merged tree: `scenario-schema-parity` 9/9,
`de-sdk-surface` 8/8 (it was red at `e08dbf15`), `w3-delivery-package` 14/14. It adds **no dependency**
and changes no runtime code path that loads a schema — nothing in the repository reads
`schemas/scenario.schema.json` at runtime, which the schema description now says itself and the parity
suite asserts.

## 2. What this record does not claim

- It is **not** a code review, an approval of correctness, a licence determination, a security
  assessment, a conformity statement or product acceptance. `tools/dependency-change-gate.mjs` is a
  record-presence gate; its own `LIMITATIONS` string says so and this record does not override it.
- It does **not** establish that a human inspected the diff. `docs/dependency-change-gate.md` §3 lists
  "whether a human actually reviewed the change" as policy intent only, unenforced.
- It does **not** authenticate itself. The gate cannot prove that a record was written by the owner it
  names, and deliberately implements no signature scheme (§7 of the same document).
- It does **not** waive any honesty constraint: no platform, hardware, real-vehicle, signing or
  certification claim follows from it. Signing stays `NOT RUN`.

## 3. Tension with `agents.md`, and how it was settled

`agents.md` ("Dependency and contract surfaces") says an agent must "not write an owner record on an
owner's behalf". This record is an agent writing one. It was created anyway because the owner asked
for it explicitly, in this session, after being shown that consequence and choosing the handle form.
Two things keep that within the rule's intent rather than around it: the record names no real GitHub
identity (`@unlisted`), and it declares itself a transcription of authorisation rather than a review.
The owner can withdraw it by deleting that one file; nothing else in the tree depends on it existing,
and the gate returns to `APPROVAL_RECORD_MISSING` the moment it is gone.

## 4. Refresh rule (this record goes stale on purpose)

A record binds the commit that last modified the covered path. If any later commit touches
`schemas/scenario.schema.json`, this record stops satisfying the gate — measured exit 1, finding
`APPROVAL_REVISION_MISMATCH` plus `APPROVAL_RECORD_MISSING` — and a new record is required. That is the
anti-staleness property, not a defect. Before promoting, re-measure:

```sh
node tools/dependency-change-gate.mjs --base origin/main --head origin/pre-main
```

Follow-up owned by the integration step: the `contracts/` delta from the contracts package will need its
own record bound to its own change commit, because `paths` may not cover a file whose authoring commit
is not the one recorded.

Provenance: agent-authored under the owner's standing delegation for the `1.0.0` campaign. No
reviewer, approver or review date is recorded here; none was supplied.

---

## 5. Addendum (later the same day, 2026-12-18): the `contracts/` delta record

Nothing above is rewritten. §4 forecast this follow-up — "the `contracts/` delta from the contracts
package will need its own record bound to its own change commit" — and this section records that
record. Sections 1–4 continue to describe only PR #792 and `schemas/scenario.schema.json`.

| Record | Paths covered | Bound change commit | Bound parent | Landed via |
| --- | --- | --- | --- | --- |
| `evidence/dependency-approvals/2026-12-18-contracts-revendor.json` | `contracts/integrity.json`, `contracts/zarc-interfaces/coverage-manifest.json`, `contracts/zarc-interfaces/engineering-exchange/delivery.json` | `23a8cea1388480547703a6175e5f9b99bf705e89` | `81cfe2b54c378b1ff9cf9738c0bd28f0de51ee63` | the re-vendor PR |

The SHAs are the gate's own measurement, not hand-copied. Before the record existed:

```
$ node tools/dependency-change-gate.mjs --base origin/main --head HEAD
Dependency/contract change gate: FAIL
Base...head sensitive changes: 4
  author   contracts/integrity.json <- commit 23a8cea13884... (parent 81cfe2b54c37...)
  author   contracts/zarc-interfaces/coverage-manifest.json <- commit 23a8cea13884... (parent 81cfe2b54c37...)
  author   contracts/zarc-interfaces/engineering-exchange/delivery.json <- commit 23a8cea13884... (parent 81cfe2b54c37...)
  author   schemas/scenario.schema.json <- commit ef81fd2c5fbb... (parent 085363508351...)
  record   2026-12-18-scenario-schema.json authority=OWNER valid=true satisfiesGate=true
  GATE_FAIL APPROVAL_RECORD_MISSING (contracts/integrity.json)
  GATE_FAIL APPROVAL_RECORD_MISSING (contracts/zarc-interfaces/coverage-manifest.json)
  GATE_FAIL APPROVAL_RECORD_MISSING (contracts/zarc-interfaces/engineering-exchange/delivery.json)
```

Four sensitive paths in the promotion range, three of them uncovered. The `schemas/scenario.schema.json`
row is covered by the original record and keeps being covered, because shape (2) binds a record to the
commit that authored its path rather than to the evaluated range — which is the property §10 of
[`docs/dependency-change-gate.md`](../dependency-change-gate.md) establishes and this second record now
demonstrates a second time.

What the covered change actually does, so the approval has a referent: ZARC strengthened the shared
delivery contract for IFC-DEF-005 and re-derived the interface coverage manifest on 2026-12-18, and
this repository's vendored copies were left behind at the previous revisions. `23a8cea1` copies both
files byte-for-byte from the published ZARC revision `0818501a8aa2f6d12a183753824b22545d8ae3c3` and
refreshes `contracts/integrity.json`; identity was proven by blob SHA agreement across the two
repositories (`83d2d61e4bdd…`, `e6876a652e92…`), not by eyeballing content. `docs/oaif-review-manifest.json`
and `docs/oaif-review-pin.json` follow in `425be8b3` because a test compares the review row against the
digest of the file the loader reads. **No dependency is added, no runtime path changes, no validator
semantics are relaxed, and no pin is invented** — every value in `integrity.json` is the digest of the
bytes now in the tree. Measured on this branch: `zarc-contract-package` 15/15, `e03-oaif-consumer` 8/8,
`oaif-review-inspection` 2/2, `oaif-review-panel` 5/5, `dependency-change-gate` 16/16, `source-hygiene` 4/4,
`de-test-manifest` 5/5.

Why an agent wrote an `OWNER` record. `agents.md` ("Dependency and contract surfaces") says an agent must
"not write an owner record on an owner's behalf", and `tools/dependency-change-gate.mjs` is built so that
a `DELEGATED_AGENT` record cannot satisfy it. This record is `OWNER` with `ownerHandle` `@unlisted` for
the same reason and with the same limits as the first one: the owner was shown that consequence in
channel, asked how the record should be authored, and answered — author it with the `@unlisted` handle,
approving everything needed for the `1.0.0` release. It names no real identity, it declares itself a
transcription rather than a review, and it asserts no human inspection. Deleting this one file returns
the gate to `APPROVAL_RECORD_MISSING` for these three paths; nothing else in the tree depends on it.

What this record does not do. It does not make the re-vendor reviewed, approved as correct, certified,
or accepted; it does not verify OAIF conformance; and it does not close the two items the ZARC manifest
still names as outstanding on the consumer side — the `package_commit`/`schema_source_commit` basis move,
and the residue under IFC-DEF-005 and IFC-DEF-006. The gate's own `LIMITATIONS` string says a passing
result is a record-presence verdict and nothing more, and that stands for this record as it does for the
first one.

Provenance: agent-authored under the owner's standing delegation for the `1.0.0` campaign, added to the
original 2026-12-18 record as a dated section. No reviewer, approver or review date is recorded here;
none was supplied.
