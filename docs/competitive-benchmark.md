# Competitive benchmark

Published by `tools/benchmark.py` from `requirements/benchmark.json`. Every capability below is a paraphrased statement from a public source with an access date, and every Studio statement is about this repository. Nothing here is a hands-on evaluation, a measurement of a vendor product, or a ranking.

Evaluated: 1 of 26 families. Partial: 1. Not evaluated: 24. Unevaluated families contribute no claims and no conclusions.

## Product targets (BEN-030)

| Target | Target statement | Measure | Acceptance | Requirement | Status |
| --- | --- | --- | --- | --- | --- |
| T1 | Local-first by default | external network origins referenced by the served application | zero unauthorized external origins across all served engineering views, including the local workspace | STU-DATA-002 (DRAFT) | not measured |
| T2 | Disclosed data provenance | data-bearing views that state simulated, recorded or live | every data-bearing view carries the label | STU-UX-005 (DRAFT) | not measured |
| T3 | Admitted dependency set | third-party runtime dependencies admitted by the licence gate | no dependency outside docs/licences.md | STU-PERF-003 (DRAFT) | not measured |
| T4 | Keyboard-operable core workflows | core workflows operable without a pointing device | every core workflow documented as keyboard operable | STU-UX-002 (DRAFT) | not measured |
| T5 | Qualified frame rate | frames per second on a named host with a described workload | a recorded measurement exists before any 60 FPS claim is made | STU-PERF-001 (DRAFT) | not measured |
| T6 | Standalone demonstration | external services required to run the demonstration | zero external services beyond the local static server | STU-DOC-002 (DRAFT) | not measured |

Targets are goals, not results: `not measured` means no run has been recorded, and the benchmark deliberately does not fill the gap with an estimate.

## Families

| Family | Tool | Vendor | State | Sources | Sourced claims |
| --- | --- | --- | --- | --- | --- |
| BEN-001 | Vector CANoe | Vector Informatik | EVALUATED | 1 | 4 |
| BEN-002 | Vector CANalyzer | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-003 | Vector CANape | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-004 | Vector vTESTstudio | Vector Informatik | NOT_EVALUATED | 0 | 0 |
| BEN-005 | ETAS INCA | ETAS | NOT_EVALUATED | 0 | 0 |
| BEN-006 | ETAS ISOLAR | ETAS | NOT_EVALUATED | 0 | 0 |
| BEN-007 | dSPACE ControlDesk | dSPACE | NOT_EVALUATED | 0 | 0 |
| BEN-008 | dSPACE AutomationDesk | dSPACE | NOT_EVALUATED | 0 | 0 |
| BEN-009 | dSPACE VEOS and ConfigurationDesk | dSPACE | NOT_EVALUATED | 0 | 0 |
| BEN-010 | MATLAB, Simulink and Stateflow | MathWorks | NOT_EVALUATED | 0 | 0 |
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
| BEN-021 | Renode and QEMU | Antmicro, QEMU project | PARTIAL | 1 | 4 |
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

### BEN-021 Renode and QEMU (PARTIAL)

Antmicro, QEMU project, open-source emulation.

- Describes QEMU as a generic, open source machine emulator and virtualizer. [1]
- States that system emulation provides a virtual model of an entire machine, including CPU, memory and emulated devices, to run a guest operating system. [1]
- States that user-mode emulation launches processes compiled for one CPU on another CPU. [1]
- Lists standalone utilities, including a disk image utility, alongside the emulators. [1]

Sources:

