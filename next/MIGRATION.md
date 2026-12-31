# Feature and perspective migration register

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

This is an implementation tracking record, not a feature verdict. Baseline requirements and feature registers stay unchanged. All new UI behavior remains NOT RUN until the application is built and its browser journeys execute.

## Workspace surfaces

All 11 top-level pages now have candidate React implementations: Vehicle, Architecture, Hardware, Software, Simulation, Measurement, Diagnostics, Requirements, Verification, Project, Assistant. All 20 named preset IDs are read from the existing perspective descriptor. Primary page, tabs, responsive horizontal/vertical split, explorer/inspector visibility, metrics visibility and retained single-instance workspace state are applied; exact preset-specific functional parity remains open. Comparison is an additional M4 view.

## Feature-by-feature coverage

| Feature | Candidate migrated behavior | Remaining before full parity |
| --- | --- | --- |
| 001 | Shared shell, all page entry points, role focus, command palette, responsive split and panel toggles | Browser accessibility journeys and exact legacy docking parity |
| 002 | Declarative package admission and local manifest discovery | Full vendor workflow validation |
| 003 | Babylon authored vehicle geometry, controller view, top view, body hide, 2D topology fallback | Browser fidelity and selection verification |
| 004 | Existing bounded GLTF/GLB parser, digest, embedded material maps and anchor display | Texture sampler and anchor persistence parity; browser verification |
| 005 | Validated service placement, links and scene editing: hierarchy, transform/snap, groups, duplication, clipboard, layers, material/collision declarations, metadata/tags, undo/redo | Browser workflows; remaining geometry and visual fidelity |
| 006 | Reference simulation and fixed-step transport with recorder | Native provider and continuity browser validation |
| 007 | Local requirement draft creation/edit/remove, link hierarchy, comments, local freeze/reopen and revision history; controlled feature register and filtered trace export | Controlled baseline decision and ReqIF workflows |
| 008 | Baseline, upstream inventory and candidate applicability display | Independent acceptance and review |
| 009 | Existing project validator retained | Dependency admission and build evidence |
| 010 | Evidence source labels | Full provenance and claims review |
| 011 | Portable configuration and multi-project create, switch, close, import/export; staged architecture restore with exact configuration guard | Native persistence and local recovery |
| 012 | Existing contracts preserved | Native adapter UI parity |
| 013 | Existing baseline unchanged | Separate authorization review |
| 014 | Browser candidate | Existing desktop/service workflows |
| 015 | Topology, resource comparison, per-controller dependency inspection and full architecture inspection | Exact legacy graph and selected-link interaction parity |
| 016 | Reference and imported canonical recording, JSON/CSV exchange, synchronized windows and retained analyses | Native measurement provider observation integration |
| 017 | Reference scenario, fixed-step recording and simulated scenario campaigns | Native observation |
| 018 | Existing bounded MDF4 virtual-only reader and decoded inspection export | Optional host MDF exchange and browser verification |
| 019 | Bounded vendor capture import against installed declaration | Additional vendor families and verification |
| 020 | Placement and unavailable-service display | Full virtual service inventory |
| 021 | Declarative lifecycle plan and exact project commit, no executable capability | Full external workflow parity |
| 022 | Staged install, enable, disable, update, rollback, version records, declared conversion mapping, uninstall and authoritative enabled-set commit | Persistent lifecycle records across project sessions and validation |
| 023 | Local manifest discovery integrated into lifecycle plan | Browser validation |
| 024 | Existing SDK retained | SDK workflow parity |
| 025 | SIL/MIL/HIL metadata declaration display and export | Provider and fidelity workflow parity |
| 026 | Determinism check, bounded scenario assertions via batch runner and campaign comparison/export | Broader regression packages and UI validation |
| 027 | Explicit declared wiring, CPU, cost and energy assumptions; template and active configuration review | Remaining specialized engineering trade-off workflows |
| 028 | Baseline unchanged | Existing record review scope |
| 029 | Import/shape inspection and export of recorded release metadata; baseline locked inventory and candidate declarations distinguished | Controlled final release issuance not migrated |
| 030 | Keyboard topology, native command dialog, skip link, text scale, reduced motion and contrast, split panes | Full localization/accessibility/browser tests |
| 031 | Canonical retained identity-based virtual sensor, actuator and cockpit binding declarations; resolve retained samples | Binding persistence and full cockpit presentation |
| 032 | Candidate scope documented | Complete audience help and status mapping |
| 033 | Local configuration import/export | Local collaboration workflow parity |
| 034 | No physical write surface introduced | Existing physical observation workflow parity and review |
| 035 | Deterministic local advisory panel | Complete contextual assistant workflows |
| 036 | Bounded browser frame interval probe using actual requestAnimationFrame samples and declared limits | Repeatable host-qualified benchmark evidence; probe not yet run |
| 037 | Domain-local synchronized signal windows, replay, search, thresholds, histogram, scatter, moving average and explicitly aligned summary comparison | Full interactive visual and native observation parity |
| 038 | Reference educational model | Full fidelity model and scenario contracts |
| 039 | Deterministic environment generation, terrain, roads and bounding-box buildings | Remaining terrain assets, traffic objects and environment editing |

No entries in this register claim completed feature parity. The existing UI is retained on this development branch until all required replacement behavior is proven. It must not be presented as a completed clean-sheet production release.

See [V0-USE-CASES.md](V0-USE-CASES.md) for the separate v0 migration inventory. The Genesis fixture laboratory has been integrated into the new application shell without the old Next.js UI.

## Focused domain evidence (2026-12-31 continuation)

`next/tests/workbench-lifecycle.test.mjs`: 3/3 tests passed against the local retained-domain snapshot (fixed logical step/recording, scene transaction/undo, portable multi-project lifecycle). These are not browser UI tests. React/TypeScript build, dependency lock, end-to-end testing, performance measurement and final legacy-removal gate remain NOT RUN. No new dependency or CI topology change was introduced in this continuation.

## 2026-12-31 continuation: verification and cutover disposition

- Local retained-domain suite: 61/61 pass across architecture tradeoffs, extension lifecycle, canonical measurement analysis, SDV bindings, synchronized signal views, scene hierarchy/tags and accessibility model. Local baseline snapshot: `b7b40c345c79df1d551914f4f7da98b6f9f77e61`; the tests are not a browser or release verdict.
- The available IDE TypeScript 6.0.0-dev compiler reported no syntax diagnostics in 18 candidate TypeScript/TSX files at the first scan. An additional diagnostic-only compilation using temporary local declarations for the unavailable React/Vite types returned exit 0 after fixing model-boundary issues, including the final requirements and software architecture additions. Temporary declarations were deleted and not committed. This is not a real dependency-resolved type check or build.
- npm registry resolution failed with ENOTFOUND for registry.npmjs.org. React/Vite/TypeScript dependency resolution, lock generation, actual frontend build, browser journeys, host benchmarks and replacement product entrypoint validation remain NOT RUN. The repository's dependency and product cutover policy remains unchanged; no owner approval record was fabricated.
- See [SOURCE-DISPOSITION.md](SOURCE-DISPOSITION.md) for the read-only inventory and non-destructive cutover blockers. Superseded root UI and entrypoints have not been removed because the replacement is still incomplete and unverified.

The Software workspace adds validated declarative software architecture analysis and application-instance projection using the existing model, without external execution. The local requirement freeze action requires an explicit user reviewer name and rationale and remains LOCAL REVIEW ONLY. No controlled release or baseline was approved.
