# Delegated decision records — 2026-12-24 (identifier policy and the declared-evidence residue)

Provenance token: `DELEGATED_AGENT_DECISION_2026-12-24`

Authority: on 2026-12-24 the repository owner instructed, verbatim, "I am giving you the complete authority
to implement and authorize approve to agent. Implement everything and fix everything" (quoted with the
original spelling), in the same directive that ordered integration to `main` with verification relayed to
remote CI. That delegation is exercised here for two review residues whose closure needs a *decision*, not
code: the scenario identifier contract behind issue #903, and the disposition of the declared-but-absent
evidence paths behind issue #885.

Decider: a delegated engineering agent acting on the owner's stated authority. **No human name is recorded
here as decider, reviewer or approver, and no human signature or ratification is asserted.** Date recorded:
2026-12-24. Measured basis revision: `3fb271f6e69efe2350313b27a2c684a2e05fc6d8` (`main`, equal to remote
`main` and remote `pre-main`, verified with `git ls-remote --heads origin main pre-main` after the push).

Companion precedent for delegated decisions in this repository:
[delegated-decision-records-2026-12-19.md](delegated-decision-records-2026-12-19.md)
(`DELEGATED_AGENT_DECISION_2026-12-19`),
[delegated-decision-records-2026-12-18.md](delegated-decision-records-2026-12-18.md), and the key-custody
successor [signing-key-custody-2026-12-24.md](signing-key-custody-2026-12-24.md) recorded the same day.

## What this record is

A dated engineering decision record. It is a successor record: it does not amend or restate the 2026-12-18
or 2026-12-19 decisions, and nothing in it changes a §30 baseline state, a signature disposition, an
acceptance record or a release tag. Each decision states the question as the review recorded it, the
delegated answer, the consequence that answer accepts, and a command that re-measures the premise.

## Decision D-1 — issue #903: mint the scenario document id FROM the file name

- **Question as recorded**: `parseOpenScenario` embedded the ASAM `FileHeader sourceName` attribute directly
  in `document.id`, while the document id contract in `lab/scenario-document.mjs` is
  `/^[a-z][a-z0-9-]{0,63}$/`. An ordinary file name therefore failed validation, and
  `tests/scenario-formats.test.mjs` asserted that failure as a KNOWN LIMITATION. Issue #903 asked for an
  approved policy covering extension, punctuation, length, duplicates and migration, or for the contract to
  be made unambiguously rejecting.
- **Delegated decision**: **derive the identifier from the file name; do not widen the identifier
  contract.** Directory part and one trailing extension are dropped, the residue is reduced to
  `[a-z0-9-]`, bounded to the pre-existing 48-character token, prefixed `osc-`. The schema and the id
  regular expression are untouched; only the derivation moved into their domain. This is the normalisation
  the shipped CLI call site (`tools/scenario-tool.mjs`) already performed, so the public API and the CLI mint
  the same id for the same file.
- **The five policy questions, answered:**
  | Question | Policy |
  |---|---|
  | Extension | exactly one trailing extension is dropped (`mini-story.xosc` → `osc-mini-story`); a second dot is residue and is removed by the character filter (`a.b.c` → `a-b-c`) |
  | Punctuation | any run of characters outside `[a-z0-9]` collapses to a single `-`, then leading/trailing `-` are trimmed; an all-punctuation stem falls back to `import` |
  | Length | the token is bounded to 48 characters, so `osc-` plus token stays inside the 64-character contract; the *display* name is bounded separately to the schema's 120 characters |
  | Duplicates | the filename→id map is **many-to-one by design**: same-basename files in different directories share one id. Accepted because `document.id` is identity/provenance only — it reaches no filesystem path, storage key or resource locator in this module or either call site — and the validator does not assert uniqueness across documents |
  | Migration | an extension-free `sourceName` keeps the id it always had (`mini-story` → `osc-mini-story`, default `import` → `osc-import`), so no previously-valid document is renamed by this change |
- **Boundary refusals kept**: non-string, empty or whitespace-only, over-long (>240 characters) and
  control-character-bearing `sourceName` values are refused with descriptive errors *before* any parsing.
- **Consequence accepted**: issue #903's expectation that ordinary file names are rejected is superseded. The
  assertion was **widened** (a previously-rejected input class now imports), not weakened — the id contract
  itself is unchanged, and four tests now pin the widened behaviour plus the unchanged refusals.
- **Reproduce**: `node --test tests/scenario-formats.test.mjs` → 24 tests, 24 pass (the issue's 2026-12-22
  follow-up measured 21 with a KNOWN LIMITATION case; the net +3 is the replacement test set).
  The named cases are `issue #903: an ordinary *.xosc filename sourceName imports and mints a valid id`,
  `…a path-bearing sourceName is accepted and never reaches a filesystem path`, `…unusable sourceName values
  are still refused before any parsing`, `…entity names keep their REF-legal dots in actor ids, unlike the
  document id`. Implementation: commit `6f8e4892`.

## Decision D-2 — issue #885: the 147 declared evidence paths stay declared until real output exists

- **Question as recorded**: `requirements/tasks.json` declares 1,207 `expected_evidence` paths; 147 of them
  are absent from the tree. The issue asks that each be either executed-and-committed or dated-not-applicable,
  and forbids synthesising an artefact.
- **Delegated decision**: **no synthesis, no bulk reclassification, and no closure of #885 from this
  record.** Paths are adjudicated per artefact by executing the test each one names. A declared gap is the
  truthful state where no executed output exists; converting it to a file that only satisfies a path check
  would turn an honest hole into a false claim, which is exactly what `STU-FEAT-010` exists to prevent.
- **Correction recorded here**: an earlier session reported this gap as **132** paths. That figure was wrong
  and is withdrawn; the correct measurement is **147**, re-confirmed on the basis revision with
  `python tools/tasks.py --report-evidence-gaps`, which reports `147 of 1207 planned evidence artefacts are
  planned, not recorded` and exits 0.
- **Populations that must not be conflated** (each measured, each a different question): **147** task-level
  `expected_evidence` paths absent from the tree; **55** `requirements/trace.json` records at `NOT RUN`;
  **11** their intersection, which is what the assurance graph reports. Seeing `plannedNotRecorded: 11` does
  not mean the gap is 11.
- **Hand-back**: executing the remaining 147 needs per-path feasibility work (and, for any path whose claim
  is hardware- or externally-observed, an input this repository does not have). That work is not substituted
  by this record.
- **Reproduce**: `python tools/tasks.py --report-evidence-gaps`;
  `node --test tests/de-assurance-graph.test.mjs` for the graph-side counts, whose fixture asserts the
  `plannedNotRecorded` field named above.

## Non-claims

- Nothing here is a human review, a signature, an approval or an acceptance; reviewer / approver /
  `review_date`: NOT RUN for every decision above.
- No §30 state changed, no key material touched, no release tag or GitHub Release acted on, no gate
  weakened, no hardware qualified, no requirement moved to `VERIFIED`,
  `INDEPENDENT_REVIEW_REQUIRED` or `ACCEPTED`.
- D-1's many-to-one identifier policy is a decision about *this* parser's provenance field. It is not an
  estate-wide identifier standard, and it claims no ASAM OpenSCENARIO conformance beyond the bounded import
  subset already recorded in `docs/scenario-format-support.md`.
- D-2 dispositions residue; it does not reduce it. The 147 paths remain 147 until executed evidence lands.
- Every measurement cited was taken on the basis revision above, with the command shown, in the same session
  that wrote this record.
