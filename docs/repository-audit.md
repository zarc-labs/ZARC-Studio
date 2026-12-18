# Repository audit

**Audit date:** 2026-12-12
**Revisions audited:**
- ZARC-Studio: `9789b98` (main, ZARC-Studio) — 341 tracked files
- ZARC: `2684aa2a` (main, zarc-labs/ZARC) — 2,162 tracked files

> **Reproducibility note:** The ZARC upstream commit `2684aa2a` was verified by cloning `zarc-labs/ZARC` read-only at `build/upstream` and running `git rev-parse HEAD`. The recorded SHA can be reproduced at any time by re-cloning and checking the `main` branch at the pinned date.

**Previous audit:** `be0415a` (2026-12-11). This update supersedes it.
**Last reviewed / re-measured:** 2026-12-18 at `599264d11df3e123765bd04f1389bffc6e9d90c5` (`origin/pre-main`). This stamp records a later review only; the **Audit date** above is the revision this document measured and is deliberately not restated. §12 carries the dated corrections to the release-related rows that the publication of `v1.0.0` superseded.

---

## 1. Executive summary

| Metric | ZARC-Studio | ZARC |
|---|---|---|
| Tracked files | 341 | 2,162 |
| CI workflows | 17 | 37 |
| Documentation files | 55 | 361 |
| Source modules (runtime) | 6 core .mjs + 46 lab .mjs + 10 app .mjs | 416 Python + 117 C headers + 59 C sources |
| Test files | 53 .mjs + 8 .py = 61 | 403 .py |
| Requirements | 71 (26 TESTED, 45 DRAFT by status; 0 ACCEPTED) | 380 at v5.0.0 |
| Tasks | 1,207 | — |
| Features | 14 | — |
| Architecture layers | 13 | — |
| Runtime dependencies | 1 (babylonjs 7.54.3) | setuptools (build); stdlib-only runtime |
| License | **None** | MIT |
| Evidence files | 43 | — |

### Classification summary (ZARC-Studio)

| Classification | Count |
|---|---|
| Active source (layers + lab HTML/CSS) | 65 |
| Active test | 61 |
| Tooling / CI | 47 |
| Documentation (docs/ + READMEs) | 55 |
| Evidence / artifact | 43 |
| Configuration / manifest | 17 |
| Example / fixture | 12 |
| Requirements subsystem | 19 |
| Historical / frozen | 3 |
| Legacy portal | 15 |
| Public site | 3 |
| **Total** | **341** |

### Classification summary (ZARC)

| Classification | Count |
|---|---|
| Python source (src/engineering) | 416 |
| C runtime source (src/runtime) | ~180 (headers + .c + .cpp) |
| Python test | 403 |
| C runtime test | ~90 |
| Simulation (C/Python/robot) | 602 |
| Documentation | 361 |
| CI / tooling | 50 |
| Interface schemas | 14 |
| Website | 12 |
| Docker | 5 |
| Governance / meta | 15 |

---

## 2. Upstream baseline reconciliation

| Claim | Result | Evidence |
|---|---|---|
| 380 authoritative requirements | Verified: `requirements.csv` has 381 lines including header; `manifest.counts.requirements` is 380 | `docs/requirements/5.0.0/requirements.csv` |
| 46 independently scoped clauses | Verified: `clauses.csv` has 47 lines; `manifest.counts.clauses` is 46 | `docs/requirements/5.0.0/clauses.csv` |
| 54 stakeholder needs | Verified: `needs.csv` has 55 lines; `manifest.counts.needs` is 54 | `docs/requirements/5.0.0/needs.csv` |
| 111 vocabulary entries | Verified: `manifest.counts.activation_conditions` 111 + 20 `scope_qualifiers` = 131 data rows of `vocabulary.csv` | `manifest.json`, `vocabulary.csv` |
| 161 previously deferred files | Verified in meaning: 161 paths on excluded branch `fix/audit-register-batch-2` at `bebd0d1`, PR #768 closed in favour of five-file subset #774 | `docs/verification/historical-branch-reconciliation.md` |
| 426 technical assessments | Partly verified: upstream issue #823 uses "426 technical assessment records"; `docs/verification/requirements-gap-analysis.md` defines 426 as 380 requirements + 46 clauses | `requirements-gap-analysis.md`, issue #823 |
| 27-gate exact-main process | Partly verified: 27 restored gate files and 27-name test list; no numbered 27-gate procedure | `docs/verification/historical-branch-reconciliation.md`, `.github/workflows/` |

Upstream approval remains **PENDING**: `approval.json` reports `status: PENDING`, `signer: null`, `approved_at: null`, `signature: null`.

---

## 3. ZARC-Studio file inventory

### 3.1 CI workflows (17 files)

| File | Purpose | Status |
|---|---|---|
| `.github/workflows/actual-native-measurement.yml` | Native measurement CI | Active |
| `.github/workflows/actual-native-workspace.yml` | Native workspace CI | Active |
| `.github/workflows/actual-renode-measurement.yml` | Renode measurement CI | Active |
| `.github/workflows/agent12-synthetic-integration.yml` | Agent 12 synthetic integration | Active |
| `.github/workflows/lab-browser.yml` | Lab browser smoke test | Active |
| `.github/workflows/legacy-portal.yml` | Legacy portal build | Active |
| `.github/workflows/measurement-mdf.yml` | MDF measurement CI | Active |
| `.github/workflows/native-grant.yml` | Native grant CI | Active |
| `.github/workflows/paired-native.yml` | Paired native CI | Active |
| `.github/workflows/public-information-site.yml` | Public site deploy | Active |
| `.github/workflows/replay-browser.yml` | Replay browser smoke | Active |
| `.github/workflows/runtime-bridge.yml` | Runtime bridge CI | Active |
| `.github/workflows/runtime-host-router.yml` | Host router CI | Active |
| `.github/workflows/runtime-lockstep.yml` | Lockstep CI | Active |
| `.github/workflows/task-queue.yml` | Task queue CI | Active |
| `.github/workflows/upstream-obligations.yml` | Upstream obligations | Active |
| `.github/workflows/verify.yml` | Foundation checks | Active |

### 3.2 Architecture (3 files)

