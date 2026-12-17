# Mission §63 — Mandatory completion dashboard

GENERATED FILE — do not edit by hand. Regenerate with `python tools/completion-dashboard.py`
(generator version 1.0). Machine-readable counts: `evidence/completion-dashboard.json`.

- Controlled inventory: `requirements/mission-inventory.json` v1.0, 1228 items, source SHA-256 `88cd09a85bdafae7705fa9deeb2d413599da11ac384fc14b41fb9402a3f91642`
- Controlled domain mapping: `requirements/dashboard-domains.json` v1.0, 28 §63 domains, SHA-256 `f98e51e070491c2ca9686510b4871ab49211c7e702a90adfec5c9c6647b416bc`
- Generating tool: `tools/completion-dashboard.py` v1.0; the commit this generation was run at is recorded in `evidence/completion-dashboard.json` (`generated_by_commit`).

## Software completion by engineering domain

| Engineering domain | Required features | Implemented | Integrated | Verified | Remaining |
|---|---:|---:|---:|---:|---:|
| Rendering | 41 | 27 | 26\* | 8\* | 14 |
| Photorealistic visualization | 41 | 27 | 26\* | 8\* | 14 |
| Scene editing | 78 | 58 | 57\* | 43\* | 20 |
| Digital vehicle twin | 91 | 89 | 89\* | 3\* | 2 |
| Environment | 49 | 47 | 44\* | 43\* | 2 |
| Physics | 15 | 14 | 14\* | 12\* | 1 |
| Vehicle dynamics | 19 | 19 | 19\* | 12\* | 0 |
| Powertrain | 15 | 15 | 15\* | 15\* | 0 |
| Sensors | 71 | 65 | 65\* | 35\* | 6 |
| ADAS workflows | 15 | 15 | 15\* | 0\* | 0 |
| Scenario management | 23 | 23 | 23\* | 9\* | 0 |
| E/E architecture | 13 | 12 | 12\* | 12\* | 1 |
| Software architecture | 128 | 34 | 34\* | 18\* | 94 |
| Runtime integration | 55 | 42 | 42\* | 27\* | 13 |
| Interface integration | 10 | 7 | 7\* | 2\* | 3 |
| Communication | 38 | 28 | 28\* | 6\* | 10 |
| Measurement | 26 | 19 | 19\* | 7\* | 7 |
| Calibration | 15 | 15 | 15\* | 14\* | 0 |
| Diagnostics | 14 | 13 | 13\* | 9\* | 1 |
| Development environment | 78 | 48 | 46\* | 34\* | 30 |
| Virtual ECUs | 15 | 13 | 13\* | 13\* | 2 |
| Project management | 22 | 21 | 21\* | 19\* | 1 |
| Import/export | 17 | 7 | 7\* | 0\* | 10 |
| AI and plugins | 32 | 19 | 19\* | 16\* | 13 |
| Testing | 21 | 9 | 9\* | 9\* | 12 |
| Traceability | 9 | 9 | 9\* | 1\* | 0 |
| Performance | 43 | 17 | 17\* | 15\* | 26 |
| Packaging | 15 | 9 | 9\* | 5\* | 6 |

\* **Integrated** and **Verified** are PROXY columns pending owner confirmation (PROPOSED — owner confirmation pending). Integrated = IMPLEMENTED items whose inventory evidence cites an in-repo path. Verified = IMPLEMENTED items whose evidence cites executed-test evidence under `tests/` or `evidence/`. Neither column claims certification, qualification or owner acceptance; the full U4 semantics (Integrated = merged to main AND wired into the running application; Verified = executed-test evidence at an exact revision or owner acceptance) require an owner decision.

### Per-domain status breakdown (deduplicated within each domain)

