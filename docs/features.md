# Studio product features

Published by `tools/features.py` from `requirements/features.json`, the Studio requirement register and the recorded upstream baseline. A feature is a proposed Studio capability; it does not raise a requirement verdict and it never claims upstream approval. A feature may only be marked TESTED when every Studio requirement it realises carries validated INTERNAL TEST evidence in `requirements/trace.json`; feature-level tests never substitute for requirement evidence.

## Features

| Identifier | Feature | State | Requirements | Baseline records | Tests |
| --- | --- | --- | --- | --- | --- |
| STU-FEAT-001 | Unified vehicle-centric Studio workspace | IMPLEMENTED | 5 | none | 1 |
| STU-FEAT-002 | Declarative vendor signal admission | IMPLEMENTED | 5 | ZARC-ENG-001 | 2 |
| STU-FEAT-003 | Virtual Lab viewport | IMPLEMENTED | 4 | none | 2 |
| STU-FEAT-004 | Bounded local glTF and GLB import | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-005 | Reversible architecture transactions | IMPLEMENTED | 3 | none | 3 |
| STU-FEAT-006 | Fixed-step reference dynamics | IMPLEMENTED | 2 | none | 1 |
| STU-FEAT-007 | Register and baseline gates | IMPLEMENTED | 3 | none | 3 |
| STU-FEAT-008 | Upstream baseline reconciliation | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-009 | Dependency licence admission | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-010 | Evidence separation and honest claims | IMPLEMENTED | 3 | none | 1 |
| STU-FEAT-011 | Portable project lifecycle | IMPLEMENTED | 2 | none | 2 |
| STU-FEAT-012 | Shared native contracts | IMPLEMENTED | 3 | none | 1 |
| STU-FEAT-013 | Opaque-grant native protocol | IMPLEMENTED | 3 | none | 3 |
| STU-FEAT-014 | Admitted desktop and service layers | IMPLEMENTED | 3 | none | 3 |
| STU-FEAT-015 | Declared topology inspection and comparison | IMPLEMENTED | 3 | ZARC-VER-024 | 2 |
| STU-FEAT-016 | Bounded native measurement and observation | IMPLEMENTED | 6 | ZARC-ADOPT-046 | 3 |
| STU-FEAT-017 | Deterministic reference execution and offline replay | IMPLEMENTED | 4 | ZARC-ADOPT-047 | 5 |
| STU-FEAT-018 | Optional MDF measurement exchange | IMPLEMENTED | 1 | ZARC-CON-033 | 1 |
| STU-FEAT-019 | Raw and decoded vendor signal admission | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-020 | Virtual service placement and unavailable functions | IMPLEMENTED | 1 | none | 2 |
| STU-FEAT-021 | Declarative extension execution boundary | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-022 | Extension lifecycle and version coexistence | IMPLEMENTED | 3 | none | 1 |
| STU-FEAT-023 | Offline local package discovery | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-024 | Extension SDK contracts and migration guidance | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-025 | Simulation fidelity adapter declarations | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-026 | Scenario validation and regression evidence | IMPLEMENTED | 2 | none | 2 |
| STU-FEAT-027 | Architecture trade-off comparison | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-028 | Security event recording | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-029 | Release record manifest | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-030 | Accessibility and viewport contracts | IMPLEMENTED | 4 | none | 2 |
| STU-FEAT-031 | SDV signal bindings | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-032 | Audience documentation and status labels | IMPLEMENTED | 3 | none | 0 |
| STU-FEAT-033 | Authorized local collaboration | IMPLEMENTED | 1 | none | 2 |
| STU-FEAT-034 | Read-only physical integration boundary | IMPLEMENTED | 1 | none | 2 |
| STU-FEAT-035 | Advisory assistant policy | IMPLEMENTED | 1 | none | 2 |
| STU-FEAT-036 | Published performance budgets and measurements | IMPLEMENTED | 2 | none | 3 |
| STU-FEAT-037 | Synchronized signal views | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-038 | Simulation fidelity contracts | IMPLEMENTED | 3 | none | 1 |
| STU-FEAT-039 | Virtual environment models | IMPLEMENTED | 1 | none | 1 |

