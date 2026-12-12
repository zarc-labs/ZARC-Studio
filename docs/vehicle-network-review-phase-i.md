# Vehicle Network Functionality Review — Phase I

**Date:** 2026-12-12
**Branch:** `phase-i/vehicle-network-20261212`
**Directive Reference:** Phase 13 — Vehicle Network Studio (NET-001 through NET-042)
**Scope:** Assessment of existing ZARC-Studio and upstream ZARC network/communication code against directive requirements.

---

## 1. Executive Summary

ZARC-Studio currently provides a **protocol-neutral, offline observation framework** for vehicle network data. It does not implement any physical bus drivers, real-time protocol stacks, or live network adapters. The upstream ZARC repository (`repo_work`) contains a substantially broader set of protocol implementations — all scoped as **bounded, fixture-only reference code** running on Linux virtual interfaces (vcan) or loopback sockets. None of the existing code claims protocol conformance or production-grade bus operation.

**Key findings:**

> **Note:** ZARC upstream file counts verified at commit 2684aa2a (main, December 12, 2026).

- ZARC-Studio has no direct protocol implementations; it offers offline metadata validation, synthetic observation recording, and DBC/LDF parsing.
- The upstream ZARC repository provides functional reference implementations for Classical CAN, CAN FD, CAN XL, LIN, FlexRay, Automotive Ethernet, ISO-TP, J1939, SOME/IP, DDS, MQTT, CANopen, TSN gate modeling, and gPTP quality monitoring — all as Linux-only fixture experiments.
- No implementation in either repository constitutes a real bus adapter, hardware driver, or protocol conformance claim.
- Significant gaps remain in FIBEX, ARXML, PCAP/PCAPNG interoperability, restbus simulation, gateway modeling, and commercial hardware adapter support.

---

## 2. Protocol-by-Protocol Assessment

### 2.1 Classical CAN (NET-004)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Metadata-only validation (`validateCanDataFrameMetadata`); no frame construction or bus access |
| Upstream ZARC | `communication_socketcan.py` — Linux SocketCAN ABI fixture on dedicated vcan; encode/decode classical and FD frames; filter-based observation |
| Upstream ZARC | `can_observation.py` — passive recorded ABI decoder for classical and FD frames with supplied timestamps |
| Limitations | Linux-only; virtual interface only; no physical timing; no arbitration modeling; no bus-off or error-frame generation |

**Assessment:** Functional reference exists for encode/decode on virtual buses. No real-bus adapter. No arbitration, error management, or timing model.

### 2.2 CAN FD (NET-005)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Metadata validation supports CAN FD payload lengths (0–64 bytes in standard steps); `bitRateSwitch` flag tracked |
| Upstream ZARC | Same `communication_socketcan.py` handles FD frames via `CAN_RAW_FD_FRAMES`; `can_observation.py` decodes BRS, ESI, FDF flags |
| Limitations | No BRS rate configuration; no FD-specific timing; no data-length coding validation beyond size sets |

**Assessment:** Basic FD frame encode/decode exists. No bit-rate switching configuration or FD-specific bus timing.

### 2.3 CAN XL (NET-006)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `communication_canxl.py` — Linux CAN XL ABI record codec; encode/decode with priority, SDT, acceptance fields; payloads up to 2048 bytes |
| Limitations | Requires Linux 6.12+ UAPI; dedicated `vcan-zarc-xl` interface; no physical timing; no priority arbitration testing; acceptance field not exercised |

**Assessment:** Codec exists for the Linux CAN XL ABI. Very early-stage; no validation of the full CAN XL feature set (e.g., priority resolution, context differentiation).

### 2.4 LIN (NET-007)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | `parseLdfProfile` / `exportLdfProfile` — bounded unconditional LIN definition subset; `inspectLegacyFormat` recognizes LDF headers |
| Upstream ZARC | `lin.py` — functional LIN reference with protected identifier computation, classic/enhanced checksums, frame encode/decode, schedule execution with slot status classification |
| Upstream ZARC | `lin_cluster.py`, `lin_peer_quality.py` — additional cluster and peer quality modules |
| Limitations | No break/sync waveform; no electrical layer; schedule execution is functional reference only (caller-supplied responses); no master/slave role switching |

**Assessment:** Reasonably complete functional LIN model for frame-level encode/decode and schedule evaluation. No physical layer modeling.

