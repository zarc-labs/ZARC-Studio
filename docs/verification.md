# Verification

## Evidence policy
All product requirements are DRAFT/NOT RUN until the complete acceptance criterion has evidence at a pinned source. Unit tests demonstrate narrow prototype behaviors only; do not upgrade broader requirements. Test record includes source hash, environment, input, expected, actual, limitations, reviewer and timestamp. Distinguish internal test, external independent test, physical validation and formal acceptance.
## Gates
G0 controlled requirements and upstream pin; G1 deterministic offline reference slice and negative tests; G2 qualified renderer and extension contract; G3 admitted signal recording and replay; G4 simulator and architecture validation; G5 independent interoperability and release review. Every gate publishes actual outcomes and unresolved defects. No automatic release on tests alone.
## Performance
Candidate targets: 60 FPS at 1080p on named reference host, p95 interaction latency <=100 ms under an agreed workload; measure sample throughput, queue drops, memory, frame-time p95/p99 and startup. Targets are proposed, not measurements. Define host, dataset, duration, warmup and repetitions before benchmarking. Browser qualification and accessibility testing remain outstanding.
## Browser evidence
`tools/browser-smoke.mjs` runs a pinned Playwright Chromium with SwiftShader, blocks all external requests, imports a bounded local GLB, applies its declared component anchors and uploads the renderer diagnostics plus the imported-shell and procedural-vehicle screenshots as workflow artifacts. This is an internal smoke result on software rasterization, not GPU qualification, frame-time benchmarking or accessibility evidence. The local run recorded for the premium 3D increment is logged in `evidence/README.md`.
