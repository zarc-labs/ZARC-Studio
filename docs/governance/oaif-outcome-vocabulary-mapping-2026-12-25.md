# OAIF contract outcomes ↔ Studio provider operation status — mapping record (2026-12-25)

Provenance: `DELEGATED_AGENT_ZARC_W9_STUDIO_VOCAB_2026-12-25`. No reviewer, approver or review date is
recorded here, and none is implied; no human supplied one. This is an agent-authored record, so it is
not an independent review, an admission, a conformance claim, a qualification or a certification.

Register row: `O1::O1-015` (register id `PRD-134`), repo `cross`, severity Medium, fix_class free.
Studio tree measured at `badcf6eb739bc51b04d3318de9b16527abd542cd`. OAIF authority text read
**read-only** at `dbad33f830eb55920e7f625a0d67a72a9c56c72e`; no OAIF file was edited by this lane, and
none may be this wave (a live single-writer session owns OAIF).

## 0. What this record is, and what it is not

It is the Studio half of the row: a single place in this repository that states, token by token, which
provider operation status may stand for which OAIF contract outcome category, and which categories have
no counterpart on the status axis at all. `tests/oaif200-outcome-vocabulary-mapping.test.mjs` reads the
machine-readable block below and refuses an unmapped value in either list, so this record cannot drift
from the two vocabularies silently.

It is **not**:

- a rename or a merge of either vocabulary. The lead correction on the row (2026-12-24T21:30:00Z) states
  that renaming or merging is a contract change owned by the `cross.contract` band; nothing here renames,
  merges, adds to or removes from `OPERATION_STATUS`, `FINAL_OPERATION_STATUS` or the outcome list.
- a string-equality translation table. Three tokens are spelled the same on both sides and mean different
  things; §5 states why no consumer may map them by spelling, and the test refuses an edge that claims
  unconditional equivalence.
- an authority grant. OAIF's `specification/core.md:77` assigns each outcome's "wire code, retries,
  correlation, cancellation races, deadline handling and result retrieval" to the relevant binding. This
  record is a consumer's statement about its own surface, not that binding, and it admits no interface.
- a runtime change. No Studio module was edited to make the mapping true; every claim in §3 and §4 cites
  code that already exists at the measured revision, with the citation that proves it.

This record supersedes nothing. It complements `docs/oaif-outcome-status-axis-2026-12-24.md`, which states
that the two axes are orthogonal and deliberately introduced no gate; that note stays as written (evidence
is append-only history — `AGENTS.md`, "Evidence and records"), and §6 below records what this lane added
on top of it and why the earlier "no gate" sentence did not cover the check added here.

## 1. The two vocabularies, as measured

Studio side — three closed lists in `core/contracts.mjs`, all imported live by the test:

| Line | Constant | Members | Count |
| --- | --- | --- | --- |
| `core/contracts.mjs:54` | `OPERATION_STATUS` | `queued`, `running`, `succeeded`, `failed`, `cancelled` | 5 |
| `core/contracts.mjs:55` | `FINAL_OPERATION_STATUS` | `succeeded`, `failed`, `cancelled` | 3 |
| `core/contracts.mjs:56` | `CANCELLATION_REASONS` | `cancellation-requested`, `operation-finished`, `not-cancellable` | 3 |
| `core/contracts.mjs:58` | `PROVIDER_HEALTH` | `ok`, `degraded`, `unavailable`, `unknown` | 4 |
| `core/contracts.mjs:60` | `AUTHORIZATION_STATES` | `not-requested`, `granted`, `denied` | 3 |
| `core/errors.mjs:12-14` | `CODES` | `invalid-input`, `unsupported-version`, `limit-exceeded`, `unknown-identifier`, `conflict`, `cancelled`, `internal` | 7 |

Authority side — twelve outcome categories. At the measured OAIF revision the single authority for the
list is the `OUTCOMES` mapping at `oaif/outcome.py:15-34` (`CATEGORIES = tuple(OUTCOMES)` at `:35`, and the
acceptance/completion phase projection at `:41-46`); `schemas/interface.schema.json:405-420` repeats the
same list as `$defs/outcome.enum`, and `oaif/outcome.py:9-14` says so in its own header. `oaif/contract.py`
does **not** enumerate the tokens: measured at that revision the only `outcome` strings in it are the
comment at `:337` and the local import `from .outcome import check_member` at `:1005`. The row's evidence
pointer named `oaif/contract.py`; §7 records that correction, because a future fold aimed at the wrong
file would leave the vocabulary unguarded.

`$defs/member` admits an `outcomes` key on the `property`, `operation` and `action` branches and not on
`event` or `stream` — measured by enumerating the branch property sets in that schema.

