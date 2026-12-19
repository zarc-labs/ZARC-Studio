# Agent 09 — read-only diagnostics foundation

Two separate data paths. Neither connects to a vehicle or grants operational authority.

- lifecycle.mjs: inspect and compare the admitted host's version-1 native-service
  and host-guest-pair reports. Closed shape, revision syntax, frame bounds,
  order and monotonic counters are checked; original artifact authenticity
  and digest verification remain the trusted host's responsibility.
- review.mjs: bounded, explicitly synthetic local dataset with ECU inventory,
  local definitions, fault interpretation, optional freeze frames, ordered
  communication history, offline review status and reports. Unknown definitions
  and absent freeze frames are not inferred. Read-only count checks preserve
  failed expectations. A bounded volatile audit includes refused operations
  while capacity remains; exhausted or closed sessions refuse all reads.
  No persistent audit, authenticated caller, live diagnostic session or
  standardized fault-code meaning is claimed.

## Verification

Run node --test tests/diagnostic-lifecycle.test.mjs tests/diagnostic-review.test.mjs.
The first four tests passed on the previous GitHub browser CI; its failure
was the unclassified diagnostics directory, now explicitly classified.
The four additional tests passed locally in Node 22.16.0 against synthetic
fixtures only. Full exact-head CI remains to be checked. Acceptance NOT RUN.

## Task disposition

| Tasks | Candidate contribution |
| --- | --- |
| DIA-001, DIA-005–011 | Local read-only API, catalog, ECU IDs, synthetic local fault descriptions and freeze-frame/log/session data; no standard definitions or graphical panels |
| DIA-015–018 | Bounded local count checks, regression tests, local report and native-report comparison |
| DIA-020–022 | Refuse all state changes; no live authority; bounded volatile audit |
| DIA-002–004, DIA-012–014, DIA-019, DIA-023 | Standard UDS/DoIP/OBD interfaces, ODX/PDX import, executable virtual ECU and authorized update provider, independent isolated provider verification remain unimplemented |

No task is promoted to completed. A synthetic fixture is not a virtual ECU
execution engine. UI integration, protected-target policy admission and
persistent audit remain open; coordinate host composition and reuse the
existing upstream diagnostic_session.py and diagnostic_workflow.py in an
approved isolated provider. No physical target, writes, security access,
updates or protocol conformance claims.

## Standalone offline view (retired)

From the repository root, serve the repository locally (for example
`python3 -m http.server 8760 --bind 127.0.0.1`) and open
http://127.0.0.1:8760/. `http://127.0.0.1:8760/diagnostics/` returns HTTP 200
but serves a **directory listing** titled `Directory listing for
/diagnostics/`, not this view: `diagnostics/index.html` was removed in commit
`122205d0` ("Retire previous frontend applications and legacy tree"). The
editor and its two controls below are the retired page's; the
`diagnostics/*.mjs` modules it used remain in the tree. Paste an explicitly
synthetic version-1 dataset into the editor and select Review dataset, or paste
a second dataset and select Compare datasets. The view renders inventory, local definitions,
faults, freeze frames, communication history and volatile audit as text-only
table cells. JSON input is limited to 1 MB UTF-8 before parsing. Dataset
comparison reports identity-keyed additions, removals and changes; it is not
proof of identical configurations or acceptance. The page has no host IPC or
external requests; it is not integrated into the professional workspace.

Four new view tests passed locally in Node 22.16.0 (including a minimal DOM
test double; not a real browser run). Dependency blob matches the previous
repository revision. Run `node --test tests/diagnostic-view.test.mjs`.
The architecture test fixture now copies diagnostics/ as well. The previous
CI failed and its latest logs were unavailable; this correction is not a
claim that all CI failures are resolved. DIA-002–004, DIA-012–014,
DIA-019 and DIA-023 remain open; the standalone page is a scoped
presentation contribution, not completion of the full task register.

## ODX/PDX DTC metadata inspection

`python3 -B diagnostics/odx_metadata.py odx path/to/local.odx-d`
or `python3 -B diagnostics/odx_metadata.py pdx path/to/local.pdx` prints a
bounded JSON report. Use only a locally authorized input. The reader admits
UTF-8, non-namespaced ODX MODEL-VERSION 2.2.0 and explicit decimal DTC codes,
extracting ID, SHORT-NAME, TROUBLE-CODE, optional DISPLAY-TROUBLE-CODE and TEXT.
The ZIP subset reads supported members in memory without extraction, bounds
member count, individual size and total expanded size, and reports omitted
members. DTD/entity declarations, duplicate identities and unsafe member names
are refused. Source and member digests are retained. The report remains
LOCAL_IMPORTED_UNVERIFIED and is never relabeled as synthetic or trusted.

References for the data-format scope (not an assertion of full validation):
ASAM MCD-2 D https://www.asam.net/standards/detail/mcd-2-d/
and the public odxtools diagnostic trouble code data model
https://github.com/mercedes-benz/odxtools/blob/main/odxtools/diagnostictroublecode.py.
No external code or dependency is copied. This is metadata inspection only,
not an XSD validator, cross-document reference resolver, PDX catalog verifier,
full ODX/PDX implementation, transport, or diagnostic command executor.
DIA-012–013 receive scoped partial coverage; integration with the workspace
and full standard/format support remain open.

`node --test tests/diagnostic-odx.test.mjs` invokes four Python fixture tests.
All four passed locally, also through the Node test wrapper. No genuine
vehicle dataset or browser integration was tested.

