# WP09 — Idle render-loop suspension and signal downsampling increment

Status: PARTIAL; product acceptance NOT RUN. Existing performance targets unchanged.

## Implementation
- The renderer now starts/stops a single Babylon render callback through an idempotent controller. Static idle, invisible or disconnected viewports suspend CPU frame callbacks as well as avoiding GPU frame submission. Pointer/keyboard activity, project and visual changes, viewport resize and visibility restoration wake the renderer. Asset import, explicit continuous rendering and pending screenshots retain rendering while the viewport is visible. Disposal disconnects the resize/context observers, aborts asset operations, stops the callback and rejects pending screenshot promises.
- The browser harness now records renderer callback state and frame counts before and after the idle interval, and checks whether view selection resumes frame production. These are candidate checks, not measured hardware CPU/GPU idle utilization.
- Signal downsampling combines the full-data summary and display bucket selection into one traversal, with no per-bucket Set/sort allocation. The existing display budget, quality gaps, first/last/extrema order, and summary semantics are preserved; retained engineering values are unchanged.

## Actual execution
14 assertions passed against the actual extracted render-loop controller and a fake engine, including idempotence, disposal and failed-start retry. This is not a Babylon integration test.
240 plot cases matched the exact prior implementation over varied lengths, budgets and gaps in a V8 isolate. The following raw measurement uses 200,000 synthetic points (above the existing retained-recording limit; calculation stress only), display budget 1,000, and a gap every 997 points. Three warmups, fifteen alternating repetitions.

Baseline: `1ba593b03a1f6800c1044b95b8fdcd989196c216`. Measured candidate: `6d096affa2b948c2a95e78421661e634986f0000`.

| Statistic (ms) | Before | After |
|---|---:|---:|
| Median | 90 | 47 |
| p95 | 103 | 65 |
| p99 | 103 | 65 |
| Maximum | 103 | 65 |

Raw output: [wp09-plot-extracted-results.json](wp09-plot-extracted-results.json). Connector JavaScript isolate hardware/OS were not exposed. Date.now integer millisecond observations; no physical reference hardware claim. The median for this isolated calculation decreased about 48%. Actual UI frame-rate and idle power benefit remain unmeasured.

```sh
node --test tests/wp09-renderer-frame.test.mjs tests/wp09-plot.test.mjs
node tools/wp09-plot-benchmark.mjs > wp09-plot-run.json
npm test
```
The opt-in comparative guard requires candidate median <=80% of baseline for the specified synthetic plot calculation; it is not a product acceptance threshold. The Node commands and real browser integration tests remain NOT RUN in this environment. See the second WP09 increment for the browser benchmark command and physical reference matrix.

## Residuals
All reference hardware/display combinations, real Babylon idle and wake behavior, graphics utilization/memory, complete native host performance, physical input responsiveness, multi-hour stability, asset decode, and full application stress/qualification remain open. No claim that all 35 requirements have been fully implemented or qualified. The existing tests and targets were not weakened.