| File | Layer | Purpose | Status |
|---|---|---|---|
| `architecture/boundaries.json` | — | Layer manifest, machine-checked by `tools/architecture.py` | Active, 13 layers, 121 files, 176 edges |
| `architecture/platform-stack.json` | — | Platform stack definition | Active |
| `architecture/reuse-catalog.json` | — | Reuse catalog | Active |

### 3.3 Core layer (6 files)

| File | Layer | Purpose | Test | Status |
|---|---|---|---|---|
| `core/bus.mjs` | core | Bounded event bus | `tests/core.test.mjs` | Active |
| `core/clock.mjs` | core | Fixed-step clock | `tests/core.test.mjs` | Active |
| `core/contracts.mjs` | core | Versioned schema registry, IPC contracts | `tests/contracts.test.mjs` | Active |
| `core/errors.mjs` | core | Error taxonomy | `tests/core.test.mjs` | Active |
| `core/schema.mjs` | core | Schema registry | `tests/core.test.mjs` | Active |
| `core/source-workbench.mjs` | core | Source workbench templates | `tests/source-workbench.test.mjs` | Active |

### 3.4 Domain layer (24 files in boundaries.json)

> **Note:** `lab/simulation/README.md` is part of the domain layer directory but is classified under documentation (section 3.21) rather than as a source module.

| File | Purpose | Test | Status |
|---|---|---|---|
| `lab/domain.mjs` | Engineering model, transaction history | `tests/domain.test.mjs` | Active |
| `lab/project.mjs` | Project document lifecycle | `tests/project.test.mjs` | Active |
| `lab/gltf.mjs` | Bounded glTF/GLB admission | `tests/gltf.test.mjs` | Active |
| `lab/vendor.mjs` | Vendor capture import | `tests/vendor.test.mjs` | Active |
| `lab/measurement.mjs` | Measurement session model | `tests/measurement.test.mjs` | Active |
| `lab/measurement-analysis.mjs` | Measurement analysis | `tests/measurement-analysis.test.mjs` | Active |
| `lab/safety-project.mjs` | Safety project model | `tests/safety-project.test.mjs` | Active |
| `lab/si-motion.mjs` | SI motion provider | `tests/si-motion.test.mjs` | Active |
| `lab/simulation-engine.mjs` | Simulation engine | `tests/simulation-engine.test.mjs` | Active |
| `lab/simulation-reference.mjs` | Reference simulation provider | `tests/simulation-engine.test.mjs` | Active |
| `lab/virtual-hardware.mjs` | Virtual hardware model | — | Active, no dedicated test |
| `lab/vehicle-geometry.mjs` | Vehicle geometry kernel | `tests/vehicle-geometry.test.mjs` | Active |
| `lab/network-observations.mjs` | Network observations | `tests/network-observations.test.mjs` | Active |
| `lab/dbc-profile.mjs` | DBC profile parser | — | Active, no dedicated test |
| `lab/extension-sdk-v1.mjs` | Extension SDK v1 | `tests/extension-sdk-v1.test.mjs` | Active |
| `lab/legacy-format-metadata.mjs` | Legacy format metadata | `tests/agent06-legacy-formats.test.mjs` | Active |
| `lab/standards-inventory.mjs` | Standards inventory | `tests/agent06-standards-inventory.test.mjs` | Active |
| `lab/architecture-model.mjs` | Architecture model | `tests/architecture-topology.test.mjs` | Active |
| `lab/architecture-topology.mjs` | Architecture topology | `tests/architecture-topology.test.mjs` | Active |
| `lab/topology-workspace.mjs` | Topology workspace | `tests/topology-workspace.test.mjs` | Active |
| `requirements/artifact-signature.mjs` | Artifact signature | `tests/evidence.test.mjs` | Active |
| `requirements/draft-model.mjs` | Draft model | `tests/requirements-draft.test.mjs` | Active |
| `requirements/reqif.mjs` | ReqIF exchange | `tests/requirements-exchange.test.mjs` | Active |
| `requirements/trace-model.mjs` | Trace model | `tests/requirements.test.mjs` | Active |

### 3.5 View layer (3 files)

| File | Purpose | Test | Status |
|---|---|---|---|
| `lab/renderer.mjs` | Babylon.js WebGL viewport | `tests/lab.test.mjs` | Active |
| `lab/instruments.mjs` | Instrument panel | — | Active, no dedicated test |
| `lab/architecture-viewport.mjs` | Architecture 3D viewport | `tests/architecture-topology.test.mjs` | Active |

### 3.6 App layer (10 files)

| File | Purpose | Test | Status |
|---|---|---|---|
| `lab/app.mjs` | Lab composition root | `tests/lab.test.mjs` | Active |
| `lab/workspace.mjs` | Workspace composition | `tests/lab.test.mjs` | Active |
| `lab/replay.mjs` | Replay composition | `tests/lab.test.mjs` | Active |
| `lab/measurement-entry.mjs` | Measurement entry | `tests/measurement.test.mjs` | Active |
| `lab/measurement-studio.mjs` | Measurement studio | `tests/measurement-review.test.mjs` | Active |
| `lab/source-studio.mjs` | Source studio | `tests/source-workbench.test.mjs` | Active |
| `lab/topology-studio.mjs` | Topology studio | `tests/topology-workspace.test.mjs` | Active |
| `lab/architecture-studio.mjs` | Architecture studio | `tests/architecture-topology.test.mjs` | Active |
| `requirements/draft-store.mjs` | Draft store | `tests/requirements-draft.test.mjs` | Active |
| `requirements/explorer.mjs` | Requirements explorer | `tests/requirements-explorer.test.mjs` | Active |

### 3.7 Services layer (1 of 3 admitted files present)

| File | Purpose | Test | Status |
|---|---|---|---|
| `services/storage.mjs` | File storage service | `tests/storage.test.mjs` | Active |
| `services/workspace.mjs` | — | — | **Missing** — declared in boundaries.json but not on disk |
| `services/project-session.mjs` | — | — | **Missing** — declared in boundaries.json but not on disk |

### 3.8 UI layer (1 of 5 admitted files present)

| File | Purpose | Test | Status |
|---|---|---|---|
| `ui/runtime-client.mjs` | Runtime client adapter | `tests/runtime-workspace.test.mjs` | Active |
| `ui/shell.mjs` | — | — | **Missing** — declared in boundaries.json |
| `ui/commands.mjs` | — | — | **Missing** — declared in boundaries.json |
| `ui/panels.mjs` | — | — | **Missing** — declared in boundaries.json |
| `ui/themes.mjs` | — | — | **Missing** — declared in boundaries.json |