### 2.5 FlexRay (NET-008)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `communication_flexray.py` — bounded static-slot observation contract; `Slot` and `StaticSchedule` types; validates frame_id, channel A/B, base_cycle, repetition, payload size |
| Limitations | Static segment only; no dynamic segment; no clock synchronization; no startup/symbol windows; no redundancy mode (A/B monitoring only); no controller modeling |

**Assessment:** Minimal static-segment observation model. No FlexRay cluster controller or protocol state machine.

### 2.6 Automotive Ethernet (NET-009)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `ethernet_link.py` — declared PHY state observer; supports 100BASE-T1 through 10GBASE-T1 profiles; link recovery requires explicit approval |
| Limitations | No packet encode/decode; no IP stack; no link-layer discovery; PHY rate observation only |

**Assessment:** PHY state modeling only. No Ethernet frame handling, IP stack, or Automotive Ethernet protocol support (e.g., ECU discovery, DoIP is separate).

### 2.7 TCP/IP (NET-010) and UDP (NET-011)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed directly |
| Upstream ZARC | `service_someip.py` uses real UDP sockets on loopback; `service_ipc.py` provides TCP-based gRPC; various service modules use standard Python sockets |
| Limitations | All loopback-only; no Automotive Ethernet TCP/IP stack; no socket configuration for real vehicle networks |

**Assessment:** TCP/UDP are used as transport for service-layer fixtures. No dedicated Automotive TCP/IP stack implementation.

### 2.8 SOME/IP (NET-012) and SOME/IP-SD (NET-013)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | `compareSyntheticServiceInterfaces` — strict declarative service interface comparison; no protocol binding |
| Upstream ZARC | `service_someip.py` — loopback SOME/IP UDP endpoint with SD; implements service discovery subscribe/unsubscribe, method invocation, event notification; header encode/decode |
| Upstream ZARC | `someip_discovery.py` — separate discovery module |
| Limitations | Single fixed service (0x1234); loopback only; no E2E protection; no SOME/IP-TP (segmentation); no multicast; no authentication |

**Assessment:** Functional SOME/IP + SD reference for a single service on loopback. Not a complete AUTOSAR SOME/IP stack.

### 2.9 DDS (NET-014)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `communication_dds.py` — CycloneDDS 11.0.1 fixture; typed sample exchange on dedicated domain 93; loopback-only with explicit multicast disabled |
| Limitations | Single topic type; no QoS exploration beyond basic reliability; no type discovery; no large data; no security |

**Assessment:** Minimal DDS fixture exchange. No comprehensive DDS integration.

### 2.10 MQTT (NET-015)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `communication_mqtt.py` — Paho 2.1.0 MQTT 3.1.1 fixture; QoS 1 publish/subscribe on loopback broker; synthetic snapshot exchange |
| Limitations | Single topic; no retained messages; no command topics; no persistent sessions; no MQTT 5; broker must be externally provisioned |

**Assessment:** Basic MQTT 3.1.1 fixture. No comprehensive MQTT integration for vehicle data.

### 2.11 ISO-TP (NET-018)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `communication_isotp.py` — kernel ISO-TP on dedicated vcan; flow control configuration; segmented transfer up to 256 bytes; idle timeout recovery |
| Limitations | Linux kernel ISO-TP only; no user-space implementation; no multi-packet addressing beyond kernel support; no network-layer addressing configuration |

**Assessment:** Functional kernel ISO-TP fixture. No standalone ISO-TP stack.

### 2.12 J1939 (NET-019)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `communication_j1939.py` — passive identifier interpretation + kernel J1939 datagram exchange on vcan; PGN/source/destination decoding; multi-packet reassembly validation |
| Upstream ZARC | `isobus_gateway.py` — ISOBUS gateway module |
| Limitations | No address claim; no TP management beyond kernel; no PGN database; no SPN decoding |

**Assessment:** Passive J1939 interpretation and kernel-level datagram exchange. No full J1939 stack.

### 2.13 TSN (NET-016)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Not addressed |
| Upstream ZARC | `tsn_gate.py` — logical time-aware gate model; admits traffic classes based on gate schedule, synchronization state, and transmission window; `tsn_linux.py` — Linux TSN configuration; `t1s_plca.py` — 10BASE-T1S PLCA model |
| Limitations | Logical model only; never configures a real interface; single gate schedule; no 802.1Qbv/802.1Qav full implementation |

**Assessment:** Logical TSN gate model exists. No real TSN configuration or time-aware shaping.

