# Module graph and dead-code disposition record

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`. Serves issue #467 "Audit Studio module architecture, build tooling and CI consistency" — the module-graph / dead-code disposition checklist leg. The `sdk/` staleness leg of #467 closed at `9944724d`.

Basis: `git ls-files` at `9944724da405417140c670660f76036323dab529` (origin/pre-main == origin/main at audit start). This is an audit record only: nothing was deleted, moved or renamed, and `sdk/` was not touched.

## Method

- Reused the relative-import parsing convention from `tools/de-sdk-package.mjs` (static `import`/`export ... from` plus dynamic `import()`; bare specifiers never resolved). No pre-existing module-graph tool was found: the local branch `wave3/module-usage-inventory` carries **no unique commits** against `origin/pre-main` (empty `git log origin/pre-main..wave3/module-usage-inventory` and empty diff), so the graph was built for this audit with scratch tooling that is not committed; the method above is stated so the result is reproducible.
- Scope: tracked `.mjs` files. `tests/` modules are treated as referencing sides, never as production modules. The `sdk/` mirror (219 `.mjs`) is excluded from the graph because it is a generated shipped mirror of production modules, not independent source.
- Counts: 1099 tracked `.mjs`; **428 production modules**; 452 `.mjs` under `tests/` (449 `*.test.mjs` suites plus 3 harness/fixture modules); 1508 static relative-import edges resolved; 0 unresolved relative specifiers.
- Coverage cross-checks (measured): all 428 production modules are claimed by a layer in `architecture/boundaries.json`; 307 appear in `architecture/reuse-catalog.json` `paths` (the catalog scope statement excludes tooling); the 121 modules outside the catalog are exactly the `tooling`-layer modules (`tools/*.mjs` plus the `demo-comms-*`/`w3-sim-batch`/`w3-interop-fmi` lab tooling modules).
- Cycle check: Tarjan strongly-connected components over the 428-module static import graph found **0 cycles** (no circular production dependencies).

## Dead-code candidates

48+126+5 = **179 candidate modules** have no inbound reference from other production modules:

- 48 with zero static inbound imports at all,
- 126 imported only by test suites,
- 5 imported only by other tooling modules.

Every candidate was then classified against real reference corpora: `package.json` scripts, `.github/workflows/*.yml`, `*.html` pages, non-test source files (spawn/exec/import-string references), `architecture/reuse-catalog.json`, and `sdk/sdk-manifest.json` `publicModules`. Candidates that survive with no consumer, no shipped surface and no recorded catalog decision are marked `OWNER-DECISION-REQUIRED`; none was deleted.

**Correction notice (same day):** the corpus above was incomplete — it omitted `requirements/tasks.json`, the governed task register whose `tests` fields name the exact commands a task's acceptance requires. The classification below has been re-run with the complete corpus; 10 modules moved out of `OWNER-DECISION-REQUIRED` into a new `RETAIN-GOVERNED-TASK-REGISTER` disposition. See "Correction — corpus completeness" below for the full evidence trail. The graph facts (428 production modules, 179 candidates, 48+126+5, 0 cycles) were not affected and are unchanged.

## Dispositions

Summary (post-correction): **57 RETAIN-LIVE**, **51 RETAIN-SHIPPED-SDK**, **13 RETAIN-CATALOG-RECORDED**, **4 RETAIN-TOOLING-EVIDENCED**, **10 RETAIN-GOVERNED-TASK-REGISTER**, **44 OWNER-DECISION-REQUIRED**. Total 57+51+13+4+10+44 = **179** of 179 candidates.

Summary (as originally published, before the corpus correction): 57 RETAIN-LIVE, 51 RETAIN-SHIPPED-SDK, 13 RETAIN-CATALOG-RECORDED, 4 RETAIN-TOOLING-EVIDENCED, 54 OWNER-DECISION-REQUIRED. Total 57+51+13+4+54 = 179. The correction moved 10 modules from OWNER-DECISION-REQUIRED (54 → 44) into the new RETAIN-GOVERNED-TASK-REGISTER category (0 → 10); no other disposition changed. Both summaries sum to 179 because the candidate set is unchanged — only the classification of 10 members was corrected.

### RETAIN-LIVE — invoked by package.json, CI, an HTML page or non-test code

| Module | Live reference(s) |
|---|---|
| `cli/main.mjs` | package.json; .github/workflows/paired-native.yml; contracts/contract-package.mjs, desktop/native-shell.mjs, lab/adas-demo-b.mjs, lab/architecture-model.mjs |
| `cli/project-autosave.mjs` | lab/w3-project-lifecycle.mjs |
| `cli/workspace.mjs` | desktop/native-shell.mjs, lab/w3-debug-dap.mjs, studio/app.mjs, studio/development.mjs |
| `collaboration/collaboration.mjs` | collaboration/collaboration.html; cli/collaboration.mjs, services/collaboration-http.mjs, tools/accessibility-browser.mjs, tools/wp08-collaboration-browser.mjs |
| `desktop/native-shell.mjs` | package.json |
| `diagnostics/lifecycle.mjs` | tools/de-leak-detect.mjs |
| `diagnostics/virtual-ecu.mjs` | lab/hw-linux-vehicle-computer.mjs, lab/timing-stack-analysis.mjs, lab/w3-debug-adapters.mjs, lab/w3-debug-dap.mjs |
| `lab/architecture-viewport.mjs` | studio/demo-cockpit-views.mjs |
| `lab/asset-worker.mjs` | lab/asset-worker-client.mjs, tools/wp09-native-host-benchmark.mjs |
| `lab/comm-a2l.mjs` | lab/calibration-external.mjs, lab/comm-compatibility.mjs |
| `lab/comm-protobuf.mjs` | lab/comm-compatibility.mjs |
| `lab/de-mdf-reader.mjs` | lab/comm-compatibility.mjs |
| `lab/debug-checkpoints.mjs` | diagnostics/lifecycle.mjs |
| `lab/interrupt-visualization.mjs` | diagnostics/view.mjs |
| `lab/release-record.mjs` | tools/known_limitations.py |
| `lab/scenario-batch.mjs` | tools/scenario-tool.mjs |
| `lab/scenario-opendrive.mjs` | tools/scenario-tool.mjs |
| `lab/scenario-openscenario.mjs` | tools/scenario-tool.mjs |
| `lab/w3-sim-execution.mjs` | services/sim-loopback-transport.mjs |
| `lab/w3-swa-model.mjs` | services/runtime-session-manager.mjs, services/runtime-typed-communication.mjs |
| `services/oaif-deep-consumer.mjs` | tools/oaif-model-map.mjs |
| `studio/app.mjs` | .github/workflows/lab-browser.yml, .github/workflows/replay-browser.yml; index.html; lab/accessibility-model.mjs, lab/viewport-cameras.mjs, studio/demo-cockpit-views.mjs, studio/demo-shell.mjs |
| `studio/collaboration-launch.mjs` | index.html |
| `studio/oaif-review-panel.mjs` | index.html; tools/browser-smoke.mjs |
| `studio/scenario-worker.mjs` | studio/app.mjs, studio/engineering.mjs, tools/browser-smoke.mjs |
| `studio/w4-render-surfaces.mjs` | studio/demo-cockpit-views.mjs |
| `tools/accessibility-browser.mjs` | .github/workflows/wp06-accessibility.yml |
| `tools/artifact-signing.mjs` | tools/release-candidate-signing.mjs |
| `tools/browser-smoke.mjs` | package.json; .github/workflows/replay-browser.yml; tools/de-startup-benchmark.mjs, tools/demo-shell-server.mjs, tools/qa-browser-controls.mjs, tools/w3-test-harness.mjs |
| `tools/de-project-load-benchmark.mjs` | tools/startup-budgets.mjs |
| `tools/de-startup-benchmark.mjs` | tools/startup-budgets.mjs |
| `tools/de-test-manifest.mjs` | lab/w3-ux-cockpit.mjs, studio/app.mjs, studio/w3-ux-cockpit.mjs |
| `tools/demo-c-campaign.mjs` | tools/demo-c-live.mjs, tools/oaif-model-map.mjs |
| `tools/demo-shell-server.mjs` | lab/demo-environment-core.mjs |
| `tools/graphics-dependency.mjs` | .github/workflows/automotive-visualization.yml, .github/workflows/lab-browser.yml, .github/workflows/verify.yml; lab/physics-kernel.mjs, studio/app.mjs |
| `tools/host-support-matrix.mjs` | public-site/index.html |
| `tools/internal-assessment.mjs` | tools/assessment-ledger.mjs |
| `tools/make-asset.mjs` | package.json; .github/workflows/lab-browser.yml |
| `tools/make-reference-assets.mjs` | .github/workflows/automotive-visualization.yml |
| `tools/measurement-review.mjs` | tools/artifact-signing.mjs, tools/evidence-package-sign.mjs, tools/release-candidate-signing.mjs, tools/safety-approval.mjs |
| `tools/native-release.mjs` | tools/known_limitations.py |
| `tools/project-migration.mjs` | lab/w3-project-lifecycle.mjs |
| `tools/qa-browser-controls.mjs` | .github/workflows/lab-browser.yml |
| `tools/qa-control-snapshot-fixture.mjs` | .github/workflows/lab-browser.yml |
| `tools/qa-control-snapshot.mjs` | tools/browser-smoke.mjs, tools/qa-control-snapshot-fixture.mjs |
| `tools/reference-performance.mjs` | .github/workflows/verify.yml; public-site/index.html |
| `tools/replay-browser-smoke.mjs` | .github/workflows/replay-browser.yml |
| `tools/safety-project.mjs` | studio/engineering.mjs, tools/browser-smoke.mjs, tools/safety-review-record.mjs, tools/safety-validation-plan.mjs |
| `tools/simulation-headless.mjs` | lab/w3-sim-batch.mjs, tools/demo-b-headless.mjs |
| `tools/visualization-qualification.mjs` | .github/workflows/automotive-visualization.yml |
| `tools/w3-analysis-worker.mjs` | tools/w3-perf-benchmarks.mjs |
| `tools/w3-dap-server.mjs` | lab/w3-debug-dap.mjs |
| `tools/w3-debug-tools.mjs` | lab/w3-debug-adapters.mjs |
| `tools/w3-delivery-platform-support.mjs` | package.json; tools/known_limitations.py |
| `tools/w3-delivery-sbom.mjs` | package.json |
| `tools/w3-demo-a.mjs` | tools/demo-environment.mjs |
| `tools/wp09-native-host-benchmark.mjs` | tools/de-startup-benchmark.mjs |

### RETAIN-SHIPPED-SDK — shipped public SDK surface (`sdk/sdk-manifest.json` `publicModules`)

These modules have no in-repo runtime consumer beyond tests, but they are declared public modules of the shipped SDK; consumers live outside this repository. Removing any of them would break the shipped public surface.

- `lab/accessibility-model.mjs`
- `lab/architecture-control-flow.mjs`
- `lab/architecture-sequence.mjs`
- `lab/asam-osi.mjs`
- `lab/asam-xil.mjs`
- `lab/calibration-external.mjs`
- `lab/calibration-simulation.mjs`
- `lab/cdf-profile.mjs`
- `lab/comm-dds.mjs`
- `lab/comm-flexray.mjs`
- `lab/comm-isotp.mjs`
- `lab/comm-j1939.mjs`
- `lab/core-dump.mjs`
- `lab/crash-analysis.mjs`
- `lab/de-scene-binary.mjs`
- `lab/de-usda-reader.mjs`
- `lab/fibex-profile.mjs`
- `lab/hw-device-discovery.mjs`
- `lab/hw-linux-vehicle-computer.mjs`
- `lab/hw-physical-authorization.mjs`
- `lab/hw-safe-state.mjs`
- `lab/hw-serial-console.mjs`
- `lab/hw-target-adapters.mjs`
- `lab/hw-target-recovery.mjs`
- `lab/interaction-budget.mjs`
- `lab/safety-case.mjs`
- `lab/safety-mechanisms.mjs`
- `lab/safety-reference-cases.mjs`
- `lab/safety-sotif.mjs`
- `lab/security-store.mjs`
- `lab/sensor-tracker.mjs`
- `lab/signal-views.mjs`
- `lab/source-folding.mjs`
- `lab/source-history.mjs`
- `lab/standards-inventory.mjs`
- `lab/tco-model.mjs`
- `lab/thread-visualization.mjs`
- `lab/timing-stack-analysis.mjs`
- `lab/topology-workspace.mjs`
- `lab/w2-render-fog.mjs`
- `lab/w2-render-material-families.mjs`
- `lab/w3-ai-scenario.mjs`
- `lab/w3-camera-cinematic-systems.mjs`
- `lab/w3-debug-disassembly.mjs`
- `lab/w3-debug-target-limits.mjs`
- `lab/w3-ee-architectures.mjs`
- `lab/w3-interop-models.mjs`
- `lab/w3-project-lifecycle.mjs`
- `lab/w3-security-gate.mjs`
- `lab/wcet-estimation.mjs`
- `requirements/upstream-applicability.mjs`

### RETAIN-CATALOG-RECORDED — recorded decision in `architecture/reuse-catalog.json`

The reuse catalog records an explicit reuse/adapter decision for each of these modules. Removal would contradict a recorded catalog decision and, per issue #467's own rule, requires proven consumer parity; no such removal is proposed here.

| Module | Catalog component (decision) |
|---|---|
| `cli/project-artifacts.mjs` | project-artifacts-cli (adapter) |
| `cli/project-git-status.mjs` | project-git-status (adapter) |
| `cli/project-paths.mjs` | project-paths-cli (adapter) |
| `cli/project-watch.mjs` | project-watch (adapter) |
| `lab/package-discovery.mjs` | package-discovery (reuse) |
| `services/ecu-update-provider.mjs` | ecu-update-provider-service (reuse) |
| `services/fleet-management-surface.mjs` | virtual-fleet-management-surface (reuse) |
| `services/oaif-compatibility.mjs` | oaif-draft-integration-services (adapter) |
| `services/ota-deployment-surface.mjs` | virtual-ota-deployment-surface (reuse) |
| `services/sim-loopback-transport.mjs` | sim-loopback-network-transport (reuse) |
| `services/sso-identity-provider.mjs` | loopback-sso-identity-provider (reuse) |
| `studio/demo-cockpit-views.mjs` | demo-cockpit-views (reuse) |
| `studio/scenario-editor.mjs` | studio-current (reuse) |

### RETAIN-TOOLING-EVIDENCED — audit/regeneration tooling with retained artifacts

| Module | Basis |
|---|---|
| `tools/de-issue-register.mjs` | Generated `docs/governance/audit-snapshots/issue-register-2026-12-16.json` is retained in-repo. |
| `tools/de-repo-register.mjs` | Generated `docs/governance/audit-snapshots/repo-register-2026-12-16.json` is retained in-repo. |
| `tools/de-sdk-package.mjs` | Regenerates the shipped `sdk/` mirror; `sdk/sdk-manifest.json` is the shipped artifact it builds (SDK regen chain evidence at main `9944724d`). Test-side consumer: `tests/de-sdk-surface.test.mjs:25` invokes it via `spawnSync(process.execPath, [..., 'tools', 'de-sdk-package.mjs', '--out', dir])` (citation added by the corpus correction; disposition unchanged). |
| `tools/de-source-census.mjs` | Generated `docs/governance/audit-snapshots/source-census-2026-12-16.json` is retained in-repo. |

### RETAIN-GOVERNED-TASK-REGISTER — named as required verification commands in `requirements/tasks.json`

Added by the corpus correction. These modules are named in the `tests` field of governed tasks in `requirements/tasks.json` (the register that `tools/tasks.py` renders into `docs/studio-progress.md`). All ten backing tasks carry `"status": "IMPLEMENTED"`. These are not dead-code candidates: retiring any of them would break a recorded, governed acceptance obligation, and each also has a retained run-evidence artifact under `evidence/tasks/`.

| Module | Governing task(s) | Task status | Required command(s) (abridged) | Task requirements / features | Run evidence | Importing test suite |
|---|---|---|---|---|---|---|
| `tools/container-distribution.mjs` | PKG-019 | IMPLEMENTED | `node tools/container-distribution.mjs build` | STU-PERF-003 / STU-FEAT-009 | `evidence/tasks/pkg-019.txt` | `tests/pkg-019-container-distribution.test.mjs` |
| `tools/deadlock-experiment.mjs` | PER-026 | IMPLEMENTED | `node tools/deadlock-experiment.mjs` | STU-PERF-002 | `evidence/tasks/per-026.txt` | `tests/deadlock-experiment.test.mjs` |
| `tools/distribution-obligations.mjs` | LIC-016 | IMPLEMENTED | `node tools/distribution-obligations.mjs --write` / `--check` | STU-PERF-003 / STU-FEAT-009 | `evidence/tasks/lic-016.txt` | `tests/distribution-obligations.test.mjs` |
| `tools/large-dataset-benchmark.mjs` | DAT-020 | IMPLEMENTED | `node tools/large-dataset-benchmark.mjs --signals 48 --samples 40000 --seed 1 --rate-hz 100` | STU-PERF-001 | `evidence/tasks/dat-020.txt` | `tests/large-dataset.test.mjs` |
| `tools/licence-compatibility.mjs` | LIC-003 | IMPLEMENTED | `node tools/licence-compatibility.mjs --write` / `--check` | STU-PERF-003 / STU-FEAT-009 | `evidence/tasks/lic-003.txt` | `tests/licence-compatibility.test.mjs` |
| `tools/licence-review.mjs` | QA-008 | IMPLEMENTED | `node tools/licence-review.mjs --write` / `--check` | — | `evidence/tasks/qa-008.txt` | `tests/licence-review.test.mjs` |
| `tools/release-sign-gate.mjs` | CI-026 | IMPLEMENTED | `node tools/release-sign-gate.mjs --self-check` | STU-GOV-005 / STU-FEAT-029 | `evidence/tasks/ci-026.txt` | `tests/ci-026-release-sign-gate.test.mjs` (imports it at line 16) |
| `tools/scenario-tool.mjs` | SIM-023, SIM-036 | IMPLEMENTED | `node tools/scenario-tool.mjs sweep ...` / `batch+compare ...` | — | `evidence/tasks/sim-023.txt`, `evidence/tasks/sim-036.txt` (+4 more) | none by import; invoked as a CLI by the recorded commands |
| `tools/self-host-deploy.mjs` | PKG-020 | IMPLEMENTED | `node tools/self-host-deploy.mjs deploy` / `verify` | — | `evidence/tasks/pkg-020.txt` | `tests/pkg-020-self-host-deploy.test.mjs` |
| `tools/startup-budgets.mjs` | PER-003 | IMPLEMENTED | `node tools/startup-budgets.mjs` | STU-PERF-001 | `evidence/tasks/per-003.txt` | `tests/startup-budgets.test.mjs` |

Two further `requirements/tasks.json` hits — `tools/browser-smoke.mjs` (PRJ-001/002/004) and `tools/internal-assessment.mjs` (QA-033) — were already `RETAIN-LIVE`; the register corroborates their existing disposition and changed nothing.

### OWNER-DECISION-REQUIRED

These 44 modules (post-correction; originally listed as 54) have no consumer, no shipped surface, no recorded catalog decision and no governed-register command. Each is referenced only by test suite(s), documentation and/or historical run-evidence artifacts. Whether to retire, wire into CI, or retain as manual tooling is an owner decision; this audit does not decide it and deletes nothing. The 10 modules moved out to `RETAIN-GOVERNED-TASK-REGISTER` are listed in the table above and are **not** owner-decision items.

| Module | Current references | Question for the owner |
|---|---|---|
| `lab/w3-sim-batch.mjs` | 1 test suite(s), 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/assessment-ledger.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/build-log-navigation.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/comm-reference-run.mjs` | 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-leak-detect.mjs` | 1 test suite(s), 6 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-scenario-budget-benchmark.mjs` | 1 test suite(s), 6 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-soak-benchmark.mjs` | 7 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-trace-source-links.mjs` | 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/demo-b-headless.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/demo-environment.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/e05-architecture-campaign.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/environment-campaign.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/evidence-package-sign.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/evidence-package-verify.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/inspect-oaif-review.mjs` | 7 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/make-twin-examples.mjs` | 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/oaif-conformance-hook.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/oaif-consume.mjs` | 1 test suite(s), 8 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/oaif-model-map.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/observation-handoff.mjs` | 1 test suite(s), 1 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/project-sharing-package.mjs` | 2 test suite(s), 11 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/qa-release-gate.mjs` | 1 test suite(s), 24 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/r3b-demo-browser-verification.mjs` | 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/safety-approval.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/safety-review-record.mjs` | 1 test suite(s), 10 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/safety-validation-plan.mjs` | 1 test suite(s), 10 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/twin-campaign.mjs` | 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/update-management.mjs` | 7 test suite(s), 8 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/w3-assets-pipeline.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/w3-evidence-collect.mjs` | 1 test suite(s), 15 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/w3-lsp-client.mjs` | 1 test suite(s), 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/w3-test-harness.mjs` | 1 test suite(s), 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp08-collaboration-browser.mjs` | 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-asset-worker-browser.mjs` | 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-browser-benchmark.mjs` | 9 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-measurement-benchmark.mjs` | 8 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-native-provider-benchmark.mjs` | 1 test suite(s), 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-overlay-benchmark.mjs` | 6 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-plot-benchmark.mjs` | 6 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-retained-window-benchmark.mjs` | 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-twin-search-benchmark.mjs` | 7 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-virtual-browser.mjs` | 7 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/wp09-windowed-browser.mjs` | 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/xrepo-sdk-bindings.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |

## The `sdk/lab/` 185-vs-208 question — measured answer

**The difference is expected by design, not a gap.** Measured at this basis:

- `lab/` holds 208 tracked files: 203 `.mjs` modules plus 5 non-module files (`lab/README.md`, `lab/assets/README.md`, `lab/assets/studio_small_03.manifest.json`, `lab/assets/studio_small_03_1k.hdr`, `lab/simulation/README.md`). The SDK mirrors modules only; it ships none of the 5 non-module files.
- `sdk/lab/` holds 185 `.mjs`. The 18-module difference is exactly the `lab/` modules that belong to the `view` (7: `architecture-viewport`, `asset-worker`, `asset-worker-client`, `demo-diagnostics-view`, `electronic-assembly`, `instruments`, `renderer`), `tooling` (9: the 7 `demo-comms-*`, `w3-interop-fmi`, `w3-sim-batch`) and `services` (2: `package-discovery`, `demo-runtime-interop`) layers of `architecture/boundaries.json`.
- `tools/de-sdk-package.mjs` seeds the SDK from the `core`, `contracts` and `domain` layers plus `cli/main.mjs`, then adds the transitive relative-import closure. View-layer browser modules, tooling demo servers and service-layer modules are not seeds and are not pulled in by the closure, so their absence from `sdk/lab/` is the designed content of a curated shipped mirror. Every `domain`-layer `lab/` module is present in `sdk/lab/` (verified: none of the 18 missing files is domain-layer).

## Correction — corpus completeness (2026-12-18)

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`. This section records a correction to the dispositions above, made the same day the record was published. Nothing here rewrites the original findings silently: the original summary is preserved in the "Dispositions" section, and every change is itemized below.

### The defect

The original classification corpus omitted `requirements/tasks.json` — the governed task register (1207 tasks) whose `tests` fields name the exact commands a task's acceptance requires and which `tools/tasks.py` renders into `docs/studio-progress.md`. Because that corpus was incomplete, the `OWNER-DECISION-REQUIRED` classification over-reached: **10 of the 54** listed modules are named as required verification commands of `"status": "IMPLEMENTED"` governed tasks. Retiring any of them would break a recorded, governed acceptance obligation, so they are not dead-code candidates.

### What was added to the corpus, and what else was checked

- **Added:** `requirements/tasks.json`, scanned across all string fields (`tests`, `evidence`, `acceptance`, `expected_evidence`, `description`, `blocker`) with exact module-path matching against all 179 candidates. Result: 10 disposition changes (table below) plus 2 corroborations of existing `RETAIN-LIVE` dispositions (`tools/browser-smoke.mjs`, `tools/internal-assessment.mjs`).
- **Other `requirements/*.json` registers** (register, features, evidence, benchmark, trace, upstream-*, authority, standards-applicability): no disposition changes. `requirements/mission-inventory.json` (a controlled copy of the mission directive) mentions 21 of the remaining 44 owner-decision modules, but only as descriptive evidence text — it records no required verification commands, so those mentions stay at documentation level. `features.json`, `trace.json` and `standards-applicability.json` name only modules already classified RETAIN-LIVE / RETAIN-SHIPPED-SDK / RETAIN-CATALOG-RECORDED.
- **`evidence/tasks/*.txt`:** retained run artifacts. Every one of the 10 re-classified modules has one, corroborating that it was actually executed under its governing task. Evidence is a historical record, not an invocation path — recorded as corroboration, never counted as a consumer.
- **`contracts/zarc-interfaces/coverage-manifest.json`:** names only `tools/reference-performance.mjs`, already RETAIN-LIVE.
- **`architecture/boundaries.json`:** claims a layer for all 428 production modules — scope assignment, not consumption; not counted as a reference.
- **`manifest.json`:** a `HISTORICAL_SNAPSHOT` bound to `source_commit a37c20c57446fa177de152713be2302915f6259a`; its path references are historical. Not counted, not regenerated.
- **`docs/maturity-ladder.json`:** digest-pins `sdk/sdk-manifest.json` and the requirements registers; it names no candidate module.
- **Prior-campaign hazards checked and found inapplicable in this repo:** there is no `.github/scripts` discovery directory; there is no `CMakeLists.txt` or CMake `foreach` rule anywhere; `tools/run-tests.mjs` discovers suites by directory scan of `*.test.mjs` and contains no tool-module references, so there is no `-m` entry-point indirection to resolve; and no `--collect-only`-style "listed but not run" conflation exists in the invocation chain. No further executable-path corpus gap was found beyond `requirements/tasks.json`.
- **Original-corpus re-verification:** re-running the original six corpus sources against all 179 candidates found no other misclassification — apart from self-references, no remaining owner-decision module is referenced by the original corpus, and none of the 44 appears in `sdk/sdk-manifest.json` `publicModules` or in `architecture/reuse-catalog.json` `paths`.

### Modules whose disposition changed (10)

Moved from `OWNER-DECISION-REQUIRED` to `RETAIN-GOVERNED-TASK-REGISTER`: `tools/container-distribution.mjs` (PKG-019), `tools/deadlock-experiment.mjs` (PER-026), `tools/distribution-obligations.mjs` (LIC-016), `tools/large-dataset-benchmark.mjs` (DAT-020), `tools/licence-compatibility.mjs` (LIC-003), `tools/licence-review.mjs` (QA-008), `tools/release-sign-gate.mjs` (CI-026), `tools/scenario-tool.mjs` (SIM-023, SIM-036), `tools/self-host-deploy.mjs` (PKG-020), `tools/startup-budgets.mjs` (PER-003). Evidence per module: the governing-task table in the RETAIN-GOVERNED-TASK-REGISTER section.

**Worked example — `tools/release-sign-gate.mjs`.** Before: `OWNER-DECISION-REQUIRED` ("Retire, wire into a CI/evidence workflow, or retain as documented manual tooling?"). After: `RETAIN-GOVERNED-TASK-REGISTER`. Consumer proof: task CI-026 (`"status": "IMPLEMENTED"`, requirement STU-GOV-005, feature STU-FEAT-029) lists `node tools/release-sign-gate.mjs --self-check` in its `tests`; `tests/ci-026-release-sign-gate.test.mjs:16` imports `runSigningGate`/`selfCheck` from it; `evidence/tasks/ci-026.txt` retains the recorded run. Equivalent for `tools/licence-review.mjs` under QA-008 (`--write` / `--check`, plus `node --test tests/licence-review.test.mjs`).

### Parse clarification — the "54 vs 56" and `tools/de-sdk-package.mjs`

A naive grep of the `OWNER-DECISION-REQUIRED` section counts **56** module paths, because two — `cli/main.mjs` and `tools/de-sdk-package.mjs` — appear in the explanatory body of the `sdk/lab/` 185-vs-208 subsection that follows that heading, not in its table. The table itself has always had **54** rows, and the original summary arithmetic (57+51+13+4+54 = 179) was internally consistent. In particular, `tools/de-sdk-package.mjs` was never an owner-decision item: it has been `RETAIN-TOOLING-EVIDENCED` since publication (it is the SDK generator), and its `RETAIN-TOOLING-EVIDENCED` row now additionally cites its test-side consumer `tests/de-sdk-surface.test.mjs:25` (`spawnSync`) so the entry cannot be misread as a dead-code candidate.

### What did not change

The graph facts and counts (428 production modules; 179 candidates; 48+126+5; 0 cycles); the 57 RETAIN-LIVE, 51 RETAIN-SHIPPED-SDK, 13 RETAIN-CATALOG-RECORDED and 4 RETAIN-TOOLING-EVIDENCED dispositions; the `sdk/lab/` 185-vs-208 measured answer; and the rule that nothing is deleted. No module was retired, no file removed, `sdk/` untouched, and the historical `manifest.json` untouched. Reviewer / approver / review_date: NOT RUN — unchanged.

## Boundaries of this record

- Python (`tools/*.py`, `tests/*.py`) is outside the module catalog scope per `architecture/reuse-catalog.json` ("Python, HTML and CSS are outside this catalog"); no Python dead-code disposition is claimed here. Python test-to-command mapping is recorded separately for issue #466 in `docs/test-command-mapping.md`.
- The graph counts static ES-module import edges only. Spawn/exec string references and HTML script tags were checked for the candidate set (they drove the RETAIN-LIVE classification) but are not exhaustive graph edges for the full 428 modules.
- Reviewer / approver / review_date: NOT RUN. This record carries no review disposition; independent review remains outstanding.

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`.

## Update — 2026-12-18 (later): the scratch graph tooling is now committed

The Method note above was accurate at its revision: the module graph for this audit was built with
scratch tooling on `wave3/module-usage-inventory`, which then carried no unique commits and left the
tool uncommitted. That tooling is now tracked as **`tools/module-usage.mjs`**, so the counts in this
record are reproducible by executing the same code rather than by re-deriving the method from prose:

```sh
node tools/module-usage.mjs --out build/module-usage.json
```

`--repo-root` overrides the checkout for worktree use. The scanner walks tracked `.mjs` modules under
`lab/`, `services/` and `cli/`, records which modules import each one by a static relative specifier,
and adds non-import references from `package.json` and `.github/workflows/*.yml` — the same edge model
described above, including the `sdk/` mirror exclusion. Landing the tool changes no finding,
classification or disposition in this record.

## Addendum — 2026-12-19: one module added after this record's revision

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-19`. This adds no finding to the audit above and changes
no disposition in it: the graph facts (428 production modules, 179 candidates, 48+126+5, 0 cycles) were
measured at `9944724da405417140c670660f76036323dab529` and stay as published. It records one module that
this record did not cover, because it did not exist at the audited revision.

| Module | Scanner class | Consumer evidence | Disposition |
|---|---|---|---|
| `tools/oaif-200-rule.mjs` | `test-only` when placed where the scanner looks; **not enumerated** at the shipped `tools/` path | imported by `tests/zarc-oaif-200-vectors.test.mjs`, which executes the shared OAIF 2.0.0 vector set against it | RETAIN-TEST-GATED — a rule implementation whose only consumer is the suite that proves it; it is not wired into the application surface and makes no adoption claim |

The scanner's scope is `SCAN_DIRS = ['lab', 'services', 'cli']` (`tools/module-usage.mjs:32`), so it
never enumerates anything under `tools/`. That governs what the two measurements below can and cannot
support, and both were taken on this branch:

- **While authored at `services/oaif-200-rule.mjs`** (before the relocation below): 233 scanned modules,
  77 without non-test importers, and the module classified `test-only`. It was the only flagged module
  this record did not name. This state was never committed, so it cannot be reproduced from any tracked
  revision; the `test-only` classification is carried here as the finding for the placement where the
  census applies.
- **At the shipped `tools/oaif-200-rule.mjs` path**: 232 scanned modules, classes
  `{"imported":156,"referenced-not-imported":1,"test-only":72,"no-known-consumer":3}`, 76 without non-test
  importers, and the module appears nowhere in the report (`build/mu-verify.json`, 0 matches for
  `oaif-200-rule`).

Moving the file out of the scanned tree reduces the census by exactly the one module the two figures
differ by, and it is **not** evidence that the module gained a non-test consumer or stopped being
test-gated. The disposition above is therefore asserted from the import graph, not from the scanner row:
the only importer of this module anywhere in the tracked tree is its own suite. The module implements
`specification/core.md:24` and `:26` from the frozen 2.0.0 candidate revision and
holds no upstream bytes; it deliberately does **not** replace the eight pre-existing code-unit
canonicalisers listed in its header, because several of those feed digests pinned elsewhere and
consolidating them is an owner decision that is **still outstanding**. That residual is named by
`tests/zarc-oaif-200-vectors.test.mjs` so it cannot be silently widened or silently closed.

### Layer placement — first drafted as a service, then relocated

The module was authored at `services/oaif-200-rule.mjs`, and that placement broke this record's
invariants. Both were measured before and after the change, so the reason for the relocation is on the
record rather than implied by the final path:

- `python tools/architecture.py check` failed with `services/oaif-200-rule.mjs belongs to no layer`,
  because the `services` layer enumerates 21 explicit paths and has no wildcard, unlike
  `core/*.mjs`, `studio/*.mjs`, `tools/*.mjs`, `diagnostics/*.mjs`, `tests/*.mjs`,
  `collaboration/*.mjs` and `contracts/*.mjs`.
- `python tools/reuse_catalog.py` failed with `invalid architecture` from the same cause, and all 19
  `services/*.mjs` files tracked at the time appear in `architecture/reuse-catalog.json` `paths` while
  none of the 115 `tools/*.mjs` files do — so a service needs a catalog component and a tooling module
  is exempt by the rule this record already states.

Admitting it as a service meant editing `architecture/boundaries.json`, which `AGENTS.md` marks a
sensitive supply-path surface requiring an OWNER approval record that a `DELEGATED_AGENT` record does
not satisfy. Rather than have an agent write an owner decision it does not hold, the module was moved to
the wildcard-covered tooling layer, which needs no manifest or catalog edit at all. `contracts/` was the
other wildcard-covered candidate and was rejected on the same grounds: it is a `SENSITIVE_PREFIXES`
entry in `tools/dependency-change-gate.mjs`, so a new file there is owner-gated by location alone.

Tooling is also the honest description of what the module is: a verification-side reference
implementation of two upstream clauses whose only consumer is the suite that proves it, not an
application service. The `test` layer's `may_import` already names `tooling`, which is why the import
needed no manifest change, and the module imports only the Node built-ins `node:crypto` and
`node:buffer`, which the tooling layer admits.

Measured after the relocation: `python tools/architecture.py check` → `14 layers, 898 classified files,
1521 edges; publication consistent`; `python tools/reuse_catalog.py` →
`{"classified_modules": 307, "components": 137}` with no missing-path refusal; and
`docs/architecture-boundaries.md` was republished by `python tools/architecture.py --generate`, which
adds `tools/oaif-200-rule.mjs` imports: none and the consumer's import edge.

What remains an owner decision is unchanged by the relocation: the eight code-unit canonicalisers
enumerated in the module header still disagree with `core.md:26` at the code-point/code-unit boundary,
and consolidating them is separately scoped. `tests/zarc-oaif-200-vectors.test.mjs` asserts that none of
those eight sites imports the new module, so the residual cannot be closed silently or widened without
a test noticing.

Limits of this addendum: it records a static-scan classification, not a runtime reachability proof; a
test-only module is not a shipped or adopted capability. One consequence of the relocation belongs in the
limits rather than in the finding: at `tools/`, no scanner covers this module, so this record — not
`build/module-usage.json` — is where its dead-code status is stated, and the row must be re-measured if
`SCAN_DIRS` ever admits `tools/`. Reviewer / approver / review_date: NOT RUN.

## Correction — 2026-12-19 (append-only; the finding above stands as written on 2026-12-18)

The residual this record closed as an outstanding owner decision — the code-unit canonicalisers — has
since been **authorized and migrated**. This section records what changed and what was wrong in the
2026-12-18 text; the paragraphs above are left as they were written, including the now-superseded
counts.

- Superseded: "the eight code-unit canonicalisers enumerated in the module header". Measured
  inventory at `78ff41f2` is **fourteen member-ordering sites in thirteen files**; the eight were a
  subset, and two of the additional sites (`lab/hw-board-registry.mjs`,
  `lab/w3-camera-cinematic-systems.mjs`, `lab/w3-devws-codegen.mjs`, `runtime/bridge.mjs`,
  `tools/safety-approval.mjs`) were named in no list at all. The count is
  `docs/governance/oaif-200-canonical-order-2026-12-19.md`.
- Superseded: "several of them feed digests that are pinned elsewhere", implying a pin re-derivation
  was required. Measured: a recursive sweep of every tracked `.json` document and `.jsonl` line found
  **zero** objects whose key set separates code-unit from code-point order, so no Studio pinned digest
  moves. The only tracked document where the two orders differ is the authored `C-02` negative control
  in `tests/fixtures/oaif-200/vectors.json`, which is the divergence's proof, not a consumer of it.
- Superseded: "`tests/zarc-oaif-200-vectors.test.mjs` asserts that none of those eight sites imports the
  new module, so the residual cannot be closed silently or widened without a test noticing." That leg
  asserted the residual stayed **open**. It now asserts the opposite shape: thirteen migrated sites each
  import `core/canonical-order.mjs` and use it, one site remains exempt by name, and a guard sweep in
  `tests/oaif200-canonical-order.test.mjs` refuses any future code-unit member ordering outside that
  exemption.
- Unchanged by the migration: `tools/oaif-200-rule.mjs` remains deliberately independent of the shared
  comparator, for the reason this record already gives — the vector suite's value is that a published
  digest is reproduced by an implementation written separately from the production path. Its header
  prose pointed at the pre-migration estate; it now names the migrated state and this record.
- Unchanged: nothing here is a human review. Reviewer / approver / review_date: NOT RUN.

## Re-measurement at `ef34ae7038cf94b90a0a14a7d9e972a916f5d248` — 2026-12-19 (DELEGATED_AGENT_REMEDIATION_2026-12-19)

The audit above was run with uncommitted scratch tooling at basis `9944724d`. This appendix re-measures with the committed, report-only tool `tools/module-usage.mjs` (issue #467) and changes no disposition. Nothing here is a human review.

- Command: `node tools/module-usage.mjs --out <path>` at revision `ef34ae7038cf94b90a0a14a7d9e972a916f5d248`. To re-measure, pipe `git rev-parse HEAD` into the note; do not transcribe revision ids.
- Scope difference (honest): the committed tool statically scans `lab/`, `services/` and `cli/` only — 232 modules — and does not reproduce the original 428 production-module corpus. Its counts are not comparable one-to-one and supersede nothing above.
- Counts at that revision: 156 `imported`, 1 `referenced-not-imported` (`cli/main.mjs`, the CLI entry point), 72 `test-only`, 3 `no-known-consumer`; 76 modules without non-test importers.
- The 3 `no-known-consumer` flags are not evidence of dead modules. Each has a measured consumer outside the tool's static scope (the tool's own honesty limits exclude runtime-built specifiers):
  - `lab/asset-worker.mjs` is spawned by `lab/asset-worker-client.mjs` via `new Worker(new URL('./asset-worker.mjs', import.meta.url), {type:'module'})`.
  - `lab/architecture-viewport.mjs` is named in the runtime-built specifier array in `desktop/main.mjs` (`'/lab/'+n+'.mjs'` mapping).
  - `cli/workspace.mjs` is a self-executing CLI entry (its final lines run `runWorkspace` when invoked directly), documented by the `cliWorkspaceHelp` usage strings in `studio/i18n-catalogs.mjs`, and spawned as a subprocess by `tests/storage.test.mjs`. None of these is a static import, so the flag is correct for the tool's scope while the module is live.
- Measured drift note: the live-reference row for `cli/workspace.mjs` in the table above names `desktop/native-shell.mjs`, `lab/w3-debug-dap.mjs`, `studio/app.mjs` and `studio/development.mjs`. At this revision none of the four statically imports it (recursive grep measured); those files now import other `*-workspace.mjs` modules. The row is left as written — this appendix records the current-revision measurement only.
- Nothing was deleted, moved or renamed. The 44 `OWNER-DECISION-REQUIRED` dispositions stand as owner decisions; deleting any module would touch `architecture/boundaries.json`, a `SENSITIVE_EXACT` path in `tools/dependency-change-gate.mjs`, whose authority model no delegated record can satisfy.
- Reviewer / approver / review_date: NOT RUN.

## Addendum — 2026-12-21: `studio/scenario-editor.mjs` moved from no-consumer to LIVE (DELEGATED_AGENT_VSIM_WIRING_2026-12-21)

This appendix changes one module's reachability and nothing else. The dispositions above are left as
written, including the `RETAIN-CATALOG-RECORDED` row that places `studio/scenario-editor.mjs` under a
recorded `reuse` decision; that decision stands and is the reason this change wired the module rather
than deleting it. Nothing here is a human review.

- What changed: a new composition surface `studio/virtual-simulation.mjs` imports
  `createScenarioEditorPanel` from `studio/scenario-editor.mjs`, and is itself imported by
  `studio/app.mjs`. The module's own header recorded, at revision `04b27c34`, that it was DEAD with "no
  consumer at all", absent from the `desktop/main.mjs` studio allowlist, and that the orchestrator
  integration pass "was never performed". Every part of that was accurate at that revision; the wiring
  pass named there is the change that moved it.
- Measured now: exactly one production importer (`studio/virtual-simulation.mjs`), and the module is on
  the desktop static-asset allowlist alongside `virtual-simulation`. Re-derive with
  `node --test tests/desktop-static-allowlist.test.mjs tests/surface-honesty.test.mjs`; do not transcribe
  the importer count into a durable record without re-running it.
- `tests/surface-honesty.test.mjs` was strengthened, not relaxed. Its dead-module ratchet previously
  asserted `importersOf('studio/scenario-editor.mjs')` was empty; that leg is now a separate test
  asserting the importer is present, is exactly one, is named in the module header, and that the header
  still carries `REACHABILITY`, `reuse-catalog.json`, `module-graph-dead-code-disposition` and the
  superseded DEAD claim. `studio/demo-cockpit-views.mjs` keeps the original no-importer assertion
  unchanged.
- Not wired, and recorded as a boundary rather than forced: `studio/demo-shell.mjs` self-boots against
  `/api/snapshot` served only by `tools/demo-shell-server.mjs` (port 8761) and `studio/app.mjs` cannot
  produce a `zarc-studio.demo-environment-report/1`; `studio/demo-cockpit-views.mjs` carries a recorded
  decision not to enter `studio/app.mjs`'s DOM lifecycle. Both remain `RETAIN-CATALOG-RECORDED`.
- Honesty: every output the composition surface renders is `SIMULATED` and `VIRTUAL-ONLY`, with the
  honesty labels taken from the engines that own them. No physical qualification, acceptance,
  conformance or certification claim is made. Reviewer / approver / review_date: NOT RUN.

---

## 2026-12-21 — wave4/D-19 added modules (append-only rows)

Provenance: `DELEGATED_AGENT_DECISIONS_2026-12-21`. The graph facts above were measured at the
published revisions and stay as published; the two modules below did not exist at those revisions.
They arrived with the wave4 lane integration (content commit `6959b74f`, merged via PR #866 onto
`f300ca50`, taken over under an explicit owner direction of 2026-12-21), so this record adjudicates
them here rather than leaving the scanner-flagged modules unnamed.

| Module | Scanner class | Consumer evidence | Disposition |
|---|---|---|---|
| `lab/wire-harness.mjs` | `test-only` | imported only by `tests/wire-harness.test.mjs`; declared in the `domain` layer of `architecture/boundaries.json` and as a `retain-only` component of `architecture/reuse-catalog.json` | RETAIN-TEST-GATED — virtual-synthetic wire-harness model whose sole consumer today is the suite proving it; no physical harness, connector pinout or routing path is claimed and no application wiring is implied |
| `services/service-orchestration.mjs` | `test-only` | imported only by `tests/service-orchestration.test.mjs`; declared in the `services` layer and as an `adapter` component of `architecture/reuse-catalog.json` | RETAIN-TEST-GATED — adapter composing the existing service-allocation, ECU-update and fleet-management surfaces into loopback-synthetic campaigns; no real fleet deployment or safety qualification is claimed |

Scanner classes measured on this tree with the committed scanner (`tools/module-usage.mjs`,
`scanModuleUsage`): both `test-only`; no other module newly flagged. Reviewer / approver /
review_date: NOT RUN.

## Correction — 2026-12-21 (append-only; the rows above stand as written)

The section immediately above names the wave4 content commit as `6959b74f`. Measured against the
published repository, that citation is wrong. It is corrected here as a dated section rather than
rewritten in place, because a dated record is history: the conclusion it drew (the two
`RETAIN-TEST-GATED` rows) does not depend on the identifier, and silently editing an id a reader may
already have copied is worse than leaving the trail.

- `6959b74f60e90b76cc06c5cdfb54e122d287e406` is **unreachable from any published ref**. The API
  answers `GET /repos/zarc-labs/ZARC-Studio/commits/6959b74f` with HTTP 422 "No commit found",
  `git for-each-ref --contains 6959b74f` returns no ref, and `git merge-base --is-ancestor 6959b74f
  origin/main` is false. The object survives locally as a pre-rebase copy: same subject, parent
  `c251bd465e`, authored `2026-12-21 12:34:49 +0100`.
- The commit that actually introduced both modules is
  `0c1751e02f92f65c8bb86b518c0e97cc093414a5` — subject "D-19: wire-harness model and service
  orchestration layer", parent `f8910532d7` — reached through PR #866's merge
  `f300ca501dc4f22536321964c52609d54660a4fb`. Re-derive with
  `git log --diff-filter=A --format='%h %ad %s' --date=short origin/main -- lab/wire-harness.mjs services/service-orchestration.mjs`.
- The two objects have different trees, so this is not a cosmetic re-identification: only
  `0c1751e02f…` is the content that exists on `main`, and it is what a reader of this record should
  fetch to see the modules as adjudicated here.
- Nothing about either disposition changes. Both modules are still `test-only` by the committed
  scanner at this revision, and both rows rest on the recorded `architecture/reuse-catalog.json`
  decisions (`wire-harness-model` retain-only, `service-orchestration` adapter) rather than on the
  citation being right.

Reviewer / approver / review_date: NOT RUN. Provenance: `DELEGATED_AGENT_D19_CITATION_FIX_2026-12-21`.

## SDV placement disposition — 2026-12-30

| Module | Class | Evidence | Disposition |
|---|---|---|---|
| `services/sdv-placement.mjs` | `test-only` | `tests/sdv-placement.test.mjs` exercises the operator-provisioned controller; no production caller is connected | RETAIN-TEST-GATED. A host must explicitly provision targets and authorization. Browser placement remains modeled. |

Reviewer / approver / review_date: NOT RUN. Provenance: DELEGATED_AGENT_SDV_DISPOSITION_2026-12-30.