### 3.9 CLI layer (2 files)

| File | Purpose | Test | Status |
|---|---|---|---|
| `cli/main.mjs` | CLI entry point | `tests/cli.test.mjs` | Active |
| `cli/workspace.mjs` | Workspace CLI | `tests/cli.test.mjs` | Active |

### 3.10 Desktop layer (2 of 3 admitted files present)

| File | Purpose | Test | Status |
|---|---|---|---|
| `desktop/main.mjs` | Desktop main process | `tests/runtime-host-routing.test.mjs` | Active |
| `desktop/ipc.mjs` | Desktop IPC | `tests/runtime-host-routing.test.mjs` | Active |
| `desktop/protocol.mjs` | — | — | **Missing** — declared in boundaries.json |
| `desktop/README.md` | Desktop documentation | — | Active |

### 3.11 Runtime layer (2 files + 7 supporting)

> **Note:** `runtime/bridge.py` is a Python adapter outside the architecture layer manifest.

| File | Purpose | Test | Status |
|---|---|---|---|
| `runtime/bridge.mjs` | Native execution bridge | `tests/runtime-bridge.test.mjs` | Active |
| `runtime/bridge.py` | Python bridge adapter | `tests/test_runtime_bridge.py` | Active |
| `runtime/README.md` | Runtime documentation | — | Active |
| `runtime/grant-campaign.md` | Grant campaign docs | — | Active |
| `runtime/evidence/native-service-source-subset.json` | Native service evidence | — | Active |
| `runtime/fixtures/native_core_scenario.c` | Native core test fixture | — | Active |
| `runtime/fixtures/native_guest_pair.cpp` | Native guest pair fixture | — | Active |
| `runtime/fixtures/native_qemu_pair.cpp` | Native QEMU pair fixture | — | Active |
| `runtime/fixtures/native_service.c` | Native service fixture | — | Active |

### 3.12 Legacy layer (3 files)

| File | Purpose | Test | Status |
|---|---|---|---|
| `src/app.mjs` | Frozen 0.1 Canvas 2D demo | `tests/lab.test.mjs` | Historical, frozen |
| `src/domain.mjs` | Frozen 0.1 domain | `tests/domain.test.mjs` | Historical, frozen |
| `src/style.css` | Frozen 0.1 styles | — | Historical, frozen |

### 3.13 Tooling (30 files)

| File | Purpose | Status |
|---|---|---|
| `tools/architecture.py` | Layer boundary checker | Active |
| `tools/baseline.py` | Baseline generator | Active |
| `tools/benchmark.py` | Benchmark runner | Active |
| `tools/browser-smoke.mjs` | Playwright browser smoke | Active |
| `tools/features.py` | Feature register tool | Active |
| `tools/integration_preflight.py` | Integration preflight | Active |
| `tools/licence-policy.mjs` | Licence policy gate | Active |
| `tools/licence.mjs` | Licence inventory | Active |
| `tools/make-asset.mjs` | Asset pipeline | Active |
| `tools/measurement-archive.mjs` | Measurement archive | Active |
| `tools/measurement-csv-verify.py` | CSV verification | Active |
| `tools/measurement-inspect.mjs` | Measurement inspection | Active |
| `tools/measurement-review.mjs` | Measurement review | Active |
| `tools/measurement_mdf.py` | MDF tool | Active |
| `tools/paired_native.py` | Paired native tool | Active |
| `tools/platform-stack.py` | Platform stack tool | Active |
| `tools/qa-browser-controls.mjs` | QA browser controls | Active |
| `tools/qa-release-gate.mjs` | QA release gate | Active |
| `tools/register.py` | Register tool | Active |
| `tools/replay-browser-smoke.mjs` | Replay browser smoke | Active |
| `tools/reuse-catalog.py` | Reuse catalog tool | Active |
| `tools/safety-project.mjs` | Safety project tool | Active |
| `tools/simulation-headless.mjs` | Headless simulation | Active |
| `tools/source_build.py` | Source build tool | Active |
| `tools/standards-applicability.py` | Standards applicability | Active |
| `tools/standards-xml.py` | Standards XML parser | Active |
| `tools/task-queue.py` | Task queue tool | Active |
| `tools/tasks.py` | Task register tool | Active |
| `tools/upstream_obligations.py` | Upstream obligations | Active |
| `tools/verify.py` | Verify tool | Active |

### 3.14 Diagnostics (5 .mjs + 1 .py + 1 .html + 1 .css + 1 .md = 9 files)

| File | Purpose | Test | Status |
|---|---|---|---|
| `diagnostics/app.mjs` | Diagnostic app | `tests/diagnostic-lifecycle.test.mjs` | Active |
| `diagnostics/lifecycle.mjs` | Lifecycle diagnostic | `tests/diagnostic-lifecycle.test.mjs` | Active |
| `diagnostics/odx_metadata.py` | ODX metadata | `tests/diagnostic-odx.test.mjs`, `tests/test_diagnostic_odx.py` | Active |
| `diagnostics/review.mjs` | Review diagnostic | `tests/diagnostic-review.test.mjs` | Active |
| `diagnostics/view.mjs` | View diagnostic | `tests/diagnostic-view.test.mjs` | Active |
| `diagnostics/virtual-ecu.mjs` | Virtual ECU | `tests/diagnostic-virtual.test.mjs` | Active |
| `diagnostics/README.md` | Diagnostic docs | — | Active |
| `diagnostics/index.html` | Diagnostic page | — | Active |
| `diagnostics/style.css` | Diagnostic styles | — | Active |

### 3.15 Requirements subsystem (19 files)

All active. JSON registers are generated by tools and gated.

| File | Status |
|---|---|
| `requirements/artifact-signature.mjs` | Active |
| `requirements/draft-model.mjs` | Active |
| `requirements/draft-store.mjs` | Active |
| `requirements/explorer.mjs` | Active |
| `requirements/reqif.mjs` | Active |
| `requirements/trace-model.mjs` | Active |
| `requirements/authority.json` | Active |
| `requirements/benchmark.json` | Active |
| `requirements/evidence.json` | Active |
| `requirements/features.json` | Active |
| `requirements/register.json` | Active |
| `requirements/standards-applicability.json` | Active |
| `requirements/tasks.json` | Active |
| `requirements/trace.json` | Active |
| `requirements/upstream-baseline.json` | Active |
| `requirements/studio/index.html` | Active |
| `requirements/studio/explorer.css` | Active |
| `requirements/studio/README.md` | Active |
| `requirements/studio-directive.md` | Active |

