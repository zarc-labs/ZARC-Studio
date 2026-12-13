# WP09 — Static rendering batches, virtual scrolling and asset phase timing

Status: PARTIAL; product acceptance NOT RUN. Existing performance targets unchanged.

## Implementation
- Static non-pickable network/power tubes are merged by link kind and active/offline material. Geometry is merged before parenting to the vehicle to avoid baking its world transform twice. Failed/unsupported merges retain individual meshes. ECU cylinders and packet spheres share prototype geometry through clones, retaining per-object transforms and selection metadata. Renderer statistics distinguish declared rendered-link count from link draw meshes. Actual Babylon draw-call reductions require real renderer verification.
- Asset read, parser/digest, embedded texture decode and geometry upload elapsed times are separately reported; mesh upload yields between bounded batches with cancellation checks. Total phase duration includes scheduling time, not pure GPU execution. Existing compressed-asset identity, texture-plan validation and provenance are preserved.
- Large read-only shell tables and hierarchy siblings have an opt-in continuous-scroll preview. Only visible rows plus overscan are mounted. Keyboard listbox navigation reaches first/last item; full wrapping text, native table semantics and action-bearing rows retain the paginated mode. No source records or exports are removed. Preview labels are currently English; full internationalization and screen reader qualification remain open.
- Added deterministic range/batch tests and an optional browser regression over 20,000 virtual rows.

## Actual verification
338 assertions passed over the fetched actual virtualRange and batchStaticLinks functions in a connector V8 isolate, using fake mesh objects. Tested empty/large windows, scroll clamping, upper bounds, invalid arguments, material/visibility partitioning, disposal and fallback. A 96-link fake fixture produced four grouped mesh records. This is not a Babylon draw-call measurement.

Local extracted module Git blob verified exactly as `f7a04b2900fdb2bd882d7463a0ae3fcc92274f0f`. An isolated real Chromium test was attempted with a local loopback fixture; navigation was blocked by the environment with `net::ERR_BLOCKED_BY_ADMINISTRATOR`. Browser test status: BLOCKED, no browser result. Git remote lookup again failed with `Could not resolve host: github.com`; DRM sysfs was not exposed. Full Node suite and hardware tests NOT RUN.

```sh
node --test tests/wp09-batching-virtual.test.mjs
npm test
# with local static server on 8760 and Playwright installed
node tools/wp09-virtual-browser.mjs
node tools/wp09-browser-benchmark.mjs
```

Remaining: actual browser/renderer integration, before/after draw-call and asset timing measurement, native Electron and provider profiling, physical hardware/reference display matrix, graphics memory attribution, multi-hour stability and final qualification. No measured improvement or complete acceptance is claimed for this increment.
