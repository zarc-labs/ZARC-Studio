# Source disposition and cutover inventory

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

## Measured scope

Read-only local retained-source inventory at snapshot `b7b40c345c79df1d551914f4f7da98b6f9f77e61`: 3,194 tracked paths, 1,371 files matched the programming/source-extension census, 259,267 newline-delimited lines (including final empty lines), zero read failures. This is a complete mechanical read of the matched source files at that snapshot, not an exhaustive semantic audit, deletion authorization or verified inventory of the current remote head.

The static text scan observed 166 non-`studio/` and non-`ui/` source files containing legacy path references. This is a conservative candidate count, including tests, documentation generators and mirrors; it is not an import-graph proof.

| Source group | Files | Lines | Legacy-reference candidates |
|---|---:|---:|---:|
| studio | 68 | 34,811 | — |
| ui | 3 | 370 | — |
| lab | 207 | 47,733 | 10 |
| core | 21 | 3,632 | 1 |
| requirements | 6 | 575 | 0 |
| contracts | 2 | 508 | 0 |
| runtime | 6 | 1,604 | 0 |
| services | 19 | 3,895 | 0 |
| desktop | 14 | 1,764 | 2 |
| collaboration | 4 | 533 | 0 |
| diagnostics | 11 | 1,132 | 0 |
| tests | 565 | 78,133 | 108 |
| tools | 178 | 31,653 | 26 |
| sdk | 230 | 50,121 | 14 |
| cli | 11 | 1,013 | 1 |
| examples | 24 | 1,635 | 2 |
| public-site | 1 | 113 | 1 |
| root | 1 | 42 | 1 |

## Disposition by presentation family

The following lists every observed file in `studio/` and `ui/`. Files are candidates for the separately verified cutover, not yet-deleted files. Preserve only actual retained functionality and authored data; do not assume modules with DOM references contain no business logic.

| Family | Files | Disposition required |
|---|---|---|
| Root application | `studio/app.mjs`, `studio/style.css`, `studio/icons.mjs`, root `index.html` | Replace with one validated React entry point and stylesheet; update the product entrypoint, hosts, packaging and tests before removal. |
| Layout and interaction | `studio/analysis.mjs`, `studio/layout-recovery.mjs`, `studio/scratch-recovery.mjs`, `studio/nested-docking.mjs`, `studio/nested-docking.css`, `studio/workspace-presets.mjs`, `studio/virtual-window.mjs`, `studio/w2-ux-completion.mjs`, `studio/w3-ux-cockpit.mjs`, `studio/w4-loading-states.mjs` | Port remaining layout, recovery, preferences, loading and cockpit behaviors; remove superseded presentation only after browser journey parity. |
| Authoring locale assets | `studio/i18n-ar.mjs`, `studio/i18n-de.mjs`, `studio/i18n-en.mjs`, `studio/i18n-es.mjs`, `studio/i18n-fr.mjs`, `studio/i18n-hi.mjs`, `studio/i18n-it.mjs`, `studio/i18n-ja.mjs`, `studio/i18n-ko.mjs`, `studio/i18n-ml.mjs`, `studio/i18n-pt.mjs`, `studio/i18n-zh-Hans.mjs`, `studio/i18n-zh-Hant.mjs`, `studio/i18n-catalogs.mjs`, `studio/i18n-registry.mjs`, `studio/i18n-locales.mjs`, `studio/i18n.mjs` | Preserve authored locale data and necessary pure lookup semantics. Replace DOM binding, preserve lazy delivery and parity gates. |
| Architecture and modeling | `studio/digital-twin.mjs`, `studio/ecu-replacement.mjs`, `studio/scene-editor.mjs`, `studio/service-allocation.mjs`, `studio/vehicle-composer-ui.mjs`, `studio/vehicle-live.mjs`, `studio/vehicle-live.css`, `studio/w4-render-surfaces.mjs` | Keep model contracts in headless domain, migrate remaining composition and renderer UX. New scene and architecture transaction surfaces exist; exact original journeys remain unverified. |
| Simulation and recording | `studio/scenario-editor.mjs`, `studio/scenario-regression.mjs`, `studio/scenario-worker.mjs`, `studio/virtual-simulation.mjs`, `studio/measurement-tools.mjs`, `studio/synthetic-observability.mjs`, `studio/genesis-native-capture.mjs`, `studio/runtime-observation.mjs`, `studio/runtime.mjs` | Retain pure workers and admitted data contracts where required. Complete native observation parity and remaining replay/visualization workflows before deleting wrappers. |
| Software and workflows | `studio/development.mjs`, `studio/engineering.mjs`, `studio/mission.mjs`, `studio/mission-board.mjs`, `studio/mission-workbench.mjs`, `studio/project-services.mjs`, `studio/requirements.mjs`, `studio/assistant-workspace.mjs` | Separate headless logic and user-visible workflows, preserve real records and replace DOM bindings. |
| Demonstration | `studio/android-central-demo.mjs`, `studio/android-central-model.mjs`, `studio/demo-cockpit-views.mjs`, `studio/demo-shell.mjs` | Distinguish educational fixture models from obsolete demonstration presentation; verify all required use cases in the new shell. |
| Controlled interface and provider boundaries | `studio/bus-campaign.mjs`, `studio/collaboration-launch.mjs`, `studio/oaif-review-panel.mjs`, `studio/oaif5-admission-pair.mjs`, `studio/oaif5-authority.mjs`, `studio/oaif5-conformance.mjs`, `studio/oaif5-contract.mjs`, `studio/oaif5-zonal-lab.mjs`, `studio/oaif5-zonal.mjs` | Do not delete controlled data, authority vocabulary, versioned contract or existing verification paths as though they were presentation. Classify and migrate permitted display surfaces independently. |
| Client contracts | `ui/native-workspace-client.mjs`, `ui/response-text.mjs`, `ui/runtime-client.mjs` | Preserve necessary shared client contracts and bounded transport semantics. Retire only obsolete UI-specific consumers after verification. |

