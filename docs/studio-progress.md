# Task progress

Derived from `requirements/tasks.json` by `python tools/tasks.py --generate`.
Counts are computed from the register, never typed by hand. Implementation,
verification and acceptance progress are reported separately because they are
different claims; blocked and not-applicable work is excluded from both.

| Measure | Count |
|---|---|
| Tasks imported from the directive | 1207 |
| Not started | 86 |
| In progress | 5 |
| Implemented, not yet tested | 1011 |
| Tested | 82 |
| Verified | 0 |
| Awaiting independent review | 0 |
| Accepted | 0 |
| Blocked | 22 |
| Not applicable | 1 |

## By phase

| Phase | Tasks | Implemented or better | Blocked | Not started |
|---|---|---|---|---|
| 0. MASTER EXECUTION INSTRUCTIONS | 20 | 20 | 0 | 0 |
| PHASE 1 — REPOSITORY AUDIT AND RECONCILIATION | 30 | 29 | 0 | 0 |
| PHASE 2 — REQUIREMENTS BASELINE AND GOVERNANCE | 30 | 30 | 0 | 0 |
| PHASE 3 — GLOBAL COMPETITIVE BENCHMARKING | 30 | 30 | 0 | 0 |
| PHASE 4 — PLATFORM ARCHITECTURE | 30 | 30 | 0 | 0 |
| PHASE 5 — PROFESSIONAL DESKTOP USER INTERFACE | 45 | 45 | 0 | 0 |
| PHASE 6 — WORKSPACE AND PROJECT MANAGEMENT | 22 | 21 | 0 | 1 |
| PHASE 7 — REQUIREMENTS STUDIO | 32 | 32 | 0 | 0 |
| PHASE 8 — VEHICLE ARCHITECTURE STUDIO | 34 | 32 | 0 | 2 |
| PHASE 9 — SOURCE CODE DEVELOPMENT STUDIO | 35 | 33 | 0 | 2 |
| PHASE 10 — BUILD AND TOOLCHAIN STUDIO | 32 | 22 | 0 | 9 |
| PHASE 11 — HARDWARE AND TARGET STUDIO | 26 | 14 | 1 | 11 |
| PHASE 12 — DEBUG AND TRACE STUDIO | 35 | 19 | 0 | 15 |
| PHASE 13 — VEHICLE NETWORK STUDIO | 42 | 37 | 0 | 5 |
| PHASE 14 — DIAGNOSTICS STUDIO | 23 | 22 | 0 | 1 |
| PHASE 15 — MEASUREMENT AND CALIBRATION STUDIO | 39 | 38 | 0 | 1 |
| PHASE 16 — SIMULATION AND VIRTUAL ECU STUDIO | 39 | 36 | 3 | 0 |
| PHASE 17 — TEST AND VALIDATION STUDIO | 42 | 41 | 1 | 0 |
| PHASE 18 — TIMING AND PERFORMANCE ANALYSIS STUDIO | 20 | 18 | 0 | 2 |
| PHASE 19 — FUNCTIONAL SAFETY STUDIO | 29 | 20 | 0 | 9 |
| PHASE 20 — DEFENSIVE CYBERSECURITY STUDIO | 32 | 32 | 0 | 0 |
| PHASE 21 — SDV APPLICATION AND SERVICE STUDIO | 32 | 30 | 0 | 2 |
| PHASE 22 — EVIDENCE AND ARTIFACT STUDIO | 38 | 38 | 0 | 0 |
| PHASE 23 — DATA ENGINEERING AND ANALYTICS STUDIO | 20 | 19 | 0 | 1 |
| PHASE 24 — COLLABORATION AND ENTERPRISE STUDIO | 22 | 21 | 1 | 0 |
| PHASE 25 — AI ENGINEERING ASSISTANT | 28 | 28 | 0 | 0 |
| PHASE 26 — EXTENSION SDK AND MARKETPLACE | 30 | 30 | 0 | 0 |
| PHASE 27 — COMMAND-LINE INTERFACE AND AUTOMATION | 25 | 25 | 0 | 0 |
| PHASE 28 — STANDARDS AND INTEROPERABILITY | 40 | 40 | 0 | 0 |
| PHASE 29 — REPORTING AND DOCUMENTATION | 33 | 33 | 0 | 0 |
| PHASE 30 — PLATFORM PACKAGING AND DISTRIBUTION | 26 | 17 | 1 | 8 |
| PHASE 31 — PRODUCT PERFORMANCE AND RELIABILITY | 35 | 32 | 0 | 3 |
| PHASE 32 — LICENSING AND COST OPTIMIZATION | 16 | 12 | 2 | 2 |
| PHASE 33 — CI/CD AND RELEASE ENGINEERING | 34 | 33 | 1 | 0 |
| PHASE 34 — PHYSICAL PROTOTYPE AND DEMONSTRATION | 36 | 22 | 6 | 7 |
| PHASE 35 — GLOBAL PRODUCT HARDENING | 34 | 31 | 2 | 1 |
| PHASE 36 — FINAL END-TO-END ACCEPTANCE | 32 | 29 | 3 | 0 |
| PHASE 37 — FINAL REPOSITORY SYNCHRONIZATION AND RELEASE | 34 | 27 | 1 | 4 |
| MANDATORY ENGINEERING CONTROL FILES | 25 | 25 | 0 | 0 |

