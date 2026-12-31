# Feature and perspective migration register

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

This is an implementation tracking record, not a feature verdict. Baseline requirements and feature registers stay unchanged. All new UI behavior remains NOT RUN until the application is built and its browser journeys execute.

## Workspace surfaces

All 11 top-level pages now have candidate React implementations: Vehicle, Architecture, Hardware, Software, Simulation, Measurement, Diagnostics, Requirements, Verification, Project, Assistant. All 20 named preset IDs are read from the existing perspective descriptor. Primary page, tab navigation, explorer/inspector visibility, related-page navigation and metrics visibility are applied; true split layout and preset-specific parity remain open. Comparison is an additional M4 view.

## Feature-by-feature coverage

| Feature | Candidate migrated behavior | Remaining before full parity |
| --- | --- | --- |
| 001 | Shared shell, project selection, all page entry points, role focus, command palette, panel toggles | Docked split layout and browser accessibility journeys |
| 002 | Declarative package admission and local manifest discovery | Full vendor workflow validation |
| 003 | Babylon authored vehicle geometry, controller view, top view, body hide, 2D topology fallback | Browser fidelity and selection verification |
| 004 | Existing bounded GLTF/GLB parser, digest, embedded material maps and anchor display | Texture sampler and anchor persistence parity; browser verification |
| 005 | Validated service placement, links and scene creation/transforms/deletion, undo/redo | Remaining scene transaction types |
| 006 | Reference simulation and fixed-step transport with recorder | Native provider and continuity browser validation |
| 007 | Requirement draft and feature register, filtered controlled trace export | All existing admission and baseline decision workflows |
| 008 | Baseline, upstream inventory and candidate applicability display | Independent acceptance and review |
| 009 | Existing project validator retained | Dependency admission and build evidence |
| 010 | Evidence source labels | Full provenance and claims review |
| 011 | Portable configuration and multi-project create, switch, close, import/export | Recovery and native persistence |
| 012 | Existing contracts preserved | Native adapter UI parity |
| 013 | Existing baseline unchanged | Separate authorization review |
| 014 | Browser candidate | Existing desktop/service workflows |
| 015 | Topology, resource comparison and dependency paths | Detailed graph inspection and visual parity |
| 016 | Reference and imported recording, multi-signal synchronized cursor and replay | Remaining measurement workflows and browser validation |
| 017 | Reference scenario, fixed-step recording and simulated scenario campaigns | Native observation |
| 018 | Not migrated | Optional MDF exchange |
| 019 | Bounded vendor capture import against installed declaration | Additional vendor families and verification |
| 020 | Placement and unavailable-service display | Full virtual service inventory |
| 021 | Declarative package install/remove | Entire extension workflow and review |
| 022 | Declarative lifecycle and local discovery | Version coexistence |
| 023 | Offline file-selected manifest discovery | Browser workflow validation |
| 024 | Existing SDK retained | SDK workflow parity |
| 025 | SIL/MIL/HIL metadata declaration display and export | Provider and fidelity workflow parity |
| 026 | Determinism check, bounded scenario assertions via batch runner and campaign comparison/export | Broader regression packages and UI validation |
| 027 | Reference architecture comparison | Complete trade-off assumptions and metrics |
| 028 | Baseline unchanged | Existing record review scope |
| 029 | Existing record artifacts retained | Release manifest workflow |
| 030 | Keyboard-capable topology, command palette, labels and panel controls | Full accessibility, localization and viewport contracts |
| 031 | Reference signal and source display | Full binding workflow |
| 032 | Candidate scope documented | Complete audience help and status mapping |
| 033 | Local configuration import/export | Local collaboration workflow parity |
| 034 | No physical write surface introduced | Existing physical observation workflow parity and review |
| 035 | Deterministic local advisory panel | Complete contextual assistant workflows |
| 036 | Not measured | Performance budget and repeatable benchmark evidence |
| 037 | Recording replay, multiple independently scaled plots on shared cursor, filtered trace | Cross-clock alignment and browser verification |
| 038 | Reference educational model | Full fidelity model and scenario contracts |
| 039 | Deterministic environment generation, terrain, roads and bounding-box buildings | Remaining terrain assets, traffic objects and environment editing |

No entries in this register claim completed feature parity. The existing UI is retained on this development branch until all required replacement behavior is proven. It must not be presented as a completed clean-sheet production release.

See [V0-USE-CASES.md](V0-USE-CASES.md) for the separate v0 migration inventory. The Genesis fixture laboratory has been integrated into the new application shell without the old Next.js UI.

## Focused domain evidence (2026-12-31 continuation)

`next/tests/workbench-lifecycle.test.mjs`: 3/3 tests passed against the local retained-domain snapshot (fixed logical step/recording, scene transaction/undo, portable multi-project lifecycle). These are not browser UI tests. React/TypeScript build, dependency lock, end-to-end testing, performance measurement and final legacy-removal gate remain NOT RUN. No new dependency or CI topology change was introduced in this continuation.
