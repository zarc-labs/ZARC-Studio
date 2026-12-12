# Phase P — Measurable Performance Review

Date: 2026-12-12
Branch: `phase-p/performance-20261212`
Baseline: `origin/main` at 2026-12-12

## 1. Current Performance Measurement State

### 1.1 Requirements Status

Three performance requirements exist in `requirements/register.json`, all DRAFT with no evidence:

| ID | Statement | Status | Evidence |
|---|---|---|---|
| STU-PERF-001 | Studio SHALL target 60 FPS on a qualified host and publish actual measurements | DRAFT | NOT RUN |
| STU-PERF-002 | Telemetry and simulation work SHALL not block normal UI interaction beyond qualified limits | DRAFT | NOT RUN |
| STU-PERF-003 | Studio SHALL publish supported platforms, resource limits and reproducible dependency versions | DRAFT | NOT RUN |

### 1.2 Benchmark Register

`requirements/benchmark.json` target T5 (Qualified frame rate) is recorded as "not measured". No frame-time percentile, startup time or memory measurement has been recorded on any reference host.

### 1.3 Feature Status

`docs/feature-status.md` states:

- Adaptive graphics: "Prototype: degradation is reported; handset and GPU benchmarks outstanding"
- Qualified safety, cybersecurity, performance, conformance: "Planned: not assessed"

### 1.4 Verification Policy

`docs/verification.md` states candidate targets:

- 60 FPS at 1080p on named reference host
- p95 interaction latency <= 100 ms under an agreed workload

These are explicitly described as "proposed, not measurements". No host, dataset, duration, warmup or repetition protocol has been defined.

## 2. Test Suite Timing Baseline

Measurements taken on 2026-12-12 using `Measure-Command` on Windows 26H2:

| Suite | Wall Time | Notes |
|---|---|---|
| `tests/core.test.mjs` | **0.41 s** | Core contracts, schema, bus, clock, errors |
| Full suite (`tests/*.test.mjs`) | **133.1 s** | All 57+ test files including browser smoke, runtime, integration |

### 2.1 Observations

- The core contract tests run in under half a second, indicating the headless validation layer is efficient for its scope.
- The full suite is dominated by browser smoke tests (Playwright with SwiftShader), runtime workspace tests and integration tests that start HTTP servers and perform page interactions.
- No test currently records or asserts a timing bound. There is no performance regression gate.
- No dedicated performance or benchmark test file exists in the `tests/` directory.

### 2.2 Directive Coverage

Phase 31 of the studio directive (`requirements/studio-directive.md`) lists 35 performance and reliability tasks (PER-001 through PER-035), all NOT_STARTED. Key unaddressed items:

- PER-001: Establish documented reference hardware
- PER-003: Establish startup performance budgets
- PER-004: Measure application startup
- PER-005: Measure project loading
- PER-006: Measure memory consumption
- PER-008: Measure UI responsiveness
- PER-025: Eliminate demonstrated memory leaks
- PER-033: Implement performance regression gates
- PER-034: Generate reproducible benchmark reports

Phase 18 (Timing and Performance Analysis Studio) lists 20 tasks (TIM-001 through TIM-020), all NOT_STARTED.

## 3. Renderer Performance Assessment

### 3.1 Architecture

`lab/renderer.mjs` uses Babylon.js locally installed, WebGL 2 only (WebGPU excluded to avoid external wasm). The renderer constructs:

- A PBR material pipeline with 9 named materials (paint, trim, glass, rubber, rim, accent, ring, offline, selected)
- A DefaultRenderingPipeline with FXAA, ACES tone mapping, vignette, bloom (scale 0.5, kernel 48, weight 0.12)
- Shadow maps: 1024x1024 blur exponential, kernel 24
- A procedural environment cube (32x32 per face, 6 faces)
- A 512x512 dynamic grid texture and 256x256 contact shadow
- Up to 96 arc tubes (16-segment Bezier) and 16 flow packet spheres

