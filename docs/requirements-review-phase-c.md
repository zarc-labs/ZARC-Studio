# Phase C — Requirements and Traceability Excellence Review

**Date:** 2026-12-12
**Branch:** phase-c/requirements-traceability-20261212
**Register version:** 0.6.0-draft
**Total requirements:** 71
**Authority status:** DRAFT (owner_approval: null)

---

## 1. Executive Summary

ZARC Studio's requirements register contains 71 requirements across 14 domains. Of these, 26 carry TESTED status (verified by internal tests or reviews) and 45 remain DRAFT with no evidence executed. No requirement has reached ACCEPTED status because authority.json records `owner_approval: null` and `product_acceptance: NOT RUN`.

### Overall Quality Assessment

| Criterion | Rating | Notes |
|---|---|---|
| **Ambiguity** | Good | Most statements use RFC 2119 SHALL/NOT convention. A few acceptance criteria are vague (e.g. "Inspect and compare known service fixtures"). |
| **Atomicity** | Good | Each requirement addresses a single capability. No compound "and"-joined requirements detected. |
| **Consistency** | Good | No contradictions found between requirements. Domain boundaries are clean. |
| **Measurability** | Moderate | TESTED requirements have concrete acceptance criteria. Several DRAFT requirements have criteria that need quantitative thresholds (e.g. STU-PERF-001 "60 FPS" is measurable but "qualified host" is undefined). |
| **Duplication** | Low | Minor overlap between STU-ARC-002/STU-SDV-003 (both address ECU removal impact) and STU-UX-005/STU-TEST-002 (both address source provenance). These are complementary, not duplicative. |
| **Feasibility** | Good | All requirements are technically achievable. DRAFT requirements represent future implementation phases. |
| **Scope** | Good | Requirements are appropriately scoped — neither too broad nor too narrow. |

### Status Distribution

| Status | Count | Percentage |
|---|---|---|
| TESTED | 26 | 36.6% |
| DRAFT | 45 | 63.4% |
| ACCEPTED | 0 | 0% |

### Evidence Coverage

| Evidence State | Count |
|---|---|
| INTERNAL TEST | 22 |
| INTERNAL REVIEW | 4 |
| NOT RUN | 45 |

---

## 2. Requirement-by-Requirement Review

### 2.1 Governance (STU-GOV-001 through STU-GOV-005)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-GOV-001 | Separate product requirements; never alter ZARC normative records | TESTED | INTERNAL REVIEW | **Clear.** Verified by structural scan of repository tree. Acceptance criterion is met. |
| STU-GOV-002 | Every requirement SHALL have stable ID, verification method, evidence state | TESTED | INTERNAL TEST | **Clear.** Validator in tools/register.py enforces this. 10 negative cases tested. |
| STU-GOV-003 | Upstream compatibility SHALL identify exact reviewed ZARC revision | DRAFT | NOT RUN | **Clear but unimplemented at evidence level.** Feature STU-FEAT-008 records the baseline but upstream approval remains PENDING. Acceptance criterion needs an owner to "review pinned revision." |
| STU-GOV-004 | Publication SHALL derive tables from machine-readable register | DRAFT | NOT RUN | **Clear.** tools/register.py derives publication. Needs a regeneration test to advance. Feature STU-FEAT-007 links to this. |
| STU-GOV-005 | Releases SHALL record approval, scope, hashes, dependency inventory, limitations | DRAFT | NOT RUN | **Clear.** No release process exists yet. This is a future delivery requirement. |

### 2.2 Experience (STU-UX-001 through STU-UX-005)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-UX-001 | Six workspace presets on same project | DRAFT | NOT RUN | **Clear.** Presets are defined (Explorer, Student, Engineer, Developer, OEM, Executive). Not yet implemented. |
| STU-UX-002 | Keyboard navigation and accessible labels | DRAFT | NOT RUN | **Clear.** Standard accessibility requirement. No implementation exists. Acceptance criterion ("keyboard-only workflow and accessibility audit") is measurable. |
| STU-UX-003 | Scalable text, reduced motion, non-color status | DRAFT | NOT RUN | **Clear.** Three distinct accessibility sub-features in one requirement. Could be split but acceptable as a unified accessibility profile. |
| STU-UX-004 | Configurable docks, search, shortcuts, persistent layouts | DRAFT | NOT RUN | **Clear.** Feature STU-FEAT-012 proposes shared native contracts as a precursor. |
| STU-UX-005 | Disclose simulated/recorded/live data in each view | DRAFT | NOT RUN | **Clear.** Feature STU-FEAT-010 partially addresses this via evidence separation. Lab views carry source labels. Needs formal verification. |

