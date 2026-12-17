# PRO-003 — Prototype acceptance criteria framework (definition only)

Task: PRO-003 "Define prototype acceptance criteria." Requirement STU-DOC-002.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md). **No physical prototype is
procured, built, or used. Physical qualification remains open.** This framework defines what WOULD be verified
when hardware exists; it verifies nothing now and admits no verdict.

## 1. Criteria categories

| Category | What would be verified | Evidence that would be required |
|---|---|---|
| C-1 Functional | Each declared service executes on its assigned node with the virtual prerequisite order (O-1). | Recorded invocation traces per node, reviewed against `services[].requires`. |
| C-2 Compute | Measured per-node utilisation within declared budgets (O-2). | Measurement harness output per node, bound to exact configuration bytes. |
| C-3 Network | Declared topology respected; no undeclared route; endpoint-disabled maps to unavailable (O-3). | Captured traffic summaries per link, compared with declared links. |
| C-4 Signal mapping | 1:1 channel-to-signal mapping with declared unit/range (O-4). | Mapping table plus range-violation records. |
| C-5 Electrical safety | Bench procedures (PRO-014) followed: isolation, fusing, e-stop, supervised energisation (O-5). | Completed checklist, signed by qualified personnel, recorded with the bench configuration. |
| C-6 Correlation | Virtual-to-physical correlation per declared signal (O-6, SIM-037). | Correlation evidence per signal; SIM-037 remains hardware-excluded until physical measurements exist. |
| C-7 Reproducibility | Every criterion above is repeatable from the recorded configuration and evidence. | Re-execution from the exact recorded inputs; digest-bound evidence. |

## 2. Verdict rules (definition)

- A criterion may only be marked VERIFIED when its evidence exists, is repeatable, and is bound to the exact
  configuration and revision used.
- No criterion is VERIFIED in this wave; all are UNVERIFIED.
- Negative results are recorded without alteration (consistent with the QA-033/034 internal-assessment rule).
- Product acceptance stays NOT RUN; no requirement verdict changes (requirements/authority.json stays DRAFT).

## 3. Relationship to existing frameworks

The framework reuses the existing safety-validation planning pattern (docs/safety-validation-plan.md: goals,
methods REVIEW/ANALYSIS/SYNTHETIC_TEST, planned evidence references) and the evidence discipline of
docs/verification.md. It adds no new authority and no execution.

Physical qualification remains open.