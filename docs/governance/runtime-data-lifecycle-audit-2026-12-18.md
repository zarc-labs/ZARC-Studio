# Runtime data consistency, state and resource lifecycle audit — 2026-12-18 (issue #465)

Internal executed evidence, not acceptance or physical qualification. Product acceptance remains NOT RUN.

- Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-18`. No reviewer, approver or review date is recorded here; none was supplied.
- Base revision audited: `d3661dad` (`origin/pre-main` at the time of the audit).
- Execution host: Windows (Git Bash), Node v26.13.0, Python 3.14.10, npm 11.20.0 (versions recorded as actually executed).
- Isolation: all work in this record was executed in a dedicated worktree of `origin/pre-main`, so no concurrent agent's checkout was modified.

## Scope of the audit

Read for data-consistency, state and lifecycle defects, with the stated question at each surface: does the state a consumer is told about agree with the state that actually happened, is every opened resource closed, and is retained evidence tamper-evident?

| Surface | Question examined | Outcome |
| --- | --- | --- |
| `services/runtime-session-manager.mjs` | retained evidence ordinals, bounded event ring, session transition table, ledger chain re-verification | two defects proven and fixed (F-1, F-2 context); one latent pattern recorded (F-3) |
| `services/runtime-typed-communication.mjs` | declared metrics versus delivered work, bounded `LIMITS`, request/response deadlines | one defect proven and fixed (F-2) |
| `services/runtime-session-manager.mjs` application supervisor (`createApplicationSupervisor`, line 321) | same ordinal pattern as F-1 | latent only, not reachable within declared bounds (F-3) |
| `services/storage.mjs` | optimistic concurrency (`expectedSha256`, lines 169-182), `O_NOFOLLOW` open (line 38), nlink and revision re-checks (lines 34, 41, 50), temp cleanup on failure (line 155) | no defect proven |
| `core/clock.mjs` | `MAX_STEP_MS` clamp (lines 9, 44), `MAX_TICKS` bound (lines 11, 20), safe-integer exhaustion refusal (lines 28, 51) | no defect proven |
| `studio/project-services.mjs` | four `setInterval` handles (lines 107, 317, 366, 369) | all four cleared in `close()` (line 373), which also removes the `focus` listener and disconnects the client |
| `studio/app.mjs` | capture finish path (line 1535) and page teardown (line 1661) | `finish()` clears `job.timer` and `job.descriptionTimer`; `pagehide` clears the layout, scratch, dock, asset, replay and main timers and closes renderer, engine, native, project-services, development and assistant surfaces |
| `desktop/development.mjs` | child-process timers and watchdog | `close` handler clears `deadline` and `killTimer` (line 79); the build path clears both (line 286); the watchdog and stop timer are cleared together (line 214) |
| `services/runtime-loopback-transport.mjs`, `services/runtime-bridge-transport.mjs` | fixture honesty, timeout and deadline-timer handling | no defect proven in this pass |
| `core/bus.mjs`, `core/workspace-selection.mjs`, `studio/analysis.mjs`, `studio/scratch-recovery.mjs`, `studio/runtime.mjs`, `runtime/bridge.mjs` | subscription/timer disposal and state consistency | read; no defect proven in this pass |

## Findings

### F-1 — retained evidence ordinals saturated at the ring bound (fixed)

`services/runtime-session-manager.mjs` derived the ordinal written into the retained, hash-chained evidence ledger from `events.length`. `events` is the bounded in-memory ring (`EVENT_LIMIT = 1024`, line 41), so its array position saturates once the ring wraps: from that point every later event was retained under the repeated ordinal `1024`. `verifyLedgerChain` cannot detect this, because it validates only the ledger's own append ordinal, so the corruption was invisible to re-verification — the worst case for an evidence surface.

Pre-fix location: `services/runtime-session-manager.mjs:178` at `d3661dad`.

Disposition: the retained ordinal now comes from a monotonic per-session counter, and `inspect()` exposes `emitted_events` (absolute session count) alongside the bounded-view counters, so a wrapped ring is visible instead of looking like a session that emitted exactly `EVENT_LIMIT` events.

Regression test: `tests/runtime-session-manager.test.mjs`, "retained event ordinals stay absolute and unique once the bounded ring wraps". Fail-then-pass proved against a pristine worktree of `d3661dad` with only the new test files applied: 18 pass / 2 fail, the two failures being the new regression tests; 20/20 pass with the fix.

### F-2 — reported delivery counters disagreed with delivered work (fixed)

`services/runtime-typed-communication.mjs` declared `metrics.deliveries` (line 63 at `d3661dad`) and exposed it in `inspect()`, but never incremented it, so it reported `0` for any number of real deliveries. In the same file `deliver()` advanced `metrics.events` (line 175) while `record()` (line 65) already advanced it once per retained event, double-counting every delivery relative to every other surface.

Disposition: `deliver()` no longer advances `metrics.events`; it increments `metrics.deliveries`, mirroring how `metrics.publications` counts publications. `metrics.events` now equals the retained ledger event count on every surface.

Regression test: `tests/runtime-typed-communication.test.mjs`, "reported delivery counters agree with the deliveries that actually happened". Fail-then-pass proved the same way: it is one of the two failures in that pristine-base run.

### F-3 — the same ordinal pattern in the application supervisor is latent, not reachable (no change)

`createApplicationSupervisor` (line 321) uses the same `ordinal: events.length` derivation over a bounded ring (`APPLICATION_EVENT_LIMIT = 1024`, line 319). Its events are not written to a ledger, and the admitted surface cannot produce more than `APPLICATION_EVENT_LIMIT` events: `APPLICATION_INSTANCE_LIMIT` is 32 (line 318) and `APPLICATION_TRANSITIONS` (line 312) permits no restart, so the reachable maximum is a few dozen events. No consumer-visible inconsistency is provable through the public surface, so no change is made here. It is recorded so that a future bound change does not silently reintroduce F-1.

## Verification

| # | Command | Outcome | Exit |
| --- | --- | --- | --- |
| 1 | `node --test tests/runtime-session-manager.test.mjs tests/runtime-typed-communication.test.mjs` | 20 tests, 20 pass, 0 fail | 0 |
| 2 | the same two files against a pristine worktree of `d3661dad` with only the new tests applied | 20 tests, 18 pass, 2 fail — the two failures are exactly the two new regression tests, so both fixes are fail-then-pass proven | 1 |
| 3 | `node --test tests/de-sdk-surface.test.mjs tests/maturity-ladder.test.mjs tests/source-trace.test.mjs` | 14 tests, 14 pass, 0 fail | 0 |
| 4 | `node tools/de-sdk-package.mjs --out sdk` | mirror regenerated; `sdk/services/runtime-session-manager.mjs` and `sdk/sdk-manifest.json` updated | 0 |
| 5 | `python tools/architecture.py --generate` | no diff to `docs/architecture-boundaries.md` | 0 |
| 6 | `python tools/maturity.py --generate` | `sdk/sdk-manifest.json` digest pin refreshed in `docs/maturity-ladder.json` | 0 |
| 7 | pin equals actual digest | published pin `e3960f01…` equalled `sha256(sdk/sdk-manifest.json)` at the audited revision `d3661dad` | 0 |
| 8 | `node tools/de-trace-source-links.mjs` | `applied: false` — no traceability change required | 0 |
| 9 | `python tools/maturity.py`, `python tools/architecture.py`, `python tools/manifest_pins.py` | publications consistent; 14 layers / 879 files; historical manifest pins intact | 0 |
| 10 | `node tools/licence.mjs --check`, `python tools/source_quality.py`, `node tools/graphics-dependency.mjs --check documentation` | current; no change | 0 |
| 11 | `npm test` | PENDING | PENDING |
| 12 | `python -B -m pytest tests -q` | 7 failed, 136 passed, 21 skipped, 68 subtests passed; all 7 failures are `tests/test_offline_install.py::OfflineInstallTests::*`, which shell out to `bash tools/verify-offline-install.sh` and are environment-dependent on this Windows host | 1 |

The Babylon.js version was unchanged by this work at the audited revision. **Reconciled against `main`
at landing:** dependabot PR #730 (7.54.3 → 9.40.0) was merged at 02:09Z on 2026-12-18 and reverted by
PR #746 at 02:33Z, so the admitted dependency remains **7.54.3**; the earlier statement that "#730
remains unmerged by design" was true when this record was written and is now superseded by that
sequence. The root `manifest.json` historical snapshot was not regenerated.

Two published pins also moved on `main` after this record was written, and neither is a defect in the
findings above: `docs/maturity-ladder.json` now pins `d8c6e4abe6e1…` for `sdk/sdk-manifest.json`
(refreshed by PR #747, whose regeneration tail ran after this audit), and the two regression tests
named in F-1 and F-2 are committed on `main` with `tests/` digests recorded in
`evidence/test-manifest.json`.

The Python result is like-for-like with the pre-change baseline taken before any edit in this task (`7 failed, 136 passed, 21 skipped, 68 subtests passed`, the same seven `test_offline_install.py` cases). No Python failure was introduced by, and none was fixed by, this change; the seven are recorded as environmental, not as repaired.

## Honest limitations

- This is a read-and-prove pass over the surfaces listed above, not an exhaustive proof of the whole runtime. The transports, `core/bus.mjs`, `core/workspace-selection.mjs`, `studio/analysis.mjs`, `studio/scratch-recovery.mjs`, `studio/runtime.mjs` and `runtime/bridge.mjs` were read for the lifecycle question but no systematic per-file defect disposition record exists for them.
- Both fixes are proven against the in-process fixture transports. No real-upstream runtime interop is claimed; `real_interop` remains `false` for every fixture in this record.
- The `sdk/sdk-manifest.json` `revision` field keeps its ancestor semantics: it is pinned to the commit that generated it, which is an ancestor of the commit that carries this record. It is deliberately not equal to the live HEAD.
- Issue #465 is **not** discharged by this record. What remains open is listed in the PR description, and the issue is left open.