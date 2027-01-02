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
| 011 | Portable configuration and multi-project create, switch, close, import/export; staged architecture restore with exact configuration guard; curated templates, exact duplication, staged manifest/archive admission and declared asset resolution | Native persistence, complete asset reference durability and broader browser tests; see executable continuation |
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

## Executable candidate continuation — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. No human reviewer, approver, release verdict or qualification was supplied. Source baseline: `05077577ddcc516cd1e7cef4363b38a6c98085fa`.

Implemented in the candidate:

| Feature | Implementation and trace | Status / extent |
| --- | --- | --- |
| 001 | Apply the canonical perspective split direction and ratio as well as primary page, secondary page and panel visibility; prevent legacy coverage notes from implying a migrated capability. Responsive logical layout improvements in `main.tsx` and `style.css`. | Implemented; exact legacy nested docking, keyboard interaction and broader user journeys remain open. |
| 006, 016 | Retained fixed-step recorder's explicit measurement action now opens the Measurement workspace with that recording rather than only setting hidden state. | Candidate implementation; native transport and full recording parity remain open. |
| 011, 033 | `workspace-recovery.mjs`, `workspace-recovery-panel.tsx`, and the central transaction call reuse the existing bounded `createWorkspaceRecovery` contract. Opt-in only, explicit preview/restore/delete, observed stale-copy refusal, confirmed writes, and failure status separate from engineering transaction outcome. `domain.ts` retains validated asset declarations per open project, imports and duplicates them, and keeps independent references across selection, without adding schema fields. Export a manifest/archive to persist those references; configuration-only recovery deliberately excludes them. Unicode-normalized name conflicts are refused before changing the project. | Implemented and focused domain tests pass. Native persistence, scratch/session data and durable asset storage beyond manifest/archive export remain open. |
| 015 | `Topology` filters declared network/power connections, supports keyboard and pointer link selection, presents accessible endpoint and kind details and uses non-identical visual link encodings. | Implemented in candidate; no measured traffic or electricity is implied. Legacy dependency/graph parity remains open. |
| 030 | `locale-preference.mjs` uses the existing allowlisted locale IDs and compatible language preference slot; reports storage failure, preserves selected language, mirrors logical borders and handles medium-width hidden-panel layouts. Recovery controls reuse existing catalog keys where matched. | All 13 language preference values exercised in tests; full translation coverage, native terminology review and complete accessibility remain open. |
| 036 | Babylon is loaded only when Vehicle is mounted; suspense and a renderer-load error boundary protect the other workspaces. Locale lazy imports exclude non-catalog modules. | Production build and bundle measurement executed; host-qualified performance suite and hardware WebGPU remain open. |

Validation method: the workspace was not a Git checkout. Exact remote HEAD files required by the candidate and its static import closure were retrieved through the GitHub connector, not a reconstruction of missing source. This focused source subset does not support full repository generated-publication or packaging verification.

- Node v24.24.0, npm 11.21.3. Actual registry install of the existing candidate manifest succeeded, without adding dependencies. An uncommitted candidate lock was generated by npm (`sha256 9dc006d159d1ecf399e8dc0a6ff1799c146378973b12027e409c72aaf6aec418`); `npm ci --ignore-scripts` succeeded using those local bytes. The controlled dependency/lockfile decision and commit remain outstanding under AGENTS.md; this is not yet a clean-clone reproducibility verdict.
- `npm test`: 18/18 focused candidate tests passed, including six added tests in the existing candidate suites. No root suite or manifest generator was claimed executed; no test was disabled.
- `npm run build`: actual TypeScript 5.7.3 compilation and Vite 6.1.0 production bundle passed. Vite transformed 133 modules. The initial minified JS fell from 7,822.27 kB (1,774.18 kB gzip) in the pre-lazy candidate build to 970.00 kB (263.36 kB gzip); the separate viewport chunk is 6,836.11 kB (1,506.91 kB gzip). These are actual tool-reported bundle bytes, not runtime performance measurements. The oversized-chunk warning remains open.
- `next/tests/browser-recovery-smoke.py`: passed in isolated headless Chromium 158.0.8127.0 (temporary test-only @sparticuz/chromium 158.0.1 browser binary, no new product dependency), served from the production dist over loopback. Exercised network link filter and endpoint inspection, isolated asset declarations across projects, explicit recovery enable/edit/reload/review/restore/discard, all 13 locale selections and persisted Arabic direction, no document horizontal overflow at 1440/900/600 px in the checked workspace, deferred renderer chunk request, actual reported WebGL fallback, fixed-step 100 ms recording handoff, all 13 candidate view entry points (11 engineering workspaces plus Comparison and Genesis) and the canonical 20 preset primary/secondary/panel placements. No browser page errors were observed in that journey. This is not exhaustive feature, translation, docking, accessibility, GPU or physical-model qualification.
- Remaining: full 39-feature parity and 20-step Genesis behavioral journey verification, native/storage and external provider integration, full localization/accessibility, hardware WebGPU, host performance, packaging and repository-wide checks, controlled dependency/entrypoint review and semantic disposition/removal of the legacy presentation. Controlled release issuance and human approval remain unclaimed. Keep the legacy launch path and do not merge to main.

