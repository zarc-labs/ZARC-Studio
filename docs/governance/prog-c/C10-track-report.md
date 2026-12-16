# Programme C — Track C10 report: vehicle networking and diagnostics

Branch `prog-c/c10-network-diagnostics`, base `592af34` (origin/main).
Ownership declared early in `docs/governance/prog-c/C10-ownership.json`.

## Audit: plan target (§5.10) → current state → implemented → remaining

| Plan target | Pre-existing state (audited) | Implemented here | Remaining / honest gap |
|---|---|---|---|
| Network topology views | `validateSyntheticTopology` (validator only) in `lab/network-observations.mjs`; no view projection | `buildSyntheticTopologyView`: deterministic identifier-ordered structural view (nodes, links, adjacency, gateway links, isolated nodes), strict re-validation, detached copies; tests in `tests/network-topology-view.test.mjs` | Rendering remains a UI concern outside this track; no routing/reachability inference (by design) |
| Message observation | `openRecordedCommunication`, `createVirtualCommunication`, quality report, export — covered by `tests/network-observations.test.mjs` | Nothing needed; audited | None |
| Signal decoding | Synthetic byte-aligned message database decoding; `lab/signal-views.mjs` windows/search/markers | `decodeDbcMessage`: little-endian (@1) DBC profile decoding over caller-supplied bytes with declared min/max reported unclamped; tests in `tests/dbc-arxml-profiles.test.mjs` | Motorola (@0), multiplexed, attributed DBC records stay unsupported (parser subset stance) |
| Virtual bus monitoring | `createVirtualCommunication` + `recordSyntheticScenario` | Nothing needed; audited | No wire-level behaviour is simulated (by design) |
| Diagnostic event visualization | `signal-views` event markers; OAIF review panel; diagnostics review/view | Nothing needed; audited | None |
| Diagnostic history | `signal-views` retained-window history; `diagnostics/review.mjs` audit trail | Nothing needed; audited | None |
| Freeze-frame inspection | `diagnostics/review.mjs` `freeze-frames` operation, `diagnostics/view.mjs` section, `diagnostics/virtual-ecu.mjs` synthetic capture; `tests/diagnostic-review.test.mjs`, `tests/diagnostic-view.test.mjs` | Nothing needed; audited (files not owned by C10) | Physical freeze frames never represented; synthetic recorded samples only |
| DBC interoperability | `parseDbcProfile`/`exportDbcProfile`/`validateSemanticMapping` in `lab/dbc-profile.mjs`; coverage in `tests/agent06-interoperability.test.mjs` | Decoding bridge above; subset limits restated in tests | External DBC validation tooling: NOT RUN (absent) |
| ARXML interoperability (NET-036) | No ARXML reader existed; only namespace triage in shared `tools/standards-xml.py` (forbidden, not owned) | `parseArxmlProfile` in `lab/dbc-profile.mjs`: strict bounded AUTOSAR r4.0 default-namespace CAN subset (I-SIGNAL, I-SIGNAL-I-PDU, CAN-FRAME, CAN-FRAME-TRIGGERING), reference resolution, bit-layout bounds, ignored-element counting; tests in `tests/dbc-arxml-profiles.test.mjs` | Schema conformance not asserted; MSB-first packing, comments, prefixed namespaces, self-closing tags unsupported; N-PDU/SECURED-I-PDU references recorded, not extracted |
| ODX interoperability | `diagnostics/odx_metadata.py` (ODX/PDX DTC metadata subset) + `tests/test_diagnostic_odx.py` mirror | Nothing needed; audited | Full ODX conformance NOT ASSERTED (by design); external ASAM tooling: NOT RUN (absent) |
| Read-only physical adapter boundaries | Only "no sockets or physical bus API" prose in `lab/network-observations.mjs`; no boundary descriptor | `declareReadOnlyAdapterBoundary`: frozen offline descriptor; read-only capability allowlist; `physicalCompatibility`/`adapterCertification` always `NOT CLAIMED`; no endpoints, transmit or write authority; tests in `tests/physical-adapter-boundary.test.mjs` | Physical compatibility is never claimed; real adapters untested (none available) |
| OAIF review inspection | `lab/oaif-review-inspection.mjs`, `studio/oaif-review-panel.mjs`, `tools/inspect-oaif-review.mjs`; pin record `docs/oaif-review-pin.json` forbidden and untouched | Nothing needed; audited | Source authenticity/product acceptance NOT ESTABLISHED (by design) |

## Gate results (verbatim totals)

- `npm test` (observed, full run): `tests 1181 / pass 1144 / fail 2 / cancelled 0 / skipped 35 / todo 0`, exit 1. The only two failures are the known baseline #2 (`tests/ci-main-consolidation.test.mjs`) and #3 (`tests/source-trace.test.mjs`). Baseline #1 (`tests/architecture.test.mjs` stale publication) passes on this branch because of the disclosed regeneration. No C10 test failed.
- `python tools/architecture.py`: `14 layers, 366 classified files, 572 edges; publication consistent` (zero problems, after regeneration).
- `python tools/register.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent`.
- `python tools/verify.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent`.
- `python tools/source_quality.py`: `"path_findings": [], "python_findings": []` (842 tracked paths, 55 Python files; naming candidates are pre-existing and none are C10 files).
- `node tools/licence.mjs --check`: `1 dependencies admitted; docs/licences.md is current`.
- Area-specific validators: none named beyond COMMON gates.

## Honest gaps / NOT RUN

- No physical adapter, bus hardware, emulator or browser run was performed; all boundary/adapter claims stay virtual. Physical compatibility: NOT CLAIMED.
- External validation tooling for DBC/ARXML/ODX (e.g. ASAM-conformant validators, cantools, Vector tools): NOT RUN — absent on this machine.
- ARXML subset was exercised against hand-built fixtures mirroring real AUTOSAR 4.x structure; no schema validation was run (no XSD toolchain here).
- Browser-dependent OAIF panel rendering: exercised only through the existing Node tests; no browser run.

## Architecture publication

`python tools/architecture.py --generate` was run once after all file edits. The regenerated `docs/architecture-boundaries.md` includes the known baseline 2-line reordering fix (`tests/project-migration.test.mjs` / `tests/project-paths.test.mjs`), so baseline failure 1 legitimately disappears on this branch.

## Integration items

- Register owners may record C10 evidence for NET-022/NET-033 progress (DBC decode bridge) and NET-036 (ARXML subset reader) in `requirements/features.json`/`evidence.json` — C10 did not edit any register.
- OAIF upstream content changes remain cross-repo integration items; `docs/oaif-review-pin.json` untouched.