# WP09 — Native shell diagnostics and retained measurement preparation

Status: PARTIAL; product acceptance NOT RUN. No performance threshold changed.

## Delivered
- An explicit `--performance-diagnostics` flag enables trusted native main-process monitoring. The normal Electron launch does not collect samples. Native Performance menu exports a local JSON report only through the operator-selected save dialog. No new renderer IPC, network transmission, document content, token or path logging.
- Native process CPU/working-set counters (normalized to bytes), bounded GPU device identification, process-start-relative lifecycle marks and bounded 30-second samples. Unsupported counters stay null or NOT MEASURABLE. Native window IDs in this report are session-local integers. Marked phases are not renderer TTI or physical latency. Electron app metrics do not expose per-app graphics memory/utilization.
- Immutable recording cache reuses range extraction, mapped quality gaps, summaries, downsampled plots and histograms when cursors move. Multitrack lanes keep their canvas and paginated DOM when only cursor values change. A new recording, range, track selection, page or locale invalidates the appropriate state. Canvas drawing resets the transform and default font without reallocating unchanged-sized buffers. Hidden live plots skip trend preparation.
- Trusted Node host benchmark clears the shutdown timeout on timely exit.

## Evidence
75 assertions passed against fetched actual analysis and recorder source in a connector V8 isolate, with simulated OS identity and Electron process counters. Two additional Node-only launch flag assertions are present but NOT RUN. The cache benchmark used the existing retained-range, plot and histogram algorithms on 10,000 synthetic samples with quality gaps. Nine repetitions, each 30 same-window preparations; two warm-up batches. Baseline median 280 ms; cached preparation below the 1 ms clock resolution. Baseline p95/p99/max 308 ms. This excludes cache construction, rendering, DOM work and actual input latency. Raw samples and source blob identity are in wp09-retained-window-extracted-results.json. No zero-time execution claim.

## Reproduction
```sh
node --test tests/wp09-retained-native.test.mjs tests/native-documents.test.mjs tests/native-window-manager.test.mjs
node tools/wp09-retained-window-benchmark.mjs
npm test
# On an admitted Electron distribution with an available local display:
electron . --performance-diagnostics
```
In the isolated offline reference, open and close several workspace windows, run a synthetic simulation, leave the application idle and use Performance > Export native performance report. Record exact checkout revision, executable identity and OS/display configuration separately; retain the raw report. The diagnostic mode is not a provider qualification or physical graphics benchmark.

Remaining: real Chromium and Electron integration, full tests, per-application GPU memory on a supported platform profiler, provider operation performance, physical reference hardware/display qualification and long-duration stability. Full repo checkout and graphical qualification have been blocked in the current environment. No Actions results are assumed.
