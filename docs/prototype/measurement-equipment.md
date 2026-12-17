# PRO-011 — Required measurement equipment (category-level definition only)

Task: PRO-011 "Identify required measurement equipment." Requirement STU-SAFE-001, feature STU-FEAT-034.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md). **No physical prototype is
procured, built, or used. Physical qualification remains open.** Equipment is identified by category and
measurement purpose only; this document is tied to the virtual-to-physical correlation task SIM-037, which is
hardware-excluded and remains open. No instrument is owned, calibrated, used or qualified.

## 1. Equipment categories and measurement purposes

| Category | Measurement purpose | Tied virtual element |
|---|---|---|
| Oscilloscope / logic analyser | Signal timing, edge and level observation on periphery channels | Six declared signal identities (speed, acceleration, steering, brake, energy, position). |
| Bus analyser (CAN/class) | Observed communication events, sender/receiver/channel per PRO-014 trace model | Declared network links between zonal nodes. |
| Regulated bench power supply | Supply voltage/current setting and limits per node | Per-node power boundary (PRO-001 §3). |
| Current clamp / shunt + DAQ | Current and power consumption per node | Energy service (kWh) and compute-load objectives (PRO-002 O-2). |
| Data-acquisition (DAQ) front end | Sampled physical values bound to signal identities | Signal mapping objective (PRO-002 O-4). |
| Thermal imaging / contact thermometer | Node temperature during supervised operation | PRO-014 bench safety procedures. |
| Insulation/resistance tester | Pre-energisation isolation checks | PRO-014 electrical safety procedures. |

## 2. Relationship to SIM-037 (virtual-to-physical correlation)

SIM-037 is hardware-excluded (owner decision 11 excluded list) and remains open. The equipment categories
above are what *would* be required to correlate virtual signal values with physical measurements when hardware
exists. Until then:

- No correlation evidence exists; no correlation is claimed.
- The virtual measurement surfaces (lab/measurement.mjs eventTimeline/compareRuns) remain virtual-only.
- Any future correlation must follow the existing measurement quality taxonomy (valid/invalid/stale/missing/
  unavailable/disconnected/unknown/unverified) and record provenance honestly.

## 3. Honesty boundaries

- No instrument model, vendor, accuracy, bandwidth, calibration status or price is stated; categories only.
- No equipment is procured, owned, calibrated or operated (decision 11).
- Measurement purposes are definitions of what would be measured, not executed measurements.

Physical qualification remains open.