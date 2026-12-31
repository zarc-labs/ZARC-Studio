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
| 007 | Local requirement draft creation/edit/remove, link hierarchy, comments, local freeze/reopen and revision history; canonical ReqIF draft import/export; controlled feature register and filtered trace export | Controlled baseline decision and ReqIF browser verification |
| 008 | Baseline, upstream inventory and candidate applicability display | Independent acceptance and review |
| 009 | Existing project validator retained | Dependency admission and build evidence |
| 010 | Evidence source labels | Full provenance and claims review |
| 011 | Portable configuration and multi-project create, switch, close, import/export; staged architecture restore with exact configuration guard; curated templates, exact duplication, staged manifest/archive admission and declared asset resolution | Native persistence, asset reference persistence, local recovery and browser tests |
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
| 026 | Determinism check, bounded scenario assertions via worker batch runner, editable authored scenarios, cancellation, parameter sweeps and campaign comparison/export | Broader regression packages and UI validation |
| 027 | Explicit declared wiring, CPU, cost and energy assumptions; template and active configuration review | Remaining specialized engineering trade-off workflows |
| 028 | Baseline unchanged | Existing record review scope |
| 029 | Import/shape inspection and export of recorded release metadata; baseline locked inventory and candidate declarations distinguished | Controlled final release issuance not migrated |
| 030 | Keyboard topology, native command dialog, skip link, text scale, reduced motion and contrast, split panes and 13 existing language catalogs through shared React context for navigation and 71 additional catalog-matched controls | Remaining untranslated panel strings, RTL layout and accessibility/browser tests |
| 031 | Canonical retained identity-based virtual sensor, actuator and cockpit binding declarations; resolve retained samples | Binding persistence and full cockpit presentation |
| 032 | Candidate scope documented | Complete audience help and status mapping |
| 033 | Local configuration import/export | Local collaboration workflow parity |
| 034 | No physical write surface introduced | Existing physical observation workflow parity and review |
| 035 | Deterministic local advisory panel | Complete contextual assistant workflows |
| 036 | Bounded browser frame interval probe using actual requestAnimationFrame samples and declared limits | Repeatable host-qualified benchmark evidence; probe not yet run |
| 037 | Domain-local synchronized signal windows, replay, search, thresholds, histogram, scatter, moving average and explicitly aligned summary comparison | Full interactive visual and native observation parity |
| 038 | Reference educational model | Full fidelity model and scenario contracts |
| 039 | Deterministic generation, staged JSON environment/scene import/export and editing, heightmap replacement, derived road lane/surface normalization, full-width road ribbons, centered terrain geometry, lane paths, weather schedule and declared condition export, schematic scene markers and weather lighting/visibility preview | Exact geometry/material fidelity, persistent weather within project schema, interactive graphical editing and browser verification |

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


## Further implementation and validation — 2026-12-31

The candidate gained canonical ReqIF draft exchange, curated project templates, duplication and staged portable manifests/archives, worker-based scenario batch and parameter-sweep execution, authored scenario editing, validated environment document exchange and schematic object rendering, and shell navigation backed by the existing locale catalogs. Project manifests declare assets without copying files or permanently binding imported asset references to a project. No physical fidelity is claimed for the schematic environment objects. Full panel localization is not claimed.

The local retained-domain snapshot returned 75/75 passing tests covering project lifecycle, procedural environment generation/validation/serialization/conditions, scenario document/simulation and existing locale catalog parity. This is separate from frontend verification and does not establish feature or perspective parity. A diagnostic-only compilation identified an inferred archive option mismatch; the caller was corrected without modifying the canonical domain API. No real dependency-resolved build or browser validation has been completed. The old product entrypoint remains until verified cutover.


## Further environment and localization work — 2026-12-31

The environment editor now stages canonical documents, admits a bounded heightmap, regenerates derived lane and surface declarations, validates and applies through the retained project transaction, and exchanges environment-scene documents with condition and weather-scheduler declarations. The renderer translates centred terrain coordinates at its own boundary and constructs full-width road ribbons without changing the retained simulation domain. Conditions affect illustrative viewport lighting and fog, not the existing simulation run unless expressly supplied through its contract. Weather is maintained in the active viewport session and portable scene export; it is not newly persisted in the project schema. Buildings and other objects remain schematic.

The 13 authored interface catalogs are shared via React context. An additional 71 static control labels in 12 candidate workspaces use the catalog keys; unchanged technical IDs, option values, user data and unmatched text retain their original presentation. All 13 retained locale modules contain 1,220 catalog keys, but this count does not establish full candidate translation coverage.

Focused local run: 36/36 tests passed across the candidate test suites and retained environment generation, validation, serialization, condition and catalog parity suites. The two new environment-editor tests exercise candidate normalization, heightmap admission and full-width road geometry. `npm run build` exited 1 because the local dependency-resolved `tsc` executable is absent. A diagnostic-only check identified an inferred scheduler script input type and the caller was corrected; the actual framework build and browser journeys remain NOT RUN. The legacy entrypoint is not removed or represented as a successful cutover.
