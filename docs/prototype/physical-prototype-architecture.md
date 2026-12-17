# PRO-001 — Physical prototype architecture (definition only)

Task: PRO-001 "Define the physical prototype architecture." Requirement STU-ARC-001, feature STU-FEAT-001.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md) adopts PRO-001–006, PRO-011 and
PRO-014 as documentation-only deliverables. **No physical prototype is procured, built, or used. Physical
qualification remains open.** This document defines what a prototype architecture would be; it selects no
hardware, authorizes no build, and proves nothing about any physical system.

## 1. Source of the definition

The definition is derived from the admitted virtual reference architecture, not from any physical target:

- Vehicle class: EV (`lab/domain.mjs` types: mass 1850 kg, drag 0.29, traction 4.1).
- Architecture: zonal (`template('EV','zonal')`), three zonal controller nodes with service groups [0,1,2,2,0,0].
- Services: motion (Motion coordinator), drive (Virtual traction), steer (Virtual steering), brake
  (Virtual braking), energy (Energy model), pose (Position model); each service requires `motion` except motion.
- Links: network links from the first controller to each remaining controller; power links are declared in the
  project schema but the zonal template declares none.
- Validation invariants that a physical architecture would have to respect: unique identities, host capability
  `simulation`, per-ECU CPU budget, acyclic service prerequisites (domain admission rejects dependency cycles).

## 2. Target class (definition)

A representative zonal EV control prototype consisting of:

- **Three zonal controller nodes** mirroring the virtual reference: a front-zone node, a rear-zone node and a
  centre/dynamic node, each hosting the services the virtual mapping assigns to it (motion+pose, drive+steer,
  brake+energy respectively in the zonal grouping).
- **One central gateway/switch node** carrying the declared network topology between zones.
- **Actuation and sensing periphery** limited to what the six virtual services exercise: speed, acceleration,
  steering ratio, brake ratio, energy and position — each with a defined interface boundary (§3).

The target class is a *definition of shape*, not a board selection. No specific controller model, revision,
vendor, firmware or toolchain is admitted; `docs/hardware-compatibility-inventory.md` keeps every candidate
unqualified and this document adds no qualification.

## 3. Interface boundaries (definition)

| Boundary | Virtual source | Physical definition |
|---|---|---|
| Service prerequisite edges | `services[].requires` (acyclic) | Prerequisite-before-dependent invocation order across nodes; no cycle may be introduced. |
| Network links | `links[]` kind `network` | One declared inter-zone network segment per virtual link; endpoint-enabled state maps to link availability. |
| Power links | `links[]` kind `power` (schema-admitted, unused by the zonal template) | Declared power distribution boundary; the template declares none, so the prototype definition declares none beyond per-node supply. |
| Signal boundaries | `services[].signal` with unit and declared range | Each physical periphery channel maps to exactly one virtual signal identity; no signal is split or merged. |
| Host capability | ECU capability `simulation` | Physical nodes would need an admitted capability class before any service could be hosted; none is admitted here. |

## 4. What remains open

- Board/controller selection, revision, firmware, toolchain and configuration (CTL-011 inventory: all NOT QUALIFIED).
- Any electrical, mechanical, thermal or EMC qualification.
- Virtual-to-physical correlation (SIM-037 is hardware-excluded and remains open).
- Build, procurement, integration and demonstration (PRO-017/028/029/030/031/035 are hardware-excluded).

Every statement above is a definition. Physical qualification remains open.