# Test and command mapping

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`. Publishes the affected test/command mapping required by issue #466 ("Normalize Python and JavaScript test discovery and naming"). Basis: `9944724da405417140c670660f76036323dab529` (`origin/pre-main` == `origin/main`).

Every mapping below was verified either by executing the exact command locally (2026-12-18, Windows host, Python 3.14.10, Node v26.13.0) or by reading the workflow YAML that runs it; the verification mode is stated per section. Nothing in this document is inferred.

## How tests are invoked

- **Python suites** (`tests/test_*.py`, unittest-based; the repository has no pytest configuration) run either as direct scripts (`python -B tests/test_X.py`) or through `python -m unittest discover -s tests -p test_X.py`. The suites that import modules from `tools/` must run through discovery from the repository root, as the workflow comments in `.github/workflows/standalone-python-regressions.yml` state.
- **JavaScript suites** (`tests/**/*.test.mjs`, node:test-based) run exclusively through `npm test` (`node tools/run-tests.mjs`), which recursively discovers every `*.test.mjs` under `tests/` and executes them in `node --test` batches. The runner's own honesty note states that a green `npm test` does not imply the Python gates passed.
- `Consolidated main verification` (`.github/workflows/main-verification-pilot.yml`, push to `main`) calls every workflow below exactly once; `Foundation checks` (`.github/workflows/verify.yml`, job `verify`) calls `Standalone Python regressions` (job `standalone-regressions`), so the Python gate is reached once through that call chain.

## Python test suites (30) — verified by execution

All 30 commands below were executed locally at this basis with the exact command CI uses (`python3` in CI is `python` on this host). 28 exited 0; 2 were blocked by host prerequisites (stated in the last section). Test counts sum to exactly the 164 tests collected by default discovery (`python -m unittest discover -s tests`).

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

Workflow display names: `standalone-python-regressions.yml` = "Standalone Python regressions"; `verify.yml` = "Foundation checks"; `actual-native-workspace.yml` = "Actual native workspace browser"; `linked-unit-campaign.yml` = "ZARC linked unit campaign"; `measurement-mdf.yml` = "Optional MDF exchange evaluation"; `native-grant.yml` = "Verified ARM QEMU grant"; `runtime-bridge.yml` = "Runtime bridge integration"; `runtime-lockstep.yml` = "Native synchronized runtime candidate"; `paired-native.yml` = "Paired ZARC native host verification"; `upstream-candidate-plan.yml` = "Upstream candidate verification allocation"; `upstream-obligations.yml` = "Upstream verification obligation inventory".

## JavaScript test suites (449) — verified by execution and by runner source

`npm test` discovers all 449 `*.test.mjs` files under `tests/` (including `tests/integration/`) and runs them; `evidence/test-manifest.json` (generated by `tools/de-test-manifest.mjs` with the same discovery rule) records the identical 449-suite count. Invocation in CI:

- `bash tools/ci-gate.sh node_test_suite npm test` — `verify.yml` (job `verify`, "Foundation checks").
- `ZARC_REQUIRE_NEXT_STUDIO_BROWSER=1 npm test` — `lab-browser.yml` (job `browser`, "Studio frontend browser").

**Count drift after the audit basis (2026-12-18).** The 449 figure is the measurement taken at basis `9944724d` and the executed totals in the last section belong to that tree; they are not restated. Discovery at `f00fe2c7` yields 450 `*.test.mjs` suites, and `tests/python-naming-exceptions.test.mjs` (the issue #463 naming gate) makes 451. `evidence/test-manifest.json` is regenerated in that change and reports 451 suites / 2892 statically declared test titles, which is what `tests/de-test-manifest.test.mjs` requires it to equal. `tests/module-usage-importer-scope.test.mjs` (the issue #467 scanner reconciliation) makes 452 / 2897 at `2fa61c9e`, regenerated in the same change.

Sixteen suites additionally have dedicated invocations in specialized workflows (verified by reading the workflow YAML; each of these suites also runs in full under `npm test`, so dedicated runs add scoped evidence, not unique coverage):

| Suite | Dedicated command | Workflow (job) |
|---|---|---|
| `tests/runtime-bridge.test.mjs` | `node --test --test-name-pattern=... tests/runtime-bridge.test.mjs` (three scoped patterns) | `runtime-bridge.yml` (`native-host`, `emulator-vectors`, `native-firmware`) |
| `tests/runtime-host-routing.test.mjs` | `node --test --test-reporter=tap --test-name-pattern=... tests/runtime-host-routing.test.mjs` | `runtime-bridge.yml` (`native-firmware`); `runtime-host-router.yml` (`native-host-router`) |
| `tests/runtime-workspace.test.mjs` | `node --test --test-reporter=tap --test-name-pattern=... tests/runtime-workspace.test.mjs` | `actual-native-workspace.yml` (`native-browser`); `runtime-bridge.yml` (`native-firmware`) |
| `tests/native-grant.test.mjs` | `node --test --test-reporter=tap --test-name-pattern='actual ARM QEMU grant' tests/native-grant.test.mjs` | `native-grant.yml` (`arm-grant`); `runtime-lockstep.yml` (`synchronized-campaign`, pattern `actual synchronized`) |
| `tests/native-development.test.mjs` | `ZARC_REQUIRE_BUILD_CHECKPOINT=1 ... node --test tests/native-development.test.mjs` | `actual-native-workspace.yml` (`native-browser`) |
| `tests/runtime-native-measurement.test.mjs` | `ZARC_RUNTIME_EVIDENCE=... node --test --test-reporter=tap tests/runtime-native-measurement.test.mjs` | `actual-native-measurement.yml` (`native-measurement`) |
| `tests/measurement.test.mjs` | `node --test tests/measurement.test.mjs` | `actual-renode-measurement.yml` (`retained-native`) |
| `tests/integration/agent12-synthetic-exchange.test.mjs` | `node --test --test-reporter=tap tests/integration/agent12-synthetic-exchange.test.mjs` | `agent12-synthetic-integration.yml` (`synthetic-exchange`) |
| `tests/wp09-renderer-frame.test.mjs`, `tests/vehicle-geometry.test.mjs`, `tests/gltf.test.mjs`, `tests/visualization-controls.test.mjs`, `tests/cinematic-visualization.test.mjs`, `tests/automotive-pbr.test.mjs`, `tests/photographic-studio-environment.test.mjs` | `node --test` over the seven files | `automotive-visualization.yml` (`render`) |
| `tests/next-studio.test.mjs` | `ZARC_REQUIRE_NEXT_STUDIO_BROWSER=1 node --test tests/next-studio.test.mjs` | `zarc-browser-cutover.yml` (`verify-cutover`) |

## Browser fixtures and harnesses (not `node:test` suites, not unittest suites)

- `tests/nested-docking-browser-test.py` — `python -B tests/nested-docking-browser-test.py` in `standalone-python-regressions.yml` (`regressions`, UI-040). It is invoked by path on purpose: the hyphenated module name would collect nothing through discovery, as the workflow comment states. Requires the Chromium/Playwright fixture toolchain the workflow installs.
- `tests/assistant-browser-fixture.py` — `python -B tests/assistant-browser-fixture.py` in `standalone-python-regressions.yml` (`regressions`, WP07). Previously recorded here as "discovered but not run / NOT WIRED"; it is now invoked by path for the same reason as the row above, and it reuses the Chromium/Playwright toolchain step already present in that job, so no new install is added. Wiring it exposed a real defect the prose note had hidden: the fixture materialises the assistant modules as blob URLs and rebinds their relative import specifiers, and it never rebound `./i18n.mjs` (added when the interface was internationalised), so `mountAssistant` could not load and the run failed with `Failed to resolve module specifier "./i18n.mjs"` (run `50227800326`, job `regressions`). The fixture now also loads `studio/i18n.mjs` and `studio/i18n-catalogs.mjs`; no assertion changed. The re-run then timed out on `get_by_label("Provider", exact=True)`: a `<select>` nested in its own `<label>` contributes its option text to the label text Playwright compares, so an exact label match cannot resolve a select, and the fixture addressed both selects that way. They are now addressed non-exactly, as `tests/next-studio.test.mjs` already does, with `to_have_count(1)` plus an exact `to_have_value` check so the loosened match stays unambiguous. Run `50229115405` (job `regressions`, tip `04ed4f0c`) then executed the step successfully; the fixture's own output records the residual scope honestly: `Browser corpus: NOT RUN (WebCrypto unavailable in blank document)`, because the blank fixture document is not a secure context — the corpus hashing path is exercised by the native Node suites instead. `docs/wp07-engineering-ai-security-review.md` keeps its narrower claims.
- `tools/browser-smoke.mjs` — `npm run smoke` only (package.json script); no workflow invokes it directly.
- `tools/accessibility-browser.mjs` — `node tools/accessibility-browser.mjs` in `wp06-accessibility.yml` (job `accessibility`).
- `tools/replay-browser-smoke.mjs` — `node tools/replay-browser-smoke.mjs` in `replay-browser.yml` (job `replay-browser`).
- `tools/qa-browser-controls.mjs` — `node tools/qa-browser-controls.mjs` in `lab-browser.yml` (job `browser`).
- Three `.mjs` files under `tests/` are harness/fixture modules, not suites, and are excluded from `npm test` discovery by design (they are not `*.test.mjs`): `tests/native-shell-harness.mjs`, `tests/native-shell-hooks.mjs`, `tests/pkg-update-fixture.mjs`. They are imported by suites (`tests/native-shell-lifecycle.test.mjs`, `tests/pkg-013/014/015-*.test.mjs`).

## Discovery/run consistency findings

- **The ZARC `-t .` hazard does not exist here.** ZARC's Python discovery breaks when `tests/platform` shadows the stdlib `platform` module. Studio has no `tests/platform` directory (measured: `tests/` contains only `fixtures/`, `integration/` and the flat test files), and default discovery from the repository root imports all 30 suites cleanly (164 tests collected; the count equals the exact sum of the 30 individual suite runs, so no suite is hidden from or double-counted by discovery).
- The two legacy non-discoverable names cited by issue #466 (`tests/diagnostic_odx_test.py`, `tests/runtime_bridge_test.py`) were renamed to `tests/test_diagnostic_odx.py` and `tests/test_runtime_bridge.py` on main before this audit; both now appear in default discovery and in the mapping above.
- No Python suite under `tests/` is missing from default discovery, and no suite outside `tests/` is collected by it.
- Python tool self-tests (`python tools/<tool>.py --self-test` for register/tasks/baseline/features/benchmark/manifest_pins/architecture in `verify.yml` at lines 72, 76, 78, 80, 82, 85 and 92; `python tools/task-queue.py --self-test` in `task-queue.yml` at line 26; `python tools/tool_confidence.py`) test the `tools/` packages, not the `tests/` suites, and are not double-counted here. `gate_recorder` is **not** one of these: `verify.yml` line 93 runs `bash tools/ci-gate.sh --self-test`, which exercises the gate script rather than a Python tool, and `tools/ci-gate.sh` line 10 is where that flag is handled. The placeholder is written `<tool>` rather than as a resolvable path deliberately: `tools/documentation_verification.py` checks every documented `python <script>` or `node <script>` reference against the tree and fails its executable-behaviour gate when one does not resolve, so a placeholder written in command form reddens that gate without naming any real defect.

## Local execution results (2026-12-18, this repository state)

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
