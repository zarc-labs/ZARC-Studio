# WP09 — Performance optimization: overlay calculation increment

Status: PARTIAL. Product acceptance: NOT RUN. No performance target has been changed.

## Source and measured change
Baseline main: `4e60b4aa5b1cf2167f9ca3dc165407372a24ab91`.
Optimized implementation commit: `cbc447ce0bea4f05df6b7241286ea2c4f7f23d58`.
`studio/analysis.mjs::overlayRows` previously scanned all services and links for every ECU. It now indexes counts in a single pass, preserving strict true availability, duplicate link counts and one count per self-link. Complexity changes from O(E*(S+L)) to O(E+S+L) with O(E) additional indexing space. No engineering data is downsampled or modified.

The actual baseline and candidate function bodies were extracted into isolated Node modules because full git checkout failed DNS resolution in the execution environment. This is a calculation microbenchmark, not a browser, application, native simulation, or GPU measurement. The checked-in benchmark uses exact baseline source via git show and the working-tree module; that full-checkout command was NOT RUN here.

Environment: Linux x64 kernel 6.18.64, AMD EPYC 9V74 80-Core Processor (5 logical CPUs exposed), 6,236,819,456 bytes reported RAM, Node v22.16.0. No browser, resolution, quality profile, or graphics backend applicable. Synthetic fixture: 1,000 ECUs, 10,000 services, 5,000 links. Five warmups per implementation; 30 alternating timed runs each; nearest-rank percentiles. Deep equality verified before timing, including empty ECU set, duplicate ECU, self-link and NaN identity cases.

| Metric (ms) | Before | After |
|---|---:|---:|
| Median | 161.259 | 3.031 |
| p95 | 413.866 | 12.807 |
| p99 | 434.922 | 13.636 |
| Maximum | 434.922 | 13.636 |

Raw samples: [wp09-overlay-extracted-results.json](wp09-overlay-extracted-results.json). The opt-in comparative regression command below requires candidate median <= 50% of baseline median. This is a deliberately conservative microbenchmark-specific guard against reintroducing quadratic scans, not a product acceptance threshold. Unit parity tests do not depend on clock timing.

```sh
node --test tests/wp09-overlay-performance.test.mjs
node tools/wp09-overlay-benchmark.mjs 4e60b4aa5b1cf2167f9ca3dc165407372a24ab91
npm test
```

## Product qualification matrix (proposed reference configurations, not measured)
Use exact actual device/driver/OS/browser versions, AC power and power mode, display refresh rate, render backend, browser device pixel ratio, viewport/render dimensions, quality profile, scene/asset identity and SHA-256, dataset sizes and application commit. Do not equate browser emulation or software rendering with reference GPUs.

| Reference class | Proposed hardware | 1920x1080 | 2560x1440 | 3840x2160 | 3440x1440 |
|---|---|---|---|---|---|
| Low-end integrated | Intel Core i5-8250U / UHD 620 / 8 GiB | NOT RUN | NOT RUN | NOT RUN | NOT RUN |
| Mainstream laptop | AMD Ryzen 7 7840U / Radeon 780M / 16 GiB | NOT RUN | NOT RUN | NOT RUN | NOT RUN |
| Engineering workstation | AMD Ryzen 9 7950X / RTX 4080 / 64 GiB | NOT RUN | NOT RUN | NOT RUN | NOT RUN |

The proposed targets in docs/next-generation-ui-ux-master-spec.md section 10 remain: core local UI actions p95 <=100 ms input-to-visible feedback; median 60 FPS reference scene and 30 FPS low-end scene, with p95/p99 frame times. Do not treat DOM-to-two-RAF timing as input-to-photon. Existing tools/browser-smoke.mjs and tools/performance-harness.mjs remain unchanged. The full acceptance target set must be reconciled before qualification.

Remaining NOT RUN: cold/warm startup, first meaningful render, renderer initialization, time to interactive, loaded workspace navigation and input latency; FPS/frame percentiles; CPU/GPU utilization, JS/native/graphics memory, idle resource use, leak and repeated project switching; sustained simulation/recording/replay, large signals, rendered architecture and hierarchy, asset decode, worker utilization; lazy loading, batching, virtualization, downsampling, adaptive quality, cancellation/backpressure, suspension, cache lifecycle, native host and long-duration stability. Existing candidate capabilities must be profiled before replacing them. No claim of full application target attainment.
