# Integration register — Virtual Lab Foundation

This is a coordination record, not a requirement acceptance register. It identifies observed ownership and integration responsibilities, not a transfer of ownership. All entries are candidate implementation until exact integrated-head gates pass and applicable owner review is recorded.

## Shared contracts and dependency order

| Workstream | Owned/observed module boundary | Integration dependency |
| --- | --- | --- |
| Agent 01 — architecture and composition | core/*.mjs, architecture/boundaries.json, lab/app.mjs, lab/index.html, lab/style.css, desktop/ipc.mjs, desktop/main.mjs, lab/workspace.*, ui/runtime-client.mjs, package.json | Versioned contracts first; source-specific adapters; current-main composition last |
| Agent 02 — runtime | runtime/bridge.mjs, runtime/bridge.py, runtime/fixtures/, runtime evidence and dedicated provider tests | Trusted host configuration, pinned source, authorization and operation routing |
| Agent 03 — simulation | lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/virtual-hardware.mjs | Fixed logical clock, project snapshot and explicit synthetic provenance; shared UI changes reviewed by Agent 01 |
| Agent 04 — measurement | lab/measurement.mjs, lab/instruments.mjs | Execution identity and event cursor, simulation snapshots or admitted native report, session replacement disposal |
| Agent 08 — measurement CLI | tools/measurement-inspect.mjs and its tests (pending integration at snapshot) | Agent 04 recording contract; no native/live claim |
| Other domain, rendering, project, verification and evidence owners | Existing lab/domain.mjs, lab/project.mjs, lab/renderer.mjs, lab/vendor.mjs and controlled registers | Preserve existing owner changes; confirm owner assignment before modifying |

## Public fixture

`examples/execution-contract-v1.json` is a reusable test-only fixture for four execution modes. Validate it with `node --test tests/contracts.test.mjs`. Its sample grant, identities and event payloads are not runtime authorization, observed telemetry or evidence. The expected capability matrix covers run, paused step and running stop. It includes a cross-domain timestamp example and a sequence cursor; a consumer must reject stale generations rather than infer a missing event or compare unrelated clocks.

The authoritative implementation is `core/contracts.mjs`. Keep execution contract v1 separate from IPC v1 and domain payload schemas. New incompatible fields or semantics require an explicit versioned change and coordinated consumer tests. Do not assign new host privileges through a fixture or provider descriptor. Never replace unavailable native execution with synthetic data.

## Integration closure

1. Reconcile against current main, preserve independently developed modules and historical evidence, and regenerate architecture publication from its graph.
2. Verify Foundation, browser and applicable actual-provider gates on the integrated revision; keep fixture-only and real execution results separate.
3. Native fixed reference scenarios and the editable synthetic project are separate until an actual admitted mapping exists. Unsupported interactive controls stay disabled.
4. Measurement time-series requires a declared clock domain and original timestamp; no invented timing. Preserve full retained host evidence separately from bounded exported summaries.
5. Review the exact integrated head before merging; no acceptance promotion or release tag follows merely from CI.

Snapshot basis: Studio `d737c2732ae8485f7a8d27f4451bae78f8faf04d`. Relevant tasks ARC-009, ARC-011, ARC-012, ARC-014, ARC-020, ARC-024, ARC-025, ARC-028, UI-012 and UI-029. No task or requirement status is changed by this register.

## Local Foundation preflight

For revision-bound local checks when hosted logs are unavailable, see [local integration preflight](local-integration-preflight.md). It is not a replacement for required hosted gates, independent review or acceptance.

## SI motion source candidate

| Requirement | Source and verification candidate | Remaining evidence |
| --- | --- | --- |
| STU-SIM-001 | `lab/si-motion.mjs`, `lab/simulation-reference.mjs`, `tests/si-motion.test.mjs` — selectable model, clock ownership, reset and fidelity metadata | Exact integrated-head tests, independent review and acceptance remain open. |
| STU-3D-005 | `lab/app.mjs` consumes completed solver snapshots and labels model fidelity; existing rendering cadence is independent | Exact browser journey and independent verification remain open for the new model. |

These are candidate source/test links only. The controlled requirements register
and trace verdicts are unchanged; no test execution or upstream conformance is claimed.

## SI integration correction

PR 126 push CI: the three new SI unit cases passed; 400 Node tests passed and five failed overall. Foundation and Virtual Lab browser gates failed; synthetic integration and offline replay passed. The physics module now lives in the existing top-level domain inventory and is explicitly served by the loopback host. Updated architecture and reuse publications and HTTP admission checks retain the restricted host boundary. Prior source-bound requirement records affected by the changes are archived in `evidence/historical-si-motion-invalidated-20261212.json`; current verdicts return to DRAFT / NOT RUN, not silently re-pinned. Full integrated-head verification remains required.

## Task and publication consistency correction

Corrected main revision 1c0e9735: Foundation and Virtual Lab identified stale task verdicts and a stale competitive benchmark publication. Four directly affected tasks return to IMPLEMENTED pending current requirement evidence. Their prior records are retained in `evidence/historical-task-verdicts-invalidated-20261212.json`. Generated task progress and benchmark views reflect the current registers; no validation gate is relaxed. Owner direction is recorded separately in `docs/requirements-approval-direction.md`; acceptance remains evidence-bound.
