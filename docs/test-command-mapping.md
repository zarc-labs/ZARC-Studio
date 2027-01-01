# Test and command mapping

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`. Publishes the affected test/command mapping required by issue #466 ("Normalize Python and JavaScript test discovery and naming"). Basis: `9944724da405417140c670660f76036323dab529` (`origin/pre-main` == `origin/main`).

Every mapping below was verified either by executing the exact command locally (2026-12-18, Windows host, Python 3.14.10, Node v26.13.0) or by reading the workflow YAML that runs it; the verification mode is stated per section. Nothing in this document is inferred.

**Refreshed 2026-12-20 against `89488aa1`** (branch `fix/studio-test-command-map`). The tables and counts below were re-derived from the tree at that commit: every row re-verified against the workflow YAML as it stands there, suite counts measured by the same discovery rules `tools/run-tests.mjs` and `python -m unittest discover -s tests` use, and `evidence/test-manifest.json` cross-checked with `node tools/de-test-manifest.mjs --check`. This document is hand-maintained (classified `AUTHORED` in `docs/governance/source-hygiene-2026-12-18.json`; no generator writes it and it is not a leg of `tools/de-generated-surface-drift.mjs`). The 2026-12-18 execution results are preserved as the historical measurement at basis `9944724d`; they are not restated for the current tree. What was measured at the refresh is recorded in the closing addendum.

## How tests are invoked

- **Python suites** (`tests/test_*.py`, unittest-based; the repository has no pytest configuration) run either as direct scripts (`python -B tests/test_X.py`) or through `python -m unittest discover -s tests -p test_X.py`. The suites that import modules from `tools/` must run through discovery from the repository root, as the workflow comments in `.github/workflows/standalone-python-regressions.yml` state.
- **JavaScript suites** (`tests/**/*.test.mjs`, node:test-based) run exclusively through `npm test` (`node tools/run-tests.mjs`), which recursively discovers every `*.test.mjs` under `tests/` and executes them in `node --test` batches. The runner's own honesty note states that a green `npm test` does not imply the Python gates passed.
- `Consolidated main verification` (`.github/workflows/main-verification-pilot.yml`, push to `main`) calls 24 workflows exactly once — the count is pinned by `assert.equal(admitted.length,24,…)` in `tests/ci-main-consolidation.test.mjs` — including the gates added since the audit basis: `dependency-change-gate.yml`, `generated-surface-drift.yml`, `release-distribution.yml` and `public-information-site.yml`. `Foundation checks` (`.github/workflows/verify.yml`, job `verify`) calls `Standalone Python regressions` (job `standalone-regressions`), so the Python gate is reached once through that call chain. `generated-surface-drift.yml` is the one enumerated pre-main push exception in the consolidation test (`tests/ci-main-consolidation.test.mjs:63`) and is also a pilot leg; `shared-free-quality-review.yml` remains the enumerated advisory exemption described in the 2026-12-18 addendum below.

## Python test suites (31) — commands re-verified against the workflows at `89488aa1`

At the 2026-12-18 audit basis (`9944724d`) the tree held 30 Python suites; all 30 commands were then executed locally with the exact command CI uses (`python3` in CI is `python` on that host). 28 exited 0; 2 were blocked by host prerequisites (stated in the last section). Those execution totals belong to the basis tree and are not restated here. Since the basis, one suite was added — `tests/test_known_limitations.py` (11 tests, executed locally 2026-12-20, exit 0) — and no suite was renamed or removed; every command in the table below was re-read against the workflow YAML as it stands at `89488aa1` and is unchanged from the basis except for the added row.

| Suite | Exact command | Workflow (job) |
|---|---|---|
| `tests/test_diagnostic_odx.py` | `python -B tests/test_diagnostic_odx.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_native_package.py` | `python -B tests/test_native_package.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_hardware_compatibility.py` | `python -B -m unittest discover -s tests -p test_hardware_compatibility.py -v` (plus two `tools/hardware_compatibility.py` runs and a `cmp` in the same step) | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_hardware_compatibility_check.py` | `python -B -m unittest discover -s tests -p test_hardware_compatibility_check.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_paired_native_check.py` | `python -B -m unittest discover -s tests -p test_paired_native_check.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_register_provenance.py` | `python -B -m unittest discover -s tests -p test_register_provenance.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_safety_applicability.py` | `python -B -m unittest discover -s tests -p test_safety_applicability.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_tool_confidence.py` | `python -B -m unittest discover -s tests -p test_tool_confidence.py -v` | `standalone-python-regressions.yml` (`regressions`) |
| `tests/test_build_cache.py` | `python -B -m unittest discover -s tests -p test_build_cache.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-018) |
| `tests/test_artifact_browser.py` | `python -B -m unittest discover -s tests -p test_artifact_browser.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-023) |
| `tests/test_dependency_lock.py` | `python -B -m unittest discover -s tests -p test_dependency_lock.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-019) |
| `tests/test_incremental_build.py` | `python -B -m unittest discover -s tests -p test_incremental_build.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-016) |
| `tests/test_linker_map.py` | `python -B -m unittest discover -s tests -p test_linker_map.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-026) |
| `tests/test_memory_map_report.py` | `python -B -m unittest discover -s tests -p test_memory_map_report.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-025) |
| `tests/test_source_build_cargo.py` | `python -B -m unittest discover -s tests -p test_source_build_cargo.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-008) |
| `tests/test_toolchain_adapters.py` | `python -B -m unittest discover -s tests -p test_toolchain_adapters.py -v` | `standalone-python-regressions.yml` (`regressions`, BLD-012) |
| `tests/test_offline_install.py` | `bash tools/ci-gate.sh offline_install_tests python -B tests/test_offline_install.py -v` | `verify.yml` (`verify`) |
| `tests/test_source_quality.py` | `bash tools/ci-gate.sh source_quality_tests python -m unittest discover -s tests -p test_source_quality.py -v` | `verify.yml` (`verify`) |
| `tests/test_verify_entrypoint.py` | `bash tools/ci-gate.sh verify_entrypoint_tests python -m unittest discover -s tests -p test_verify_entrypoint.py -v` | `verify.yml` (`verify`) |
| `tests/test_requirements_quality.py` | `bash tools/ci-gate.sh requirements_quality_tests python -m unittest discover -s tests -p test_requirements_quality.py -v` | `verify.yml` (`verify`) |
| `tests/test_integration_preflight.py` | `bash tools/ci-gate.sh integration_preflight python -B tests/test_integration_preflight.py` | `verify.yml` (`verify`) |
| `tests/test_native_development.py` | `python3 -B tests/test_native_development.py -v` | `actual-native-workspace.yml` (`native-browser`) |
| `tests/test_native_debug_session.py` | `ZARC_TEST_INTERACTIVE_GDB=1 python3 -B tests/test_native_debug_session.py -v` | `actual-native-workspace.yml` (`native-browser`) |
| `tests/test_linked_unit_campaign.py` | `python3 -B tests/test_linked_unit_campaign.py` | `linked-unit-campaign.yml` (`campaign`) |
| `tests/test_measurement_mdf.py` | `python -m unittest discover -s tests -p test_measurement_mdf.py` | `measurement-mdf.yml` (`mdf-exchange`) |
| `tests/test_runtime_bridge.py` | `python3 -B tests/test_runtime_bridge.py` | `native-grant.yml` (`arm-grant`); `runtime-bridge.yml` (`native-firmware`); `runtime-lockstep.yml` (`synchronized-campaign`) |
| `tests/test_paired_native.py` | `python3 -B tests/test_paired_native.py` | `paired-native.yml` (`paired-native`) |
| `tests/test_upstream_candidate_plan.py` | `python3 -B tests/test_upstream_candidate_plan.py` | `upstream-candidate-plan.yml` (`allocation`) |
| `tests/test_upstream_obligations.py` | `python3 -B tests/test_upstream_obligations.py` | `upstream-obligations.yml` (`obligations`) |
| `tests/test_upstream_applicability.py` | `PYTHONPATH=tools python3 -B tests/test_upstream_applicability.py` | `upstream-obligations.yml` (`obligations`) |
| `tests/test_known_limitations.py` | `python3 -B tests/test_known_limitations.py` | `task-queue.yml` (`verify`) |

Workflow display names: `standalone-python-regressions.yml` = "Standalone Python regressions"; `verify.yml` = "Foundation checks"; `task-queue.yml` = "Task queue verification"; `actual-native-workspace.yml` = "Actual native workspace browser"; `linked-unit-campaign.yml` = "ZARC linked unit campaign"; `measurement-mdf.yml` = "Optional MDF exchange evaluation"; `native-grant.yml` = "Verified ARM QEMU grant"; `runtime-bridge.yml` = "Runtime bridge integration"; `runtime-lockstep.yml` = "Native synchronized runtime candidate"; `paired-native.yml` = "Paired ZARC native host verification"; `upstream-candidate-plan.yml` = "Upstream candidate verification allocation"; `upstream-obligations.yml` = "Upstream verification obligation inventory".

## JavaScript test suites (475 at `89488aa1`; 449 at the audit basis) — verified by discovery measurement and by runner source

`npm test` discovers all 475 `*.test.mjs` files under `tests/` (including `tests/integration/`) and runs them (measured 2026-12-20 by counting the files the runner's own discovery rule matches); `evidence/test-manifest.json` (generated by `tools/de-test-manifest.mjs` with the same discovery rule) records the identical 475-suite count — 3215 statically declared test titles — and `node tools/de-test-manifest.mjs --check` passes against the committed manifest at `89488aa1`. Invocation in CI:

- `bash tools/ci-gate.sh node_test_suite npm test` — `verify.yml` (job `verify`, "Foundation checks").
- `ZARC_REQUIRE_NEXT_STUDIO_BROWSER=1 ZARC_REQUIRE_W2_BROWSER=1 npm test` — `lab-browser.yml` (job `browser`, "Studio frontend browser"). Both force-open variables are set because this is the only admitted leg that provisions a Chromium for `npm test`; see `docs/governance/ci-force-open-gates-2026-12-24.json` for the full census, including the two gates that remain unenforced.

**Count drift after the audit basis (2026-12-18).** The 449 figure is the measurement taken at basis `9944724d` and the executed totals in the last section belong to that tree; they are not restated. Discovery at `f00fe2c7` yields 450 `*.test.mjs` suites, and `tests/python-naming-exceptions.test.mjs` (the issue #463 naming gate) makes 451. `evidence/test-manifest.json` is regenerated in that change and reports 451 suites / 2892 statically declared test titles, which is what `tests/de-test-manifest.test.mjs` requires it to equal. `tests/module-usage-importer-scope.test.mjs` (the issue #467 scanner reconciliation) makes 452 / 2897 at `2fa61c9e`, regenerated in the same change. The 2026-12-18 addendum below recorded 462 at its own intermediate basis.

**Count drift at the 2026-12-20 refresh.** Discovery at `89488aa1` yields 475 `*.test.mjs` suites. The 26 added since basis `9944724d` (no suite was renamed or removed in that span) are: `tests/ci-zarc-checkout-shared.test.mjs`, `tests/credential-isolation-status.test.mjs`, `tests/dependency-change-gate.test.mjs`, `tests/feature-status-claims.test.mjs`, `tests/generated-surface-drift.test.mjs`, `tests/module-usage-importer-scope.test.mjs`, `tests/oaif2-canonical.test.mjs`, `tests/oaif2-canonical-order.test.mjs`, `tests/oaif200-candidate-engine.test.mjs`, `tests/oaif200-canonical-depth.test.mjs`, `tests/oaif200-canonical-order.test.mjs`, `tests/oaif200-stale-reference.test.mjs`, `tests/oaif200-yaml-refusals.test.mjs`, `tests/product-version-authority.test.mjs`, `tests/python-naming-exceptions.test.mjs`, `tests/reqif-interchange.test.mjs`, `tests/scenario-formats.test.mjs`, `tests/scenario-schema-parity.test.mjs`, `tests/source-hygiene.test.mjs`, `tests/surface-honesty.test.mjs`, `tests/test-skip-disclosure.test.mjs`, `tests/w3-delivery-sbom-ci.test.mjs`, `tests/zarc-oaif-200-format-tokens.test.mjs`, `tests/zarc-oaif-200-reference.test.mjs`, `tests/zarc-oaif-200-vectors.test.mjs`, `tests/zarc-peer-interop-report.test.mjs`. `evidence/test-manifest.json` was regenerated in the changes that added them and reports 475 suites / 3215 statically declared test titles at this tree.

Eighteen suites additionally have dedicated invocations in specialized workflows (verified by reading the workflow YAML at `89488aa1`; each of these suites also runs in full under `npm test`, so dedicated runs add scoped evidence, not unique coverage):

| Suite | Dedicated command | Workflow (job) |
|---|---|---|
| `tests/runtime-bridge.test.mjs` | `node --test --test-name-pattern=... tests/runtime-bridge.test.mjs` (four scoped invocations) | `runtime-bridge.yml` (`native-host` — two patterns, `emulator-vectors`, `native-firmware`) |
| `tests/runtime-host-routing.test.mjs` | `node --test --test-reporter=tap --test-name-pattern=... tests/runtime-host-routing.test.mjs` | `runtime-bridge.yml` (`native-firmware`); `runtime-host-router.yml` (`native-host-router`) |
| `tests/runtime-workspace.test.mjs` | `node --test --test-reporter=tap --test-name-pattern=... tests/runtime-workspace.test.mjs` | `actual-native-workspace.yml` (`native-browser`); `runtime-bridge.yml` (`native-firmware`) |
| `tests/native-grant.test.mjs` | `node --test --test-reporter=tap --test-name-pattern='actual ARM QEMU grant' tests/native-grant.test.mjs` | `native-grant.yml` (`arm-grant`); `runtime-lockstep.yml` (`synchronized-campaign`, pattern `actual synchronized`) |
| `tests/native-development.test.mjs` | `ZARC_REQUIRE_BUILD_CHECKPOINT=1 ... node --test tests/native-development.test.mjs` | `actual-native-workspace.yml` (`native-browser`) |
| `tests/runtime-native-measurement.test.mjs` | `ZARC_RUNTIME_EVIDENCE=... node --test --test-reporter=tap tests/runtime-native-measurement.test.mjs` | `actual-native-measurement.yml` (`native-measurement`) |
| `tests/measurement.test.mjs` | `node --test tests/measurement.test.mjs` | `actual-renode-measurement.yml` (`retained-native`) |
| `tests/integration/agent12-synthetic-exchange.test.mjs` | `node --test --test-reporter=tap tests/integration/agent12-synthetic-exchange.test.mjs` | `agent12-synthetic-integration.yml` (`synthetic-exchange`) |
| `tests/wp09-renderer-frame.test.mjs`, `tests/vehicle-geometry.test.mjs`, `tests/gltf.test.mjs`, `tests/visualization-controls.test.mjs`, `tests/cinematic-visualization.test.mjs`, `tests/automotive-pbr.test.mjs`, `tests/photographic-studio-environment.test.mjs` | `node --test` over the seven files | `automotive-visualization.yml` (`render`) |
| `tests/next-studio.test.mjs` | `ZARC_REQUIRE_NEXT_STUDIO_BROWSER=1 node --test tests/next-studio.test.mjs` | `zarc-browser-cutover.yml` (`verify-cutover`) |
| `tests/generated-surface-drift.test.mjs`, `tests/ci-main-consolidation.test.mjs`, `tests/design-tokens.test.mjs`, `tests/w4-loading-states.test.mjs` | `node --test tests/generated-surface-drift.test.mjs tests/ci-main-consolidation.test.mjs tests/design-tokens.test.mjs tests/w4-loading-states.test.mjs` | `generated-surface-drift.yml` (`generated-surface-drift`) |

## Browser fixtures and harnesses (not `node:test` suites, not unittest suites)

- `tests/nested-docking-browser-test.py` — `python -B tests/nested-docking-browser-test.py` in `standalone-python-regressions.yml` (`regressions`, UI-040). It is invoked by path on purpose: the hyphenated module name would collect nothing through discovery, as the workflow comment states. Requires the Chromium/Playwright fixture toolchain the workflow installs.
- `tests/assistant-browser-fixture.py` — `python -B tests/assistant-browser-fixture.py` in `standalone-python-regressions.yml` (`regressions`, WP07). Previously recorded here as "discovered but not run / NOT WIRED"; it is now invoked by path for the same reason as the row above, and it reuses the Chromium/Playwright toolchain step already present in that job, so no new install is added. Wiring it exposed a real defect the prose note had hidden: the fixture materialises the assistant modules as blob URLs and rebinds their relative import specifiers, and it never rebound `./i18n.mjs` (added when the interface was internationalised), so `mountAssistant` could not load and the run failed with `Failed to resolve module specifier "./i18n.mjs"` (run `50227800326`, job `regressions`). The fixture now also loads `studio/i18n.mjs` and `studio/i18n-catalogs.mjs`; no assertion changed. The re-run then timed out on `get_by_label("Provider", exact=True)`: a `<select>` nested in its own `<label>` contributes its option text to the label text Playwright compares, so an exact label match cannot resolve a select, and the fixture addressed both selects that way. They are now addressed non-exactly, as `tests/next-studio.test.mjs` already does, with `to_have_count(1)` plus an exact `to_have_value` check so the loosened match stays unambiguous. Run `50229115405` (job `regressions`, tip `04ed4f0c`) then executed the step successfully; the fixture's own output records the residual scope honestly: `Browser corpus: NOT RUN (WebCrypto unavailable in blank document)`, because the blank fixture document is not a secure context — the corpus hashing path is exercised by the native Node suites instead. `docs/wp07-engineering-ai-security-review.md` keeps its narrower claims.
- `tools/browser-smoke.mjs` — `npm run smoke` only (package.json script); no workflow invokes it directly.
- `tools/accessibility-browser.mjs` — `node tools/accessibility-browser.mjs` in `wp06-accessibility.yml` (job `accessibility`).
- `tools/replay-browser-smoke.mjs` — `node tools/replay-browser-smoke.mjs` in `replay-browser.yml` (job `replay-browser`).
- `tools/qa-browser-controls.mjs` — `node tools/qa-browser-controls.mjs` in `lab-browser.yml` (job `browser`).
- Four `.mjs` files under `tests/` are harness/fixture/driver modules, not suites, and are excluded from `npm test` discovery by design (they are not `*.test.mjs`): `tests/native-shell-harness.mjs`, `tests/native-shell-hooks.mjs`, `tests/pkg-update-fixture.mjs`, and `tests/oaif-200-format-tokens-regen.mjs` (the regeneration driver for the D-15 format-token coverage record; it has no assertions and is never run as a test). The first three are imported by suites (`tests/native-shell-lifecycle.test.mjs`, `tests/pkg-013/014/015-*.test.mjs`).

## Discovery/run consistency findings

- **The ZARC `-t .` hazard does not exist here.** ZARC's Python discovery breaks when `tests/platform` shadows the stdlib `platform` module. Studio has no `tests/platform` directory (measured again at the 2026-12-20 refresh: `tests/` contains only `fixtures/`, `integration/` and the flat test files), and default discovery from the repository root imports all 31 suites cleanly at `89488aa1` (175 tests collected via `unittest.TestLoader().discover('tests').countTestCases()`, measured 2026-12-20; at the audit basis the same measurement was 30 suites / 164 tests).
- The two legacy non-discoverable names cited by issue #466 (`tests/diagnostic_odx_test.py`, `tests/runtime_bridge_test.py`) were renamed to `tests/test_diagnostic_odx.py` and `tests/test_runtime_bridge.py` on main before this audit; both now appear in default discovery and in the mapping above.
- No Python suite under `tests/` is missing from default discovery, and no suite outside `tests/` is collected by it.
- Python tool self-tests (`python tools/<tool>.py --self-test` for register/tasks/baseline/features/benchmark/manifest_pins/architecture in `verify.yml` at lines 72, 76, 78, 80, 82, 85 and 92; `python tools/task-queue.py --self-test` in `task-queue.yml` at line 26; `python tools/tool_confidence.py`) test the `tools/` packages, not the `tests/` suites, and are not double-counted here. Since the basis, `task-queue.yml` also runs `python tools/known_limitations.py --generate` plus `--verify` (register-currency legs, same job); the register's regression suite `tests/test_known_limitations.py` is a `tests/` suite and is listed in the Python table above. `gate_recorder` is **not** one of these: `verify.yml` line 93 runs `bash tools/ci-gate.sh --self-test`, which exercises the gate script rather than a Python tool, and `tools/ci-gate.sh` line 10 is where that flag is handled. The placeholder is written `<tool>` rather than as a resolvable path deliberately: `tools/documentation_verification.py` checks every documented `python <script>` or `node <script>` reference against the tree and fails its executable-behaviour gate when one does not resolve, so a placeholder written in command form reddens that gate without naming any real defect.

## Local execution results (2026-12-18, at the audit basis `9944724d`; historical, not restated for `89488aa1`)

- Python: 30/30 exact CI commands executed. 28 exited 0, including honest in-suite skips (`test_native_package.py` skipped 5 for unavailable POSIX executable-bit assertions; `test_native_development.py` skipped 3 for no local clangd; `test_runtime_bridge.py` skipped 12 native-toolchain cases).
- Two suites were blocked by host prerequisites, not repository defects:
  - `tests/test_offline_install.py` (7 tests: 2 failures, 5 errors) drives `tools/verify-offline-install.sh`, which resolves `bash` through WSL on this Windows host; the host's WSL is broken (`execvpe(/bin/bash) failed`). CI runs this suite on `ubuntu-latest` where `bash` is native. Reviewer/approver disposition: NOT RUN; the blocking scope is the host bash/WSL prerequisite.
  - `tests/test_native_debug_session.py` with `ZARC_TEST_INTERACTIVE_GDB=1` (6 tests: 1 error) requires `ZARC_SOURCE`, an upstream ZARC checkout the `actual-native-workspace.yml` workflow provisions before the step; the variable is absent on this host. Blocking scope: upstream ZARC source provisioning plus GDB.
- `npm test` (449 suites): after `npm ci --ignore-scripts --no-audit --no-fund`, exit 0. Two batch summaries: 2850 tests (2815 pass, 0 fail, 35 skipped) and 53 tests (43 pass, 0 fail, 10 skipped) — 2903 tests total, 0 failures, 45 honest skips. (A first run without `npm ci` produced 31 `MODULE_NOT_FOUND` failures for `babylonjs`/`playwright`; that was the missing-dependency host state, not a repository defect, and the run above is the authoritative one.)

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`.