### 2.14 PTP/gPTP (NET-017)

| Aspect | Status |
|--------|--------|
| ZARC-Studio | Clock domains tracked in measurement sessions; `qualityReport` in network observations reports clock synchronization as "unknown" |
| Upstream ZARC | `gptp_quality.py` — consumes trusted clock-provider observations; tracks synchronization state, grandmaster identity, uncertainty, epoch transitions; `linuxptp_provider.py` — linuxptp integration |
| Limitations | Observation consumer only; no PTP clock discipline; no grandmaster selection; no transparent/clock boundary modeling |

**Assessment:** Clock quality monitoring model exists. No PTP protocol implementation or clock discipline.

### 2.15 CANopen (not explicitly in directive, but related)

| Aspect | Status |
|--------|--------|
| Upstream ZARC | `communication_canopen.py` — passive heartbeat observation + TPDO on vcan; NMT state monitoring with generation tracking; configurable heartbeat period |
| Limitations | No SDO/PDO configuration; no emergency handling; no network management |

---

## 3. Signal Database Assessment

### 3.1 DBC Profile System (`dbc-profile.mjs`)

**Capabilities:**
- Parses a bounded subset of DBC format: VERSION, NS_, BS_, BU_, BO_ (messages), SG_ (signals)
- Supports Intel (little-endian) byte order only; Motorola explicitly rejected
- Signal attributes: name, start bit, length, signed/unsigned, factor, offset, min, max, unit, receivers
- Message attributes: ID (11-bit, ≤2047), name, DLC (1–8), sender node
- Overlap detection for signal bit positions
- Round-trip validation: export → re-parse must produce identical AST

**Limitations:**
- Classical CAN only (DLC 1–8, max 8 bytes per message)
- No CAN FD DBC extensions (DLC > 8, FD-specific attributes)
- No multiplexed signals (multiplexor/multiplexed)
- No extended message IDs (29-bit)
- No value tables, comments, attributes, or extensions
- No motorola byte order
- Maximum 128 messages, 512 total signals, 128 nodes

### 3.2 Synthetic Message Database (`network-observations.mjs`)

**Capabilities:**
- Byte-aligned signal definitions with offset, width (1/2/4 bytes), byte order (little/big), signed, scale, bias, unit
- Decode function: raw bytes → physical values with unit
- Overlap detection for signal byte positions
- Supports payloads up to 64 bytes (CAN FD compatible)

**Limitations:**
- Schema-labeled "synthetic fixture only" — not a DBC equivalent
- No message timing or cycle information
- No ECU/network mapping
- No multiplexing
- No value tables or enumerations

### 3.3 Semantic Mapping (`dbc-profile.mjs` — `validateSemanticMapping`)

**Capabilities:**
- Maps source signal IDs to target VSS-style paths (`Vehicle.*`)
- Requires explicit catalogue revision and SHA-256 digest
- Enforces type and unit consistency (no implicit conversion)
- Reports unmapped source and target entries

**Limitations:**
- No transformation or unit conversion
- No array or struct support
- Single mapping per source/target (1:1 only)

### 3.4 Timestamp Consistency

- All measurements use explicit `clockDomain` + `timeMs` pairs
- No automatic clock synchronization or conversion between domains
- Communication observations carry the clock domain of the original recording
- Quality values (`valid`, `invalid`, `unset`, etc.) are preserved per event

### 3.5 Unit Tracking

- Units are carried as text strings (max 64–100 characters depending on context)
- Semantic mapping enforces unit match between source and target
- No unit conversion, arithmetic, or dimensional analysis

### 3.6 Validity/Quality

- QUALITY enum from `measurement.mjs` is preserved on all observations
- Quality is per-event, not per-signal
- `qualityReport()` in network observations counts quality distribution per channel
- No bit-level validity (e.g., CAN error flags, LIN checksum failure) beyond the quality label

---

## 4. Timing Model Assessment

### 4.1 Current Timing Approach

- **Logical timestamps only:** All communication events carry `timeMs` within a named `clockDomain`
- **No wire-time modeling:** The `qualityReport` explicitly states `busLoad: {status: 'unavailable', reason: 'No admitted wire duration or link-rate evidence'}`
- **No arbitration modeling:** No CAN bit-time arbitration, LIN schedule timing, or FlexRay static/dynamic segment timing
- **No clock synchronization:** Clock domain mappings are not computed; `clockSynchronization: {status: 'unknown'}`