All 39 features name at least one Studio requirement and one supporting document; 5 claim applicability to a recorded baseline record out of 428 available identifiers.

## Notes

- STU-FEAT-001: Supersedes retired 0.1 Canvas frontend. New browser verification pending; historical evidence does not establish parity.
- STU-FEAT-002: Maps to ZARC-ENG-001 only for provenance and owner retention of imported facts.
- STU-FEAT-003: Existing Babylon engine and authored reference geometry reused in the new application. Interactive orbit, zoom and component picking, and the EV/ICE/Hybrid/Commercial templates are exercised by tests/vehicle-geometry.test.mjs and tests/lab.test.mjs; GPU and pick qualification remains browser-level.
- STU-FEAT-004: Admission is structural; imported assets remain synthetic and untrusted.
- STU-FEAT-005: Validated transaction model reused by the new application. New UI parity not yet independently verified.
- STU-FEAT-006: Reference profile only; no tire, thermal or co-simulation model is claimed.
- STU-FEAT-007: This feature is tooling only; it cannot approve a requirement or an upstream baseline. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-008: Records the baseline; does not claim upstream approval, which remains PENDING with no signer.
- STU-FEAT-009: Studio has no LICENSE file of its own; this gate records what is consumed, not what Studio grants. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-010: The agent records internal evidence only; acceptance needs a named owner. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-011: New multi-project and explicit native storage paths supersede historical browser smoke; new browser journeys not yet executed.
- STU-FEAT-012: core/contracts.mjs and tests/contracts.test.mjs are executed by the node suite; the field set, not a consumer, decides what is admitted. Browser and native consumer validation remains in progress. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-013: No Electron dependency, no path or shell argument and no renderer-issued grant is admitted; cancellation is reported as a request, never as an achieved pass. The twelve admitted methods are frozen in core/contracts.mjs, so the table and the validators cannot drift. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-014: The desktop, service and CLI layers exist in the checked manifest and their backing tests pass; the Electron bare specifier stays unadmitted until a real desktop module needs it. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-015: Declared graph comparison only; no independent comparison to two exact upstream deployment configurations or physical wiring evidence.
- STU-FEAT-016: Candidate observation acquisition only; no complete topology reconciliation, physical telemetry qualification or paired execution verdict asserted here. Derived virtual signals use bounded typed expression trees with unit propagation and refuse eval-style operations (tests/derived-expression.test.mjs).
- STU-FEAT-017: Reference simulation and retained recording only; complete controlled seed, benign fault replay, and physical correlation remain open. The replaceable provider contract with engine-owned time and fidelity metadata is exercised by tests/simulation-engine.test.mjs and tests/si-motion.test.mjs.
- STU-FEAT-018: Selected optional MDF profile only, not full DBC/ARXML/TDF/ODX support, general MDF import, standards conformity or product acceptance.
  - Task scope: MCL-032, MCL-039. Optional MDF writer and independent-reader evaluation contributes to MDF export and independent-reader interoperability tasks, not every adapter linked to STU-SIG-008.
- STU-FEAT-019: Limited to admitted vendor definitions and existing fixtures; no generalized diagnostic decoding.
- STU-FEAT-020: Declared virtual configuration, not measured production service placement.
- STU-FEAT-021: Static and internal fixture scope; does not establish a qualified third-party sandbox.
  - Task scope: EXT-010. The declarative execution boundary contributes to extension isolation. Extension signature verification is a separate task not established by this feature.
