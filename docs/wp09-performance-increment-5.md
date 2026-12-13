# WP09 — Cancellable asset processing and host telemetry

Status: PARTIAL; product acceptance NOT RUN. Existing performance targets unchanged.

## Implementation
- Visual GLB/glTF imports and nonvisual geometry inspection now use the same bounded parser and original-byte SHA-256 inside a one-request local module worker. The existing admitted file/mesh/texture limits are unchanged; no external resource fetching is introduced.
- Worker lifecycle terminates on completion, failure, cancellation or a bounded 60-second timeout. Text inspection cancels stale jobs on replacement, clear, project switch and page close. The visual importer retains its existing single active job and cancellation controller. Main-thread fallback is explicit only when the Worker API is absent.
- The worker client is classified in the unprivileged presentation boundary, and the trusted desktop host serves only the named local modules through its existing static allowlist. No renderer privilege, file-system access or external service added.
- Browser performance samples can now include device-wide GPU utilization and VRAM observations when available through Linux DRM sysfs or explicitly enabled NVIDIA counters. Missing counters remain null/NOT MEASURABLE. Device-wide values do not imply application GPU attribution, and duplicate observations of the same device are possible.
- Added an explicit operator-authorized native host benchmark against the actual trusted host CLI and pinned ZARC checkout. It measures startup, byte-identical static delivery, native Linux RSS/CPU ticks, idle samples and shutdown. It does not invoke provider operations or qualify the Electron graphical shell, and never records the operator token.

## Executed evidence and limitations
16 assertions passed over the fetched actual asset-worker client source using fake Worker, signal, timer and URL objects: cancellation, listener removal, termination, success, malformed reply, transport failure and pre-abort. This is a unit lifecycle execution, not real worker/parser/digest integration.

Fresh environment check: Node v22.16.0, Linux 6.18.64 x86_64; no DRM card entries exposed and no nvidia-smi command. Git remote lookup failed with "Could not resolve host: github.com". Physical GPU/VRAM, real browser worker transfer, SHA-256 fixture test, actual native host startup and full test suite remain NOT RUN. No performance gain from worker offload is claimed before measuring.

## Reproduction on a complete checkout
```sh
node --test tests/gltf.test.mjs tests/wp09-asset-worker.test.mjs tests/wp09-host-metrics.test.mjs
npm test
# with local static server on 8760 and Playwright installed
node tools/wp09-asset-worker-browser.mjs
ZARC_BENCH_NVIDIA=1 node tools/wp09-browser-benchmark.mjs
# explicit authorized local host test, actual pinned upstream revision
node tools/wp09-native-host-benchmark.mjs --authorize-runtime --source /path/to/ZARC --commit EXACT_40_HEX_SHA --repetitions 20 --idle-seconds 30
```

The native host tool stores its raw report and output under a unique build/browser/wp09-native-host-* directory; the browser harness records available counters with source and scope. Remaining work includes app-attributed GPU/graphics memory where supported, physical reference hardware/resolution runs, actual asset decoding and transfer performance, renderer batching/geometry reuse profiling, continuous-scroll virtualization, native provider and Electron host profiling, long-duration stability and final qualification. The existing authority boundaries and acceptance thresholds are not weakened.