| Engineering domain | Implemented | Partial | Deferred | Unassessed | Missing | Doc only | Mock | Completion % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Rendering | 27 | 6 | 6 | 0 | 2 | 0 | 0 | 65.9% |
| Photorealistic visualization | 27 | 6 | 6 | 0 | 2 | 0 | 0 | 65.9% |
| Scene editing | 58 | 13 | 5 | 0 | 2 | 0 | 0 | 74.4% |
| Digital vehicle twin | 89 | 0 | 0 | 0 | 2 | 0 | 0 | 97.8% |
| Environment | 47 | 2 | 0 | 0 | 0 | 0 | 0 | 95.9% |
| Physics | 14 | 1 | 0 | 0 | 0 | 0 | 0 | 93.3% |
| Vehicle dynamics | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Powertrain | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Sensors | 65 | 3 | 3 | 0 | 0 | 0 | 0 | 91.5% |
| ADAS workflows | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Scenario management | 23 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| E/E architecture | 12 | 1 | 0 | 0 | 0 | 0 | 0 | 92.3% |
| Software architecture | 34 | 17 | 14 | 59 | 4 | 0 | 0 | 26.6% |
| Runtime integration | 42 | 4 | 9 | 0 | 0 | 0 | 0 | 76.4% |
| Interface integration | 7 | 1 | 1 | 1 | 0 | 0 | 0 | 70.0% |
| Communication | 28 | 6 | 4 | 0 | 0 | 0 | 0 | 73.7% |
| Measurement | 19 | 1 | 0 | 0 | 6 | 0 | 0 | 73.1% |
| Calibration | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Diagnostics | 13 | 1 | 0 | 0 | 0 | 0 | 0 | 92.9% |
| Development environment | 48 | 9 | 4 | 16 | 0 | 1 | 0 | 61.5% |
| Virtual ECUs | 13 | 2 | 0 | 0 | 0 | 0 | 0 | 86.7% |
| Project management | 21 | 1 | 0 | 0 | 0 | 0 | 0 | 95.5% |
| Import/export | 7 | 6 | 3 | 0 | 1 | 0 | 0 | 41.2% |
| AI and plugins | 19 | 10 | 3 | 0 | 0 | 0 | 0 | 59.4% |
| Testing | 9 | 12 | 0 | 0 | 0 | 0 | 0 | 42.9% |
| Traceability | 9 | 0 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| Performance | 17 | 24 | 0 | 0 | 2 | 0 | 0 | 39.5% |
| Packaging | 9 | 0 | 6 | 0 | 0 | 0 | 0 | 60.0% |

## Caveats (disclosed, not hidden)

1. **Unmapped streams.** §56 streams with no §63 dashboard row carry 227 inventory items; they are reported below and are NOT counted in any domain row. Their disposition is an open owner decision:

| Stream | §56 responsibility | Items | Status breakdown |
|---|---|---:|---|
| 27 | UI/UX and accessibility | 76 | IMPLEMENTED: 63, PARTIAL: 12, DEFERRED: 1 |
| 29 | Engineering data platform | 15 | IMPLEMENTED: 12, PARTIAL: 3 |
| 32 | Security and dependency assurance | 13 | IMPLEMENTED: 8, PARTIAL: 3, DEFERRED: 2 |
| 36 | Documentation and examples | 20 | IMPLEMENTED: 13, PARTIAL: 5, DEFERRED: 1, MISSING: 1 |
| 37 | End-to-end demonstrations | 66 | IMPLEMENTED: 52, PARTIAL: 12, DEFERRED: 2 |
| 38 | Final independent engineering review | 37 | PARTIAL: 7, DEFERRED: 1, UNASSESED: 29 |

2. **Composite-stream double-count rule (declared).** DECLARED DOUBLE-COUNT RULE (deduplication is per-domain): an inventory item whose stream is a composite id (e.g. '03/04') belongs to every constituent stream, and therefore counts once in EVERY dashboard domain that any of its constituent streams maps to. Within a single domain an item is counted exactly once. The same item may legitimately appear in two domain rows (e.g. stream '03/04' items count in both Rendering and Photorealistic visualization); this is disclosed in the generated dashboard caveats and in evidence/completion-dashboard.json (per-domain item id lists are materialized so any count can be audited).
   Cross-domain double-counted rows in this table: **80** (unique items in domain rows: 929; per-domain sums exceed unique coverage by this amount).

3. **Excluded sections.** Mission §62–§65 items (72 total: §62: 8, §63: 29, §64: 23, §65: 12) are process/reporting rules, not domain features, and are excluded from domain counts (§62 is reported in the physical-qualification section below).

4. **Column semantics.** Implemented/Remaining derive directly from inventory statuses. Integrated/Verified are documented proxies (see footnote); no inventory status maps 1:1 to them. Owner confirmation is pending.

## Physical qualification (reported separately — never derived from the software table above)

Mission §63: *"Report software completion and physical qualification separately."* The eight §62 boundary categories below are **NOT** qualified by any software evidence; virtual/simulated evidence never substitutes physical qualification (mission §62). U4 closure (2026-12-18) recorded all eight as DEFERRED with the exact remaining procedure, acceptance criteria and expected evidence.

| Item | Category | Inventory status | Closure disposition |
|---|---|---|---|
| S62-01 | Software implementation completion | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-02 | Software verification completion | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-03 | Virtual system validation | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-04 | External interoperability validation | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-05 | Physical hardware verification | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-06 | Independent safety assessment | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-07 | Regulatory qualification | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |
| S62-08 | Production release approval | UNASSESED | DEFERRED — pending physical/external/owner inputs (U4 closure record) |

No certification, qualification or owner acceptance is claimed anywhere in this dashboard.
