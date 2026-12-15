# Studio product features

Published by `tools/features.py` from `requirements/features.json`, the Studio requirement register and the recorded upstream baseline. A feature is a proposed Studio capability; it does not raise a requirement verdict and it never claims upstream approval.

## Features

| Identifier | Feature | State | Requirements | Baseline records | Tests |
| --- | --- | --- | --- | --- | --- |
| STU-FEAT-001 | Unified vehicle-centric Studio workspace | IMPLEMENTED | 5 | none | 1 |
| STU-FEAT-002 | Declarative vendor signal admission | IMPLEMENTED | 5 | ZARC-ENG-001 | 2 |
| STU-FEAT-003 | Virtual Lab viewport | IMPLEMENTED | 2 | none | 1 |
| STU-FEAT-004 | Bounded local glTF and GLB import | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-005 | Reversible architecture transactions | IMPLEMENTED | 3 | none | 3 |
| STU-FEAT-006 | Fixed-step reference dynamics | IMPLEMENTED | 2 | none | 1 |
| STU-FEAT-007 | Register and baseline gates | TESTED | 3 | none | 3 |
| STU-FEAT-008 | Upstream baseline reconciliation | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-009 | Dependency licence admission | TESTED | 1 | none | 1 |
| STU-FEAT-010 | Evidence separation and honest claims | TESTED | 3 | none | 1 |
| STU-FEAT-011 | Portable project lifecycle | IMPLEMENTED | 2 | none | 2 |
| STU-FEAT-012 | Shared native contracts | PROPOSED | 3 | none | 0 |
| STU-FEAT-013 | Opaque-grant native protocol | PROPOSED | 3 | none | 0 |
| STU-FEAT-014 | Admitted desktop and service layers | PROPOSED | 3 | none | 0 |
| STU-FEAT-015 | Declared topology inspection and comparison | IMPLEMENTED | 3 | ZARC-VER-024 | 2 |
| STU-FEAT-016 | Bounded native measurement and observation | IMPLEMENTED | 5 | ZARC-ADOPT-046 | 2 |
| STU-FEAT-017 | Deterministic reference execution and offline replay | IMPLEMENTED | 3 | ZARC-ADOPT-047 | 3 |
| STU-FEAT-018 | Optional MDF measurement exchange | IMPLEMENTED | 1 | ZARC-CON-033 | 1 |
| STU-FEAT-019 | Raw and decoded vendor signal admission | IMPLEMENTED | 1 | none | 1 |
| STU-FEAT-020 | Virtual service placement and unavailable functions | IMPLEMENTED | 1 | none | 2 |
| STU-FEAT-021 | Declarative extension execution boundary | IMPLEMENTED | 1 | none | 1 |

All 21 features name at least one Studio requirement and one supporting document; 5 claim applicability to a recorded baseline record out of 426 available identifiers.

## Notes

- STU-FEAT-001: Supersedes retired 0.1 Canvas frontend. New browser verification pending; historical evidence does not establish parity.
- STU-FEAT-002: Maps to ZARC-ENG-001 only for provenance and owner retention of imported facts.
- STU-FEAT-003: Existing Babylon engine and authored reference geometry reused in the new application. Current viewport execution remains unverified.
- STU-FEAT-004: Admission is structural; imported assets remain synthetic and untrusted.
- STU-FEAT-005: Validated transaction model reused by the new application. New UI parity not yet independently verified.
- STU-FEAT-006: Reference profile only; no tire, thermal or co-simulation model is claimed.
- STU-FEAT-007: This feature is tooling only; it cannot approve a requirement or an upstream baseline.
- STU-FEAT-008: Records the baseline; does not claim upstream approval, which remains PENDING with no signer.
- STU-FEAT-009: Studio has no LICENSE file of its own; this gate records what is consumed, not what Studio grants.
- STU-FEAT-010: The agent records internal evidence only; acceptance needs a named owner.
- STU-FEAT-011: New multi-project and explicit native storage paths supersede historical browser smoke; new browser journeys not yet executed.
- STU-FEAT-012: core/contracts.mjs and tests/contracts.test.mjs are written but not executed, so the capability stays a proposal; the field set, not a consumer, decides what is admitted.
- STU-FEAT-013: No Electron dependency, no path or shell argument and no renderer-issued grant is admitted; cancellation is reported as a request, never as an achieved pass.
- STU-FEAT-014: The layers are admitted ahead of their files; no desktop, service or CLI file exists yet, and the Electron bare specifier stays unadmitted until a real desktop module needs it.
- STU-FEAT-015: Declared graph comparison only; no independent comparison to two exact upstream deployment configurations or physical wiring evidence.
- STU-FEAT-016: Candidate observation acquisition only; no complete topology reconciliation, physical telemetry qualification or paired execution verdict asserted here.
- STU-FEAT-017: Reference simulation and retained recording only; complete controlled seed, benign fault replay, and physical correlation remain open.
- STU-FEAT-018: Selected optional MDF profile only, not full DBC/ARXML/TDF/ODX support, general MDF import, standards conformity or product acceptance.
  - Task scope: MCL-032, MCL-039. Optional MDF writer and independent-reader evaluation contributes to MDF export and independent-reader interoperability tasks, not every adapter linked to STU-SIG-008.
