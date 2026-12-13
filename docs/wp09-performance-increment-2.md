# WP09 — Recording, replay, graphics and application benchmark increment

Status: PARTIAL; product acceptance NOT RUN. Existing thresholds unchanged.

## Source changes
- `lab/measurement.mjs`: circular retention replaces array shifting while preserving sequence, evicted signal accounting and copy isolation; replay indexes validated retained observations by signal and source clock. Default full replay view remains compatible, while the UI requests only its displayed last 256 events.
- `lab/measurement-analysis.mjs`: reusable validated snapshot cursor with per-signal binary search, including exact last-observation semantics for duplicate timestamps. The application invalidates the cursor on recording replacement and project switch.
- `lab/renderer.mjs`: indexes ECU and service topology lookups; removes per-frame vector and packet slice allocations; adds ordered recent frame samples, render buffer dimensions, and a first successfully rendered project frame mark. Existing adaptive quality and asset admission are unchanged.
- `tools/wp09-browser-benchmark.mjs`: opt-in cold browser process and warm reload, interactive and first project frame marks, click-to-two-RAF navigation, loaded navigation, actual renderer frame intervals, Chromium process CPU counters, Linux process RSS when accessible, JS heap metrics, DOM node counts, repeated project switching, recording event accounting and replay. Unsupported metrics are not inferred.
- Tests cover retention wraparound, replay seek and clock separation, cursor isolation and equal timestamps, and frame interval ring behavior.

## Actual isolated measurements
Baseline main: `dcd24ce2f60f95aaff94daf4e000224b7b1627e9`. Measured candidate: `45abd57108c38a15c5824eea9c0482585a6bfc53`.

Raw: [wp09-measurement-extracted-results.json](wp09-measurement-extracted-results.json). The fetched source prefixes and cursor functions were executed in a connector V8 isolate, using the candidate contract implementation and an ASCII fixture-compatible TextEncoder shim. Physical hardware and OS were not exposed. Date.now has integer-millisecond resolution. Two warmups, five alternating measured runs per version. Dataset: 2,200 input events, 2,000 retained capacity, two clock domains; 12 queries per batch. Actual before/after output parity passed.

| Workload (batch ms) | Before median | After median | Before p95/p99/max | After p95/p99/max |
|---|---:|---:|---:|---:|
| Ingest + export | 121 | 124 | 127 | 142 |
| Replay seek + last 256 events | 18 | 6 | 22 | 9 |
| Cursor queries (reused index) | 1350 | below 1 ms clock resolution | 1574 | 1 |

The cursor index construction is excluded from repeated-query timings. No claim of infinite speedup or a measurable ingestion throughput improvement. The retention change removes O(capacity) shifting from saturated appends but the end-to-end isolated result did not improve in this sample. Rendering performance improvement is unmeasured.

Additional isolated execution: 1,795 equality assertions passed over fetched measurement source and actual execution contract with the ASCII encoder shim; frame-window wrap, reset and copy isolation passed. Full Node test suite, browser benchmark, native host and GPU qualification NOT RUN due to checkout/dependency access and absence of physical reference hardware.

## Reproduction on a complete checkout
From the candidate checkout:
```sh
git worktree add --detach ../wp09-baseline dcd24ce2f60f95aaff94daf4e000224b7b1627e9
node --test tests/measurement.test.mjs tests/measurement-analysis.test.mjs tests/wp09-renderer-frame.test.mjs
node tools/wp09-measurement-benchmark.mjs ../wp09-baseline > wp09-measurement-run.json
npm test
```
The opt-in measurement comparison requires replay and cursor medians <= 75% of baseline. This is a conservative workload-specific regression guard; no timing threshold is asserted for ingestion. These are not new product acceptance thresholds.

Install the repository's pinned dependencies and the project's browser verification dependency, then run the normal static server in one terminal and the benchmark in a second:
```sh
npm run start
# separate terminal, with an available Chromium/Playwright installation
ZARC_BENCH_REFERENCE_CLASS=mainstream ZARC_BENCH_DEVICE_DRIVER="record actual GPU and driver" ZARC_BENCH_POWER_DISPLAY="record actual power mode, display, refresh rate" ZARC_BENCH_QUALITY=high ZARC_BENCH_SOAK_SECONDS=3600 node tools/wp09-browser-benchmark.mjs
```
The benchmark writes raw and summarized JSON to a unique build/browser/wp09-* directory. It supports the four requested viewport sizes, individual selection via ZARC_BENCH_RESOLUTION, 1–20 cold/warm runs, configurable 1–1000 project switches, and 5–86400 second simulation soak. Default frame samples are a recent bounded window, not all frames of a long run. Viewport size and render-buffer dimensions do not certify physical display resolution. The cold process test does not clear OS disk caches. CDP process CPU counters are cumulative CPU seconds, not GPU utilization. CPU deltas and RSS/heap snapshots support investigation, not proof of no leaks. First rendered project frame and first contentful paint are proxies, not verified meaningful-render/input-to-photon timing. For full before/after browser comparison the same instrumentation must be backported to the baseline without changing its workload.

## Outstanding qualification
All 12 reference hardware/resolution combinations remain NOT RUN (see WP09 initial report). Actual GPU utilization and graphics memory, native host performance, physical input response, truly cold machine startup, large rendered graph/hierarchy and asset-decode benchmarks, cache lifecycle and memory-leak/long-duration stability, full virtualization/batching/worker optimization, and final application acceptance remain open. No completed product qualification or weakened gate is claimed.