Studio's own validator carries no outcomes construct, because it is a copy of the **2.0.0** grammar:
`examples/oaif-2.0.0/schemas/interface.schema.json` `$defs` is `name`, `typeRef`, `namedType`, `member`,
`facets`, `artifactRef` — no `outcome` — and the `MEMBER_KEYS` table at `core/oaif200-validate.mjs:67-73`
lists no `outcomes` key, so `:398` reports `MEMBER_UNKNOWN_KEY` for a member that declares one. The test
exercises that refusal against the vendored example contract rather than asserting it in prose.

Consequence, stated plainly: on Studio's provider-protocol surface there is **no in-band channel for a
contract outcome at all**. The two lists have never met; when they do meet, it is in this record.

## 2. Machine-readable mapping

The block below is the only machine-readable form of the claim. Field meanings are in §3 and §4; the
disposition vocabulary is closed and the test refuses any value outside it.

```mapping-record
{
 "schema": "zarc-studio.outcome-vocabulary-mapping/1",
 "record": "docs/governance/oaif-outcome-vocabulary-mapping-2026-12-25.md",
 "provenance": "DELEGATED_AGENT_ZARC_W9_STUDIO_VOCAB_2026-12-25",
 "provider_status_source": "core/contracts.mjs:54",
 "contract_authority": {
   "repository": "zarc-labs/OAIF",
   "revision_observed": "dbad33f830eb55920e7f625a0d67a72a9c56c72e",
   "vocabulary_home": "oaif/outcome.py:15-34",
   "schema_home": "schemas/interface.schema.json:405-420",
   "grammar_status": "grammar/capability-matrix.md row D3-16 (not-yet-migrated)"
 },
 "provider_status": [
   {"token": "queued", "axis": "operation lifecycle", "phase": "pre-terminal",
    "satisfies": [], "disposition": "no-counterpart",
    "evidence": "core/contracts.mjs:55,859"},
   {"token": "running", "axis": "operation lifecycle", "phase": "pre-terminal",
    "satisfies": [], "disposition": "no-counterpart",
    "evidence": "core/contracts.mjs:55,883,914"},
   {"token": "succeeded", "axis": "operation lifecycle", "phase": "terminal",
    "satisfies": ["succeeded"], "disposition": "conditional",
    "condition": "the adapter itself returned this terminal status and the progress invariant held; a transport or IPC success is not this claim",
    "evidence": "core/contracts.mjs:437,897"},
   {"token": "failed", "axis": "operation lifecycle", "phase": "terminal",
    "satisfies": ["failed", "timeout", "invalid"], "disposition": "collapse",
    "condition": "which category it is comes from the newest diagnostic code, never from the status token",
    "discriminator": {
      "operation.adapter-failed": "failed",
      "operation.timeout": "timeout",
      "operation.invalid-result": "invalid"
    },
    "evidence": "core/contracts.mjs:874,894,905,921"},
   {"token": "cancelled", "axis": "operation lifecycle", "phase": "terminal",
    "satisfies": ["cancelled"], "disposition": "conditional",
    "condition": "only when cancellationOutcome reports cancelled true; a cancellation request is not a cancellation",
    "evidence": "core/contracts.mjs:715-738,934,1097-1103"}
 ],
 "contract_outcomes": [
   {"token": "accepted", "reach": "no-counterpart",
    "note": "startOperation replies with the operation as accepted, and its status is queued; this record declines to equate them, because queued is a lifecycle position and accepted is an admission claim on the acceptance phase",
    "evidence": "core/contracts.mjs:137-141,859; oaif/outcome.py:41"},
   {"token": "succeeded", "reach": "from-status", "statuses": ["succeeded"],
    "evidence": "core/contracts.mjs:437,897"},
   {"token": "rejected", "reach": "other-axis", "axis": "thrown error code",
    "note": "a refusal at the boundary raises a StudioError before any operation exists, so no status can carry it",
    "evidence": "core/contracts.mjs:409,860,940-941; core/errors.mjs:12-14"},
   {"token": "failed", "reach": "from-status", "statuses": ["failed"],
    "caveat": "the same status token also carries timeout and invalid-result, so a bare failed does not establish this category",
    "evidence": "core/contracts.mjs:874,894"},
   {"token": "cancelled", "reach": "from-status", "statuses": ["cancelled"],
    "evidence": "core/contracts.mjs:934,1097-1103"},
   {"token": "timeout", "reach": "from-status", "statuses": ["failed"],
    "caveat": "no status token; the category is recorded as failed plus the diagnostic code operation.timeout",
    "evidence": "core/contracts.mjs:916-921"},
   {"token": "unavailable", "reach": "other-axis", "axis": "provider standing condition",
    "note": "PROVIDER_HEALTH carries the spelling unavailable, and it is a state of the provider, not the result of a call",
    "evidence": "core/contracts.mjs:58,514"},
   {"token": "invalid", "reach": "from-status", "statuses": ["failed"],
    "caveat": "only for an adapter terminal result Studio cannot admit; an invalid request is refused on the error axis before an operation exists",
    "evidence": "core/contracts.mjs:409,430,905"},
   {"token": "unauthorized", "reach": "other-axis", "axis": "provider authorization state",
    "note": "AUTHORIZATION_STATES denied is a grant state; the contract header states that no role, panel or provider label is ever treated as authorization",
    "evidence": "core/contracts.mjs:20-21,60,507-513"},
   {"token": "stale", "reach": "none",
    "note": "the nearest mechanism is the operation sequence, which lets a consumer drop a stale update; it is an ordering device, not a category",
    "evidence": "core/contracts.mjs:829-831,847"},
   {"token": "unsupported", "reach": "other-axis", "axis": "provider refusal record",
    "note": "a provider states what it refuses with a capability plus a reason, and a protocol mismatch raises unsupported-version; neither is an operation status",
    "evidence": "core/contracts.mjs:490-505; core/errors.mjs:12-14"},
   {"token": "conflict", "reach": "other-axis", "axis": "thrown error code",
    "note": "the error code conflict is a second in-repo spelling of this token; it is raised, never stored as a status",
    "evidence": "core/contracts.mjs:836,842,886,913,936; core/errors.mjs:12-14"}
 ]
}
```

