# Hardware and toolchain costs (LIC-014)

Internal executed evidence, not acceptance or physical qualification.
Source revision: a88aca2f4eab5842144c736c9ba844581717b382

This document records the cost structure for the hardware classes and toolchains
the ZARC Studio programme would need if physical work were commissioned. It is a
planning document: **no figure below is a quotation, a purchase commitment or a
vendor agreement**, and no vendor has been contacted. Every reference is a
public list price or a published price range observed on a vendor developer
store or public price list; prices move, regions differ and taxes/shipping are
excluded, so each figure must be re-verified at the source before any budget
decision.

Per the 2026-12-17 owner decisions, no hardware is purchased in this wave and
all hardware-facing surfaces remain virtual. Nothing here qualifies any physical
platform.

## Cost categories

| Category | What it covers | Why it is a cost |
|---|---|---|
| Development targets | Developer-grade evaluation boards and virtual-target hosts used during engineering | Capital plus replacement cycle |
| Verification rigs | Bench setups for hardware-in-the-loop and physical measurement legs (excluded from this wave) | Capital plus maintenance |
| Toolchain licences | Commercial static analysers, debuggers, IDEs and trace tooling if a proprietary toolchain is ever admitted | Per-seat recurring |
| Cloud/simulation capacity | Not applicable in this wave: no cloud service is admitted; recorded here only so the comparison methodology has a complete category set | Recurring if ever admitted |
| Support and maintenance | Vendor support contracts, spares, board replacement | Recurring |
| Qualification and compliance | Third-party assessment, certification bodies, test reports | One-off per platform |

## Public list-price references (reference only, not quotations)

Observed public list-price ranges as of 2026-12; verify at the source before use:

| Item class | Public list-price reference (range) | Note |
|---|---|---|
| Single-board development computer (Raspberry Pi 5 class, 8 GB) | roughly US$50–100 | Public list price on the vendor store; regional variation |
| Edge-AI developer kit (NVIDIA Jetson Orin Nano class) | roughly US$200–300 | Public list price on the vendor developer store |
| Automotive-domain evaluation board (vendor NDA-dependent) | not publicly listed | Quotation required from the vendor; no figure is asserted here |
| USB/CAN interface adapters (vector-class, e.g. CANable/Open TC02-class) | roughly US$30–500 depending on class and channel count | Open hardware variants are far cheaper than vendor tooling |
| Commercial debugger/trace probes (SEGGER J-Link class) | roughly US$100–2,000 depending on tier | DBG-005 hardware remains excluded from this wave |
| Commercial static analysis / IDE seat (per year) | roughly US$200–1,500 per seat per year | BLD-012 admits no proprietary vendor toolchain; adapters refuse by default |
| HIL bench rack and instrumentation | highly variable; project-specific | Quotation required; no figure is asserted here |

Boundary statements:

- These are **public list prices or published ranges**, not vendor quotations.
  No quotation has been requested, received or recorded.
- No supplier, reseller or partner has been engaged; nothing here implies one.
- The automotive-domain and HIL rows deliberately carry **no number**: their
  prices are NDA- or project-dependent, and inventing a figure would be
  fabrication.
- Currency is USD throughout; conversion, import duties and local tax are not
  modelled.

## Toolchain cost posture

The repository admits no proprietary toolchain: BLD-012 adapters refuse by
default, the licence policy admits no GPL external binary by default, and the
dependency set is one Apache-2.0 package (Babylon.js). The current software
toolchain cost is therefore the maintenance cost of the open tooling already in
use (Node.js, Python, GitHub Actions minutes), with no seat licence recorded.

## Relationship to the TCO methodology

The total-cost-of-ownership comparison methodology
([tco-comparison-methodology.md](tco-comparison-methodology.md)) consumes the
categories above as its input categories. Any worked example in that document
is synthetic and labelled as such.