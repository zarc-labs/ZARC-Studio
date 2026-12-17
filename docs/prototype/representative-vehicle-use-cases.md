# PRO-004 — Representative vehicle use cases (definition only)

Task: PRO-004 "Define representative vehicle use cases." Requirement STU-DOC-002.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md). **No physical prototype is
procured, built, or used. Physical qualification remains open.** These use cases are definitions derived from
the admitted virtual reference; none is executed on hardware and none is a safety or performance claim.

## 1. Derivation

Use cases mirror the six declared virtual services of the EV zonal reference (`lab/domain.mjs`): motion
(Motion coordinator, speed m/s), drive (Virtual traction, acceleration m/s²), steer (Virtual steering, ratio),
brake (Virtual braking, ratio), energy (Energy model, kWh) and pose (Position model, m). Each use case states
the trigger, the expected virtual behaviour, and what physical validation would additionally require.

## 2. Use cases

### UC-1 Low-speed motion coordination
- Trigger: driver speed request within the declared range (0–90 m/s in the measurement catalog; use-case bound
  to low speed).
- Virtual behaviour: motion service publishes speed; drive/steer/brake/energy/pose consume motion as
  prerequisite.
- Physical validation would require: recorded invocation order on the three zonal nodes (C-1), measured
  per-node load (C-2), and signal mapping checks (C-4). UNVERIFIED.

### UC-2 Traction demand and limit
- Trigger: acceleration request above the virtual traction envelope.
- Virtual behaviour: drive service clamps to the declared traction limit (4.1 in the EV preset).
- Physical validation would require: periphery channel mapping (C-4) and clamp behaviour evidence. UNVERIFIED.

### UC-3 Braking intervention
- Trigger: brake request with motion active.
- Virtual behaviour: brake service reduces the brake ratio; motion reflects the change.
- Physical validation would require: actuation channel evidence and safety review (C-5) before any physical
  actuation. UNVERIFIED.

### UC-4 Steering actuation
- Trigger: steering ratio request.
- Virtual behaviour: steer service publishes the ratio consumed by motion.
- Physical validation would require: 1:1 signal mapping and range checks (C-4). UNVERIFIED.

### UC-5 Energy accounting
- Trigger: sustained motion demand.
- Virtual behaviour: energy service integrates consumption in kWh.
- Physical validation would require: correlation with a physical energy measurement (C-6, SIM-037 —
  hardware-excluded, remains open). UNVERIFIED.

### UC-6 Position tracking
- Trigger: motion and steering inputs over a declared path.
- Virtual behaviour: pose service integrates position in m.
- Physical validation would require: position correlation evidence (C-6). UNVERIFIED.

## 3. Boundaries

- No use case is executed, demonstrated or accepted; PRO-035 (physical demonstration acceptance) is
  hardware-excluded.
- Use cases reference virtual signals and virtual behaviour only; no physical actuation, sensing or vehicle
  operation is described as performed.

Physical qualification remains open.