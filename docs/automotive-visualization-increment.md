# Automotive visualization increment — implementation and evidence
Baseline at branch creation: `4e60b4aa5b1cf2167f9ca3dc165407372a24ab91`.
Scope: existing modern Babylon.js renderer and bounded local asset pipeline; no replacement frontend, physical accuracy or visual acceptance claim.

## Requirements reconciliation
Source authorities: next-generation-ui-ux-master-spec.md §3/S03 and asset pipeline, UX-06 and graphics performance gates; world-class-reconciliation.md items 7–10, 14, 16, 21–23; integrated-engineering-closure.md visual twin/media/performance entries.
This increment does not change controlled requirement states or promote acceptance evidence.

| Mission item | Implementation / remaining qualification |
|---|---|
| 1–2 vehicle geometry | Existing four distinct fictional assemblies; new high tessellation, same stable component identities. Detailed external, cabin, chassis and subsystem geometry remains illustrative; premium CAD/scan fidelity not established. |
| 3–4 asset admission/provenance | Existing bounded GLB/glTF parser and authored fixture; SHA-256 computed over the same bytes actually parsed; user declaration includes source, licence and optional attribution; imported rights remain unverified. No new external asset. |
| 5 HDR | Procedural LDR environment retained; no licensed external HDRI admitted. |
| 6–9 materials, lights, effects | Existing Babylon PBR/clearcoat, rubber, glass, procedural normals, shadow/contact approximation, ACES, bloom and exposure retained; actual material appearance, reflections and ambient occlusion qualification outstanding. No claim of physically calibrated values. |
| 10 studio lighting | Engineering grid, softbox and night presets using the existing lights and environment; visual qualification outstanding. |
| 11–12 cameras | Existing orbit/pan/zoom/cockpit approximation; rear and low three-quarter added. Free-fly/walkthrough and qualified interior views remain open. |
| 13–15 modes | Wireframe added for reference/imported materials; authored component outline and isolation, group/ECU selection retained. Existing eased explosion; other visibility/alpha transitions not fully smoothed. |
| 16–18 quality | Low/standard/high tessellation: low at adaptive tiers 2/3, standard at tiers 0/1, high on explicit ultra/cinematic. Existing adaptive pixel scaling, shadow and flow controls. Embedded image dimensions and aggregate pixels bounded before upload. Compression not implemented; measured GPU adaptation not yet established. |
| 19 backend | Report whether navigator.gpu and Babylon WebGPUEngine are exposed (not proof of adapter or usable device). Existing offline WebGL engine remains active. WebGPU startup and automatic runtime fallback not implemented because approved local shader/WASM dependencies and qualification are outstanding. |
| 20 capture | Add 2560×1440 to existing PNG export; existing bounded viewport video recording and orbit retained. Cinematic-resolution video export and actual screenshot execution outstanding. |
| 21–22 asset recovery | Cancelable file read, staged progress, one digest, texture decode error/timeout handling, project-generation guard, partial GPU resource cleanup and procedural fallback. Browser execution outstanding. |

## Asset provenance and admission
Repository LICENSE: Apache-2.0. The existing `tools/make-asset.mjs` explicitly declares repository-authored fictional geometry, materials and texture, no downloaded content. Existing `examples/lab-asset.glb`: 73,480 bytes; SHA-256 `d5c10520228f4f48e5767dad6aaa9a748752c0342aca0b2315c487d929cee18a`; Git blob `ba36f563661f3fbead88a80ab3f56db125ee4d22`. SHA-256 calculated from remote fixture bytes with an isolated implementation self-tested against the standard abc vector. The asset parser admitted 716 triangles, six materials, one 64×64 image. No external model, manufacturer CAD, logo, HDRI, texture or new library was added. Existing repository-authored procedural geometry and materials are governed by repository LICENSE; preserve applicable notices. User-supplied assets are not independently licensed by Studio; source, licence and creator credit fields do not verify redistribution rights. Exported provenance explicitly retains that distinction.
Local asset limits: 8 MiB input, 300,000 triangles, 32 materials, 8 embedded PNG/JPEG images, 2 MiB compressed bytes per image, maximum dimension 4,096, 4,194,304 pixels per image, 8,388,608 aggregate pixels (header-derived, not measured GPU memory). Compressed geometry/texture extensions and remote URLs remain outside admitted pipeline.

## Actual executed source-level evidence
Geometry test bodies: 14/14 passed in isolated JavaScript with strict assertion shim against remote source, including the new high-detail invariant. Visualization policy/header/fixture test bodies: 4/4 passed in isolated JavaScript with base64/UTF-8 and strict assertion shims. This is not a Node test-runner result, browser execution, measured rendering performance or an acceptance decision. Renderer and app bodies parsed after removing import/export declarations for isolation; not full module loader verification.

Geometry measurements (triangle counts; array byte estimates count positions, normals, UVs and indices at four bytes per element, not actual GPU allocation):

| Type | Low triangles / bytes | Standard triangles / bytes | High triangles / bytes | Components | Materials |
|---|---:|---:|---:|---:|---:|
| EV | 4,380 / 220,336 | 6,948 / 324,016 | 14,684 / 597,904 | 41 | 8 |
| ICE | 4,368 / 219,360 | 6,960 / 324,576 | 14,696 / 598,464 | 41 | 8 |
| Hybrid | 4,440 / 224,832 | 7,032 / 329,632 | 14,768 / 603,744 | 42 | 8 |
| Commercial | 4,584 / 224,160 | 7,512 / 339,840 | 16,688 / 655,040 | 41 | 8 |

All three levels retain component identities. Low/high versus standard bounds within 0.06 m per axis in executed checks. Limits: 48 components, 12k/32k/48k triangles, 8 MiB geometry budget. Material and texture appearance is not established by these checks.

## Reproducible verification — NOT RUN in this environment
Local Git remote access failed with DNS resolution for github.com. No local Babylon.js package was available. Remote source access was through GitHub connector. Therefore no full checkout, npm test, real Babylon browser/GPU rendering, screenshot, video, frame-time or hardware performance qualification was executed here.

On a complete checkout with the pinned Babylon dependency and local Playwright/Chromium installed, start the existing local server (`npm start`), then run:
- `npm test`
- `node tools/visualization-qualification.mjs`
- `ZARC_GPU_PROFILE=software node tools/visualization-qualification.mjs` (PowerShell: `$env:ZARC_GPU_PROFILE='software'; node tools/visualization-qualification.mjs`)
- `npm run smoke` (existing shell verification).

The new runner checks served source byte identity, executes real Babylon control API paths for all four kinds, measures observed frames, saves 12 actual 1080p/1440p/4K PNGs if successful, checks PNG dimensions and SHA-256, records backend/renderer identifiers, and exercises valid fixture, invalid asset and pre-cancelled recovery. It retains partial report on failure; captures are explicitly NOT REVIEWED. It does not substitute for every-control modern-shell browser tests, active cancellation race qualification, independent screenshot review, context-loss/restore, long-run profiling, hardware-specific measurements or approved visual benchmarks.
