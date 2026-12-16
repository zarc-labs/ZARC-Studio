# Programme C track C13 — Testing, validation and evidence: track report

Branch `prog-c/c13-testing-evidence`, base `592af34` (origin/main).
Worktree `C:\workspace\prog-c-wt\c13`. Nothing was merged.

## Audit: plan target (§5.13) → current state → implemented → remaining

| Plan target | Current state at audit | Implemented in this track | Remaining |
|---|---|---|---|
| Test planning | `tools/safety-validation-plan.mjs` + `tests/safety-validation-plan.test.mjs` present and honest (planning-only, NOT RUN execution) | audited, unchanged | none in owned scope |
| Scenario execution | `studio/analysis.mjs` `expandScenario`, scenario worker, assertion evaluation | audited, unchanged | none |
| Parameterized tests | scenario profiles + `studio/scenario-regression.mjs` (not owned) | audited via its tests | none |
| Regression comparison | `tools/qa-release-gate.mjs` + tests; regression package comparison tests | audited, unchanged | none |
| Requirement→test traceability | `requirements/trace-model.mjs` (forbidden register model) builds rows; no owned code joined rows to project-retained evidence under one identity | **implemented** `requirementEvidenceChain(rows, references, identity)` in `studio/analysis.mjs`: joins controlled trace rows with project-retained evidence metadata, checks single project identity, keeps every state a declaration (`NOT RUN` execution/acceptance) | UI wiring in `studio/app.mjs` (outside ownership) — integration item |
| Evidence collection | app.mjs retains evidence references (forbidden file); safety goals declared free-text `evidenceRefs` with no binding check anywhere | **implemented** `safetyEvidenceBinding(p, references, identity)` in `lab/safety-project.mjs`: resolves each goal's declared evidence references against retained metadata by id/sha256 under one project identity; gaps stay explicit | UI wiring — integration item |
| Coverage visualization | `tools/qa-workspace-coverage.mjs` + tests | audited, unchanged | browser-dependent matrix run NOT RUN (no browser stack) |
| Result export | `exportCsv` (trace-model), measurement archive tooling | audited, unchanged | none |
| Reproducible verification | `tools/baseline.py`, pinned digests throughout | audited, unchanged | none |
| SAF-WP-08 tool confidence | `tools/tool_confidence.py` existed with no test coverage | **implemented** `tests/tool-confidence.test.mjs`: exercises the real owner direction plus synthetic assessments through the CLI (valid, missing-evidence, stale-identity, invalid-declaration, duplicate-reference, determinism) | owner-level assessment of real tools remains out of scope |

## Gates (verbatim totals, run in this worktree)

1. `npm test` (full suite, observed):
   `ℹ tests 1186` / `ℹ pass 1149` / `ℹ fail 2` / `ℹ cancelled 0` / `ℹ skipped 35` / `ℹ todo 0` / `ℹ duration_ms 311510.6782`
   The 2 failures are exactly the known baseline set minus #1:
   - `tests/ci-main-consolidation.test.mjs` — "exactly one automatic main workflow reaches every existing standalone verification workflow" (baseline #2, PR #631, not ours)
   - `tests/source-trace.test.mjs` — "direct source trace pins and unique selectors resolve in current checkout" (baseline #3, PR #631, not ours)
   Baseline failure #1 (`tests/architecture.test.mjs`, stale publication) legitimately disappears on this branch because `python tools/architecture.py --generate` was run after the new files were added; disclosed per COMMON.
   One odd failure (`tests/source-workbench.test.mjs`, "available native compiler produces real fixed-fixture provenance") appeared in an earlier full run under concurrent load; re-run standalone it passed (16 pass, 0 fail, 1 skipped). Not reproducible; no action taken.
2. `python tools/architecture.py`: `14 layers, 366 classified files, 570 edges; publication consistent` (exit 0).
3. `python tools/register.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0).
   `python tools/verify.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0).
4. `python tools/source_quality.py`: `tracked_paths 839`, `path_findings []`, `python_files 55`, `python_findings []`, 9 pre-existing snake_case naming candidates (exit 0).
   `node tools/licence.mjs --check`: `1 dependencies admitted; docs/licences.md is current` (exit 0).
5. Area gate `python tools/tool_confidence.py` check: run with a synthetic assessment against the real CR-001 direction — exit 0; report `work_product SAF-WP-08`, `execution NOT RUN`, `acceptance NOT RUN`, `qualification NOT ASSESSED`, `evidence_status DECLARED_NOT_VERIFIED`. Also covered by `tests/tool-confidence.test.mjs` (4 tests, observed pass).
6. New/area tests observed: `tests/requirement-evidence-chain.test.mjs` + `tests/safety-evidence-binding.test.mjs` + `tests/tool-confidence.test.mjs` → 13 tests, 13 pass, 0 fail. Existing area suites (`safety-project`, `safety-review-record`, `safety-validation-plan`, `next-studio`, `scenario-assertions`, `wp06-scenario-input`, `requirements-explorer`, all `qa-*` tests) → 68 tests, 67 pass, 0 fail, 1 pre-existing skipped.

## Honest gaps / NOT RUN

- `tools/qa-control-snapshot-fixture.mjs` and `tools/qa-control-snapshot.mjs` live-DOM runs: **NOT RUN** — Playwright is not installed (`npm ls playwright` empty; no browser binary on this host). Only the static `--inventory` mode is exercised (by the pre-existing `tests/qa-inventory-graph.test.mjs`).
- `tools/browser-smoke.mjs` (launched by `tools/qa-browser-controls.mjs` default mode): **NOT RUN** — needs a served page/browser stack.
- `tools/linked_unit_campaign.py`: **NOT RUN** — requires an exact, clean upstream ZARC checkout (`--source`/`--commit`); no such checkout exists on this host. It also imports the forbidden `tools/upstream_obligations.py`.
- Safety applicability against upstream standards (`tools/safety_applicability.py`): owner-level; no conformance claims made.
- Hardware/emulator checks: none claimed. Physical adapter compatibility: never claimed.

## Integration items

- `studio/app.mjs` is outside C13 ownership: wiring `requirementEvidenceChain` and `safetyEvidenceBinding` results into the requirements/verification workspace UI remains an integrator task.
- No register update is claimed. `requirements/trace.json` and `requirements/evidence.json` are untouched; the new functions consume caller-supplied trace rows and retained evidence references only. If the integrator later links a feature/test to a requirement through these functions, the exact register change must be applied centrally by the owner (`tools/register.py` cross-validates).
- Architecture publication regenerated once (`python tools/architecture.py --generate`) after all file additions; never hand-edited.