## Addendum — 2026-12-18: one workflow is deliberately outside the fan-out

The sentence in "How tests are invoked" ("calls every workflow below exactly once") stays true of its
own list, but it is not the invariant `tests/ci-main-consolidation.test.mjs` enforces, and after
PR #787 the two are no longer interchangeable. `.github/workflows/shared-free-quality-review.yml` is
a `workflow_dispatch`-only caller of an organisation-pinned reusable workflow; it runs no test of
this repository, appears in no command table here, and is not called by
`main-verification-pilot.yml`. The test now names it in an enumerated advisory set and asserts that
it stays uncallable, read-only, single-`uses:` and pinned to a full revision. Measured basis, the
rejected alternative and the residual risk: `docs/dependency-change-gate.md` §13. Nothing here
changes a command, a suite count or an execution result recorded above;
`evidence/test-manifest.json` was regenerated in that same change (462 suites / 3021 tests,
unchanged) because `tests/ci-main-consolidation.test.mjs` was edited.

## Addendum — 2026-12-20: refresh against `89488aa1`

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-20`. No reviewer, approver or review date is recorded
here; none was supplied. This addendum is an agent-authored refresh of a hand-maintained document,
not an independent review, and it does not re-execute the full corpus.

**How this document is produced.** Hand-maintained. It is classified `AUTHORED` in
`docs/governance/source-hygiene-2026-12-18.json`, no script under `tools/` writes it, no npm script
or `--write`/`--regen`/`--check` flag targets it, and no test asserts its contents. It is therefore
not a leg of the generated-surface regen chain either: `tools/de-generated-surface-drift.mjs`
covers the linked generated outputs (test-manifest, sdk-mirror, completion-dashboard,
oaif200-stale-reference-register, plus the maturity/architecture/publication legs and the pin and
coverage legs — 8 legs in total), and `sdk/` and `evidence/test-manifest.json` were already current
at this tree, so nothing in that chain needed regeneration for this refresh and none was hand-edited.

**Drift measured before the refresh.** The document's stated basis `9944724d` is 315 commits behind
`89488aa1` (`git log --oneline 9944724d..HEAD | wc -l` = 315). Against the current tree the document
listed 30 Python suites where the tree holds 31 (`tests/test_known_limitations.py` was added in the
span) and its latest JS figure (462 in the 2026-12-18 addendum; 449 at the basis) understates the
475 `*.test.mjs` files discovery finds at `89488aa1`. No suite was renamed or removed in the span;
the workflow commands of all 30 original Python rows and all 16 originally dedicated JS rows were
re-read against the current YAML and still resolve (the `runtime-bridge.test.mjs` row gained a
fourth scoped invocation, and `generated-surface-drift.yml` added a dedicated invocation for
`tests/generated-surface-drift.test.mjs` and `tests/ci-main-consolidation.test.mjs`).

**What was rebuilt.** The tables, counts, display-name list, harness list and discovery findings
above were re-derived from the tree at `89488aa1` while preserving this document's format. The
2026-12-18 execution results are kept as the historical basis measurement; they are labelled as
such and were not restated for the current tree. The sentence the 2026-12-18 addendum quotes
("calls every workflow below exactly once") was restated in "How tests are invoked" to cite the
24-leg pin in `tests/ci-main-consolidation.test.mjs` and the two enumerated exceptions; that
addendum's own conclusions are unchanged.

**Verification run at the refresh (2026-12-20, Windows host).**

- `node tools/de-test-manifest.mjs --check` — exit 0: "test manifest matches the discovered corpus (475 suites, 3215 tests)".
- `node tools/de-generated-surface-drift.mjs` — exit 0: all 8 legs PASS ("generated surfaces are consistent with their generators").
- `python tools/documentation_verification.py` — exit 0: executable-behaviour gate PASS (203 documented `python`/`node` command references, 0 unresolved). The 193 reported path-drift findings are the tool's non-failing census and pre-date this refresh; three of them name this document's own historical mentions (`tests/platform`, `tests/diagnostic_odx_test.py`, `tests/runtime_bridge_test.py`).
- `python3 -B tests/test_known_limitations.py` (the exact CI command) — 11 tests, exit 0.
- `node --test tests/generated-surface-drift.test.mjs tests/python-naming-exceptions.test.mjs tests/source-hygiene.test.mjs tests/ci-main-consolidation.test.mjs tests/module-usage-importer-scope.test.mjs tests/de-test-manifest.test.mjs` — 34 tests, 34 pass, 0 fail, 0 skipped.
- Not run at the refresh: the full `npm test` corpus (475 suites) and the remaining 30 Python suites. The 2026-12-18 full-corpus execution recorded above remains the only whole-corpus run; the refreshed rows are verified by workflow-YAML reading and discovery measurement, as stated per section.

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-20`.

