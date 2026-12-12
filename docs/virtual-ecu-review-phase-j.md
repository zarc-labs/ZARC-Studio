# Phase J — Virtual ECU and Software Integration Review

**Date:** 2026-12-12
**Branch:** `phase-j/virtual-ecu-20261212`
**Scope:** Runtime bridge, provider system and campaign binding vs directive Phase 16 (SIM-001 through SIM-039)

---

## 1. Executive Summary

ZARC Studio has a functioning, Linux-only runtime bridge (`runtime/bridge.mjs` + `runtime/bridge.py`) that supervises twelve fixed execution profiles across native host, emulated firmware and recorded replay origins. The bridge is process-level supervision for trusted local tools — not a security sandbox, not a product acceptance framework, and not an interactive ECU workstation.

**Key findings:**

- **12 profiles** are implemented: 5 native host, 3 firmware (Renode, QEMU-Zephyr, QEMU-vectors), 2 grant-campaign (ARM QEMU grant, synchronized lockstep), 1 recorded replay, and 1 native service.
- **Lifecycle control** is single-use and batch-oriented: CONFIGURED → RUNNING → terminal (COMPLETED / FAILED / TIMED_OUT / CANCELLED). No interactive step, pause, or live stimulus is exposed through the bridge.
- **Provider inventory** from the upstream ZARC repository includes Renode 1.17.1, QEMU (ARM Cortex-M3, RISC-V32), SIL Kit 5.0.8 coordinated participants, and a functional logical model.
- **Campaign binding** is strong: source commits (40-hex), tool SHA-256 digests (64-hex), Zephyr pin, SDK version, emulator binary identity, and retained artifact verification are all enforced.
- **Major gaps** remain vs directive Phase 16: no interactive lifecycle (pause/resume/step), no FMI/FMU, no co-simulation orchestration, no checkpointing, no distributed simulation interface, and no physical-to-virtual correlation.

---

## 2. Runtime Bridge Assessment

### 2.1 Architecture

The bridge is a two-layer system:

| Layer | File | Role |
|---|---|---|
| JavaScript supervisor | `runtime/bridge.mjs` | Spawns Python worker, verifies retained digests, publishes session results via `RuntimeSession` class |
| Python worker | `runtime/bridge.py` | Linux-only process-group supervisor; discovers tools, checks out source, builds, executes, and verifies evidence |

The JavaScript layer imports `createProvider` from `core/contracts.mjs` and maps each upstream provider into the Studio provider shape with explicit `unsupported` reasons. The `RuntimeSession` class is single-use, emits state transitions (CONFIGURED → RUNNING → terminal), supports `subscribe`/`unsubscribe` and `cancel`, and returns cloned observation snapshots.

### 2.2 Security Posture

- **Trusted-host-only:** No renderer-controlled paths or argv are accepted. All paths must be absolute. All tool executables are SHA-256-pinned.
- **Namespace containment:** Firmware profiles require working bubblewrap PID + network namespace. The network namespace prevents external network access after provisioning.
- **Bounded streams:** 8 MB output limit, 1–1800 s timeout, process-group supervision with SIGTERM → SIGKILL escalation.
- **Post-execution verification:** The JS bridge independently verifies `provider.json` digest, `session.json` consistency, and (for grant/lockstep profiles) every retained artifact SHA-256.

### 2.3 Session Lifecycle

```
CONFIGURED → RUNNING → COMPLETED | FAILED | TIMED_OUT | CANCELLED
```

- Single-use: a session cannot be restarted.
- Cancellation is a request, not a terminal verdict.
- Only verified terminal results are published; incomplete output is not successful evidence.
- All profiles retain `acceptance: "NOT RUN"`.

### 2.4 Profile Inventory (Bridge)

