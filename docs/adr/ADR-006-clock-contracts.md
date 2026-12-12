# ADR-006: Deterministic fixed-step simulation clock

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio runs a reference vehicle simulation that must produce reproducible results: the same sequence of input deltas must produce the same sequence of ticks on every host. Wall time is an input, never a source.

## Decision

Implement a **deterministic fixed-step clock** in `core/clock.mjs`:

```
Clock({stepMs=10, maxTicks=64})
  .advance(deltaMs)  → fired tick count
  .step()            → one deliberate logical step
  .reset()           → zero elapsed, ticks, pending, dropped
  .state             → {stepMs, ticks, elapsedMs, pendingMs, droppedMs}
```

Key invariants:
- `MAX_STEP_MS = 250` — a single delta is clamped to 250ms before accumulation.
- `MAX_TICKS = 64` — a single `advance()` fires at most 64 ticks.
- Excess pending time beyond `maxTicks * stepMs` is moved to `droppedMs`.
- `step()` is a deliberate logical step, not wall time. It returns `{stepMs, ticks, elapsedMs, pendingMs, droppedMs}`.
- Input validation: `advance()` refuses negative or non-finite deltas as invalid-input errors.
- The same sequence of `advance(delta)` calls produces the same `elapsedMs` on every host.

## Rationale

1. **Reproducibility.** A recorded scenario is a sequence of deltas. Deterministic clock → reproducible tick sequence.
2. **Clamp, don't accumulate.** A suspended browser tab may return a 30-second delta. The clamp limits each delta to 250ms; excess is reported as `droppedMs`.
3. **Separate logical step from wall advance.** `step()` is used by headless tests that need exact tick counts.
4. **Observable state.** `pendingMs` and `droppedMs` let the UI report simulation fidelity.

## Consequences

- **Positive:** Recorded scenarios are reproducible across hosts and sessions.
- **Positive:** The clock cannot be fast-forwarded by a paused debugger or suspended tab.
- **Negative:** Time is lost when the clamp fires. `droppedMs` reports this.
- **Negative:** The clock is single-threaded; concurrent `advance()` calls are not supported.