## Addendum, 2026-12-24: the gate got two more legs and the chain got one entry point

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-24`. No reviewer, review date or approval is recorded
here; none was supplied. The 2026-12-20 rows above are kept as that date's measurement and are not
restated; everything below was re-measured on the tree this addendum lands on.

**`node tools/de-generate-all.mjs` is now the single regeneration entry point** issue #887 asked for.
It runs each generator's own documented write mode in dependency order and finishes by running the
drift gate, so the claim "I regenerated" and the claim "the publications agree with their generators"
are one command. The order is load-bearing rather than stylistic: `docs/maturity-ladder.json` records
the digest of `sdk/sdk-manifest.json`, which is exactly the pair PR #827 stranded, so `sdk-mirror`
precedes `maturity-publication` in the chain and a selection that asks for the ladder without the
mirror is refused instead of silently reordered.

- Measured leg count: `node -e "import('./tools/de-generated-surface-drift.mjs').then(m=>console.log(m.LEGS.length))"` returns 8, and `node tools/de-generated-surface-drift.mjs` reports 10 rows — 8 legs plus `register-pin-digests` and `generated-register-coverage` — all PASS. The 2026-12-20 "8 legs" line above counted 6 legs and the same 2 structural rows at that revision.
- Two surfaces that were invisible to the gate are legs now. `architecture/reuse-catalog.json` carries no generator field, so `discoverGenerators` never saw it, and `docs/licences.md` is Markdown, which discovery does not scan at all. Their legs report `{"classified_modules": 322, "components": 145}` and `1 dependencies admitted; docs/licences.md is current` respectively; the coverage row still reads 12 discovered generators, because neither file was ever in that population — which is the point.
- Chain run at this tip left these paths modified against the committed tree: `docs/architecture-boundaries.md` (the new tool joins the classified set), `docs/maturity-ladder.json`, `evidence/completion-dashboard.json`, `evidence/test-manifest.json` (501 suites, 3505 tests), `sdk/sdk-manifest.json` and `docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json`, whose swept census moves 2,725 to 2,726 and its total 3,002 to 3,003 because one tracked file was added — the register names the tree it scanned, so a new tool changes it by construction. `docs/licences.md` and `docs/completion-dashboard.md` regenerated byte-identical, so they show no diff; that is a measurement of those files, not a skipped step.
- Discoverability, stated as measured: `grep -rlE 'generate-all' tools CONTRIBUTING.md tests` returns those three files. The probe the issue wrote (`git grep -E 'generate-all|…' -- tools/`) searches tracked content only, so it returns nothing until this commit exists on a ref — recorded here so a reader running it before the merge does not conclude the tool is missing.
- `node --test tests/generated-surface-drift.test.mjs` — 17 tests, 17 pass, 0 fail (10 before this change). Four of the seven new tests are negatives, and each one is answered by a red it produces: a chain step whose generator is absent fails closed and names what was never attempted; an unsafe selection is refused rather than reordered; a licence table that contradicts its lockfile turns its leg red against a temp-root fixture while the committed tree is the positive control; and the reuse-catalog leg's own validator is shown refusing every one of the 8 mutations its `--self-test` feeds it, counted from its own output. The repository is never mutated by any of them.
- **A Windows-host defect the chain itself exposed.** The first run of `node tools/de-generate-all.mjs` on this host left `docs/completion-dashboard.md` and `evidence/completion-dashboard.json` with 113 and 1,820 CR bytes, and `tests/source-hygiene.test.mjs` — which reads worktree bytes and refuses any CR in a tracked text file — went red on them. The cause is in the generator, not the checkout: `tools/completion-dashboard.py` called `Path.write_text(..., encoding="utf-8")`, and that form translates `
` to `os.linesep`, while `tools/maturity.py`, `tools/register.py` and `tools/tasks.py` all already pass `newline="
"`. The generator now matches them, the two files regenerate with 0 CR on this host, and a test pins the convention for every Python writer this chain drives, with `tools/package-native.py` as its positive control that the matcher fires. `.gitattributes` would have normalized the committed blobs anyway, so this was a host-dependent publication rather than a repo-wide renormalization: 16 other unnormalized writers exist under `tools/` outside this chain and are untouched here.
- Not claimed: this addendum is not a review or an approval, and no consolidated `main` verdict is asserted here for the revision it lands on — the hosted run for that revision is the record. `docs/test-command-mapping.md` remains classified `AUTHORED` in `docs/governance/source-hygiene-2026-12-18.json`: no script under `tools/` writes it, and this addendum was written by hand for exactly that reason.