| Profile | Origin | Execution Mode | Key Requirements |
|---|---|---|---|
| `native-service` | fresh-native-core-scenario | native-host | cc |
| `native-core-scenario` | fresh-native-core-scenario | native-host | cc; batch value 0–100 |
| `native-core` | fresh-native-core-test | native-host | cmake, ctest, cc, c++ |
| `host-guests` | fresh-native-host-guest-test | native-host | cmake, ctest, cc, c++ |
| `host-guest-pair` | fresh-native-host-guest-scenario | native-host | cc, c++ |
| `host-vehicle` | fresh-compiled-reference-fixture | native-host | cc |
| `host-socket` | fresh-compiled-reference-fixture | native-host | cc |
| `qemu-vectors` | fresh-native-target-vector-test | emulated | cc, clang, ld.lld, qemu-system-arm, qemu-system-riscv32 |
| `renode-native` | fresh-native-firmware-fixture | emulated | bwrap, west, renode, renode-test |
| `qemu-zephyr-native` | fresh-native-firmware-fixture | emulated | bwrap, west |
| `runtime-qemu-grant` | fresh-native-qemu-grant-campaign | emulated | bwrap, west, cmake, cc, c++ |
| `runtime-lockstep` | fresh-native-synchronized-campaign | emulated | bwrap, west, cmake, cc, c++, renode-test, ip |
| `renode-capture` | recorded-replay | recorded | (none; capture + pins required) |

---

## 3. Provider Inventory (Upstream ZARC)

### 3.1 Provider Session Facade

The upstream `ProviderSession` (`src/engineering/simulation/provider_session.py`) supports four modes:

| Mode | Clock | Step | Stimulus | Batch | Fidelity |
|---|---|---|---|---|---|
| `functional` | LOGICAL_TICK | yes | yes | no | Functional model (GPIO, ADC, DAC, PWM, timer) |
| `recorded` | LOGICAL_SEQUENCE | yes | no | no | Recorded four-role vehicle UART replay |
| `renode-native` | PROVIDER_NATIVE | no | no | yes | Native firmware fixture (Renode 1.17.1) |
| `qemu-native` | PROVIDER_NATIVE | no | no | yes | Native firmware logical fixture (QEMU ARM/RV32) |

### 3.2 Provider Coordinator (Extended)

The `ProviderCoordinator` adds three more modes on top of the base four:

| Mode | Clock | Key Capability |
|---|---|---|
| `combined-native` | COORDINATED_GRANT_NS | Renode CAN + SIL Kit coordinated grants + QEMU guest app |
| `qemu-live` | PROVIDER_NATIVE | QMP control, paused virtual RAM sampling |
| `renode-case-native` | PROVIDER_NATIVE | Pinned GPIO/ADC case oracle with native stimulus |

### 3.3 Provider Implementations

| Provider | Implementation | Scope |
|---|---|---|
| **Renode 1.17.1** | `provider.py` (RenodeArtifactProvider), `provider_session.py` | Four-role vehicle fixture, UART capture parse, logical replay comparison |
| **QEMU ARM/RV32** | `qemu_provider.py` | Pinned Zephyr v4.2.0 firmware build + QEMU execution, ELF and UART digest verification |
| **SIL Kit 5.0.8** | via `runtime-lockstep` profile | Coordinated simulation-time grants between two participants via local registry |
| **Functional model** | `virtual_lab.FunctionalVehicleLab` | Logical ECU tick model with schedule/stimulus |
| **Recorded replay** | `replay_session.RecordedVehicleSession` | Validated four-node UART capture with independent digest verification |
| **Live QEMU (QMP)** | `coordinated_ecu.LiveSession` | Owner-private QMP socket, pause/resume/RAM sample |
| **Renode case** | `coordinated_ecu.RenodeCaseSession` | Pinned GPIO/ADC case with optional native stimulus |
| **Combined native** | `combined_native_campaign.CombinedSession` | Cross-provider scalar grant exchange |

### 3.4 Fixture Files (Studio runtime/fixtures/)

| File | Purpose |
|---|---|
| `native_service.c` | Host scenario: actual guest_lifecycle.c + someip_service.c, three-frame lifecycle with service expiry and restart |
| `native_core_scenario.c` | Portable core: compose, start, admit, repeat, queue, fault, stop |
| `native_guest_pair.cpp` | Two actual host subprocesses via QemuGuest adapter, independent restart and shutdown |
| `native_qemu_pair.cpp` | Two actual ARM QEMU guests, logical grant protocol, fixed value observation |

---

## 4. Campaign Binding Assessment

### 4.1 Source Identity