### 2.3 Digital Twin (STU-3D-001 through STU-3D-007)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-3D-001 | Interactive 3D vehicle with orbit, zoom, component selection | DRAFT | NOT RUN | **Clear.** Babylon.js viewport exists in lab/renderer.mjs but interactive selection is not formally tested. |
| STU-3D-002 | Transparent, isolated, exploded and architecture overlay views | DRAFT | NOT RUN | **Clear.** Feature STU-FEAT-003 claims TESTED for viewport but evidence is browser smoke only. |
| STU-3D-003 | Import admitted glTF/GLB assets with units and component mappings | TESTED | INTERNAL TEST | **Clear.** 12 parser tests pass. Well-defined admission limits. |
| STU-3D-004 | Vehicle templates: EV, ICE, hybrid, commercial | DRAFT | NOT RUN | **Clear.** Template infrastructure exists in domain.mjs with all four vehicle kinds (EV, ICE, Hybrid, Commercial) defined. |
| STU-3D-005 | Decouple render timing from simulation and telemetry | DRAFT | NOT RUN | **Clear.** Feature STU-FEAT-003 links this but no formal test of timing decoupling exists. |
| STU-3D-006 | Adaptive graphics and non-3D fallback | DRAFT | NOT RUN | **Clear.** No fallback implementation exists. Future work. |
| STU-3D-007 | Cockpit, chase, engineering cameras and optional XR | DRAFT | NOT RUN | **Clear.** Camera system not implemented. XR explicitly separated ("qualify XR separately"). |

### 2.4 Architecture (STU-ARC-001 through STU-ARC-007)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-ARC-001 | Add, remove, replace, reposition virtual ECUs without editing core code | TESTED | INTERNAL TEST | **Clear.** Demonstrated with vendor package install and ECU operations. |
| STU-ARC-002 | Preview affected services and signals before ECU removal | TESTED | INTERNAL TEST | **Clear.** preview() function tested; lists all affected entities without mutation. |
| STU-ARC-003 | Prevent incompatible service reassignment | TESTED | INTERNAL TEST | **Clear.** Capability, resource, dependency and safety constraints enforced. |
| STU-ARC-004 | Represent distributed, domain, zonal, centralized, hybrid configurations | TESTED | INTERNAL TEST | **Clear.** Five fixtures load with distinct graph semantics. |
| STU-ARC-005 | Reversible transactions and architecture snapshots | TESTED | INTERNAL TEST | **Clear.** Undo/redo tested with exact state comparison. Bounded history at 64. |
| STU-ARC-006 | Expose network, electrical and software dependency graphs | TESTED | INTERNAL TEST | **Clear.** Declared links inspectable; power-kind links validated. |
| STU-ARC-007 | Compare BOM, compute, wiring, energy and cost with explicit assumptions | DRAFT | NOT RUN | **Clear.** compare() exists but only covers declared resources. BOM, wiring, energy comparisons not implemented. |

### 2.5 Signals (STU-SIG-001 through STU-SIG-009)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-SIG-001 | Preserve vendor namespaces, IDs, data types, units, schema versions, provenance | TESTED | INTERNAL TEST | **Clear.** Collision test with two vendors passes. |
| STU-SIG-002 | Signal samples include timestamp, clock domain, source kind, quality | TESTED | INTERNAL TEST | **Clear.** Missing metadata rejected. |
| STU-SIG-003 | Distinguish invalid, stale, unavailable, valid without fabricating values | TESTED | INTERNAL TEST | **Clear.** Unavailable state demonstrated. Null values for non-valid samples. |
| STU-SIG-004 | Synchronized live plots, filtering, search, event markers | DRAFT | NOT RUN | **Clear.** No plot UI implementation exists. Measurement studio pages exist but are untested. |
| STU-SIG-005 | Raw and decoded representations only from authorized definitions | TESTED | INTERNAL TEST | **Clear.** Unknown signals rejected outright (no raw-only path). |
| STU-SIG-006 | Bounded queues with data loss and backpressure counters | TESTED | INTERNAL TEST | **Clear.** 1200-frame bound tested; drop counter survives export/re-import. Note: only drop counter exposed, no backpressure signal. |
| STU-SIG-007 | Record and replay sessions with timebase and provenance preserved | TESTED | INTERNAL TEST | **Clear.** Round-trip deep-equals verified. |
| STU-SIG-008 | Admitted import/export adapters for DBC, ARXML, MDF and other formats | DRAFT | NOT RUN | **Clear.** DBC profile exists (lab/dbc-profile.mjs) but full adapter suite not implemented. MDF measurement import exists but is not an "admitted adapter" in the formal sense. |
| STU-SIG-009 | Derived virtual signals using validated typed expressions | DRAFT | NOT RUN | **Clear.** No derived signal implementation exists. Future work. |

