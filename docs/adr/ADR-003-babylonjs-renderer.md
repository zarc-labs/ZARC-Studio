# ADR-003: Babylon.js as the 3D viewport engine

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio requires a 3D viewport for vehicle architecture visualization, ECU placement, network topology arcs, glTF asset rendering, and motion simulation feedback. The renderer must display PBR materials, parse glTF assets, run in the browser with WebGL 2, and be served locally without external CDN dependencies.

## Decision

Use **Babylon.js 7.54.3** as a locally served UMD build, imported as a bare specifier in `lab/renderer.mjs` only. The renderer uses WebGL 2 deliberately (WebGPU in the UMD build pulls external wasm), PBR materials, ACES tone mapping, bloom, FXAA, blur exponential shadow maps, and adaptive quality scaling based on measured FPS.

## Rationale

1. **Offline-first.** The UMD build is served locally. No CDN, no network request at load time.
2. **glTF support.** PBR material system renders imported glTF assets with authored materials without re-guessing from mesh names.
3. **Coordinate system bridging.** glTF is right-handed; Babylon is left-handed. The renderer mirrors z and reverses winding.
4. **Single-file admission.** Only `lab/renderer.mjs` imports Babylon.js. No other module has a direct dependency.

## Consequences

- **Positive:** The renderer is a self-contained adapter testable with fixed snapshots.
- **Positive:** Version is pinned and integrity-checked in the lockfile.
- **Negative:** Babylon.js is a large dependency (~3MB UMD).
- **Negative:** WebGPU is not available until the UMD build ships self-contained wasm.
