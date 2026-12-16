# Programme C track C03 — vehicle digital twin and visualization

Branch `prog-c/c03-digital-twin`, base `592af34`. This report records the audit
against the plan targets, what was implemented, the gates that were actually
observed on this host, and the items that remain open. Nothing here claims an
acceptance, verification or owner-approval state.

## Audit: plan target (§5.3) → current state → implemented → remaining

| Plan target | State found at base | Implemented here | Remaining |
| --- | --- | --- | --- |
| 3D vehicle rendering | Present (`lab/renderer.mjs`, Babylon 7.54.3, WebGL 2). | Unchanged. | Browser execution NOT RUN (see gates). |
| Vehicle templates (all selected architectures) | Present: `VEHICLE_KINDS = EV, ICE, Hybrid, Commercial`; four checked-in GLBs. | Verified reproducible: `node tools/make-reference-assets.mjs` reproduced all four digests, byte counts and component counts with no drift. | None. |
| Vehicle component selection | Present (`setComponent`, `setGroup`, `geometryInventory`, `componentSelection`). | Unchanged. | None. |
| ECU visualization | Present as markers with enabled/offline, allocation and service materials. | Extended: markers now carry an **observed** indication (see below). | None. |
| Sensor visualization (complete virtual scope) | Partial. Signals were only listed as text in `studio/runtime.mjs`; the 3D view had no signal-driven display. | `twinSignalFeed` projects a retained recording onto one clock domain with per-signal unit, declared range, quality and value. | Wiring the feed into `studio/runtime.mjs` is outside C03 ownership (integration item). |
| Network visualization | Present (`network`, `power`, `allocation`, `services` views). | Unchanged. | None. |
| Dynamic vehicle movement (virtual scope) | Present (`motion()` driven by the SI/reference model logical position). | Unchanged. | None. |
| Exploded and X-ray views | Present (`exploded`, `xray`, `wireframe`, `transparent`, `isolated`). | Unchanged. | None. |
| Asset import (supported formats) | Present: restricted glTF/GLB, KiCad netlist and KiCad board through `lab/twin-imports.mjs`. | Unchanged. | None. |
| Signal-driven animations | **Genuine gap.** Flow packets advanced by wall-clock (`packet.t += dt*speed`) and ECU markers pulsed on a sine clock, so the 3D view did not reflect observed values. | Added `observedIndication` and `bindObservedIndications`; `indicateObserved()` now drives marker material and height from the admitted observation value, and `stats()`/`observedIndicationState()` report what is displayed. The illustrative pulse is retained only for selection emphasis. | Wall-clock packet flow is retained for the network view; binding it to per-link observed traffic would need a link-level feed outside this track's records. |
| Native virtual ECU observations | Present as a binary five-role grant projection (`nativeRoleObservation`, `indicateNativeGrant`). | Audited: both projections consume admitted records through `exportMeasurementJSON`, not synthetic placeholders. `twinSignalFeed` added alongside them for the general clock-domain case. | A real P01 provider feed is not available on this host, so the live path is NOT RUN. |
| Recording replay visualization | Partial. Replay exists in `studio/app.mjs` but drives charts and cursors only, never the 3D twin. | `twinSignalFeed` is the pure, testable projection a twin replay would consume. | Connecting replay position to the twin viewport requires `studio/app.mjs` edits outside C03 ownership (integration item). |
| GPU degradation handling | Present (`createAdaptiveQuality`, four tiers, frame-interval window, WebGPU probe). | Unchanged. | Runtime behaviour NOT RUN (no browser/GPU here). |
| Rendering benchmarks (available reference environments) | Present as `tools/visualization-qualification.mjs`. | Unchanged. | NOT RUN: `playwright` is not installed in this checkout. |

## What was implemented

`lab/native-twin-observations.mjs` — `twinSignalFeed(record, {clockDomain})`.
A read-only projection of one admitted measurement recording onto a single
clock domain. It refuses a recording with no admitted signal observations in
the requested domain, keeps the catalog's declared `min`/`max`/`unit` rather
than inventing a scale, and reports `unavailable` with `value: null` when a
timestamp has no retained observation. It never interpolates, never carries a
value forward as current, and never synthesises from wall-clock time. Projections
are returned as independent copies so a consumer cannot mutate the feed.

`lab/renderer.mjs` — `observedIndication(reading)` and
`bindObservedIndications(readings, identities)`, plus the renderer methods
`indicateObserved`, `observedIndicationState` and `clearObservedIndications`.
Only a `valid` observation produces a number; every other quality state stays
`null`. A reading outside the declared range is clamped **and disclosed** via
`outOfRange`/`clamped`, never silently rescaled. An unknown or duplicated twin
identity is refused rather than guessed, so an indication can never attach to
the wrong controller. An unavailable reading removes the indication instead of
holding the previous value. Observed state is included in `stats()` and cleared
on `dispose()`.

