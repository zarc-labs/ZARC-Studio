# Studio Next — M4 workbench rewrite

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

Development branch candidate only. No human approval, qualification, release or full parity is claimed.

This is the continuing implementation of the independent React/TypeScript workbench. It imports the existing authoritative project model, not the previous presentation modules. M4 is defined by the repository roadmap: graph validation, transactions, undo/redo and resource/placement comparisons.

## Candidate development

From this directory, install the candidate dependencies, run `npm run dev`, and open the URL printed by Vite. Run `npm test` for focused domain tests and `npm run build` for TypeScript and bundling. `npm test` runs `node --import tsx --test tests/*.test.mjs`: six of these suites import `src/*.ts`, and the Node 22 build this repository targets has no type-stripping compiled in (`node --experimental-strip-types` answers `ERR_NO_TYPESCRIPT`; measured 2027-01-01 that clause is true of the system `node` on this estate host, v22.22.1, and false of the estate's own v22.24.0 — see "Which Node 22 the loader was justified against"), so `tsx` is declared in `devDependencies` rather than assumed. Install it with the rest of the candidate dependencies before running. Dependencies are proposed exact versions; a generated lockfile, resolved dependency inventory, build verification and formal selection are still outstanding, which is why `next/package-lock.json` is ignored rather than committed. Do not copy this manifest over the controlled baseline.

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

## Test entrypoint repair — 2027-01-01

Dated correction to the paragraph above; that paragraph stands as the measurement it recorded.

The declared `npm test` entrypoint was broken as shipped, not the tests. It read
`node --test tests/*.test.mjs` with no TypeScript loader while `src/` is TypeScript, and the Node 22
build this repository targets has no type-stripping compiled in, so six of the seventeen top-level
suites died at import with `ERR_UNKNOWN_FILE_EXTENSION` on `src/domain.ts`,
`src/environment-edit.ts`, `src/genesis/contracts.ts`, `src/native-build.ts`, `src/webgpu-probe.ts`
and the module they pull in. Measured on `release/7.0.0-rc` before the repair: exit 1, 6 failing
suites. The loader is now declared in `devDependencies` (`tsx` at an exact version) and wired into the
script as `node --import tsx --test tests/*.test.mjs`, so the manifest states what the entrypoint
needs instead of relying on an unrecorded manual install. Measured after the repair on the same tree:
`npm test` in this directory exits 0 with `# tests 49`, `# pass 49`, `# fail 0`, `# skipped 0`. The
18-test figure above was a smaller suite at a different baseline; 49 is the count for this one.

### Which Node 22 the loader was justified against — 2027-01-01

Provenance: `DELEGATED_AGENT_REMEDIATION_2027-01-01`. The paragraph above stands as the record of what was
observed and of what changed; its *causal* clause does not survive re-measurement, and the "seventeen
top-level suites" figure is a mislabel. Re-measured on a clean copy of this tree at `817971f5` with the
pre-repair command `node --test tests/*.test.mjs`, nothing installed, `next/node_modules` reused as found:

- **Estate Node v22.24.0 — the build this repository actually targets:** exit **0**,
  `# tests 49`, `# pass 49`, `# fail 0`, `# skipped 0`. `process.features.typescript` is `"strip"`, so the
  build has type-stripping compiled in and enabled by default, and each module the paragraph names —
  `src/domain.ts`, `src/environment-edit.ts`, `src/genesis/contracts.ts`, `src/native-build.ts`,
  `src/webgpu-probe.ts` — imports natively with no loader. No `ERR_UNKNOWN_FILE_EXTENSION` occurs.
- **System `node` v22.22.1 on the same host:** exit **1**, `# tests 17`, `# pass 11`, `# fail 6`, with 18
  `ERR_UNKNOWN_FILE_EXTENSION` records across exactly six files (`environment-editor`, `genesis-fixture`,
  `native-build`, `webgpu-probe`, `workbench-lifecycle`, `workbench-project-integration`).
  `process.features.typescript` is `false`, and `--experimental-strip-types` on a `.ts` import answers
  `ERR_NO_TYPESCRIPT` — the failure the paragraph describes is real, and it is real **on this build only**.

So "the Node 22 build this repository targets has no type-stripping compiled in" was a reading taken on the
wrong interpreter for its own claim, and "six of the seventeen top-level suites" conflates two different
things: `# tests 17` is the TAP count of *test cases* the run reported, not a count of suites, and
`next/tests/` holds **nine** top-level `*.test.mjs` files, of which six died. Six of nine, on v22.22.1.

What this does not license is removing the loader. `tsx` in `devDependencies` and
`node --import tsx --test` make the entrypoint independent of which 22.x build a contributor happens to
have on `PATH` — v22.22.1 is a live build on this estate, and `main-verification-pilot.yml` resolves the
leg through `setup-node` rather than an absolute interpreter — so the repair stays, the justification is
corrected, and the dependency-selection decision for `tsx` remains the owner's, exactly as the next
paragraph states it. Re-measure both readings with `~/.local/opt/node/bin/node --version &&
~/.local/opt/node/bin/node -p process.features.typescript` against `node -p process.features.typescript`,
then run the pre-repair command in this directory on each.

This adds a **development-only** dependency to the candidate manifest. Nothing under `dependencies`,
no root `package.json`, no root lockfile and no launch entrypoint changed, so `tools/licence.mjs`, the
shipped SBOM and the dependency-change gate — which read the root inventory only — are unaffected.
Selecting `tsx` into the estate's admitted inventory is still an owner decision; `next/package-lock.json`
is ignored rather than committed for exactly that reason.

For the focused candidate browser journey, build the candidate, then start `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` from `next/`. In another terminal run `python next/tests/browser_recovery_smoke.py` from the repository root using an independently installed Playwright/Chromium environment (optional `ZARC_TEST_CHROMIUM` executable override). The test origin must be disposable: the journey explicitly changes candidate local-storage contents in its isolated browser context. This is a focused candidate check, not complete M4 feature parity or release approval.

See [MIGRATION.md](MIGRATION.md) for precise executed results, evidence scope and remaining limitations.

The separate Genesis fixture browser journey is available as `python next/tests/browser_genesis_smoke.py` from the repository root against the same production preview and disposable Playwright/Chromium context. It executes all 20 guided actions and verifies the exported synthetic evidence, fault event replay and declaration-basis guards. Both browser scripts are focused candidate checks; see the v0 inventory for scope and known incomplete declarations.

The Vehicle environment plan provides staged schematic 2D authoring of road waypoints and properties, seven object collections and individual terrain elevations, with validated JSON exchange and a single undoable project apply. Run `python next/tests/browser_environment_smoke.py` against the same built preview to verify the focused graphical-authoring journey. Structure-linked road geometry requires explicit document review; full 3D manipulation and physical fidelity remain outside this candidate check.

The focused advanced browser journey is available as `python next/tests/browser_advanced_smoke.py`. It checks actual 3D gizmo translation and staged transform/export/undo, observed graphics diagnostics, a subset of localized controls and the retained native storage contract using a test-only mock bridge. Real native host and hardware WebGPU qualification remain separate gates. The Project page does not attempt native storage if the authorized preload bridge is unavailable.

Genesis also includes offline Native capture inspection: import a bounded raw UART capture together with an independently obtained SHA-256, inspect discrete sequence observations and export parsed evidence without associating it with synthetic simulation or a live provider. The Genesis smoke script uses explicitly fictional grammar-test bytes; actual native capture authenticity and physical acceptance remain unverified.

The Simulation workspace now exposes explicit authenticated fixed-batch native execution through the retained same-origin loopback runtime client. A connected authorized host, operator token and admitted profile are required; interrupted observation can be retried or reattached without issuing another run. Native observations and canonical admitted recordings are separate from synthetic simulation. Disconnecting does not cancel a running host operation. The token remains in memory only. Browser route fixtures exercise this contract without hardware access.

The Verification workspace contains a bounded WebGPU compute/readback probe with JSON export. It reports API/adapter availability, reported fallback status (if exposed), exact readback values and functional result; it never declares physical hardware qualification. Run on a supported physical device and retain separately reviewed hardware, driver, browser and benchmark evidence before release. The accessibility browser journey is `python next/tests/browser_accessibility_smoke.py`; it checks keyboard focus, locale attributes and exportable probe results, not full WCAG compliance.

### Release-blocker checks

The Project workspace includes **Exact stored project build**. Connect to the authorized local host, inspect the stored identity, and explicitly request a build of that revision. This does not save or submit the synthetic editor. Start and cancel re-check host state; uncertain outcomes require an explicit refresh, never an automatic retry. Retained history and the current host observation can be exported. A disconnected UI never means the build was cancelled.

From a complete clean checkout with installed, reviewed dependencies and the existing Python Playwright/Chromium fixture tooling, run:

```sh
python next/tools/verify_release.py --output /path/outside/repository/studio-verification
```

The runner invokes the root JS, Python, register and dependency-record checks plus the candidate inventory, unit tests, production build and all seven browser journeys. It records individual exit codes and logs; it is not the consolidated CI pilot or an approval. `--candidate-only` permits a focused run on an unbound source closure. No existing server is reused if the local preview port is occupied.

A mechanical candidate dependency inventory can be generated with `node next/tools/dependency-review.mjs` after obtaining a proposed npm v3 lock. Missing tarball or SHA-512 declarations fail the inventory; its output does not approve packages or verify tarball bytes, licenses or vulnerabilities. The proposed lock and declarations still require exact owner-authored admission.

For separate physical device evidence, serve the built candidate on loopback port 4173 and run the headed Chromium observation tool on a supported physical workstation:

```sh
python next/tools/observe_physical_webgpu.py --device "GPU model" --driver "driver version" --revision FULL_40_HEX_SOURCE_REVISION --output webgpu-device-observation.json
```

It requires a reported WebGPU backend with at least 60 completed frames, three matching numerical compute/readbacks and an explicit adapter-reported non-fallback state. It records operator-declared device/driver/revision and leaves qualification NOT_RUN; evidence must be independently reviewed. A missing adapter, fallback or unreadable fallback flag does not pass.

### Feature-parity workflows

The local source workspace supports multiple scratch documents, explicit UTF-8 file import/export, literal workspace search, exact replacement preview, stale-preview refusal, reviewed apply and one exact replacement undo. It uses the retained lexical workbench for outline/completions, conflict markers and whitespace formatting. Scratch files are not host paths, do not execute, and are not included in portable project or layout storage.

Named workspace layouts can be saved explicitly in browser storage, restored, removed, exported and imported. Only view, related view, split arrangement, panel visibility, role/perspective and display preferences are retained. The candidate layout JSON format is bounded and does not contain project data, credentials, source or recordings. Import rejects unsupported fields or values; saving checks read-back.

The canonical measurement workspace now has editable read-only SDV cockpit bindings, gauge/readout cards, explicit quality, timestamp and clock-domain labels, and validated cockpit layout exchange. Imported layouts must match the complete admitted signal definition catalog; the old declaration-only export is still available. A later missing/invalid sample never falls back to an older valid value. No output or native actuation is invoked; no clocks are inferred.

The seventh focused candidate browser journey is `python next/tests/browser_parity_smoke.py`. The localization inventory `node next/tools/locale-inventory.mjs` reports static translation references and literal-text review candidates. It cannot certify translation completeness or linguistic quality. The existing accessibility journey also checks narrow viewport/enlarged-text reflow on selected workspaces.
