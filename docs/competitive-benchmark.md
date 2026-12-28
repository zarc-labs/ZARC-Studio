# Competitive benchmark

Published by `tools/benchmark.py` from `requirements/benchmark.json`. Every capability below is a paraphrased statement from a public source with an access date, and every Studio statement is about this repository. Nothing here is a hands-on evaluation, a measurement of a vendor product, or a ranking.

Evaluated: 3 of 26 families. Partial: 2. Not evaluated: 21. Unevaluated families contribute no claims and no conclusions.

## Product targets (BEN-030)

| Target | Target statement | Measure | Acceptance | Requirement | Status |
| --- | --- | --- | --- | --- | --- |
| T1 | Local-first by default | external network origins referenced by the served application | zero unauthorized external origins across all served engineering views, including the local workspace | STU-DATA-002 (DRAFT) | not measured |
| T2 | Disclosed data provenance | data-bearing views that state simulated, recorded or live | every data-bearing view carries the label | STU-UX-005 (DRAFT) | not measured |
| T3 | Admitted dependency set | third-party runtime dependencies admitted by the licence gate | no dependency outside docs/licences.md | STU-PERF-003 (DRAFT) | not measured |
| T4 | Keyboard-operable core workflows | core workflows operable without a pointing device | every core workflow documented as keyboard operable | STU-UX-002 (DRAFT) | not measured |
| T5 | Qualified frame rate | frames per second on a named host with a described workload | a recorded measurement exists before any 60 FPS claim is made | STU-PERF-001 (DRAFT) | not measured |
| T6 | Standalone demonstration | external services required to run the demonstration | zero external services beyond the local static server | STU-DOC-002 (DRAFT) | not measured |

Targets are goals, not results. A `measured` target states the check that produced the number, the revision it ran at and the GitHub Actions run that recorded it; a `not measured` target says what is missing. The benchmark does not fill a gap with an estimate.

### Target evidence and blockers

- T1: not measured — The scan that would state this is tests/standalone-external-origins.test.mjs, and it runs on the consolidated pilot only: Studio has no pull_request CI, and its browser legs are omitted (and disclosed in docs/governance/test-skip-disclosure-2026-12-19.json) on any host without Playwright, so a local green is not evidence of a served-page origin count. A value may be recorded only from a completed green run at a pinned revision, never from a local estimate.
- T2: not measured — tests/standalone-provenance.test.mjs pins the served markup against docs/standalone-provenance.json and tests/next-studio.test.mjs proves the chips are on screen, but the on-screen half is a browser leg. The count of labelled data-bearing views has to come from the same completed green pilot run that proves it, which is the honest record of this target; pilots before 2026-12-28 executed the leg and turned it red.
- T3: not measured — docs/licences.md and tests/licence-review.test.mjs admit the runtime dependency set, and tools/de-generated-surface-drift.mjs re-checks it, but the target number is the count a published run reports. Recording it needs a completed green run at a pinned revision rather than a count taken from a working tree.
- T4: not measured — Keyboard operability is asserted surface by surface in browser legs (tests/studio-shell-ux.test.mjs, tests/pre-region-focus.test.mjs, the journey leg of tests/next-studio.test.mjs). Those legs omit where Playwright is absent, and an omitted leg is never counted as a pass, so the target stays unmeasured until a completed green pilot enumerates the workflows it proved.
- T5: not measured — No host-qualified measurement exists. tests/stu-3d-006-adaptive-graphics.test.mjs drives the tier policy from synthetic timings, so it measures degradation and recovery behaviour, not frames per second on a named host with a described workload. Publishing a number here would be an estimate, which BEN-030 and the mandate forbid; a qualified run on a described host is the missing evidence.
- T6: not measured — tests/standalone-no-backend.test.mjs proves the standalone closure reaches no host-only layer, and tests/standalone-external-origins.test.mjs pins the served document to itself, but the target value is the count of external services a run needed. It becomes recordable from a completed green pilot at a pinned revision, not from the absence of a complaint locally.

## Families

