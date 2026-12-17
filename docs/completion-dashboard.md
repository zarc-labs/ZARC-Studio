# Mission §63 — Mandatory completion dashboard

GENERATED FILE — do not edit by hand. Regenerate with `python tools/completion-dashboard.py`
(generator version 1.0). Machine-readable counts: `evidence/completion-dashboard.json`.

- Controlled inventory: `requirements/mission-inventory.json` v1.0, 1228 items, source SHA-256 `bb667e4cb3df2bef58b0a0aed0afce8a1d126e2e64a70f90ea3d29bd6d1a3719`
- Controlled domain mapping: `requirements/dashboard-domains.json` v1.0, 28 §63 domains, SHA-256 `f98e51e070491c2ca9686510b4871ab49211c7e702a90adfec5c9c6647b416bc`
- Generating tool: `tools/completion-dashboard.py` v1.0; the commit this generation was run at is recorded in `evidence/completion-dashboard.json` (`generated_by_commit`).

## Software completion by engineering domain

| Engineering domain | Required features | Implemented | Integrated | Verified | Remaining |
|---|---:|---:|---:|---:|---:|
| Rendering | 41 | 29 | 28\* | 10\* | 12 |
| Photorealistic visualization | 41 | 29 | 28\* | 10\* | 12 |
| Scene editing | 78 | 61 | 60\* | 45\* | 17 |
| Digital vehicle twin | 91 | 91 | 91\* | 5\* | 0 |
| Environment | 49 | 49 | 46\* | 45\* | 0 |
| Physics | 15 | 15 | 15\* | 13\* | 0 |
| Vehicle dynamics | 19 | 19 | 19\* | 12\* | 0 |
| Powertrain | 15 | 15 | 15\* | 15\* | 0 |
| Sensors | 71 | 67 | 67\* | 37\* | 4 |
| ADAS workflows | 15 | 15 | 15\* | 0\* | 0 |
| Scenario management | 23 | 23 | 23\* | 9\* | 0 |
| E/E architecture | 13 | 13 | 13\* | 13\* | 0 |
| Software architecture | 128 | 95 | 89\* | 46\* | 33 |
| Runtime integration | 55 | 46 | 46\* | 31\* | 9 |
| Interface integration | 10 | 8 | 8\* | 3\* | 2 |
| Communication | 38 | 33 | 33\* | 11\* | 5 |
| Measurement | 26 | 26 | 26\* | 14\* | 0 |
| Calibration | 15 | 15 | 15\* | 14\* | 0 |
| Diagnostics | 14 | 14 | 14\* | 10\* | 0 |
| Development environment | 78 | 68 | 66\* | 48\* | 10 |
| Virtual ECUs | 15 | 14 | 14\* | 14\* | 1 |
| Project management | 22 | 22 | 22\* | 20\* | 0 |
| Import/export | 17 | 14 | 14\* | 7\* | 3 |
| AI and plugins | 32 | 29 | 29\* | 26\* | 3 |
| Testing | 21 | 20 | 20\* | 20\* | 1 |
| Traceability | 9 | 9 | 9\* | 1\* | 0 |
| Performance | 43 | 39 | 39\* | 37\* | 4 |
| Packaging | 15 | 9 | 9\* | 5\* | 6 |

\* **Integrated** and **Verified** are PROXY columns pending owner confirmation (PROPOSED — owner confirmation pending). Integrated = IMPLEMENTED items whose inventory evidence cites an in-repo path. Verified = IMPLEMENTED items whose evidence cites executed-test evidence under `tests/` or `evidence/`. Neither column claims certification, qualification or owner acceptance; the full U4 semantics (Integrated = merged to main AND wired into the running application; Verified = executed-test evidence at an exact revision or owner acceptance) require an owner decision.

### Per-domain status breakdown (deduplicated within each domain)