### 3.2 Adaptive Quality

The renderer implements a three-mode quality system (`auto`, `high`, `low`):

**Auto mode** (default):
- Measures FPS every second via `onBeforeRenderObservable`
- If FPS < 36: increases hardware scaling level by 0.5 (up to 2.5x)
- If FPS > 56: decreases hardware scaling level by 0.5 (down to 1.0x)
- If FPS < 26: disables bloom and drops shadow map to refresh-once

**Low mode**:
- Forces 2x hardware scaling
- Disables bloom
- Shadow map refresh-once

**Reporting**: The `report()` function emits backend, FPS, quality mode, scaling level, flow count, link count, triangle count, material count, wheel count and asset title via an `onStats` callback.

### 3.3 Performance Strengths

1. **Adaptive degradation is functional**: The auto-quality loop correctly responds to frame rate drops by scaling resolution and disabling expensive effects.
2. **Bounded scene complexity**: MAX_ARCS=96, MAX_FLOWS=16 limit the worst-case draw call count.
3. **Asset size bound**: MAX_ASSET_BYTES=8,388,608 (8 MB) prevents unbounded geometry import.
4. **Render loop is straightforward**: Single `scene.render()` call per frame with no redundant passes.
5. **Prefers high-performance GPU**: Engine created with `powerPreference: 'high-performance'`.

### 3.4 Performance Gaps

1. **No recorded measurement**: FPS is reported at runtime but never persisted to a benchmark file or evidence record.
2. **No qualified host**: No reference hardware is defined (PER-001 outstanding).
3. **No workload definition**: No representative engineering workload is specified (PER-002 outstanding).
4. **Shadow map is expensive**: 1024x1024 blur exponential shadow map with kernel 24 is the single most expensive GPU operation; auto mode only degrades it after FPS < 26.
5. **No frame-time percentile tracking**: Only average FPS over 1-second windows is computed; p95/p99 frame times are not recorded.
6. **No GPU memory tracking**: Babylon.js texture and mesh memory is not instrumented.
7. **Procedural environment cube is rebuilt per renderer creation**: The 6-face 32x32 cube is generated synchronously on every `makeRenderer()` call.

## 4. Memory Management Patterns

### 4.1 Core Modules

**Bus (`core/bus.mjs`)**:
- Bounded queue: MAX_QUEUE=1024 messages; publish returns false when full
- Bounded error retention: MAX_ERRORS=1024; oldest errors are shifted out
- Breadth-first drain with MAX_DRAIN=256 per cycle
- No memory leak risk: queue is consumed by shift(), handlers are tracked in a Map of Sets with explicit unsubscribe

**Clock (`core/clock.mjs`)**:
- Bounded ticks: MAX_TICKS=64 logical steps
- Delta clamping: MAX_STEP_MS=250 prevents suspended-tab spikes
- Dropped time is accumulated but never stored per-tick
- No allocation per tick beyond primitive counters

**Contracts (`core/contracts.mjs`)**:
- Deep-freeze on every factory output (`createCommand`, `createResource`, etc.)
- Bounded JSON validation: node limit 4096, byte budget 2,000,000, depth 8, array 512, keys 64
- Prototype pollution keys (`__proto__`, `constructor`, `prototype`) are refused
- Operation runner has a bounded subscriber limit (max 64) and a timeout (max 1,800,000 ms)
- `clone()` and `deepFreeze()` are recursive; deeply nested documents could stack-overflow but the 4096-node and depth-8 limits prevent this

**Schema (`core/schema.mjs`)**:
- Migration validates source and every intermediate document
- No unbounded growth: version map is bounded by registration

**Errors (`core/errors.mjs`)**:
- Frozen code catalogue; no dynamic allocation

### 4.2 Lab Modules