## Addendum, 2026-12-27: the gate gained its carrier leg and the register stopped misclassifying the release

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-27`. No reviewer, review date or approval is recorded
here; none was supplied. The 2026-12-20 and 2026-12-24 rows above stay as those dates' measurements.

- `node -e "import('./tools/de-generated-surface-drift.mjs').then(m=>console.log(m.LEGS.length))"`
  returns **9**: the eighth-leg state recorded on 2026-12-24 plus `oaif5-authority-carrier`, which runs
  `node tools/oaif5-authority.mjs --check` over `studio/oaif5-authority.mjs`. The gate now reports
  **11 rows** — 9 legs plus `register-pin-digests` and `generated-register-coverage` — all PASS at this
  tree. The carrier leg exists because `architecture/boundaries.json` gives the `studio` layer no
  filesystem edge, so the vendored release bytes reach the browser only as a copy; the conformance
  suite already recomputes each payload digest, and this leg is what proves the carrier is the
  generator's output rather than a hand-edited copy of it. Measured output: `carrier verified: 59
  payloads, 35 vectors, 19 sources, 2 grammars, 2 edition records`. This figure read **55 payloads, 35
  vectors, 19 sources** until the main-pair workbench landed, which added four carried payloads and the
  two trailing fields; re-measure with `node tools/oaif5-authority.mjs --check`. The counts are the
  carrier's own census, not a pass rate, and the leg proves provenance only — that these bytes are the
  generator's output rather than a hand-edited copy of it.
- The register was **not** clean when the 5.0.0 wave landed: it reported 5 unclassified rows, then 3
  more as the new files became tracked. All eight named the `conformance` root, which sits on the 2.0.0
  candidate's `absent_top_level_paths` and is **live at the release pinned then** — the vendored release
  tree ships `conformance/manifest.json` and `conformance/vectors/`. Scoring a vendored release byte, or the surface that reads it,
  as a stale reference to a retired layout asks the contributor to migrate a path the authority itself
  publishes. The vendored release directory is therefore out of sweep scope for the reason the 2.0.0 tree
  already states, and the five release-pin/vendored-reading surfaces are classified
  `PRESERVE_AUTHORIZED_PATH` by an enumerated rule, not by an `oaif5` prefix: a prefix would admit the
  next release-era file that turns up a stale candidate pin, which is what the fail-closed limb exists to
  catch. Re-measured: 49 rows, **0 unclassified**, `PRESERVE_AUTHORIZED_PATH` 2 → 7, swept census
  2,797 of 3,155.
- `node tools/de-generate-all.mjs` at this tip re-derived `sdk/core/oaif-yaml.mjs`,
  `sdk/sdk-manifest.json`, `docs/maturity-ladder.json`, `evidence/completion-dashboard.json` and the
  stale-reference register; `node tools/de-test-manifest.mjs --check` reports **524 suites, 3,745
  tests**. Line endings were checked rather than assumed: `git ls-files --eol` reports `i/lf w/lf` for
  every module this wave added, so the 2026-12-24 host-dependent-publication defect did not recur.
- Not run here: the full `npm test` corpus and the Python suites. This addendum records gate
  measurements and file-level re-derivation, not a whole-corpus execution; the hosted run for the
  revision it lands on is the record.

## Addendum, 2026-12-28: the pinned release moved to 6.0.0 and every surface above re-derived

Provenance: `DELEGATED_AGENT_GENESIS_2026-12-28`. No reviewer, review date or approval is recorded here;
none was supplied. The 2026-12-27 addendum keeps its own numbers as that date's measurement; nothing in it
was re-pointed at the new revision.

- `node tools/oaif5-pin.mjs --repo <OAIF checkout> --revision 8db91c4f068f02be5e23f890462ee686e042eb05`
  reports `vendored 78 files from zarc-labs/OAIF 8db91c4f0… under examples/oaif-6.0.0/`, and the same
  command with `--check` reports `verified 78 files`. The vendored set grew 76 → 78 rows because the two
  edition-6 control records (`edition6/release.json`, `edition6/provenance.json`) are now carried; they
  are selected by the `control` classification in `edition6/release.json` `artifacts`, and the tool
  refuses the run if the carried set stops matching that classification. The previous vendored directory
  and the release pin record it belonged to were deleted in the same commit as the last reference to them.
- Diffing the two vendored trees over the 76 shared paths: only `VERSION` moved (5.0.0 → 6.0.0). That is
  why the measured corpus facts are unchanged — 35 vectors (22 ACCEPT / 13 REFUSE), 19 example sources,
  19 profiles, 15 element types, the 1 MiB / 48 / 50,000 read-dialect ceilings — and why the three axes
  the migration brief marks unchanged still read `oaif/3.0.0`, `oaif-canonical-json/1` at
  `profile_version` 4.0.0 and `…/schemas/4/` in `core/oaif-revision.mjs`, each with its upstream citation.
- `node tools/oaif5-authority.mjs --check` reports
  `carrier verified: 59 payloads, 35 vectors, 19 sources, 2 grammars, 2 edition records`; the carrier is
  154,365 bytes. `OAIF_AUTHORITY.edition6` is derived from the two carried control records and cross-checked
  field by field against `docs/oaif-6.0.0-release-pin.json`, so the release's own words
  (`format oaif/6.0.0`, `publication blocked`, `independentReview/rights/owner` all `pending`,
  27 artifacts classified 17 informative / 5 normative / 3 conformance / 2 control, verifier dependency
  `e3abfa19259351655c8884bd89a5faec5eea93ac`) reach the browser as quoted state, never as a Studio status.
- `node tools/de-generate-all.mjs` at this tip re-derived `docs/architecture-boundaries.md`,
  `docs/licences.md`, `evidence/test-manifest.json`, `sdk/**`, `docs/maturity-ladder.{md,json}`,
  `docs/completion-dashboard.md`, `evidence/completion-dashboard.json`, `studio/oaif5-authority.mjs` and the
  stale-reference register, then ran the gate: **11 rows, all PASS** (10 legs plus
  `register-pin-digests` and `generated-register-coverage`). `node tools/de-test-manifest.mjs --check`
  reports **520 suites, 3,725 tests** — the totals did not move, only the names of the suites that cited
  the previous release. `node tools/oaif200-stale-reference-scan.mjs --check` reports the register current
  at **26 rows, 0 UNCLASSIFIED** (PRESERVE_AUTHORIZED_PATH 8, MIGRATED_CANDIDATE 6,
  BLOCKED_PENDING_APPROVAL 2, HISTORICAL_IMMUTABLE 10) over 2,772 swept of 3,124 tracked paths.
- Not touched, deliberately: `architecture/boundaries.json`, `package.json`, `package-lock.json`,
  `contracts/**` and `schemas/**` carry no OAIF release identity, so the migration wrote none of them.
  `docs/governance/oaif-single-contract-era-purge-2026-12-27.md` still names the previous vendored paths:
  it is a dated record in another lane's path set (`docs/governance/oaif*`), and rewriting a dated purge
  record to make a grep quiet would falsify it. That is an owner decision, not a Studio edit.

## Addendum, 2026-12-28 (second entry): the pinned release moved again to 154a75858 and every surface above re-derived

Provenance: `DELEGATED_AGENT_GENESIS_2026-12-28`. No reviewer, review date or approval is recorded here;
none was supplied. The addendum above keeps its own numbers as that same day's earlier measurement at the
superseded pin `8db91c4f0…`; nothing in it was re-pointed retroactively. This entry records the re-key to
`154a75858` (tree `6b3383249…`), the revision ZARC `2d7a7982` already carries.

- `node tools/oaif5-pin.mjs --repo <OAIF checkout> --revision 154a7585881b06a0e45547a9b7536eec277e62d3`
  reports `vendored 82 files …`, and the same command with `--check` reports `verified 82 files`. The
  vendored set grew 78 → 82 rows because the four edition-6 payloads Studio embeds inline in
  `studio/oaif5-zonal-lab.mjs` (`bundle.schema.json`, `LANGUAGE.md`, `genesis-zonal.json`,
  `migrated-temperature.json`) are now pinned by path, blob and length; before this pin the embedded
  copies had no vendored counterpart to compare against, which is how stale embeds went unnoticed. The two
  control records keep their earlier rows; their selection by the `control` classification is unchanged.
- Diffing the two vendored trees at `154a75858` over the 78 shared paths: only `specification/core.md`
  moved (`7df66d63c…` → `adbef9e5b…`, 54,543 → 54,493 bytes — an upstream link deletion, no token
  change). Of the four newly pinned rows, two changed upstream between the superseded pin and this one:
  `bundle.schema.json` `ef62403bd…` → `f92a4d8bb…` (59,388 → 60,597 bytes) and `LANGUAGE.md`
  `dbec9c917…` → `cc1b30f2b…` (8,810 → 8,965 bytes); `genesis-zonal.json` and
  `migrated-temperature.json` are byte-identical across the window. Corpus facts are unchanged —
  35 vectors (22 ACCEPT / 13 REFUSE), 19 example sources, 19 profiles — and so are the three axes
  `oaif/3.0.0`, `oaif-canonical-json/1` at `profile_version` 4.0.0 and `…/schemas/4/`.
- Upstream #508 rewrote the bundle schema's float bounds as IEEE-754 number literals, which the
  strict-integer law of `specification/core.md` section 2 refuses in an instance document. The workbench
  resolves this the way ZARC `2d7a7982` does: `parseOaif6SchemaCarrier` is a narrow carrier route, its
  member set derived from schema-suffixed corpus membership, relaxing exactly the numeric-bound clause
  (and only for float spellings), while `parseOaif6Candidate` — the instance-document guard — still
  refuses the same bytes. Both directions are pinned by a test in `tests/oaif5-zonal-lab.test.mjs`.
- `node tools/oaif5-authority.mjs --check` reports `carrier verified: 59 payloads, 35 vectors,
  19 sources, 2 grammars, 2 edition records`; the carrier is 154,365 bytes.
  `node tools/de-sdk-package.mjs --check` reports the mirror matches a rebuild from this tree
  (229 mirror files), and re-running the generator writes no further diff. `node tools/de-test-manifest.mjs`
  re-derived `evidence/test-manifest.json`: 520 suites, 3,731 tests (3,729 before this lane's test adds;
  +1 from the single-authority chain gate and +1 from the carrier-route test).
  `node tools/oaif200-stale-reference-scan.mjs --check` reports the register current at 27 rows,
  0 unclassified.
- Targeted suite runs on this revision, named files only: `node --test tests/oaif5-zonal-lab.test.mjs`
  11/11, `node --test tests/oaif-single-authority.test.mjs` 3/3,
  `node --test tests/wp13-paired-representation.test.mjs` 12/12 (the anchor table
  `docs/interop/wp13-paired-anchors.json` was re-derived: commit, tree, `index_sha256`,
  `release_pin_sha256`, `vendored_file_count` 78 → 82; its six blob-pinned example vectors are byte-
  identical upstream at `154a75858`, verified against the read-only clone),
  `node --test tests/de-test-manifest.test.mjs` 5/5. The whole-suite `npm test` was not run; no hosted
  run was executed. `acceptance` stays `NOT RUN` and no publication, cutover or admission state moved.

## Addendum, 2026-12-30: the vendored set grew to 84 rows to close the mirror's last three dangling links

Provenance: `DELEGATED_AGENT_IMPLEMENTATION_2026-12-30`. No reviewer, review date or approval is
recorded here; none was supplied. The entries above keep their own numbers as measurements at the
revision they were written against; nothing above was re-pointed retroactively.

- The 2026-12-30 estate review measured three unresolved relative links in
  `examples/oaif-6.0.0/`: `specification/core.md:29` and `:88` to `review-values.md`, and `:109` to
  `requirements.md`. Reproduced independently at this revision rather than taken from the review: a
  scan of every `examples/oaif-6.0.0/**/*.md` for an inline relative link that resolves neither against
  the linking file's directory nor against the mirror root returns exactly those three.
- Repairing them inside the mirror is not available. `tools/oaif5-pin.mjs` is the only writer of those
  bytes and derives them from one immutable commit, so editing `core.md` would make
  `docs/oaif-6.0.0-release-pin.json` describe bytes absent at the revision it names. The two cited
  documents were therefore added to `VENDORED` instead: `specification/review-values.md`
  (`8471` bytes, blob `3db829078e…`) and `specification/requirements.md` (`1844` bytes, blob
  `655579b5e8…`), both re-derived through the tool, not copied.
- `node tools/oaif5-pin.mjs --repo <OAIF checkout> --revision 154a7585881b06a0e45547a9b7536eec277e62d3`
  now reports `vendored 84 files …` and the same command with `--check` reports `verified 84 files`;
  the vendored set grew 82 → 84 rows and 396,340 → 406,655 bytes. Before adding them the two files were
  measured for links of their own: **zero each**, so closing three links opens no fourth. Measured after
  the regeneration, the scan above returns zero unresolved links.
- `tests/oaif600-vendored-links.test.mjs` (5 tests) keeps that state. It refuses any unresolved relative
  link in the mirror, refuses a mirrored byte that no pin row claims, derives its own population bound
  from the pin's Markdown rows rather than from a typed number, pins the three citations by line, and
  carries a tempfile fixture proving the scanner reports a dangling sibling link while ignoring a
  resolvable anchor, an up-one path and an absolute URL. Control: appending one dangling link to
  `examples/oaif-6.0.0/edition6/LANGUAGE.md` produced two named failures — the navigation leg and the
  digest leg — and `git checkout --` restored the file byte-identical (verified with `cmp`).
- Surfaces this moved, all re-derived here and each confirmed by its own gate:
  `docs/oaif-6.0.0-release-pin.json` and `examples/oaif-6.0.0/index.json` (the tool),
  `docs/interop/wp13-paired-anchors.json` (`index_sha256`, `release_pin_sha256`,
  `vendored_file_count` 82 → 84; `tests/wp13-paired-representation.test.mjs` then passes 17/17),
  `evidence/test-manifest.json` (`node tools/de-test-manifest.mjs` → **547 suites, 3,920 tests**, up from
  the 546/3,915 the review measured at `6a20b81a`), `docs/architecture-boundaries.md`
  (`test` rows 545 → 546, plus the new import line) and
  `docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json` (tracked paths 3,287 → 3,290).
  `node tools/de-generated-surface-drift.mjs` reports `generated surfaces are consistent with their
  generators`, and the drift and manifest suites pass 25/25. At the base revision `6a20b81a` the same
  drift tool exits 0 with no FAIL, which is how each of those three FAILs was attributed to this change
  rather than inherited.
- `node tools/oaif5-authority.mjs --check` and `node tools/de-sdk-package.mjs --check` are unchanged by
  this (`59 payloads, 35 vectors, 19 sources, 2 grammars, 2 edition records`; mirror matches rebuild).
  Nothing here advances a status: `core/oaif-revision.mjs` still states `normativeAdmission:false`,
  `consumerCutover:'NOT_AUTHORIZED'`, and the pin still records `qualification: NOT_RUN` and
  `independent_review: NOT_RUN`. Vendoring a normative-adjacent document is not admission of it.

## Addendum, 2027-01-01: `next/` gets its first hosted leg and the pilot count moves 28 → 29

Provenance: `DELEGATED_AGENT_IMPLEMENTATION_2027-01-01`. No reviewer, review date or approval is
recorded here; none was supplied. The tables above keep their own counts as measurements at the
revisions they were written against, including the 24 legs recorded at `89488aa1`; this entry does not
re-point them.

- Before this change **nothing in the estate executed `next/` on a hosted runner**, and that gap was
  total rather than narrow: `tools/run-tests.mjs:119` discovers suites under `../tests/` only, and the
  string `next` does not occur anywhere in that file (measured: `grep -c next tools/run-tests.mjs` → 0).
  So the nine suites in `next/tests/*.test.mjs` and the seven journeys in `next/tests/browser_*.py`
  were verified only through `next/tools/verify_release.py` runs on a developer machine. No workflow
  file, and therefore no `uses:` call and no admitted leg, named them.
- `.github/workflows/next-surface.yml` (job `next-surface`, `workflow_call` + `workflow_dispatch`, no
  `push`/`pull_request`) is that leg. Its invocations:

| Surface | Exact command | Workflow (job) |
|---|---|---|
| `next/tests/*.test.mjs` (9 files) | `cd next && npm test` → `node --import tsx --test tests/*.test.mjs` | `next-surface.yml` (`next-surface`) |
| TypeScript + bundle | `cd next && npm run build` → `tsc --noEmit && vite build`, then `test -s dist/index.html` | `next-surface.yml` (`next-surface`) |
| 7 Chromium journeys | `python3 -B next/tests/browser_<name>_smoke.py` over `python3 -m http.server 4173 --bind 127.0.0.1 --directory next/dist` | `next-surface.yml` (`next-surface`) |
| Candidate supply path | `node next/tools/dependency-review.mjs next` | `next-surface.yml` (`next-surface`) — **evidence only, not a gate** |

  The journey names come from `next/tools/verify_release.py:18` (`BROWSER`): accessibility, advanced,
  environment, genesis, native-build, parity, recovery. Chromium comes from `playwright==1.58.0` with
  `python3 -m playwright install --with-deps chromium`, the same provisioning pattern as
  `.github/workflows/standalone-python-regressions.yml:91-92`, on `ubuntu-24.04`.
- Pilot admission, moved together with the pins so the inventory check and the aggregation cannot
  disagree: the `uses:` call and the `needs:` entry in `main-verification-pilot.yml`, the count guard
  at `main-verification-pilot.yml:196` and its regex at `tests/ci-main-consolidation.test.mjs:126`, and
  `assert.equal(admitted.length,29,…)` at `tests/ci-main-consolidation.test.mjs:443` — all four read 28
  at the base revision (`git show HEAD:` of each, before this change). The verdict job also gained a
  scope row so the summary says what the leg proves (`NEXT_SURFACE_PASS`) and what it does not.
  Citation re-measurement, 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): two of the three line
  pointers in this bullet had drifted as lines accumulated around them, and the bullet originally read
  `main-verification-pilot.yml:193` and `tests/ci-main-consolidation.test.mjs:408`. Measured at this
  revision: `grep -n 'if len(results)' .github/workflows/main-verification-pilot.yml` answers 196, and
  `grep -n 'admitted.length' tests/ci-main-consolidation.test.mjs` answers 443, so those two pointers are
  corrected above rather than restated. The third holds: `grep -n 'if len\\(results\\)'
  tests/ci-main-consolidation.test.mjs` answers 126, which is the regex that asserts the pilot still
  carries that guard. The same two stale numbers are still printed at `AGENTS.md:50` and `AGENTS.md:52`;
  that file is outside what this change may edit, so they are named here for an owner to correct.
- `npm ci` is not available on this surface: `.gitignore:14-21` keeps `next/package-lock.json`
  untracked until an owner record selects the candidate dependency surface, so the resolved tree comes
  from the registry at the exact direct versions `next/package.json` declares. For the same reason
  `next/tools/verify_release.py --candidate-only` is not the hosted route — its
  `candidate-dependency-inventory` check reads that lockfile and can never pass on the required path
  while the owner decision is outstanding. The leg therefore executes the functional surface and prints
  the inventory as `EVIDENCE_ONLY`, so it cannot be read as dependency admission.
  Range re-measurement, 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): this bullet and the hosted
  record further below both cited `.gitignore:16-23`, and `wc -l .gitignore` answers **21 lines** — the
  cited range named two lines that do not exist. The `next/package-lock.json` entry and the comment that
  justifies it occupy lines 14-21 (`grep -n .gitignore` / `cat -n .gitignore`), so both pointers here now
  read `:14-21`. Five further sites still print the impossible range and are outside what this change may
  edit, so they are named rather than touched: `.github/workflows/next-surface.yml:12`, `:49` and `:123`,
  `.github/workflows/main-verification-pilot.yml:188` (inside the `NEXT_SURFACE_PASS` scope string the
  required verdict prints) and the assertion message at `tests/ci-main-consolidation.test.mjs:168`. None
  of the five is asserted as a byte-locked string by any suite — the file is not pinned by
  `tests/source-trace.test.mjs`, which pins `.github/workflows/verify.yml` alone among workflows — but they
  are CI-visible text on a release candidate, so correcting them is an owner call rather than a drive-by.
- One host-side finding that the leg's shape depends on: `next/` is not self-contained. Its
  `src/*.tsx` and `src/*.ts` import `../../lab/*.mjs` and `../../requirements/*.json`. Copying only
  `next/` out of the checkout reproduces this as `TS2307 Cannot find module '../../requirements/evidence.json'`
  plus 5 suite failures and cascading 4173 connection errors; a full-tree copy builds clean. A hosted
  job on a full checkout is unaffected, but any future local harness that trims the tree must keep
  `lab/` and `requirements/`.
- Measured locally at this tree (host, not the hosted runner; Chromium from the bundled Playwright
  revision because 1.58.0 refuses `ubuntu26.04-x64`): `npm install` 3.23 s, `npm test` **49 tests, 49
  pass, 0 fail** in 11.67 s, `npm run build` 33.62 s, and **7 of 7 journeys PASS** in 60.94 s — about
  1m49s of work, inside the leg's 20-minute ceiling. The dependency inventory returned
  `{"packages":96,"findings":0,"mechanicalIntegrity":"DECLARATIONS_PRESENT","ownerDecision":"NOT_SUPPLIED"}`.
  The hosted duration for this leg is the run at the revision it lands on, not a number asserted here;
  `AGENTS.md`'s stale "24 / `tests/ci-main-consolidation.test.mjs:217`" citation was corrected in the
  same change.
- Generated surfaces this moved, each by re-derivation rather than hand edit:
  `evidence/test-manifest.json` (`node tools/de-test-manifest.mjs`; the edited suite's `bytes` 28,077 →
  30,893 and its `sha256` both change, `acceptance` stays `NOT RUN`) and `docs/licences.md`
  (`node tools/licence.mjs`; the toolchain sentence counts 31 → 32 workflow files declaring the literal
  Node pin, because `tools/licence.mjs:75` enumerates `.github/workflows/` at render time and the new
  leg declares `node-version: '22'`).
  Generator defect found and fixed 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): that sentence was
  counting the wrong thing. `tools/licence.mjs` fed `workflowFiles` — every file the scan *opened* — into a
  sentence about files that *declare* the pin, so the published line asserted "32 workflow files … declare
  the literal Node pin [22]" while `grep -c` over `.github/workflows/` measures **24** files declaring a
  literal `node-version:` and 8 declaring none (`linked-unit-campaign.yml`, `main-verification-pilot.yml`,
  `native-gateway-campaign.yml`, `native-ipc.yml`, `shared-free-quality-review.yml`, `task-queue.yml`,
  `upstream-candidate-plan.yml`, `upstream-obligations.yml`). The generator now measures a separate
  `nodePinFiles` count and renders "24 of the 32 workflow files under `.github/workflows/` declare the
  literal Node pin [22]", regenerated by the documented command `node tools/licence.mjs` and confirmed
  idempotent by `node tools/licence.mjs --check`. The `tools/licence.mjs:75` pointer above still lands:
  the fix inserts after that line rather than moving it. `tests/licence.test.mjs:59` could not catch this
  and still cannot — it asserts `measured.workflowFiles > 20`, a floor on the scan, never an equality on the
  published count — so it was left as it is rather than re-pinned here; tightening it to compare the
  rendered count against an independent `grep` is a test-strengthening change this pass does not make.
- Not established by this leg: dependency admission (`ownerDecision` stays `NOT_SUPPLIED`), physical
  WebGPU, native provider qualification, legacy cutover authorization, WCAG conformance, independent
  human review. Product acceptance: NOT RUN.

## Addendum, 2027-01-01 (second entry): the hosted duration of the `next-surface` leg, measured

Provenance: `DELEGATED_AGENT_IMPLEMENTATION_2027-01-01`. No reviewer, review date or approval is
recorded here; none was supplied. The entry above withheld the hosted duration and said the run is the
record. It has one now, so it is written here rather than left to be inferred.

- Run `53145416893`, `workflow_dispatch` on `fix/oaif7-browser-release-candidate` at
  `72d3f3f1c9b5890973929502859c1842dd708b3c`, job `next-surface` on `ubuntu-24.04`: **conclusion
  `success`**, job wall **107 s** (13:31:17Z → 13:33:04Z), run **1 min 52 s** including queue and
  teardown. Every one of the twelve substantive steps reported success and the artifact upload ran.
- From the job log, not from a local rehearsal: `npm install` → `added 21 packages in 5s`;
  `npm test` → `# tests 49`, `# pass 49`, `# fail 0`; `npm run build` → `✓ built in 10.58s`;
  `PyPI Playwright: 1.58.0`; and the seven journeys individually —
  accessibility PASS 6s, advanced PASS 9s, environment PASS 9s, genesis PASS 4s,
  native-build PASS 2s, parity PASS 3s, recovery PASS 8s (41 s of journey time).
  So the leg costs under two hosted minutes against its 20-minute ceiling, and the pilot's critical
  path is unaffected by admitting it.
- The dependency inventory step printed
  `EVIDENCE_ONLY dependency inventory {"packages":96,"findings":0,"mechanicalIntegrity":"DECLARATIONS_PRESENT","ownerDecision":"NOT_SUPPLIED","lockSha256":"9da668f191e1165ddd7027a6e77043cd787c11acef9fba8156e2539e98bb80eb"}`.
  `ownerDecision` is still `NOT_SUPPLIED`: this run resolves from the registry because
  `.gitignore:14-21` keeps `next/package-lock.json` untracked, and the `lockSha256` above is the digest
  of the lockfile npm generated **on that runner**, which is a description of one resolution and not an
  admitted dependency surface.
- One defect the first dispatch exposed, recorded because the leg now pins its absence: declaring
  `EVIDENCE: ${{ runner.temp }}/next-surface` in the job `env:` map is not parseable — GitHub returned
  HTTP 422 `Unrecognized named-value: 'runner'` and the push that carried the file logged a failing run
  (`53145049861`) for the unparseable workflow. `runner` is not in the contexts GitHub allows at job
  level; the leg takes the path from `RUNNER_TEMP` inside a step instead.