## 3. Provider status → contract outcome (semantics of each edge)

`queued` and `running` have **no counterpart**, and that is not an oversight in the grammar. OAIF's
vocabulary is phased: `oaif/outcome.py:41-46` assigns only `accepted`/`rejected` to acceptance and
only `succeeded`/`failed`/`cancelled` to completion, and the remaining seven categories report "why no
result was obtained". An in-progress operation has obtained no result *yet*, which is a different
statement from any of the twelve. `specification/core.md:73` puts progress where it belongs — as a
member field of an action ("typed progress", the `feedback` key), not as an outcome. Studio agrees
structurally: `FINAL_OPERATION_STATUS` (`:55`) is exactly the terminal subset, `advanceOperation` refuses
to walk a terminal status backwards (`:841-843`), and `reportProgress` refuses progress on a non-running
operation (`:883`). So the two pre-terminal statuses map to nothing, and the record says so rather than
inventing a category.

`succeeded` may stand for the outcome `succeeded`, **conditionally**. Two invariants in the code carry the
condition: an operation may not report success before its work is complete (`:437` — "reports success
before the work is complete" is a refusal), and the terminal status is the *adapter's* own answer, checked
against `FINAL_OPERATION_STATUS` (`:897`). What the record pointedly does not say is that a successful
`postMessage`/IPC round trip is a success: `specification/core.md:77` states "a successful transport
response never implies domain success", and Studio's reply shape for a subscription update carries the
operation, not a verdict.

`failed` is a **collapse**, and this is the sharpest edge in the record. One status token carries at least
three OAIF categories, because the runner funnels three distinct events into it: adapter rejection or a
thrown `run()` (`:894`, code `operation.adapter-failed`), an adapter terminal result Studio cannot admit
(`:905`, `operation.invalid-result`), and an exceeded deadline (`:921`, `operation.timeout` — with the
header comment at `:853` stating flatly that "a deadline is failure"). Therefore a Studio `failed`
establishes only that no usable result was obtained; the discriminating information is the newest
diagnostic code, and the record names the three codes the protocol layer emits itself. A consumer that
reads a bare `failed` as the OAIF `failed` category is making a claim Studio did not make. Diagnostic
codes are pattern-checked strings (`:409` with `CODE_PATTERN` at `:163`), not a closed enumeration, so a
provider may emit a code outside these three; the honest disposition for an unrecognised code is `failed`
at best, never a stronger category.

`cancelled` may stand for the outcome `cancelled`, **conditionally**, and the condition is the point.
Studio separates the cancellation *request* from the cancellation *fact*: `cancellationOutcome`
(`:1097-1103`) returns `cancelled:true` only when the operation's status really is `cancelled`, and
otherwise returns `cancelled:false` with `reason` `operation-finished`, `not-cancellable` or
`cancellation-requested`; `:934` sets `cancelled` for a queued operation, and an adapter that refuses the
request raises a conflict instead of reporting a cancellation (`:936`). OAIF's own definition matches that
caution — `oaif/outcome.py:23` calls `cancelled` "best effort unless a binding guarantees stronger
behavior and never a guarantee of undo". A `cancellation-requested` record is not the `cancelled`
category; it is a request whose outcome phase, if OAIF ever assigned one to it, would be the acceptance
phase, and this record declines to assign it (§7 owner item).

## 4. Contract outcome → provider status (the nine with no counterpart)

Five categories are reachable only through the collapse described above — `succeeded`, `failed`,
`cancelled`, `timeout`, `invalid` — and each of the last two arrives with a diagnostic code, not a token.
The remaining seven are not carried by the status axis at all, and the record names the Studio surface
that does carry each, because "no counterpart" without a location is a dead end for an integrator:

- `rejected`, `conflict` — the thrown-error axis. `fail(CODES.*)` raises a `StudioError` with code
  `invalid-input`, `limit-exceeded`, `unknown-identifier`, `conflict`, `internal`
  (`core/errors.mjs:12-14`), raised at the boundary that admits or addresses the request rather than
  stored as a status (`:860-862`, `:940-941`). Note the
  trap: the code *value* `conflict` and the code *value* `cancelled` are bare strings that collide with
  two OAIF categories on a third axis. No cross-axis string equality is lawful.
- `unavailable` — the provider standing-condition axis (`PROVIDER_HEALTH:58`, validated at `:514`). A
  provider may report `degraded` while every operation succeeds; a standing condition is not a call
  outcome.
- `unauthorized` — the provider authorization axis (`AUTHORIZATION_STATES:60`, `:507-513`), which the
  contract header itself refuses to read as authorization (`:20-21`).
- `unsupported` — the provider refusal record (`:490-505`: capability plus mandatory reason) and the
  `unsupported-version` error code.
- `stale` — nowhere. The only adjacent mechanism is `sequence`, which exists so "a consumer can drop a
  stale update" (`:829-831`, `:847`). `docs/oaif-outcome-status-axis-2026-12-24.md:41-45` measured zero
  occurrences of the token `stale` in `core/`; re-measure before quoting that.
- `accepted` — no status token. `:137-141` describes the `startOperation` result as "The operation as
  accepted, with an honest cancellable flag", and `:859` requires a `queued` operation with `sequence` 0.
  The prose uses the OAIF word; the enum does not carry the category. Whether `queued` *is* acceptance for
  an asynchronous member is an authority question (§7), so this record states the adjacency and stops.

## 5. Why no consumer may translate by spelling

Three tokens — `succeeded`, `failed`, `cancelled` — are spelled identically in both lists. The overlap is
lexical, and the OAIF side already records the same hazard in its own dialect work: `grammar/capability-matrix.md`
row D3-16 rejects the tempting near-miss that `succeeded`/`failed`/`cancelled` in `collection/dialect4/model.py:17`
`ACTION_STATES` are a mapping, because "that machine is over a different subject". Studio has its own
version of that hazard, with three axes rather than two: an operation status, an error code value, and a
provider health value.

So the rule this record states, and the rule the test enforces on the record's own shape: a mapping edge
is either `conditional` or `collapse`, never an unconditional equivalence, and a pre-terminal status or an
unreachable category is recorded as such instead of being given a best-guess counterpart. `specification/core.md:77`
assigns the missing piece — wire code and the rest — to a binding. No binding has been authored here.

## 6. What the test checks, and how it cannot pass vacuously

`tests/oaif200-outcome-vocabulary-mapping.test.mjs` reads the block in §2 and:

1. imports `OPERATION_STATUS`, `FINAL_OPERATION_STATUS`, `CANCELLATION_REASONS`, `PROVIDER_HEALTH` and
   `AUTHORIZATION_STATES` from `core/contracts.mjs` **live**, so the record is compared against the code
   rather than against another copy of the claim;
2. derives the twelve categories a second time, from the verbatim `specification/core.md:77` quotation
   inside `docs/oaif-outcome-status-axis-2026-12-24.md`, and requires set equality with the record — two
   independent in-tree transcriptions must agree;
3. refuses an unmapped value in **either** list, in both directions: a token in a vocabulary that the
   record does not account for, and a token the record names that the vocabulary no longer contains;
4. requires every status row to declare a disposition from the closed set and a non-empty `evidence`
   citation, requires `satisfies` to be a subset of the outcome vocabulary, and requires the two
   directions to agree: `timeout` is reachable exactly because the `failed` row collapses to it;
5. refuses an edge that claims unconditional equivalence, and refuses an equivalence for any of the three
   shared spellings even if a future edit tries to add one;
6. demonstrates the "never meet in a checked place" premise against the live validator: the vendored
   example contract validates clean, and adding an `outcomes` list to its member yields `MEMBER_UNKNOWN_KEY`;
7. runs positive controls throughout — the unmutated pair passes, and each of eight named mutations
   (an added status, an added outcome, a dropped status, a dropped outcome, a status removed from the
   record, an edge rewritten to `equivalence`, a `satisfies` value outside the vocabulary, and a direction
   disagreement) must be refused. A gate that cannot fail is the defect being fixed.

## 7. The blocked limb: the authority half (not editable this wave)

Recorded as measured NOT DONE, with the exact surface a future fold must touch:

- **`oaif/outcome.py`** — the `OUTCOMES` mapping at `:15-34` and `CATEGORIES` at `:35` are the single
  authority for the twelve tokens, with the phase projection at `:41-46`. A mapping statement belongs
  beside them, not in a consumer repository.
- **`schemas/interface.schema.json:405-420`** — `$defs/outcome.enum` repeats the list and is held equal to
  `CATEGORIES` by `tests/test_outcome.py:51`; `:31` holds it equal to the categories parsed out of
  `specification/core.md:77` and `:38` pins the count at twelve. Any authority-side fold must keep that
  three-way agreement green, which is why an OAIF edit cannot be made from a consumer lane at all.
- **`grammar/capability-matrix.md` row D3-16** — carries the vocabulary as `not-yet-migrated`, "2026-12-24:
  still open; carrier refused on the evidence", plus §7 row 2 of the same file, which records
  `$defs/lossRecord` as the disclosure carrier. The row must be updated by the OAIF writer, not restated here.
- **Corrected pointer**: the row's evidence names `oaif/contract.py` for the outcome tokens. Measured at
  that revision, `oaif/contract.py` neither declares nor enumerates them (only `:337` and the import at
  `:1005`). A fold that edits `contract.py` would leave the real authority unguarded.
- **`oaif` is read-only for this lane and for every lane this wave** — `SHARED.md` "No lane may write to
  OAIF in this wave"; a live session owns the single-writer re-keying. Nothing under any OAIF path was
  modified: `git status --porcelain` in this worktree lists only Studio paths.

The ZARC-side counterpart note named by `docs/oaif-outcome-status-axis-2026-12-24.md:9`
(`docs/governance/oaif-outcome-status-axis-2026-12-24.md` in zarc-labs/ZARC) is likewise untouched here;
cross-referencing it is a fold act for the lead.

## 8. Owner items this record raises rather than decides

1. **Does `queued` satisfy `accepted` for an asynchronous member?** `oaif/outcome.py:19` describes
   `accepted` as covering "acceptance or handle semantics before its later terminal outcome", and
   `core/contracts.mjs:141` calls the reply "The operation as accepted". The adjacency is strong enough to
   name and too load-bearing for a consumer to assert. Decide it with the binding, then record it here.
2. **Is a refused cancellation request a category at all?** Studio can say `cancelled:false` with
   `not-cancellable` or an adapter refusal that raises a conflict (`:936`); the twelve have no
   "cancellation refused" token, and OAIF assigns no phase to the seven unphased categories. Either the
   vocabulary gains a statement about it or the binding does.
3. **Should Studio carry `timeout` in-band?** Today a deadline is `failed` plus the free-text code
   `operation.timeout` (`:921`), and diagnostic codes are pattern-checked, not enumerated (`:409`, `:163`),
   so the discriminator is not closed. Adding an in-band token is a runtime contract change to
   `OPERATION_STATUS` — a product decision, and it is not done here.
4. **Rename/merge of the two vocabularies** stays with `cross.contract` per the row's lead correction; this
   record is prose plus a check over prose, which is what that correction leaves free.

## 9. Scope note

No file outside this record, `tests/oaif200-outcome-vocabulary-mapping.test.mjs`, and the three docs
cross-references in §10 changed behaviour, an enum, a budget, a ceiling or a generated surface by hand.
Derived publications were re-cut with the repository's own generators, and they are listed in the lane
findings file.

## 10. Cross-references added from the prose that uses the ambiguous words

- `docs/clock-contracts.md` §5.1 — the lifecycle prose (`queued → running → succeeded/failed/cancelled`)
  now points here before the words are read as outcomes.
- `docs/api-contracts.md` — the exported `OPERATION_STATUS, FINAL_OPERATION_STATUS, CANCELLATION_REASONS`
  listing now names the record.
- `docs/oaif-2.0.0-candidate-consumer.md` — the consumer note whose engine has no outcomes construct.
