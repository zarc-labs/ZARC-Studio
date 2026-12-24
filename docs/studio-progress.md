# Task progress

Derived from `requirements/tasks.json` by `python tools/tasks.py --generate`.
Counts are computed from the register, never typed by hand. Implementation,
verification and acceptance progress are reported separately because they are
different claims; blocked and not-applicable work is excluded from both.

| Measure | Count |
|---|---|
| Tasks imported from the directive | 1207 |
| Not started | 4 |
| In progress | 0 |
| Implemented, not yet tested | 1111 |
| Tested | 82 |
| Verified | 0 |
| Awaiting independent review | 0 |
| Accepted | 0 |
| Blocked | 9 |
| Not applicable | 1 |

## What each status count is backed by

The three populations below are different questions, and the register answers
them differently. A status is a recorded claim; a revision is an addressable
commit; a recorded path is an `evidence` entry that resolves to a file in this
checkout. Read the row label, not the status name, to know what is being claimed.

| Population | Tasks | with a full 40-hex revision | with a recorded evidence entry on disk | with its planned artefact on disk |
|---|---|---|---|---|
| At `IMPLEMENTED` | 1111 | 908 | 0 (none permitted) | 1050 |
| At `TESTED` | 82 | 14 | 79 | 10 |

**Known inconsistency (recorded, not resolved).** A `TESTED` status is a stronger
claim than `IMPLEMENTED`, yet it is the weaker-evidenced population in this register:
most `TESTED` rows name no full commit revision, while the majority of `IMPLEMENTED`
rows already have their planned artefact on disk. `IMPLEMENTED` carries no recorded
evidence at all by rule — the validator refuses evidence on a status that claims
nothing was executed — so the comparison is between a planned artefact that exists
and a recorded result that is not pinned to a revision. `docs/governance.md` states
this openly rather than presenting either column as readiness. The gap is not closed
by re-labelling rows: it needs the actual revisions and evidence runs recorded by the
people who performed them, and no agent may invent them. Until then, readiness figures
quoted from this page name which of the three populations they use.

## By phase