### 3.16 HTML/CSS pages (15 files)

| File | Purpose | Status |
|---|---|---|
| `lab/index.html` | Lab entry page | Active |
| `lab/style.css` | Lab styles | Active |
| `lab/workspace.html` | Workspace page | Active |
| `lab/workspace.css` | Workspace styles | Active |
| `lab/measurement.html` | Measurement page | Active |
| `lab/measurement.css` | Measurement styles | Active |
| `lab/replay.html` | Replay page | Active |
| `lab/replay.css` | Replay styles | Active |
| `lab/architecture-studio.html` | Architecture studio page | Active |
| `lab/architecture-studio.css` | Architecture studio styles | Active |
| `lab/source-studio.html` | Source studio page | Active |
| `lab/source-studio.css` | Source studio styles | Active |
| `lab/topology-studio.html` | Topology studio page | Active |
| `lab/topology-studio.css` | Topology studio styles | Active |
| `index.html` | Root index (frozen 0.1 demo) | Historical |

### 3.17 Legacy portal (15 files)

| File | Purpose | Status |
|---|---|---|
| `legacy/__init__.py` | Legacy package init | Historical |
| `legacy/portal/__init__.py` | Portal package init | Historical |
| `legacy/portal/build.py` | Portal build script | Historical |
| `legacy/portal/data.py` | Portal data | Historical |
| `legacy/portal/layout.py` | Portal layout | Historical |
| `legacy/portal/origin.json` | Portal origin config | Historical |
| `legacy/portal/package.json` | Portal package config | Historical |
| `legacy/portal/studio_page.py` | Portal studio page | Historical |
| `legacy/portal/website/studio-workspace.js` | Portal workspace JS | Historical |
| `legacy/portal/website/studio.js` | Portal studio JS | Historical |
| `legacy/portal/website/style.css` | Portal styles | Historical |
| `legacy/portal/tests/studio_browser_journey.py` | Portal browser test | Historical |
| `legacy/portal/tests/test_studio_portal.py` | Portal test | Historical |
| `legacy/portal/tests/test_studio_workspace.py` | Portal workspace test | Historical |
| `legacy/portal/README.md` | Portal docs | Historical |

### 3.18 Public site (3 files)

| File | Purpose | Status |
|---|---|---|
| `public-site/index.html` | Public information page | Active |
| `public-site/sitemap.xml` | Sitemap | Active |
| `public-site/.nojekyll` | GitHub Pages marker | Active |

### 3.19 Examples and fixtures (12 files)

All active. Used by tests and documentation.

| File | Status |
|---|---|
| `examples/alpha.json` | Active |
| `examples/beta.json` | Active |
| `examples/execution-contract-v1.json` | Active |
| `examples/lab-asset.glb` | Active |
| `examples/lab-project.json` | Active |
| `examples/lab-vendor-recording.json` | Active |
| `examples/lab-vendor.json` | Active |
| `examples/measurement-mdf-fixture.json` | Active |
| `examples/safety-edits.json` | Active |
| `examples/safety-project.json` | Active |
| `examples/simulation-hardware.json` | Active |
| `examples/simulation-scenario.json` | Active |

### 3.20 Evidence (43 files)

All active. Generated by CI runs and manual verification. Timestamped artifacts.

| File | Status |
|---|---|
| `evidence/README.md` | Active |
| `evidence/agent02-cli-2026-12-11.txt` | Active |
| `evidence/agent02-extension-sdk-initial-ci-2026-12-11.txt` | Active |
| `evidence/agent04-hara-initial-ci.txt` | Active |
| `evidence/baseline-2026-12-11.txt` | Active |
| `evidence/browser-run-20261211T161158Z/diagnostics.json` | Active |
| `evidence/browser-run-20261211T161158Z/exported-project.json` | Active |
| `evidence/browser-run-20261211T161158Z/lifecycle.json` | Active |
| `evidence/browser-run-20261211T161158Z/open-cancel-preserved.json` | Active |
| `evidence/browser-run-20261211T161158Z/premium-3d-presentation.png` | Active |
| `evidence/browser-run-20261211T161158Z/premium-3d-procedural.png` | Active |
| `evidence/browser-run-20261211T161158Z/run.json` | Active |
| `evidence/browser-run-20261211T161158Z/targeted.json` | Active |
| `evidence/browser-run-20261211T161158Z/task43-lifecycle-asset.png` | Active |
| `evidence/historical-si-motion-invalidated-20261212.json` | Active |
| `evidence/historical-task-verdicts-invalidated-20261212.json` | Active |
| `evidence/node-tests-admission.txt` | Active |
| `evidence/node-tests-premium-3d.txt` | Active |
| `evidence/node-tests.txt` | Active |
| `evidence/phase2-baseline.txt` | Active |
| `evidence/phase3-benchmark.txt` | Active |
| `evidence/phase4-architecture-foundation-2026-12-11.txt` | Active |
| `evidence/phase6-project-lifecycle-2026-12-11.txt` | Active |
| `evidence/phase6-project-lifecycle.txt` | Active |
| `evidence/register-check.txt` | Active |
| `evidence/simulation-integration-prior-records.json` | Active |
| `evidence/task16-review-fix-qa-2026-12-11.txt` | Active |
| `evidence/task18-browser-smoke-diagnostics-20261211T113210Z.json` | Active |
| `evidence/task18-browser-smoke-races-20261211T113210Z.json` | Active |
| `evidence/task18-browser-smoke-run-20261211T113210Z.json` | Active |
| `evidence/task18-browser-smoke-targeted-20261211T113210Z.json` | Active |
| `evidence/task19-interactive-review-2026-12-11.txt` | Active |
| `evidence/tasks/arc-002.txt` | Active |
| `evidence/tasks/arc-003.txt` | Active |
| `evidence/tasks/arc-004.txt` | Active |
| `evidence/tasks/arc-007.txt` | Active |
| `evidence/tasks/prj-012.txt` | Active |
| `evidence/tasks/prj-017.txt` | Active |
| `evidence/tasks/saf-001.txt` | Active |
| `evidence/tasks/saf-002.txt` | Active |
| `evidence/tasks/saf-003.txt` | Active |
| `evidence/tasks/saf-006.txt` | Active |
| `evidence/tasks/saf-026.txt` | Active |

