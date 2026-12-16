# Programme C — Track C05 report: Requirements engineering

Branch: `prog-c/c05-requirements-engineering` · Base: `592af34` (origin/main)
Ownership: `docs/governance/prog-c/C05-ownership.json`

## Audit: plan target (§5.5) → current state → implemented → remaining

| Plan target | Current state at audit | Implemented by C05 | Remaining |
|---|---|---|---|
| Requirement creation / editing | `draft-model.mjs` add/edit with immutable IDs — present | — | — |
| Change management (withdrawal) | add/edit/comment/submit/freeze/reopen only; no way to withdraw a local requirement short of a full exchange replacement | `changeDraft` `remove` action: DRAFT-only, unknown-ID refusal, refuses records still referenced as parent or `depends` target; history snapshot coherent | Studio UI button requires new DOM elements in `index.html` (forbidden) — integration item |
| Import / export | JSON, CSV, ReqIF export; JSON/CSV/ReqIF import | ReqIF import now works DOM-free (see next row); withdraw participates in JSON/CSV round-trips and history (tested) | — |
| ReqIF interoperability (supported scope) | `reqif.mjs` round-trip required a browser `DOMParser`; Node threw "XML parser unavailable", so the round-trip was unverifiable outside a browser | strict canonical fallback reader `parseCanonicalXml` used when no parser is supplied; accepts only the narrow XML subset the canonical exporter emits; acceptance still governed by the canonical re-export equality check (no silent import loss); depth guard bounds recursion on hostile input | External vendor ReqIF tooling: NOT RUN / out of "supported" profile scope (profile deliberately refuses foreign files) |
| Hierarchy / dependencies / allocation | parent chains, cycle detection, `depends` links, allocation links, `projectTrace` — present | — | — |
| Verification planning / traceability | `projectTrace` gap categories, `draftReport`, `trace-model.mjs` build against controlled registers — present | — | — |
| Evidence linking | evidence links, pinned-inventory byte verification, detached RSA-PSS artifact signature — present | added guard tests: empty/oversized/non-Uint8Array inputs, missing Web Crypto, RSA key outside the 2048–4096 bit profile | — |
| Requirement comparison | `compareDraft`, `compareInventories` — present | withdraw covered by `compareDraft` (removed set) | — |
| Local vs upstream distinction | editable draft paths strictly separate from read-only `upstream-applicability.mjs` (exact-byte basis pins); `baseline-reference` links checked against pinned inventory IDs | invariant re-verified; fallback parser adds no write path to any register | — |
| Standards inventory (`lab/standards-inventory.mjs`) | SBOM/VSS/component export models with loss reporting — present, tested | audited; no genuine gap found inside ownership | — |

Registers (`requirements/*.json`) were read, never edited. The applicability model reads `upstream-baseline.json`/`register.json` bytes without mutation.

## Gates (verbatim totals, run in this worktree)

1. `npm test` — pre-regeneration: `ℹ tests 1180 / ℹ pass 1142 / ℹ fail 3 / ℹ cancelled 0 / ℹ skipped 35 / ℹ todo 0 / ℹ duration_ms 539322.4916`. The 3 failures were exactly the known baseline (architecture publication stale; ci-main-consolidation; source-trace).
2. `npm test` — final, after `python tools/architecture.py --generate`: `ℹ tests 1180 / ℹ pass 1143 / ℹ fail 2 / ℹ cancelled 0 / ℹ skipped 35 / ℹ todo 0 / ℹ duration_ms 376717.6282`. Remaining failures: `tests/ci-main-consolidation.test.mjs` and `tests/source-trace.test.mjs` (known baseline, PR #631 territory, not touched). Baseline failure 1 (stale `docs/architecture-boundaries.md`) legitimately disappeared after the permitted regeneration — disclosed here and in the PR body. `tests/architecture.test.mjs` also verified passing in isolation (exit 0).
3. `python tools/architecture.py` — `14 layers, 364 classified files, 570 edges; publication consistent` (exit 0).
4. `python tools/register.py` and `python tools/verify.py` — `71 unique requirements; 9 tested; 0 accepted; publication consistent` (both exit 0; registers untouched).
5. `python tools/source_quality.py` — `tracked_paths 839, path_findings [], python_files 55, python_findings []`, 9 pre-existing naming candidates (none C05 files); `node tools/licence.mjs --check` — `1 dependencies admitted; docs/licences.md is current` (both exit 0).
6. Area gate `python tools/requirements_quality.py` — exit 0; reports review prompts only (`semantic_review: REQUIRED`, `product_acceptance: NOT RUN`). Area Python tests: `test_requirements_quality.py` `Ran 2 tests ... OK`; `test_upstream_applicability.py` `Ran 3 tests ... OK` (requires `PYTHONPATH=tools`; without it the import fails — pre-existing hazard, not a C05 defect). Area JS tests (6 files incl. the new `tests/requirements-engineering-completion.test.mjs`): `ℹ tests 26 / ℹ pass 26 / ℹ fail 0`.
7. LF discipline verified on all written files (no CR bytes).

## Honest gaps / NOT RUN

- Browser `DOMParser` branch of `importReqIF`: NOT RUN — no browser available in this environment; the DOM-free fallback and a supplied-parser `parsererror` contract are tested instead.
- External ReqIF vendor tooling round-trips: NOT RUN — no external tooling; the supported profile deliberately accepts only canonical ZARC output.
- `draft-store.mjs` IndexedDB persistence: browser-only; no Node runtime for it here (pre-existing; unchanged by C05).
- Physical adapter compatibility, external services, marketplace participation: out of scope, never claimed.
- No ACCEPTED/verified/owner-approved states are claimed anywhere.

## Integration items

1. `index.html` + `studio/requirements.mjs`: add a withdraw button wiring `changeDraft(draft,{type:'remove',id})` (new DOM elements are forbidden for this track); model action and tests are delivered.
2. `docs/architecture-boundaries.md` was regenerated via `python tools/architecture.py --generate` (test count 187→188, new test entry, plus the pre-existing 2-line reorder fix). Deterministic from manifest + tree.
3. No register change is required by C05; if the owner wants the new test linked to an existing verification ID in `requirements/trace.json`/`features.json`, that is a central register action (`tools/register.py` cross-validates).