## Genesis fixture implementation and behavioral verification — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `c2355c80a4d63630e896915565ebd193146ba7c7`. No human review, approval or physical qualification is asserted.

Implemented the **ordered 20-action Genesis fixture journey** and verified it on a real production build. Related engineering candidate surfaces: 002/003/015 (declared zonal topology, catalog search/filter, inspected declarations and resource diffs), 006/017/026/037 (deterministic nominal scenario, bounded offline and lifecycle event replay, filtered trace export, exact-basis calculated regression comparisons), and 007/010/029/038 (contract revision, incomplete declaration refusal, exact matching evidence inputs, explicit fixture provenance). No normative requirement record, schema admission, physical test or native provider capability was promoted.

The compatible replacement's calculated ESC latency is 2.66 ms versus 3.16 ms reference under the unchanged fixture formula. Both campaigns report 19/20 calculated checks passing; the retained HPC catalog lacks required signal declarations, so its calculated interface/signal score remains 57% versus 100%. The runtime trace records logical operator actions; no actual packet delivery, network traffic, physical measurement or release approval is implied.

Verification: 23/23 focused candidate tests passed; actual TypeScript/Vite build succeeded; isolated headless Chromium 158.0.8127.0 passed `next/tests/browser-genesis-smoke.py` (20/20 executing actions including parsed evidence download, blocked replacement, contract edit, stale snapshot/campaign refusal, offline fault injection/recovery/replay and trace export). `next/tests/browser-recovery-smoke.py` passed again, including 13 workspace entry points, 20 preset placements and WebGL fallback. Browser tests cover the described journeys only. The existing oversized-chunk warning remains. No product dependency or root launch entrypoint changed. See [V0-USE-CASES.md](V0-USE-CASES.md) for precise limitations. Full 39-feature parity, graphical/native engineering parity, broader faults, durable fixture snapshots, full translation/accessibility and repository-wide/owner gates remain open.

## Graphical environment authoring — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `82f41129363ad3ad10af5af2812797e8b9729d44`. This is a candidate extension of feature 039 (environment engineering), not an assertion of complete environmental, scenario or physical-validation parity.

The Vehicle workspace now includes an accessible schematic plan of the validated candidate: select an object or road waypoint on the map or in the selector, supply a local-metre destination by pointer or numeric fields, and stage a move, addition or removal. Road editing includes waypoint insertion/removal, lane count/width, speed limit, grade and surface; width, lane geometry and road-surface declarations are derived. All seven object collections plus roads support deterministic default creation. Building translation preserves footprints; existing nested road sign/signal references follow edits. Terrain sample selection and editing reuse heightmap admission. Bridge/tunnel-linked road geometry and removal are deliberately refused by the plan editor pending explicit corridor/deck review in the document editor. The map is schematic and limited to 2,500 selectable features; numeric selection remains available above that limit. The graphical plan does not implement drag handles, full 3D authoring, terrain brushes or engineering geometry/physical qualification. New controls are English pending full locale coverage.