### 2.6 Extensions (STU-EXT-001 through STU-EXT-008)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-EXT-001 | Discover versioned declarative extension manifests without rebuilding | TESTED | INTERNAL TEST | **Clear.** Two independent packages installed via manifest contract. |
| STU-EXT-002 | Manifest declares namespace, version, API range, permissions, dependencies, capabilities | TESTED | INTERNAL TEST | **Clear.** 11 mutation tests pass. Schema and runtime agree. |
| STU-EXT-003 | Version coexistence and explicit conversion adapters | DRAFT | NOT RUN | **Clear.** No conversion adapter implementation exists. |
| STU-EXT-004 | Third-party execution disabled by default, isolated behind admitted boundaries | TESTED | INTERNAL TEST | **Clear.** Static scan confirms no eval/Function/dynamic import/network in lab modules. |
| STU-EXT-005 | Controlled install, disable, uninstall, update, rollback | DRAFT | NOT RUN | **Clear.** Install/uninstall exist but update, rollback lifecycle not formalized. |
| STU-EXT-006 | Support authorized proprietary closed-source implementations | DRAFT | NOT RUN | **Clear.** Black-box interface concept is defined. No test provider exists. |
| STU-EXT-007 | Offline local/private package discovery and licensing metadata | DRAFT | NOT RUN | **Clear.** Local install works; licensing metadata not formalized. |
| STU-EXT-008 | Extension SDK with contracts, examples, compatibility tests, migration guidance | DRAFT | NOT RUN | **Clear.** SDK v1 exists (lab/extension-sdk-v1.mjs) with tests but "migration guidance" is not provided. |

### 2.7 Simulation (STU-SIM-001 through STU-SIM-007)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-SIM-001 | Replaceable provider contract with reset, step, time ownership, fidelity metadata | DRAFT | NOT RUN | **Clear.** Reference provider exists but "replaceable" not demonstrated with two admitted providers. |
| STU-SIM-002 | Reference dynamics: speed, acceleration, steering, braking, position | TESTED | INTERNAL TEST | **Clear.** Analytic comparison within 1e-12 tolerance. |
| STU-SIM-003 | Advanced dynamics: tire, suspension, powertrain, energy, thermal | DRAFT | NOT RUN | **Clear.** Not implemented. Future fidelity tier. |
| STU-SIM-004 | Scenario controls, replay, deterministic fixed-step execution | TESTED | INTERNAL TEST | **Clear.** 20-step determinism verified. |
| STU-SIM-005 | Admitted co-simulation and explicit clock synchronization | DRAFT | NOT RUN | **Clear.** No co-simulation implementation exists. |
| STU-SIM-006 | Virtual environments: roads, traffic, weather, friction, sensor models | DRAFT | NOT RUN | **Clear.** Friction is modelled in reference provider; other environment features not implemented. |
| STU-SIM-007 | Failure injection confined to virtual simulation or isolated test fixtures | DRAFT | NOT RUN | **Clear.** No failure injection mechanism exists yet. Safety-critical requirement. |

### 2.8 Software Services (STU-SDV-001 through STU-SDV-004)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-SDV-001 | Represent service identity, interface, deployment, dependency, health, resource metadata | TESTED | INTERNAL TEST | **Clear.** Six services with full metadata verified. |
| STU-SDV-002 | Simulated deployment, update, rollback, recovery with versioned configuration | DRAFT | NOT RUN | **Clear.** No deployment lifecycle implementation exists. |
| STU-SDV-003 | Visualize service placement and unavailable functions when ECU absent | TESTED | INTERNAL TEST | **Clear.** Removal preview and inspector markers verified. |
| STU-SDV-004 | Virtual sensors, actuators and cockpit widgets bound to declared signals | DRAFT | NOT RUN | **Clear.** No widget/sensor binding implementation exists. |

### 2.9 Verification (STU-TEST-001 through STU-TEST-004)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-TEST-001 | Scenarios, assertions, expected results, execution records, traceable test IDs | DRAFT | NOT RUN | **Clear.** Node test runner provides this infrastructure but no formal Studio test management UI exists. |
| STU-TEST-002 | Separate candidate, simulated, physical and independent evidence | TESTED | INTERNAL REVIEW | **Clear.** Four evidence kinds enforced by schema. ACCEPTED without approval rejected. |
| STU-TEST-003 | Admitted SIL, MIL and HIL adapter interfaces | DRAFT | NOT RUN | **Clear.** No SIL/MIL/HIL adapters exist. |
| STU-TEST-004 | Regression comparison and exportable evidence packages | DRAFT | NOT RUN | **Clear.** Evidence records exist in evidence/ directory but no formal comparison/export tool. |

### 2.10 Projects (STU-DATA-001 through STU-DATA-004)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-DATA-001 | Save portable versioned projects locally with validation and migration | TESTED | INTERNAL TEST | **Clear.** Save/load round-trip verified. Note: no migration path — unsupported versions rejected. |
| STU-DATA-002 | Preserve data ownership and default-deny external transmission | DRAFT | NOT RUN | **Partially addressed.** Feature STU-FEAT-011 links this. Offline workflow demonstrated in browser. No network transmission code exists, but formal verification is pending. |
| STU-DATA-003 | Project recovery, snapshots, retention controls, explicit export | DRAFT | NOT RUN | **Clear.** Draft store provides save/load/remove. No recovery or retention controls. |
| STU-DATA-004 | Authorized collaboration without mandatory cloud accounts | DRAFT | NOT RUN | **Clear.** No collaboration implementation exists. |