- STU-FEAT-022: Declarative store and pure field-mapping adapters only; package admission boundaries are unchanged and no qualified third-party runtime is established. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-023: Local/private discovery only; no network access, no automatic install and no remote registry. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-024: The SDK admits declarative data only; guidance documents the v1 profile and does not promise future-version compatibility. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-025: Descriptor-level contracts only; HIL is read-only observation tied to existing fixtures, physical qualification is NOT RUN and no executable hardware drivers exist. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-026: Per-signal deltas and manifest evidence packages are verified; explicit tolerance assumptions for comparison are not yet modeled. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-027: Illustrative comparison values from declared assumptions only; not a physical production cost estimate. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-028: Pure recording model; no storage, transfer or execution authority, and exported records never contain fixture secrets. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-029: Approval remains PENDING until a named owner signs; records refuse fabricated approval references and are never signed by this tooling. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-030: Contract-level models; browser-level re-verification of each display setting remains and the XR runtime is unimplemented by design. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-031: Bindings are declarative descriptors; unknown, stale or out-of-range samples resolve to unknown state rather than inferred values. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-032: Documents describe only verified commands and existing functionality; labels distinguish planned, prototype, verified and released without certification claims.
- STU-FEAT-033: Local-first collaboration needs no cloud account; this is not a hosted sync service and makes no availability claim. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-034: Verified structurally: no physical write path exists in ordinary simulation and hardware adapters remain planned metadata only. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-035: Advisory only: no execution authority, local-only corpus and refusal of sensitive documents; external-data authorization records mode, region and data-rights references. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-036: Actual measurements are published with host identity and limitations; the 60 FPS target is measured only on qualified hosts and the interaction budget gates admission against declared limits without measuring the host. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-037: Data contract only; browser live-plot rendering remains UI-level and single-signal filtering already exists in the measurement projection. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-038: Declarative educational descriptors with published parameter limits and closed-form bounded evaluation; not physical qualification, and fault injection refuses host, network and real targets outside granted isolated fixtures. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.
- STU-FEAT-039: Reference fixtures only; kinematic, friction-aware and sensor-aware tiers are declarative and make no real-environment fidelity claim. Reconciled 2026-12-16 (W1-RECONCILE): demoted from TESTED because the requirements this feature realises carry no recorded verification evidence in requirements/trace.json (all NOT RUN); the listed tests are retained as feature-level test evidence, not requirement verdicts.

## Requirement-to-feature-to-test matrix

Every Studio requirement appears once. A requirement without a feature is planned work, not an implemented capability.