## Executable educational ECU and workspace entry

The offline review page is linked from the engineering workspace. Its script
and stylesheet are separate same-origin assets admitted by the existing
loopback host; the host's CSP and authenticated API remain unchanged.
The page contains no runtime credentials, requests or device operations.
Select Run synthetic thermal example to generate a deterministic fixture
with a local illustrative threshold, fault history and freeze frame.
The threshold is not a real vehicle calibration or diagnostic limit.

`diagnostics/virtual-ecu.mjs` also provides passive interpretation of four
already-recorded OBD parameter values (engine load, coolant temperature,
engine speed and vehicle speed). Inputs are explicitly recorded-unverified;
unsupported identifiers remain unsupported. No request generation, transport,
routing, target connection or device authority is included.

Five new Node tests passed in the isolated local runtime (Node 22.16.0).
Run `node --test tests/diagnostic-virtual.test.mjs`. Full checkout, real browser,
native ZARC and independent provider tests were not run in this session.
The workspace static link and CSP-compatible asset integration are implemented
but not browser verified. Partial DIA-004 and DIA-014 contributions only.
DIA-002–003 (standard UDS/DoIP provider integration), broader ODX/PDX support,
DIA-019 (authorized ECU update provider), and DIA-023 (independent isolated
provider verification) remain open. No task register or product acceptance
promotion. Owner requested a development merge without waiting for Actions;
do not change branch protections or required checks.

## W2-DIAGNOSTICS virtual diagnostic environment (mission §32/§54)

A second, self-contained cluster added by workstream W2-DIAGNOSTICS. Like the
foundation above, these modules import nothing, hold no Node authority and
never touch hardware. Every artifact carries an explicit information class
(SYNTHETIC/SIMULATED/RECORDED/MEASURED) and acceptance NOT RUN.

- session.mjs: virtual UDS-style session state machine. Kinds default /
  extended / programming are virtual equivalents only; the programming-
  equivalent kind admits no write services. Closed virtual service set
  (session-control, read-fault-memory, clear-fault-memory, read-ecu-health,
  inspect-service-state) with explicit positive and negative responses; an
  unsupported service is always refused explicitly, never silently. Status
  bit vocabulary round-trips through interpretation; no ISO 14229 conformance
  is claimed.
- dtc.mjs: bounded virtual DTC memory — codes, occurrence counters, per-entry
  history, freeze frames captured once on the first occurrence, deterministic
  operation-cycle completion and clear rules.
- fault-tree.mjs: genuine fault-tree data model (root cause -> branches ->
  observable symptoms; <=64 nodes, depth <=8, single root, no cycles) with
  deterministic state propagation (observed / suspected / confirmed /
  ruled-out / unexamined) and a levels+edges layout projection for a view.
- injection.mjs: controlled virtual diagnostic environment. Fault kinds
  sensor-dropout / comm-error / logic-fault with severity in (0,1]; every
  injection is hard-labelled VIRTUAL_ONLY. Deterministic step observations,
  plausibility detection raising DTCs with freeze frames, ECU health mapping,
  recovery verification with measured steps and latencies, defined-state
  check. The closed shape exposes no transport, device or host surface.
- history.mjs: append-only diagnostic event history (monotonic global sequence
  that survives in-memory capacity trimming, injected-sink persistence, reload
  sequence validation) and bounded level-checked diagnostic logs.
- export.mjs: bounded closed-section diagnostic result bundle. The bundle
  information class must equal the strongest section class; a relabelled
  (upgraded) bundle is refused.

### Integration contracts for the orchestrator

1. The diagnostics layer stays import-isolated (may_import: []). UI or studio
   consumption must route through the view layer or an admitted tooling edge.
2. tools/demo-d.mjs and tools/w2-file-store.mjs are the only admitted tooling
   consumers of these modules (admitted_edges with reasons in
   architecture/boundaries.json). Add no new cross-layer edges without a
   manifest entry and a regenerated publication.
3. Persistence is deliberately absent from this layer; tools/w2-file-store.mjs
   (tooling) owns the append-only JSONL history file and bounded JSON artifacts.
4. Demo D (mission §54) is headless: `node tools/demo-d.mjs` prints the report;
   `--out <path> [--history <path>]` writes committed evidence. The report
   schema zarc-studio.demo-d-report/1 is the stable evidence shape; steps are
   marked by name. Committed evidence: evidence/w2-diag-demo-d-20261217.json
   and evidence/w2-diag-demo-d-history-20261217.jsonl (overall PASS, all 7
   steps PASS, SIMULATED, VIRTUAL_ONLY, acceptance NOT RUN).
5. faultTreeLayout is the rendering contract for a diagnostic fault-tree view;
   states are deterministic and synthetic-labelled.
6. Diagnostic session UI visualization is not wired; the state machine,
   request log and service-state inspection are the data contract for it.

### Verification

`node --test tests/diagnostic-session.test.mjs tests/diagnostic-fault-tree.test.mjs
tests/diagnostic-injection-recovery.test.mjs tests/demo-d.test.mjs` covers the
new cluster (20 tests, all passing locally). Calibration (§31) and advanced
measurement (§30) companions live in lab/calibration-*.mjs and
lab/measurement-advanced.mjs; see tests/calibration-environment.test.mjs and
tests/measurement-advanced.test.mjs. Nothing here is measured on hardware and
no acceptance is claimed.
