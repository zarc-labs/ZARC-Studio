# Programme C track C08 — Virtual hardware and deployment (track report)

Branch `prog-c/c08-virtual-hardware`, base `592af34`. Worktree-only; nothing merged.

## Audit: plan targets (§5.8) → current state → implemented → remaining

| Plan target | State at base | C08 action | Remaining |
|---|---|---|---|
| Virtual board selection | No Studio-side declarative selection; only host-owned bridge launch arguments (`qemu_cortex_m3`, `qemu_riscv32`, Renode four-role) in `runtime/bridge.mjs`/`bridge.py` | Declarative closed vocabulary `VIRTUAL_BOARD_TARGETS` + `normalizeVirtualTarget` in `lab/virtual-hardware.mjs`, mirroring the fixed bridge profiles/boards (reuse, not competition) | Board-level execution stays with the provisioned ZARC provider campaigns (NOT RUN here) |
| Processor profiles | Only pinned ARM/RV32 emulator digests at bridge admission | `processorProfile` (isa/core/acceleration) per board target, validated and frozen | No CPU emulation or timing claims; acceleration stays `none` |
| Memory configuration | Absent | Bounded declarative `memory.ramKib`/`flashKib` planning configuration (logical planning limits, not hardware truths) | No emulator memory-model claim |
| Peripheral selection | Already complete: `normalizeHardwareConfig`, ports/connections, `normalizePeripheralInput`, peripheral ticks | Audited; unchanged | none |
| Operating-system configuration | Only the upstream Zephyr pin inside `bridge.py` | Declarative `operatingSystem` admission: only the upstream pinned Zephyr profile is admitted; the plan names, not duplicates, the pin source | Zephyr pin changes are ZARC-side (Programme B) integration items |
| Virtual firmware deployment | Bridge profiles execute firmware via upstream providers; no Studio-side plan record | `virtualFirmwareDeploymentPlan`: frozen plan bound to one fixed bridge profile with `trustedInputs` matching `runtime/bridge.mjs` admission; every execution field NOT RUN | Actual deployment/flash execution NOT RUN (no emulators) |
| Execution lifecycle | Complete: `RuntimeSession` CONFIGURED→RUNNING→terminal, single-use, cancellation | Audited; new `tests/runtime-bridge-admission.test.mjs` covers the trusted-host admission contract without emulators | Live interactive control remains refused by design |
| Status monitoring | Complete: observe/subscribe, protocol negotiation, availability/quality signals | Audited | none |
| Multi-ECU management | Partial: fixture role mappings and availability | Per-board virtual ECU role mapping (`ecus`) validated against the board vocabulary (Renode four-role: sensor/gateway/body/observer) | Project-level ECU graph stays in existing lab/domain ownership |

Reuse rule honoured: no competing execution implementation. `lab/virtual-hardware.mjs` adds declarative selection metadata only; execution is delegated to the upstream ZARC providers behind `runtime/bridge.py` (B06/B07 reuse seam). `runtime/README.md` documents the layer.

## Files changed

- `lab/virtual-hardware.mjs` — `VIRTUAL_TARGET_LIMITS`, `VIRTUAL_BOARD_TARGETS`, `normalizeVirtualTarget`, `virtualFirmwareDeploymentPlan` (declarative only; no new imports).
- `tools/hardware_compatibility.py` — added `--check` mode (one-line verdict; default report output unchanged).
- `tools/paired_native.py` — added `--check` readiness mode (exact-revision source preconditions; all campaign fields NOT RUN; `run` unchanged).
- `runtime/README.md` — documented the declarative virtual target selection layer.
- New tests: `tests/virtual-hardware-deployment.test.mjs`, `tests/runtime-bridge-admission.test.mjs`, `tests/test_hardware_compatibility_check.py`, `tests/test_paired_native_check.py`.
- `docs/architecture-boundaries.md` — regenerated via `python tools/architecture.py --generate` (final file step; also removes the known baseline staleness failure).

