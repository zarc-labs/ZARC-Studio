# Verification

## Evidence policy
Every product requirement stays DRAFT until the complete acceptance criterion has evidence at a pinned source. Unit tests demonstrate narrow prototype behaviours only; a record may not borrow evidence from a broader or narrower criterion. Each record in `requirements/evidence.json` names source file hashes, environment, input, expected, actual, limitations, reviewer and timestamp, and `tools/register.py` marks it stale the moment a pinned file changes.
## Verdict ladder
- DRAFT — nothing executed; evidence is NOT RUN.
- TESTED — an internal test, internal review or browser smoke record covers the complete acceptance criterion. This is an internal claim only.
- ACCEPTED — requires a named owner approval in `requirements/authority.json` with a revision-bound manifest digest over the exact accepted criterion and evidence records. The coding agent never writes this state, and an unsupported acceptance is rejected by the validator.

Distinguish internal test, external independent test, physical validation and formal acceptance; only the first exists here. `python tools/register.py --self-test` exercises the existing ladder cases and the new synthetic provenance cases. `python tests/test_register_provenance.py -v` independently exercises the actual validator on isolated v1/v2 fixtures, including a valid legacy TESTED record, a valid revision-bound record, stale criterion/source refusal and exact approval scope. See [criterion and evidence provenance](criterion-evidence-provenance.md) for the opt-in v2 scheme and migration restrictions. Existing v1 records still require current source pins; no historical evidence is automatically upgraded, and no owner acceptance is claimed.
## Gates
G0 controlled requirements and upstream pin; G1 deterministic offline reference slice and negative tests; G2 qualified renderer and extension contract; G3 admitted signal recording and replay; G4 simulator and architecture validation; G5 independent interoperability and release review. Every gate publishes actual outcomes and unresolved defects. No automatic release on tests alone.
## Offline dependency installation