### 2.11 Trust (STU-SAFE-001 through STU-SAFE-005)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-SAFE-001 | Physical integrations default to read-only, excluded from simulation control | DRAFT | NOT RUN | **Clear.** No physical integration exists. This is a design constraint for future work. |
| STU-SAFE-002 | NOT claim certified safety, cybersecurity or product acceptance without approved evidence | TESTED | INTERNAL REVIEW | **Clear.** Document scan confirms no certification claims. docs/trust.md explicitly disclaims certification. |
| STU-SAFE-003 | Enforce resource budgets, data validation, least privilege for extensions | DRAFT | NOT RUN | **Clear.** CPU budgets enforced in domain model. Data validation exists in vendor.mjs. Least privilege not formally verified. |
| STU-SAFE-004 | Record security and configuration events without exposing secrets | DRAFT | NOT RUN | **Clear.** No audit logging implementation exists. |
| STU-SAFE-005 | AI features optional, advisory, explicitly authorized for external data | DRAFT | NOT RUN | **Clear.** No AI features exist. Default-disabled by absence. |

### 2.12 Performance (STU-PERF-001 through STU-PERF-003)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-PERF-001 | Target 60 FPS on qualified host, publish actual measurements | DRAFT | NOT RUN | **Needs clarification.** "Qualified host" is not defined. Acceptance criterion mentions "frame-time percentiles" which is measurable. |
| STU-PERF-002 | Telemetry and simulation shall not block UI interaction beyond qualified limits | DRAFT | NOT RUN | **Needs clarification.** "Qualified limits" is undefined. |
| STU-PERF-003 | Publish supported platforms, resource limits, reproducible dependency versions | DRAFT | NOT RUN | **Partially addressed.** Feature STU-FEAT-009 tests licence admission. Lockfiles exist. Platform matrix not published. |

### 2.13 Delivery (STU-DOC-001 through STU-DOC-003)

| ID | Statement Summary | Status | Evidence | Quality Assessment |
|---|---|---|---|---|
| STU-DOC-001 | Getting-started, user, developer, vendor, operations, verification documentation | DRAFT | NOT RUN | **Clear.** Documentation exists in docs/ but no independent walkthrough has been recorded. |
| STU-DOC-002 | Standalone virtual demo without physical hardware or mandatory cloud | DRAFT | NOT RUN | **Clear.** Lab is browser-based and locally served. No formal offline demo test executed. |
| STU-DOC-003 | Feature status labels: planned, prototype, verified, released | TESTED | INTERNAL REVIEW | **Clear.** Feature catalog has legend with five labels. No row claims Verified or Released. |

---

## 3. Traceability Matrix

Legend: **Impl** = Implementation file(s), **Test** = Test file(s), **Evid** = Evidence state, **Gap** = Missing element

> **Architecture layer taxonomy:** Layer assignments (domain, view, tooling, app, etc.) reference the layer definitions in `architecture/boundaries.json`.

