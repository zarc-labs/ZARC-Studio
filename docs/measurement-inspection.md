# Offline measurement inspection

This read-only Node.js tool consumes validated Studio measurement recordings. It does not launch a provider, acquire traffic, decode proprietary messages, authenticate a source, or claim physical qualification. No additional dependencies are required.

From a Studio checkout containing the measurement module:

```sh
node tools/measurement-inspect.mjs summary recording.json
node tools/measurement-inspect.mjs summary recording.csv
node tools/measurement-inspect.mjs convert recording.json csv > exported.csv
node tools/measurement-inspect.mjs convert exported.csv json > restored.json
```

The summary includes the exact execution identity, declared provenance, retention capacity, dropped-event and dropped-signal-sample counts, first and last retained sequence, quality counts, distinct clock-domain ranges, and catalog definitions with canonical signal keys. Clock ranges are deliberately separate: their numerical timestamps do not establish synchronization.

Copy a signal key from the summary (keep its JSON array representation intact). For a hypothetical catalog entry:

```sh
node tools/measurement-inspect.mjs series recording.json '["zarc",1,"speed","ecu-1","simulation"]'
node tools/measurement-inspect.mjs timeline recording.json simulation communication
node tools/measurement-inspect.mjs flows recording.json simulation
node tools/measurement-inspect.mjs replay recording.json 0 100
node tools/measurement-inspect.mjs correlate recording.json '["zarc",1,"speed","ecu-1","simulation"]' 10 100
node tools/measurement-inspect.mjs compare recording.json second.json '["zarc",1,"speed","ecu-1","simulation"]' --aligned
```

The correlation arguments are a retained observed-event sequence and a nonnegative millisecond window; the event and signal must share a clock domain. Comparison requires distinct sessions, compatible scope and definitions, and an explicit caller declaration of aligned elapsed-time origins. This flag is not synchronization evidence. Every filtered inspection includes recording-level retention (capacity, retained and dropped event counts, dropped signal-sample count, and first/last retained sequence). The dropped signal-sample count is a subset of the dropped-event count; these counts reflect local retention eviction, not inferred transport loss. Comparisons report it separately for each run, so an absent point is not evidence that the original event never occurred. Missing or invalid values do not become zero; duplicate timestamps in a comparison are refused rather than interpolated.

The `flows` command groups only retained communication observations within the requested clock domain by exact source ID, sender, receiver and channel. Each group reports observed-event count, quality breakdown, first/last logical timestamps and exact retained sequence references; groups follow first retained occurrence order. Reversed direction, different observers and different channels remain distinct. Recording-level retention includes dropped signal samples; no count is interpreted as network packet loss. An empty flow list means no retained matching observations, not proof of no traffic. These observations do not establish throughput, wire timing or end-to-end latency.

The `messages` command returns original retained communication event envelopes in one selected clock domain, with optional exact-match filters combined by AND: `--source`, `--sender`, `--receiver`, `--channel`, `--event`, and `--quality`. For example, `node tools/measurement-inspect.mjs messages recording.json simulation --sender ecu-1 --receiver ecu-2 --quality valid`. Unfiltered and matched observation counts remain separate; recording-wide retention and provenance are preserved. Unknown or repeated options and invalid quality values are refused. No matching observations does not prove that no messages were transmitted. No raw frame decoding, capture or bus access is performed.

The `replay` command reads a bounded window of 1–1000 retained events using the existing measurement playback API. Positions are zero-based offsets into the retained suffix, not original sequence numbers or clock time. The response retains all original event envelopes, identity, provenance, both loss counts, the next position and completion flag. The last window may contain fewer events; a position equal to the retained length returns an empty completed window. Repeated reads of the same recording and window are deterministic. No missing prefix is reconstructed, clocks remain separate, and no provider is started.

Output goes to stdout; failures go to stderr with nonzero exit status. The tool reads only bounded regular UTF-8 files with the JSON or canonical CSV extension, validates their recording envelope and rejects unsupported formats, including MDF. Conversion preserves the complete admitted record and loss metadata, not necessarily its original JSON whitespace. It does not overwrite input files; choose a different output path when redirecting stdout.

```sh
node --test tests/measurement-inspect.test.mjs
```

Tests use explicitly synthetic fixtures and do not constitute native runtime or physical test evidence. The measurement module and its independent instrumentation tests remain owned by the measurement workstream.

The measurement module's `measurementStatistics` validates and copies the full recording once per call, then derives the signal series from that same validated snapshot. The public `signalSeries` API still independently validates its input. Regression coverage in `tests/measurement.test.mjs` checks quality and retention, snapshot isolation and invalid-record refusal. Removing a redundant validation pass is a source-level optimization, not a measured runtime or memory benchmark.

## Protocol-neutral communication observation adapter

`lab/network-observations.mjs` defines a candidate offline read-only API for
NET-001 and an isolated synthetic observation source for NET-002. It builds on
the existing execution identity, measurement recording and admission contracts
rather than inventing a second event format. Channels are explicit
`{channel, clockDomain}` pairs (1–64 unique pairs), not transport endpoints.
The same channel label in different clock domains is not a shared clock.

- `createCommunicationChannels(channels)` validates and copies declarations.
- `openRecordedCommunication(record, channels)` validates the complete recording
  and accepts only synthetic or recorded identity modes. The returned object
  exposes `describe()` (identity, provenance, declared channels, retained counts,
  unconfigured observations and retention) and
  `read(channel, clockDomain, position, count)` (1–1000 retained observations).
  Positions are offsets within the selected channel/domain, not source sequence
  numbers. Original envelopes and sequence numbers are preserved; reads are
  repeatable snapshots. Missing/unconfigured observations remain explicit.