## M4–M8 architecture

- M4: use the same validated `Project`, topology and portable configuration contracts for all views; transactions and undo/redo are centralized. Workspace panes render one instance per view, not cloned projects.
- M5: preserve the existing fixed-step reference engine and scenario batch runner as replaceable domain providers, not React component state. Separate nominal Genesis fixtures from canonical project and recording data. Native and co-simulation parity remains open.
- M6: preserve scene and vehicle data, localized authored assets and educational demonstration workflows, while keeping presentation in React components.
- M7: retain declared extension lifecycle and explicitly staged project application; do not introduce new executable or external-provider capability by UI migration.
- M8: use retained controlled trace/release records and real measured probes; no candidate result constitutes qualification. Maintain consolidated verification, dependency and host admission decisions.

## Removal gate

Do not claim cutover completion: the product root still starts the existing UI, 166 static legacy-reference candidates remain, and the candidate dependency install and browser build were blocked by npm registry resolution. Under the repository's existing instructions, do not remove required verification or change controlled dependency and entrypoint records without the actual owner review record and verified replacement. No backup folders or copied legacy presentation modules were added to the branch in this continuation.

The next deletion pass must be based on the exact branch import/host/test closure after executable feature parity, otherwise removal would break the only currently admitted launch surface.

## Current branch inventory and build correction — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. GitHub recursive tree of exact baseline `05077577ddcc516cd1e7cef4363b38a6c98085fa` (tree `99686ebaf63b8de386110370469e197c72e9aa13`, not truncated): **3,350 tracked blobs**, 114 directory tree entries, 1,537 blobs ending in `.mjs,.js,.ts,.tsx,.jsx,.py,.css,.html,.c,.h,.cpp,.hpp,.rs,.sh,.ps1,.go,.java,.cs,.cmake,.yml,.yaml`. The latter is an explicitly defined extension census, not necessarily comparable to the prior census and not a semantic file-by-file audit.

The previous npm availability blocker was resolved for this focused candidate run. Actual dependency-resolved TypeScript and Vite production bundling succeed; the full legacy import/host/test closure and packaging remain unverified. No source was removed and the authorized root entrypoint remains unchanged. This measured correction does not authorize cutover, dependency admission, or a release. The remaining duplicate production presentation stays until the comparative replacement journeys, host and package checks, and owner gates are complete.

## Candidate progress and remaining cutover blockers — 2026-12-31

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31. Baseline `4bab5c5b133623ebd36efec2634c8c3f07fb5efc`.

The new scene viewport uses Babylon gizmos for validated root transforms and the native workspace page consumes the existing bounded `ui/native-workspace-client.mjs` transport (not a legacy DOM surface). These are examples of replacing presentation without duplicating authority. The corresponding legacy UI modules cannot yet be deleted: the native disk/selection/build/provider journeys, document and asset workflows, complete 39-feature comparative behavior, cross-platform packaging, performance and locale/accessibility qualification still need evidence. The 13 retained locale catalogs are authoring assets, not duplicate presentation; the candidate-specific catalog is separate and provisional.

No dependency or root launch change was attempted; the repository owner approval requirement for controlled surfaces remains. A passing candidate build or observed graphics backend does not substitute for the legacy removal gate.

## Main-tree cleanup audit — 2026-12-31

Provenance: `DELEGATED_AGENT_CLEANUP_2026-12-31`. Exact starting revision `4e503b578ea7c8fbc72f9a44bbe3582bf968b3a3`, tree `2ed35748c0415d8e69c40ba2d8146f0d0c6285f4`. The GitHub recursive tree was not truncated. This is agent-authored inventory and focused cleanup evidence, not independent review or release approval.

