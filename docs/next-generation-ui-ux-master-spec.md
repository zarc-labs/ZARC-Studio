# ZARC Studio — Next-generation UI/UX master specification

**Document:** STU-UX-NEXT-001 | **Revision:** 0.1 | **Date:** 2026-12-13
**Status:** Design proposal authorized for preparation; technical decisions and formal product acceptance remain pending.
**Source baseline:** zarc-labs/ZARC-Studio @ 8baf341b6b614348aefee63bf735c9f14df7c0ad (main, 2026-12-13).
**Visual authority for the proposal:** [public-site/zarc-studio-hero.webp](../public-site/zarc-studio-hero.webp), concept artwork, not a product screenshot.
**Authority boundary:** This is a proposed frontend redesign specification, not a replacement for requirements/authority.json, the controlled Studio requirements or upstream ZARC architecture. It neither changes an approved contract nor asserts implementation, qualification or certification.

## 1. Product intent and design principles

One vehicle, one engineering model, one workspace. Design, develop, simulate, observe and verify without leaving the application. Rebuild the interaction and presentation layer, not the existing trusted engineering infrastructure. Make the vehicle the visual entry point while allowing every workflow to be performed without a 3D canvas. Support guided, professional and presentation modes using the same capabilities and authority checks.

- Local-first, offline-capable, no mandatory subscription, account or AI.
- Default to a realistic fictional vehicle with legally distributable assets, navy studio canvas, cyan engineering selections and restrained blue/purple branding. Never fake a measured signal, topology, ECU or acceptance result.
- Progressive disclosure: common actions visible; expert parameters, provenance and provider limitations reachable in one contextual step.
- One active project identity and revision per workspace context; support multiple open projects with unmistakable context, explicit switching and isolation.
- Reuse proven modules and tests. No duplicate project store, runtime authority, evidence registry, trace index or competing domain truth.
- Do not replace current native ES module architecture or introduce a new dependency until comparative evidence and scoped approval exist. See docs/adr/ADR-004-es-modules.md, architecture/platform-stack.json and docs/governance/reuse-first-technology-selection-2026-12-12.json.
- No physical vehicle control, unsupported calibration or deployment, safety claim or qualification inferred from visual realism.

## 2. Source-led baseline and migration inventory

The baseline below is a major-workbench source inventory, not an exhaustive live control test. Audit every HTML/CSS/JS module, legacy UI entry, dynamically created control and handler before retiring any path. Inspect exact callers, contracts, tests, workflow fixtures and retained evidence. Compare latest main again before implementation. Existing source establishes implementation presence, not successful execution.

