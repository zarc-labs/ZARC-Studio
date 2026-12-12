# Verification

## Evidence policy
Every product requirement stays DRAFT until the complete acceptance criterion has evidence at a pinned source. Unit tests demonstrate narrow prototype behaviours only; a record may not borrow evidence from a broader or narrower criterion. Each record in `requirements/evidence.json` names source file hashes, environment, input, expected, actual, limitations, reviewer and timestamp, and `tools/register.py` marks it stale the moment a pinned file changes.
## Verdict ladder
- DRAFT — nothing executed; evidence is NOT RUN.
- TESTED — an internal test, internal review or browser smoke record covers the complete acceptance criterion. This is an internal claim only.
- ACCEPTED — requires a named owner approval in `requirements/authority.json` with a manifest digest over the accepted records. The coding agent never writes this state, and an unsupported acceptance is rejected by the validator.

Distinguish internal test, external independent test, physical validation and formal acceptance; only the first exists here. `python tools/register.py --self-test` exercises ten negative cases of the ladder.
## Gates
G0 controlled requirements and upstream pin; G1 deterministic offline reference slice and negative tests; G2 qualified renderer and extension contract; G3 admitted signal recording and replay; G4 simulator and architecture validation; G5 independent interoperability and release review. Every gate publishes actual outcomes and unresolved defects. No automatic release on tests alone.
## Performance
Candidate targets: 60 FPS at 1080p on named reference host, p95 interaction latency <=100 ms under an agreed workload; measure sample throughput, queue drops, memory, frame-time p95/p99 and startup. Targets are proposed, not measurements. Define host, dataset, duration, warmup and repetitions before benchmarking. Browser qualification and accessibility testing remain outstanding.
## Browser evidence
`tools/browser-smoke.mjs` runs a pinned Playwright Chromium with SwiftShader, blocks all external requests, imports a bounded local GLB, applies its declared component anchors and uploads the renderer diagnostics plus the imported-shell and procedural-vehicle screenshots as workflow artifacts. This is an internal smoke result on software rasterization, not GPU qualification, frame-time benchmarking or accessibility evidence. The local run recorded for the premium 3D increment is logged in `evidence/README.md`.
## Host platforms
The gates and the Node suite run on Linux and on an unelevated Windows host. Two platform differences are handled explicitly rather than by lowering a claim. The Python harnesses resolve `python` on Windows and `python3` elsewhere, because the `python3` name on Windows is a Store alias that exits non-zero; `tools/browser-smoke.mjs` and the browser workflows are unaffected. The symbolic-link tamper vectors and the Playwright browser scenarios need a privilege or a downloaded browser binary that an unelevated Windows host does not provide, so they run wherever the platform supplies them and report an explicit skip reason where it does not. Linux CI exercises all of them. No platform difference changes a verdict, an evidence record or a task or requirement status.

## Owner direction — continuous comprehensive verification

The [shared approved direction](governance/continuous-verification-direction-2026-12-12.json) retains the Studio evidence ladder and requires continuous requirements-based positive, negative, boundary, integration and regression verification for the allocated scope. Preserve the exact source and configuration basis, explicit exclusions and raw outcomes. Virtual observations, independent assessment, physical qualification and formal product acceptance remain distinct. Queued or missing required results cannot pass a gate. No new evidence or verdict is created by this direction.