| Engineering domain | Implemented | Partial | Deferred | Unassessed | Missing | Doc only | Mock | Completion % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Rendering | 29 | 5 | 7 | 0 | 0 | 0 | 0 | 70.7% |
| Photorealistic visualization | 29 | 5 | 7 | 0 | 0 | 0 | 0 | 70.7% |
| Scene editing | 61 | 2 | 15 | 0 | 0 | 0 | 0 | 78.2% |
| Digital vehicle twin | 91 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Environment | 49 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Physics | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Vehicle dynamics | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Powertrain | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Sensors | 67 | 0 | 4 | 0 | 0 | 0 | 0 | 94.4% |
| ADAS workflows | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Scenario management | 23 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| E/E architecture | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Software architecture | 95 | 0 | 33 | 0 | 0 | 0 | 0 | 74.2% |
| Runtime integration | 46 | 0 | 9 | 0 | 0 | 0 | 0 | 83.6% |
| Interface integration | 8 | 0 | 2 | 0 | 0 | 0 | 0 | 80.0% |
| Communication | 33 | 1 | 4 | 0 | 0 | 0 | 0 | 86.8% |
| Measurement | 26 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Calibration | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Diagnostics | 14 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Development environment | 68 | 0 | 10 | 0 | 0 | 0 | 0 | 87.2% |
| Virtual ECUs | 14 | 1 | 0 | 0 | 0 | 0 | 0 | 93.3% |
| Project management | 22 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Import/export | 14 | 0 | 3 | 0 | 0 | 0 | 0 | 82.4% |
| AI and plugins | 29 | 0 | 3 | 0 | 0 | 0 | 0 | 90.6% |
| Testing | 20 | 0 | 1 | 0 | 0 | 0 | 0 | 95.2% |
| Traceability | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Performance | 39 | 3 | 1 | 0 | 0 | 0 | 0 | 90.7% |
| Packaging | 9 | 0 | 6 | 0 | 0 | 0 | 0 | 60.0% |

## Caveats (disclosed, not hidden)

1. **Unmapped streams.** §56 streams with no §63 dashboard row carry 227 inventory items; they are reported below and are NOT counted in any domain row. Their disposition is an open owner decision:

| Stream | §56 responsibility | Items | Status breakdown |
|---|---|---:|---|
| 27 | UI/UX and accessibility | 76 | IMPLEMENTED: 74, PARTIAL: 1, DEFERRED: 1 |
| 29 | Engineering data platform | 15 | IMPLEMENTED: 15 |
| 32 | Security and dependency assurance | 13 | IMPLEMENTED: 11, DEFERRED: 2 |
| 36 | Documentation and examples | 20 | IMPLEMENTED: 19, DEFERRED: 1 |
| 37 | End-to-end demonstrations | 66 | IMPLEMENTED: 59, DEFERRED: 7 |
| 38 | Final independent engineering review | 37 | IMPLEMENTED: 24, PARTIAL: 4, DEFERRED: 9 |

2. **Composite-stream double-count rule (declared).** DECLARED DOUBLE-COUNT RULE (deduplication is per-domain): an inventory item whose stream is a composite id (e.g. '03/04') belongs to every constituent stream, and therefore counts once in EVERY dashboard domain that any of its constituent streams maps to. Within a single domain an item is counted exactly once. The same item may legitimately appear in two domain rows (e.g. stream '03/04' items count in both Rendering and Photorealistic visualization); this is disclosed in the generated dashboard caveats and in evidence/completion-dashboard.json (per-domain item id lists are materialized so any count can be audited).
   Cross-domain double-counted rows in this table: **80** (unique items in domain rows: 929; per-domain sums exceed unique coverage by this amount).

3. **Excluded sections.** Mission §62–§65 items (72 total: §62: 8, §63: 29, §64: 23, §65: 12) are process/reporting rules, not domain features, and are excluded from domain counts (§62 is reported in the physical-qualification section below).

4. **Column semantics.** Implemented/Remaining derive directly from inventory statuses. Integrated/Verified are documented proxies (see footnote); no inventory status maps 1:1 to them. Owner confirmation is pending.

## Physical qualification (reported separately — never derived from the software table above)

Mission §63: *"Report software completion and physical qualification separately."* The eight §62 boundary categories below are **NOT** qualified by any software evidence; virtual/simulated evidence never substitutes physical qualification (mission §62). U4 closure (2026-12-18) recorded all eight as DEFERRED with the exact remaining procedure, acceptance criteria and expected evidence.

| Item | Category | Inventory status | Closure disposition |
|---|---|---|---|
| S62-01 | Software implementation completion | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-02 | Software verification completion | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-03 | Virtual system validation | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-04 | External interoperability validation | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-05 | Physical hardware verification | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-06 | Independent safety assessment | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-07 | Regulatory qualification | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-08 | Production release approval | DEFERRED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |

No certification, qualification or owner acceptance is claimed anywhere in this dashboard.