### 4.2 Upstream Timing Models

- **LIN:** `execute_schedule()` in `lin.py` models slot timing with nanosecond resolution, response arrival times, and late/invalid response classification
- **TSN:** `tsn_gate.py` models time-aware gate admission with transmission window calculation
- **gPTP:** `gptp_quality.py` tracks clock synchronization quality, grandmaster identity, and uncertainty bounds
- **Occupancy:** `summarizeSyntheticOccupancy()` in ZARC-Studio computes busy-time ratios from explicit synthetic intervals — never estimates from counts

### 4.3 Gap

There is no unified timing model that spans multiple protocols or provides bus-load estimation from actual frame timing. All timing is either supplied by the caller or explicitly marked as unavailable.

---

## 5. Gap Analysis

### 5.1 Directive Requirements vs. Current State

| Requirement | ID | Current State | Gap |
|-------------|-----|---------------|-----|
| Common communication adapter API | NET-001 | No common API in ZARC-Studio; upstream has per-protocol modules | **Large** — no unified adapter interface |
| Virtual communication interfaces | NET-002 | `createVirtualCommunication` in ZARC-Studio; upstream vcan fixtures | Partial — exists but protocol-neutral only |
| SocketCAN integration | NET-003 | Not in ZARC-Studio; upstream `communication_socketcan.py` | Upstream only; Linux-specific |
| Classical CAN | NET-004 | Metadata-only in Studio; upstream encode/decode | No real bus adapter |
| CAN FD | NET-005 | Metadata validation; upstream FD fixture | No BRS configuration |
| CAN XL | NET-006 | Not in Studio; upstream codec only | Very early stage |
| LIN | NET-007 | LDF parsing in Studio; upstream frame/schedule model | No physical layer |
| FlexRay | NET-008 | Not in Studio; upstream static-slot observer | Minimal — static segment only |
| Automotive Ethernet | NET-009 | Not in Studio; upstream PHY observer | PHY state only |
| TCP/IP | NET-010 | Not in Studio; upstream uses standard sockets | No Automotive TCP/IP stack |
| UDP | NET-011 | Not in Studio; upstream uses UDP for SOME/IP | No dedicated UDP adapter |
| SOME/IP | NET-012 | Service interface comparison; upstream loopback endpoint | Single-service fixture |
| SOME/IP-SD | NET-013 | Not in Studio; upstream SD in `service_someip.py` | Minimal SD |
| DDS | NET-014 | Not in Studio; upstream CycloneDDS fixture | Minimal fixture |
| MQTT | NET-015 | Not in Studio; upstream Paho fixture | Minimal fixture |
| TSN | NET-016 | Not in Studio; upstream gate model | Logical model only |
| PTP/gPTP | NET-017 | Clock domains tracked; upstream quality model | No PTP protocol |
| ISO-TP | NET-018 | Not in Studio; upstream kernel ISO-TP | Kernel-dependent |
| J1939 | NET-019 | Not in Studio; upstream passive decoder + vcan | No address claim |
| Network channel configuration | NET-020 | `createCommunicationChannels` exists | Basic — channel + clock domain only |
| Message database management | NET-021 | Synthetic message database exists; Studio already has DBC parse/serialize infrastructure in `lab/dbc-profile.mjs` | No DBC import/export round-trip for FD |
| Signal decoding | NET-022 | Synthetic decode exists; DBC parse exists | Not connected end-to-end |
| Message monitoring | NET-023 | Instrument panel shows communication events | Read-only display |
| Signal monitoring | NET-024 | Instrument panel with SVG trend plots | Read-only, 256-sample limit |
| Bus-load analysis | NET-025 | Occupancy summarizer exists | Explicit intervals only; no wire-time inference |
| Communication error reporting | NET-026 | Quality labels tracked | No protocol-specific error decomposition |
| Timestamped recording | NET-027 | Full measurement session with timestamps | Supported |
| Trace playback | NET-028 | `openRecordedCommunication` for offline replay | Supported for synthetic/recorded |
| Message filtering | NET-029 | Channel-based filtering in observation adapter | Basic — by channel + clock domain |
| Restbus simulation | NET-030 | Not implemented | **Missing** |
| Gateway modeling | NET-031 | `validateSyntheticTopology` with gateway declarations | Structural only; no routing |
| Service-interface validation | NET-032 | `compareSyntheticServiceInterfaces` | Strict contract comparison |
| DBC interoperability | NET-033 | Partial DBC parse/export | Limited subset only |
| LDF interoperability | NET-034 | LDF parse/export (unconditional frames) | No scheduling, no event-triggered |
| FIBEX interoperability | NET-035 | Not implemented | **Missing** |
| ARXML interoperability | NET-036 | Not implemented | **Missing** |
| PCAP/PCAPNG interoperability | NET-037 | Not implemented | **Missing** |
| Network measurement export | NET-038 | JSON and CSV export available | Supported |
| Commercial hardware adapters | NET-039 | Not implemented | **Missing** |
| Protocol conformance tests | NET-040 | Not implemented | **Missing** |
| Connection authorization / read-only defaults | NET-041 | Read-only enforced in observation adapter; frozen objects | Partial — Studio side only |
| Real-bus operations on approved targets | NET-042 | All upstream explicitly marks `acceptance: 'NOT RUN'` | **Not addressed** |