- Census: 3,389 tracked blobs, 3,151 distinct blob IDs; 238 identical-content pairs. Of these, 237 are generated SDK mirror/source pairs; the other is the root and vendored OAIF license. Identical bytes do not imply redundant ownership or obsolete code.
- GitHub blob reads returned text for 3,353 tracked paths (3,115 distinct blobs), 492,164 logical lines counting mirrored paths. The 36 unsuccessful blob reads were all binary path types: 29 evidence images/videos, 5 GLB examples, one HDR environment asset and one WebP site image. These were enumerated but not decoded. No full semantic review of every line or binary inspection is claimed. Normal Git access failed certificate verification; local verification used the available partial source checkout.
- The text pass conservatively scanned exact basenames of all `studio/`, `ui/`, `next/` and `docs/archive/` paths. It counted incoming referencing paths separately from exact full-path strings. The method is a text screen, not semantic reachability (extensionless imports, dynamic routes, generated surfaces and public consumers need separate checks).
- Removed `studio/SURFACE-INVENTORY.md` (63,663 bytes), a generated L7 snapshot explicitly derived at `4286b4ad343657459018ff1a55fa96d4982f25ee`, not the current cutover inventory. No other readable tracked path named `SURFACE-INVENTORY.md`. Its former contents remain available at the starting revision; the current disposition and migration documentation are retained. The deletion is of a stale inventory, not a workflow or evidence gate.
- The archived upstream engineering plan has three exact references (the migration cutover record, repository audit and QA register). It is explicitly retained as an immutable imported source; deleting it would break recorded provenance. Dated governance/evidence, historical manifest checks, public SDK, upstream pins and test fixtures were not deleted as obsolete implementations.
- `studio/app.mjs` appeared in 134 other readable paths (108 exact full-path references), including the root HTML, desktop host, workflow and test files. The legacy shell is still the declared root entrypoint. Shared locale assets/client contracts remain used by the candidate. The existing module-usage tool and disposition record explicitly identify public, governed-task, test-only and unresolved owner-decision categories; none may be inferred dead from age or static inbound count. Cutover still needs feature/host/package parity, owner dependency/contract gates and repository-wide verification.
- Candidate TypeScript unused-code check found four stale source-workbench imports left by the source panel replacement, one unused environment-plan import and two unused measurement timestamp variables. Removed all seven and enabled `noUnusedLocals` and `noUnusedParameters` in the candidate compiler config to prevent recurrence.
- Verification: 46/46 candidate unit tests, production build (existing oversized Babylon chunk warning), focused parity and environment browser journeys passed. Full repository verification, actual hardware qualification, complete translation/accessibility and independent review NOT RUN in this cleanup pass.

Only verified stale inventory/declarations were removed. The active root launch entrypoint, locked dependency/contract surfaces, generated SDK, required checks and dated evidence are unchanged. The remaining whole-repository semantic review and legacy removal are not represented as complete.

## Private candidate dead-code and fixture hygiene — 2026-12-31

Provenance: `DELEGATED_AGENT_CLEANUP_2026-12-31`. Starting revision `78b52cbd4ce4b79bf4f2c80f06131ffdcbca9ece`. All 81 candidate tracked file hashes were matched to the starting tree before editing. The candidate package is private; its exported declarations are not the public SDK contract.

- Removed 24 unused named declarations from the imported Genesis fixture: superseded fault/trace/view/project types, unused signal lookup helper, redundant node/link/service maps, an unused zone filter, an unused provenance type and the unused placeholder vehicle-template array. The active runtime state, event projections, contract definitions, topology, supplier catalog, compatibility/regression model and actual workbench template selection remain. Removed the unused `RuntimeState` re-export and the obsolete `SoftwarePanel` alias; the application now imports `SourceWorkspacePanel` directly.
- Internalized 34 previously exported declarations with only same-module consumers, retaining their implementation. A TypeScript language-service symbol-reference screen of the private candidate `src`, tests and tools found no unused named top-level exports among the 169 remaining declarations. This is a bounded static reference screen, not proof of dynamic runtime reachability or an audit of public SDK consumers.
- Repaired the 44 Unicode replacement characters in four Genesis source files (including characters removed with dead placeholder declarations); restored `°C` and `N·m` consistently in the synthetic contract and supplier declarations without changing signal values. Removed four stray carriage returns in the fixture source. These are candidate synthetic data and display fixes, not changes to controlled upstream contracts. The regenerated fixture evidence identifiers may differ because declaration text changed; no earlier evidence is rewritten.
- Added regression checks to the existing Genesis candidate suite: intact unit identity in contract/catalog/fixture projection, strict UTF-8/no replacement character/LF/final newline for candidate source, and resolved consumers for private named exports. No third-party or runtime dependency added; the export guard uses the existing TypeScript dev toolchain. Candidate tests 49/49, production build successful with the known Babylon chunk-size warning, seven focused browser journeys passed. Physical WebGPU unavailable, full revision-bound repository verification and independent review NOT RUN.

The earlier audit's legacy launch/dependency/packaging gate still applies. The root `index.html`, active `studio/` product shell, generated SDK and evidence integrity checks remain intact. The dated module graph record includes 44 historical owner-decision candidates; these are not automatic deletion authorizations, and many have test, documentation, governed tooling or catalog consumers. The candidate cleanup does not claim that all legacy features are replaced or that the remaining root modules are safe to delete.
