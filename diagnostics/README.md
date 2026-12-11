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

## Standalone offline view

From the repository root, serve the repository locally (for example
`python3 -m http.server 8760 --bind 127.0.0.1`) and open
http://127.0.0.1:8760/diagnostics/. Paste an explicitly synthetic version-1
dataset into the editor and select Review dataset, or paste a second dataset
and select Compare datasets. The view renders inventory, local definitions,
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
