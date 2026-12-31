# Feature and perspective migration register

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

This is an implementation tracking record, not a feature verdict. Baseline requirements and feature registers stay unchanged. All new UI behavior remains NOT RUN until the application is built and its browser journeys execute.

## Workspace surfaces

All 11 top-level pages now have candidate React implementations: Vehicle, Architecture, Hardware, Software, Simulation, Measurement, Diagnostics, Requirements, Verification, Project, Assistant. All 20 named preset IDs are read from the existing perspective descriptor. Only the primary page is applied; tab/split/panel and preset-specific parity remain open. Comparison is an additional M4 view.

## Feature-by-feature coverage

| Feature | Candidate migrated behavior | Remaining before full parity |
| --- | --- | --- |
| 001 | Shared shell, project selection, all page entry points | Docked layout, presets, accessibility journeys |
| 002 | Declarative package admission | Vendor input workflows |
| 003 | Babylon authored vehicle geometry and controller view | Texture/material fidelity, scene tools and verification |
| 004 | Existing bounded GLTF/GLB parser, digest and mesh rendering | Texture fidelity, anchor workflows and verification |
| 005 | Validated placement, undo/redo | Full connection/scene transactions |
| 006 | Reference simulation | Full coordinator controls |
| 007 | Requirement and feature register display | All existing admission and baseline decision workflows |
| 008 | Baseline records visible | Full upstream reconciliation review |
| 009 | Existing project validator retained | Dependency admission and build evidence |
| 010 | Evidence source labels | Full provenance and claims review |
| 011 | Portable configuration import/export | Multi-project lifecycle, recovery, native persistence |
| 012 | Existing contracts preserved | Native adapter UI parity |
| 013 | Existing baseline unchanged | Separate authorization review |
| 014 | Browser candidate | Existing desktop/service workflows |
| 015 | Topology and resource comparison | Detailed topology inspection |
| 016 | Reference recording only | Existing measurement workflow parity |
| 017 | Reference scenario and recording replay | Full scenario coordination and native observation |
| 018 | Not migrated | Optional MDF exchange |
| 019 | Not migrated | Vendor signal import |
| 020 | Placement and unavailable-service display | Full virtual service inventory |
| 021 | Declarative package install/remove | Entire extension workflow and review |
| 022 | Declarative lifecycle subset | Version coexistence and discovery |
| 023 | Not migrated | Offline package discovery |
| 024 | Existing SDK retained | SDK workflow parity |
| 025 | Reference model fidelity label | Adapter descriptor UI |
| 026 | Determinism check | Scenario assertions and regression packages |
| 027 | Reference architecture comparison | Complete trade-off assumptions and metrics |
| 028 | Baseline unchanged | Existing record review scope |
| 029 | Existing record artifacts retained | Release manifest workflow |
| 030 | Keyboard-capable topology and labels | Accessibility, localization, viewport contracts |
| 031 | Reference signal and source display | Full binding workflow |
| 032 | Candidate scope documented | Complete audience help and status mapping |
| 033 | Local configuration import/export | Local collaboration workflow parity |
| 034 | No physical write surface introduced | Existing physical observation workflow parity and review |
| 035 | Deterministic local advisory panel | Complete contextual assistant workflows |
| 036 | Not measured | Performance budget and repeatable benchmark evidence |
| 037 | Recording data and selected signal plot | Full synchronized multi-signal views |
| 038 | Reference educational model | Full fidelity model and scenario contracts |
| 039 | Deterministic environment generation, clear and terrain view | Remaining environment rendering and editing |

No entries in this register claim completed feature parity. The existing UI is retained on this development branch until all required replacement behavior is proven. It must not be presented as a completed clean-sheet production release.

See [V0-USE-CASES.md](V0-USE-CASES.md) for the separate v0 migration inventory. The Genesis fixture laboratory has been integrated into the new application shell without the old Next.js UI.