### 3.21 Documentation (55 files)

All active. Includes architecture docs, agent docs, decision records, progress reports, and module READMEs.

| File | Status |
|---|---|
| `docs/agent02-engineering-cli.md` | Active |
| `docs/agent04-offline-analysis.md` | Active |
| `docs/agent04-safety-project.md` | Active |
| `docs/agent04-standards-applicability.md` | Active |
| `docs/agent05-architecture-workbench.md` | Active |
| `docs/agent06-standards.md` | Active |
| `docs/agent12-browser-qa.md` | Active |
| `docs/architecture-boundaries.md` | Active |
| `docs/architecture.md` | Active |
| `docs/archive/zarc/engineering-studio-plan.md` | Active |
| `docs/branch-history-reconciliation-2026-12-11.md` | Active |
| `docs/change-control.md` | Active |
| `docs/competitive-benchmark.md` | Active |
| `docs/decisions.md` | Active |
| `docs/experience.md` | Active |
| `docs/extension-sdk-v1.md` | Active |
| `docs/extensions.md` | Active |
| `docs/feature-status.md` | Active |
| `docs/features.md` | Active |
| `docs/governance.md` | Active |
| `docs/integration-register.md` | Active |
| `docs/interoperability.md` | Active |
| `docs/lab-increment.md` | Active |
| `docs/licences.md` | Active |
| `docs/local-integration-preflight.md` | Active |
| `docs/measurement-inspection.md` | Active |
| `docs/measurement-mdf.md` | Active |
| `docs/operations.md` | Active |
| `docs/paired-native-verification.md` | Active |
| `docs/platform-stack.md` | Active |
| `docs/premium-3d.md` | Active |
| `docs/project-storage.md` | Active |
| `docs/repository-audit.md` | Active |
| `docs/requirements-approval-direction.md` | Active |
| `docs/requirements.md` | Active |
| `docs/reusable-components.md` | Active |
| `docs/risks.md` | Active |
| `docs/roadmap.md` | Active |
| `docs/signals.md` | Active |
| `docs/simulation.md` | Active |
| `docs/source-workbench-candidate.md` | Active |
| `docs/studio-progress.md` | Active |
| `docs/task-progress-reconciliation-2026-12-11.md` | Active |
| `docs/task-progress-reconciliation-followup-2026-12-12.md` | Active |
| `docs/topology-inspection.md` | Active |
| `docs/trust.md` | Active |
| `docs/upstream-baseline.md` | Active |
| `docs/upstream-obligations.md` | Active |
| `docs/verification.md` | Active |
| `docs/vision.md` | Active |
| `docs/zarc-migration-cutover.md` | Active |
| `desktop/README.md` | Active |
| `diagnostics/README.md` | Active |
| `lab/simulation/README.md` | Active |
| `runtime/README.md` | Active |

### 3.22 Root configuration files (5 files)

These files are not part of any architecture layer but are required for project operation.

| File | Status |
|---|---|
| `package.json` | Active |
| `package-lock.json` | Active |
| `manifest.json` | Active |
| `.gitignore` | Active |
| `schemas/extension.schema.json` | Active |

---

## 4. ZARC file inventory

### 4.1 Governance and meta (15 files)

| File | Purpose | Status |
|---|---|---|
| `LICENSE` | MIT license | Active |
| `LICENSES/MIT.txt` | REUSE license text | Active |
| `REUSE.toml` | REUSE compliance config | Active |
| `AUTHORS.md` | Author list | Active |
| `CHANGELOG.md` | Change log | Active |
| `CODE_OF_CONDUCT.md` | Community standards | Active |
| `CONTRIBUTING.md` | Contribution guide | Active |
| `GOVERNANCE.md` | Governance model | Active |
| `README.md` | Project readme | Active |
| `SECURITY.md` | Security policy | Active |
| `SUPPORT.md` | Support info | Active |
| `pyproject.toml` | Python project config | Active |
| `.gitattributes` | Git attributes | Active |
| `.gitignore` | Git ignore | Active |
| `.github/ISSUE_TEMPLATE.md` | Issue template | Active |
| `.github/PULL_REQUEST_TEMPLATE.md` | PR template | Active |
| `.github/allowed-signers/requirements-v5.0.0` | Allowed signers | Active |

### 4.2 CI workflows (37 files)

All active. Cover: architecture verification, CAN/CANxl/FlexRay/ISOBus/J1939/TSN verification, native binding/core, Renode simulation, studio integration, signed records, requirement review, priority batch, and more.

### 4.3 Docker (5 files)

| File | Purpose | Status |
|---|---|---|
| `docker/dockerfile` | Container image | Active |
| `docker/dockerfile.dockerignore` | Docker ignore | Active |
| `docker/compose.yaml` | Compose config | Active |
| `docker/entrypoint.sh` | Container entrypoint | Active |
| `docker/lab_report.py` | Lab report generator | Active |
| `docker/README.md` | Docker docs | Active |

### 4.4 Documentation (361 files)

Organized into:
- `docs/architecture/5.0.0/` — 30 architecture documents + 20 ADRs + 24 views (mmd+svg) + review records + traceability CSVs
- `docs/design/` — ~120 detailed design documents covering engineering services, local engineering, platform topics
- `docs/requirements/5.0.0/` — Requirements CSVs, manifest, approval, trace, vocabulary
- `docs/verification/` — Qualification plans, release plans, measurement plans, dependency reviews
- `docs/guides/` — Getting started, dependency maintenance, Python tooling
- `docs/overview/` — Executive summary, project plan, development plan
- `docs/research/` — Physical reference portfolio
- `docs/standards/` — Naming conventions, terminology

All active. Well-structured with clear hierarchy.

### 4.5 Interface schemas (14 files)

All active. JSON schemas for local engineering exchange, engineering exchange delivery.

### 4.6 Python source — `src/engineering/` (416 files)

