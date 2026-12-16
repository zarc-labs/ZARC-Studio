# Programme C track C11 — Measurement and calibration track report

Branch `prog-c/c11-measurement-calibration`, based on `origin/main` `592af34`.
Ownership: `docs/governance/prog-c/C11-ownership.json`.

## Audit: plan targets (§5.11) → current state → implemented → remaining

| Plan target | Current state at audit | Implemented this track | Remaining |
|---|---|---|---|
| Measurement acquisition from virtual sources | `lab/measurement.mjs` `createReferenceMeasurement` adapter over the in-repo synthetic reference engine | Exercised end-to-end by the new acceptance test | Live ECU feed does not exist in-repo; NOT RUN |
| Signal catalogs | `createSignalCatalog`, strict typed admission | Unchanged; covered by existing suites | None |
| Synchronized plots | `studio/measurement-tools.mjs` multi-track shared source-time plotting | Unchanged; covered by existing plot tests | Browser-dependent rendering NOT RUN here |
| Time cursors | `measurementCursor`/`createMeasurementCursor` | Exercised in the acceptance test against exact retained samples | None |
| Filtering | `filterMeasurement` | Exercised in the acceptance test | None |
| Statistics | `measurementStatistics` | Exercised in the acceptance test (quality- and retention-aware) | None |
| Derived expressions | `deriveExpression`/`deriveMeasurementExpression` | Exercised in the acceptance test | None |
| Triggers | `createTriggeredCapture`, trigger-window exchange/replay | Exercised end-to-end (armed → completed → JSON round-trip → replay) | None |
| Recording | `MeasurementSession` bounded suffix ring | Exercised in the acceptance test | None |
| Replay | `playback` indexed replay | Exercised from the CSV-reimported recording | None |
| Comparison | `compareRuns` with caller-declared alignment | Exercised: same-seed second session compares with zero delta; unaligned comparison refused | None |
| CSV/JSON exchange | Canonical CSV + strict JSON import/export | Exercised round-trip plus the independent Python reader (`tools/measurement-csv-verify.py`) over the experiment bytes | None |
| Supported MDF exchange | `tools/measurement_mdf.py` export/verify with pinned asammdf 8.8.26 / mdfreader 4.5 | Added dependency-free `check` projection preflight mode (`zarc-studio.mdf-exchange-check/1`, `mf4Written:false`, `writerDependency:"NOT RUN"`) plus two Python tests | Bundle export/verify NOT RUN: asammdf and mdfreader are not provisioned in this environment |
| Offline calibration workflows | `validateCalibration`, `editCalibration`, `compareCalibration`, `calibrationTable`, `calibrationGeometry` | Exercised end-to-end (edit → revision → diff → table → geometry) | No target writes, XCP/A2L, deployment or approval claims |
| Key acceptance: complete virtual experiment | No single end-to-end test existed | New `tests/measurement-virtual-experiment.test.mjs`: deterministic seed-7 reference engine, 16 admitted snapshots, threshold-crossing trigger capture, JSON+CSV exchange round-trips, independent Python CSV verification, replay, cursor/filter/cadence/statistics/spectrum/derived products, annotation report, calibration workflow, and byte-identical reproducible analysis from the exchanged CSV recording; second same-seed session proves reproduction and zero-delta comparison | None for the offline path |

## Gate results (verbatim totals)

1. `npm test` — `ℹ tests 1175 / ℹ pass 1136 / ℹ fail 4 / ℹ skipped 35 / ℹ duration_ms 452584.2019`. The failures are baseline #2 (`ci-main-consolidation`) and #3 (`source-trace`) — both PR #631-owned and untouched — plus two load flakes outside the baseline: `agent06-xml-metadata` long-running XML tests (file not in this branch's diff) and test-discovery's `nested fixture` child-process entry. Both files pass on standalone re-runs on this branch (`agent06-xml-metadata` 3/3; `test-discovery` 2/2; `agent06-xml-metadata` also 3/3 on pristine `main` `592af34`). Baseline failure 1 (stale publication) disappears via the sanctioned regeneration.
2. `python tools/architecture.py` — `14 layers, 364 classified files, 570 edges; publication consistent` (exit 0)
3. `python tools/register.py` — `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0); `python tools/verify.py` — same totals (exit 0)
4. `python tools/source_quality.py` — exit 0 (scope: tracked checkout paths and Python syntax); `node tools/licence.mjs --check` — `1 dependencies admitted; docs/licences.md is current` (exit 0)
5. Area validators:
   - `python tools/measurement-csv-verify.py record.csv reference.json` over the fixture exchange — `{"schema": "zarc-studio.csv-reader-comparison/1", "matched": true, "events": 9, ...}` (exit 0)
   - `python tools/measurement_mdf.py check examples/measurement-mdf-fixture.json` — projection summary, exit 0
   - `python -m unittest tests.test_measurement_mdf` — `Ran 6 tests in 18.997s / OK`
   - Measurement Node suites — `tests 67 / pass 65 / fail 0 / skipped 2` (skips are the pre-existing environment-gated Renode evidence and native-queue tests)

## Honest gaps / NOT RUN

- MDF bundle `export`/`verify`: NOT RUN — pinned `asammdf` 8.8.26 and `mdfreader` 4.5 are not installed (`ModuleNotFoundError` observed). Only the dependency-free `check` mode was executed; no MDF file was written or claimed.
- Live ECU feed: does not exist in-repo; the acceptance test runs the offline virtual path only.
- Browser-dependent plot rendering (`studio/measurement-tools.mjs` DOM mounting): NOT RUN here; covered by existing non-DOM and projection tests.
- Hardware/emulator compatibility: never claimed.

## Integration items

- Provision `asammdf==8.8.26` and `mdfreader==4.5` where MDF bundle export/verify must run; until then that path stays NOT RUN.
- No requirements register change is claimed. If the owner wants the new end-to-end test linked to a measurement requirement/feature record, that register edit is an integrator action (`tools/register.py` cross-validates centrally).
- Architecture publication regenerated via `python tools/architecture.py --generate` after all file edits; this also removes the known stale-publication baseline failure on this branch (disclosed in the PR body).

## Disclosure

- `docs/architecture-boundaries.md` was regenerated (not hand-edited). The diff contains the new test-layer entry and count (187→188) plus the legitimate 2-line reordering that constitutes baseline failure 1; that baseline failure disappears on this branch.
- Baseline failures 2 (`ci-main-consolidation`) and 3 (`source-trace`) are owned by open PR #631 and were not touched.