All plan modifications stage immutable canonical candidates and leave the project untouched until the existing Apply environment transaction. Invalid input leaves the last validated draft intact; the existing project-basis guard refuses stale application. Undo/redo is the existing project-level transaction, not a separately invented history.

Verification: 27/27 focused candidate tests passed, including every retained procedural environment kind at the tested seed, all object creation/translation/removal, regenerated geometry, invalid edits and terrain coordinate admission. Actual TypeScript/Vite production build succeeded (137 modules; existing oversized chunk warning remains). A separate production-browser smoke journey exercises selection, staged road move, rejection without loss, road properties, object addition, terrain edit, exact active export after apply, undo and redo. All changes remain in the candidate; no domain schema, product dependency or root launch entrypoint was modified.

Final production-preview rerun: all three browser smoke journeys passed in isolated headless Chromium 158.0.8127.0 (environment, Genesis and workspace/recovery); observed renderer mode WebGL fallback. No hardware-WebGPU qualification is asserted.

## Interactive 3D, native storage and locale continuation — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `4bab5c5b133623ebd36efec2634c8c3f07fb5efc`. These are candidate changes and focused test observations; no independent approval or qualification is supplied.

- 003/005: Babylon translation, rotation and scale gizmos act on visible, unlocked root scene objects, selectable in the 3D canvas or keyboard-accessible selector. Numeric local coordinates preview the same transform. Explicit apply uses the existing scene transaction and exact project basis; discard does not commit. Nested transforms are intentionally left to the existing scene configuration editor because world-space manipulation under nonuniform parent scales can introduce unsupported shear; locked descendants also prevent group manipulation. These are schematic scene transforms, not CAD, collision simulation or vehicle qualification.
- 011/012/014/033: the Project page reuses the unchanged `ui/native-workspace-client.mjs` bridge contract for explicit native configuration-only workspace inspection, review/apply and revision-checked save. Native main remains authoritative; no new filesystem, HTTP, token or physical access is introduced. Exact read-back is required before reporting confirmed save, ambiguous saves invalidate the review, and local editor changes during apply are refused. Native apply starts a new session and invalidates the old review. Missing bridge is explicitly reported. Disk restore, cross-window synchronization, build/operation grants, native providers and physical host tests remain open. No automatic native write.
- 030: provisional candidate-specific translations for 23 scene/native controls across all 13 languages; 20 named perspective labels use the retained authored catalog keys, related-view labels are localized, five additional existing label matches were wired. Stable option values, technical identifiers and authored project data are unchanged. Existing pinned catalogs remain untouched. Remaining English text, status/errors, accessibility and native terminology review are open.
- 036: explicit observed graphics backend, completed rendered frame count (first frame and 60-frame milestone), renderer extent and maximum texture size can be exported; hardware/performance qualification is explicitly NOT RUN. The available headless Chromium reports WebGL fallback (not hardware WebGPU). No vendor capability claims are inferred.

Focused candidate unit tests: 31/31 pass. TypeScript/Vite production build passes. Four production-browser journeys are recorded separately: advanced scene authoring including actual pointer translation gizmo movement, numeric preview/apply, exact project export/undo/redo, graphics download, German/Arabic localized scene labels, and mocked native bridge read/CAS save/read-back/apply/stale revision refusal; environment, Genesis and workspace/recovery regressions. Mock storage responses are test fixtures and not host qualification. The existing oversized-chunk warning remains. No dependencies, contracts, pinned locale catalogs, native host or root launch entrypoint were modified.

Legacy replacement remains gated: full engineering behavior and comparative host/browser/package evidence, actual controlled dependency admission/lock decision, and owner release review are still outstanding. Preserve root presentation and existing required checks rather than deleting the only admitted launch surface prematurely. See SOURCE-DISPOSITION.md.

## Offline native observation inspection — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `ed3c9dc27a787302329f03dfaa2e84f767174a18`.