### 5.2 Critical Missing Capabilities

1. **No unified communication adapter API** — each protocol has its own module with no common interface
2. **No FIBEX, ARXML, or PCAP interoperability** — these are required database and trace formats
3. **No restbus simulation** — critical for ECU testing
4. **No commercial hardware adapter support** — all implementations are Linux virtual-only
5. **No protocol conformance testing** — all code explicitly disclaims conformance
6. **No end-to-end signal decoding pipeline** — DBC parsing and synthetic decode exist but are not connected

---

## 6. Implementation Priority Recommendations

Ordered by engineering importance and directive dependency:

### Priority 1 — Foundation (enables other work)

1. **NET-001: Common communication adapter API** — Define the interface contract that all protocol adapters implement. Without this, each protocol is isolated.
2. **NET-020: Network channel configuration** — Extend beyond channel + clockDomain to include protocol type, bitrate, and topology binding.
3. **NET-021: Message database management** — Connect DBC parsing to the synthetic message database; support FD DBC extensions.
4. **NET-022: Signal decoding** — Wire DBC-parsed definitions into the observation decode pipeline end-to-end.

### Priority 2 — Core Protocols (most commonly needed)

5. **NET-004/005: Classical CAN and CAN FD** — Build on upstream SocketCAN fixtures; add timing and error modeling.
6. **NET-007: LIN** — Upstream functional model is solid; integrate into Studio with schedule timing.
7. **NET-027: Timestamped recording** — Already supported; formalize the recording format for multi-protocol traces.
8. **NET-023/024: Message and signal monitoring** — Extend instrument panel with protocol-specific views.

### Priority 3 — Extended Protocols

9. **NET-006: CAN XL** — Upstream codec is early; needs broader validation.
10. **NET-008: FlexRay** — Static-segment observer exists; dynamic segment and cluster modeling needed.
11. **NET-018: ISO-TP** — Upstream kernel fixture; consider user-space implementation for portability.
12. **NET-019: J1939** — Upstream passive decoder; add address claim and SPN decoding.

### Priority 4 — Service-Oriented and Ethernet

13. **NET-009/010/011: Automotive Ethernet + TCP/IP + UDP** — PHY observer exists; need IP stack integration.
14. **NET-012/013: SOME/IP + SD** — Upstream loopback fixture; expand to multi-service, multi-ECU.
15. **NET-014: DDS** — Upstream minimal fixture; expand QoS and type support.
16. **NET-015: MQTT** — Upstream minimal fixture; expand for vehicle data topics.

### Priority 5 — Timing and Synchronization

17. **NET-017: PTP/gPTP monitoring** — Upstream quality model; integrate into Studio clock domain reporting.
18. **NET-016: TSN** — Upstream gate model; needs real interface configuration path.
19. **NET-025: Bus-load analysis** — Connect occupancy model to real wire-time estimates.

### Priority 6 — Interoperability and Compliance

20. **NET-033/034: DBC/LDF interoperability** — Extend parse coverage (FD, extended IDs, multiplexing, scheduling).
21. **NET-035: FIBEX** — Not started; required for multi-protocol database exchange.
22. **NET-037: PCAP/PCAPNG** — Not started; required for Ethernet trace import.
23. **NET-036: ARXML** — Not started; required for AUTOSAR system configuration.

### Priority 7 — Safety and Authorization

