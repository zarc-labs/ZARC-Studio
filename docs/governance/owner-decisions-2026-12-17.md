# Owner decisions — 2026-12-17

Delegated owner authority: the user directed "Take all the owner decision by you on behalf of me" for the
remaining open task-register items, excluding tasks that require physical hardware. These decisions govern the
implementation wave that follows. They do not change requirement authority: `requirements/authority.json` stays
DRAFT, `owner_approval` stays null at the requirement level, product acceptance stays NOT RUN, and OAIF
contract approval stays PENDING with normative admission false.

## Adopted decisions

1. **SDV-024 / SDV-028 (OTA and fleet interfaces)** — ADOPTED as virtual implementations. Authorized OTA
   deployment and fleet management interfaces are implemented against the synthetic simulation surface only.
   No real fleet, cloud service, or vehicle deployment is claimed.
2. **COL-019 (SSO)** — ADOPTED as a loopback virtual identity-provider integration. A local OIDC-style
   provider adapter is implemented for authorized virtual targets. No production identity provider is
   integrated and no external identity assurance is claimed.
3. **SIM-030 / SIM-031 (ASAM OSI / XIL)** — UNBLOCKED at draft level. Implemented against publicly documented
   specification structure without licensed tooling. No ASAM conformance, certification, or licence claim.
4. **Artifact signing (BLD-028, PKG-011, CI-026, REL-019, ACC-023, ACC-024)** — ADOPTED as Ed25519 signing
   with locally generated keys, following the existing `requirements/artifact-signature.mjs` and
   `tools/measurement-review.mjs` Ed25519 patterns. Signing keys are generated per-environment and are never
   committed. Signed artifacts are labelled candidate; signing establishes integrity and authorship within
   the local environment, not a public trust chain.
5. **QA-033 / QA-034 (independent assessment)** — External independent assessor NOT engaged. An internal
   assessment framework is implemented instead; recorded assessment results are explicitly labelled
   INTERNAL and must never be presented as external or independent. QA-034 records results without
   alteration, including negative results.
6. **REL-029 / REL-030 / REL-031 / REL-034 (release approval, governance merge, publication, tag reproduction)** —
   Release process approval is granted by the delegated owner decision for the engineering release candidate
   described by the existing release tooling, executed through the repository's own governance
   (`tools/native-release.mjs`, workflows). Publication follows the existing release procedure exactly; no
   requirement-level verdicts are changed. Reproduction from the exact tag is verified by re-execution.
7. **BLD-012 (proprietary toolchain adapters)** — Interface surface ADOPTED; no proprietary vendor toolchain
   is admitted. Adapters refuse by default with stated reasons; vendor-specific qualification remains open.
8. **TIM-017 (qualified WCET providers)** — No qualified external WCET provider exists or is admitted.
   A bounded virtual WCET estimation surface is implemented; no qualified-timing claim is made.
9. **PER-003 (startup performance budgets)** — Budgets ADOPTED as measured, documented artifacts derived
   from the existing performance harness. Budget values are proposals from actual measurements until owner
   product acceptance, and are recorded as such.
10. **DAT-020 (large automotive datasets)** — A synthetic representative dataset protocol is ADOPTED
    (generated large-signal datasets with documented scale). Performance verification runs against those
    datasets; no customer or OEM data is used.
11. **PRO prototype definitions (PRO-001–006, PRO-011, PRO-014)** — ADOPTED as documentation-only
    deliverables. Physical prototypes are not procured, built, or used; every document states that
    physical qualification remains open.
12. **HW virtual surfaces (HW-005, HW-007, HW-008, HW-009, HW-016, HW-017, HW-019, HW-022, HW-023, HW-024)** —
    Adapter interfaces, registries, consoles, discovery, recovery, authorization, and safe-state surfaces are
    implemented virtually. Physical target authorization and safe-state integration apply to virtual targets
    only until real hardware exists.

## Excluded — physical hardware required (remain open, honest)

These tasks are NOT implemented in this wave and keep their existing status with recorded reasons:

- HW-011 firmware programming (flashing physical targets)
- HW-026 physical hardware platform verification
- DBG-005 J-Link adapters (Segger hardware required)
- SIM-037 virtual-to-physical correlation (physical measurements required)
- TST-019 physical hardware testing
- PER-001 documented reference hardware
- PRO-017 build representative zonal vehicle architecture (physical)
- PRO-028 integrate actual physical hardware
- PRO-029 execute hardware verification
- PRO-030 hardware-in-the-loop testing
- PRO-031 compare virtual and physical results
- PRO-035 physical demonstration acceptance report
- ACC-029 repeat applicable steps on physical hardware

## Standing constraints

- No fabricated evidence: tasks without a real implementation stay NOT_STARTED/BLOCKED.
- No new runtime dependencies; Babylon.js remains the sole admitted graphics dependency.
- Architecture boundaries (14 layers) must stay violation-free; new modules follow existing lab/, tools/,
  tests/ classification patterns.
- Authority files (`requirements/authority.json`, `requirements/register.json` verdicts) are not modified by
  this wave.
- Publications are regenerated after register changes (`python tools/tasks.py --generate`,
  `python tools/maturity.py --generate`).