## Planning traceability

Planned references are prospective: they record what a task must realise,
which check a completed task must pass and which artefact a completed run
must leave behind. They are counted apart from executed tests, recorded
results and approvals, which they can never stand in for. A task that no
controlled requirement covers argues both disposition dimensions instead of
leaving a blank.

| Measure | Count |
|---|---|
| Tasks naming a controlled requirement | 763 / 1207 |
| Tasks arguing both disposition dimensions | 444 / 1207 |
| Tasks naming a controlled feature | 570 / 1207 |
| Tasks with a planned acceptance check | 1207 / 1207 |
| Tasks with planned evidence artefacts | 1207 / 1207 |
| Controlled requirements referenced | 67 / 71 |
| Controlled features referenced | 29 / 39 |

## Planning coverage by phase

| Phase | Tasks | Requirement links | Dispositions | Feature links |
|---|---|---|---|---|
| 0. MASTER EXECUTION INSTRUCTIONS | 20 | 11 | 9 | 10 |
| PHASE 1 — REPOSITORY AUDIT AND RECONCILIATION | 30 | 0 | 30 | 0 |
| PHASE 2 — REQUIREMENTS BASELINE AND GOVERNANCE | 30 | 30 | 0 | 30 |
| PHASE 3 — GLOBAL COMPETITIVE BENCHMARKING | 30 | 0 | 30 | 0 |
| PHASE 4 — PLATFORM ARCHITECTURE | 30 | 29 | 1 | 24 |
| PHASE 5 — PROFESSIONAL DESKTOP USER INTERFACE | 45 | 41 | 4 | 21 |
| PHASE 6 — WORKSPACE AND PROJECT MANAGEMENT | 22 | 22 | 0 | 20 |
| PHASE 7 — REQUIREMENTS STUDIO | 32 | 31 | 1 | 20 |
| PHASE 8 — VEHICLE ARCHITECTURE STUDIO | 34 | 33 | 1 | 25 |
| PHASE 9 — SOURCE CODE DEVELOPMENT STUDIO | 35 | 10 | 25 | 8 |
| PHASE 10 — BUILD AND TOOLCHAIN STUDIO | 32 | 13 | 19 | 8 |
| PHASE 11 — HARDWARE AND TARGET STUDIO | 26 | 4 | 22 | 4 |
| PHASE 12 — DEBUG AND TRACE STUDIO | 35 | 6 | 29 | 3 |
| PHASE 13 — VEHICLE NETWORK STUDIO | 42 | 17 | 25 | 8 |
| PHASE 14 — DIAGNOSTICS STUDIO | 23 | 7 | 16 | 5 |
| PHASE 15 — MEASUREMENT AND CALIBRATION STUDIO | 39 | 15 | 24 | 8 |
| PHASE 16 — SIMULATION AND VIRTUAL ECU STUDIO | 39 | 23 | 16 | 14 |
| PHASE 17 — TEST AND VALIDATION STUDIO | 42 | 18 | 24 | 6 |
| PHASE 18 — TIMING AND PERFORMANCE ANALYSIS STUDIO | 20 | 5 | 15 | 2 |
| PHASE 19 — FUNCTIONAL SAFETY STUDIO | 29 | 6 | 23 | 6 |
| PHASE 20 — DEFENSIVE CYBERSECURITY STUDIO | 32 | 17 | 15 | 17 |
| PHASE 21 — SDV APPLICATION AND SERVICE STUDIO | 32 | 22 | 10 | 20 |
| PHASE 22 — EVIDENCE AND ARTIFACT STUDIO | 38 | 24 | 14 | 23 |
| PHASE 23 — DATA ENGINEERING AND ANALYTICS STUDIO | 20 | 15 | 5 | 10 |
| PHASE 24 — COLLABORATION AND ENTERPRISE STUDIO | 22 | 16 | 6 | 16 |
| PHASE 25 — AI ENGINEERING ASSISTANT | 28 | 15 | 13 | 15 |
| PHASE 26 — EXTENSION SDK AND MARKETPLACE | 30 | 30 | 0 | 13 |
| PHASE 27 — COMMAND-LINE INTERFACE AND AUTOMATION | 25 | 18 | 7 | 15 |
| PHASE 28 — STANDARDS AND INTEROPERABILITY | 40 | 35 | 5 | 32 |
| PHASE 29 — REPORTING AND DOCUMENTATION | 33 | 18 | 15 | 8 |
| PHASE 30 — PLATFORM PACKAGING AND DISTRIBUTION | 26 | 24 | 2 | 24 |
| PHASE 31 — PRODUCT PERFORMANCE AND RELIABILITY | 35 | 28 | 7 | 7 |
| PHASE 32 — LICENSING AND COST OPTIMIZATION | 16 | 16 | 0 | 13 |
| PHASE 33 — CI/CD AND RELEASE ENGINEERING | 34 | 33 | 1 | 26 |
| PHASE 34 — PHYSICAL PROTOTYPE AND DEMONSTRATION | 36 | 34 | 2 | 26 |
| PHASE 35 — GLOBAL PRODUCT HARDENING | 34 | 11 | 23 | 8 |
| PHASE 36 — FINAL END-TO-END ACCEPTANCE | 32 | 31 | 1 | 27 |
| PHASE 37 — FINAL REPOSITORY SYNCHRONIZATION AND RELEASE | 34 | 34 | 0 | 31 |
| MANDATORY ENGINEERING CONTROL FILES | 25 | 21 | 4 | 17 |

