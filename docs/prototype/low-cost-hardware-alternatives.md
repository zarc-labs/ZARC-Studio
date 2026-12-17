# PRO-006 — Low-cost hardware alternatives (category-level definition only)

Task: PRO-006 "Identify low-cost hardware alternatives." Requirement STU-PERF-003, feature STU-FEAT-009.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md). **No physical prototype is
procured, built, or used. Physical qualification remains open.** Alternatives are identified at category level
with honest availability and qualification boundaries; no vendor, model, price or availability claim is made.

## 1. Alternative categories

| Virtual element | Primary category (PRO-005) | Low-cost alternative category | Honest boundary |
|---|---|---|---|
| Zonal controller nodes | General-purpose single-board computer tier | Education/hero-board tier (small microcontroller or single-board computer) | Alternative is a category, not a board; no availability, lead time or qualification claimed. |
| Network gateway | Managed/unmanaged switch tier | Unmanaged small switch tier | Category-level; no throughput, isolation or safety qualification claimed. |
| Sensing periphery | Motion/position/force sensing tiers | Low-cost digital sensing tiers (e.g., hobby-grade encoders/imu classes) | Category-level; accuracy, range and environmental limits unverified. |
| Actuation periphery | Small actuation tiers | Low-cost hobby actuation tiers | Category-level; force/torque and safety interlocks unverified. |
| Power distribution | Regulated bench supply tier | Low-cost adjustable supply tier | Category-level; ripple, isolation and protection unverified. |
| Safety equipment | Bench safety equipment tier | Minimal bench safety kit tier | Category-level; no safety certification claimed for any tier. |
| Instrumentation | Measurement instrument tiers | Low-cost entry measurement tiers | Category-level; accuracy, bandwidth and calibration status unverified. |

## 2. Availability and qualification boundaries (honest)

- **Availability**: not verified for any category. No stock, lead time, region or vendor is stated; the
  repository holds no supply-chain data and none is invented.
- **Qualification**: every alternative starts unqualified, consistent with `docs/hardware-compatibility-
  inventory.md` (all candidates NOT QUALIFIED). No alternative is admitted, selected or tested.
- **Safety**: no alternative implies any electrical, functional-safety or EMC qualification; PRO-014 procedures
  remain definitions until a bench and qualified personnel exist.
- **Cost**: no price is stated; cost class is only "low-cost category" relative to the primary category, which
  is itself a category and not a quote.

## 3. Relationship to performance requirement

STU-PERF-003 (startup performance budgets, owner decision 9) budgets are proposals from the existing
performance harness; the low-cost categories above are *not* claimed to meet any budget. Any performance
comparison would require physical measurements that do not exist (SIM-037 hardware-excluded).

Physical qualification remains open.