Organized into:
- `src/engineering/cli.py`, `__main__.py` — CLI entry points
- `src/engineering/local_exchange/` (47 files) — Engineering exchange, studio sessions, recording, review, packages
- `src/engineering/pipeline/` (5 files) — Implementation register, review packs, completion reconciliation
- `src/engineering/platform/` (66 files) — ARXML, campaigns, configuration, dependency, lifecycle, native, runtime, signal, VHAL
- `src/engineering/services/` (37 files) — Assurance, calibration, component, deployment, evidence, policy, signed updates, vehicle mode
- `src/engineering/simulation/` (148 files) — CAN, diagnostics, communication protocols, native ECU, providers, reference, studio, topology, transport, twin, vehicle
- `src/engineering/tooling/` (89 files) — Architecture, dependencies, evidence, governance, pipeline, publication, requirements, simulation, studio, verification

All active. Comprehensive test coverage exists for most modules.

### 4.7 C runtime — `src/runtime/core/` (~180 files)

- `include/zarc/` — 117 public headers defining the runtime API
- `src/` — 59 C/C++ implementation files
- `applications/p01/`, `applications/p01-hpc/`, `applications/p01-network/` — Reference applications
- `bindings/` — CANfd, CommonAPI, FlexRay, mailbox, native-app, UART bindings
- `tests/` — ~90 C test files
- `zephyr/` — Zephyr RTOS integration
- `zephyr-tests/` — 12 Zephyr integration test configurations (con-023, rt-002 through rt-020, svc-029)
- `sdk/` — Consumer SDK with install verification
- `cmake/` — CMake config templates

All active. Well-tested with unit tests per module.

### 4.8 Simulation (602 files)

Organized into:
- `simulation/hardware-validation/` — Hardware catalog and validation
- `simulation/os-profiles/` — FreeRTOS, Linux virtual profiles
- `simulation/peripheral-models/` — 10 peripheral model directories (camera-link, i3c-qemu, io-fabric, mspi-native, native-media, renode-qspi, sensor-actuator, sensor-links, transaction-io)
- `simulation/processor-profiles/` — Processor profile configurations
- `simulation/providers/` — FlexRay, lockstep, QEMU, runtime-lockstep, runtime-qemu, SIL Kit
- `simulation/renode/` — Renode simulation with peripherals (20+ peripheral test dirs), P01 scenarios
- `simulation/typed-observation-native/` — Typed observation C implementation
- `simulation/vehicle/` — 100+ vehicle simulation documents, firmware, ROS service
- `simulation/virtual-lab/` — Virtual lab with models (actuators, peripherals, processors, sensors, vehicle-plant), scenarios (18+ P01 scenarios), target-boot, topology, verification, visualization

All active. Extensive simulation infrastructure.

### 4.9 Website (12 files)

| File | Purpose | Status |
|---|---|---|
| `website/app.js` | Website application | Active |
| `website/style.css` | Website styles | Active |
| `website/executive.css` | Executive styles | Active |
| `website/executive.js` | Executive page logic | Active |
| `website/experience.js` | Experience page | Active |
| `website/lab.js` | Lab page | Active |
| `website/assets/r35/gt-r-r35.glb` | 3D model asset | Active |
| `website/assets/r35/gt-r-r35.webp` | 3D model thumbnail | Active |
| `website/vendor/gltf-loader.min.js` | glTF loader (vendored) | Active |
| `website/vendor/three.min.js` | Three.js (vendored) | Active |
| `website/vendor/three-license.txt` | Three.js license | Active |
| `website/__init__.py` | Website package init | Active |

### 4.10 Tests (403 Python files)

Organized into:
- `tests/` — Root-level tests for tooling, architecture, governance, publication
- `tests/engineering_services/` — 35 service tests
- `tests/local_exchange/` — 44 exchange tests
- `tests/platform/` — 68 platform tests
- `tests/simulation/` — 153 simulation tests
- `tests/fixtures/` — Test fixtures (JSON schemas, cases)

---

## 5. Cross-repository dependency map

```
ZARC (upstream)                    ZARC-Studio (downstream)
────────────────                   ────────────────────────
requirements v5.0.0 (380 req)  ──> requirements/register.json (71 Studio requirements)
docs/architecture/5.0.0        ──> docs/architecture.md, architecture/boundaries.json
docs/verification/*            ──> evidence/*, docs/upstream-obligations.md
interfaces/schemas/*           ──> schemas/extension.schema.json
simulation/vehicle/*           ──> lab/simulation-reference.mjs (conceptual)
src/engineering/*              ──> (no code dependency; reference only)
```

**Key invariant:** No upstream code is vendored. No upstream claim is inherited. Studio references upstream at a pinned revision for requirements traceability only.

---

## 6. Issues found

### 6.1 Missing declared modules

The following modules are declared in `architecture/boundaries.json` but do not exist on disk:

| Layer | Missing file | Impact |
|---|---|---|
| services | `services/workspace.mjs` | Declared but absent; architecture check passes because it only classifies files that exist |
| services | `services/project-session.mjs` | Declared but absent |
| ui | `ui/shell.mjs` | Declared but absent |
| ui | `ui/commands.mjs` | Declared but absent |
| ui | `ui/panels.mjs` | Declared but absent |
| ui | `ui/themes.mjs` | Declared but absent |
| desktop | `desktop/protocol.mjs` | Declared but absent |

**Recommendation:** These are planned modules not yet implemented. The boundaries.json serves as a target manifest. Document this explicitly to avoid confusion.

### 6.2 No LICENSE file in ZARC-Studio

ZARC-Studio has no LICENSE file. Upstream ZARC declares MIT. Studio relicensing needs owner review.

### 6.3 Requirements verdict status

71 requirements have no formal verdict (the register has `status` but no `verdict` field); of these, 26 are TESTED and 45 are DRAFT by status. No requirement has completed the full acceptance ladder to ACCEPTED.

### 6.4 Frozen legacy code still served

`src/app.mjs`, `src/domain.mjs`, `src/style.css`, and root `index.html` are the frozen 0.1 Canvas 2D demonstration. They are classified as `legacy` in the layer manifest and no layer may import them. This is intentional and documented.

### 6.5 Legacy portal migration

The `legacy/portal/` directory (15 files) is a Python/JS portal that has been superseded by the lab/ workspace. It is retained for historical reference. The `legacy-portal.yml` workflow still builds it.

### 6.6 No TODO/FIXME markers in Studio source

