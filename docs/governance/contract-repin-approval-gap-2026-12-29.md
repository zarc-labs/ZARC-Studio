# Contract re-vendor of 2026-12-28 landed without an OWNER approval record — 2026-12-29

Provenance token: `DELEGATED_AGENT_GAP_RECORD_2026-12-29`

This document records an **unmet gate requirement**, not an approval. It is written by a delegated
agent. No human is named here as reviewer, approver or decider, no handle was verified, and nothing
in this file should be read as a code review, a dependency or licence assessment, a security
assessment, or a product acceptance.

## What changed, measured

Pull request #986 (`zarc-labs/ZARC-Studio`) re-vendored one ZARC shared contract file and refreshed
the pin block that describes it. The change commit is
`c9ba61f2ba317435449da8cbf34886c44098c53a`, first parent
`957c0ef83df995dc6e50d177809f92177502641e`; it was merged into `main` as `42b35982f86e28c47808b78cecd646ce7c5b0dfb`.
Three files moved, six insertions and six deletions total:

| Path | Before | After |
| --- | --- | --- |
| `contracts/zarc-interfaces/coverage-manifest.json` | 41,049 bytes, blob `83d2d61e4bddd38c0507c2ea1118e6704e390a1a` | 41,047 bytes, blob `0e9a4edd1e9d425055e64fc5ee117664c63a1ae7` |
| `contracts/integrity.json` `source_commit` | `0818501a8aa2f6d12a183753824b22545d8ae3c3` | `badefcd43619892d507567db17a9ebf2c3d2acbf` |
| `contracts/integrity.json` pin block for the manifest | `bytes 41049`, `sha256 27f2037625e9…` | `bytes 41047`, `sha256 8e1624e29af5…` |
| `docs/api-contracts.md` | pinned revision link at the old ZARC commit | same link at `badefcd43` |

The reason was on the ZARC side, not here: ZARC moved the producing path of the coverage manifest,
so the copy Studio carries no longer matched the copy ZARC publishes, and ZARC's own
`verify-repository-inventory` leg refused on that. Byte identity was re-proven at the merge, not
assumed: 16 of 16 vendored files match their ZARC counterparts blob-for-blob, and
`tests/test_e01_contract_parity.py` on the ZARC side reports zero drift against `42b35982f`.
No dependency was added, no runtime code changed, and no validator semantics were relaxed.

## The gate requirement that is NOT satisfied

`tools/dependency-change-gate.mjs` treats `contracts/` and `schemas/` as sensitive supply-path
surfaces. Every change to them needs a record under `evidence/dependency-approvals/` with
`authority: OWNER` that binds either the evaluated range or, per the tool's shape (2), the commit
that last modified each covered path plus that commit's first parent.

Reproduced on 2026-12-29 from this checkout:

```
node tools/dependency-change-gate.mjs --base 957c0ef83 --head 42b35982f
Dependency/contract change gate: FAIL
Base...head sensitive changes: 2
  GATE_FAIL APPROVAL_REVISION_MISMATCH: Record binds 81cfe2b54c…23a8cea1, which is neither the evaluated …
  GATE_FAIL APPROVAL_RECORD_MISSING (contracts/integrity.json): No approval record covers contracts/integrity.json
  GATE_FAIL APPROVAL_RECORD_MISSING (contracts/zarc-interfaces/coverage-manifest.json): No approval record covers …
```

Consequence, stated precisely: the `Consolidated main verification` run
[52405155836](https://github.com/zarc-labs/ZARC-Studio/actions/runs/52405155836) at `42b35982f` is
red, and its only non-derived failure is this gate — 27 jobs succeeded, 1 was skipped, and the
`Required consolidated verification verdict` job is the aggregator that follows it.

## Why no record was authored here, even though one could have been

`AGENTS.md` under "Evidence and records" and `docs/dependency-change-gate.md` both instruct that an
agent must not write an owner record on an owner's behalf, and the tool's own header says it
"cannot be used by an agent to mint the record it demands". The records that do exist, such as
`evidence/dependency-approvals/2026-12-18-contracts-revendor.json`, were transcribed from an
owner instruction given in response to a question asked *specifically about authoring the OWNER
record for that wave's `contracts/` and `schemas/` deltas* — see
[dependency-approval-2026-12-18.md](dependency-approval-2026-12-18.md) §"Authority". No such
instruction exists for the 2026-12-28 change. Recording an OWNER approval anyway would manufacture
the one thing this gate exists to require, so it was not done, and the red run is left standing
rather than explained away.

## What this does and does not block

It does **not** block the next promotion. The gate only evaluates sensitive paths inside the
compared range, and a follow-up change that touches no file under `contracts/`, `schemas/`,
`package.json`, `package-lock.json` or `architecture/boundaries.json` presents nothing to authorise.
Measured with a real forward range rather than an empty one, on 2026-12-29, by adding this document
alone on top of `42b35982f`:

```
node tools/dependency-change-gate.mjs --base 42b35982f --head <commit carrying this file>
Dependency/contract change gate: PASS
Base...head sensitive changes: none
```

It does mean that `42b35982f` will stay a refused revision in this repository's history, and that any
future re-evaluation whose merge-base predates it will ask for the same record.

## To close this, an owner supplies one record

The exact shape the tool accepts for this change, so the decision is one act and not an
investigation: `authority: OWNER`, `decision: APPROVED`,
`baseSha: 957c0ef83df995dc6e50d177809f92177502641e`,
`headSha: c9ba61f2ba317435449da8cbf34886c44098c53a`,
`paths: ["contracts/integrity.json", "contracts/zarc-interfaces/coverage-manifest.json"]`,
`schema: "zarc-studio.dependency-approval/1"`, a `changeId`, a `scopeNote` of at least 20
characters, and the `OWNER_FIELDS` the validator demands (`ownerHandle`, `decidedAt`,
`evidenceRef`). Validate with
`node --test tests/dependency-change-gate.test.mjs` and re-measure with
`node tools/dependency-change-gate.mjs --base 957c0ef83 --head 42b35982f`.

## A second observation, not repaired here

The same gate output prints, as a diagnostic rather than a refusal:

```
CODEOWNERS NO ENTRY for contracts/integrity.json
CODEOWNERS NO ENTRY for contracts/zarc-interfaces/coverage-manifest.json
```

So the two surfaces this gate protects have no `CODEOWNERS` entry, which means GitHub will not
route a review request for them and no human is structurally required to see a change there. Adding
an entry needs a real team or handle to name, which is exactly the kind of thing not to invent, so it
is left as an owner item. `tools/dependency-change-gate.mjs` `ownerCoverage()` documents its own
limit: simplified matching, exact file or directory prefix, no gitignore-style globbing claimed.