**Project (`lab/project.mjs`)**:
- MAX_PROJECT_BYTES=2,000,000 enforced on both parse and serialize
- Uses `JSON.parse(JSON.stringify(value))` for cloning; O(n) in document size
- Session ledger tracks replacement and read generations with Maps that grow per unique key (bounded by practical usage)

**Renderer (`lab/renderer.mjs`)**:
- `disposeAsset()` properly disposes materials, textures, child meshes and wheel pivots
- `assetSurfaces` Map and `assetTextures` array are cleared on dispose
- `sync()` disposes all existing markers, arcs and packets before rebuilding
- `dispose()` removes the resize listener, disposes assets and the engine

### 4.3 Workspace (`lab/workspace.mjs`)**:
- Notes bounded: 8 notes max, 64 KiB UTF-8 each, 20-entry undo/redo history
- Session export bounded to 1 MiB
- Explorer pagination: 32 entries per page
- Preferences stored in localStorage with 512-byte cap on read
- Recovery data bounded to 1 MiB
- MutationObserver for activity status; bounded to two observed elements

### 4.4 Memory Risk Summary

| Module | Pattern | Risk | Mitigation |
|---|---|---|---|
| Bus | Bounded queue + error ring | Low | Limits enforced; drops reported |
| Clock | Primitive counters only | None | No heap allocation |
| Contracts | Deep freeze + bounded walk | Low | Node/depth limits prevent abuse |
| Project | JSON clone | Medium | 2 MB cap prevents large copies |
| Renderer | Babylon GPU resources | Medium | Dispose functions exist; no leak audit |
| Workspace | localStorage + DOM | Low | Size caps on all stored data |

No memory leak detection, heap snapshot comparison or long-duration endurance test exists.

## 5. Gap Analysis vs Directive Performance Targets

The user query names four candidate targets. Here is the gap assessment:

### 5.1 p95 100 ms UI Interaction Latency

- **Current state**: No UI interaction latency measurement exists. The workspace uses synchronous DOM updates. The bus drain is bounded (256 messages per cycle) which provides a structural upper bound on dispatch time, but no wall-clock measurement is taken.
- **Gap**: No instrumentation, no measurement protocol, no recorded evidence.
- **Directive reference**: PER-008 (Measure UI responsiveness), STU-PERF-002.

### 5.2 3 s Project Load

- **Current state**: `parseProject()` validates and clones a JSON document bounded to 2 MB. No timing measurement exists. The parse + validate + clone pipeline is O(n) in document size.
- **Gap**: No measurement of parse time, validate time or clone time at the 2 MB boundary. No end-to-end project-open timing from file read to rendered state.
- **Directive reference**: PER-005 (Measure project loading).

### 5.3 5 s Cold Start

- **Current state**: No application startup timing exists. The workspace loads HTML, CSS, Babylon.js (UMD), and the workspace module. The renderer constructs the scene, materials, pipeline and environment on first `makeRenderer()` call.
- **Gap**: No measurement of time from navigation to interactive state. No breakdown of Babylon.js load, scene construction, environment generation and first frame.
- **Directive reference**: PER-003 (Establish startup performance budgets), PER-004 (Measure application startup).

### 5.4 60 fps Viewport

- **Current state**: The renderer has a functional adaptive quality system that targets 60 fps by scaling resolution and disabling effects. FPS is measured and reported every second. However, no measurement has been recorded on any qualified hardware. The browser smoke test runs on SwiftShader (software rasterization), which is not a performance qualification.
- **Gap**: No reference host defined. No representative workload defined. No frame-time percentile data recorded. No p95 or p99 tracking.
- **Directive reference**: STU-PERF-001, PER-001, PER-002, benchmark target T5.

## 6. Recommended Performance Instrumentation

### 6.1 Immediate Actions (Low Effort)