Grep confirms no unresolved TODO/FIXME/HACK/PLACEHOLDER/STUB markers in Studio source code. The only matches are legitimate: tooling that generates TODO content, DBC `Vector__XXX` node name, and test placeholder generation templates.

### 6.7 ZARC source clean

The ZARC repo's TODO/FIXME matches are all legitimate: HTML placeholder attributes, test stubs that are part of the test design, CommonAPI stub implementations (which are actual code patterns, not incomplete work), and the architecture verifier that checks for TODO markers in documents.

---

## 7. Studio health (updated)

- **71 product requirements:** 26 TESTED, 45 DRAFT by status; no `verdict` field exists; 0 ACCEPTED, owner approval null.
- **1,207 directive tasks:** 83 TESTED, 35 IMPLEMENTED, 569 IN_PROGRESS, 501 NOT_STARTED, 18 BLOCKED, 1 NOT_APPLICABLE.
- **53 Node test files + 8 Python test files = 61 test files.** Architecture check passes: 13 layers, 121 classified files, 176 edges.
- **17 workflows** covering lab browser, replay browser, runtime bridge, native measurement, paired native, lockstep, and more.
- **1 runtime dependency:** Babylon.js 7.54.3 (Apache-2.0); browser tooling is dev-only; Python is stdlib-only.
- **55 documentation files**, all resolving.
- **No LICENSE file.** Upstream declares MIT; Studio relicensing still needs owner review.
- **Architecture gate:** 13 layers, 121 classified files, 176 edges, publication consistent. Verified by `python tools/architecture.py`: `13 layers, 121 classified files, 176 edges; publication consistent`.

---

## 8. Technical debt register

| Item | Severity | State | Change since last audit |
|---|---|---|---|
| No `LICENSE` file in Studio | Release-blocking | Open, needs owner | No change |
| Upstream pinned by blob only; exact authoritative commit not recorded | High | Open, needs owner revision | No change |
| Upstream baseline approval is PENDING with no signer | High | Open, external | No change |
| Only internal review; no independent reviewer, signing key or audit trail | High | Open, external | No change |
| 71 requirements with no formal verdict (26 TESTED, 45 DRAFT; 0 ACCEPTED) | High | Open | **Updated** — register has `status` but no `verdict` field; no requirement reached ACCEPTED |
| 7 modules declared in boundaries.json but absent on disk | Medium | Open, planned | Known gap; modules are backlog items |
| Browser evidence is software-rasterised smoke, not GPU or accessibility qualification | Medium | Documented limitation | No change |
| React/TypeScript workspace decision unresolved (ADR-STU-002 proposed) | Medium | Open | No change |
| Frozen 0.1 demonstration still served at the repository root beside the 0.3 candidate | Medium | Intended, documented | No change |
| Legacy portal retained after migration | Medium | Historical | **New** — portal migrated to lab/ but legacy/portal/ still tracked |
| No packaging, versioning or release pipeline; no tags | Medium | **Superseded 2026-12-18** — `v1.0.0` is tagged and published (tag object `cd41a66e…` at `ff791807…`, GitHub Release `488400521`, 8 assets); see §12 | Corrected 2026-12-18; the statement held as measured at `9789b98` |
| No format adapters (DBC, ARXML, MDF, ODX, ReqIF, FMI) as running code | Medium | Partial — parsers exist in lab/ but no full adapters | Updated |
| No plugin installation or sandbox; vendor code cannot execute | Medium | Backlog | No change |
| No audit logging, roles or credential storage | Medium | Backlog | No change |
| No reference hardware, benchmarks or regression thresholds | Low | Backlog | No change |
| Single reference vehicle model, no second simulator provider | Low | Backlog | No change |
| 501 tasks NOT_STARTED, 18 BLOCKED | Medium | Open | Updated counts |

---

## 9. Risk assessment

### 9.1 Critical risks

1. **No license decision** — Studio cannot be distributed without a license. Owner action required.
2. **No requirement verdicts** — 71 requirements have no `verdict` field; 0 have reached ACCEPTED.

### 9.2 High risks

3. **Upstream approval pending** — The upstream baseline is not approved; all traceability depends on it.
4. **No independent review** — All evidence is self-reported; no external signer or auditor.
5. **Missing declared modules** — 7 modules in boundaries.json are absent; the architecture manifest over-promises.

### 9.3 Medium risks

6. **No release pipeline** — No tags, no versioning, no packaging. *(Measured 2026-12-12 at `9789b98` and correct there; superseded 2026-12-18 — `v1.0.0` is tagged and published with eight assets, so the release-absence risk no longer stands. Independent review, product acceptance and signing remain NOT RUN and the release is an unsigned source-only candidate; see §12.)*
7. **Browser smoke only** — No GPU qualification, no accessibility testing.
8. **Legacy code retained** — Frozen 0.1 demo and legacy portal add maintenance surface.

### 9.4 Low risks

9. **No hardware evidence** — No physical hardware claims can be made.
10. **Single vehicle model** — No second simulator provider for cross-validation.

---

## 10. Prioritized corrective work packages

| Priority | Work package | Severity | Dependencies |
|---|---|---|---|
| WP-1 | Owner license decision for Studio | Release-blocking | Owner action |
| WP-2 | Assign verdicts to 71 requirements | High | WP-1 (license clarity) |
| WP-3 | Record exact upstream commit, seek approval | High | External |
| WP-4 | Add independent reviewer and signing key | High | External |
| WP-5 | Clarify boundaries.json: mark planned vs present modules | Medium | None |
| WP-6 | Remove or archive legacy portal | Medium | WP-5 |
| WP-7 | Establish release pipeline (tags, versioning) — **partly discharged 2026-12-18**: versioning and the tag now exist (`package.json` `1.0.0`; tag object `cd41a66e…` resolving to `ff791807…`) and the packaging step produced the published assets; no signed artifact, installer, package registry entry or update channel exists. See §12 | Medium | WP-1 |
| WP-8 | Add format adapter integration tests | Medium | None |
| WP-9 | GPU browser qualification evidence | Low | Hardware |

---

## 11. Task dispositions (from previous audit, verified current)

All REP-001 through REP-030 remain TESTED at the current revision. Counts have been updated to reflect the current state (17 workflows vs 2 previously, 59 test files vs 8 previously). The previous audit's findings remain valid; this update adds the ZARC repository classification and corrects the requirement verdict count.

