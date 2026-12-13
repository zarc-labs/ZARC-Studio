# WP09 — Lazy graphics startup and bounded large-data navigation

Status: PARTIAL; product acceptance NOT RUN. Existing documented performance targets unchanged.

## Source changes
- Removed the parser-blocking Babylon script from index.html. The shell marks interactive readiness before requesting the local graphics library and renderer module. A software-only deep link loads neither until the vehicle viewport is requested; default vehicle startup initiates loading immediately after shell readiness. The renderer is single-flight, uses the pinned local dependency only, preserves failure fallback, and discards a late renderer after page disposal.
- Digital twin search precomputes normalized searchable fields and caches the most recent query's matching node references within the validated immutable model. The cache is bounded by the existing 20,000-node admission limit; model replacement releases it. Returned results remain copies. Child windows expose all siblings in bounded pages rather than cutting access off after 100.
- Architecture graph now exposes each 32-node window, including pages beyond the first. Selection-only updates retain the SVG and update selection attributes instead of rebuilding it; cross-page link counts are explicit and complete links remain available in the table.
- Shared shell tables mount at most 200 rows per accessible page with previous/next controls, full row count and project-switch reset. This is bounded DOM pagination, not continuous scroll virtualization; row data and action closures are still produced by callers. Existing engineering data and exports are not truncated.
- Added exact-revision benchmark, parity tests and a browser regression for lazy graphics, graph windows and table windows.

## Actual isolated execution
Baseline: `73977bc25ecf095bbafeaf23402e94ad75e5d97e`.
Candidate hierarchy model: `be27c352112e28903a9c9d32fdc1ab55082f5b9b`.

131 equality checks passed over the fetched actual model source, including search query changes, page boundaries, sibling windows and output isolation. A synthetic admitted model with 20,000 nodes, zero edges, 20 repeated identical-query page requests of 50 results each was measured in a connector V8 isolate. Two warmups, ten alternating measured batches; model creation and initial indexing excluded. Physical hardware and OS were not exposed; Date.now integer millisecond resolution.

| Batch statistic (ms) | Before | After |
|---|---:|---:|
| Median | 180 | 1 |
| p95 | 225 | 1 |
| p99 | 225 | 1 |
| Maximum | 225 | 1 |

Raw samples: [wp09-twin-search-extracted-results.json](wp09-twin-search-extracted-results.json). This is a repeated-query pagination improvement, not a first-search, model construction, graph render, memory, or application startup benchmark. New index memory costs and initial-query latency need actual profiling.

```sh
node --test tests/digital-twin.test.mjs
node tools/wp09-twin-search-benchmark.mjs > wp09-twin-search-run.json
npm test
# with the local static server on 8760 and Playwright installed
node tools/wp09-windowed-browser.mjs
node tools/wp09-browser-benchmark.mjs
```

The optional benchmark compares an identical repeated query against the exact baseline and requires a candidate median at most 50% of baseline. This is a local microbenchmark regression guard, not a product acceptance threshold.

## Qualification limits
Full Git checkout is still blocked by DNS (fresh git ls-remote attempt failed to resolve github.com). The full Node suite and browser integration commands are NOT RUN, including the new large-project fixture. Physical reference hardware, GPU/graphics memory, native desktop host, end-to-end cold startup and full long-duration stability remain NOT RUN. No application-wide qualification or complete implementation claim. Continuous-scroll virtualization, render batching and asset worker profiling remain open.