| Requirement | Status | Feature | Tests |
| --- | --- | --- | --- |
| STU-GOV-001 | TESTED | STU-FEAT-007 | tests/baseline.test.mjs, tests/requirements.test.mjs, tests/tasks.test.mjs |
| STU-GOV-002 | TESTED | STU-FEAT-007 | tests/baseline.test.mjs, tests/requirements.test.mjs, tests/tasks.test.mjs |
| STU-GOV-003 | DRAFT | STU-FEAT-008 | tests/baseline.test.mjs |
| STU-GOV-004 | DRAFT | STU-FEAT-007 | tests/baseline.test.mjs, tests/requirements.test.mjs, tests/tasks.test.mjs |
| STU-GOV-005 | DRAFT | STU-FEAT-029 | tests/release-record.test.mjs |
| STU-UX-001 | DRAFT | STU-FEAT-001, STU-FEAT-014 | tests/cli.test.mjs, tests/desktop-workspace-layout.test.mjs, tests/native-development.test.mjs, tests/next-studio.test.mjs |
| STU-UX-002 | DRAFT | STU-FEAT-030 | tests/ux-accessibility.test.mjs, tests/viewport-cameras.test.mjs |
| STU-UX-003 | DRAFT | STU-FEAT-030 | tests/ux-accessibility.test.mjs, tests/viewport-cameras.test.mjs |
| STU-UX-004 | DRAFT | STU-FEAT-012 | tests/contracts.test.mjs |
| STU-UX-005 | DRAFT | STU-FEAT-001, STU-FEAT-010, STU-FEAT-016 | tests/derived-expression.test.mjs, tests/evidence.test.mjs, tests/measurement.test.mjs, tests/next-studio.test.mjs, tests/runtime-native-measurement.test.mjs |
| STU-3D-001 | DRAFT | STU-FEAT-003 | tests/lab.test.mjs, tests/vehicle-geometry.test.mjs |
| STU-3D-002 | DRAFT | STU-FEAT-003 | tests/lab.test.mjs, tests/vehicle-geometry.test.mjs |
| STU-3D-003 | DRAFT | STU-FEAT-004 | tests/gltf.test.mjs |
| STU-3D-004 | DRAFT | STU-FEAT-003 | tests/lab.test.mjs, tests/vehicle-geometry.test.mjs |
| STU-3D-005 | DRAFT | STU-FEAT-003 | tests/lab.test.mjs, tests/vehicle-geometry.test.mjs |
| STU-3D-006 | DRAFT | STU-FEAT-030 | tests/ux-accessibility.test.mjs, tests/viewport-cameras.test.mjs |
| STU-3D-007 | DRAFT | STU-FEAT-030 | tests/ux-accessibility.test.mjs, tests/viewport-cameras.test.mjs |
| STU-ARC-001 | DRAFT | STU-FEAT-001 | tests/next-studio.test.mjs |
| STU-ARC-002 | DRAFT | STU-FEAT-005 | tests/domain.test.mjs, tests/evidence.test.mjs, tests/next-studio.test.mjs |
| STU-ARC-003 | DRAFT | STU-FEAT-005 | tests/domain.test.mjs, tests/evidence.test.mjs, tests/next-studio.test.mjs |
| STU-ARC-004 | DRAFT | STU-FEAT-001, STU-FEAT-015 | tests/architecture-topology.test.mjs, tests/next-studio.test.mjs, tests/topology-workspace.test.mjs |
| STU-ARC-005 | DRAFT | STU-FEAT-005, STU-FEAT-015 | tests/architecture-topology.test.mjs, tests/domain.test.mjs, tests/evidence.test.mjs, tests/next-studio.test.mjs, tests/topology-workspace.test.mjs |
| STU-ARC-006 | DRAFT | STU-FEAT-001, STU-FEAT-015 | tests/architecture-topology.test.mjs, tests/next-studio.test.mjs, tests/topology-workspace.test.mjs |
| STU-ARC-007 | DRAFT | STU-FEAT-027 | tests/architecture-tradeoff.test.mjs |
| STU-SIG-001 | DRAFT | STU-FEAT-002 | tests/evidence.test.mjs, tests/vendor.test.mjs |
| STU-SIG-002 | DRAFT | STU-FEAT-002, STU-FEAT-016 | tests/derived-expression.test.mjs, tests/evidence.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs, tests/vendor.test.mjs |
| STU-SIG-003 | DRAFT | STU-FEAT-002, STU-FEAT-016 | tests/derived-expression.test.mjs, tests/evidence.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs, tests/vendor.test.mjs |
| STU-SIG-004 | DRAFT | STU-FEAT-037 | tests/signal-views.test.mjs |
| STU-SIG-005 | TESTED | STU-FEAT-019 | tests/vendor.test.mjs |
| STU-SIG-006 | DRAFT | STU-FEAT-016 | tests/derived-expression.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs |
| STU-SIG-007 | DRAFT | STU-FEAT-016, STU-FEAT-017 | tests/derived-expression.test.mjs, tests/lab.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs, tests/si-motion.test.mjs, tests/simulation-engine.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIG-008 | DRAFT | STU-FEAT-018 | tests/test_measurement_mdf.py |
| STU-SIG-009 | DRAFT | STU-FEAT-016 | tests/derived-expression.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs |
| STU-EXT-001 | DRAFT | STU-FEAT-002 | tests/evidence.test.mjs, tests/vendor.test.mjs |
| STU-EXT-002 | TESTED | STU-FEAT-002, STU-FEAT-012 | tests/contracts.test.mjs, tests/evidence.test.mjs, tests/vendor.test.mjs |
| STU-EXT-003 | DRAFT | STU-FEAT-022 | tests/extension-lifecycle.test.mjs |
| STU-EXT-004 | TESTED | STU-FEAT-021 | tests/evidence.test.mjs |
| STU-EXT-005 | DRAFT | STU-FEAT-022 | tests/extension-lifecycle.test.mjs |
| STU-EXT-006 | DRAFT | STU-FEAT-022 | tests/extension-lifecycle.test.mjs |
| STU-EXT-007 | DRAFT | STU-FEAT-023 | tests/package-discovery.test.mjs |
| STU-EXT-008 | DRAFT | STU-FEAT-024 | tests/extension-sdk-v1.test.mjs |
| STU-SIM-001 | TESTED | STU-FEAT-017 | tests/lab.test.mjs, tests/measurement.test.mjs, tests/si-motion.test.mjs, tests/simulation-engine.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIM-002 | TESTED | STU-FEAT-006, STU-FEAT-017 | tests/lab.test.mjs, tests/measurement.test.mjs, tests/si-motion.test.mjs, tests/simulation-engine.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIM-003 | TESTED | STU-FEAT-038 | tests/simulation-fidelity.test.mjs |
| STU-SIM-004 | TESTED | STU-FEAT-006, STU-FEAT-017 | tests/lab.test.mjs, tests/measurement.test.mjs, tests/si-motion.test.mjs, tests/simulation-engine.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIM-005 | TESTED | STU-FEAT-038 | tests/simulation-fidelity.test.mjs |
| STU-SIM-006 | TESTED | STU-FEAT-039 | tests/environment-models.test.mjs |
| STU-SIM-007 | TESTED | STU-FEAT-038 | tests/simulation-fidelity.test.mjs |
| STU-SDV-001 | DRAFT | STU-FEAT-012 | tests/contracts.test.mjs |
| STU-SDV-002 | DRAFT | STU-FEAT-014 | tests/cli.test.mjs, tests/desktop-workspace-layout.test.mjs, tests/native-development.test.mjs |
| STU-SDV-003 | TESTED | STU-FEAT-020 | tests/evidence.test.mjs, tests/lab.test.mjs |
| STU-SDV-004 | DRAFT | STU-FEAT-031 | tests/sdv-bindings.test.mjs |
| STU-TEST-001 | DRAFT | STU-FEAT-026 | tests/scenario-assertions.test.mjs, tests/scenario-regression.test.mjs |
| STU-TEST-002 | TESTED | STU-FEAT-010 | tests/evidence.test.mjs |
| STU-TEST-003 | DRAFT | STU-FEAT-025 | tests/simulation-adapters.test.mjs |
| STU-TEST-004 | DRAFT | STU-FEAT-026 | tests/scenario-assertions.test.mjs, tests/scenario-regression.test.mjs |
| STU-DATA-001 | TESTED | STU-FEAT-011, STU-FEAT-013 | tests/contracts.test.mjs, tests/next-studio.test.mjs, tests/project.test.mjs, tests/runtime-host-routing.test.mjs, tests/runtime-protocol.test.mjs |
| STU-DATA-002 | DRAFT | STU-FEAT-011, STU-FEAT-013 | tests/contracts.test.mjs, tests/next-studio.test.mjs, tests/project.test.mjs, tests/runtime-host-routing.test.mjs, tests/runtime-protocol.test.mjs |
| STU-DATA-003 | DRAFT | STU-FEAT-014 | tests/cli.test.mjs, tests/desktop-workspace-layout.test.mjs, tests/native-development.test.mjs |
| STU-DATA-004 | DRAFT | STU-FEAT-033 | tests/collaboration-credentials.test.mjs, tests/collaboration.test.mjs |
| STU-SAFE-001 | DRAFT | STU-FEAT-034 | tests/network-observations.test.mjs, tests/simulation-engine.test.mjs |
| STU-SAFE-002 | DRAFT | STU-FEAT-010 | tests/evidence.test.mjs |
| STU-SAFE-003 | DRAFT | STU-FEAT-013 | tests/contracts.test.mjs, tests/runtime-host-routing.test.mjs, tests/runtime-protocol.test.mjs |
| STU-SAFE-004 | DRAFT | STU-FEAT-028 | tests/security-events.test.mjs |
| STU-SAFE-005 | DRAFT | STU-FEAT-035 | tests/assistant-model-admission.test.mjs, tests/assistant-policy.test.mjs |
| STU-PERF-001 | DRAFT | STU-FEAT-036 | tests/interaction-budget.test.mjs, tests/performance-harness.test.mjs, tests/reference-performance.test.mjs |
| STU-PERF-002 | DRAFT | STU-FEAT-036 | tests/interaction-budget.test.mjs, tests/performance-harness.test.mjs, tests/reference-performance.test.mjs |
| STU-PERF-003 | DRAFT | STU-FEAT-009 | tests/licence.test.mjs |
| STU-DOC-001 | DRAFT | STU-FEAT-032 | none |
| STU-DOC-002 | DRAFT | STU-FEAT-032 | none |
| STU-DOC-003 | TESTED | STU-FEAT-032 | none |

Evidence remains per-requirement in the register; a test listed here exercises code that the requirement describes, and is not by itself a verdict.
