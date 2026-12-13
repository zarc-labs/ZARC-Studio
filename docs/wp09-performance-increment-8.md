# WP09 — Optional process-scoped GPU client observations

Status: PARTIAL; product acceptance NOT RUN.

Linux DRM drivers may expose standardized per-client counters through the fdinfo records of processes that hold DRM descriptors. The browser benchmark now optionally reads those records for the process IDs obtained from its own Chromium CDP session, with bounded PID/descriptor counts. It does not enumerate unrelated system processes or change GPU driver settings.

- Engine busy nanoseconds and reported capacity, plus interval deltas for matching observed clients with nondecreasing counters. Normalized engine load is computed only where matching positive capacity is explicitly reported; the raw counter and elapsed interval are retained. The value is not whole-device or whole-application GPU utilization.
- Memory region counts preserve total/resident/shared/active/purgeable categories and convert explicit byte units. The deprecated memory alias is used only when the corresponding resident counter is absent.
- Repeated handles with the same driver/device/client identity are deduplicated. Shared buffer objects can overlap across distinct clients, so the report deliberately does not sum these observations as unique application VRAM.
- Driver or operating system without readable counters, access restrictions, invalid units, disappearance and reset of counters are handled as unavailable rather than synthetic zero. Scans are sequential snapshots, not atomic. Counter reuse across long runs, shared ownership and process churn require careful interpretation. Read-only diagnostics do not enable profiling that the driver disables.

Reference contract: https://docs.kernel.org/gpu/drm-usage-stats.html

## Verification
27 assertions passed over the actual fetched implementation and tests in a V8 isolate, using an in-memory filesystem and simulated clock. Three scenarios covered parser units, deprecated aliases, data minimization, shared descriptors, interval deltas/reset, and the explicit PID boundary. This is not a physical GPU measurement.

Fresh local environment: Node v22.16.0; Git remote lookup failed with "Could not resolve host: github.com"; no DRM card exposed and Electron executable absent. Real driver, full application and physical GPU verification NOT RUN.

```sh
node --test tests/wp09-drm-clients.test.mjs tests/wp09-host-metrics.test.mjs
# With the local reviewed browser benchmark environment:
ZARC_BENCH_CLIENT_DRM=1 ZARC_BENCH_NVIDIA=1 node tools/wp09-browser-benchmark.mjs
```

The client scope is the owned Chromium benchmark process group, not only a canvas. Windows/macOS per-application graphics profiling and a true unique-memory attribution metric remain unsupported by these counters. Physical acceptance thresholds unchanged.
