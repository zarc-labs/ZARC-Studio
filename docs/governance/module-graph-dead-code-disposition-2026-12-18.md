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

## Dispositions

Summary: **57 RETAIN-LIVE**, **51 RETAIN-SHIPPED-SDK**, **13 RETAIN-CATALOG-RECORDED**, **4 RETAIN-TOOLING-EVIDENCED**, **54 OWNER-DECISION-REQUIRED**. Total 179 of 179 candidates.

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
| `tools/de-sdk-package.mjs` | Regenerates the shipped `sdk/` mirror; `sdk/sdk-manifest.json` is the shipped artifact it builds (SDK regen chain evidence at main `9944724d`). |
| `tools/de-source-census.mjs` | Generated `docs/governance/audit-snapshots/source-census-2026-12-16.json` is retained in-repo. |

### OWNER-DECISION-REQUIRED

These modules have no consumer, no shipped surface and no recorded catalog decision. Each is referenced only by test suite(s) and/or documentation. Whether to retire, wire into CI, or retain as manual tooling is an owner decision; this audit does not decide it and deletes nothing.

| Module | Current references | Question for the owner |
|---|---|---|
| `lab/w3-sim-batch.mjs` | 1 test suite(s), 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/assessment-ledger.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/build-log-navigation.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/comm-reference-run.mjs` | 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/container-distribution.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-leak-detect.mjs` | 1 test suite(s), 6 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-scenario-budget-benchmark.mjs` | 1 test suite(s), 6 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-soak-benchmark.mjs` | 7 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/de-trace-source-links.mjs` | 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/deadlock-experiment.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/demo-b-headless.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/demo-environment.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/distribution-obligations.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/e05-architecture-campaign.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/environment-campaign.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/evidence-package-sign.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/evidence-package-verify.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/inspect-oaif-review.mjs` | 7 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/large-dataset-benchmark.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/licence-compatibility.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/licence-review.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/make-twin-examples.mjs` | 5 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/oaif-conformance-hook.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/oaif-consume.mjs` | 1 test suite(s), 8 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/oaif-model-map.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/observation-handoff.mjs` | 1 test suite(s), 1 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/project-sharing-package.mjs` | 2 test suite(s), 11 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/qa-release-gate.mjs` | 1 test suite(s), 24 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/r3b-demo-browser-verification.mjs` | 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/release-sign-gate.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/safety-approval.mjs` | 1 test suite(s), 2 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/safety-review-record.mjs` | 1 test suite(s), 10 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/safety-validation-plan.mjs` | 1 test suite(s), 10 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/scenario-tool.mjs` | 9 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/self-host-deploy.mjs` | 1 test suite(s), 4 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
| `tools/startup-budgets.mjs` | 1 test suite(s), 3 doc mention(s) | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? |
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

## Boundaries of this record

- Python (`tools/*.py`, `tests/*.py`) is outside the module catalog scope per `architecture/reuse-catalog.json` ("Python, HTML and CSS are outside this catalog"); no Python dead-code disposition is claimed here. Python test-to-command mapping is recorded separately for issue #466 in `docs/test-command-mapping.md`.
- The graph counts static ES-module import edges only. Spawn/exec string references and HTML script tags were checked for the candidate set (they drove the RETAIN-LIVE classification) but are not exhaustive graph edges for the full 428 modules.
- Reviewer / approver / review_date: NOT RUN. This record carries no review disposition; independent review remains outstanding.

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`.
