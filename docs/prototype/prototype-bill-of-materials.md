# PRO-005 — Prototype bill of materials (category-level definition only)

Task: PRO-005 "Prepare the prototype bill of materials." Requirement STU-ARC-007, feature STU-FEAT-027.
Governance: owner decision 11 (docs/governance/owner-decisions-2026-12-17.md). **No physical prototype is
procured, built, or used. Physical qualification remains open.** This is a category-level structure with
public list-price categories only. **No prices, quotes, vendor names or part numbers are fabricated or
claimed**; sourcing notes are honest about what is and is not known.

## 1. Structure

The BOM is organised by category, each category tied to the virtual reference element it would represent
(PRO-001 §2–3). Quantities are planning placeholders derived from the virtual topology (three zonal nodes,
one gateway), not procurement decisions.

| Category | Represents (virtual source) | Planned quantity (placeholder) | List-price category | Sourcing note |
|---|---|---|---|---|
| Zonal controller nodes | Three zonal ECUs (`template('EV','zonal')`) | 3 | Public list-price tier for general-purpose single-board computers | Category-level only; no vendor, model, revision or quote obtained. |
| Network gateway/switch | Central network node carrying declared links | 1 | Public list-price tier for managed/unmanaged Ethernet switches | Category-level only; no quote obtained. |
| Sensing periphery | Six virtual signal identities (speed, acceleration, steering, brake, energy, position) | 1 channel per signal | Public list-price tiers for motion/position/force sensing | Category-level only; sensing type per signal is a definition, not a selection. |
| Actuation periphery | Brake/steer/traction signal boundaries | As mapped per signal | Public list-price tiers for small actuation | Category-level only; no actuator selected. |
| Power distribution | Per-node supply (template declares no power links) | Per node | Public list-price tiers for regulated bench supplies | Category-level only; no supply selected. |
| Safety equipment | PRO-014 bench procedures (isolation, fusing, e-stop) | Per bench | Public list-price tiers for bench safety equipment | Category-level only; no equipment owned. |
| Instrumentation | PRO-011 measurement categories | Per bench | Public list-price tiers for measurement instruments | Category-level only; no instrument owned or calibrated. |

## 2. Honesty rules

- No price, quote, vendor, part number, lead time or availability is stated; only public list-price
  categories are named, and even those are categories, not offers.
- Quantities are planning placeholders tied to the virtual topology; they are not a procurement plan and no
  procurement is authorized (decision 11).
- The BOM structure mirrors the existing architecture tradeoff honesty pattern (docs/architecture-tradeoff-
  stu-arc-007.md): declared assumptions, no fabricated cost claims.
- Nothing here qualifies any hardware; `docs/hardware-compatibility-inventory.md` keeps every candidate
  unqualified.

Physical qualification remains open.