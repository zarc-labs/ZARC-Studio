# Clock Contracts

This document specifies the time model for ZARC-Studio: simulation time, wall clock, time steps, synchronization, and provider lifecycle timing.

## 1. Simulation Time Model

### 1.1 Fixed-Step Deterministic Clock

The simulation clock (`core/clock.mjs`) is a **fixed-step deterministic clock**. It does not read wall time. It receives deltas as input and produces tick events at a fixed step interval.

```
Clock configuration:
  stepMs:    fixed step size in milliseconds (default: 10)
  maxTicks:  maximum ticks per advance() call (default: 64, max: 64)

Clock state:
  elapsedMs: total elapsed simulation time (ticks × stepMs)
  ticks:     total tick count
  pendingMs: accumulated delta not yet consumed by a tick
  droppedMs: delta lost to clamping (see §1.2)
```

### 1.2 Delta Clamping

A single `advance(deltaMs)` call clamps its input:

```
clamped = min(deltaMs, MAX_STEP_MS)    // MAX_STEP_MS = 250
excess  = deltaMs - clamped
droppedMs += excess
pendingMs += clamped
```

This prevents a suspended browser tab or a paused debugger from fast-forwarding the simulation by minutes. The clamped delta is accumulated into `pendingMs`, and ticks fire while `pendingMs >= stepMs` and `fired < maxTicks`.

If `pendingMs` still exceeds `stepMs * maxTicks` after the loop, the excess is moved to `droppedMs`:

```
excess_ticks = floor(pendingMs / stepMs)
droppedMs += excess_ticks * stepMs
pendingMs -= excess_ticks * stepMs
```

### 1.3 Reproducibility Invariant

The same sequence of `advance(delta)` calls produces the same sequence of `(ticks, elapsedMs)` on every host. Wall time is never read by the clock itself. This makes a recorded scenario reproducible.

## 2. Wall Clock vs. Simulation Time

### 2.1 Separation

| Concern | Source | Used By |
|---------|--------|---------|
| Simulation time | `Clock.elapsedMs` (deterministic) | Simulation engine, measurement timestamps, replay |
| Wall time | `performance.now()` (non-deterministic) | Renderer frame pacing, FPS measurement, animation |
| Event timestamp | `executionEvent.timestamp.timeMs` with `clockDomain` | Execution cursor, cross-provider comparison |

### 2.2 Renderer Frame Pacing

The renderer (`lab/renderer.mjs`) uses `performance.now()` to compute frame delta for animation:

```javascript
const now = performance.now();
const raw = Math.max(0.0001, (now - lastFrame) / 1000);
const dt = Math.min(0.05, raw);  // clamp to 50ms max frame delta
```

This wall-time delta drives visual animation (explode interpolation, marker rotation, packet flow) but never affects simulation state. The simulation clock is advanced by the application loop, not by the renderer.

### 2.3 Measurement Timestamps

Measurement samples carry a `timestampMs` and a `clockDomain` string:

```javascript
{
  id: 'speed',
  source: 'ecu-0',
  unit: 'm/s',
  timestampMs: state.timeMs,
  clockDomain: 'simulation',
  sourceKind: 'simulated',
  quality: 'valid',
  value: 12.5
}
```

The `clockDomain` identifies which clock produced the timestamp. Different clock domains are not directly comparable — a `simulation` timestamp and a `wall` timestamp measure different things.

## 3. Time Step Contracts

### 3.1 Step Invariants

1. **Fixed step size.** Every tick advances by exactly `stepMs`. The step size is set at construction and does not change.

2. **Monotonic elapsed time.** `elapsedMs` is `ticks * stepMs`. It never decreases. `reset()` returns it to zero.

3. **Bounded ticks per advance.** A single `advance()` call fires at most `maxTicks` ticks. This prevents a single call from dominating the event loop.

4. **Non-negative delta.** `advance(deltaMs)` refuses negative deltas. A negative delta is an `invalid-input` error.

5. **Finite delta.** `advance(deltaMs)` refuses non-finite deltas (NaN, Infinity). A non-finite delta is an `invalid-input` error.

### 3.2 Logical Step

`step()` is a deliberate logical tick, not a wall-time consumption. It:

- Increments `ticks` by 1.
- Sets `elapsedMs` to `ticks * stepMs`.
- Leaves `pendingMs` and `droppedMs` unchanged.

It is used by headless tests and scenarios that need an exact tick count without a delta source.

### 3.3 runSteps

`runSteps(clock, sink, steps)` runs a fixed number of logical steps:

```javascript
for (let index = 0; index < steps; index++) {
  const snapshot = clock.step();
  if (sink) sink(snapshot, index);
}
```

The sink receives the clock state and the step index. The function returns the final clock state.

## 4. Synchronization Requirements

### 4.1 Execution Cursor

The execution cursor (`core/contracts.mjs` `createExecutionCursor`) enforces ordering on execution events:

1. **Sequence starts at zero** per session. Each event must have `sequence === nextSequence`.
2. **Time is monotonic per named clock domain.** An event with `timeMs < last seen timeMs for the same clockDomain` is a `conflict` error.
3. **Different clock domains are not directly comparable.** The cursor tracks up to `LIMITS.CAPABILITIES` (64) distinct clock domains.
4. **Identity must match.** Every event must carry the same `version`, `workspaceId`, `projectId`, `sessionGeneration`, `sessionId`, `providerId`, and `mode` as the cursor identity.

### 4.2 Cross-Provider Synchronization

When multiple providers contribute events (e.g., a native host and a simulation engine), each provider uses its own clock domain. The cursor accepts events from any domain but enforces monotonicity within each domain. Cross-domain comparison requires an explicit mapping, not an assumption.

### 4.3 Recorded Trace Synchronization

`core/source-workbench.mjs` `parseRecordedTrace(text, clock)` parses NDJSON trace rows with a single explicitly declared relative microsecond clock:

1. All rows must declare the same `clock` name.
2. `timeUs` must be non-negative and monotonically non-decreasing.
3. Unknown fields cause the row to be rejected.
4. Mixed clocks in the same trace cause the parse to fail.

## 5. Provider Lifecycle Timing

### 5.1 Operation Lifecycle

An operation (`core/contracts.mjs`) follows a state machine:

```
queued → running → succeeded
                 → failed
                 → cancelled
```

- **queued:** Initial state. The operation has been created but not started.
- **running:** The adapter's `run()` function has been called.
- **succeeded/failed/cancelled:** Terminal states. A terminal status is final — the operation cannot return to `running`.

These five words are a **provider lifecycle status**, not an OAIF contract outcome. `succeeded`, `failed` and
`cancelled` are also names in the twelve-category outcome vocabulary the interface grammar admits on a member,
and they do not mean the same thing there: read
[the mapping record](governance/oaif-outcome-vocabulary-mapping-2026-12-25.md) before translating one to the
other by spelling. That record states which status may stand for which outcome (a `failed` status carries the
`failed`, `timeout` and `invalid` categories at once, distinguished only by the newest diagnostic code), and
which categories the status axis does not carry at all.

### 5.2 Timeout Contract

`createOperationRunner` enforces a timeout:

```
MAX_OPERATION_TIMEOUT_MS = 1,800,000 (30 minutes)
default timeout = 120,000 (2 minutes)
```

If the adapter does not settle within the timeout:

1. A cleanup cancellation is requested from the adapter (mandatory, regardless of user-facing cancellability).
2. The operation is marked as `failed` with code `operation.timeout`.
3. Cleanup remains pending until the adapter settles.

### 5.3 Cancellation Contract

Cancellation is reported as a request, never as an achieved state:

1. `requestCancel()` returns a `cancellationOutcome` that states the current status.
2. If the operation is `queued`, cancellation is immediate.
3. If the operation is `running`, the adapter's `cancel()` is called. If it returns `true`, `cancelRequested` is set.
4. The operation remains `running` until the adapter settles. A cancelled operation reports `status: 'cancelled'`.
5. A terminal operation cannot be cancelled. `cancellationOutcome` returns `reason: 'operation-finished'`.
6. A non-cancellable operation returns `reason: 'not-cancellable'`.

### 5.4 Provider Discovery Timing

`runtime/bridge.mjs` `discoverRuntime(config)` spawns a child process and waits for its stdout JSON. The discovery:

1. Has a configurable timeout (default 120s, max 1800s).
2. Collects stdout up to 8MB + 4KB.
3. Parses the result as JSON.
4. Maps provider descriptors to `core/contracts.mjs` `createProvider()` shapes.
5. Reports unavailable providers with their refusal reasons.

### 5.5 Session Timing

A `RuntimeSession` follows:

```
CONFIGURED → RUNNING → COMPLETED / FAILED / CANCELLED / TIMED_OUT
```

- `start()` transitions from `CONFIGURED` to `RUNNING` and awaits the child process.
- `cancel()` sends SIGTERM to the child process.
- The session is single-use: `start()` can only be called once.
- Subscribers receive state transitions via `subscribe(listener)`.
