# ZARC Studio Virtual Lab — 0.3 development candidate

Run from the root with Node 22+ and Python 3.10+:
1. `npm install --ignore-scripts` (exact Babylon.js 7.54.3 candidate; dependency admission/lockfile audit still required).
2. `npm test` and `python tools/verify.py`.
3. `npm start`; open http://127.0.0.1:8760/lab/ in a supported browser. The original 0.1 demo remains at the root.

The renderer is locally served Babylon.js, not CDN, and uses WebGL 2. WebGPU is not initialized because the UMD build fetches wasm tooling externally, which this offline candidate must not request. Procedural geometry is illustrative, not OEM CAD. All driving, service and ECU operations are virtual. Import examples/lab-vendor.json for declarative supplier signal and ECU type definitions. No proprietary protocol decoder or executable extension is loaded. Projects and recordings are exported/imported as local JSON; the app has no mandatory cloud or hardware interface.

## Project lifecycle

`New` creates a version-1 project from the selected vehicle kind and architecture after the trimmed name passes the 1–100 character rule; an invalid name or choice is rejected before any confirmation or session change. `Import project` reads a local JSON file and validates the document, domain graph and declarative packages before asking to replace the active project. Replacement is confirmed explicitly: a cancelled New or a rejected Open leaves the running simulation, capture, replay, reports and configuration untouched, and reads already pending for a vendor package, recording or asset on the current session stay valid.

A replacement request and the installed session are tracked separately: only a project that was validated, confirmed and actually installed advances the session generation and starts a fresh instance, clearing cross-project undo history, simulation/provider state, capture, trends, replay, reports, removal previews, asset anchors, selection and imported geometry, while role, layout and graphics preferences stay as chosen. That commit also discards imports that were already under way while the replacement was pending, so an older file can never land on the new session; a newer read of the same input supersedes the older one, and stale messages are dropped instead of shown. `Load template` remains a same-session undoable edit and cancels a pending Open.

`Export project` writes the active configuration only—not recordings, reports, assets, history or simulation state—to `zarc-project.json`; import and export share a 2,000,000-byte UTF-8 limit and explicit errors cover malformed JSON, unsupported versions, invalid graphs and invalid packages. The download is a browser artifact, not native filesystem persistence; autosave, workspaces and version migration are out of scope. `examples/lab-project.json` is a portable synthetic fixture with an installed package, a repositioned ECU and a disabled ECU.

## Premium viewport candidate

PBR paint, glass, rubber and metal with a procedurally generated studio reflection cube; blurred key-light shadows; ACES tone mapping, FXAA and vignette; animated exploded offsets; ECU markers reflecting availability, selection and explosion; body pitch/roll and wheel rotation driven by the synthetic provider state; animated bezier communication paths with at most 16 flow packets and 96 drawn arcs. Graphics modes are Adaptive, High and Low. Adaptive mode measures the observed frame rate every second, raises hardware scaling and disables bloom or live shadows under sustained load, and reports the measured rate, mode and scaling in the viewport tag; degradation is never silent. `prefers-reduced-motion` disables flow packets and the animation checkbox.

Layout presets (Engineering, Architecture, Telemetry, Presentation) hide or emphasise panels; they are presets, not freely dockable panels. Selection, removal preview, undo/redo and every engineering action remain available from the lists when 3D is unavailable.

## Local OEM asset admission

`Import OEM asset` accepts a local `.glb` or `.gltf` file. `lab/gltf.mjs` validates and converts it before any GPU work: glTF 2.0, triangle primitives, GLB binary chunk or embedded base64 buffer, metres/centimetres/millimetres converted to metres, declarative materials (`pbrMetallicRoughness` factors, alpha mode, double-sided), base-colour textures whose images are embedded PNG/JPEG with `TEXCOORD_0` UVs, wheel meshes that declare a pivot, and optional `extras.zarcEcu` component anchors. External buffers, external textures, required extensions, sparse or normalized accessors and assets above 8,388,608 bytes, 256 nodes, 64 meshes, 128 primitives, 300 000 triangles, 32 materials or 8 embedded images are rejected with a message and no partial state. The staged bytes are bounded before the renderer mutates anything and re-checked at its last read boundary, so a stale or superseded load never clears newer geometry. `Apply asset anchors` repositions matching ECUs as a single undoable project edit and reports unmatched anchors; `Procedural model` discards the imported geometry and supersedes a pending asset read. Import requires the renderer; without 3D it is refused and the list actions remain usable. Declared materials are rendered as authored, textures come from the embedded bytes and are never fetched, one-sided surfaces are culled, and meshes named `wheel`, `tyre` or `tire` rotate about their declared axle at provider speed divided by the declared radius. Skins, morph targets and animation channels are not admitted.

`examples/lab-asset.glb` is a fictional demonstrator shell generated by `node tools/make-asset.mjs` (716 triangles, 18 meshes, six authored materials, one embedded 64×64 PNG, four declared wheels, six anchors). It is synthetic artwork authored for this lab, not licensed OEM data.

## Verification

Regression tests in `tests/` cover the domain, lab, vendor, project document, replacement ordering and asset-parser behaviour, including rejection cases. The browser workflow installs the declared dependencies and a pinned Playwright Chromium, blocks every non-local request, then checks renderer initialization, measured frame rate, view and layout switching, local GLB import, anchor application, removal/undo, vendor capture, recording, scenario execution and project export. It uploads a screenshot and diagnostics as artifacts. Results are internal smoke evidence on software rasterization; no GPU, accessibility, XR or formal qualification is claimed. See docs/premium-3d.md and evidence/README.md.

The authoritative requirement register and foundation manifest are unchanged in their statements and IDs; verdicts follow the evidence ladder in `requirements/evidence.json`, and none is accepted. The manifest describes the original 0.1 snapshot. Neither this increment nor the original baseline is formal product acceptance.

## Optional native workspace

The synthetic lab remains separate from the [trusted local engineering workspace](../desktop/README.md). Native P01 project selection, provisional 3D grant observation and sustained recording use dedicated host profiles. The [Source Workbench](../docs/source-workbench-candidate.md) also supports explicitly authorized pinned-source development actions. Static hosting does not execute these tools.
