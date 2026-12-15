# SAF-017 — Offline safety validation planning candidate

This read-only operator tool extends the existing validated safety project without
changing its schema or the existing HARA review. Prepare a separate
`zarc-studio.safety-validation-plan/1` JSON object with `projectId`,
`safetyRevision`, `safetyProjectSha256` (SHA-256 of exact safety JSON UTF-8 bytes)
and `entries`. Each entry has a distinct uppercase stable `id`, a known
`goalId`, `method` (REVIEW, ANALYSIS or SYNTHETIC_TEST), `objective`,
`expectedObservation` and `plannedEvidenceRef`. All three descriptive fields
are operator-authored, not inferred. An empty plan is permitted and lists all
uncovered goals. Multiple distinct entries may cover a goal.

Run:
```sh
node tools/safety-validation-plan.mjs safety.json plan.json
node --test tests/safety-validation-plan.test.mjs
```

The report is sorted, bounded and binds the exact safety configuration bytes and
revision. It refuses stale or malformed plans, dangling or duplicate entries and
execution/approval fields. No file is written. Planned evidence references do
not represent actual artifacts, executed tests or independent approval. The
tool is for synthetic/offline planning and does not execute tests, determine
ASIL, approve safety, or control hardware. Managed storage, UI, independent
review and validation execution remain separate; no task status is promoted
until corresponding evidence is recorded.