- `createVirtualCommunication({identity, provenance, channels, capacity})`
  accepts only synthetic identity and provides `observe(row)`, `recording()`
  and `open()`. A row supplies channel, clockDomain, timeMs, sourceId,
  sender, receiver, eventId, quality and label. It declares an observation,
  never a transmitted frame. Failed admission leaves the recording and sequence
  unchanged. Each open creates a fixed historical snapshot.

There is no send, capture, connection, hardware configuration or implicit
permission operation. The API does not parse CAN/LIN/Ethernet or service
protocols, measure bus load, decode signals from raw frames or prove clock
synchronization. These remain separate implementation and verification tasks.
The offline mode and declared provenance are not authentication or permission
to access a real network.

Run the dedicated synthetic regressions with:

```sh
node --test tests/network-observations.test.mjs
```

### Offline CAN data metadata subset (NET-004 / NET-005 candidate)

The separate `validateCanDataFrameMetadata(frame)` function admits a bounded,
metadata-only data-frame description, schema
`zarc-studio.can-data-metadata/1`. Its explicit fields are protocol
(`classical-can` or `can-fd`), identifierFormat (`standard` or `extended`),
identifier, payloadLength (bytes), and bitRateSwitch (boolean). Standard and
extended identifier ranges differ; Classical CAN permits lengths 0–8 and no
bit-rate switch. CAN FD accepts the representable wire data lengths, without
padding or inventing a payload. A short meaningful application payload is not
necessarily the wire data length. The metadata is copied on admission. Unknown
fields, including raw bytes and remote/error-frame flags, are rejected.

Reference: [Linux kernel CAN documentation](https://docs.kernel.org/networking/can.html)
for frame distinctions; this is a Studio-specific subset and not a SocketCAN ABI
or a complete protocol implementation. The validator is independent of
observation capture and does not add fields to the existing measurement record,
decode payloads, reconstruct frames, open a socket, or transmit. Successful
validation is not evidence of physical traffic, frame authenticity, CRC,
arbitration, timing or protocol conformance. NET-004 and NET-005 therefore
remain unaccepted.

### Offline observation quality and export

The recorded adapter also exposes `qualityReport()` and
`exportRecording(format)`. Quality reports count the declared quality states
separately for each configured channel and clock domain and preserve the
recording identity, provenance, retention and number of unconfigured
observations. Empty channels have null first/last timestamps. Counts concern
retained observations, not protocol error counters. Bus load is unavailable
without wire-duration and link-rate evidence; synchronization is unknown
without clock-mapping evidence. The report never substitutes zero for either.

The explicit export operation accepts only JSON or canonical CSV and returns
the entire original admitted recording, including observations outside the
selected channels and all loss metadata. It does not silently renumber or
discard events. Callers must apply the project's normal authorization and
privacy rules before persisting or sharing exports. This is a candidate
contribution to NET-026 and NET-038, not live protocol support or a completed
NET-025/NET-017 implementation.

### Synthetic message definitions, decoding and occupancy (NET-021/022/025 candidates)

`createSyntheticMessageDatabase(database)` validates an explicit
`zarc-studio.synthetic-message-database/1` object containing at most 128
messages, each with a unique ID, length 1–64 bytes and 1–64 uniquely named,
nonoverlapping signals. Each signal declares byte offset, width (1, 2 or 4),
byte order, signedness, scale, bias and unit. `describe()` returns a copy;
`decode(messageId, bytes)` checks the exact declared length and byte values
and returns raw and scaled values. Nonfinite results and malformed or
ambiguous definitions are refused. This is a synthetic fixture schema, not
DBC, LDF, FIBEX or ARXML interoperability or evidence of physical semantics.

`summarizeSyntheticOccupancy(input)` accepts an explicit
`zarc-studio.synthetic-occupancy/1` fixture with channel, clockDomain,
startUs, endUs, complete and up to 10,000 half-open intervals. It computes
the union of declared busy intervals without double counting. Complete
coverage yields an occupancy fraction; incomplete coverage yields null
utilization and only a lower bound. An empty complete fixture yields zero;
an empty incomplete fixture yields unknown utilization. The calculation
does not infer wire time from message counts or clock synchronization.
All timestamps are caller-declared synthetic microseconds.

The dedicated tests cover numerical golden vectors, signed/unsigned values,
both byte orders, ambiguous definitions, malformed bytes, overlap,
ordering, missing coverage and out-of-window intervals. These functions
are offline engineering candidates; real protocol support, native
integration and controlled task acceptance are separate.

### Synthetic scenarios, topology and service interfaces (NET-030/031/032 candidates)

`recordSyntheticScenario` reproduces an explicitly supplied ordered list of
at most 10,000 synthetic observation rows using the same measurement session
and channel validation as the virtual adapter. Invalid rows refuse the whole
fixture; the returned recording retains its declared clocks and eviction
metadata. This is a deterministic fixture replay source, not a restbus
protocol simulator or an implementation of autonomous ECU behavior.

`validateSyntheticTopology` admits a
`zarc-studio.synthetic-topology/1` declaration with unique named nodes,
links with unique existing members, and gateway declarations referencing
at least two distinct links of which the gateway is a member. Nodes, links
and gateways are limited to 128 each. The model validates membership only:
it does not configure, calculate routes for, or forward traffic through
any gateway.

`compareSyntheticServiceInterfaces` validates and compares two
`zarc-studio.synthetic-service-interface/1` fixture declarations. Each
declares ID, integer version and operations with typed, unit-bearing input
and output field lists. Operation ordering does not affect the comparison;
field ordering is significant. The result distinguishes identity/version,
missing/unexpected operations and input/output field mismatches. It is
strict declarative equality, not service discovery, invocation, transport
binding or protocol conformance. All three APIs have dedicated positive
and negative regression vectors.