| Current source | Preserve/integrate | Proposed destination |
| --- | --- | --- |
| index.html, src/app.mjs, src/style.css | Foundation reference twin, signals, vendor definitions | Welcome/reference sample or retired after parity |
| lab/workspace.html, lab/workspace.mjs, lab/workspace.css | Commands, shortcuts, favorites, recent views, display settings, docking, dashboard, notes, project recovery, native project and runtime controls | Shell, project, runtime and activity services |
| lab/design-tokens.css, lab/style.css | Existing tokens and laboratory presentation | Shared token and component system |
| lab/index.html, lab/app.mjs, lab/domain.mjs, lab/project.mjs | Synthetic project, selection, editing, import/export, scenarios, replay, vendor packages | Vehicle, Project, Simulation |
| lab/renderer.mjs, lab/vehicle-geometry.mjs, lab/gltf.mjs, lab/architecture-viewport.mjs | Babylon rendering, adaptive quality, geometry, bounded import, selection | Shared 3D viewport and asset pipeline |
| lab/architecture-studio.*, lab/architecture-model.mjs, lab/architecture-topology.mjs | Variants, deployment, topology, dependency warnings, build association | Architecture |
| lab/topology-studio.*, lab/topology-workspace.mjs | Network editor, allocation, baseline comparison | Architecture/network perspective |
| lab/virtual-hardware.mjs | Virtual hardware, ports, observation models | Hardware |
| lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/simulation-sweep.mjs | Educational fixed-step and bounded scenario sweep | Simulation |
| lab/measurement-studio.*, lab/measurement.mjs, lab/measurement-analysis.mjs, lab/instruments.mjs | Acquisition import, inspection, calibration metadata, cursor, comparison, annotations, archive | Measurement |
| lab/replay.*, lab/network-observations.mjs, lab/dbc-profile.mjs | Historical replay and admitted signal/network interpretation | Timeline, measurement and diagnostics |
| lab/source-studio.*, core/source-workbench.mjs, core/semantic-rename.mjs | Source documents, search, templates, semantic edits, diagnostics, evidence | Software |
| requirements/studio/*, requirements/explorer.mjs, requirements/draft-model.mjs, requirements/draft-store.mjs, requirements/trace-model.mjs, requirements/reqif.mjs | Controlled read views, draft authoring, hierarchy, trace, exchange | Requirements and Verification |
| diagnostics/*, lab/safety-project.mjs | Offline diagnostic review and project safety artifacts | Diagnostics and Verification |
| ui/runtime-client.mjs, desktop/ipc.mjs, desktop/main.mjs, desktop/development.mjs, desktop/build-evidence.mjs, runtime/bridge.mjs, runtime/bridge.py | Authorized host, runtime routing, build/debug, native evidence | Trusted service adapters, not reimplemented in renderer |
| services/storage.mjs, core/project-context.mjs, core/saved-project-build.mjs | Revision-safe storage, context and build binding | Project adapter |
| core/contracts.mjs, core/bus.mjs, core/clock.mjs, core/schema.mjs, core/errors.mjs | Schema, events, time domains, error taxonomy | Retain authoritative contracts |
| lab/extension-sdk-v1.mjs, schemas/extension.schema.json | Controlled extension descriptors | Extension manager |
| legacy/desktop/*, legacy/portal/*, legacy/p01/*, legacy/vehicle/* | Inspect every reachable legacy feature and fixture; historical evidence retained | Migrate genuine missing behavior; retire only after parity |
| public-site/index.html | Accurate public information and concept image | Separate marketing site; only publish actual implementation screenshots as such |
| tests/*, tools/browser-smoke.mjs, tools/qa-browser-controls.mjs, tools/qa-release-gate.mjs, tools/replay-browser-smoke.mjs, tools/performance-harness.mjs | Existing verification and gates | Extend, never weaken |

Known source findings: the workspace has commands, multi-theme preferences, recent/favorite views, split panels and recovery. Major workbenches use distinct stylesheets; shared design tokens are not consistently consumed. Some views open in separate tabs. The workspace controller is over 1,000 lines at the source baseline. The retained screenshot evidence/browser-run-20261211T161158Z/premium-3d-presentation.png is a historical basic-mesh presentation, not today's performance benchmark. Prior docs/ui-ux-audit-phase-e.md and docs/experience.md are inputs, not substitute evidence. Do not mark any listed feature absent merely because a register is stale.

## 3. Application shell and information architecture

Default 1440x900 desktop composition (proposed, responsive): 44 px global title/command bar, 48 px project/run toolbar, 48 px activity rail, 240 px collapsible project explorer, flexible center workbench, 300 px contextual inspector, 220 px resizable bottom dock, 24 px status bar. Dimensions are starting values not hardcoded viewport requirements. At smaller sizes collapse inspector and explorer to drawers; prioritize one main pane; provide read-only and keyboard alternatives for dense graphs. Support configurable density and zoom, high contrast, light, dark and system theme.

Top: logo, project selector, revision/dirty indicator, command search (Ctrl/Cmd+K), undo/redo where supported, build, run, pause/stop when admitted, record, task center, settings. Left: activity rail and context tree, search, favorites. Center: document tabs, breadcrumb, split/dock, focus mode. Right: selection summary, properties, interfaces, traces, validation, provenance. Bottom: Problems, Output, Measurements, Events, Timeline, Terminal only when a bounded trusted development capability exists. Status: active project, revision, provider, connection, observation mode, task status, time domain, warnings. No action may be enabled solely because a pane is visible.

Shell behaviors: keep provider/session alive on view change; close view is not stop execution; explicitly resolve unsaved drafts; keyboard and menu alternatives to drag docking; persist per-user layout separately from engineering artifacts; reset layout; popout windows only after cross-window identity and lifecycle tests; no duplicate command subscriptions. Global search is local and scoped, supports type filters, exact IDs, units, project and revision. Command registration includes ID, label, scope, capability, shortcut, enabled reason, confirmation class and handler. Commands, menus and toolbar share one dispatcher and authority.

### Screen inventory and interaction contracts

Every row is a proposed screen family, including state variants: first-use/empty, loading, ready, dirty, read-only, unsupported, validation failure, permission denied, disconnected, stale data, interrupted operation, success. Implement only truthful states; for unsupported features explain why and how to recover.

| ID / screen | Layout and primary interactions | Acceptance journey |
| --- | --- | --- |
| S01 Welcome | Recent projects, sample, templates, open/import, guided tasks, offline help | Open reference or create validated project without cloud |
| S02 Project explorer | Hierarchical tree of vehicle, ECUs, services, networks, code, requirements, evidence; filter, rename where admitted, context actions | Open two projects, switch without cross-project data leak |
| S03 Vehicle Studio | Full viewport; orbit/pan/zoom/reset, camera presets, exterior, x-ray, exploded, chassis, network, compute; select/isolate/hide/restore; component tree | Select ECU in 3D and tree; same entity in inspector and architecture |
| S04 Architecture Studio | Diagram canvas, minimap, edge types, ports, align/layout, search, property editor, variant diff; validate edits and preview affected relationships | Change supported service allocation, undo, compare and save |
| S05 Hardware Studio | ECU list and detail, CPU/memory/peripheral inventory, declared vs measured resources, virtual hardware capabilities | Inspect selected ECU; unsupported resource metric is absent, not zero |
| S06 Software Studio | Source tabs, outline, search, diff, semantic completion/navigation/rename preview, build problems, debug controls only if supported | Edit admitted file, build revision, navigate diagnostic, reject stale result |
| S07 Simulation Studio | Scenario editor, profiles, provider capabilities, preflight, run controls, progress, event timeline, cancellation | Run admitted reference profile and preserve operation on navigation |
| S08 Measurement Studio | Signal browser, multi-axis plots, units, zoom, cursors A/B, filters, annotations, recording, compare, export | Select signal, scrub run, compare same-domain observations and export provenance |
| S09 Diagnostics Studio | Health overview, chronological events, component and severity filters, selected record, related signals/logs | Select historical fault, navigate component, retain context and actual event ID |
| S10 Requirements Studio | Baseline/draft selector, tree, filter, structured editor, trace matrix, review, controlled import/export | Edit draft, detect missing trace, never mutate controlled baseline through UI |
| S11 Verification Studio | Test runs, applicability, coverage, evidence inspector, run comparison, export | Trace requirement to exact evidence; show NOT RUN distinctly from pass/fail |
| S12 Project Studio | Revisions, variants, storage, backup, restore, reports, extensions | Save, conflict, cancel, restore with provenance and no overwrite of newer revision |
| S13 Task center | Active/completed jobs, progress, cancellation, recovery, logs | Reattach authorized run or explain unavailable; never auto-start interrupted run |
| S14 Settings | Themes, typography, density, shortcuts, locale, accessibility, provider availability, local storage consent | Change theme across all panels; restart and recover preferences |
| S15 Presentation | Large 3D vehicle, curated observed indicators, guided scenario, provenance banner, no hidden live control | Fullscreen exit via Escape; accessible text summary; label illustrative demo |
| S16 Help/onboarding | Searchable local docs, contextual explanations, shortcut reference, onboarding checklist | Find support and recover from a failed preflight without external login |
| S17 Extensions/AI | Admitted capability inventory, source and permissions, disabled-by-default optional advisory AI | Disable extension/AI and complete deterministic core workflow |

## 4. Design system and component specification

Proposed semantic tokens: canvas #080F1D, panel #111D30, border #203449, primary text #EAF2FF, accent #22D3EE, interactive blue #3B82F6, analysis violet #A855F7, brand pink #EC4899. Validate actual foreground/background contrast for each state rather than treating raw values as accepted pairs. Separate semantic error/warning/success/info from visual chart palette. Avoid color-only meaning. 4 px spacing grid (4/8/12/16/24/32), radius 4/6/8/12; system sans and monospace by default, optional locally licensed fonts. Compact engineering density and comfortable density. No external font CDN.

Component catalogue: application bar, icon button, primary/secondary/danger button, split button, menu, context menu, tooltip, breadcrumb, command palette, dock, tabs, resizable splitter, tree, virtualized grid, filter bar, combobox, form field, unit input, toggle, checkbox, slider, dialog, drawer, progress, toast, persistent banner, empty/error state, status indicator, inspector section, timeline, chart legend, trace badge, canvas toolbar, accessible object list, evidence card. Each component documents states (hover/focus/pressed/disabled/loading/invalid/read-only), labels and keyboard contract, token use, event contract, example and unit/visual/accessibility tests. No animation blocks operation or obscures focus.

## 5. Engineering data and integration contracts

Keep authoritative native schemas. Define typed presentation adapters, not a new domain database. Each selectable reference carries project identity, revision and canonical entity identity/kind; each observation reference additionally carries operation/provider, time domain, timestamp and evidence identity if retained. Distinguish declared, synthetic, live provider, recorded/replayed, stale, unavailable, illustrative and independently assessed states. No invented values or implicit interpolation without explicit display policy. Never merge incomparable logical and wall-clock axes without authorized transformation.

Selection flow: viewport pick -> validated entity reference -> selection service -> linked inspector, graph, signals and traces. Invalid/stale references clear or display contextual stale state, never silently resolve to another revision. Changes flow command -> capability check -> validation/preview -> existing transaction service -> acknowledged revision -> refresh subscribed views. Cancel/retry/stale response and concurrency must be explicit; late results from previous project or session cannot update current state.

Suggested presentation modules: shell, design-system, workbench, commands, project-context, selection, vehicle-3d, architecture, hardware, software, simulation, measurement, diagnostics, requirements, verification, project, runtime-client, extensions. Dependencies flow toward typed existing contracts; no direct renderer-to-host privileged calls. Existing storage and runtime operations remain authoritative. Telemetry ingestion uses bounded buffers and worker processing only when profiling justifies it; evidence storage is separate from downsampled display data.

## 6. Premium 3D and signal experience

Asset pipeline: fictional modular reference GLB with documented redistribution rights, source provenance and versioned anchor mapping; body, chassis, battery, wheels, ECUs, cables and optional interior. Preserve existing procedural fallback and bounded GLB admission. PBR materials, environment lighting, shadow, optional subtle bloom, LODs, instancing, geometry/material budget, texture budget and adaptive quality. Support exterior, x-ray, exploded, chassis, electrical, network, compute; thermal, resource and motion overlays only when supported values and units exist. Mark illustrative geometry separately from authoritative architecture. Inspect imported asset anchors before association. Use a single shared viewport engine service; dispose GPU resources on teardown, handle lost context, rebuild for fallback when required. An accessible tree/table mirrors selection, overlay values and relationships. No mandatory external assets or requests.

Measurement: explicit units, origin and time domain, linked cursors, keyboard scrubbing, pause display distinct from pause provider, retained raw observations untouched by visual downsampling, gap markers for missing intervals, bounded data windows, clear legend and scalable axes, comparison only with appropriate compatibility. Record/export only through admitted services; display progress and cancellation state.

## 7. Technology decision plan

Clean-sheet preferred candidate: TypeScript + React + Vite, Babylon.js retained, local host preserved through versioned adapter, with Tauri/Electron as separate packaging candidates. Baseline alternative: native ES modules + CSS Grid/Web Components; a docking solution may be evaluated without React. No dependency/version selection or ADR supersession in this proposal.

| Area | Candidates | Required comparative evidence |
| --- | --- | --- |
| Shell | Native modules vs React/TypeScript/Vite | Parity slice, startup, memory, JS size, input latency, testability, migration effort, offline supply chain |
| Docking | Existing docking vs Dockview (vanilla or React) | Keyboard/mouse docking, persistence, resize, popout lifecycle and no duplicate runtime |
| Graph | Existing SVG vs React Flow/equivalent | Large graph responsiveness, accessibility, edit correctness, layout, offline |
| Editor | Existing source UI vs Monaco/CodeMirror | Existing semantics, diagnostics, keyboard/screen reader, large files, worker cost, license |
| Plots | Existing renderer vs uPlot/ECharts | High-rate display, memory, gap and unit correctness, accessible alternative |
| 3D | Existing Babylon/WebGL vs measured WebGPU path | Matched scene quality, startup, FPS distribution, memory, context failure and fallback |
| Desktop | Existing loopback vs Electron/Tauri | Windows/Linux/macOS candidate matrix, installer/offline, GPU, IPC, updates, footprint |
| State | Existing contexts vs typed store/Zustand | Isolation, stale results, transaction behavior, subscriptions, testability |
| Testing | Existing smoke/gates vs added Playwright/axe/Vitest | Deterministic fixtures, coverage, CI duration, screenshot reproducibility |

All candidates require pinned versions, license and transitive review, SBOM, offline installation, maintenance/replacement plan, supported OS matrix and scope-specific approval. No purchases, provider commitments or proprietary assets authorized. Official reference reading: https://dockview.dev/docs/ (supports vanilla TypeScript as well as React); https://doc.babylonjs.com/setup/support/webGPU (WebGPU capability); https://www.w3.org/TR/WCAG22/; https://playwright.dev/docs/test-snapshots; https://playwright.dev/docs/accessibility-testing. Library documentation is not local performance or qualification evidence.

## 8. Accessibility, safety, privacy and failure UX

Target WCAG 2.2 AA; test keyboard focus visibility/not obscured, non-drag alternatives, minimum targets, contrast, zoom/reflow, labels, screen-reader announcements and canvas alternatives. Test keyboard-only, reduced motion, high contrast, 200% zoom, narrow layouts and localized strings. Keep progress announcements throttled; don't announce every telemetry frame. Preserve user focus after dialog or command. Prefer explicit corrective action and error codes with copyable context over generic failure.

Do not expose host tokens in logs, screenshots, command history or exported reports. Separate read-only browser, local authorized provider and historical evidence modes. All host authority and resource bounds stay with trusted service. Import/export consent and local retention respect existing policies; avoid silent upload or telemetry. Optional AI follows docs/governance/optional-ai-engineering-direction-2026-12-13.json: off by default, explicit external processing permission, advisory proposals only, deterministic validation and human review, no independent verdict or physical authority. No scope enlargement under visual redesign.

## 9. Delivery work packages and dependencies

Each work package owns a narrow path and a focused PR. Reconcile latest main before modifications; use feature flags or isolated candidate entrypoint, no second permanent frontend architecture. Every PR includes current source references, parity IDs, actual tests, screenshots where relevant, limitations, licensing and rollback. Shared shell/context/component contracts are reviewed first. Parallel teams must coordinate schema changes with contract owners.

| ID | Deliverable | Dependencies / exit evidence |
| --- | --- | --- |
| UX-01 | Exhaustive source/control/feature inventory and baseline captures | None; all entrypoints and dynamic controls mapped; unresolved states explicit |
| UX-02 | Visual tokens, high-fidelity desktop designs and component states | UX-01; inspect artwork, design review, contrast check |
| UX-03 | Stack comparison prototype and ADR proposal | UX-01/02; measured report and explicit material decision |
| UX-04 | Shell, navigation, commands, shared context and selection | UX-03; isolate projects, lifecycle test |
| UX-05 | Docking, layouts, task center and preferences | UX-04; keyboard, recovery and no duplicate execution |
| UX-06 | Licensed reference 3D model and asset pipeline | UX-02/03; rights, anchors, asset and fallback benchmarks |
| UX-07 | Integrated digital twin and overlays | UX-04/06; selection parity and observation fidelity |
| UX-08 | Architecture and hardware workbenches | UX-04; edit/undo/validation and trace |
| UX-09 | Software and build/debug workbench | UX-04; exact-revision build journey |
| UX-10 | Simulation, provider controls and scenario workflow | UX-04; admitted run/cancel/reattach |
| UX-11 | Measurement, recording and replay | UX-04/10; cursor and data fidelity tests |
| UX-12 | Diagnostics and event investigation | UX-04/11; fault-to-object journey |
| UX-13 | Requirements and verification | UX-04; baseline protection, bidirectional trace |
| UX-14 | Project lifecycle, notes, storage, reports | UX-04; conflict/recovery/parity |
| UX-15 | Guided onboarding, templates and local help | UX-04/07-14; novice task studies |
| UX-16 | Accessibility and localization | UX-02 onward; automated and manual evidence per screen |
| UX-17 | Optional extension and AI surfaces | UX-04; separate admission, off-mode parity |
| UX-18 | Desktop packaging and multi-window | UX-03/05; platform qualification candidate evidence |
| UX-19 | Presentation and website screenshot updates | UX-07/11; actual screenshots with truthful status |
| UX-20 | Performance and reliability | UX-03 onward; comparative profiling, soak tests |
| UX-21 | Full feature parity and UX validation | UX-01 and all applicable work packages; exact trace and results |
| UX-22 | Controlled cutover/rollback | UX-21; approval and clean install/recovery, legacy retirement only after parity |
| UX-23 | Final exact-revision audit and closure | UX-22; independent review and unresolved gaps reported |

## 10. Verification and proposed acceptance thresholds

Targets below are proposed and must be reconciled with existing performance/authority requirements. Never mark them achieved before execution.

- Core local UI actions p95 <=100 ms input-to-visible feedback on defined reference hardware, excluding explicitly asynchronous runtime completion; measure shell and loaded workload separately.
- Target 60 FPS median on defined reference GPU/scene and 30 FPS median on specified low-end GPU/scene; report p95/p99 frame times, stalls, CPU/GPU/memory, quality settings and OS/driver. Adaptive graphics may not alter engineering values.
- Proposed usability targets: at least 5 representative novice and 5 experienced participants, >=90% completion of defined core tasks without moderator intervention, record time/error counts and feedback; small sample is formative not proof of global usability. Initial tasks: create sample, choose profile, validate, run, inspect ECU, find signal, export evidence. No arbitrary click limit for safety-confirmed actions.
- 100% mapped current reachable controls and dynamic commands before cutover, with disposition retained/replaced/retired-approved/blocked and evidence; all required behaviors preserved; no fake controls.
- Accessibility: automated axe tests plus manual assistive technology and keyboard checks; no unresolved applicable A/AA failures for claimed scope. Screenshots alone cannot prove conformance.
- Visual regression: deterministic reference captures per screen/theme/density/viewport and error states; reviewed baselines, mask only genuine nondeterminism, retain exact revision/fixture/browser.
- Negative cases: provider unavailable, stale revision, file invalid, conflicting saves, cancellation race, disconnected host, unsupported action, corrupt layout, GPU loss, memory pressure, interrupted operation, locale expansion, no network, extension/AI disabled.
- Test data: label synthetic, recorded and native datasets distinctly; retain raw evidence; do not broaden previous verification claims.
- Evidence per test: ID, feature/requirement mapping, commit, configuration, commands, fixtures, result, artifacts/hash, reviewer, limitation. Use existing requirements/evidence registers rather than declaring a second authoritative verdict.

UX-01 audit record columns: control ID, path and source line, dynamic/static, screen, user intent, handler, capability, context, mutation class, disabled reason, accessible name, keyboard, error/empty/loading states, existing test, parity destination, evidence state, owner, disposition. Include hidden and legacy controls, CSS states, route transitions, exported data and recovery. Every row must be verified by actual source and relevant live test before parity closure.

## 11. Cutover and approval gates

Phase A: audit + design + technology comparison. Phase B: vertical slice (project -> vehicle -> existing admitted provider -> signal -> evidence), with feature flag and old UI preserved. Phase C: integrate remaining workbenches using shared contracts. Phase D: qualification candidate, parity, usability and platform evaluation. Phase E: controlled default entrypoint change, rollback instructions, then remove obsolete current-tree frontend only after approval. Keep tags, history, retained evidence and unique branch work.

Pending: full source/control audit; exact feature mappings to controlled requirements; high-fidelity designs and interactive prototype; comparative benchmarks; licensed model creation/acquisition; framework/packaging decision; implementation; live tests; independent review; formal product acceptance. No claim of production readiness or safety compliance.

Decision log for this proposal: ten engineering perspectives with shared project identity; new visual shell; progressive disclosure; existing runtime and authority retained; proposed palette and performance targets; no stack migration without demonstrated benefit and authorized ADR. These are design proposals, not signed approvals. The next implementation gate is UX-01/02/03; do not start wholesale replacement while they remain unresolved.

---

## Addendum — design-direction acceptance (2026-12-21)

Provenance: `DELEGATED_AGENT_DECISIONS_2026-12-21`. This section records delegated decision **D-10** against this specification (Document STU-UX-NEXT-001, Revision 0.1, dated 2026-12-13). Nothing here rewrites the original text: the header, the §10 proposed acceptance thresholds and the §11 cutover and approval gates are preserved exactly as written, and the document's revision stays 0.1 — an addendum is not a reissue.

### The decision

- **The design direction of this specification is accepted** as the working frontend design direction for the next-generation UI/UX program. The decision was recorded 2026-12-21 by a delegated engineering agent acting under owner delegation. No human name is recorded as decider, reviewer or approver; none was supplied.
- The accepted object is the **design direction only**. This is not a qualification, a certification, a conformance statement, an approval, or a product acceptance in the §30 sense, and it must not be read as any of them.
- **No §30 baseline state changes and none is implied**: product acceptance remains NOT RUN, conformance remains C0, formal requirements signing remains NOT RECORDED, and `docs/requirements/approval.json` upstream remains unsigned `PENDING` — the same baseline statement carried by [delegated-decision-records-2026-12-19.md](governance/delegated-decision-records-2026-12-19.md).
- This specification remains a design proposal. The §10 targets are still proposed and must not be marked achieved before execution; the §11 "Pending" list and the cutover gates are unchanged by this decision.

### Factual correction — `lab/design-tokens.css` does not exist

The §2 migration inventory (line 29) lists `lab/design-tokens.css` as an existing source with "Existing tokens and laboratory presentation". Measured at revision `3794a70285053a047d16c262e9cd7ed6a9f2b40d` (origin `main` == origin `pre-main` at measurement time): **`lab/design-tokens.css` does not exist** — `git cat-file -e 3794a70285053a047d16c262e9cd7ed6a9f2b40d:lab/design-tokens.css` fails with "path … does not exist". Decision D-10 **directs the creation** of the shared token surface (the D-11 token-extraction work) as follow-on implementation; it does not record that the file was created, and no claim is made here that token extraction is implemented. Until that work lands, the §2 row's treatment of `lab/design-tokens.css` as an existing source is stale and is corrected by this addendum only — the original table is preserved.

### Consistency with the estate's claim posture

- [status-and-claims.md](status-and-claims.md) line 13 states verbatim: "No ZARC conformance, certification or hardware/target qualification claim is made by 1.0.0." This addendum makes no conformance, certification or qualification claim of any kind.
- No legal determination is made here.
- Reviewer / approver / review_date: NOT RUN — none was supplied. This record is agent-authored; it is not an independent human review and never becomes one by being committed or merged.

## Addendum — measured surface and elevation inventory (2026-12-24)

Provenance: `DELEGATED_AGENT_MEASUREMENTS_2026-12-24`, agent-authored by fix-wave lane
`zarcstudio.code2`, closing the "undocumented" half of audit row `S2::S2-038`. Reviewer / approver /
review_date: NOT RUN — none was supplied. Nothing here is an approval, a qualification or a
rendered-pixel measurement: `playwright` and `node_modules` are absent in this lane, so every figure
below is read from committed stylesheet and markup source. Where the audit row reported a
computed-style population, that is labelled as not re-measured.

### The token surface exists now, and it is exactly 18 declarations

The "does not exist" correction above was measured at `3794a702`. At the present tip the file exists
and holds, in declaration order, measured by
`grep -o -- '--[a-z0-9-]*:[^;}]*' lab/design-tokens.css`:

`--bg:#080f1d` · `--surface:#111d30` · `--raised:#18283d` · `--line:#34495e` · `--text:#eaf2ff` ·
`--muted:#a9bdd1` · `--accent:#22d3ee` · `--select:#163e55` · `--danger:#ffb1ad` · `--focus:#7de9ff` ·
`--explorer-width:210px` · `--inspector-width:248px` · `--monitor-height:150px` · `--line:#8196ad` ·
`--ux-space-2:8px` · `--ux-space-3:12px` · `--ux-space-4:16px` · `--ux-radius:10px`

The duplicated `--line` is intentional and is documented in the file's own header: the later value
`#8196ad` overrides the base `#34495e`, exactly as the second unqualified `:root` block did inside
`studio/style.css` before the D-11 extraction. There is **no** `--elevation-*`, `--shadow-*` or
`--z-*` token; `grep -c 'elevation' lab/design-tokens.css` returns 0.

### Surface separation is by colour and 1px border, not by shadow

Measured over the four tracked stylesheets
(`git ls-files '*.css'` → `collaboration/collaboration.css`, `lab/design-tokens.css`,
`studio/nested-docking.css`, `studio/style.css`), `grep -rn 'box-shadow:'` yields exactly **three**
declarations, all in `studio/style.css` and all inside
`:root:not([data-theme=contrast])` guards:

| Selector | Declaration | Role |
| --- | --- | --- |
| `#nav button[aria-current=page]` (style.css:117) | `inset 3px 0 0 var(--accent)` | current-page accent bar, not elevation |
| `:root[dir=rtl] … #nav button[aria-current=page]` (style.css:121) | `inset -3px 0 0 var(--accent)` | the RTL mirror of the same bar |
| `dialog` (style.css:129) | `0 20px 60px rgb(0 0 0 / .32)` | the only overlay shadow in the repository |

`studio/nested-docking.css` carries **zero** `box-shadow` and **zero** `z-index` declarations
(`grep -c 'box-shadow\|z-index' studio/nested-docking.css` → 0), so docked and nested panels are
separated only by `1px solid var(--line)` borders and by the background ramp
`--bg #080f1d` → `--surface #111d30` → `--raised #18283d`, with `--select #163e55` for the selected
state. That is the whole surface system, and it is consistent rather than accidental.

### The stacking order the source actually defines

There are **four** `z-index` declarations in the tracked stylesheets; three belong to the
`index.html` document (`collaboration.css` is linked only by `collaboration/collaboration.html`):

1. `.viewport:fullscreen #vehicleCanvas` — `z-index:5` (style.css:53)
2. `.skip` link — `z-index:10` (style.css:1)
3. `.cockpit-dropdown` — `z-index:40` (style.css:140)
4. `.cockpit-context-menu` — `z-index:60` (style.css:143)

Modal dialogs do **not** participate in that order. They are raised by the dialog top layer, not by a
z-index: `showModal()` appears at 15 call sites against 7 `.open()` call sites
(`grep -rno 'showModal()' --include='*.mjs' --include='*.html'` excluding `sdk/`), and no `z-index` is
declared for `dialog` anywhere. So the implemented stacking order is:
*docked panel (auto) < fullscreen badge 5 < skip link 10 < cockpit dropdown 40 < context menu 60 <
any `showModal()` dialog (top layer) < the `::backdrop`-less non-modal `.open()` dialogs, which sit in
normal flow at auto.* Keyboard containment for the modal case is handled separately by the
Tab-trap keydown guard declared at `studio/app.mjs:55-57` (the comment names lines 55-56, the
listener is line 57), not by elevation.

### Two figures in the audit row are attributable to stylesheet source

The row's rendered population named the untokenised overlay shadows
`rgba(0,0,0,.133) 0 1 14` and `rgba(0,0,0,.2) 0 8 26`. Neither string appears in any tracked
stylesheet (`grep -rn 'box-shadow' --include='*.css' .` excluding `sdk/` returns only the three rows
above), and no inline `boxShadow` assignment exists in any tracked `.mjs` or `.html`
(`grep -rn 'boxShadow' --include='*.mjs' --include='*.html' .` excluding `sdk/` → 0). If those two
shadows were read off computed styles, they arrive from outside this repository's CSS — the browser's
own default styling of `dialog`/`menu`-family elements is the expected source — and the "untokenised"
attribution in that row should be corrected to name them as UA defaults rather than authored Studio
declarations. This lane cannot confirm that reading, because it cannot render a page; the register's
computed-style counts (9 background colours, 7 text colours, 994/995 `z-index:auto`) are therefore
reported as **not re-measured here**, and only the source-level counts above are claimed.

### Why `--elevation-1..3` was not implemented in this lane

The row's primary acceptance is to define `--elevation-1..3` and assign them. Two measured blockers:

- `tests/design-tokens.test.mjs:96` asserts the master surface equals a **pinned inventory,
  name-for-name and value-for-value** (`PINNED_INVENTORY`, lines 31-42). Adding any token to
  `lab/design-tokens.css` fails that gate until the inventory itself is amended, and the file's header
  requires "a value change without a dated record under `docs/governance/`" to fail as well. That is a
  deliberate pin, not an oversight.
- Assigning the new tokens to dialog, dropdown and context menu changes rendered output, and the
  acceptance is expressed in computed-style populations ("all shadows resolve to ≤3 named tokens")
  that this lane has no browser to measure. Making that edit unverified would trade a documented
  state for an asserted one.

The documentation gap is therefore closed here; the tokenisation itself remains open and is reported
as such.

