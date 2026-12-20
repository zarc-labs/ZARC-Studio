# Defect disposition record — zarc-labs/ZARC-Studio issue register

- Date: 2026-12-21
- Provenance: DELEGATED_AGENT_EXECUTED_2026-12-21 (agent-authored measurement record; not an
  independent human review; no reviewer, approver or decision-maker is recorded here — none
  supplied for this record).
- Scope: inventory item S61-15 ("No unresolved critical functional defect remains."), adjudicated
  in the SDV completion campaign wave W-STUDIO-2A
  (sdv-completion-campaign/studio-deferred-adjudication.tsv, row S61-15).

## Measured state (2026-12-21, exact commands)

- `gh issue list --repo zarc-labs/ZARC-Studio --state open --limit 100 --json number` -> `[]`
  (zero open issues).
- `gh issue list --repo zarc-labs/ZARC-Studio --state closed --limit 100
  --json number,title,labels,closedAt,stateReason` -> 41 closed issues:
  28 `COMPLETED`, 13 `NOT_PLANNED`, 0 `DUPLICATE`.
- P0 bug #464 ("Reconcile Studio vendored interfaces and protocol compatibility"): CLOSED as
  `COMPLETED` 2026-12-19T23:54:44Z, label `bug` (gh issue view 464). P0 bug #462: CLOSED as
  `COMPLETED` 2026-12-14T15:00:16Z.
- The inventory note's "15 issues remain OPEN" (assessed 2026-12-17) is stale; the adjudication
  measured zero open issues on 2026-12-21 and this record re-confirms it.

## Disposition table (every issue number -> closure state)

