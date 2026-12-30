# Mixed-criticality isolation demonstration

The Vehicle demonstration workbench includes a logical comparison of a competing logging workload and critical control and sensor tasks. Select **Compare isolation policies** to inspect deadline misses, budget containment and the full event record. Export saves both logical runs.

## Measured host campaign

Run from the repository root with Node.js 22 or newer.

```sh
node tools/criticality-native.mjs baseline 100 > baseline.json
node tools/criticality-native.mjs isolated 100 > isolated.json
node --test tests/criticality.test.mjs
```

The host campaign executes bounded computational work in a dedicated worker and records monotonic wall-time samples, logical dispatch events and completion times. The worker controller supports cancellation and a timeout. It uses a fixed task set and admits at most 1,000 logical milliseconds. The worker results are separate from the browser's logical simulation. The host can preempt the worker and introduce jitter. The logical scheduler uses a one-millisecond quantum, periodic releases, deadlines, priority by criticality when isolation is enabled, and per-job budgets. With isolation disabled, jobs run in arrival order without budget enforcement. Expired jobs are counted and discarded. With isolation enabled, over-budget work is contained, including critical work when its declared budget is insufficient.

The host campaign measures cooperative JavaScript execution. It does not configure operating-system real-time priorities, reserve CPU cores, measure hardware interrupt latency or qualify an RTOS. A host wall-time deadline observation is relative to the campaign's nominal release schedule and includes scheduling jitter. Logical outcomes and measured wall-time outcomes must be interpreted separately. A target-specific campaign and independent acceptance policy are required for RTOS or hardware claims.
