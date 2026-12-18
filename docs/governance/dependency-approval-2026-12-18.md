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