| Issue | Closed at | stateReason | Labels | Title |
|---|---|---|---|---|
| #72 | 2026-12-12T22:51:01Z | COMPLETED | (none) | QA release gate: exact-main virtual lab acceptance, explicit provider skips and missing browser control coverage |
| #138 | 2026-12-12T21:58:46Z | COMPLETED | (none) | Bind Studio requirement evidence to the exact criterion revision |
| #317 | 2026-12-13T18:30:06Z | NOT_PLANNED | (none) | Revalidate STU-SAFE-002 release-text evidence after trust document revision |
| #462 | 2026-12-14T15:00:16Z | COMPLETED | bug | [P0][Quality] Verify Studio source-quality gate and import-safe verifier |
| #463 | 2026-12-19T23:54:48Z | NOT_PLANNED | enhancement | [P0][Quality] Complete Studio full-tree naming and coding convention audit |
| #464 | 2026-12-19T23:54:44Z | COMPLETED | bug | [P0][Quality] Reconcile Studio vendored interfaces and protocol compatibility |
| #465 | 2026-12-19T23:54:40Z | NOT_PLANNED | enhancement | [P0][Quality] Audit Studio runtime data consistency, state and resource lifecycle |
| #466 | 2026-12-18T05:30:09Z | COMPLETED | enhancement | [P1][Quality] Normalize Python and JavaScript test discovery and naming |
| #467 | 2026-12-19T23:54:36Z | NOT_PLANNED | enhancement | [P1][Quality] Audit Studio module architecture, build tooling and CI consistency |
| #468 | 2026-12-19T23:54:32Z | NOT_PLANNED | enhancement | [P2][Quality] Audit Studio UI terminology, documentation and configuration hygiene |
| #469 | 2026-12-19T23:54:29Z | NOT_PLANNED | enhancement | [P0][Quality] Complete exact-revision Studio source review and quality closure |
| #471 | 2026-12-17T03:20:41Z | COMPLETED | (none) | [P0][CI] Adopt pre-main integration and consolidated main-only CI |
| #472 | 2026-12-19T23:54:26Z | NOT_PLANNED | (none) | [P0][WP04/05] Native workspace and architecture-to-build integration |
| #473 | 2026-12-19T23:54:21Z | NOT_PLANNED | (none) | [P1][WP02/06/07/08] Native simulation integration, measurement and execution qualification |
| #474 | 2026-12-19T23:54:16Z | NOT_PLANNED | (none) | [P1][WP09/16/18] Integrated engineering IDE and desktop product |
| #475 | 2026-12-19T23:54:13Z | COMPLETED | (none) | [P2][WP19/21] Unified CLI demonstration and extension/product coverage |
| #476 | 2026-12-19T23:54:09Z | NOT_PLANNED | (none) | [P0][WP37-42] Desktop reliability, performance and project recovery |
| #477 | 2026-12-19T23:54:05Z | NOT_PLANNED | (none) | [P1][WP43-48] Desktop build, installation and release qualification |
| #478 | 2026-12-19T23:54:02Z | NOT_PLANNED | (none) | [P1][WP49/50/51/52] Usability, offline workflow and public documentation |
| #507 | 2026-12-14T20:22:20Z | COMPLETED | (none) | Digital twin navigation regression test searches the asset registry |
| #509 | 2026-12-14T20:22:20Z | COMPLETED | (none) | Browser ReqIF roundtrip still expects selection to replace the draft |
| #510 | 2026-12-14T20:22:21Z | COMPLETED | (none) | Requirements Studio overflows at 320 CSS pixels with 200% text |
| #511 | 2026-12-14T20:22:22Z | COMPLETED | (none) | Accessibility popup return test races with its expected window close |
| #512 | 2026-12-14T20:41:31Z | COMPLETED | (none) | Use a protocol-advertising ZARC pin for Studio native host verification |
| #513 | 2026-12-15T19:19:40Z | COMPLETED | (none) | Reconcile Studio recipient delivery coverage with executable consumers |
| #516 | 2026-12-14T22:20:20Z | COMPLETED | (none) | Use the shared ZARC protocol revision in the ARM QEMU grant workflow |
| #517 | 2026-12-14T22:20:24Z | COMPLETED | (none) | Use the shared ZARC protocol revision in the synchronized runtime campaign |
| #685 | 2026-12-17T02:35:29Z | COMPLETED | (none) | [P0][CI] main HEAD red: wp06-accessibility reflow-320+200% FAILs on all 11 views (scrollWidth 334 > 320) |
| #686 | 2026-12-17T17:27:16Z | COMPLETED | (none) | [P2][CI] Intermittent automotive-visualization render (software) failure on main verification |
| #687 | 2026-12-16T23:25:15Z | COMPLETED | (none) | [P3][CI] zarc-browser-cutover exports PYTHONPATH job-wide via GITHUB_ENV, leaking ZARC source paths |
| #688 | 2026-12-16T23:18:50Z | COMPLETED | (none) | [P2][Governance] Quality-audit/WP issues #463-#478 untracked in mission inventory — add reconciliation mapping |
| #694 | 2026-12-17T02:35:18Z | COMPLETED | (none) | [P1][Demo] Demo B legs B-02/B-06/B-12 execute over base stacks instead of the ONE live orchestrator sessio |
| #695 | 2026-12-17T02:35:16Z | COMPLETED | (none) | [P1][Demo] Demo E screenshot/video legs default to an INJECTED-STUB surface; no real rendered pixels in th |
| #696 | 2026-12-18T13:53:51Z | COMPLETED | (none) | [P1][Demo] Deploy-to-real-ZARC-runtime and service-start legs (S53-07/S53-08) can only run on loopback FIX |
| #697 | 2026-12-18T13:54:02Z | COMPLETED | (none) | [P2][Demo] Photorealistic view tier refused; gated photorealistic pipeline lives on the unmerged mission/w |
| #698 | 2026-12-17T02:35:13Z | COMPLETED | (none) | [P2][Demo] Video recording (S08-18) is frame-manifest only; no encoder in the admitted dependency set |
| #699 | 2026-12-17T02:35:04Z | COMPLETED | (none) | [P2][Demo] Suspension movement (S11-10) and climate controls (S11-18) declared UNCONNECTED; mission §11 in |
| #700 | 2026-12-17T02:35:02Z | COMPLETED | (none) | [P2][Demo] FMU import (S19-02) is stored-only; models are never executed; deflated/encrypted/ZIP64 contain |
| #701 | 2026-12-17T17:51:58Z | COMPLETED | (none) | [P2][Demo] Format support declared NOT_SUPPORTED / METADATA_ONLY: A2L content parsing, FIBEX, MF4, MDF/BLF |
| #702 | 2026-12-17T02:34:59Z | COMPLETED | (none) | [P2][Demo] Test explorer (S36-15) aggregates only in-app verification runs; repository test enumeration de |
| #703 | 2026-12-19T23:53:58Z | NOT_PLANNED | (none) | [P2][Demo] Rendering capabilities honestly declared unimplemented: camera-following cascade splits, ray tr |

## Honest reading of the closure mix

- 28 issues closed `COMPLETED` (fixed or delivered).
- 13 issues closed `NOT_PLANNED`. This includes the bulk 2026-12-19T23:54Z triage of the
  quality-audit / work-package trackers (#463, #465, #467, #468, #469, #472, #473, #474, #476,
  #477, #478), plus #317 and #703. No owner decision record in this repository's ledger was
  located for the `NOT_PLANNED` closures of P0-tagged trackers; this record does not manufacture
  one. The 2026-12-21 adjudication treats the S61-15 remainder as resolved on the measured
  zero-open-issues state and states "no retained items require owner disposition (none open)";
  that adjudication claim is recorded here as its source, not restated as an owner decision.
- Acceptance criterion of S61-15: "zero open issues tagged bug or P0 without a recorded owner
  disposition." Measured: zero open issues of any state. The `bug`-labeled issues (#462, #464)
  are both closed `COMPLETED`.

## Limits of this record

- GitHub issue state is a remote measurement at 2026-12-21; it does not verify that each
  `COMPLETED` closure fixed the underlying defect at the current HEAD.
- This record is append-only evidence; later corrections must be added as dated sections, not
  by rewriting the table above.