- **Source commit:** 40-hex SHA-1, verified before and after every execution via `checkout(runner, root, pin)`.
- **Studio revision:** independently verified and retained in every session result.
- **Zephyr pin:** `413b789deb391d3a37d06b463288a5fe765ee57e` (v4.2.0), verified by commit and tag.
- **SDK version:** `0.17.2` string-checked from `sdk_version` file.

### 4.2 Tool Identity

- Every emulator executable is SHA-256-pinned (`--binary-sha256`, `--arm`, `--riscv`, grant config `arm_sha256`, etc.).
- Compiler identity (SHA-256 + version string) is retained for native host profiles.
- Renode version string is regex-checked for `1.17.1`.
- Post-execution re-verification: tool digests are re-checked after execution to detect mid-run substitution.

### 4.3 Artifact Verification

- **Retained artifacts:** `provider.json`, `session.json`, native stdout JSONL, ELF binaries, UART captures, CTest XML, build logs.
- **Digest chains:** Every retained artifact has a SHA-256 that is independently re-computed by the JS bridge verifier.
- **Lockstep profile:** Verifies exact artifact inventory (build paths, native app per board, grant/combined evidence), each with SHA-256.
- **ARM grant profile:** Verifies frames, guest lifecycle, firmware, upstream test binary, pair executable, and both retained logs.

### 4.4 Configuration Binding

- Grant profiles use a host-owned `--grant-config` JSON with exact field sets (no extra fields admitted).
- All paths must be absolute and resolved; output must be new and outside both source checkouts.
- The `ProviderCoordinator` uses a schema'd configuration envelope (`zarc.studio-provider-config/1`) with explicit mode, configuration, and required-capability negotiation.

---

## 5. Gap Analysis vs Directive Phase 16

### 5.1 Partially Addressed

| Directive Item | Status | Evidence |
|---|---|---|
| SIM-001 — Provider interfaces | **Partial** | `ProviderSession`, `ProviderCoordinator`, `createProvider` contract exist; no formal IDL |
| SIM-002 — Native host simulation | **Partial** | 7 native host profiles compile and run actual C/C++ against upstream sources |
| SIM-003 — Virtual ECU lifecycle | **Partial** | Batch lifecycle only (CONFIGURED → RUNNING → terminal); no interactive start/stop/step |
| SIM-004 — Renode integration | **Partial** | Renode 1.17.1 native firmware and recorded replay; no interactive Renode control |
| SIM-005 — QEMU integration | **Partial** | QEMU ARM/RV32 firmware, vectors, grant and live QMP; single fixture only |
| SIM-012 — SIL workflows | **Partial** | SIL Kit 5.0.8 coordinated grants in lockstep profile; not full SIL workflow |
| SIM-017 — Deterministic execution | **Partial** | Logical determinism asserted; physical timing explicitly NOT asserted |
| SIM-018 — Start, pause, stop | **Partial** | Start/stop for functional; pause/resume only via QMP for qemu-live; batch profiles lack interactive control |
| SIM-021 — Simulation replay | **Partial** | Logical replay verified for functional, recorded, Renode, QEMU, combined; exact timing NOT asserted |
| SIM-035 — Result recording | **Partial** | Extensive retained evidence (JSON, JSONL, UART, ELF, XML); no formal recording schema |
| SIM-036 — Simulation comparison | **Partial** | `compare_replays`, `verify_native_replay`, `verify_logical_replay` exist |
| SIM-039 — Headless execution | **Partial** | All execution is headless; no GUI dependency |

### 5.2 Not Addressed