| Family | Tool | Vendor | State | Sources | Sourced claims |
| --- | --- | --- | --- | --- | --- |
| BEN-001 | Vector CANoe | Vector Informatik | EVALUATED | 1 | 4 |
| BEN-002 | Vector CANalyzer | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-003 | Vector CANape | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-004 | Vector vTESTstudio | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-005 | ETAS INCA | ETAS | EVALUATED | 1 | 1 |
| BEN-006 | ETAS ISOLAR | ETAS | NOT_EVALUATED | 0 | 0 |
| BEN-007 | dSPACE ControlDesk | dSPACE | NOT_EVALUATED | 0 | 0 |
| BEN-008 | dSPACE AutomationDesk | dSPACE | NOT_EVALUATED | 0 | 0 |
| BEN-009 | dSPACE VEOS and ConfigurationDesk | dSPACE | PARTIAL | 1 | 2 |
| BEN-010 | MATLAB, Simulink and Stateflow | MathWorks | PARTIAL | 2 | 2 |
| BEN-011 | Elektrobit engineering tools | Elektrobit | NOT_EVALUATED | 0 | 0 |
| BEN-012 | PREEvision | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-013 | Siemens Polarion and Capital | Siemens | NOT_EVALUATED | 0 | 0 |
| BEN-014 | IBM DOORS and Engineering Lifecycle Management | IBM | NOT_EVALUATED | 0 | 0 |
| BEN-015 | Ansys medini analyze and SCADE | Ansys | NOT_EVALUATED | 0 | 0 |
| BEN-016 | Lauterbach TRACE32 | Lauterbach | NOT_EVALUATED | 0 | 0 |
| BEN-017 | SEGGER Ozone and SystemView | SEGGER | NOT_EVALUATED | 0 | 0 |
| BEN-018 | TASKING and Green Hills development environments | TASKING, Green Hills Software | NOT_EVALUATED | 0 | 0 |
| BEN-019 | Synopsys virtual prototyping tools | Synopsys | NOT_EVALUATED | 0 | 0 |
| BEN-020 | VS Code and Eclipse Theia | Microsoft, Eclipse Foundation | NOT_EVALUATED | 0 | 0 |
| BEN-021 | Renode and QEMU | Antmicro, QEMU project | EVALUATED | 2 | 5 |
| BEN-022 | Eclipse SDV projects | Eclipse Foundation | NOT_EVALUATED | 0 | 0 |
| BEN-023 | AUTOSAR Classic and Adaptive ecosystems | AUTOSAR | NOT_EVALUATED | 0 | 0 |
| BEN-024 | COVESA and SOAFEE ecosystems | COVESA, SOAFEE | NOT_EVALUATED | 0 | 0 |
| BEN-025 | Regional engineering platforms | multiple | NOT_EVALUATED | 0 | 0 |
| BEN-026 | Emerging global SDV engineering requirements | multiple | NOT_EVALUATED | 0 | 0 |

## Reviewed entries

### BEN-001 Vector CANoe (EVALUATED)

Vector Informatik, SIL/HIL development and test tool.

- Describes one tool for development, simulation, analysis and test of components, subsystems, ECUs and distributed networks. [1]
- States that the same product covers software-in-the-loop in virtual execution environments and hardware-in-the-loop on prototype or target hardware. [1]
- Lists analysis, simulation, stimulation, testing and diagnostics as application areas. [1]
- States virtual execution environments for Windows and Linux on computers, virtual machines or Docker containers in the cloud. [1]

Sources:

1. [CANoe product page](https://www.vector.com/int/en/products/products-a-z/software/canoe/), accessed 2026-12-11.

Studio position:

- At Studio revision `aff8daf8652298caa0271f9a66b581d011c6981a`, the synthetic lab includes deterministic scenarios, logical ECU/peripheral and network models, recording and replay; offline measurement and diagnostics views and bounded native runtime profiles are implemented (`lab/simulation-engine.mjs`, `lab/network-observations.mjs`, `lab/measurement.mjs`, `diagnostics/README.md`, `runtime/README.md`).
- The trusted host runs fixed upstream native and emulated scenarios; it is not a general-purpose SIL/HIL test platform. Arbitrary interactive native stimuli, physical bus interfaces, hardware coupling, independent protocol conformance and qualified end-to-end automation remain unverified.
- Scenario and retained evidence management are scoped candidate implementations; no vendor feature parity, throughput or comparative measurement is asserted.

Note: Reviewed from the public product page only; no licence, price, qualification or measurement was obtained. Vendor claims and access dates are retained from the historical benchmark; only the Studio-side assessment was refreshed by repository inspection. No new vendor execution or source re-review is claimed.

### BEN-005 ETAS INCA (EVALUATED)

ETAS, measurement and calibration.

- ETAS describes an INCA workflow covering database management, measurement, calibration, evaluation of measurement files and dynamometer connection. [1]

Sources:

1. [ETAS INCA calibration training overview](https://www.etas.com/en/support-training/etas-academy/inca-calibration/), accessed 2026-12-12.

Studio position:

- Studio revision `c549beb10133ab68852dcc90bdb5ba9b5fe4f04e` provides bounded recording, signal analysis, comparison and JSON/CSV exchange (`lab/measurement.mjs`). This overlaps with offline measurement analysis, not an operating INCA calibration workflow.
- The reviewed paths do not demonstrate live ECU parameter calibration, a dynamometer connection or INCA interoperability.

Note: Scope is the publicly documented measurement and calibration workflow, not an assessment of all INCA options. No product execution, licence, cost or performance comparison.

### BEN-009 dSPACE VEOS and ConfigurationDesk (PARTIAL)

dSPACE, virtual validation.

- dSPACE describes VEOS as a PC-based platform for simulating models, virtual ECUs and network communication. [1]
- The product documentation describes FMI support and optional coupling with a dSPACE HIL simulator for mixed real and virtual ECU runs. [1]

Sources:

1. [dSPACE VEOS product documentation](https://www.dspace.com/en/ltd/home/products/sw/simulation_software/veos.cfm), accessed 2026-12-12.

Studio position:

- Studio revision `c549beb10133ab68852dcc90bdb5ba9b5fe4f04e` has a trusted-host bridge for revision-pinned native and emulator batches (`runtime/README.md`). The bridge does not provide renderer control or physical-device access.
- Studio lists FMI/FMU for evaluation, not admitted support, in `docs/interoperability.md`; this review did not establish general model integration, hybrid HIL or VEOS compatibility.

Pending: ConfigurationDesk was not reviewed.

Note: VEOS-only source review. No installation, product execution, licence, cost or comparative measurement.

### BEN-010 MATLAB, Simulink and Stateflow (PARTIAL)

MathWorks, model-based design.

- MathWorks describes Simulink as a graphical block-diagram environment with libraries and numerical solvers for multidomain modeling. [1]
- The automotive examples include model-based simulation and migration to service-oriented architecture. [2]

Sources:

1. [MathWorks Simulink documentation](https://www.mathworks.com/help/simulink/index.html), accessed 2026-12-12.
2. [MathWorks automotive application examples](https://www.mathworks.com/help/simulink/automotive-applications.html), accessed 2026-12-12.

Studio position:

- Studio revision `c549beb10133ab68852dcc90bdb5ba9b5fe4f04e` documents fixed-step educational and selectable bounded SI motion candidates (`docs/simulation.md`). These are scoped reference models rather than a general multidomain graphical modeling environment.

Pending: MATLAB and Stateflow were not separately reviewed.

Note: Simulink documentation only. No installation, product execution, licence, cost or comparative measurement.

### BEN-021 Renode and QEMU (EVALUATED)

Antmicro, QEMU project, open-source emulation.

- Describes QEMU as a generic, open source machine emulator and virtualizer. [1]
- States that system emulation provides a virtual model of an entire machine, including CPU, memory and emulated devices, to run a guest operating system. [1]
- States that user-mode emulation launches processes compiled for one CPU on another CPU. [1]
- Lists standalone utilities, including a disk image utility, alongside the emulators. [1]
- Renode documents Robot Framework integration for automated tests, including noninteractive runs in CI. [2]

Sources:

1. [About QEMU](https://www.qemu.org/docs/master/about/), accessed 2026-12-11.
2. [Renode testing documentation](https://renode.readthedocs.io/en/latest/introduction/testing.html), accessed 2026-12-12.

Studio position:

- Studio at `aff8daf8652298caa0271f9a66b581d011c6981a` integrates pinned upstream QEMU vectors, fixed Zephyr-QEMU and Renode firmware profiles, recorded capture import and the synchronized runtime campaign (`runtime/README.md`, `runtime/grant-campaign.md`, `runtime/bridge.py`). The browser model remains separately labelled synthetic.
- Studio orchestrates fixed provider workloads rather than implementing a general machine emulator; arbitrary guest configuration, synchronized interactive control and physical equivalence are outside the demonstrated scope. Exact-revision provider evidence and independent qualification are still required.

Note: Historical QEMU source and Studio-side assessment retained; Renode public testing documentation was reviewed on the recorded access date. This is coverage of both named tools at documentation level only; no new execution, licence review or comparative measurement.

## Method and limits

- A family is reviewed only from public product documentation; no vendor product was installed, licensed, measured or benchmarked by execution.
- A claim appears only when the cited page states it; marketing adjectives are not repeated as findings.
- An unevaluated family is not a conclusion that the tool lacks the capability.
- BEN-027 (feature-by-feature matrix), BEN-028 (open-source alternatives) and BEN-029 (licensing and integration restrictions) stay open until enough families are reviewed to support them.
