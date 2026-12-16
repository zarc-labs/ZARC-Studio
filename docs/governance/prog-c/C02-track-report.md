# Programme C — Track C02 report: Project management and persistence

Branch `prog-c/c02-project-persistence`, base `592af34` (origin/main).
Worktree `C:\workspace\prog-c-wt\c02`. Ownership declared in
`docs/governance/prog-c/C02-ownership.json` (committed early, `e51453e`).

## Plan target audit (§5.2)

Target: complete project creation, opening, closing, cloning, import/export,
portable paths, workspace storage, version history, autosave, checkpointing,
recovery, project templates, ECU configurations, settings, artifact
associations and Git integration. Acceptance: a project must survive
application restart and supported failure/recovery scenarios without losing
data that the persistence contract promises to preserve.

| Plan target | Current state at audit | Implemented by C02 | Remaining |
|---|---|---|---|
| Creation / templates | `lab/project.mjs` `createProject` + `lab/domain.mjs` templates; tested (`tests/project.test.mjs`) | none needed | none |
| Opening / closing | store `read`/`close`, workspace `select`/`close`, `createWorkspaceProjectBinding.load` | restart acceptance coverage added | none |
| Cloning | no dedicated API; supported by workspace duplication (`add`) and export→import round trip, tested | cross-process persistence proof added | dedicated clone API not added (integration item; no consumer requires it) |
| Import / export | `parseProject`/`serializeProject`, sharing packages (`tools/project-sharing-package.mjs`), backup export/import in `studio/project-services.mjs` | file round-trip persistence test added | none |
| Portable paths | `core/portable-project-paths.mjs` + `cli/project-paths.mjs` | persisted-file round trip across restart added | none |
| Workspace storage | `services/storage.mjs` workspace codec (shared, not owned) + `lab/project.mjs` workspace model | restart + corruption/recovery acceptance added | none |
| Version history | store retains `project.previous.json` and `project.recovery.json` | multi-process autosave history test added | history depth is one previous revision by contract; deeper history not promised |
| Autosave | `cli/project-autosave.mjs` (bounded, explicit pin) + Studio autosave in `studio/project-services.mjs` | interrupted-run failure injection test added | none |
| Checkpointing | architecture snapshots (`lab/project.mjs`), scratch/recovery checkpoints in other tracks' modules | snapshot file round trip across restart added | none |
| Recovery | `createWorkspaceRecovery`, store `restorePrevious`, explicit corruption handling | crash-corruption → recovery → second restart acceptance added | none |
| ECU configurations / settings | admitted project configuration fields (`ecus`, `parameters`) validated by `lab/domain.mjs` | none needed | none |
| Artifact associations | `cli/project-artifacts.mjs` read-only ledger inventory | none needed | none |
| Git integration | `cli/project-git-status.mjs` read-only porcelain-v2 status | none needed | no mutation/fetch by design |

Audit outcome: the owned production modules already implement the §5.2 scope
with strong existing coverage (`tests/project*.test.mjs`, `tests/storage.test.mjs`,
`tests/release-record.test.mjs`, `tests/retention-policy.test.mjs`,
`tests/saved-project-build.test.mjs`). The genuine gap was verification of the
track acceptance criterion itself: no test exercised save → restart → reopen
and failure injection → recovery across the owned modules as one contract.
`tests/project-restart-recovery.test.mjs` (7 tests) closes that gap:

1. Saved project survives restart and reopen in a fresh store instance, with
   the previous revision retained.
2. Autosave and watch CLIs persist through separate spawned process runs with
   full version history and lock release.
3. Crash corruption of the current file is detected (CORRUPT), never silently
   overwritten, recovered via `restorePrevious`, and the recovered revision
   survives a second restart; the damaged bytes are preserved as the recovery
   copy.
4. Multi-project workspace survives restart with its active selection and
   recovers after corruption, then survives another restart.
5. An autosave run interrupted by injected failure never loses the last
   committed revision across restart.
6. A fresh binding session re-binds the saved edit after restart and refuses
   the stale pre-restart revision (competing-writer failure scenario).
7. Portable paths, architecture snapshots and sharing packages round-trip
   through persisted files.

No production code changes were needed in owned files; no public API of
`lab/project.mjs` was altered.

## Gate results (verbatim)

- `npm test` (node tools/run-tests.mjs): final summary verbatim —
  "ℹ tests 1180 / ℹ suites 0 / ℹ pass 1143 / ℹ fail 2 / ℹ cancelled 0 / ℹ skipped 35 / ℹ todo 0 / ℹ duration_ms 495069.895".
  The 2 failures are exactly the known baseline set owned by PR #631:
  `tests/ci-main-consolidation.test.mjs` ("exactly one automatic main workflow
  reaches every existing standalone verification workflow") and
  `tests/source-trace.test.mjs` ("direct source trace pins and unique selectors
  resolve in current checkout"). No other test fails.
- `python tools/architecture.py`: "14 layers, 364 classified files, 572 edges; publication consistent" (exit 0)
- `python tools/architecture.py --self-test`: "27 negative cases rejected" (exit 0)
- `python tools/register.py`: "71 unique requirements; 9 tested; 0 accepted; publication consistent" (exit 0)
- `python tools/verify.py`: "71 unique requirements; 9 tested; 0 accepted; publication consistent" (exit 0)
- `python tools/source_quality.py`: exit 0
- `node tools/licence.mjs --check`: "1 dependencies admitted; docs/licences.md is current" (exit 0)
- Scoped owned-area runs during development: `tests/project-restart-recovery.test.mjs` 7/7 pass; combined owned-area groups 54/54 and 37/37 pass, 0 failures.

## Baseline failure disclosure

Pristine `592af34` fails 3 known tests. Baseline failure 1
(`tests/architecture.test.mjs`, stale `docs/architecture-boundaries.md`)
legitimately disappears on this branch because `python tools/architecture.py
--generate` was run after the new test file was added (the regeneration also
includes the known 2-line reordering and adds the new test's import edges).
Baseline failures 2 (`tests/ci-main-consolidation.test.mjs`) and 3
(`tests/source-trace.test.mjs`) are owned by open PR #631 and are expected to
remain failing here; they are untouched.

## Honest gaps / NOT RUN

- Browser-dependent smoke (`tools/browser-smoke.mjs`, Playwright Chrome channel): NOT RUN — not exercised in this track run; register evidence for browser smoke belongs to earlier PHASE 6 runs.
- No hardware, emulator or physical-adapter claims are made.
- Deeper project version history (beyond one previous revision plus recovery
  copy) is not implemented because the persistence contract does not promise
  it; adding it would require register-approved scope change.
- `services/workspace.mjs` and `services/project-session.mjs` remain
  `_planned`; they were not created (hard failure per COMMON.md). Session
  storage integration stays with their owner track.

## Integration items

1. `requirements/tasks.json`: PRJ-014 (project migration) is NOT_STARTED even
   though `tools/project-migration.mjs` and `tests/project-migration.test.mjs`
   exist; owner/integrator may re-status using this run's evidence.
2. `requirements/tasks.json`: PRJ-010/011/012/013/016/017/018/020/022 remain
   IN_PROGRESS; C02 adds `tests/project-restart-recovery.test.mjs` covering
   PRJ-011/012/013 acceptance wording (restart and failure recovery).
3. Session storage for the Studio UI needs `services/project-session.mjs`
   (owned by its boundary track); C02 could not add it.
4. A dedicated project-clone API is not provided; cloning is supported via
   workspace duplication plus export/import. If the plan intends a first-class
   clone operation, it needs an owner decision before implementation.