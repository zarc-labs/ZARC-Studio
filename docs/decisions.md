# Decisions

## ADR-STU-001: rendering (proposed)
Prefer Babylon.js, WebGPU with WebGL 2 fallback; compare Three.js in a benchmark of 3D picking, overlays, streaming and instancing on Windows/Linux and integrated GPU. Do not introduce engine dependency before license, lockfile, accessibility and performance review. Current prototype uses Canvas 2D perspective projection only; it is deliberately not Babylon.js.
## ADR-STU-002: UI and packaging (proposed)
React + TypeScript; Tauri desktop candidate, browser-first. Validate WebView GPU compatibility. Alternative Electron or browser-only deployment. Evaluate Rust/WASM only for measured CPU bottlenecks. Native adapters isolated from the UI; do not extend upstream C ABI without approval.
## ADR-STU-003: asset and simulation (proposed)
glTF/GLB preferred with controlled CAD conversion; renderer separate from vehicle dynamics. Evaluate FMI/FMU, Chrono, CARLA and commercial adapters separately. Simulation coordinator owns clock; no silent solver substitution.
## ADR-STU-004: extensibility (proposed)
Declarative packages first, later isolated processes/WASM with explicit capability grants, resource limits and compatibility checks. No untrusted execution in prototype. Proprietary binary models may be supported after legal and isolation review.
## ADR-STU-005: data (proposed)
Local versioned JSON projects; evaluate SQLite, Arrow/Parquet, MDF and IPC for actual workloads. No mandatory accounts, telemetry upload or external AI. Major architecture/licensing decisions require owner review; these are not approvals.
