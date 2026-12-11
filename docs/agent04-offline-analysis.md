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

## Durable offline archive and graphical calibration

`node tools/measurement-archive.mjs build /path/to/new-directory first.json second.csv` copies ordered admitted snapshots into an exclusive new local directory, flushes each file and publishes a final integrity manifest. A partial build without a complete manifest is not a valid archive. `node tools/measurement-archive.mjs verify /path/to/directory` revalidates canonical events, per-snapshot SHA-256, sequence continuity, overlapping records and eviction accounting. `node tools/measurement-archive.mjs page /path/to/directory 0 1000` returns the corresponding noncanonical page. Bounds: 64 source snapshots, 128 MB aggregate canonical bytes, 100,000 contiguous events; no source authentication, crash-proof directory transaction, live capture or host service is claimed. Use only a trusted local directory; archive files may contain private measurements.

The calibration workspace now shows a normalized scalar/curve or rotatable projected 3D wireframe from declared axis coordinates and limits. It uses actual admitted cell values, not interpolation or a physical model. Large surfaces display a bounded subset of actual grid lines; full cell data stays in the paginated table. Tests cover nonuniform axes, cell indexing and durable archive integrity/rejection. Physical calibration, signed approval infrastructure and independently verified external formats remain open.