Foundation now runs the ordinary pinned npm install with a fresh dedicated cache, then verifies a new-directory npm offline restoration and compares the installed files. The [operations procedure](operations.md#reproduce-dependency-installation-offline-linux-candidate) provides the command and limitations. The workflow retains `studio-offline-install-evidence` even on failure. Review the exact Studio revision, Node/npm versions, package/lock/script digests, seed and restored inventories, install logs, source and file comparison results, final stage and exit code. The loopback synthetic fixture suite separately tests successful restoration, unchanged evidence on repeated output, source drift and a missing package. This adds a verification route for issue #72, not a passed exact-main verdict. Approved retained cache distribution, network isolation, native and browser tool installation, independent execution and product acceptance remain outstanding.

## Performance
Candidate targets: 60 FPS at 1080p on named reference host, p95 interaction latency <=100 ms under an agreed workload; measure sample throughput, queue drops, memory, frame-time p95/p99 and startup. Targets are proposed, not measurements. Define host, dataset, duration, warmup and repetitions before benchmarking. Browser qualification and accessibility testing remain outstanding.
### Reference host performance campaign

From a clean tracked Studio checkout, run:

```sh
node tools/reference-performance.mjs > /tmp/studio-reference-performance.json
node --test tests/performance-harness.test.mjs tests/reference-performance.test.mjs
```

The version-1 workload executes 128 fixed logical 100 ms steps for each distributed, domain, zonal, centralized and hybrid EV template, seed 1, one warmup and three measured repetitions, through the existing synthetic reference provider. Every repetition constructs and closes its own engine. The JSON report records exact clean source revision, provider version, project and input digests, host OS/CPU/memory and Node version, raw host step intervals, nearest-rank p50/p95/p99, initialization, total elapsed time, throughput, process CPU, sampled RSS/heap and process lifetime maximum RSS. Every frame and final snapshot contributes to a deterministic digest; mismatch produces HOLD and a nonzero exit. Optional `--max-p95-step-ms NUMBER` adds an explicitly caller-selected candidate budget, not an approved requirement threshold. The Foundation job retains the report and stderr; inspect the exact workflow result and report rather than inferring a pass from the workflow definition.

Timing includes instrumentation and scheduling; memory snapshots are not workload peaks. These are synthetic process-host observations, not native ECU execution, renderer frame timing, network latency, GPU qualification, UI interaction, physical timing, or independent acceptance. Representative low-end/laptop/workstation campaigns, native resource allocation and approved regression budgets remain outstanding. Product acceptance remains NOT RUN.

## Browser evidence
`tools/browser-smoke.mjs` runs a pinned Playwright Chromium with SwiftShader, blocks all external requests, imports a bounded local GLB, applies its declared component anchors and uploads the renderer diagnostics plus the imported-shell and procedural-vehicle screenshots as workflow artifacts. This is an internal smoke result on software rasterization, not GPU qualification, frame-time benchmarking or accessibility evidence. The local run recorded for the premium 3D increment is logged in `evidence/README.md`.
## Host platforms
The gates and the Node suite run on Linux and on an unelevated Windows host. Two platform differences are handled explicitly rather than by lowering a claim. The Python harnesses resolve `python` on Windows and `python3` elsewhere, because the `python3` name on Windows is a Store alias that exits non-zero; `tools/browser-smoke.mjs` and the browser workflows are unaffected. The symbolic-link tamper vectors and the Playwright browser scenarios need a privilege or a downloaded browser binary that an unelevated Windows host does not provide, so they run wherever the platform supplies them and report an explicit skip reason where it does not. Linux CI exercises all of them. No platform difference changes a verdict, an evidence record or a task or requirement status.

## Owner direction — continuous comprehensive verification

The [shared approved direction](governance/continuous-verification-direction-2026-12-12.json) retains the Studio evidence ladder and requires continuous requirements-based positive, negative, boundary, integration and regression verification for the allocated scope. Preserve the exact source and configuration basis, explicit exclusions and raw outcomes. Virtual observations, independent assessment, physical qualification and formal product acceptance remain distinct. Queued or missing required results cannot pass a gate. No new evidence or verdict is created by this direction.

## Scoped semantic rename regression

Run `node --test tests/semantic-rename.test.mjs` for atomic imported-copy edits, CRLF preservation, stale and missing source refusal, range bounds, overlapping edits and identity ambiguity. The four isolated unit tests passed for the merged WP-05 increment. The UI requires explicit confirmation, rejects a changed workspace and does not write host source files. Real browser/clangd integration, persistent indexing and general multi-language refactoring remain unqualified. See [Source Workbench](source-workbench-candidate.md).

## Retained ECU artifact inspection

Run `node --test tests/build-evidence.test.mjs tests/native-development.test.mjs` for outcome reconciliation, artifact identity and retained-build history regressions. Five scoped artifact/outcome tests passed for the WP-09 increment. Filesystem integration and actual native execution qualification are separate; an artifact match does not establish a new execution or safe automatic resumption. See [retained build recovery](../desktop/README.md#retained-build-recovery-after-host-restart).

## Saved-project identity regression

Run `node --test tests/project-context.test.mjs tests/runtime-workspace.test.mjs` for immutable identity, all seven stale dimensions, unavailable identity and HTTP build-status association across workspace save/restore. The three isolated identity tests passed under Node 22.16.0 with exact matching source/test Git blob IDs; the new HTTP integration test and full suite remain NOT RUN here. The architecture publication was reconciled from the previous publication, remote inventory and changed import graphs; run `python tools/architecture.py --generate` and the existing drift gate on a complete checkout. The native host now admits the exact semantic-rename module and shared identity module needed by its pages, without expanding host execution permissions. Product acceptance remains NOT RUN.

## Paired verification audit and outstanding evidence

The [dated paired engineering closure record](governance/engineering-closure-status.md) records the exact inspected revisions, 17 newly rerun scoped tests, architecture publication membership, source-pin audit, and CI limitations. [Studio #317](https://github.com/zarc-labs/ZARC-Studio/issues/317) records the stale `V-STU-SAFE-002` trust-document source pin. A matching source hash is an integrity check, not execution or semantic acceptance; a stale record cannot support a TESTED verdict. The stale SAFE-002 record has been withdrawn; the active register and trace and their generated publications now report DRAFT / NOT RUN for this requirement. Its historical review is preserved in Git at `184c3ea80a84d20923a3d6cddf1e1cd0f7b0061d`. The feature-status count is a historical snapshot, not the current register count. A scoped review of the public-facing text did not establish the full release-text and evidence-link criterion, so a new complete review and exact-revision integrated validation are still required. Current integrated and product acceptance claims remain withheld.

## Saved-project one-action build regression

Run `node --test tests/saved-project-build.test.mjs tests/runtime-workspace.test.mjs`. Six focused orchestration unit tests passed under Node 22.16.0 against an isolated reconstruction with matching Git blob IDs for the new helper, test and existing project identity dependency. The tests cover stage ordering, stale selection and editor, active-job refusal, uncertain save, changed stored bytes or source/mode, and uncertain start without retries. The HTTP fixture now exercises the orchestration through the actual workspace transport with a synthetic build service. That fixture, full browser/native integration and complete architecture generation remain NOT RUN here. See [Architecture Workbench](agent05-architecture-workbench.md#save-edits-and-build). Product acceptance remains NOT RUN.