- STU-FEAT-019: Limited to admitted vendor definitions and existing fixtures; no generalized diagnostic decoding.
- STU-FEAT-020: Declared virtual configuration, not measured production service placement.
- STU-FEAT-021: Static and internal fixture scope; does not establish a qualified third-party sandbox.
  - Task scope: EXT-010. The declarative execution boundary contributes to extension isolation. Extension signature verification is a separate task not established by this feature.

## Requirement-to-feature-to-test matrix

Every Studio requirement appears once. A requirement without a feature is planned work, not an implemented capability.

| Requirement | Status | Feature | Tests |
| --- | --- | --- | --- |
| STU-GOV-001 | TESTED | STU-FEAT-007 | tests/baseline.test.mjs, tests/requirements.test.mjs, tests/tasks.test.mjs |
| STU-GOV-002 | TESTED | STU-FEAT-007 | tests/baseline.test.mjs, tests/requirements.test.mjs, tests/tasks.test.mjs |
| STU-GOV-003 | DRAFT | STU-FEAT-008 | tests/baseline.test.mjs |
| STU-GOV-004 | DRAFT | STU-FEAT-007 | tests/baseline.test.mjs, tests/requirements.test.mjs, tests/tasks.test.mjs |
| STU-GOV-005 | DRAFT | no feature | none |
| STU-UX-001 | DRAFT | STU-FEAT-001, STU-FEAT-014 | tests/next-studio.test.mjs |
| STU-UX-002 | DRAFT | no feature | none |
| STU-UX-003 | DRAFT | no feature | none |
| STU-UX-004 | DRAFT | STU-FEAT-012 | none |
| STU-UX-005 | DRAFT | STU-FEAT-001, STU-FEAT-010, STU-FEAT-016 | tests/evidence.test.mjs, tests/measurement.test.mjs, tests/next-studio.test.mjs, tests/runtime-native-measurement.test.mjs |
| STU-3D-001 | DRAFT | no feature | none |
| STU-3D-002 | DRAFT | STU-FEAT-003 | tests/lab.test.mjs |
| STU-3D-003 | DRAFT | STU-FEAT-004 | tests/gltf.test.mjs |
| STU-3D-004 | DRAFT | no feature | none |
| STU-3D-005 | DRAFT | STU-FEAT-003 | tests/lab.test.mjs |
| STU-3D-006 | DRAFT | no feature | none |
| STU-3D-007 | DRAFT | no feature | none |
| STU-ARC-001 | TESTED | STU-FEAT-001 | tests/next-studio.test.mjs |
| STU-ARC-002 | DRAFT | STU-FEAT-005 | tests/domain.test.mjs, tests/evidence.test.mjs, tests/next-studio.test.mjs |
| STU-ARC-003 | DRAFT | STU-FEAT-005 | tests/domain.test.mjs, tests/evidence.test.mjs, tests/next-studio.test.mjs |
| STU-ARC-004 | DRAFT | STU-FEAT-001, STU-FEAT-015 | tests/architecture-topology.test.mjs, tests/next-studio.test.mjs, tests/topology-workspace.test.mjs |
| STU-ARC-005 | DRAFT | STU-FEAT-005, STU-FEAT-015 | tests/architecture-topology.test.mjs, tests/domain.test.mjs, tests/evidence.test.mjs, tests/next-studio.test.mjs, tests/topology-workspace.test.mjs |
| STU-ARC-006 | DRAFT | STU-FEAT-001, STU-FEAT-015 | tests/architecture-topology.test.mjs, tests/next-studio.test.mjs, tests/topology-workspace.test.mjs |
| STU-ARC-007 | DRAFT | no feature | none |
| STU-SIG-001 | DRAFT | STU-FEAT-002 | tests/evidence.test.mjs, tests/vendor.test.mjs |
| STU-SIG-002 | DRAFT | STU-FEAT-002, STU-FEAT-016 | tests/evidence.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs, tests/vendor.test.mjs |
| STU-SIG-003 | DRAFT | STU-FEAT-002, STU-FEAT-016 | tests/evidence.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs, tests/vendor.test.mjs |
| STU-SIG-004 | DRAFT | no feature | none |
| STU-SIG-005 | TESTED | STU-FEAT-019 | tests/vendor.test.mjs |
| STU-SIG-006 | DRAFT | STU-FEAT-016 | tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs |
| STU-SIG-007 | DRAFT | STU-FEAT-016, STU-FEAT-017 | tests/lab.test.mjs, tests/measurement.test.mjs, tests/runtime-native-measurement.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIG-008 | DRAFT | STU-FEAT-018 | tests/test_measurement_mdf.py |
| STU-SIG-009 | DRAFT | no feature | none |
| STU-EXT-001 | DRAFT | STU-FEAT-002 | tests/evidence.test.mjs, tests/vendor.test.mjs |
| STU-EXT-002 | TESTED | STU-FEAT-002, STU-FEAT-012 | tests/evidence.test.mjs, tests/vendor.test.mjs |
| STU-EXT-003 | DRAFT | no feature | none |
| STU-EXT-004 | TESTED | STU-FEAT-021 | tests/evidence.test.mjs |
| STU-EXT-005 | DRAFT | no feature | none |
| STU-EXT-006 | DRAFT | no feature | none |
| STU-EXT-007 | DRAFT | no feature | none |
| STU-EXT-008 | DRAFT | no feature | none |
| STU-SIM-001 | DRAFT | no feature | none |
| STU-SIM-002 | DRAFT | STU-FEAT-006, STU-FEAT-017 | tests/lab.test.mjs, tests/measurement.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIM-003 | DRAFT | no feature | none |
| STU-SIM-004 | DRAFT | STU-FEAT-006, STU-FEAT-017 | tests/lab.test.mjs, tests/measurement.test.mjs, tools/replay-browser-smoke.mjs |
| STU-SIM-005 | DRAFT | no feature | none |
| STU-SIM-006 | DRAFT | no feature | none |
| STU-SIM-007 | DRAFT | no feature | none |
| STU-SDV-001 | DRAFT | STU-FEAT-012 | none |
| STU-SDV-002 | DRAFT | STU-FEAT-014 | none |
| STU-SDV-003 | TESTED | STU-FEAT-020 | tests/evidence.test.mjs, tests/lab.test.mjs |
| STU-SDV-004 | DRAFT | no feature | none |
| STU-TEST-001 | DRAFT | no feature | none |
| STU-TEST-002 | TESTED | STU-FEAT-010 | tests/evidence.test.mjs |
| STU-TEST-003 | DRAFT | no feature | none |
| STU-TEST-004 | DRAFT | no feature | none |
| STU-DATA-001 | TESTED | STU-FEAT-011, STU-FEAT-013 | tests/next-studio.test.mjs, tests/project.test.mjs |
| STU-DATA-002 | DRAFT | STU-FEAT-011, STU-FEAT-013 | tests/next-studio.test.mjs, tests/project.test.mjs |
| STU-DATA-003 | DRAFT | STU-FEAT-014 | none |
| STU-DATA-004 | DRAFT | no feature | none |
| STU-SAFE-001 | DRAFT | no feature | none |
| STU-SAFE-002 | DRAFT | STU-FEAT-010 | tests/evidence.test.mjs |
| STU-SAFE-003 | DRAFT | STU-FEAT-013 | none |
| STU-SAFE-004 | DRAFT | no feature | none |
| STU-SAFE-005 | DRAFT | no feature | none |
| STU-PERF-001 | DRAFT | no feature | none |
| STU-PERF-002 | DRAFT | no feature | none |
| STU-PERF-003 | DRAFT | STU-FEAT-009 | tests/licence.test.mjs |
| STU-DOC-001 | DRAFT | no feature | none |
| STU-DOC-002 | DRAFT | no feature | none |
| STU-DOC-003 | TESTED | no feature | none |

Evidence remains per-requirement in the register; a test listed here exercises code that the requirement describes, and is not by itself a verdict.
