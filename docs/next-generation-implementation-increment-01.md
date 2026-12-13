# Next-generation Studio implementation — increments 01–04

Historical implementation increment and scoped execution record. Subsequent retirement of old frontend paths is recorded in [Studio-only frontend cutover](studio-only-frontend-cutover.md); current setup and capabilities are described in the [root README](../README.md). Do not interpret the historical remaining-work list as a current implementation inventory.

Status: development candidate; acceptance NOT RUN. Original base: 8baf341b6b614348aefee63bf735c9f14df7c0ad. Clean-sheet frontend work is the active product direction. The default browser and trusted host launch URL is the repository root.

The earlier [feature-status snapshot](feature-status.md) is retained byte-for-byte because it is pinned by internal review evidence. Its 26-of-71 count describes that earlier snapshot, not current coverage. Use the [generated requirements register](requirements.md) and [current source evidence reconciliation](current-source-evidence-reconciliation.md) for present states. No new evidence or acceptance is asserted.

## Implementation scope

The new frontend has ten integrated engineering perspectives and does not import, embed, redirect to, or adapt a legacy frontend. It directly composes reusable, already admitted engineering modules. No new framework dependency or host authorization expansion.

- Shell: workspace tabs with pointer reorder and keyboard navigation; primary/secondary perspectives; resizable separators with keyboard alternatives; collapsible explorer, inspector and signal monitor; reversible panel arrangement; saved display preferences; dark/light/contrast/system themes; focus/presentation modes; command search and quick-start workflows.
- Projects: up to eight validated configurations; explicit project switching, separate in-memory scratch state and identities; configuration import/export and opt-in browser recovery; revision-bound native workspace operations and exact saved-project build requests.
- Vehicle and architecture: detailed fictional authored geometry, PBR, illustrative X-ray/exploded/isolated views, GLB/glTF import, shared ECU selection, validated topology edits and service placement, graph and reference architecture comparisons.
- Simulation and native execution: fixed-step reference engine, bounded scenarios, run/pause/step/stop, recording; authorized host profile selection, operation recovery and cancellation, fixed P01 project authoring; provisional and admitted native P01 observation twin separate from synthetic motion; sustained capture progress and retained summaries.
- Measurement: reference capture inspection, admitted native and imported recording views, JSON/CSV exchange, source-domain cursor A/B, exact-time comparisons with explicit alignment, numeric statistics, time windows, retained-sample playback, offline calibration validation/edit/export.
- Development: scratch source, literal search and guarded replacement preview, lexical outline/completion, whitespace formatting, compiler diagnostic parsing; authorized pinned-source operations and exact-digest semantic queries; authorized interactive debugger lifecycle. Semantic rename preview is not an implicit source write.
- Diagnostics and requirements: structured diagnostic inventory/fault/freeze-frame/communication review with filtering and export; controlled trace inspection/export; project-specific local draft editing and review. No controlled baseline mutation or formal acceptance.
- Provenance: native, historical and synthetic observations remain explicitly distinguished; unavailable data is not replaced with invented data.

The obsolete root renderer and CSS (src/app.mjs and src/style.css) are deleted. Other historical workbench/legacy files are not imported by the new application, but remain in the current tree and some remain explicitly served for their existing regression suites. Complete removal and replacement of their unique behavior and dependent verification is not claimed. Preserve tags, history and genuine evidence.

## Executed validation

At a13b1081df7f3544f3f5d31dcc34ce5288770334, static inspection found 282 distinct HTML IDs, ten perspectives, no missing literal DOM references, no unmatched changed-module architecture imports, no iframe and no old controller imports. Five Studio scripts and the renderer parsed as JavaScript script bodies after static module declaration removal. All button IDs have literal source references (not proof every button works).

Eight isolated executions of the retrieved headless source passed: multi-project isolation, duplicate project-name rejection, opt-in recovery round trip, 100 ms reference step with two valid recorded speed samples, recording exchange, source preview/whitespace formatting, local requirement draft submission and five architecture templates. These used an isolated JS module wrapper with UTF-8/clone fallbacks, not an actual browser or native host. New browser journeys cover project isolation and restoration, capture inspection, tabs, splits, separators, source editing and draft workflow when executed.

Local Git DNS resolution remains unavailable. Full Node, browser, GPU, native execution and independent acceptance tests have NOT RUN here. GitHub Actions results are not awaited and are not represented as passing.

## Remaining closure

Full old-tree retirement, exhaustive feature/requirement parity, advanced multi-document semantic edits and debugger controls, full sustained capture/replay visualization, richer measurement/trace workflows, arbitrary docking and detached OS windows, complete accessibility/localization, high-end licensed vehicle asset quality, platform packaging, performance and independent validation. No product qualification, safety claim or complete UI acceptance is asserted.