`tests/twin-observed-visualization.test.mjs` — 5 tests covering the feed
projections, the no-carry-forward and no-fabrication rules, copy independence,
the indication mapping (including every non-valid quality, clamping, inverted
and non-numeric ranges) and identity binding refusals. The fixture is the
repository's existing synthetic P01 report and is not provider evidence.

## Gates (verbatim totals, observed in this worktree)

1. `npm test` — `ℹ tests 1178`, `ℹ pass 1141`, `ℹ fail 2`.
   The two failures are `tests/ci-main-consolidation.test.mjs` and
   `tests/source-trace.test.mjs`, both owned by open PR #631 and listed as
   known baseline failures in COMMON.md.
   **Disclosure:** the third known baseline failure,
   `tests/architecture.test.mjs` (stale `docs/architecture-boundaries.md`), no
   longer fails on this branch. It disappeared legitimately because this track
   regenerated the architecture publication; it is not fixed by any edit to a
   test or workflow.
2. `python tools/architecture.py` — `14 layers, 364 classified files, 570 edges; publication consistent` (exit 0), after `python tools/architecture.py --generate`.
3. `python tools/register.py` — `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0).
   `python tools/verify.py` — `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0). No register was edited.
4. `python tools/source_quality.py` — exit 0 (Python snake_case filename candidates listed for caller review; all are pre-existing files outside this track).
   `node tools/licence.mjs --check` — `1 dependencies admitted; docs/licences.md is current` (exit 0).
5. Area-specific: `node tools/visualization-qualification.mjs` — **NOT RUN**.
   `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'playwright' imported from
   ...\tools\visualization-qualification.mjs`. The tool's own header states it
   requires npm dependencies, a local static server (`npm start`) and Playwright
   Chromium; none are present in this checkout. `node_modules/babylonjs` and
   `node_modules/playwright` are both absent.
6. LF discipline — the three changed source/test files and the two governance
   files contain no CR bytes.

Also observed, not a gate: `node tools/make-reference-assets.mjs` reproduced all
four reference-vehicle GLB digests, byte counts and component counts exactly, so
the checked-in assets have not drifted from `lab/vehicle-geometry.mjs`.

## Honest gaps and NOT RUN items

- **No browser, GPU or Babylon runtime was available.** Every rendering,
  camera, quality-tier, video-capture and screenshot behaviour in
  `lab/renderer.mjs` was reviewed and unit-tested at the pure-function level
  only. The new `indicateObserved` path is exercised through its pure helpers
  (`observedIndication`, `bindObservedIndications`) and through the existing
  renderer test doubles; it was **not** executed against a real WebGL context.
  Missing: `playwright`, `babylonjs`, and a Chromium build.
- **No native P01 provider feed.** `native-twin-observations.mjs` was verified
  to consume admitted records, but no live host observation was obtained, so the
  live twin indication path is NOT RUN rather than simulated as passing.
- **GPU degradation and rendering benchmarks** were not executed; only the pure
  tier arithmetic in `createAdaptiveQuality` is covered by existing tests.
- **Visual appearance was not reviewed.** No capture in this track was visually
  inspected; `tools/visualization-qualification.mjs` itself labels captures
  `NOT REVIEWED`.
- **No physical adapter compatibility, hardware qualification or certification**
  is claimed anywhere in this track.

## Known limitations

- `bindObservedIndications` accepts at most `MAX_FLOWS` (16) bindings because it
  reuses the renderer's flow-packet bound. A project declaring more than 16 ECUs
  cannot have all of them indicated at once; the call is refused rather than
  silently truncated, so no wrong value is ever displayed. A dedicated
  indication bound should be introduced when the twin is next exercised in a
  browser.
- `observedIndication` refuses a non-`valid` quality that still carries a
  non-null value. Callers must pass `value: null` for stale, missing or
  unverified readings, which is what `twinSignalFeed` produces.

## Integration items

These require files outside C03 ownership and were **not** performed here.

1. `studio/app.mjs` — drive `renderer.motion()` and the new
   `indicateObserved()` from an admitted recording-replay pose so the twin
   viewport follows a retained recording rather than only the reference
   simulation model.
2. `studio/runtime.mjs` — replace the text-only P01 role hierarchy rendering
   with `twinSignalFeed` plus `indicateObserved()` on the native twin renderer,
   keeping the existing "indication UNAVAILABLE" disclosure for architectures
   that do not declare the five P01 roles.
3. Register linkage — if a visualization or observation requirement record is
   wanted for the observed-indication behaviour, the integrator must apply it
   centrally in `requirements/`; no register file was touched by this track.
4. `lab/renderer.mjs` and `lab/viewport-cameras.mjs` both encode the camera
   preset table. A single-source-of-truth refactor was considered and rejected
   for this track because it could not be verified without a browser runtime.

## Architecture publication

`python tools/architecture.py --generate` was run once as the final file step,
after all source and test edits. The only permitted write to
`docs/architecture-boundaries.md` was that regeneration; the file was never
hand-edited. Its diff adds the new test file's import edge, bumps the `test`
layer file count, and includes the two-line ordering reordering that was already
present at base `592af34`.