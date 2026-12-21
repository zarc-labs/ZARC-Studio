# Generated Studio requirements

Derived from `requirements/register.json`; edit the register, never this table.

DRAFT means nothing was executed. TESTED means an internal evidence record in
`requirements/evidence.json` covers the whole acceptance criterion and its source
hashes still match. ACCEPTED additionally requires a named owner approval in
`requirements/authority.json`; no requirement is accepted without one.

| ID | Domain | Requirement | Acceptance | Verification | Status | Evidence |
|---|---|---|---|---|---|---|
| STU-GOV-001 | Governance | Studio SHALL maintain separate product requirements and never alter ZARC normative records. | Review repository separation and verify no ZARC source files are changed. | V-STU-GOV-001 | TESTED | INTERNAL REVIEW |
| STU-GOV-002 | Governance | Every product requirement SHALL have a stable ID, verification method, and evidence state. | Validator detects missing, duplicate or dangling IDs. | V-STU-GOV-002 | TESTED | INTERNAL TEST |
| STU-GOV-003 | Governance | Upstream compatibility SHALL identify an exact reviewed ZARC revision and applicable requirement IDs before claiming conformance. | Review pinned revision, allocation and evidence; reject unpinned claim. | V-STU-GOV-003 | DRAFT | NOT RUN |
| STU-GOV-004 | Governance | Publication SHALL derive requirement tables from the machine-readable register. | Regenerate and compare exact bytes. | V-STU-GOV-004 | DRAFT | NOT RUN |
| STU-GOV-005 | Governance | Releases SHALL record approval, scope, hashes, dependency inventory and limitations. | Inspect immutable release bundle and verify checksums. | V-STU-GOV-005 | DRAFT | NOT RUN |
| STU-UX-001 | Experience | Studio SHALL expose Explorer, Student, Engineer, Developer, OEM and Executive workspace presets on the same project. | Switch each mode and verify project identity and state are preserved. | V-STU-UX-001 | DRAFT | NOT RUN |
| STU-UX-002 | Experience | All core workflows SHALL support keyboard navigation and meaningful accessible labels. | Keyboard-only workflow and accessibility audit. | V-STU-UX-002 | DRAFT | NOT RUN |
| STU-UX-003 | Experience | Studio SHALL support scalable text, reduced motion and non-color status indicators. | Inspect each setting and repeat core workflows. | V-STU-UX-003 | DRAFT | NOT RUN |
| STU-UX-004 | Experience | Workspaces SHALL offer configurable docks, search, shortcuts and persistent layouts. | Save, reload and compare a customized workspace. | V-STU-UX-004 | DRAFT | NOT RUN |
| STU-UX-005 | Experience | Studio SHALL disclose whether data are simulated, recorded or live in each relevant view. | Switch sources; verify labels and mixed-source provenance. | V-STU-UX-005 | DRAFT | NOT RUN |
| STU-3D-001 | Digital twin | Studio SHALL render an interactive 3D vehicle with orbit, zoom and component selection. | Select each reference ECU in the view and verify inspector identity. | V-STU-3D-001 | DRAFT | NOT RUN |
| STU-3D-002 | Digital twin | Studio SHALL provide transparent, isolated, exploded and architecture overlay views. | Toggle each mode and check visibility and unchanged engineering state. | V-STU-3D-002 | DRAFT | NOT RUN |
| STU-3D-003 | Digital twin | Studio SHALL import admitted glTF/GLB assets with units and component mappings. | Import valid asset, reject missing mapping and enforce limits. | V-STU-3D-003 | DRAFT | NOT RUN |
| STU-3D-004 | Digital twin | Studio SHALL support vehicle templates including EV, ICE, hybrid and commercial vehicles. | Open and configure each admitted template. | V-STU-3D-004 | DRAFT | NOT RUN |
| STU-3D-005 | Digital twin | Studio SHALL decouple render timing from simulation and telemetry acquisition. | Vary rendering frame rate; compare deterministic simulation output. | V-STU-3D-005 | DRAFT | NOT RUN |
| STU-3D-006 | Digital twin | Studio SHALL support adaptive graphics and a non-3D fallback. | Exercise both on reference hosts; inspect equivalent component controls. | V-STU-3D-006 | DRAFT | NOT RUN |
| STU-3D-007 | Digital twin | Studio SHALL support cockpit, chase and engineering cameras and optional XR. | Verify camera transitions; qualify XR separately. | V-STU-3D-007 | DRAFT | NOT RUN |
| STU-ARC-001 | Architecture | Users SHALL add, remove, replace and reposition virtual ECUs without editing core code. | Modify a project using declared ECU types; validate resulting graph. | V-STU-ARC-001 | DRAFT | NOT RUN |
| STU-ARC-002 | Architecture | Studio SHALL preview affected services and signals before virtual ECU removal. | Remove candidate ECU; preview must list all mapped affected entities without mutating state. | V-STU-ARC-002 | DRAFT | NOT RUN |
| STU-ARC-003 | Architecture | Studio SHALL prevent incompatible service reassignment based on declared capabilities, resources, dependencies and safety constraints. | Attempt incompatible assignments and confirm rejection; verify a compatible fixture. | V-STU-ARC-003 | DRAFT | NOT RUN |
| STU-ARC-004 | Architecture | Studio SHALL represent distributed, domain, zonal, centralized and hybrid configurations. | Load five fixtures and compare graph semantics. | V-STU-ARC-004 | DRAFT | NOT RUN |
| STU-ARC-005 | Architecture | Studio SHALL support reversible transactions and architecture snapshots. | Apply, undo and redo a valid change; compare exact state. | V-STU-ARC-005 | DRAFT | NOT RUN |
| STU-ARC-006 | Architecture | Studio SHALL expose network, electrical and software dependency graphs. | Select a reference component and inspect declared links. | V-STU-ARC-006 | DRAFT | NOT RUN |
| STU-ARC-007 | Architecture | Studio SHALL compare BOM, compute, wiring, energy and cost using explicit assumptions. | Recalculate a known fixture; show missing assumptions as unknown. | V-STU-ARC-007 | DRAFT | NOT RUN |
| STU-SIG-001 | Signals | Studio SHALL preserve vendor namespaces, original IDs, data types, units, schema versions and provenance. | Load two vendor fixtures with colliding local names; verify independent identities. | V-STU-SIG-001 | DRAFT | NOT RUN |
| STU-SIG-002 | Signals | Signal samples SHALL include timestamp, clock domain, source kind and quality. | Reject samples missing required metadata. | V-STU-SIG-002 | DRAFT | NOT RUN |
| STU-SIG-003 | Signals | Studio SHALL distinguish invalid, stale, unavailable and valid data without substituting fabricated values. | Remove signal source and verify unavailable state and no valid sample. | V-STU-SIG-003 | DRAFT | NOT RUN |
| STU-SIG-004 | Signals | Studio SHALL provide synchronized live plots, filtering, search and event markers. | Replay deterministic dataset and compare expected chart values. | V-STU-SIG-004 | DRAFT | NOT RUN |
| STU-SIG-005 | Signals | Studio SHALL provide raw and decoded representations only from authorized definitions. | Test unknown schema and confirm raw-only or rejected presentation. | V-STU-SIG-005 | TESTED | INTERNAL TEST |
| STU-SIG-006 | Signals | Studio SHALL enforce bounded queues and expose data loss and backpressure counters. | Stress admitted sample profile and verify bounds and counters. | V-STU-SIG-006 | DRAFT | NOT RUN |
| STU-SIG-007 | Signals | Studio SHALL record and replay sessions with timebase and source provenance preserved. | Record fixture; replay and compare sample order and metadata. | V-STU-SIG-007 | DRAFT | NOT RUN |
| STU-SIG-008 | Signals | Studio SHALL support admitted import/export adapters for DBC, ARXML, MDF and other declared formats. | Run golden fixtures and report unsupported features explicitly. | V-STU-SIG-008 | DRAFT | NOT RUN |
| STU-SIG-009 | Signals | Studio SHALL support derived virtual signals using validated typed expressions without arbitrary code execution. | Test units, invalid expressions and deterministic result. | V-STU-SIG-009 | DRAFT | NOT RUN |
| STU-EXT-001 | Extensions | Studio SHALL discover versioned declarative extension manifests without rebuilding core. | Load two independent vendor packages via documented contract. | V-STU-EXT-001 | DRAFT | NOT RUN |
| STU-EXT-002 | Extensions | Manifest SHALL declare namespace, version, API range, permissions, dependencies and provided capabilities. | Reject malformed, conflicting and incompatible manifests. | V-STU-EXT-002 | TESTED | INTERNAL TEST |
| STU-EXT-003 | Extensions | Studio SHALL support version coexistence and explicit conversion adapters. | Load two incompatible schemas and demonstrate isolated interpretation. | V-STU-EXT-003 | DRAFT | NOT RUN |
| STU-EXT-004 | Extensions | Third-party execution SHALL be disabled by default and isolated behind admitted boundaries. | Verify default-deny and separate trust tests before executable plugin admission. | V-STU-EXT-004 | TESTED | INTERNAL TEST |
| STU-EXT-005 | Extensions | Studio SHALL support controlled install, disable, uninstall, update and rollback. | Run lifecycle tests and verify unrelated project state is unaffected. | V-STU-EXT-005 | DRAFT | NOT RUN |
| STU-EXT-006 | Extensions | Studio SHALL support authorized proprietary closed-source implementations without requiring internal algorithms. | Demonstrate documented black-box interface with approved test provider. | V-STU-EXT-006 | DRAFT | NOT RUN |
| STU-EXT-007 | Extensions | Studio SHALL support offline local/private package discovery and licensing metadata. | Install approved local fixture without network access. | V-STU-EXT-007 | DRAFT | NOT RUN |
| STU-EXT-008 | Extensions | Extension SDK SHALL provide contracts, examples, compatibility tests and migration guidance. | Independent developer implements adapter and passes suite. | V-STU-EXT-008 | DRAFT | NOT RUN |
| STU-SIM-001 | Simulation | Simulation SHALL use a replaceable provider contract with reset, step, time ownership and fidelity metadata. | Run identical scenario with two admitted providers. | V-STU-SIM-001 | TESTED | INTERNAL TEST |
| STU-SIM-002 | Simulation | Reference dynamics SHALL model speed, acceleration, steering, braking and position with documented assumptions. | Compare deterministic outputs against analytic reference cases. | V-STU-SIM-002 | TESTED | INTERNAL TEST |
| STU-SIM-003 | Simulation | Advanced dynamics SHALL support admitted tire, suspension, powertrain, energy and thermal models. | Run model-specific validation with published limits. | V-STU-SIM-003 | TESTED | INTERNAL TEST |
| STU-SIM-004 | Simulation | Studio SHALL support scenario controls, replay and deterministic fixed-step execution for the reference profile. | Repeat seed and inputs; compare exact sample sequences. | V-STU-SIM-004 | TESTED | INTERNAL TEST |
| STU-SIM-005 | Simulation | Studio SHALL support admitted co-simulation and explicit clock synchronization. | Test drift, reset, ordering and timebase conversion. | V-STU-SIM-005 | TESTED | INTERNAL TEST |
| STU-SIM-006 | Simulation | Virtual environments SHALL support roads, traffic, weather, friction and sensor models according to selected fidelity. | Validate configured scenarios against reference fixtures. | V-STU-SIM-006 | TESTED | INTERNAL TEST |
| STU-SIM-007 | Simulation | All failure injection SHALL remain confined to virtual simulation or independently authorized isolated test fixtures. | Inspect isolation and demonstrate virtual-only controls. | V-STU-SIM-007 | TESTED | INTERNAL TEST |
| STU-SDV-001 | Software services | Studio SHALL represent service identity, interface, deployment, dependency, health and resource metadata. | Inspect and compare known service fixtures. | V-STU-SDV-001 | DRAFT | NOT RUN |
| STU-SDV-002 | Software services | Studio SHALL support simulated deployment, update, rollback and recovery with versioned configuration. | Execute virtual lifecycle and compare expected state transitions. | V-STU-SDV-002 | DRAFT | NOT RUN |
| STU-SDV-003 | Software services | Studio SHALL visualize service placement and unavailable functions when a virtual ECU is absent. | Remove source in fixture and inspect graph and signals. | V-STU-SDV-003 | TESTED | INTERNAL TEST |
| STU-SDV-004 | Software services | Studio SHALL support virtual sensors, actuators and cockpit widgets bound to declared signals. | Bind widgets and verify invalid signals produce unknown state. | V-STU-SDV-004 | DRAFT | NOT RUN |
| STU-TEST-001 | Verification | Studio SHALL provide scenarios, assertions, expected results, execution records and traceable test IDs. | Execute passing and failing tests and inspect report linkage. | V-STU-TEST-001 | DRAFT | NOT RUN |
| STU-TEST-002 | Verification | Studio SHALL separate candidate, simulated, physical and independent evidence. | Review evidence classification and reject unsupported acceptance. | V-STU-TEST-002 | TESTED | INTERNAL REVIEW |
| STU-TEST-003 | Verification | Studio SHALL provide admitted SIL, MIL and HIL adapter interfaces. | Qualify each separately using authorized isolated environments. | V-STU-TEST-003 | DRAFT | NOT RUN |
| STU-TEST-004 | Verification | Studio SHALL support regression comparison and exportable evidence packages. | Compare two runs and verify manifest and evidence hashes. | V-STU-TEST-004 | DRAFT | NOT RUN |
| STU-DATA-001 | Projects | Studio SHALL save portable versioned projects locally with validation and migration. | Save/load round trip and reject unsupported versions. | V-STU-DATA-001 | TESTED | INTERNAL TEST |
| STU-DATA-002 | Projects | Studio SHALL preserve data ownership and default-deny external transmission. | Run offline workflow and inspect network behavior. | V-STU-DATA-002 | DRAFT | NOT RUN |
| STU-DATA-003 | Projects | Studio SHALL provide project recovery, snapshots, retention controls and explicit export. | Test recovery and configured deletion on synthetic data. | V-STU-DATA-003 | DRAFT | NOT RUN |
| STU-DATA-004 | Projects | Studio SHALL support authorized collaboration without mandatory cloud accounts. | Demonstrate local workflow and separately qualify shared workflow. | V-STU-DATA-004 | DRAFT | NOT RUN |
| STU-SAFE-001 | Trust | Physical integrations SHALL default to read-only and be excluded from ordinary simulation control paths. | Review interface separation and negative tests; no physical write in reference implementation. | V-STU-SAFE-001 | DRAFT | NOT RUN |
| STU-SAFE-002 | Trust | Studio SHALL NOT claim certified safety, cybersecurity or product acceptance without approved evidence. | Review release text and evidence links. | V-STU-SAFE-002 | DRAFT | NOT RUN |
| STU-SAFE-003 | Trust | Studio SHALL enforce resource budgets, data validation and least privilege for admitted extensions. | Test invalid and oversized inputs and independent boundary review. | V-STU-SAFE-003 | DRAFT | NOT RUN |
| STU-SAFE-004 | Trust | Studio SHALL record security and configuration events without exposing secrets or proprietary payloads unnecessarily. | Review audit records and redaction fixtures. | V-STU-SAFE-004 | DRAFT | NOT RUN |
| STU-SAFE-005 | Trust | AI features SHALL be optional, advisory and explicitly authorized for external data processing. | Verify disabled default and no action execution from model output. | V-STU-SAFE-005 | DRAFT | NOT RUN |
| STU-PERF-001 | Performance | Studio SHALL target 60 FPS on a qualified host and publish actual measurements. | Run repeatable workload on named host; report frame-time percentiles. | V-STU-PERF-001 | DRAFT | NOT RUN |
| STU-PERF-002 | Performance | Telemetry and simulation work SHALL not block normal UI interaction beyond qualified limits. | Measure latency under admitted load and report dropped samples. | V-STU-PERF-002 | DRAFT | NOT RUN |
| STU-PERF-003 | Performance | Studio SHALL publish supported platforms, resource limits and reproducible dependency versions. | Build clean on qualified host matrix; verify lockfiles and inventory. | V-STU-PERF-003 | DRAFT | NOT RUN |
| STU-DOC-001 | Delivery | Studio SHALL provide getting-started, user, developer, vendor, operations and verification documentation. | Independent walkthrough with recorded results. | V-STU-DOC-001 | DRAFT | NOT RUN |
| STU-DOC-002 | Delivery | Studio SHALL provide standalone virtual demo without physical hardware or mandatory cloud. | Disconnect network after approved local setup and perform demo. | V-STU-DOC-002 | DRAFT | NOT RUN |
| STU-DOC-003 | Delivery | Studio SHALL provide feature status labels distinguishing planned, prototype, verified and released. | Review feature catalog against test evidence. | V-STU-DOC-003 | TESTED | INTERNAL REVIEW |