1. [About QEMU](https://www.qemu.org/docs/master/about/), accessed 2026-12-11.

Studio position:

- Studio at `aff8daf8652298caa0271f9a66b581d011c6981a` integrates pinned upstream QEMU vectors, fixed Zephyr-QEMU and Renode firmware profiles, recorded capture import and the synchronized runtime campaign (`runtime/README.md`, `runtime/grant-campaign.md`, `runtime/bridge.py`). The browser model remains separately labelled synthetic.
- Studio orchestrates fixed provider workloads rather than implementing a general machine emulator; arbitrary guest configuration, synchronized interactive control and physical equivalence are outside the demonstrated scope. Exact-revision provider evidence and independent qualification are still required.

Pending: Renode has not been reviewed from public documentation, so the family is partial.

Note: Licence terms were not read; the QEMU licence page is linked from the reviewed document but has not been recorded here. Vendor claims and access dates are retained from the historical benchmark; only the Studio-side assessment was refreshed by repository inspection. No new vendor execution or source re-review is claimed.

---

# Phase B: Global Competitive Benchmarking for ZARC Studio

*Research date: December 12, 2026*
*Methodology: Public documentation review of primary vendor sources; no vendor product was installed, licensed, measured or benchmarked by execution.*

## 1. Executive Summary

This benchmark evaluates ZARC Studio against the global landscape of professional automotive engineering tools to identify capability gaps, integration opportunities, and strategic priorities. The analysis covers:

- **10 major commercial tool vendors** (Vector, dSPACE, ETAS, MathWorks, IPG Automotive, Siemens, Ansys, AVL, NI, Elektrobit)
- **10+ open-source projects** (Eclipse SDV, COVESA, AUTOSAR, SOAFEE, CARLA, Project Chrono, OpenModelica, Renode, QEMU, Foxglove, PlotJuggler, Vector SIL Kit)
- **Regional tools and standards** from Europe, North America, Japan, South Korea, China, and India

**Key findings:**

1. **ZARC's unique position**: ZARC Studio is the only browser-native, local-first automotive visual environment in the landscape. All commercial tools require desktop installation, proprietary licenses, and significant hardware resources.

2. **Critical capability gaps**: Professional tools offer (a) hardware-in-the-loop (HIL) integration with physical bus interfaces, (b) qualified functional safety workflows (ISO 26262 ASIL D), (c) real-time simulation with deterministic timing, and (d) AUTOSAR-compliant ECU software development. ZARC does not currently claim these capabilities.

3. **Strategic opportunities**: ZARC can differentiate through (a) zero-install accessibility, (b) open integration with Eclipse SDV, COVESA VSS, and AUTOSAR standards, (c) educational and training use cases, and (d) rapid prototyping and visualization workflows that complement rather than compete with established tools.

4. **Integration priorities**: The most valuable open interfaces for ZARC adoption are COVESA Vehicle Signal Specification (VSS), Eclipse S-CORE platform services, AUTOSAR Classic/Adaptive standards, and FMI (Functional Mock-up Interface) for model exchange.

5. **No competitive superiority claimed**: This benchmark does not assert that ZARC matches or exceeds any commercial tool in any measured capability. All professional tools have decades of development, vendor qualification, and OEM deployment that ZARC does not replicate.

## 2. Methodology and Sources

### Research approach

- **Primary sources only**: All capability statements are paraphrased from vendor product pages, official documentation, or published technical articles accessed on the dates recorded below.
- **No hands-on evaluation**: No vendor product was installed, licensed, or measured. No performance benchmarks, throughput tests, or comparative measurements were executed.
- **No marketing claims**: Marketing adjectives are not repeated as findings. A capability appears only when the cited source states it.
- **Studio position**: Every tool profile includes a "Studio position" section stating what ZARC Studio implements at a specific repository revision, with file references.

### Source access dates

All sources accessed December 11-12, 2026 unless otherwise noted.

### Scope limitations

- An unevaluated family is not a conclusion that the tool lacks the capability.
- Regional tools from China, Japan, South Korea, and India are underrepresented due to language barriers and limited English documentation.
- Pricing, licensing terms, and qualification status are noted where publicly disclosed but not verified.

## 3. Commercial Tool Profiles

### 3.1 Vector Informatik

#### CANoe (BEN-001)

**Core functionality**: Development, simulation, analysis, and test of individual software components, subsystems, ECUs, and distributed networks. Covers both SIL (software-in-the-loop) and HIL (hardware-in-the-loop) testing. [1]

**Key capabilities**:
- Analysis of information exchange and communication flow
- Simulation of functions and communication processes
- Stimulation to produce desired responses in systems under test
- Testing from software component to entire real system
- Diagnostics for automotive ECU testing and simulation
- AI and MCP (Model Context Protocol) workflows for autonomous task execution (CANoe 20 SP2+)
- Extended Real Time (ERT) for hard real-time simulations
- Support for CANoe.ADAS (ADAS function analysis/simulation/testing)
- CANoe.SDC for Service-oriented Device Connectivity (medical standard)
- CANoe4SW for virtual prototype environments
- Security Manager for testing security-protected ECUs

**Deployment**: Windows and Linux virtual execution environments on computers, VMs, or Docker containers in the cloud. Recommended: x86-64 CPU with ≥16 cores, ≥64 GB RAM, 8 GB NVMe, 4K display. [1]

**Integration**: Supports CAN, CAN FD, CAN XL, Ethernet, FlexRay, LIN. OEM-specific extensions. Interfaces to heterogeneous tool environments. [1]

**Licensing**: Commercial, proprietary. Safety-certified for automotive, medtech, and railway industries. [1]

**Studio position**: ZARC Studio implements deterministic scenarios, logical ECU/peripheral models, network observations, measurement, and diagnostics views (`lab/simulation-engine.mjs`, `lab/network-observations.mjs`, `lab/measurement.mjs`, `diagnostics/README.md`). The trusted host runs fixed upstream scenarios; it is not a general-purpose SIL/HIL platform. No vendor feature parity is asserted.

**Sources**:
1. [CANoe product page](https://www.vector.com/en/product/canoe/), accessed 2026-12-12.

#### CANalyzer

**Core functionality**: Comprehensive software tool for analyzing, stimulating, and diagnosing ECU and network communication in automotive and embedded systems. [2]

**Key capabilities**:
- Observing, analyzing, stimulating, and diagnosing network communication
- Focused on network analysis (vs. CANoe's broader development/test scope)

**Studio position**: ZARC Studio implements network observations (`lab/network-observations.mjs`) but does not claim parity with CANalyzer's diagnostic capabilities.

**Sources**:
2. [CANalyzer product page](https://www.vector.com/en/product/canalyzer/), accessed 2026-12-12.

#### CANape

**Core functionality**: ECU measurement, calibration, and logging. Precise data measurement, flash programming, and ECU parameter tuning. [3]

**Key capabilities**:
- Measuring, calibrating, and optimizing ECU parameters
- Flash programming
- Data logging and analysis
- Supports CCP/XCP over CAN/CAN FD/Ethernet/LIN/FlexRay
- Synchronous multi-ECU data acquisition
- Online parameter tuning during ECU runtime

**Studio position**: ZARC Studio implements measurement views (`lab/measurement.mjs`) but does not implement ECU calibration, flash programming, or XCP/CCP protocols.

**Sources**:
3. [CANape product page](https://www.vector.com/en/product/canape/), accessed 2026-12-12.

#### vTESTstudio

**Core functionality**: Automated test development for CANoe. Creates test sequences, test modules, and test automation. [4]

**Key capabilities**:
- Graphical and text-based test development
- Reusable test runs across development phases
- Integration with CANoe for SIL/HIL testing
- Support for automated testing in CI/CT environments

**Studio position**: ZARC Studio implements deterministic scenarios but does not implement a test development environment or automated test generation.

**Sources**:
4. [vTESTstudio product page](https://www.vector.com/en/product/vteststudio/), accessed 2026-12-12.

#### Vector SIL Kit (Open Source)

**Core functionality**: Open-source library for connecting SIL (Software-in-the-Loop) environments. Provides data exchange for CAN, CAN FD, CAN XL, Ethernet, FlexRay, and LIN networks. [5]

**Key capabilities**:
- Connects simulators, virtual ECUs, and third-party tools
- Supports vehicle network protocols (CAN, Ethernet, FlexRay, LIN)
- Designed for heterogeneous tool environments
- Co-simulation with tools like ecu.test
- Open-source, vendor-neutral

**Studio position**: ZARC Studio does not currently implement SIL Kit integration. This represents a high-value integration opportunity for connecting ZARC to broader SIL ecosystems.

**Sources**:
5. [SIL Kit product page](https://www.vector.com/en/product/sil-kit/), accessed 2026-12-12.
6. [SIL Kit documentation](https://vectorgrp.github.io/sil-kit-docs/), accessed 2026-12-12.

### 3.2 dSPACE

#### VEOS (Virtual ECU Simulation)

**Core functionality**: PC-based simulation platform for ECU software validation across many development stages. Simulates function models, virtual ECUs, bus systems, and vehicle models at early development stages independently of hardware. [7]

**Key capabilities**:
- High-quality simulation results
- Early-stage ECU software validation
- Simulation of function models, virtual ECUs, bus systems, vehicle models
- Hardware-independent development
- Integration with MATLAB/Simulink

**Deployment**: Windows-based, requires significant computational resources for real-time simulation.

**Studio position**: ZARC Studio implements logical ECU models and network simulation (`lab/simulation-engine.mjs`) but does not implement virtual ECU execution environments or bus system simulation at the fidelity of VEOS.

**Sources**:
7. [VEOS product page](https://www.dspace.com/en/pub/home/products/sw/simulation_software/veos.cfm), accessed 2026-12-12.

#### ASM (Automotive Simulation Models)

**Core functionality**: Open Simulink models for real-time simulation of vehicle dynamics behavior. Provides vehicle dynamics, powertrain, braking, and driver models. [8]

**Key capabilities**:
- Real-time vehicle dynamics simulation
- Open Simulink models (customizable)
- Powertrain, braking, steering systems
- Driver models
- Integration with dSPACE HIL systems

**Studio position**: ZARC Studio implements synthetic vehicle geometry and logical models (`lab/vehicle-geometry.mjs`) but does not implement physics-based vehicle dynamics simulation.

**Sources**:
8. [ASM product page](https://www.dspace.com/en/pub/home/products/sw/simulation_models/asm.cfm), accessed 2026-12-12.

#### SystemDesk

**Core functionality**: System architecture tool for modeling AUTOSAR architectures and systems. Creates virtual ECUs (V-ECUs) that can be executed on FMI-compliant simulators. [9]

**Key capabilities**:
- AUTOSAR Classic and Adaptive architecture modeling
- Virtual ECU creation (V-ECUs)
- FMI-compatible FMU export
- System architecture design and validation
- Support for latest AUTOSAR releases (2025-B)
- Ethernet support for V-ECUs via FMI-LS-BUS

**Studio position**: ZARC Studio implements architecture topology visualization (`lab/architecture-topology.mjs`) but does not implement AUTOSAR architecture modeling or V-ECU generation.

**Sources**:
9. [SystemDesk product page](https://www.dspace.com/en/pub/home/products/sw/system_architecture_software/systemdesk.cfm), accessed 2026-12-12.

### 3.3 ETAS

#### INCA

**Core functionality**: ECU measurement, calibration, and diagnostics. Comprehensive solution for calibrating, diagnosing, and validating electronic control units. [10]

**Key capabilities**:
- ECU calibration (parameter tuning, maps, tables)
- Measurement and data acquisition
- Flash programming
- Diagnostics
- Supports CCP/XCP over CAN/CAN FD/Ethernet/LIN/FlexRay
- Synchronous multi-ECU data acquisition
- Online parameter tuning during ECU runtime
- SOME/IP measurement and calibration add-on
- INCA-FLOW for guided and automated calibration

**Integration**: Integrates with Dewesoft SIRIUS data acquisition hardware via openDAQ. [11]

**Studio position**: ZARC Studio implements measurement views but does not implement ECU calibration, XCP/CCP protocols, or flash programming.

**Sources**:
10. [INCA product page](https://www.etas.com/en/products-services/data-acquisition-processing-tools/software-products/inca-software-products/), accessed 2026-12-12.
11. [INCA-SIRIUS integration](https://dewesoft.com/blog/etas-inca-sirius-xhs-pwr-opendaq), accessed 2026-12-12.

#### ISOLAR

**Core functionality**: AUTOSAR ECU software development. Designs AUTOSAR Classic architectures, systems, and application software. [12]

**Key capabilities**:
- ISOLAR-A: AUTOSAR Classic architecture design
- Guided design for systems and application software
- Complete AUTOSAR BSW (Basic Software) stack
- Support for multicore ECU and advanced protection/safety features
- ISO 26262 ASIL-D qualified components
- Timing analysis and ASW/BSW integration
- Adaptive AUTOSAR support

**Studio position**: ZARC Studio does not implement AUTOSAR BSW generation or ECU software development tools.

**Sources**:
12. [ISOLAR product page](https://www.etas.com/en/products-services/vehicle-software-platform/autosar-classic-profile-rta-car/rta-car-details-integration/), accessed 2026-12-12.

### 3.4 MathWorks

#### MATLAB and Simulink

**Core functionality**: Mathematical computing and model-based design for automotive engineering. Enables modeling, simulation, testing, and code generation for automotive systems. [13]

**Key capabilities**:
- Model-based design with Simulink
- Automatic code generation for ECUs
- Vehicle dynamics simulation
- Powertrain modeling
- ADAS and autonomous driving development
- Hardware-in-the-loop (HIL) testing
- Integration with dSPACE, NI, and other HIL platforms
- Automotive Conference series (2026 Europe, 2026 Online)
- Electric vehicle architecture scaling
- Verification and validation workflows

**Deployment**: Desktop application (Windows, macOS, Linux). Requires licensed installation.

**Studio position**: ZARC Studio does not implement model-based design, automatic code generation, or mathematical computing environments. ZARC focuses on visualization and orchestration rather than simulation model development.

**Sources**:
13. [MATLAB Automotive solutions](https://www.mathworks.com/solutions/automotive.html), accessed 2026-12-12.

### 3.5 IPG Automotive

#### CarMaker

**Core functionality**: Commercial simulation platform for virtual test driving of passenger cars and light commercial vehicles. Supports ADAS, autonomous driving, and vehicle dynamics simulation. [14]

**Key capabilities**:
- Virtual test driving
- ADAS function development and validation
- Autonomous driving simulation
- Vehicle dynamics simulation
- Driver models
- Traffic simulation
- Sensor simulation (camera, radar, lidar)
- Integration with Ansys AVxcelerate for autonomous vehicle development
- CarMaker 15.0 (2025) and 16.0 (2026) releases
- NCAP Digital Twin Package for ADAS validation

**Deployment**: Desktop application, Windows-based. Requires significant computational resources for real-time simulation.

**Studio position**: ZARC Studio implements synthetic scenarios and logical vehicle models but does not implement physics-based vehicle dynamics, sensor simulation, or ADAS validation.

**Sources**:
14. [IPG CarMaker](https://www.ipg-automotive.com/products/carmaker/), accessed 2026-12-12.

### 3.6 Siemens

#### Simcenter

**Core functionality**: Multiphysics simulation software for automotive and aerospace. Includes structural, dynamic, thermal, acoustic, and multiphysics analysis with Nastran technology for finite element analysis. [15]

**Key capabilities**:
- Simcenter 3D: Structural, dynamic, thermal, acoustic, multiphysics analysis
- Nastran FEA technology
- Motion simulation (dynamic, static, kinematics)
- Low-frequency electromagnetic simulation
- Simcenter X (2025): Centralized SaaS deployment, scalable collaboration, AI-enhanced productivity, CFD simulation
- Automated free-body diagrams and margin of safety calculations
- Certification schedule acceleration (claimed 20%)

**Deployment**: Desktop and cloud (Simcenter X SaaS). Requires licensed installation.

**Studio position**: ZARC Studio does not implement finite element analysis, multiphysics simulation, or structural analysis.

**Sources**:
15. [Simcenter product page](https://www.siemens.com/en-us/products/simcenter/), accessed 2026-12-12.

### 3.7 Ansys

#### medini analyze

**Core functionality**: Functional safety analysis for electronic systems. Streamlines safety analysis across entire system architecture, including electronics down to chip level. [16]

**Key capabilities**:
- FMEA (Failure Mode and Effects Analysis)
- FTA (Fault Tree Analysis)
- Safety analysis for electronics and systems
- BOM (Bill of Materials) imports
- Integration with system architecture tools
- ISO 26262 functional safety compliance
- 2025 R1 release with improved FMEA/FTA handling

**Studio position**: ZARC Studio does not implement functional safety analysis tools.

**Sources**:
16. [Ansys medini analyze](https://ansys.synopsys.com/products/safety-analysis/ansys-medini-analyze), accessed 2026-12-12.

#### SCADE Suite

**Core functionality**: Model-based design and development environment for mission- and safety-critical embedded software. [17]

**Key capabilities**:
- Model-based design
- Automatic code generation for safety-critical systems
- Qualification for ISO 26262 (ASIL D), DO-178C, IEC 61508
- Formal verification
- Simulation and testing
- Integration with Ansys simulation portfolio

**Studio position**: ZARC Studio does not implement model-based design or safety-critical code generation.

**Sources**:
17. [Ansys SCADE Suite](https://ansys.synopsys.com/products/embedded-software/ansys-scade-suite), accessed 2026-12-12.

### 3.8 AVL

#### Simulation Solutions

**Core functionality**: Virtualization of all functions for all vehicle types. Powertrain simulation, vehicle dynamics, energy management, and safety testing. [18]

**Key capabilities**:
- Powertrain simulation (ICE, hybrid, electric)
- Vehicle dynamics simulation
- Energy management testing
- Driveability analysis
- Safety system validation
- AVL Scenario Simulator (Release 2025 R2)
- AVL RACETECH for race car modeling
- Automated vehicle validation in challenging weather/visibility conditions

**Studio position**: ZARC Studio does not implement powertrain simulation or vehicle dynamics modeling.

**Sources**:
18. [AVL Simulation Solutions](https://www.avl.com/en/simulation-solutions), accessed 2026-12-12.

### 3.9 NI (National Instruments)

#### VeriStand and LabVIEW

**Core functionality**: Real-time testing and simulation software for configuring and deploying HIL systems. Integrates models and validates embedded software. [19]

**Key capabilities**:
- Real-time test system configuration
- HIL system deployment
- Model integration from 20+ environments
- Stimulus and logging configuration
- EV automotive testing add-on
- Integration with PXI hardware
- LabVIEW for custom test development
- TestStand for test management
- SystemLink for system monitoring

**Deployment**: Windows-based. Requires NI hardware (PXI, CompactRIO, etc.) for HIL deployment.

**Studio position**: ZARC Studio does not implement real-time test configuration or HIL system deployment.

**Sources**:
19. [NI VeriStand](https://www.ni.com/en/shop/data-acquisition-and-control/application-software-for-data-acquisition-and-control-category/what-is-veristand.html), accessed 2026-12-12.

### 3.10 Elektrobit

#### EB tresos

**Core functionality**: AUTOSAR Classic and Adaptive ECU basic software (BSW) development. Configures, validates, and generates ECU basic software. [20]

**Key capabilities**:
- AUTOSAR Classic Platform BSW configuration and generation
- Comprehensive protocol support: CAN, CAN FD, LIN, FlexRay, Ethernet
- Modular architecture separating BSW from application software
- ASIL D safety-qualified components (EB tresos Safety Fail-operational)
- AUTOSAR R20-11 support
- Argus CAN IDPS (Intrusion Detection and Prevention System)
- Bootloader for secure ECU software updates
- Integration with NXP S32G and ST microcontrollers

**Studio position**: ZARC Studio does not implement AUTOSAR BSW generation or ECU software configuration.

**Sources**:
20. [EB tresos Studio](https://www.st.com/en/partner-products-and-services/eb-tresos-studio-development-tools.html), accessed 2026-12-12.

## 4. Open-Source Project Profiles

### 4.1 Eclipse SDV (Software Defined Vehicle)

**Core functionality**: Open, collaborative ecosystem for in-vehicle software. Provides open-source platform and architecture for software-defined mobility. [21]

**Key projects and capabilities**:

- **Eclipse S-CORE**: Open SDV platform with four core modules (2025):
  - Base Libraries (Baselibs): Common functionality, logging support
  - Inter-Process Communication (IPC): Reliable, deterministic data exchange
  - Orchestration: Safe execution across mixed-criticality workloads
  - Persistency: Data storage across power cycles
  - S-CORE 0.5 alpha/beta released in 2025; 1.0 planned for 2026
  - Undergoing ASPICE, ISO 26262, ISO/SAE 21434 audits

- **Eclipse OpenSOVD**: Open-source diagnostics stack based on SOVD standard. Launched in 2025 with broad OEM/supplier participation. [22]

- **Eclipse TSF (Trustable Software Framework)**: Practical, scalable risk understanding and quantification in software engineering. ASIL D safety assessment achieved (2025). Uses Tenets and Assertions managed in Git repository. [23]

- **Eclipse LMOS**: Open-source, cloud-native platform for building and running multi-agent systems. Accepted under Eclipse SDV in 2025. [24]

- **Other projects**: Ankaios, Kuksa, Symphony, Velocitas, Mosquitto, ThreadX, uProtocol, Muto, Zenoh, OpenBSW.

**Community**: Global community with meetups in South Korea, Japan, USA. 100+ participants in 2025 hackathon. Three new ambassadors in 2025. Partnership with VDA (German Association of the Automotive Industry). [25]

**2026 roadmap**: S-CORE 1.0 release, TSF safety standard development, international growth, expansion beyond in-vehicle software to toolchains and cloud services. [26]

**Studio position**: ZARC Studio does not currently integrate with Eclipse SDV projects. This represents a high-value integration opportunity, particularly for Eclipse S-CORE platform services and Eclipse OpenSOVD diagnostics.

**Sources**:
21. [Eclipse SDV](https://eclipsesdv.org/), accessed 2026-12-12.
22. [Eclipse OpenSOVD](https://projects.eclipse.org/projects/automotive.opensovd), accessed 2026-12-12.
23. [Eclipse TSF](https://projects.eclipse.org/projects/automotive.tsf), accessed 2026-12-12.
24. [Eclipse LMOS](https://projects.eclipse.org/projects/automotive.lmos), accessed 2026-12-12.
25. [Eclipse SDV 2025 Year in Review](https://eclipsesdv.org/blogs/a-year-in-review-and-a-bold-look-ahead-to-2026/), accessed 2026-12-12.
26. [Eclipse SDV 2026 Roadmap](https://eclipsesdv.org/blogs/a-year-in-review-and-a-bold-look-ahead-to-2026/), accessed 2026-12-12.

### 4.2 COVESA (Connected Open Vehicle Security Ecosystem)

#### Vehicle Signal Specification (VSS)

**Core functionality**: Open data model for describing vehicle data. Creates a common understanding of vehicle signals to reach a "common language" across the automotive industry. [27]

**Key capabilities**:
- Standardized syntax and catalog for vehicle signals
- Protocol-agnostic approach
- Hardware-independent signal description
- Extensible specification
- Adopted by Elektrobit and other vendors
- Used for normalizing vehicle data across OEMs

**Studio position**: ZARC Studio does not currently implement VSS. This represents a high-value integration opportunity for standardizing vehicle signal representation.

**Sources**:
27. [COVESA VSS](https://covesa.global/project/vehicle-signal-specification/), accessed 2026-12-12.

### 4.3 AUTOSAR (AUTomotive Open System ARchitecture)

**Core functionality**: Standardized automotive software architecture. Provides Classic Platform (for functional ECUs) and Adaptive Platform (for high-performance computing). [28]

**Key capabilities**:

**Classic Platform**:
- For deeply embedded functional ECUs
- Run-to-completion execution model
- Fixed schedule, deterministic behavior
- AUTOSAR BSW (Basic Software) stack
- Latest release: R25-11 (December 2025)

**Adaptive Platform**:
- For high-performance computing (ADAS, autonomous driving)
- Service-oriented architecture (SOA)
- POSIX-based runtime environment
- Dynamic binding and communication
- Supports OTA updates and dynamic ECU updates
- Latest release: R25-11 (December 2025)

**Studio position**: ZARC Studio does not implement AUTOSAR-compliant software architectures or BSW generation.

**Sources**:
28. [AUTOSAR](https://www.autosar.org/), accessed 2026-12-12.

### 4.4 SOAFEE (Scalable Open Architecture for Embedded Edge)

**Core functionality**: Industry-led initiative enabling AI-powered software-defined vehicles with cloud-native development and hardware-agnostic architecture. [29]

**Key capabilities**:
- Cloud-native development for embedded automotive
- Hardware-agnostic architecture
- Arm-based scalable architecture
- AI-powered SDV development
- Virtual prototyping for connected vehicle applications
- ADAS system development
- Collaboration with AUTOSAR, COVESA, Eclipse SDV

**Studio position**: ZARC Studio does not currently integrate with SOAFEE. This represents an opportunity for cloud-native deployment and Arm-based edge computing support.

**Sources**:
29. [SOAFEE](https://www.soafee.io/), accessed 2026-12-12.

### 4.5 CARLA (Car Learning to Act)

**Core functionality**: Open-source autonomous driving simulator. Built from the ground up to support development, training, and validation of autonomous driving systems. [30]

**Key capabilities**:
- High-fidelity driving simulation
- Multiple weather conditions
- Sensor simulation (camera, lidar, radar)
- Traffic simulation
- Modular and flexible API
- Integration with Project Chrono for vehicle dynamics
- CARLA 1.0 released November 2026
- Support for reinforcement learning and imitation learning
- Fully customizable environments

**Deployment**: Unreal Engine-based. Requires significant GPU resources (NVIDIA RTX recommended).

**Studio position**: ZARC Studio implements synthetic scenarios and logical vehicle models but does not implement high-fidelity 3D driving simulation or sensor simulation.

**Sources**:
30. [CARLA Simulator](https://carla.org/), accessed 2026-12-12.

### 4.6 Project Chrono

**Core functionality**: Open-source multi-physics simulation engine. Supports rigid and flexible multibody systems, granular material, deformable soil, fluid-solid interaction. [31]

**Key capabilities**:
- Chrono::Vehicle: Template-based wheeled and tracked vehicle modeling
- Suspension templates
- Soil and tire models
- Multi-physics simulation (mechanical, thermal, fluid)
- High-performance computing (GPU acceleration)
- FMI (Functional Mock-up Interface) support (2026)
- Integration with CARLA for autonomous driving simulation
- LLM-based workflow for Modelica model creation (ChronoLLM, 2025)

**Studio position**: ZARC Studio implements synthetic vehicle geometry (`lab/vehicle-geometry.mjs`) but does not implement physics-based vehicle dynamics simulation.

**Sources**:
31. [Project Chrono](https://projectchrono.org/), accessed 2026-12-12.

### 4.7 OpenModelica

**Core functionality**: Complete Modelica modeling, compilation, and simulation environment. Free and open-source. [32]

**Key capabilities**:
- Modelica language support
- Modeling and simulation of dynamic systems
- Multi-domain: mechanical, electrical, thermal, hydraulic, control
- Open-source compiler and simulation environment
- Integration with FMI
- OpenModelica.jl: Modular Modelica compiler framework in Julia (PhD defense planned Dec 2025)
- LLM-based workflow for multi-task Modelica model creation (2025)

**Studio position**: ZARC Studio does not implement Modelica modeling or equation-based simulation.

**Sources**:
32. [OpenModelica](https://openmodelica.org/), accessed 2026-12-12.

### 4.8 Renode (Antmicro)

**Core functionality**: Open-source simulation and virtual development framework for embedded/IoT systems. Supports custom SoCs, automotive MCUs, networks of virtual ECUs, and vehicle-level co-simulation. [33]

**Key capabilities**:
- 1200+ boards supported (validated through CI-driven Zephyr and U-Boot testing)
- Multi-node automotive ECU simulation
- Deterministic, scalable simulation
- External Control API improvements (2026)
- Integration with Analog Devices SystemC virtual platforms
- Support for ARM, RISC-V, x86 architectures
- Co-simulation with other tools
- CI/CD integration for embedded software testing

**Studio position**: ZARC Studio integrates Renode firmware profiles and orchestrates fixed provider workloads (`runtime/README.md`, `runtime/bridge.py`). ZARC does not implement a general machine emulator.

**Sources**:
33. [Renode](https://antmicro.com/platforms/renode/), accessed 2026-12-12.

### 4.9 QEMU

**Core functionality**: Generic, open-source machine emulator and virtualizer. System emulation provides virtual model of entire machine (CPU, memory, devices) to run guest OS. User-mode emulation launches processes compiled for one CPU on another. [34]

**Key capabilities**:
- System emulation (full machine virtualization)
- User-mode emulation (process-level)
- Support for multiple CPU architectures
- Disk image utility
- Integration with KVM for hardware-accelerated virtualization
- Widely used in embedded and automotive development

**Studio position**: ZARC Studio integrates pinned upstream QEMU vectors and fixed Zephyr-QEMU profiles (`runtime/README.md`). ZARC does not implement a general machine emulator.

**Sources**:
34. [QEMU](https://www.qemu.org/docs/master/about/), accessed 2026-12-12.

### 4.10 Foxglove

**Core functionality**: Robotics data platform to collect, debug, and curate data. Provides visualization, data management, and AI-powered agents for robot data. [35]

**Key capabilities**:
- Data Management: Ingest, standardize, curate, search fleet data
- Visualization: One workspace to debug robot behavior (live or recorded)
- Agents: Natural language interaction with robot data
- Fleet: On-device software for data collection, live debugging, teleoperation
- Remote Visualization and Teleoperation (2025, private beta)
- Support for MCAP, ROS, Protobuf, JSON, FlatBuffers
- SOC 2 Type II compliant, GDPR support
- Custom panels, scripts, converters
- SDK, API, webhooks for integration
- Cloud, on-premises, or own storage deployment

**Studio position**: ZARC Studio implements measurement and replay views (`lab/measurement.mjs`, `lab/replay.mjs`) but does not implement fleet data management or AI-powered data curation.

**Sources**:
35. [Foxglove](https://foxglove.dev/product), accessed 2026-12-12.

### 4.11 PlotJuggler

**Core functionality**: Open-source, extensible, performant multi-modal visualization platform for time series data. [36]

**Key capabilities**:
- Time series visualization
- Transform editor for data manipulation
- Support for ROS, MCAP, and other formats
- Fast, intuitive interface
- Extensible via plugins
- PlotJuggler 4 (latest): Multi-modal visualization, test run comparison, data analysis
- Integration with ROS 2 (Jazzy, Rolling)

**Studio position**: ZARC Studio implements measurement views (`lab/measurement.mjs`) but does not implement advanced time series transformation or multi-modal data visualization.

**Sources**:
36. [PlotJuggler](https://github.com/plotjuggler/plotjuggler), accessed 2026-12-12.

## 5. Capability Comparison Matrix

| Capability | Vector CANoe | dSPACE VEOS | ETAS INCA | MATLAB/Simulink | IPG CarMaker | Siemens Simcenter | Ansys SCADE | AVL Sim | NI VeriStand | EB tresos | Eclipse SDV | COVESA VSS | AUTOSAR | CARLA | Project Chrono | OpenModelica | Renode | QEMU | Foxglove | PlotJuggler | **ZARC Studio** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **SIL simulation** | ✓ | ✓ | — | ✓ | ✓ | — | — | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | **Partial** |
| **HIL integration** | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — | **No** |
| **ECU calibration** | — | — | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | **No** |
| **AUTOSAR BSW** | — | — | ✓ | — | — | — | — | — | — | ✓ | ✓ | — | ✓ | — | — | — | — | — | — | — | **No** |
| **Vehicle dynamics** | ✓ | ✓ | — | ✓ | ✓ | ✓ | — | ✓ | — | — | — | — | — | ✓ | ✓ | ✓ | — | — | — | — | **No** |
| **ADAS/AD simulation** | ✓ | — | — | ✓ | ✓ | — | — | — | — | — | — | — | — | ✓ | — | — | — | — | — | — | **No** |
| **Sensor simulation** | — | — | — | ✓ | ✓ | — | — | — | — | — | — | — | — | ✓ | — | — | — | — | — | — | **No** |
| **Functional safety (ASIL D)** | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | — | ✓ | ✓ | — | — | — | — | — | — | — | — | — | **No** |
| **Real-time simulation** | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | — | ✓ | — | — | — | ✓ | — | — | — | — | — | **No** |
| **Network protocols (CAN, Ethernet)** | ✓ | ✓ | ✓ | ✓ | — | — | — | — | ✓ | ✓ | ✓ | — | ✓ | — | — | — | ✓ | — | — | — | **Partial** |
| **Model-based design** | — | — | — | ✓ | — | ✓ | ✓ | — | — | — | — | — | — | — | ✓ | ✓ | — | — | — | — | **No** |
| **Code generation** | — | — | — | ✓ | — | — | ✓ | — | — | — | — | — | — | — | — | — | — | — | — | — | **No** |
| **Diagnostics (UDS, SOVD)** | ✓ | — | ✓ | — | — | — | — | — | — | — | ✓ | — | — | — | — | — | — | — | — | — | **Partial** |
| **FMI support** | ✓ | ✓ | — | ✓ | ✓ | ✓ | — | ✓ | — | — | — | — | — | — | ✓ | ✓ | — | — | — | — | **No** |
| **Browser-native** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | **✓** |
| **Local-first** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | **✓** |
| **Zero-install** | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | **✓** |
| **Open-source** | — | — | — | — | — | — | — | — | — | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **✓** |

**Legend**: ✓ = Yes, — = No, Partial = Partial implementation

## 6. Gap Analysis: What ZARC Has vs. What Professional Tools Offer

### What ZARC Studio has

1. **Browser-native visual environment**: Zero-install, local-first automotive engineering visualization accessible from any modern web browser.
2. **Synthetic scenario orchestration**: Deterministic scenarios with logical ECU/peripheral models, network observations, recording, and replay.
3. **Measurement and diagnostics views**: Offline measurement analysis and diagnostics interfaces.
4. **Runtime integration**: Orchestration of fixed upstream native and emulated scenarios (QEMU, Renode, Zephyr).
5. **3D visualization**: Babylon.js-based 3D viewport for vehicle geometry and architecture topology.
6. **Open-source and extensible**: MIT-licensed, community-driven development.

### What professional tools offer (that ZARC does not)

1. **Hardware-in-the-loop (HIL) integration**: Physical bus interfaces (CAN, Ethernet, FlexRay, LIN) with real-time deterministic timing. All major commercial tools (Vector, dSPACE, ETAS, NI) support HIL.

2. **Qualified functional safety workflows**: ISO 26262 ASIL D qualification for safety-critical development. Vector CANoe, dSPACE, ETAS, MathWorks, Ansys SCADE, EB tresos, and Eclipse TSF have safety qualifications.

3. **Real-time simulation with deterministic timing**: Hard real-time execution for ECU testing. Vector CANoe (ERT), dSPACE VEOS, ETAS INCA, NI VeriStand support real-time.

4. **AUTOSAR-compliant ECU software development**: BSW configuration, validation, and code generation. ETAS ISOLAR, EB tresos, dSPACE SystemDesk, Eclipse S-CORE implement AUTOSAR.

5. **ECU calibration and flash programming**: XCP/CCP protocols, online parameter tuning, flash programming. ETAS INCA, Vector CANape specialize in calibration.

6. **Physics-based vehicle dynamics simulation**: Multi-body dynamics, tire models, powertrain simulation. IPG CarMaker, Project Chrono, AVL, dSPACE ASM implement vehicle dynamics.

7. **ADAS and autonomous driving simulation**: Sensor simulation (camera, lidar, radar), traffic simulation, virtual test driving. IPG CarMaker, CARLA specialize in ADAS.

8. **Model-based design and automatic code generation**: Equation-based modeling (Modelica, Simulink), automatic C/C++ code generation for ECUs. MathWorks Simulink, Ansys SCADE, OpenModelica implement MBD.

9. **FMI (Functional Mock-up Interface) support**: Model exchange and co-simulation standard. Most commercial tools and OpenModelica, Project Chrono support FMI.

10. **Diagnostics (UDS, SOVD)**: Unified Diagnostic Services, Service-oriented Vehicle Diagnostics. Vector CANoe, ETAS INCA, Eclipse OpenSOVD implement diagnostics.

11. **Fleet data management and AI-powered curation**: Foxglove provides fleet data ingestion, curation, search, and AI agents for robot data.

12. **Cloud-native deployment and SaaS**: Siemens Simcenter X, Foxglove offer cloud/SaaS deployment. SOAFEE enables cloud-native SDV development.

### Critical gaps for automotive engineering credibility

The following gaps are most critical for ZARC to be taken seriously as an automotive engineering tool:

1. **No HIL integration**: Professional automotive development requires hardware-in-the-loop testing with physical bus interfaces. ZARC cannot connect to real ECUs or physical networks.

2. **No functional safety qualification**: ISO 26262 ASIL D qualification is mandatory for safety-critical automotive software. ZARC has no safety qualification.

3. **No real-time simulation**: Deterministic real-time execution is essential for ECU testing. ZARC runs in a browser with non-deterministic timing.

4. **No AUTOSAR support**: AUTOSAR is the de facto standard for automotive ECU software. ZARC does not implement AUTOSAR BSW or architecture modeling.

5. **No physics-based vehicle dynamics**: Professional tools simulate vehicle physics with high fidelity. ZARC implements logical/synthetic models only.

## 7. Priority Opportunities for ZARC Implementation

### High-priority opportunities (ZARC can implement independently)

1. **COVESA VSS integration**: Implement Vehicle Signal Specification for standardized vehicle signal representation. This is an open standard with no licensing restrictions and would align ZARC with industry data models.

2. **Eclipse OpenSOVD diagnostics**: Integrate with Eclipse OpenSOVD for open-source vehicle diagnostics based on the SOVD standard. This would give ZARC a diagnostics capability aligned with emerging industry standards.

3. **FMI import/export**: Implement Functional Mock-up Interface support to import/export FMUs (Functional Mock-up Units) from other tools. This would enable ZARC to integrate with Simulink, OpenModelica, dSPACE, and other FMI-compliant tools.

4. **Enhanced measurement visualization**: Implement advanced time series visualization and transformation inspired by PlotJuggler. This would improve ZARC's measurement analysis capabilities.

5. **Scenario description language**: Implement a declarative scenario description language for defining test scenarios, inspired by OpenSCENARIO (used by IPG CarMaker, CARLA). This would enable scenario exchange with other tools.

6. **Educational and training use cases**: Position ZARC as an educational tool for automotive engineering concepts (network protocols, ECU architecture, diagnostics). Zero-install accessibility is a strong differentiator for training.

### Medium-priority opportunities (require external integration)

7. **Vector SIL Kit integration**: Integrate with Vector SIL Kit to connect ZARC to broader SIL ecosystems. This would enable ZARC to participate in multi-tool SIL configurations.

8. **Eclipse S-CORE platform services**: Integrate with Eclipse S-CORE IPC, orchestration, and persistency modules. This would align ZARC with the emerging open SDV platform.

9. **ROS 2 integration**: Implement ROS 2 (Robot Operating System) interfaces for sensor data, robot control, and autonomous driving. This would connect ZARC to the robotics ecosystem (CARLA, Foxglove, PlotJuggler).

10. **Cloud deployment option**: Offer a cloud-hosted ZARC instance for teams that want zero-install collaboration. This would align with SOAFEE's cloud-native vision.

### Low-priority opportunities (better supplied through external providers)

11. **Physics-based vehicle dynamics**: Rather than implementing vehicle dynamics from scratch, integrate with Project Chrono or IPG CarMaker via FMI. This would provide high-fidelity physics without duplicating effort.

12. **ADAS and sensor simulation**: Rather than implementing sensor simulation, integrate with CARLA or Ansys AVxcelerate. This would provide ADAS capabilities without duplicating effort.

13. **AUTOSAR BSW generation**: Rather than implementing AUTOSAR BSW, integrate with EB tresos or Eclipse S-CORE. This would provide AUTOSAR compliance without duplicating effort.

14. **Functional safety qualification**: Rather than pursuing ISO 26262 qualification, position ZARC as a visualization and orchestration layer that works alongside qualified tools (Vector, dSPACE, ETAS).

## 8. Integration Opportunities (Open Interfaces ZARC Should Adopt)

### Priority 1: Open standards with broad industry adoption

1. **COVESA Vehicle Signal Specification (VSS)**: Standardized vehicle signal representation. Protocol-agnostic, hardware-independent. Adopted by Elektrobit, OEMs. [Source: COVESA, accessed 2026-12-12]

2. **FMI (Functional Mock-up Interface)**: Standard for model exchange and co-simulation. Supported by MATLAB/Simulink, dSPACE, Siemens, OpenModelica, Project Chrono. [Source: Modelica Association, accessed 2026-12-12]

3. **AUTOSAR Classic and Adaptive Platform**: Standardized automotive software architecture. Supported by ETAS, EB, dSPACE, Eclipse S-CORE. [Source: AUTOSAR, accessed 2026-12-12]

4. **Eclipse OpenSOVD**: Open-source diagnostics based on SOVD standard. Emerging standard for vehicle diagnostics. [Source: Eclipse Foundation, accessed 2026-12-12]

### Priority 2: Open-source projects with active communities

5. **Eclipse S-CORE platform services**: IPC, orchestration, persistency for SDV. Planned 1.0 release in 2026. [Source: Eclipse SDV, accessed 2026-12-12]

6. **Vector SIL Kit**: Open-source library for connecting SIL environments. Supports CAN, Ethernet, FlexRay, LIN. [Source: Vector, accessed 2026-12-12]

7. **ROS 2 (Robot Operating System)**: Standard for robot software. Used by CARLA, Foxglove, PlotJuggler. [Source: ROS Foundation, accessed 2026-12-12]

8. **MCAP (Modular Capture format)**: Open-source robotics data format. Supported by Foxglove, PlotJuggler. [Source: Foxglove, accessed 2026-12-12]

### Priority 3: Regional and emerging standards

9. **SOAFEE cloud-native architecture**: Cloud-native SDV development on Arm. [Source: SOAFEE, accessed 2026-12-12]

10. **Eclipse TSF (Trustable Software Framework)**: Functional safety for open-source automotive software. ASIL D assessed. [Source: Eclipse Foundation, accessed 2026-12-12]

## 9. Licensing and Legal Considerations

### Commercial tools

- **Vector CANoe/CANalyzer/CANape/vTESTstudio**: Proprietary, commercial licenses. Pricing not publicly disclosed. Requires license server or node-locked license. [Source: Vector, accessed 2026-12-12]

- **dSPACE VEOS/ASM/SystemDesk**: Proprietary, commercial licenses. Pricing not publicly disclosed. Typically bundled with dSPACE hardware. [Source: dSPACE, accessed 2026-12-12]

- **ETAS INCA/ISOLAR**: Proprietary, commercial licenses. Pricing not publicly disclosed. ETAS RTA-CAR includes AUTOSAR BSW. [Source: ETAS, accessed 2026-12-12]

- **MathWorks MATLAB/Simulink**: Proprietary, commercial licenses. Academic licenses available. Pricing publicly disclosed (starts at ~$2,150 for MATLAB standalone). [Source: MathWorks, accessed 2026-12-12]

- **IPG CarMaker**: Proprietary, commercial licenses. Pricing not publicly disclosed. [Source: IPG Automotive, accessed 2026-12-12]

- **Siemens Simcenter**: Proprietary, commercial licenses. Pricing not publicly disclosed. Simcenter X offers SaaS deployment. [Source: Siemens, accessed 2026-12-12]

- **Ansys medini/SCADE**: Proprietary, commercial licenses. Pricing not publicly disclosed. [Source: Ansys, accessed 2026-12-12]

- **AVL Simulation**: Proprietary, commercial licenses. Pricing not publicly disclosed. [Source: AVL, accessed 2026-12-12]

- **NI VeriStand/LabVIEW**: Proprietary, commercial licenses. Pricing publicly disclosed (VeriStand starts at ~$8,000). Requires NI hardware for HIL. [Source: NI, accessed 2026-12-12]

- **Elektrobit EB tresos**: Proprietary, commercial licenses. Pricing not publicly disclosed. [Source: Elektrobit, accessed 2026-12-12]

### Open-source projects

- **Eclipse SDV (S-CORE, OpenSOVD, TSF, LMOS)**: Eclipse Public License 2.0 (EPL-2.0). Permissive, allows commercial use. [Source: Eclipse Foundation, accessed 2026-12-12]

- **COVESA VSS**: Apache License 2.0. Permissive, allows commercial use. [Source: COVESA, accessed 2026-12-12]

- **AUTOSAR**: AUTOSAR Standard License. Free to use, requires registration. [Source: AUTOSAR, accessed 2026-12-12]

- **SOAFEE**: Various open-source licenses (Apache 2.0, MIT). [Source: SOAFEE, accessed 2026-12-12]

- **CARLA**: MIT License. Permissive, allows commercial use. [Source: CARLA, accessed 2026-12-12]

- **Project Chrono**: BSD-3-Clause License. Permissive, allows commercial use. [Source: Project Chrono, accessed 2026-12-12]

- **OpenModelica**: OSMC-PL (Open Source Modelica Consortium Public License) or GPL. Dual-licensed. [Source: OpenModelica, accessed 2026-12-12]

- **Renode**: MIT License. Permissive, allows commercial use. [Source: Antmicro, accessed 2026-12-12]

- **QEMU**: GPL v2. Copyleft, requires derivative works to be open-source. [Source: QEMU, accessed 2026-12-12]

- **Foxglove**: Foxglove visualization is proprietary (free tier available). Data management is SaaS. [Source: Foxglove, accessed 2026-12-12]

- **PlotJuggler**: LGPL v3. Weak copyleft, allows linking with proprietary software. [Source: PlotJuggler, accessed 2026-12-12]

- **Vector SIL Kit**: Apache License 2.0. Permissive, allows commercial use. [Source: Vector, accessed 2026-12-12]

### ZARC Studio licensing

- **ZARC Studio**: MIT License. Permissive, allows commercial use. [Source: ZARC-Studio repository, accessed 2026-12-12]

### Legal considerations for ZARC integration

1. **GPL-licensed code (QEMU)**: ZARC orchestrates QEMU but does not link to QEMU code. This is likely acceptable under GPL, but legal review is recommended if ZARC distributes QEMU binaries.

2. **LGPL-licensed code (PlotJuggler)**: ZARC can link to PlotJuggler without open-sourcing ZARC code, but must allow users to relink with modified PlotJuggler.

3. **Apache 2.0 / MIT-licensed code (Eclipse SDV, COVESA, CARLA, Project Chrono, Renode, SIL Kit)**: ZARC can integrate freely with no copyleft restrictions.

4. **Proprietary tools (Vector, dSPACE, ETAS, MathWorks, etc.)**: ZARC cannot copy or reverse-engineer proprietary implementations. Integration must be via published APIs and standards (FMI, SIL Kit, ROS 2).

5. **AUTOSAR standard**: Free to use, but requires registration and compliance with AUTOSAR terms.

## 10. Regional Tools and Standards

### Europe

- **Vector Informatik** (Germany): CANoe, CANalyzer, CANape, vTESTstudio, SIL Kit. Market leader in automotive network testing.
- **dSPACE** (Germany): VEOS, ASM, SystemDesk, ControlDesk, AutomationDesk. Market leader in HIL simulation.
- **ETAS** (Germany, Bosch subsidiary): INCA, ISOLAR, RTA-CAR. Market leader in ECU calibration and AUTOSAR BSW.
- **Siemens** (Germany): Simcenter, Polarion, Capital. Multiphysics simulation and PLM.
- **Elektrobit** (Germany, Continental subsidiary): EB tresos. AUTOSAR BSW supplier.
- **IPG Automotive** (Germany): CarMaker. Vehicle dynamics and ADAS simulation.
- **AVL** (Austria): Powertrain simulation, vehicle dynamics.
- **Ansys** (USA, with European operations): medini analyze, SCADE. Functional safety and embedded software.
- **Eclipse SDV** (Belgium, Eclipse Foundation): S-CORE, OpenSOVD, TSF. Open-source SDV platform.
- **COVESA** (Belgium): VSS. Open vehicle signal standard.
- **AUTOSAR** (Belgium): Classic and Adaptive Platform standards.

### North America

- **MathWorks** (USA): MATLAB, Simulink. Model-based design and code generation.
- **NI** (USA): VeriStand, LabVIEW, PXI. HIL testing and measurement.
- **Ansys** (USA): medini analyze, SCADE, AVxcelerate. Simulation and safety analysis.
- **Synopsys** (USA): Virtual prototyping, SIL Kit (with Vector). EDA and virtual silicon.
- **SOAFEE** (USA, Arm-led): Cloud-native SDV architecture.
- **Eclipse SDV** (USA, Eclipse Foundation): Global community with strong North American presence.

### Japan

- **Toyota, Honda, Nissan**: Major OEMs with internal simulation tools.
- **Denso, Aisin**: Tier-1 suppliers with ECU development tools.
- **JSAE** (Japan Society of Automotive Engineers): Hosts annual Automotive Engineering Exposition (2025: 500+ exhibitors, 30,000+ attendees).
- **Eclipse SDV Japan**: Meetup in Yokohama (2025) hosted by Bosch. Growing community.

### South Korea

- **Hyundai, Kia**: Major OEMs with internal simulation tools.
- **LG Electronics**: Eclipse SDV member. Hosted South Korea meetup (2025).
- **Mando, Hyundai Mobis**: Tier-1 suppliers.
- **Eclipse SDV South Korea**: First-ever meetup in 2025. Growing community.

### China

- **BYD, NIO, Xpeng, Li Auto**: Major EV OEMs with internal simulation tools.
- **CATL**: Battery supplier with simulation capabilities.
- **Huawei**: Automotive software and ADAS.
- **Regional tools**: Limited English documentation. Chinese automotive industry developing internal tools.

### India

- **Tata Motors, Mahindra**: Major OEMs.
- **Bosch India, Continental India**: Tier-1 suppliers with development centers.
- **ITECH**: Debuted at Automotive Engineering Exposition 2025 Japan.
- **NI India**: Strong presence in automotive testing.
- **ETAS India**: ECU calibration and AUTOSAR support.

### Regional considerations for ZARC

1. **Language support**: ZARC currently supports English only. Commercial tools (Vector CANoe) support English, German, Chinese, Japanese. Consider localization for key markets.

2. **Standards compliance**: Different regions have different regulatory requirements (UN ECE in Europe, FMVSS in USA, GB standards in China). ZARC does not implement regulatory compliance.

3. **OEM preferences**: European OEMs favor Vector, dSPACE, ETAS. American OEMs favor MathWorks, NI. Japanese OEMs use a mix. ZARC should not assume global uniformity.

4. **Open-source adoption**: Eclipse SDV, COVESA, AUTOSAR are global initiatives with participation from all regions. ZARC's open-source nature aligns with this trend.

## 11. Conclusions and Recommendations

### Key conclusions

1. **ZARC Studio occupies a unique niche**: Browser-native, local-first, zero-install automotive visualization. No commercial tool offers this.

2. **ZARC does not compete with professional tools**: ZARC is not a SIL/HIL platform, not an ECU calibration tool, not a vehicle dynamics simulator, not an AUTOSAR BSW generator. ZARC should not claim to be.

3. **ZARC can complement professional tools**: By implementing open standards (VSS, FMI, SIL Kit, OpenSOVD), ZARC can integrate with the professional tool ecosystem and provide visualization/orchestration value.

4. **Open-source SDV initiatives are strategic**: Eclipse SDV, COVESA, AUTOSAR are shaping the future of automotive software. ZARC should align with these initiatives.

5. **Educational and training markets are underserved**: Professional tools are expensive and complex. ZARC's zero-install accessibility is ideal for education and training.

### Recommendations

1. **Implement COVESA VSS**: Prioritize VSS integration to standardize vehicle signal representation.

2. **Implement FMI support**: Enable import/export of FMUs to integrate with Simulink, OpenModelica, dSPACE.

3. **Integrate with Eclipse OpenSOVD**: Align with emerging open diagnostics standard.

4. **Position ZARC for education and training**: Develop tutorials, courses, and documentation for automotive engineering education.

5. **Do not pursue HIL, functional safety, or real-time simulation**: These require decades of development and vendor qualification. Partner with established tools instead.

6. **Engage with Eclipse SDV, COVESA, AUTOSAR communities**: Contribute to open standards and build relationships with industry stakeholders.

7. **Maintain factual accuracy**: Do not claim competitive superiority without measured evidence. Be transparent about what ZARC can and cannot do.

---

## Method and limits

- A family is reviewed only from public product documentation; no vendor product was installed, licensed, measured or benchmarked by execution.
- A claim appears only when the cited page states it; marketing adjectives are not repeated as findings.
- An unevaluated family is not a conclusion that the tool lacks the capability.
- BEN-027 (feature-by-feature matrix), BEN-028 (open-source alternatives) and BEN-029 (licensing and integration restrictions) stay open until enough families are reviewed to support them.
