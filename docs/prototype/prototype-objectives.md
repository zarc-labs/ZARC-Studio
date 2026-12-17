# PRO-002 — Prototype objectives (definition only)

Task: PRO-002 "Define prototype objectives." Requirement STU-DOC-002.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md). **No physical prototype is
procured, built, or used. Physical qualification remains open.** These objectives are measurable-but-unverified
targets: each is stated so that it could be measured when hardware exists, and none is claimed as met.

## 1. Objective set (targets, not claims)

| # | Objective | Measurable quantity | Verification status |
|---|---|---|---|
| O-1 | The prototype runs the six declared virtual services (motion, drive, steer, brake, energy, pose) on physical zonal nodes with the same prerequisite order as the virtual reference. | Service invocation order matches `services[].requires`; no cycle. | UNVERIFIED — no hardware exists. |
| O-2 | Per-node compute load stays within the declared virtual CPU budgets (motion 2, drive 3, steer 2, brake 2, energy 1, pose 1 per assigned node). | Measured utilisation ≤ declared budget per node. | UNVERIFIED — budgets are virtual declarations, not physical measurements. |
| O-3 | Inter-zone communication respects the declared network topology (one segment per virtual link) with no undeclared route. | Observed traffic matches declared links; endpoint-disabled state maps to unavailability. | UNVERIFIED — no network hardware exists. |
| O-4 | Each physical periphery channel maps to exactly one virtual signal identity with the declared unit and range. | Channel-to-signal mapping is 1:1; range violations are flagged. | UNVERIFIED — no periphery hardware exists. |
| O-5 | The prototype is safe to energise under the defined bench procedures (PRO-014) when a bench exists. | Pre-energisation checklist completed; supervised operation recorded. | UNVERIFIED — no bench, no qualified personnel engaged. |
| O-6 | Virtual-to-physical correlation is achievable for the declared signals (SIM-037). | Correlation evidence per signal when physical measurements exist. | UNVERIFIED — SIM-037 is hardware-excluded and remains open. |

## 2. Measurement method (definition)

Each objective names the quantity that would be measured and the evidence that would be recorded. Measurement
equipment categories are defined in PRO-011 (docs/prototype/measurement-equipment.md); no equipment is owned,
calibrated or used. Methods are definitions of what would be done, not executed procedures.

## 3. Honesty boundaries

- No objective is a performance claim, a safety claim or a qualification.
- Budgets, ranges and topology come from the virtual reference and are proposals for physical targets, not
  measured physical values.
- Product acceptance remains NOT RUN; requirement authority (requirements/authority.json) stays DRAFT.

Physical qualification remains open.