Control records satisfied: CTL-003, CTL-007, CTL-013, CTL-015, CTL-016, CTL-019, CTL-020.

---

## 12. Dated correction — release posture, measured 2026-12-18

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`. No reviewer, approver or review date is recorded
here; none was supplied.

The three rows this section supersedes (§8 "No packaging, versioning or release pipeline; no tags",
§9.3 risk 6, §10 WP-7) were correct when measured at `9789b98` on 2026-12-12 and their finding text is
left verbatim above; only the disposition cells were marked. Nothing here rewrites the original
findings silently. This document stays a revision-scoped snapshot — `docs/status-and-claims.md`
lists it as a "revision-pinned Phase 1 snapshot, not current project status" — which is why a dated
correction was added instead of moving the **Audit date**.

### 12.1 Measured identities

Re-measured on 2026-12-18 at `origin/pre-main` = `599264d11df3e123765bd04f1389bffc6e9d90c5`
(`origin/main` = `3fc62ae64a888f375f90f2b88ee8274245aff862`) with
`git ls-remote --tags https://github.com/zarc-labs/ZARC-Studio.git 'v*'`,
`gh api repos/zarc-labs/ZARC-Studio/git/ref/tags/v1.0.0` and
`gh api repos/zarc-labs/ZARC-Studio/releases`:

| Field | Measured value |
|---|---|
| Tag name | `v1.0.0` |
| Annotated tag object | `cd41a66e719867bf0ab287bfec2d82cb34292615` (`git cat-file -t` → `tag`) |
| Peeled commit | `ff791807d560bf997780f740a1fa5927b6fa16d4` |
| Ancestry | `ff791807…` is an ancestor of `origin/pre-main` at `599264d1…` (`git merge-base --is-ancestor`) |
| GitHub Release id | `488400521` |
| Release url | https://github.com/zarc-labs/ZARC-Studio/releases/tag/v1.0.0 |
| Release title | ZARC Studio 1.0.0 — unsigned engineering candidate |
| `draft` | `false` |
| `prerelease` | `false` — diverges from the earlier record, see §12.2 |
| `published_at` | `2026-12-18T19:50:15Z` |
| Assets | 8 |
| Releases in repository | 1 (this one) |

The eight asset names, from the same response: `BUILD_SHA`, `VERSION`, `dependency-sbom.json`,
`distribution-SHA256SUMS.txt`, `platform-support-declaration.json`,
`zarc-studio-1.0.0-ff791807d560-source.manifest.json`,
`zarc-studio-1.0.0-ff791807d560-source.SHA256SUMS.txt`,
`zarc-studio-1.0.0-ff791807d560-source.zip`. Every one is source or metadata: the packaging that now
exists (`npm run package` → `tools/w3-delivery-package.mjs`) produces a deterministic **source**
distribution, not an installer, native package, signed artifact or registry entry.

### 12.2 One measured value diverges from the earlier record of the same date

`evidence/tasks/rel-031.txt` carries a dated addendum of 2026-12-18 (merged in PR #805) recording the
release as `prerelease=true`. Measured on 2026-12-18 for release id `488400521`, the API returns
`prerelease=false`; three independent reads agree (`/releases`, `/releases/tags/v1.0.0`, and the
list projection of both fields). That addendum is left verbatim because it records what the API
returned when it was written. The flag change is not reconciled further here: the platform exposes no
author or timestamp for it, so no cause is attributed that was not measured. No other divergence from
that record was found.

### 12.3 What the publication does not claim

The non-claims below are copied from the published record — the annotated `v1.0.0` tag message
(`git for-each-ref refs/tags/v1.0.0 --format='%(contents)'`) and `CHANGELOG.md` "Not claimed by
1.0.0" — not authored here:

- The tag is an "engineering / configuration-management identity: it gives the frozen baseline a
  referenceable name. It is not an approval, not an acceptance, and not a qualification."
- "Signing: NOT RUN. The tag object, this release and every attached asset are unsigned." No signing
  key is enrolled as a trust anchor, and no attestation or trust chain is created by the act.
- "Independent review of this release: NOT RUN. No reviewer name, approver name or review date is
  recorded anywhere in this repository for it."
- "Product acceptance: NOT RUN."
- "Hardware and target qualification: NOT_QUALIFIED."
- "No ZARC conformity, certification or standards-compliance claim is made."
- "An agent-authored release record is not an independent human review and does not become one by
  being tagged, published or repeated."

Conformance and qualification status elsewhere in this audit is unchanged by the publication: the
requirement verdict state in §7 and §8 (26 TESTED, 45 DRAFT, 0 ACCEPTED, no `verdict` field), the
upstream baseline approval PENDING with no signer, and the absence of independent review in §9.2 all
stand. Only the release-absence statements superseded above were affected.

### 12.4 Digest holders inspected; none re-pinned

The pre-edit blob of this file was `3d426ab170dbe0dc878a540f4062037d428c4827`, sha256
`0fa60d9a69ea4b6af94d5fed06e7fb6e49f7ff6fbf6efca461a0b46f8c88a786`. Two files carry that identity and
both were left untouched as dated point-in-time records:

- `docs/qa/2026-12-16-exact-main-review-register.json` — entry `files[264]` of a recursive inventory
  bound to its own `source_commit` `306e9d80415202ffe21dcb856a9ed6950d768491` and `date` `2026-12-16`,
  scope `REVIEW_INPUT_NOT_ACCEPTANCE`. It describes the file at that commit, so a working-tree edit
  cannot make it false.
- `evidence/reports/run-log.jsonl` — the append-only run log written by `tools/report_generation.py`;
  the line for `runId` `57e2a16f94149eac653fd946386d5a26` records this file as an input digest
  measured during that past run. New runs append; prior lines are not revalidated.

No test, workflow or gate recomputes a live digest of `docs/repository-audit.md`. Searching `tests/`,
`.github/workflows/` and `tools/` for `repository-audit` yields only `tools/baseline.py:554` and
`tools/report_generation.py:290,294`, which cite or consume the document without asserting its
digest; `docs/repository-audit.md` appears in no `requirements/trace.json` source-trace pin. The
repository's stale-publication gates cover other generated files (`docs/architecture-boundaries.md`,
the baseline and benchmark reports) and do not reach this one. Accordingly no pin was edited and no
register was regenerated for this change.
