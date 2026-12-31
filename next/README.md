# Studio Next — M4 workbench rewrite

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

Development branch candidate only. No human approval, qualification, release or full parity is claimed.

This is the continuing implementation of the independent React/TypeScript workbench. It imports the existing authoritative project model, not the previous presentation modules. M4 is defined by the repository roadmap: graph validation, transactions, undo/redo and resource/placement comparisons.

## Candidate development

From this directory, install the candidate dependencies, run `npm run dev`, and open the URL printed by Vite. Run `npm test` for focused domain tests and `npm run build` for TypeScript and bundling. Dependencies are proposed exact versions; a generated lockfile, resolved dependency inventory, build verification and formal selection are still outstanding. Do not copy this manifest over the controlled baseline.

## Candidate workbench surfaces in source

- Architecture visualization driven by authentic project topology
- Service placement using the domain transaction API
- Project graph validation; undo and redo
- Vehicle and architecture templates and resource comparisons
- Synthetic spatial controller visualization using Babylon.js with WebGPU/WebGL fallback
- Validated portable project configuration import and export
- Educational deterministic reference simulation, fixed-step session and retained recording
- All eleven top-level engineering workspaces and twenty perspective navigation/panel presets; ten role-focused navigation orderings
- Multi-project lifecycle, scene editing, connections, offline calibration, declared vendor import and local manifest discovery
- Genesis fictional supplier catalog, declared compatibility, contract editing, logical nominal runtime and twenty guided actions
- Synchronized multi-signal frame replay and trace filtering, controlled trace and upstream applicability inventory, candidate scenario campaigns

The spatial layout includes authored vehicle geometry, admitted local embedded material maps, controller anchors, terrain, roads and bounding-box buildings; it is not a full vehicle digital twin. No synthetic data masquerades as real telemetry.

## Migration gates

1. Map every requirement and existing engineering perspective to replacement behavior and its test.
2. Port native persistence and remaining import/export families, full vehicle scene, selection and editing, signal and replay views, simulation, engineering verification, extensions and remaining workflows using existing domain APIs.
3. Prove functional parity, accessibility, offline operation and cross-platform performance with repeatable tests.
4. Remove superseded UI modules and entry points from the branch only after the replacement is complete. Retain the authoritative domain, requirements, data fixtures and still-applicable verification.
5. Qualify new runtime dependencies, bundling, and deployment. Candidate dependency entry points are not approved product entry points.
6. Beyond M4: replaceable simulation and co-simulation (M5), cockpit/visual modeling and teaching (M6), optional collaboration and advanced extensions (M7), release evidence and performance (M8).

Focused business-model checks for placement, undo/redo, validation, comparison, project round-trip and reference determinism passed on an existing local snapshot whose domain/project source blob digests matched main. Three additional lifecycle tests passed against the local retained-domain snapshot. Controlled trace assembly returned 71 local records and 428 upstream obligations with candidate applicability; the retained v0 fixture rejected both incompatible ESC alternatives and accepted the compatible declaration, with 20 calculated checks per configuration. These are domain checks only. The new React application has not been built or browser-tested; those checks are NOT RUN.

The baseline UI is still present in the branch while these gates are open. This branch is not complete and must not be merged as a production release.

## Executable validation continuation — 2026-12-31

On source baseline `05077577ddcc516cd1e7cef4363b38a6c98085fa`, the previously blocked candidate registry installation and real `npm run build` succeeded. The focused `npm test` suite passes 18 tests. A locally generated candidate lock allowed an `npm ci --ignore-scripts` rehearsal; it is not committed pending the repository's controlled dependency decision. No product dependency or root launch entrypoint has changed.

For the focused candidate browser journey, build the candidate, then start `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` from `next/`. In another terminal run `python next/tests/browser-recovery-smoke.py` from the repository root using an independently installed Playwright/Chromium environment (optional `ZARC_TEST_CHROMIUM` executable override). The test origin must be disposable: the journey explicitly changes candidate local-storage contents in its isolated browser context. This is a focused candidate check, not complete M4 feature parity or release approval.

See [MIGRATION.md](MIGRATION.md) for precise executed results, evidence scope and remaining limitations.

The separate Genesis fixture browser journey is available as `python next/tests/browser-genesis-smoke.py` from the repository root against the same production preview and disposable Playwright/Chromium context. It executes all 20 guided actions and verifies the exported synthetic evidence, fault event replay and declaration-basis guards. Both browser scripts are focused candidate checks; see the v0 inventory for scope and known incomplete declarations.

The Vehicle environment plan provides staged schematic 2D authoring of road waypoints and properties, seven object collections and individual terrain elevations, with validated JSON exchange and a single undoable project apply. Run `python next/tests/browser-environment-smoke.py` against the same built preview to verify the focused graphical-authoring journey. Structure-linked road geometry requires explicit document review; full 3D manipulation and physical fidelity remain outside this candidate check.

The focused advanced browser journey is available as `python next/tests/browser-advanced-smoke.py`. It checks actual 3D gizmo translation and staged transform/export/undo, observed graphics diagnostics, a subset of localized controls and the retained native storage contract using a test-only mock bridge. Real native host and hardware WebGPU qualification remain separate gates. The Project page does not attempt native storage if the authorized preload bridge is unavailable.

Genesis also includes offline Native capture inspection: import a bounded raw UART capture together with an independently obtained SHA-256, inspect discrete sequence observations and export parsed evidence without associating it with synthetic simulation or a live provider. The Genesis smoke script uses explicitly fictional grammar-test bytes; actual native capture authenticity and physical acceptance remain unverified.

The Simulation workspace now exposes explicit authenticated fixed-batch native execution through the retained same-origin loopback runtime client. A connected authorized host, operator token and admitted profile are required; interrupted observation can be retried or reattached without issuing another run. Native observations and canonical admitted recordings are separate from synthetic simulation. Disconnecting does not cancel a running host operation. The token remains in memory only. Browser route fixtures exercise this contract without hardware access.

The Verification workspace contains a bounded WebGPU compute/readback probe with JSON export. It reports API/adapter availability, reported fallback status (if exposed), exact readback values and functional result; it never declares physical hardware qualification. Run on a supported physical device and retain separately reviewed hardware, driver, browser and benchmark evidence before release. The accessibility browser journey is `python next/tests/browser-accessibility-smoke.py`; it checks keyboard focus, locale attributes and exportable probe results, not full WCAG compliance.
