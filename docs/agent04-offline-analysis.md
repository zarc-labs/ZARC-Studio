# Agent 04 offline analysis and calibration candidate

This isolated module adds candidate support for MCL-015, MCL-017, MCL-022, MCL-023, MCL-024, MCL-026, MCL-027 and MCL-028. It is not a workspace UI, a full calibration product, a target-write API or an acceptance decision. The controlled task register is unchanged.

- `deriveMeasurement(record, leftKey, rightKey, operator)` validates through the existing measurement session contract. Supports same-unit add, subtract and ratio, with exact same-clock timestamp joins and separate input sequences/qualities. No interpolation or cross-clock synchronization. Missing pairs remain missing and invalid pairs or division by zero remain invalid.
- `measurementSpectrum(record,key)` uses a radix-2 FFT and a rectangular window with one-sided peak amplitude. Rejects nonuniform, non-valid and ambiguous samples; only power-of-two retained lengths from 4 to 8192 are admitted. Frequency is in the declared clock's seconds, not independently measured physical time. No automatic padding or resampling.
- `validateCalibration(dataset)` accepts a bounded offline scalar, curve (one axis) or map (two axes), with declared units, strictly increasing finite axes, row-major flat values (last axis varies fastest) and explicit inclusive value limits. `editCalibration` produces an independent revision for a changed cell; `compareCalibration` requires matching definitions. Revision numbers are local, not signed approvals, durable history or authorization. No interpolation, deployment, live targets, XCP, A2L, MDF, CDF or ODS implementation is implied.

Run `node --test tests/measurement-analysis.test.mjs`, then the full repository checks. Pure implementation positive/rejection vectors were exercised in an isolated JS environment during authoring; the real session adapters and Node test suite still require hosted CI. Product acceptance NOT RUN. Integration into panels, annotations, long-duration/large-file capture, transport-loss accounting, exchange and authorization gates remain separate work.

## Additional candidate scope

- MCL-018/036: `measurementReport(record, annotations)` preserves source identity, provenance, clock-domain spans, event/sample eviction counts, per-signal quality counts and retained valid numeric extrema. Annotations attach to exact retained event sequences; missing or duplicate references are refused. Notes are not observations or approval decisions.
- MCL-019/020: `createArchive({maxEvents})` accumulates consecutive canonical retained snapshots from a single session. It refuses missing history, rewritten overlap, clock regression and capacity exhaustion atomically. Pages are explicitly noncanonical and keep source identity. This is bounded in-memory capture (up to 100,000 events), not durable disk-backed recording, unlimited files, or a transport-loss metric.
- MCL-024/025: `calibrationTable` returns scalar/curve/map coordinates, units and editable cell indices for the admitted row-major layout. It does not claim graphical 3D rendering.
- Recorded unverified numeric observations remain unverified; they never contribute valid derived values or FFT bins.

Run the additional regression test through the same Node command above. Physical-target writes and external-format conformance remain out of scope for this increment.

## Offline workspace

Serve the repository locally with the existing static server and open `http://127.0.0.1:8760/lab/measurement.html`. Open canonical JSON or CSV recordings, inspect retained plots and tables, calculate FFT/statistics/derived series, attach notes, export reports, append contiguous snapshots, and edit an offline calibration dataset. No external connection, target write or approval claim. The page is separate from the shared native workspace. Cell tables are paginated; graphical 3D surfaces, durable host recording, actual standards adapters and authenticated approval remain open.