24. **NET-041: Connection authorization and read-only defaults** — Extend Studio's read-only enforcement to all adapter operations.
25. **NET-042: Real-bus approval** — Define test-target approval workflow before any real-bus operation.

---

## 7. Safety Considerations

### 7.1 Read-Only Defaults

The current ZARC-Studio codebase enforces read-only access consistently:

- `openRecordedCommunication` — explicitly `access: 'offline-read-only'`
- All return values are `Object.freeze()`'d or deep-copied
- No socket, bus, or hardware API is exposed
- The `qualityReport` explicitly distinguishes "retained observation quality" from "wire errors or network loss"

The upstream ZARC code follows the same principle:

- All modules state they are "not a bus driver", "not a controller", "no physical bus access", or similar
- Virtual interface checks verify kind (`vcan`), not just name
- Link recovery requires explicit `approved=True`
- CAN recovery is explicitly rejected (`raise ValueError('CAN recovery not admitted')`)

### 7.2 Authorization Requirements

- **No authorization framework exists** in the current codebase for network operations
- All upstream fixtures run in-process with no authentication
- SOME/IP endpoint rejects non-loopback peers by address check only
- DDS domain configuration uses explicit loopback multicast suppression
- MQTT uses clean sessions with no persistent state

### 7.3 Risks

1. **No hardware interlock** — if real bus adapters are added, there is no authorization gate between the Studio UI and physical bus transmission
2. **No audit trail for configuration changes** — channel configuration changes are not logged
3. **No write-protection on exported recordings** — exported JSON/CSV can be modified externally and re-imported
4. **No provenance verification on import** — imported measurements are validated structurally but not cryptographically

### 7.4 Recommendations

- Implement an explicit authorization layer before any real-bus adapter is connected
- Default all network adapters to read-only/observation mode
- Require explicit, per-session opt-in for any transmit operation
- Log all configuration changes and adapter state transitions
- Add provenance chain validation for imported measurement data

---

## Appendix A: File Inventory

### ZARC-Studio Files Reviewed

| File | Purpose |
|------|---------|
| `lab/network-observations.mjs` | Protocol-neutral offline observation adapter, CAN metadata validation, synthetic message database, occupancy analysis, topology validation, service interface comparison |
| `lab/dbc-profile.mjs` | DBC classic LE parser/exporter, semantic mapping validation |
| `lab/legacy-format-metadata.mjs` | Legacy format inspection (MDF, BLF, A2L, LDF, ASC), LDF profile parser/exporter |
| `lab/instruments.mjs` | Instrumentation panel with signal plots and communication event table |
| `core/bus.mjs` | Internal event bus (bounded, ordered notification — not vehicle network) |

### Upstream ZARC Files Reviewed

| File | Purpose |
|------|---------|
| `simulation/communication_socketcan.py` | Linux SocketCAN classical CAN + CAN FD fixture |
| `simulation/communication_canxl.py` | Linux CAN XL ABI codec |
| `simulation/can_observation.py` | Passive recorded CAN ABI decoder |
| `simulation/can_bus_lifecycle.py` | CAN controller state observation |
| `simulation/communication_canopen.py` | CANopen heartbeat/TPDO observation |
| `simulation/lin.py` | LIN frame encode/decode, schedule execution |
| `simulation/lin_cluster.py` | LIN cluster modeling |
| `simulation/lin_peer_quality.py` | LIN peer quality monitoring |
| `simulation/communication_flexray.py` | FlexRay static-slot observation |
| `simulation/ethernet_link.py` | Automotive Ethernet PHY state observer |
| `simulation/communication_isotp.py` | Kernel ISO-TP fixture |
| `simulation/communication_j1939.py` | J1939 passive decode + kernel datagram |
| `simulation/service_someip.py` | SOME/IP + SD loopback endpoint |
| `simulation/someip_discovery.py` | SOME/IP service discovery |
| `simulation/communication_dds.py` | CycloneDDS fixture |
| `simulation/communication_mqtt.py` | MQTT 3.1.1 loopback fixture |
| `simulation/tsn_gate.py` | TSN time-aware gate model |
| `simulation/t1s_plca.py` | 10BASE-T1S PLCA model |
| `simulation/gptp_quality.py` | gPTP clock quality monitoring |
| `simulation/linuxptp_provider.py` | linuxptp integration |
| `simulation/protocol_runtime.py` | Host service binding composition |
| `simulation/isobus_gateway.py` | ISOBUS/J1939 gateway |