Features 016/017/034/037: Genesis now exposes a separate Native capture tab that calls the unchanged retained `inspectGenesisNativeCapture` parser. A bounded raw UART file and independently supplied lowercase SHA-256 are required; mismatched bytes or invalid ordered round declarations are refused. User-selected zone, incomplete/no-acknowledgement filtering, 50-round pagination, discrete sequence-only plots and accessible tables preserve missing values, command and acknowledgement distinctions. Export contains the entire parsed inspection, including unmodified scope, digest, trailing-round and NOT RUN acceptance metadata, independent of filters. No timestamp, clock mapping, live provider, GPIO readback, authenticated source, or physical qualification is inferred. This is intentionally separate from synthetic campaigns and the current project; the new capture-specific labels remain English pending complete localization.

Final focused candidate evidence: 32/32 unit tests passed (including synthetic raw-capture grammar, mismatched digest and contradictory summary refusal). Actual TypeScript/Vite production build succeeded (147 modules). All four production-preview browser journeys passed in isolated headless Chromium 158.0.8127.0. Genesis additionally tested wrong digest rejection, admitted incomplete test round, missing zone sample, NO_ACK, exact parsed export and NOT RUN acceptance; the test bytes are fictional and not host observations. Advanced journey tested actual translation gizmo pointer motion, numeric transform, undo/redo, graphics observation (WebGL fallback), locale changes and mocked native storage. Environment and recovery journeys passed again. Known oversized-chunk warning and all outstanding physical/native host/owner gates remain.

## Native execution, scene geometry and functional WebGPU continuation — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `8f35166489fdbdaa5ab97d1674dc1bff86472d08`. No owner authorization, physical qualification or legacy entrypoint change is implied.

- Native fixed-batch execution reuses the retained client and observation contract. Explicit token, authorization, scope, recovery inventory, confirmation, bounded observation, cancellation, retry, reattachment, full retained report and admitted measurement handoff are separate from synthetic runs. On an uncertain start the controller refuses repeat execution until recovery is inspected; disconnecting observation is not cancellation. Actual provider/host execution and hardware evidence remain unverified.
- Nested scene objects now admit local-coordinate transforms with ancestor/descendant lock and visibility protection; root-only gizmos remain intentional to avoid nonrepresentable shear. Camera framing, front/side views and camera retention improve scene inspection. Concave simple building footprints use bounded polygon triangulation and correctly oriented roof/walls instead of a bounding rectangle; invalid footprints are omitted with warnings. Foundation, structural and collision engineering remain outside this representation.
- Nine more candidate-specific strings are supplied for all thirteen locales (32 candidate keys total), including native confirmation, nested transform and WebGPU controls. Remaining legacy-independent English strings and translation quality review are open.
- WebGPU compute/readback tests validate known arithmetic output, record adapter-reported fallback when available, and always leave hardware qualification NOT_RUN. Failure, absent adapter and timeout are explicit; no web/host/hardware performance assertion follows.
- Keyboard skip-link focus, current-workspace semantics and modal focus restoration are included in focused accessibility browser evidence. This does not substitute for assistive-technology and WCAG conformance review.

Focused candidate verification: 38 unit tests pass; TypeScript/Vite production build passes with the known oversized viewport chunk warning. Four existing browser journeys pass, including native mocked HTTP interruption/recovery/cancellation-contract and reattachment coverage (cancellation exercised by unit tests). Retained runtime-observation and UX-accessibility suites pass 46 tests. Other retained graphics/native-measurement suites could not start in the partial source closure (missing graphics dependency tool and desktop IPC source). Direct Git checkout was blocked by certificate verification; no repository-wide gate verdict is asserted. The execution environment exposes no physical GPU device. Existing package declarations remain unchanged, and neither candidate dependency approval nor legacy retirement is performed.

Fifth focused browser journey passed: keyboard skip-link focus, command dialog Escape/focus restoration, active-workspace semantics, all thirteen document language/RTL switches and WebGPU observation download. The actual container browser returned UNAVAILABLE; no physical GPU or functional hardware pass is claimed.

## Release-blocker implementation and evidence — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `c73488c5651f97c6ff24063382b3cfd9443c9d92`. No reviewer, approver, independent acceptance, native hardware result or physical qualification was supplied.