## Gate results (verbatim totals)

- `npm test` (exit 1): `ℹ tests 1186`, `ℹ suites 0`, `ℹ pass 1149`, `ℹ fail 2`, `ℹ cancelled 0`, `ℹ skipped 35`, `ℹ todo 0`. The 2 failures are exactly the known baseline set minus failure 1: `tests/ci-main-consolidation.test.mjs` and `tests/source-trace.test.mjs` (PR #631 territory). Baseline failure 1 (`tests/architecture.test.mjs` staleness) legitimately disappears after this branch's regeneration of `docs/architecture-boundaries.md`. One earlier `tests/agent06-xml-metadata.test.mjs` failure observed in a first full run under heavy concurrent load passed on isolated re-run (`pass 3, fail 0`) and did not recur in the final run.
- `python tools/architecture.py`: `14 layers, 365 classified files, 571 edges; publication consistent` (exit 0)
- `python tools/register.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0)
- `python tools/verify.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0)
- `python tools/source_quality.py`: exit 0; `tracked_paths: 839`, `path_findings: []`, `python_files: 55`, 9 pre-existing naming candidates (none from C08)
- `node tools/licence.mjs --check`: `1 dependencies admitted; docs/licences.md is current` (exit 0)
- Area gate `python tools/hardware_compatibility.py --check`: `hardware compatibility: OK candidates=12 qualified=0 execution=NOT RUN acceptance=NOT RUN` (exit 0)
- `python -B -m unittest discover -s tests -p "test_hardware_compatibility*.py"`: `Ran 5 tests` — OK
- `python -B -m unittest discover -s tests -p "test_paired_native*.py"`: `Ran 4 tests` — OK
- `python -B -m unittest discover -s tests -p "test_runtime_bridge.py"`: `Ran 18 tests` — OK (skipped=12, Linux/native-provider gated)
- `node --test tests/architecture.test.mjs`: `pass 15, fail 0` (baseline staleness failure 1 legitimately disappears after regeneration)

## Honest gaps / NOT RUN

- No emulators installed: Renode (`renode`/`renode-test`), QEMU (`qemu-system-arm`, `qemu-system-riscv32`, `qemu-system-aarch64`), SIL Kit, Zephyr SDK/west are absent. All emulator-dependent checks are NOT RUN; fixture-based parser/contract/unit tests are the honest runnable scope.
- `tools/paired_native.py` full native campaign NOT RUN: the local ZARC checkout is at `8101c5bd...`, not the pinned `353d903663424fcceaa754cdfd54f242d41afa13`, and the bridge requires a Linux host with provisioned toolchains. The new `--check` mode was verified against a fixture Git repository (unit tests) and correctly refused the pinned revision against the local checkout (`Exact ZARC revision required`, exit 1); against the checkout's actual HEAD it reported `preconditions: OK` with every campaign field NOT RUN.
- Physical adapter compatibility: never claimed. No product acceptance claimed anywhere.
- One full-suite `agent06-xml-metadata.test.mjs` failure observed under heavy concurrent load; it passed on re-run in isolation (`pass 3, fail 0`) and is unrelated to C08 files.

## Integration items

1. No register edits were made (forbidden). No feature/requirement/test linkage from C08 requires a register update; if the owner wishes to link the four new test files to any requirement (e.g. STU-ARC-001, STU-SDV-002), that is a central register action.
2. ZARC-side (Programme B): `VIRTUAL_BOARD_TARGETS` mirrors the fixed bridge profiles `qemu-zephyr-native` (boards `qemu_cortex_m3`, `qemu_riscv32`) and `renode-native`, and the upstream Zephyr pin referenced by `bridge.py`. If B06/B07 tracks change admitted profiles, boards or the Zephyr pin, synchronize `lab/virtual-hardware.mjs` and `tests/runtime-bridge-admission.test.mjs`.
3. `docs/architecture-boundaries.md` was regenerated deterministically from manifest + tree; safe even if PR #631 merges first.