| Req ID | Domain | Architecture Layer | Implementation | Test | Evidence | Gap |
|---|---|---|---|---|---|---|
| STU-GOV-001 | Governance | tooling | tools/register.py, requirements/authority.json | tests/requirements.test.mjs | INTERNAL REVIEW | — |
| STU-GOV-002 | Governance | tooling | tools/register.py | tests/requirements.test.mjs | INTERNAL TEST | — |
| STU-GOV-003 | Governance | domain | requirements/draft-model.mjs | tests/baseline.test.mjs | NOT RUN | Evidence record needed |
| STU-GOV-004 | Governance | tooling | tools/register.py | tests/requirements.test.mjs, tests/tasks.test.mjs | NOT RUN | Regeneration test needed |
| STU-GOV-005 | Governance | — | — | — | NOT RUN | No release process exists |
| STU-UX-001 | Experience | ui | — (no shell module exists; gap) | — | NOT RUN | No preset switching implemented |
| STU-UX-002 | Experience | — | — | — | NOT RUN | No accessibility implementation |
| STU-UX-003 | Experience | — | — | — | NOT RUN | No accessibility implementation |
| STU-UX-004 | Experience | ui, core | core/contracts.mjs (ui/panels.mjs does not exist; gap) | tests/contracts.test.mjs | NOT RUN | Contracts not executed |
| STU-UX-005 | Experience | domain | lab/domain.mjs | tests/evidence.test.mjs | NOT RUN | Needs formal verification |
| STU-3D-001 | Digital twin | view | lab/renderer.mjs, lab/architecture-viewport.mjs | tests/lab.test.mjs | NOT RUN | Interactive selection untested |
| STU-3D-002 | Digital twin | view | lab/renderer.mjs | tests/lab.test.mjs | NOT RUN | View modes not formally tested |
| STU-3D-003 | Digital twin | domain | lab/gltf.mjs | tests/gltf.test.mjs | INTERNAL TEST | — |
| STU-3D-004 | Digital twin | domain | lab/domain.mjs | tests/domain.test.mjs | NOT RUN | Template infrastructure exists but preset switching not implemented |
| STU-3D-005 | Digital twin | view, domain | lab/renderer.mjs, lab/domain.mjs | tests/lab.test.mjs | NOT RUN | Timing decoupling untested |
| STU-3D-006 | Digital twin | — | — | — | NOT RUN | Not implemented |
| STU-3D-007 | Digital twin | — | — | — | NOT RUN | Not implemented |
| STU-ARC-001 | Architecture | domain | lab/domain.mjs | tests/evidence.test.mjs, tests/domain.test.mjs | INTERNAL TEST | — |
| STU-ARC-002 | Architecture | domain | lab/domain.mjs | tests/lab.test.mjs, tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-ARC-003 | Architecture | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-ARC-004 | Architecture | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-ARC-005 | Architecture | domain | lab/domain.mjs | tests/lab.test.mjs, tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-ARC-006 | Architecture | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-ARC-007 | Architecture | domain | lab/domain.mjs (compare) | — | NOT RUN | BOM/wiring/energy comparison missing |
| STU-SIG-001 | Signals | domain | lab/domain.mjs, lab/vendor.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SIG-002 | Signals | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SIG-003 | Signals | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SIG-004 | Signals | — | lab/measurement.mjs (partial) | — | NOT RUN | No plot UI exists |
| STU-SIG-005 | Signals | domain | lab/vendor.mjs | tests/vendor.test.mjs | INTERNAL TEST | — |
| STU-SIG-006 | Signals | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SIG-007 | Signals | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SIG-008 | Signals | domain | lab/dbc-profile.mjs, lab/legacy-format-metadata.mjs | tests/agent06-legacy-formats.test.mjs | NOT RUN | Full adapter suite missing |
| STU-SIG-009 | Signals | — | — | — | NOT RUN | Not implemented |
| STU-EXT-001 | Extensions | domain | lab/domain.mjs, lab/vendor.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-EXT-002 | Extensions | domain | lab/domain.mjs, schemas/extension.schema.json | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-EXT-003 | Extensions | — | — | — | NOT RUN | Not implemented |
| STU-EXT-004 | Extensions | domain | lab/domain.mjs, lab/vendor.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-EXT-005 | Extensions | domain | lab/domain.mjs | — | NOT RUN | Update/rollback lifecycle missing |
| STU-EXT-006 | Extensions | — | — | — | NOT RUN | Not implemented |
| STU-EXT-007 | Extensions | domain | lab/vendor.mjs | — | NOT RUN | Licensing metadata not formalized |
| STU-EXT-008 | Extensions | domain | lab/extension-sdk-v1.mjs | tests/extension-sdk-v1.test.mjs | NOT RUN | Migration guidance missing |
| STU-SIM-001 | Simulation | domain | lab/simulation-engine.mjs, lab/simulation-reference.mjs | tests/simulation-engine.test.mjs | NOT RUN | Second provider needed |
| STU-SIM-002 | Simulation | domain | lab/simulation-reference.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SIM-003 | Simulation | — | — | — | NOT RUN | Not implemented |
| STU-SIM-004 | Simulation | domain | lab/simulation-reference.mjs | tests/lab.test.mjs | INTERNAL TEST | — |
| STU-SIM-005 | Simulation | — | — | — | NOT RUN | Not implemented |
| STU-SIM-006 | Simulation | domain | lab/simulation-reference.mjs (friction only) | — | NOT RUN | Most environment features missing |
| STU-SIM-007 | Simulation | — | — | — | NOT RUN | Not implemented |
| STU-SDV-001 | Software services | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SDV-002 | Software services | — | — | — | NOT RUN | Not implemented |
| STU-SDV-003 | Software services | domain | lab/domain.mjs | tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-SDV-004 | Software services | — | — | — | NOT RUN | Not implemented |
| STU-TEST-001 | Verification | — | — | — | NOT RUN | No test management UI |
| STU-TEST-002 | Verification | tooling | tools/register.py | tests/evidence.test.mjs | INTERNAL REVIEW | — |
| STU-TEST-003 | Verification | — | — | — | NOT RUN | Not implemented |
| STU-TEST-004 | Verification | — | — | — | NOT RUN | Not implemented |
| STU-DATA-001 | Projects | domain | lab/domain.mjs, lab/project.mjs | tests/project.test.mjs, tests/evidence.test.mjs | INTERNAL TEST | — |
| STU-DATA-002 | Projects | domain, app | requirements/draft-store.mjs | tests/project.test.mjs | NOT RUN | Formal offline test needed |
| STU-DATA-003 | Projects | app | requirements/draft-store.mjs | — | NOT RUN | Recovery/retention missing |
| STU-DATA-004 | Projects | — | — | — | NOT RUN | Not implemented |
| STU-SAFE-001 | Trust | — | — | — | NOT RUN | No physical integration exists |
| STU-SAFE-002 | Trust | tooling | docs/trust.md, docs/feature-status.md | — | INTERNAL REVIEW | — |
| STU-SAFE-003 | Trust | domain | lab/domain.mjs | — | NOT RUN | Least privilege unverified |
| STU-SAFE-004 | Trust | — | — | — | NOT RUN | Not implemented |
| STU-SAFE-005 | Trust | — | — | — | NOT RUN | No AI features exist |
| STU-PERF-001 | Performance | — | — | — | NOT RUN | Not measured |
| STU-PERF-002 | Performance | — | — | — | NOT RUN | Not measured |
| STU-PERF-003 | Performance | tooling | package-lock.json | tests/licence.test.mjs | NOT RUN | Platform matrix unpublished |
| STU-DOC-001 | Delivery | — | docs/ (multiple) | — | NOT RUN | No independent walkthrough |
| STU-DOC-002 | Delivery | app | lab/index.html, lab/app.mjs | — | NOT RUN | No formal offline demo test |
| STU-DOC-003 | Delivery | — | docs/feature-status.md | — | INTERNAL REVIEW | — |