## Next unblocked tasks

Priority order, dependencies verified. Code written but never executed does
not unblock a dependant, so a prerequisite counts only once it is tested;
a task is not tested until a recorded command has passed.

- PRJ-014 (P0/P1) — Implement project migration.
- SAF-011 (P0/P2) — Implement safety mechanism modeling.
- SAF-012 (P0/P2) — Implement FMEA workflows.
- SAF-013 (P0/P2) — Implement FMEDA workflows.
- SAF-015 (P0/P2) — Implement dependent failure analysis.
- SAF-016 (P0/P2) — Implement safety metric calculation support.
- SAF-019 (P0/P2) — Implement safety case management.
- SAF-025 (P0/P2) — Implement applicable SOTIF workflow support.
- SAF-027 (P0/P2) — Implement safety approval authorization.
- SAF-028 (P0/P2) — Validate safety calculations using documented reference cases.

## Blockers

- HW-026 — External gate: requires physical hardware that is not present in this workspace; platform support stays unverified until a target is on a bench.
- SIM-030 — ASAM OSI cannot be admitted in this repository yet: requirements/standards-applicability.json STD-028 is REVIEW_REQUIRED with no selected schema version, no admitted implementation and no provider fixtures; docs/standards-applicability-matrix-phase-l.md section 6.6 records every OSI feature unsupported pending an ASAM licence, schema version pin and independent provider fixtures. External gates; no implementation exists to record.
- SIM-031 — ASAM XIL cannot be admitted in this repository yet: requirements/standards-applicability.json STD-024 is REVIEW_REQUIRED with no selected version, no admitted implementation and no test-provider fixtures; docs/standards-applicability-matrix-phase-l.md section 6.2 records every XIL feature unsupported pending an ASAM licence, version pin, provider selection and independent fixtures. External gates; no implementation exists to record.
- SIM-037 — Virtual-to-physical correlation requires recorded measurements from real hardware; physical qualification is out of scope per mission section 62 and no physical bench infrastructure exists in this repository (docs/virtual-ecu-review-phase-j.md sections 5.2 and 6.9 defer it explicitly; sibling task PRO-031 carries the same external gate). No implementation exists to record.
- TST-019 — External gate: physical hardware testing requires target hardware and a bench.
- COL-019 — S
- PKG-011 — External gate: signed installation packages need an authorized code-signing identity and key custody; neither exists.
- LIC-003 — External gate: license compatibility is a legal determination and no licence authority has reviewed the inventory.
- LIC-016 — External gate: distribution license obligations before release need a legal review that has not been commissioned.
- CI-026 — External gate: release artifact signing needs key material provisioned by the owner.
- PRO-014 — External gate: electrical-safety and test-bench procedures require qualified personnel and a real bench; neither is available.
- PRO-017 — External gate: building a representative zonal architecture requires purchased modules and bench hardware.
- PRO-028 — External gate: integrating actual hardware requires the hardware to be procured and present.
- PRO-029 — External gate: requires physical hardware that is not present in this workspace; hardware verification cannot be simulated.
- PRO-030 — External gate: hardware-in-the-loop testing requires HIL fixtures and vehicle-level hardware.
- PRO-031 — External gate: virtual-to-physical correlation requires recorded measurements from real hardware.
- QA-008 — External gate: the licensing review needs a named legal owner; none has been assigned.
- QA-033 — External gate: independent assessments must be requested from a named external assessor; none has been engaged.
- ACC-023 — External gate: a signed evidence package needs an authorized signer; signing material is not available.
- ACC-024 — External gate: independent verification needs a named independent verifier; the agent cannot supply independent evidence.
- ACC-029 — External gate: repeating acceptance on hardware requires the physical system.
- REL-019 — External gate: signed artifact manifests need an authorized signing identity; signing material is not available to the agent.
