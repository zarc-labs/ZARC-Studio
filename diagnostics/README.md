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