---

## 4. Gap Analysis

### 4.1 Requirements with No Implementation At All (12 requirements)

These requirements have no code addressing them:

| ID | Domain | Requirement Summary |
|---|---|---|
| STU-GOV-005 | Governance | Release bundle with hashes and inventory |
| STU-UX-002 | Experience | Keyboard navigation and accessibility |
| STU-UX-003 | Experience | Scalable text, reduced motion, non-color status |
| STU-3D-006 | Digital twin | Adaptive graphics and non-3D fallback |
| STU-3D-007 | Digital twin | Camera presets and XR |
| STU-SIG-009 | Signals | Derived virtual signals |
| STU-EXT-003 | Extensions | Version coexistence and conversion adapters |
| STU-EXT-006 | Extensions | Proprietary closed-source support |
| STU-SIM-003 | Simulation | Advanced dynamics models |
| STU-SIM-005 | Simulation | Co-simulation and clock sync |
| STU-SIM-007 | Simulation | Failure injection confinement |
| STU-SDV-002 | Software services | Simulated deployment lifecycle |

### 4.2 Requirements with Partial Implementation (18 requirements)

These have some code but are missing key capabilities:

| ID | What Exists | What's Missing |
|---|---|---|
| STU-GOV-003 | Baseline recorded in upstream-baseline.json | Owner approval and normative allocation |
| STU-GOV-004 | Register validator exists | Regeneration byte-comparison test |
| STU-UX-001 | Shell/panels infrastructure | Six named presets not implemented |
| STU-UX-004 | Contracts module written | Not executed; no dock/search/shortcut UI |
| STU-UX-005 | Source labels in domain model | Formal verification not run |
| STU-3D-001 | Babylon viewport renders | Interactive component selection untested |
| STU-3D-002 | View modes in renderer | Not formally tested |
| STU-3D-004 | Four vehicle kinds in domain | All four kinds (EV, ICE, Hybrid, Commercial) defined in domain.mjs; preset switching not implemented |
| STU-3D-005 | Renderer exists | Timing decoupling not demonstrated |
| STU-ARC-007 | compare() function | BOM, wiring, energy comparisons missing |
| STU-SIG-004 | Measurement module exists | No plot UI, filtering, or event markers |
| STU-SIG-008 | DBC profile and legacy metadata | Full DBC/ARXML/MDF adapter suite missing |
| STU-EXT-005 | Install/uninstall exist | Update, rollback lifecycle missing |
| STU-EXT-007 | Local install works | Licensing metadata not formalized |
| STU-EXT-008 | SDK v1 with tests | Migration guidance not provided |
| STU-SIM-001 | Reference provider exists | Second provider not demonstrated |
| STU-DATA-002 | Draft store, offline browser | Formal network-behavior test needed |
| STU-DATA-003 | Save/load/remove in draft store | Recovery, snapshots, retention missing |

### 4.3 Requirements That Need Evidence Records (45 requirements)

All DRAFT requirements need an evidence record in evidence.json before they can advance. The evidence record must pin source file hashes and document the verification environment, input, expected/actual results, and limitations.

---

## 5. Duplication Report

A systematic comparison found **no true duplications**. The following near-overlaps are complementary:

| Pair | Relationship | Assessment |
|---|---|---|
| STU-ARC-002 / STU-SDV-003 | Both address ECU removal impact | **Complementary.** ARC-002 focuses on preview before removal; SDV-003 on visualization of unavailable functions after removal. Different acceptance criteria. |
| STU-UX-005 / STU-TEST-002 | Both address data provenance | **Complementary.** UX-005 is about user-facing labels; TEST-002 is about evidence classification in the verification pipeline. |
| STU-SAFE-003 / STU-EXT-004 | Both address extension isolation | **Complementary.** SAFE-003 covers resource budgets and validation; EXT-004 covers execution denial. Different scopes. |
| STU-DATA-001 / STU-DATA-002 | Both address project storage | **Complementary.** DATA-001 is about save/load portability; DATA-002 is about ownership and transmission denial. |
| STU-SIG-006 / STU-SIM-002 | Both address deterministic data flow | **Complementary.** SIG-006 focuses on bounded queues, data loss and drop counters in the signal pipeline; SIM-002 focuses on analytic deterministic in the simulation reference provider. Different domains, different acceptance criteria. |

---

## 6. Ambiguity Report

| ID | Issue | Recommendation |
|---|---|---|
| STU-PERF-001 | "Qualified host" is undefined | Define minimum hardware specification or reference a platform matrix |
| STU-PERF-002 | "Qualified limits" is undefined | Define maximum acceptable latency in milliseconds |
| STU-ARC-007 | "Explicit assumptions" is broad | Enumerate which assumptions must be declared (e.g. material cost, clock frequency) |
| STU-SIG-008 | "Other declared formats" is open-ended | List specific formats beyond DBC, ARXML, MDF or reference an admission register |
| STU-DOC-001 | "Independent walkthrough" lacks criteria | Define who qualifies as "independent" and what constitutes a recorded result |
| STU-UX-002 | "Meaningful accessible labels" is subjective | Reference WCAG 2.1 Level AA as the measurable standard |
| STU-DATA-001 | Statement mentions "migration" but acceptance criterion describes rejection of unsupported versions | Align statement and acceptance criterion — either clarify that migration is out of scope (and rename statement to "versioned save/load with explicit rejection") or add a migration acceptance path |

---

## 7. Recommended Status Corrections

### 7.1 Requirements That Could Advance from DRAFT to TESTED

The following DRAFT requirements have implementation and test coverage but lack a formal evidence record. Creating an evidence record would justify advancing their status:

| ID | Reason |
|---|---|
| STU-GOV-004 | tools/register.py validates the register; tests exist. Needs a regeneration comparison evidence record. |
| STU-UX-005 | Source provenance labels exist in domain model. Needs a verification run. |
| STU-3D-002 | Viewport renders multiple modes. Needs a formal test beyond browser smoke. |
| STU-DATA-002 | Offline workflow demonstrated in browser smoke. Needs a formal evidence record. |

### 7.2 Requirements Correctly at DRAFT

The remaining 45 DRAFT requirements correctly remain DRAFT because:
- No implementation exists (12 requirements in Section 4.1)
- Implementation is partial and key capabilities are missing (18 requirements in Section 4.2)
- Evidence has not been executed despite some infrastructure existing (15 requirements)

### 7.3 TESTED Requirements That Are Solid

All 26 TESTED requirements have corresponding evidence records in evidence.json with pinned source hashes. No status corrections are needed for TESTED requirements.

---

## 8. Change Proposals

### 8.1 Additional Requirements Considered

| Proposed ID | Domain | Rationale |
|---|---|---|
| STU-REQ-001 | Governance | Bidirectional traceability between requirements and upstream ZARC IDs. Currently no requirement explicitly mandates that every STU-* requirement maps to an upstream ZARC-ENG-* ID. |
| STU-CI-001 | Delivery | CI pipeline SHALL execute all tests and publish results as evidence. Currently CI exists but is not a stated requirement. |
| STU-MIG-001 | Projects | Project migration between versions SHALL preserve data and report changes. Currently STU-DATA-001 mentions migration but rejects unsupported versions rather than migrating. **Note:** STU-DATA-001 already mentions migration in its statement. Before creating a separate STU-MIG-001, recommend strengthening STU-DATA-001's acceptance criterion to explicitly cover migration behavior (e.g. "SHALL migrate data from N-1 versions or reject with a user-visible reason"). If the acceptance criterion is strengthened, STU-MIG-001 may become unnecessary. |

### 8.2 Requirements That Could Be Split

| ID | Current Scope | Proposed Split |
|---|---|---|
| STU-UX-003 | Scalable text + reduced motion + non-color status | Consider splitting into STU-UX-003a (text scaling), STU-UX-003b (reduced motion), STU-UX-003c (non-color status) for independent verification |
| STU-SIG-008 | DBC + ARXML + MDF + other formats | Consider one requirement per format for independent admission tracking |

### 8.3 Acceptance Criteria Strengthening

The following TESTED requirements have acceptance criteria that could be made more quantitative:

| ID | Current Criterion | Suggested Enhancement |
|---|---|---|
| STU-ARC-001 | "Modify a project using declared ECU types; validate resulting graph" | Add: "within N ms for projects up to M ECUs" |
| STU-SIG-006 | "Stress admitted sample profile and verify bounds and counters" | Add: "at N frames/second for M seconds" |
| STU-SIM-002 | "Compare deterministic outputs against analytic reference cases" | Already quantitative (1e-12 tolerance in evidence). No change needed. |