- 011/012/014/029: exact stored configuration native-build panel reuses the retained runtime client: authorized connection, stored project identity, explicit build, fresh status before start/cancel, retained history and observation export. A stale selection or grant prevents start; uncertain responses must be refreshed, and cancellation binds the observed job ID and exact project identity. No automatic retry, implicit save, command shell, artifact execution or new host authority. Host execution is tested by fixtures only.
- 030: twenty additional provisional control strings across the thirteen locales (52 candidate keys total), including native build controls and primary workspace navigation/preferences. Remaining candidate-specific panel strings and translation quality review are open.
- 029/036: the candidate dependency inventory reports exact manifest/lock digests, direct versions, declared package tarball/integrity presence, optional/dev classification and install-script flags. No new dependency or owner record was created. Measured local proposed lock (untracked, SHA-256 `9dc006d159d1ecf399e8dc0a6ff1799c146378973b12027e409c72aaf6aec418`): 68 locked entries, 18 missing tarball URLs, the same 18 missing SHA-512 integrity; mechanical inventory INCOMPLETE (36 findings). Clean offline lock regeneration in an empty directory failed ENOTCACHED. The lock is not admitted and is not committed. Declared manifest SHA-256 `67076966f064f6e4a71599d39228a424991acf46136cdf55c789b0412aaa20bb`. Actual package bytes, vulnerability and license review and an owner-authored decision are separate gates.
- 036: headed physical-device observation tool requires actual WebGPU renderer frames and three matching compute/readback reports with explicitly reported non-fallback adapter. Identity is operator declared; physical qualification remains NOT_RUN. The available headless browser reported WebGPU UNAVAILABLE; no physical GPU is exposed.
- A reproducible candidate/repository runner records separate exit codes, logs, revision binding and missing gates. Full mode refuses an unbound or dirty Git worktree. Candidate-only mode visibly labels unbound source, exercises local software checks, and fails on missing lock integrity without treating software success as release acceptance. Full Git access again failed certificate verification; the existing consolidated CI pilot was not run and no repository-wide verdict is asserted.
- Retained root graphics and native measurement test source closure was restored locally without altering retained branch sources. Retained runtime observation, UX accessibility, graphics and native measurement suites: 85 passed, 1 actual native provider test skipped because its required source/commit was unavailable. Candidate unit tests: 43 passed; production build succeeded with pre-existing oversized-chunk warning. Integrated candidate-only runner completed the build, unit tests and six existing browser journeys, but returned failure for the dependency inventory. This evidence is not qualification and does not authorize removal of legacy UI.

For commands and scope see README.md. Controlled dependency admission, actual native and GPU test evidence, complete translation/accessibility and feature parity, full checkout verification, and maintainer review still block legacy retirement. The root launch surface remains unchanged.

Final focused rerun after remaining shell locale wiring: all six browser journeys passed. The accessibility journey now screens visible enabled native controls on all thirteen workspace entry points for label-like text/attributes, in addition to keyboard focus tests and all thirteen document language/RTL switches. This is a structural screen, not an accessible-name computation, screen-reader test, contrast audit or WCAG conformance verdict.

### Feature-parity increment — 2026-12-31

Provenance: `DELEGATED_AGENT_IMPLEMENTATION_2026-12-31`; candidate baseline `9e20e55fbaea8e6f68764de79a5e1c20f482ad5a`. This is implementation evidence, not independent review or release approval.

- Workspace/accessibility: explicit named layout save/restore/remove and bounded portable JSON exchange; configuration only, no project, source, credential or recording data. Responsive control sizing, focus outlines and wrapping fix observed narrow/enlarged-text defects.
- Software workbench: bounded multi-document in-memory scratch workspace, UTF-8 import/export, search, exact reviewed replacement preview/application, stale-preview refusal and one conditional undo. Lexical facilities are reused; no compiler, native path access or persistent source storage is implied.
- SDV cockpit: editable read-only gauge/readout bindings with quality, clock and sample timestamp, exact-catalog layout exchange and retained declaration-only export. Missing/invalid newer samples do not present older valid values. No clock synchronization or actuation inferred.
- All 13 admitted languages have the 43 additional provisional candidate translation keys (95 candidate-specific keys total). Static inventory: 261 references, 206 distinct keys, zero missing translations; 698 literal-text review candidates remain (including potentially technical/non-translatable content); dynamic strings and linguistic accuracy are not certified.
- Candidate unit tests: 46 passed; production build succeeded with pre-existing oversized Babylon viewport chunk warning. Seven focused browser journeys passed in the available headless environment; the accessibility rerun after final CSS changes passed the structural control-label screen on 13 workspaces, keyboard/focus checks, all 13 locale/direction switches, and 320px/200% text reflow on Software, Measurement and Project. WebGPU remained UNAVAILABLE; these screens are not a full WCAG/assistive-technology audit.