1. **Add a core performance test file** (`tests/performance-baseline.test.mjs`):
   - Measure `parseProject()` + `serializeProject()` at the 2 MB boundary
   - Measure `validateBoundedJson()` at the 2 MB payload limit
   - Measure `Bus.drain()` at the 256-message bound
   - Measure `Clock.advance()` with maximum tick scenarios
   - Assert all are under reasonable bounds (e.g., parse < 100 ms at 2 MB)

2. **Add renderer frame-time tracking**:
   - Track per-frame timestamps in a ring buffer (e.g., last 300 frames)
   - Compute and expose p50, p95, p99 frame times alongside the existing FPS average
   - Persist a summary to an evidence file after a timed run

3. **Define a minimal reference host**:
   - Record OS, CPU, GPU, RAM, browser version
   - Use the existing CI runner as an initial reference point

### 6.2 Short-Term (Medium Effort)

4. **Add a startup timing instrumentation** to `lab/workspace.mjs`:
   - `performance.mark()` at module load, renderer creation, first frame, first interaction
   - Report via the existing `onStats` callback

5. **Add a project load timing path** to `lab/project.mjs`:
   - Time parse, validate, clone and total load
   - Return timing metadata alongside the parsed document

6. **Implement a performance regression gate** in CI:
   - Run core performance tests on every PR
   - Compare against the last known-good baseline
   - Fail if any metric regresses by more than 20%

### 6.3 Medium-Term (Higher Effort)

7. **Implement a repeatable viewport benchmark**:
   - Load a standard scene (procedural vehicle + 48 arcs + 16 flows)
   - Run for 10 seconds on the reference host
   - Record frame-time p50/p95/p99, GPU memory, draw calls
   - Output a structured JSON report

8. **Add memory leak detection**:
   - Take heap snapshots before and after repeated asset load/dispose cycles
   - Assert no net growth above a threshold

9. **Implement backpressure visibility** (PER-021):
   - Expose bus drop rate as a observable metric
   - Log when drops occur during sustained load

## 7. Summary

The codebase has sound structural foundations for performance: bounded queues, bounded validation, adaptive rendering quality and proper disposal patterns. However, no quantitative performance measurement exists anywhere in the project. Every performance requirement is DRAFT with NOT RUN evidence. All 35 Phase 31 tasks and all 20 Phase 18 tasks are NOT_STARTED.

The adaptive quality system in the renderer is the most mature performance mechanism; it correctly responds to frame rate pressure but has never been measured against a defined workload on defined hardware.

The recommended path forward is to start with structural performance tests on the headless core (which can run in CI without GPU hardware), then add renderer instrumentation and a reference host definition, and finally implement the repeatable benchmark and regression gate infrastructure.

## Scoped implementation increment

The native 3D viewport now retains unchanged matched-grant prefixes, skips redundant indication material writes, and suspends scene rendering for hidden documents; frame-time sampling resets on visibility changes. Full hardware GPU, CPU, memory, storage, and communication performance measurements remain outstanding. No performance budget is asserted satisfied by these code changes alone.

The actual native P01 viewport exposes its own WebGL backend, engine graphics identity, rendered frame count, sampled FPS, mean visible frame interval and maximum visible frame interval. Browser qualification now retains these real viewport measurements rather than querying a separate WebGL context. Interval timing includes browser scheduling, not GPU task duration; hardware GPU qualification remains `NOT ASSERTED`.

## Subsequent WP-08 adaptive-renderer implementation

The existing renderer now starts its automatic tier from local advisory CPU/memory/WebGL and reported software-renderer hints. Two slow sampling windows reduce quality and five fast windows restore it, including previously disabled effects. Manual quality choices are stable. Scaling, bloom, shadow refresh and illustrative packet count adapt without removing native ECU indications or changing simulation state. A 240-sample bounded visible-frame interval window reports nearest-rank p50/p95/p99, excluding the first frame after a visibility change. These measurements are not GPU execution time, GPU memory, actual device qualification or an approved performance budget. Real hardware and end-to-end benchmark campaigns remain necessary.
