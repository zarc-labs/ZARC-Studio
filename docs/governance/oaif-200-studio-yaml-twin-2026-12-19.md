# OAIF 2.0.0 D-09 YAML refusal set — Studio twin measurement record

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-19`. Agent-authored measurement landed by delegated
authority. No reviewer, approver or review date is recorded here; none was supplied, and a commit is
not a review.

## What this change is

`tests/oaif200-yaml-refusals.test.mjs` runs the shared OAIF 2.0.0 read-dialect YAML refusal set
through this repository's own reader, and `tests/fixtures/oaif-200/yaml-refusals.json` is the shared
set itself, committed here rather than referenced across a checkout boundary.

The set is one document read by two repositories. `zarc-labs/ZARC` carries the same bytes in
`tests/test_oaif200_yaml_refusals.py`; before this change Studio carried neither the set nor a reader
suite, so the `studio` column of its 45 rows was a value written by the set's author at authoring
time and never re-measured. After this change every `studio` outcome in the set is produced by
`core/oaif200-yaml.mjs` and `core/oaif200-canonical.mjs` at this revision.

## Authority and inputs

- Clause: `specification/core.md:24` in `zarc-labs/OAIF` at the frozen candidate commit
  `932cdee7d47ff94adbf844ca27daca90bb932a30` (candidate tree
  `69285762bd0720a38ba51d8f2b89a501153d3cf2`, recorded inside the set's own `authority` block). Nine
  sentences of that clause are quoted verbatim by the set.
- Set identity as measured in this checkout: schema `zarc.oaif200-yaml-refusal-set/1`, 45 cases,
  53,909 bytes, sha256 `7055fc64d78d0d138015ebd3e6771a72139e36acf1f9abb6f26e8d8d5fa64e76`. These are
  the bytes ZARC's twin pins, so the two copies cannot silently become two documents with one name.
- Companion JSON leg: `tests/fixtures/oaif-200/vectors.json`, sha256
  `7df67c787d14cbedb066326b5899e8429bf9f4bff3f4c85b4bd2fb9e90638993`, byte-identical to ZARC's copy.
- Evidence class: `CLAUSE_DERIVED`. Inputs and expectations were written from the words of the clause.
  OAIF publishes no YAML refusal vectors, so no row was read from an upstream file.

## Measured result at this revision

`node --test tests/oaif200-yaml-refusals.test.mjs` → 10 tests, 10 pass, 0 fail.

| Quantity | Measured |
| --- | --- |
| Rows in the set | 45 |
| Refused by this engine | 37 |
| Admitted by this engine | 8 |
| Refusals at the reader stage (`parseControlledYaml`) | 36 |
| Refusals at the canonical walk (`canonicalBytes`) | 1 (`NODE_LIMIT`, the `keys:60000` row) |
| Distinct refusal codes exercised | 17 |
| Rows where the two controlled readers disagree | 2 — `Y-DIV-01`, `Y-DIV-02`, both ZARC-wide accepts |
| Class labels used by the rows | 14, of which 12 are recorded as mandated |
| Input kinds | 40 literal text, 4 generator specs, 1 explicit codepoint array |

Admitted rows: `Y-INT-01`, `Y-INT-03`, `Y-CANON-04`, `Y-SUR-04`, `Y-ACC-01`, `Y-ACC-02`, `Y-ACC-03`,
`Y-LIM-01`.

Resource ceilings as read from the modules the suite imports, not from prose: encoded source
`MAX_BYTES = 1048576`, depth `MAX_DEPTH = 48` in both stages (they must agree; the suite asserts it),
parsed nodes `MAX_NODES = 50000`. `nest:47` is admitted and `nest:48` is refused, so the limit is
enforced at the recorded boundary rather than one step away from it.

The refusal vocabulary exercised is this engine's own: `BLOCK_SCALAR_NOT_SUPPORTED`,
`DIRECTIVE_NOT_SUPPORTED`, `DOCUMENT_END_NOT_SUPPORTED`, `DOCUMENT_TOO_LARGE`, `ESCAPE_LONE_SURROGATE`,
`INDICATOR_NOT_SUPPORTED`, `INTEGER_BEYOND_SAFE_RANGE`, `INTEGER_NEGATIVE_ZERO`,
`INTEGER_NONCANONICAL`, `KEY_DUPLICATE`, `KEY_NOT_STRING`, `LONE_SURROGATE_HIGH`,
`MULTIPLE_DOCUMENTS_NOT_SUPPORTED`, `NESTING_LIMIT`, `NODE_LIMIT`, `NUMERIC_TOKEN_REFUSED`,
`TAB_CHARACTER_NOT_ADMITTED`. The set names each code, so a rename here fails as a contract change
instead of quietly reclassifying a refusal.

## Interpretation limits — read these before quoting the result

- This is **not** conformance, **not** interoperability, **not** qualification and **not** product
  acceptance, and it is not an independent human review: the suite and this record are agent-authored.
- The set is clause-derived, not an upstream anchor, so passing it demonstrates that this engine
  behaves as the clause's own words describe and as this repository implemented them. It cannot
  demonstrate agreement with any external implementation.
- Two readers disagree on `Y-DIV-01` and `Y-DIV-02`. That is a measured divergence between the estate's
  controlled readers, recorded and pinned so a future convergence is a deliberate act; it is not a
  defect claim against either side and it is not closed by this change.
- The suite's own scope: it exercises Studio's read dialect. The browser-side read path is a separate
  surface and is not exercised here.
- This record does not change any completion, qualification or release status. The estate-wide
  compatibility and release gates stay where their owners left them; nothing in Studio's side of this
  change asserts that they have moved.
- ZARC's `docs/governance/oaif-200-compatibility-matrix-2026-12-19.json` carries a dated row whose
  status token reads `SINGLE_SIDE_MEASURED` precisely because the Studio leg of this set had not been
  run. That matrix is ZARC's record and ZARC's register to re-derive; this change supplies the
  measurement it was waiting for but does not edit that repository's history or its tallies here.

## Derived artefacts regenerated in the same change

- `evidence/test-manifest.json`: 470 → 471 suites, 3172 → 3182 tests, with the ten titles of the new
  suite. Required by `tests/de-test-manifest.test.mjs:35`, which compares the committed file
  byte-for-byte with live discovery.
- `docs/architecture-boundaries.md`: regenerated with `python tools/architecture.py --generate` —
  the `test` layer moves 473 → 474 classified files and the publication records the one new edge
  `tests/oaif200-yaml-refusals.test.mjs` imports: `core/oaif200-canonical.mjs`,
  `core/oaif200-yaml.mjs`.
- `docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json`: re-written with
  `node tools/oaif200-stale-reference-scan.mjs --write`. Sweep scope follows `git ls-files`:
  2919 → 2922 tracked paths, 2644 → 2647 swept, 42 → 45 rows, and `UNCLASSIFIED` stays 0. The two
  code-and-fixture files classify as `MIGRATED_CANDIDATE` by the candidate-fixture and OAIF 2.0.0 test
  surface location rules; this dated record classifies as `HISTORICAL_IMMUTABLE` as a dated governance
  capture.

No contract, schema, dependency manifest, `architecture/boundaries.json` or `sdk/` mirror file was
modified; those surfaces need an owner approval record, which this change does not claim and does not
substitute for.

## Verification actually run here

Studio has no `pull_request` CI — `.github/workflows/main-verification-pilot.yml:24` states the estate
CI model — so verification for this change is the focused local runs below, executed in this branch's
checkout at `ff5f0f14099217a9b032fa49541c53d9af74a146` plus these files, with Node v24 on Windows:

- `node --test tests/oaif200-yaml-refusals.test.mjs` — 10/10 pass.
- `node --test tests/oaif200-yaml-refusals.test.mjs tests/de-test-manifest.test.mjs
  tests/source-hygiene.test.mjs tests/oaif200-stale-reference.test.mjs
  tests/ci-main-consolidation.test.mjs tests/architecture.test.mjs` — 50 tests, 50 pass, 0 fail.
- `python tools/architecture.py --check` — publication consistent.

The full `npm test` battery and any package build were deliberately not run locally; per the standing
programme instruction the build and full-suite verdict belong to GitHub Actions.