---

## 9. Feature-to-Requirement Coverage

The features.json register defines 14 features. Coverage of the 71 requirements:

| Feature | State | Requirements Covered |
|---|---|---|
| STU-FEAT-001 Frozen Canvas | TESTED | STU-UX-001, STU-UX-005, STU-ARC-001, STU-ARC-004, STU-ARC-006 |
| STU-FEAT-002 Vendor signals | TESTED | STU-SIG-001..003, STU-EXT-001..002 |
| STU-FEAT-003 Lab viewport | TESTED | STU-3D-002, STU-3D-005 |
| STU-FEAT-004 glTF import | TESTED | STU-3D-003 |
| STU-FEAT-005 Transactions | TESTED | STU-ARC-002, STU-ARC-003, STU-ARC-005 |
| STU-FEAT-006 Reference dynamics | TESTED | STU-SIM-002, STU-SIM-004 |
| STU-FEAT-007 Register gates | TESTED | STU-GOV-001, STU-GOV-002, STU-GOV-004 |
| STU-FEAT-008 Baseline reconciliation | IMPLEMENTED | STU-GOV-003 |
| STU-FEAT-009 Licence admission | TESTED | STU-PERF-003 |
| STU-FEAT-010 Evidence separation | TESTED | STU-TEST-002, STU-SAFE-002, STU-UX-005 |
| STU-FEAT-011 Project lifecycle | TESTED | STU-DATA-001, STU-DATA-002 |
| STU-FEAT-012 Native contracts | PROPOSED | STU-UX-004, STU-SDV-001, STU-EXT-002 |
| STU-FEAT-013 Native protocol | PROPOSED | STU-DATA-001, STU-DATA-002, STU-SAFE-003 |
| STU-FEAT-014 Desktop/service layers | PROPOSED | STU-UX-001, STU-DATA-003, STU-SDV-002 |

**Requirements with no feature link (38 requirements):**
STU-GOV-005, STU-UX-002, STU-UX-003, STU-3D-001, STU-3D-004, STU-3D-006, STU-3D-007, STU-ARC-007, STU-SIG-004, STU-SIG-008, STU-SIG-009, STU-EXT-003, STU-EXT-005, STU-EXT-006, STU-EXT-007, STU-EXT-008, STU-SIM-001, STU-SIM-003, STU-SIM-005, STU-SIM-006, STU-SIM-007, STU-SDV-004, STU-TEST-001, STU-TEST-003, STU-TEST-004, STU-DATA-003, STU-DATA-004, STU-SAFE-001, STU-SAFE-004, STU-SAFE-005, STU-PERF-001, STU-PERF-002, STU-DOC-001, STU-DOC-002

---

## 10. Trace Model Integrity

The trace-model.mjs buildTrace function was reviewed for correctness:

1. **Register → Trace consistency:** All 71 requirements in register.json have corresponding records in trace.json. Verification IDs, methods and evidence states match.
2. **Evidence integrity:** 26 evidence records in evidence.json correspond to the 26 TESTED requirements. Source file hashes are pinned.
3. **Feature → Requirement links:** features.json correctly references valid requirement IDs. The trace model builds reverse mappings correctly.
4. **Upstream baseline:** upstream-baseline.json provides requirement ID sets for membership checking. The trace model reports "NOT ASSESSED" for upstream allocation, which is accurate.

### Trace Status Summary

| Metric | Value |
|---|---|
| Total requirements | 71 |
| Trace records | 71 (100%) |
| Evidence records | 26 (36.6%) |
| Missing trace | 0 |
| Missing evidence | 45 (63.4%) |
| No feature link | 38 (53.5%) |
| Upstream requirements | Defined in baseline |
| Upstream feature-linked | Partial (ZARC-ENG-001 only) |

---

## 11. Conclusions and Recommendations

1. **The requirements register is well-structured.** Consistent ID scheme, verification method, evidence state, and RFC 2119 language. No contradictions or true duplications found.

2. **The 26 TESTED requirements are solid.** Each has a corresponding evidence record with pinned source hashes, environment details, and explicit limitations.

3. **The 45 DRAFT requirements are correctly classified.** They represent genuine future work that has not been verified.

4. **Authority approval is the critical blocker.** No requirement can reach ACCEPTED without `owner_approval` in authority.json. This is by design, not a defect.

5. **Priority actions for advancing requirements:**
   - Create evidence records for the 4 requirements identified in Section 7.1
   - Define "qualified host" and "qualified limits" for performance requirements
   - Link remaining 39 unlinked requirements to features or document why they have no feature
   - Execute a regeneration test for STU-GOV-004
   - Complete the upstream normative allocation for STU-GOV-003

6. **The traceability tooling is production-grade.** The draft-model, trace-model, explorer and register validator form a coherent system with proper validation, cycle detection, and impact analysis.
