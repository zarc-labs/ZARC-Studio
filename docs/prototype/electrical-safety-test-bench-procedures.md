# PRO-014 — Electrical safety and test-bench procedures (definition only)

Task: PRO-014 "Prepare electrical safety and test-bench procedures." Requirement STU-SAFE-001, feature
STU-FEAT-034.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md) adopts PRO-014 as a
documentation-only deliverable. **No bench exists, no qualified personnel are engaged, and no procedure in
this document has been executed. Physical qualification remains open.** These are procedures that WOULD be
followed when a bench exists; they are definitions, not executed procedures, and they authorize nothing.

## 1. Scope

Applies to a future physical prototype bench per PRO-001 (three zonal controller nodes, one gateway, sensing/
actuation periphery, power distribution). It does not apply to any virtual surface, simulation run or software
task in this repository.

## 2. Pre-energisation checklist (definition)

1. Confirm the bench configuration (nodes, links, periphery mapping) matches the recorded PRO-001 definition.
2. Verify insulation/resistance between supply rails and chassis before first energisation (equipment: PRO-011
   insulation/resistance tester category).
3. Verify fuse ratings and current limits per node against the declared supply category (PRO-005).
4. Confirm emergency-stop reach and function before any supply is enabled.
5. Confirm isolation transformer / safety isolation where the supply category requires it.
6. Record the checklist with the exact bench configuration bytes and revision (evidence discipline per
   docs/verification.md).

## 3. Supervised operation procedure (definition)

1. Only qualified personnel operate the bench; no operation is performed or claimed in this wave.
2. Energise one node at a time; observe supply current against the declared limit.
3. Record observed communication events (sender/receiver/channel) using the measurement event model
   (lab/measurement.mjs observed-event schema) as the trace basis for PRO-011 bus-analyser categories.
4. Stop immediately on any out-of-range observation, abnormal thermal rise (PRO-011 thermal category) or
   e-stop actuation; record the negative result without alteration.
5. De-energise, discharge and verify zero energy before touching any conductor.

## 4. Documentation and evidence (definition)

- Every executed step (when a bench exists) is recorded with configuration bytes, revision, timestamps and
  operator identity; negative results are recorded without alteration.
- Evidence is bound to the exact inputs used (digest discipline), consistent with the repository's evidence
  protocol.
- No verdict is promoted by this document; product acceptance stays NOT RUN and requirement authority stays
  DRAFT.

## 5. Honesty statement

This document is a definition of procedures. It does not describe executed procedures, does not qualify any
bench, personnel or hardware, and does not replace any standard, regulation or qualified safety process.
Physical qualification remains open.