| Directive Item | Gap |
|---|---|
| SIM-006 — Virtual vehicle networks | No network simulation beyond fixed four-role fixture |
| SIM-007 — Virtual sensors | No sensor model beyond logical button/duty |
| SIM-008 — Virtual actuators | No actuator model beyond commanded PWM |
| SIM-009 — Virtual gateways | No gateway model beyond logical message routing |
| SIM-010 — Environmental model interfaces | No environmental model |
| SIM-011 — Model-in-the-loop | No MIL workflow |
| SIM-013 — Processor-in-the-loop | No PIL workflow |
| SIM-014 — Hardware-in-the-loop | No HIL provider interface |
| SIM-015 — Multi-ECU simulation | Limited to fixed two-guest and four-role scenarios |
| SIM-016 — Co-simulation orchestration | SIL Kit grants only; no FMI/FMU or generic co-sim |
| SIM-019 — Step execution | Functional mode only; native batch has no step |
| SIM-020 — Checkpointing | No checkpoint/restore |
| SIM-022 — Scenario management | No scenario management beyond fixed variants |
| SIM-023 — Parameter sweeps | Only native-core-scenario has a bounded value parameter |
| SIM-024 — Reproducible randomized scenarios | No randomization framework |
| SIM-025 — Bounded fault simulation | Fault injection only in native core (zarc_fault) |
| SIM-026 — Simulation-time sync | SIL Kit grant-based only; no general simulation-time sync |
| SIM-027 — FMI/FMU | Not implemented |
| SIM-028–031 — OpenDRIVE/SCENARIO/OSI/XIL | Not implemented |
| SIM-032 — CARLA integration | Not implemented |
| SIM-033 — Simulation resource management | No resource management beyond session capacity (32 max) |
| SIM-034 — Distributed simulation | Not implemented |
| SIM-037 — Virtual-to-physical correlation | Explicitly out of scope; no correlation |
| SIM-038 — Model validity/fidelity documentation | Limitations are documented per-provider; no formal fidelity framework |

---

## 6. Implementation Priorities

### Priority 1 — Strengthen Existing Capabilities

1. **Interactive lifecycle for native batch providers.** The directive requires SIM-018 (start, pause, stop) and SIM-019 (step). The QMP-based pause/resume in `qemu-live` mode is a starting point; extending comparable control to Renode and QEMU batch sessions would close the largest lifecycle gap.

2. **Formal provider interface definition (SIM-001).** The current `ProviderSession` and `ProviderCoordinator` are Python-class contracts. A schema-defined interface (JSON Schema or equivalent) would make the provider boundary machine-checkable and would support SIM-034 (distributed simulation interfaces).

3. **Simulation-time synchronization (SIM-026).** The SIL Kit grant mechanism is a feasibility probe, not a general co-simulation clock. A bounded simulation-time synchronization protocol across Renode, QEMU and SIL Kit participants would address SIM-026 and SIM-016.

### Priority 2 — Close Medium-Scale Gaps

4. **Scenario management (SIM-022) and parameter sweeps (SIM-023).** The current variant mechanism (baseline/revised) is minimal. A scenario descriptor with parameter ranges and sweep orchestration would address two directive items.

5. **Checkpointing (SIM-020).** Native batch profiles produce fresh outputs per run. A checkpoint/restore mechanism for functional and recorded sessions would enable replay from intermediate state.

6. **Multi-ECU simulation (SIM-015).** The combined-native mode with Renode + SIL Kit + QEMU is the seed. Generalizing beyond the fixed scenario to operator-configurable multi-ECU topologies would address SIM-015 and SIM-016.

### Priority 3 — Longer-Term Extensions

7. **FMI/FMU interoperability (SIM-027).** No FMI integration exists. This is a significant new integration surface.

8. **Virtual sensor/actuator/gateway models (SIM-007, SIM-008, SIM-009).** Current providers model logical button/duty only. Physical-domain models are needed for sensor, actuator and gateway fidelity.

9. **Virtual-to-physical correlation (SIM-037).** Explicitly deferred; requires physical bench infrastructure.

---

## 7. Summary Assessment

The runtime bridge and provider system represent a **substantial but deliberately bounded** foundation for virtual ECU software execution. The twelve bridge profiles and seven upstream provider modes cover native host, emulated firmware (Renode, QEMU), coordinated grants (SIL Kit), recorded replay, and live QMP control. Campaign binding is rigorous: source commits, tool digests, SDK pins, and retained artifact verification form a strong provenance chain.

The system explicitly refuses interactive control, physical timing claims, and product acceptance — all appropriate constraints for development evidence. The directive Phase 16 items that are partially addressed (SIM-001 through SIM-005, SIM-017, SIM-018, SIM-021, SIM-035, SIM-036, SIM-039) have real implementations with verified evidence. The unaddressed items (SIM-006 through SIM-016 partially, SIM-019, SIM-020, SIM-022 through SIM-034, SIM-037, SIM-038) represent the next frontier of simulation studio development.

**Overall readiness:** Foundation is solid and verified. Interactive lifecycle, co-simulation orchestration, and formal interface definitions are the highest-priority next steps.