Full 39-feature parity, complete reviewed translation and accessibility conformance, advanced/native execution and physical GPU evidence, admitted dependencies and revision-bound repository-wide verification remain separate release gates. Local tests used the available partial source checkout; no dependency, controlled contract or legacy launcher change is made by this increment.

## 2027-01-02 — Parallel React-only migration continuation

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2027-01-02. Source baseline: main
`3772242dfe64e4b25af311cae9cb759e0022cbdc`, whose tree equals integration
base pre-main `6d5dfdd820f5d74844e61f4e9dd403c409b3bfd5`.
Three work packages were implemented and integrated with the shell/host work:

- OAIF 7 author/admit all ten declaration families using frozen core authority,
  separate pin/draft and historic review; exact bytes, context, paged inspection
  and project association with snapshot digest. Associations are local records,
  not verified runtime mapping.
- Native runtime provisional/retained report inspection, synthetic session
  publication safeguards, recording timeline, domain-local cursor, quality and
  event review. Actual authorized native execution not qualified.
- Vehicle x-ray, exploded overlays, isolation, clipping, controller selection
  and declared distance; DPR scaling and preserved inspection state; protected
  environment staging; synthetic Genesis preflight, report export and reset.
- Authorized native semantic source actions, guarded rename and undo, debugger
  and frame controls, requirements CSV and trace impact/revision views, offline
  diagnostic dataset comparison and scoped virtual fault/session controls.
- Portable session containing all open configurations, per-project asset
  declarations, workspace layout and selected active ECU, validate-before-apply.
  Excludes live operations, recordings, scratch, requirements, credentials and
  asset bytes. Native hash startup and selection integration, consistent project
  session cleanup, and shared Vehicle/Architecture/Diagnostics ECU selection.
- A secure React-only trusted loopback launch path and optional existing native
  host selection; no legacy route, repository source or unrecognized asset is
  served by the React-only launch. Default product entrypoint remains unchanged.

Validation on exact remote text source closure plus staged modifications:
Node 24.24.0, installed genuine React/TypeScript/Vite candidate packages,
70/70 candidate unit tests, real TypeScript 5.7.3 and Vite 6.1.0 production
build (199 transformed modules); eight focused Chromium 158 browser journeys
passed on the hardened host (accessibility, advanced, environment, Genesis,
native-build fixture, parity, recovery, React-only cutover).
Tests included old OAIF format refusal, exact positive local OAIF review,
project association, session roundtrip, legacy-source route 404, unauthenticated
API 401, all 13 locales selections, 13 view entrypoints, 20 perspective presets,
synthetic Genesis and mocked native protocol interactions. Hardware observation:
WebGL fallback, WebGPU unavailable. Full Git clone remained unavailable
(certificate verification failure); root suite, generated publication drift,
physical hardware, real native providers and independent acceptance NOT RUN.
Bundle warning remains (initial JS 1,379.53 kB and lazy viewport 6,872.93 kB).
The locally generated npm lock SHA-256 was
`233d7c7d22ba1c57c16ad2df4bd9817e3072a816de9c957fc592c9580b7e45da`;
mechanical inventory had no findings, not owner admission or licence/security
review, and the proposed lock is not committed here.

No OWNER decision or controlled release was supplied to this integration
at the time of this record. No change to root package version, dependency
declaration, default entrypoint, or controlled baseline is made. The sole
target is React, but destructive source removal remains conditional on complete
comparative parity and host/package/verification closure, including all
retained domain and authored catalog references. Existing verification
has not been weakened. Historical evidence and public domain APIs are retained.
