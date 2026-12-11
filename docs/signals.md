# Signals

## Envelope
Signal identity = namespace + schema version + original local ID; sample = identity, timestamp, clock domain, quality, source kind, value. Units, type and provenance are definitions. Distinguish stale, unavailable, invalid, unknown, valid; null for absent data. Do not invent proprietary semantics. Raw payload retention requires authorization and separate controls.
## Timing
Reference steps use integer milliseconds, deterministic ordered inputs and explicit reset. Wall clock must not alter numerical outcomes. A live adapter declares source clock and mapping uncertainty. No latency or time-correlation claim without clock evidence. Ingestion bounds queues, records loss and supports decimated presentation independent of source storage. Replay is a distinct source kind.
## Compatibility
Coexistence is default; mapping to COVESA VSS or other semantics optional and versioned. Format-specific units, scales, enumerations, byte order, arrays and structured values require golden vectors. Never imply automatic decoding from unknown messages. Future exports must retain provenance and loss reports.

## Measurement session candidate (execution contract v1)

`lab/measurement.mjs` consumes Agent 01's `createExecutionIdentity`, `createExecutionEvent` and `createExecutionCursor`. The catalog keys namespace, schema version, local identifier, source identifier and clock domain. Declared units and ranges are versioned metadata; null bounds mean unspecified. Values are admitted as number, integer, boolean or bounded string; valid out-of-range values are rejected, and explicit invalid/missing/stale/unavailable/disconnected/unknown observations carry null. Unverified observations are retained but are not shown as valid measurements. Provenance retains the declared provider version, source revision, artifact digest and origin; caller-supplied identity does not authenticate data.

Every session is scoped to one workspace, project, project generation, execution session, provider and mode. The shared cursor rejects sequence gaps, mismatches and backwards per-domain time. Retention is 1–10,000 events, with an explicit counts of evicted events and evicted signal samples; neither count is not a measured transport loss rate. Rejected sequence gaps are errors, never silently filled. Multiple domains remain segregated; timeline and correlation require the same domain and do not infer synchronization. Freshness uses the caller's explicit domain-local time and declared freshness threshold, not wall time. No threshold means no inferred staleness. Disconnection is caller-supplied state.

Signal events use payload schema `zarc-studio.measurement/1` with signalKey, quality and value. Observed events use `zarc-studio.observed-event/1` with kind, sourceId, eventId, quality, sender, receiver, channel and label. Communication observations use diagnostic envelopes; task/service observations use lifecycle envelopes. No raw decoding or fabricated events. These are measurement payload profiles, not new IPC methods.

`createReferenceMeasurement` projects the simulation agent's existing snapshots, requiring a reset origin, consecutive 100 ms logical ticks and a stable catalog. A reset or edited configuration needs a new session. All reference values remain synthetic. `importNativeQueueMeasurement` projects only the timestamp carried by the authorized native-core queue observation; the other service/guest frames have no admitted timestamps and remain outside the time-series measurement path. It must receive a trusted host-projected report and caller's execution identity, not arbitrary renderer input. Logical queue time is not measured execution time. Native live measurement and task timing are not supplied by that report.

`importVendorMeasurement` reuses legacy declarative package and capture validation before assigning an explicitly recorded execution identity. No proprietary ranges, clock mappings or source authentication are inferred. The legacy Recorder and its compatibility imports are unchanged.

`mountInstrumentation(root, session)` provides numeric values, declared-range meters, sampled plots, signal selection and a per-domain communication/runtime table. Presentation is bounded to 64 signals and 256 points/events per view; export retains the complete bounded recording. The composition owner must supply the active session and explicit clock on refresh, remount after a project/session change and dispose old panels. No device discovery or native command authority is granted by the panel.

`exportMeasurementJSON` and `exportMeasurementCSV` retain the shared envelope and catalog, provenance, ordered retained suffix and both loss counts. CSV is a strict canonical interchange profile with a quoted JSON column preserving typed fields; import rejects inconsistent display columns. It is not a generic arbitrary CSV importer. Deterministic playback traverses retained events in sequence order, does not execute software and preserves original provenance; gaps before the suffix remain visible. Exact timestamp comparison keeps distinct runs and requires a caller declaration of equivalent elapsed-clock origins. No independent clock calibration or acceptance is implied.

### MDF/MF4 evaluation

Upstream ZARC PRs #109, #116 and #124 implement candidate host MDF 4.10 export and independent mdfreader comparison against selected native records. Reuse that pinned host exporter only when the upstream observation schema and its required source artifact are available. This increment does not implement a general MDF writer, arbitrary MDF import, clock conversion, or a claim of ASAM conformity. A lossless mapping of the Studio event/quality/catalog metadata plus independent round-trip evidence is still required.

### Scope and outstanding gates

Candidate coverage: MCL-001–009, MCL-012–014 and MCL-021; DAT-001–006, DAT-010–014, DAT-016–019; DBG-024–025, DBG-030–035; TIM-001–002, TIM-014–015, TIM-018–020; NET-023–024, NET-026–029, NET-038. No requirement or task verdict is promoted by this document. Browser workspace composition, real live native telemetry, actual task/service timestamp acquisition, source-loss accounting beyond rejected sequence gaps, cross-clock mapping, independent protocol verification and MDF exchange execution remain separate gates.