| Phase | Tasks | Implemented or better | Blocked | Not started |
|---|---|---|---|---|
| 0. MASTER EXECUTION INSTRUCTIONS | 20 | 20 | 0 | 0 |
| PHASE 1 — REPOSITORY AUDIT AND RECONCILIATION | 30 | 29 | 0 | 0 |
| PHASE 2 — REQUIREMENTS BASELINE AND GOVERNANCE | 30 | 30 | 0 | 0 |
| PHASE 3 — GLOBAL COMPETITIVE BENCHMARKING | 30 | 30 | 0 | 0 |
| PHASE 4 — PLATFORM ARCHITECTURE | 30 | 30 | 0 | 0 |
| PHASE 5 — PROFESSIONAL DESKTOP USER INTERFACE | 45 | 45 | 0 | 0 |
| PHASE 6 — WORKSPACE AND PROJECT MANAGEMENT | 22 | 22 | 0 | 0 |
| PHASE 7 — REQUIREMENTS STUDIO | 32 | 32 | 0 | 0 |
| PHASE 8 — VEHICLE ARCHITECTURE STUDIO | 34 | 34 | 0 | 0 |
| PHASE 9 — SOURCE CODE DEVELOPMENT STUDIO | 35 | 35 | 0 | 0 |
| PHASE 10 — BUILD AND TOOLCHAIN STUDIO | 32 | 32 | 0 | 0 |
| PHASE 11 — HARDWARE AND TARGET STUDIO | 26 | 24 | 1 | 1 |
| PHASE 12 — DEBUG AND TRACE STUDIO | 35 | 34 | 0 | 1 |
| PHASE 13 — VEHICLE NETWORK STUDIO | 42 | 42 | 0 | 0 |
| PHASE 14 — DIAGNOSTICS STUDIO | 23 | 23 | 0 | 0 |
| PHASE 15 — MEASUREMENT AND CALIBRATION STUDIO | 39 | 39 | 0 | 0 |
| PHASE 16 — SIMULATION AND VIRTUAL ECU STUDIO | 39 | 38 | 1 | 0 |
| PHASE 17 — TEST AND VALIDATION STUDIO | 42 | 41 | 1 | 0 |
| PHASE 18 — TIMING AND PERFORMANCE ANALYSIS STUDIO | 20 | 20 | 0 | 0 |
| PHASE 19 — FUNCTIONAL SAFETY STUDIO | 29 | 29 | 0 | 0 |
| PHASE 20 — DEFENSIVE CYBERSECURITY STUDIO | 32 | 32 | 0 | 0 |
| PHASE 21 — SDV APPLICATION AND SERVICE STUDIO | 32 | 32 | 0 | 0 |
| PHASE 22 — EVIDENCE AND ARTIFACT STUDIO | 38 | 38 | 0 | 0 |
| PHASE 23 — DATA ENGINEERING AND ANALYTICS STUDIO | 20 | 20 | 0 | 0 |
| PHASE 24 — COLLABORATION AND ENTERPRISE STUDIO | 22 | 22 | 0 | 0 |
| PHASE 25 — AI ENGINEERING ASSISTANT | 28 | 28 | 0 | 0 |
| PHASE 26 — EXTENSION SDK AND MARKETPLACE | 30 | 30 | 0 | 0 |
| PHASE 27 — COMMAND-LINE INTERFACE AND AUTOMATION | 25 | 25 | 0 | 0 |
| PHASE 28 — STANDARDS AND INTEROPERABILITY | 40 | 40 | 0 | 0 |
| PHASE 29 — REPORTING AND DOCUMENTATION | 33 | 33 | 0 | 0 |
| PHASE 30 — PLATFORM PACKAGING AND DISTRIBUTION | 26 | 26 | 0 | 0 |
| PHASE 31 — PRODUCT PERFORMANCE AND RELIABILITY | 35 | 34 | 0 | 1 |
| PHASE 32 — LICENSING AND COST OPTIMIZATION | 16 | 16 | 0 | 0 |
| PHASE 33 — CI/CD AND RELEASE ENGINEERING | 34 | 34 | 0 | 0 |
| PHASE 34 — PHYSICAL PROTOTYPE AND DEMONSTRATION | 36 | 30 | 5 | 1 |
| PHASE 35 — GLOBAL PRODUCT HARDENING | 34 | 34 | 0 | 0 |
| PHASE 36 — FINAL END-TO-END ACCEPTANCE | 32 | 31 | 1 | 0 |
| PHASE 37 — FINAL REPOSITORY SYNCHRONIZATION AND RELEASE | 34 | 34 | 0 | 0 |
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
| Controlled requirements referenced | 68 / 71 |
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

- None: every remaining task is either started, blocked or waiting on a dependency.

## Blockers

- HW-026 — DEFERRED FROM BASELINE — External gate: requires physical hardware that is not present in this workspace; platform support stays unverified until a target is on a bench.
- SIM-037 — DEFERRED FROM BASELINE — Virtual-to-physical correlation requires recorded measurements from real hardware; physical qualification is out of scope per mission section 62 and no physical bench infrastructure exists in this repository (docs/virtual-ecu-review-phase-j.md sections 5.2 and 6.9 defer it explicitly; sibling task PRO-031 carries the same external gate). No implementation exists to record.
- TST-019 — DEFERRED FROM BASELINE — External gate: physical hardware testing requires target hardware and a bench.
- PRO-017 — DEFERRED FROM BASELINE — External gate: building a representative zonal architecture requires purchased modules and bench hardware.
- PRO-028 — DEFERRED FROM BASELINE — External gate: integrating actual hardware requires the hardware to be procured and present.
- PRO-029 — DEFERRED FROM BASELINE — External gate: requires physical hardware that is not present in this workspace; hardware verification cannot be simulated.
- PRO-030 — DEFERRED FROM BASELINE — External gate: hardware-in-the-loop testing requires HIL fixtures and vehicle-level hardware.
- PRO-031 — DEFERRED FROM BASELINE — External gate: virtual-to-physical correlation requires recorded measurements from real hardware.
- ACC-029 — DEFERRED FROM BASELINE — External gate: repeating acceptance on hardware requires the physical system.
