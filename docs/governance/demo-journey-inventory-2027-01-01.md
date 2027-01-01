# Demo journey inventory — product entrypoint surfaces, 2027-01-01

Token: `DELEGATED_AGENT_INVENTORY_2027-01-01`
Lane: `studio-browser-demo`. Measured on `release/7.0.0-rc`: the markup and module inventory was read
at `bbc3cb05292408fb5edc1107a902b36073ceea06`. The retained harness report carries
`revision: 6fcfc766…` because the branch moved under this task — two identity commits (`f6c92bfc`,
`63bf7648`) landed from another lane mid-run and then this lane's own commits were recorded — and
`tools/browser-smoke.mjs` stamps `git rev-parse HEAD` at run time. The product path these rows describe
was not changed by any of them (changelog, narrative sites, version-identity records). Working tree
additionally dirty in `next/**`, `.github/workflows/*` and `evidence/test-manifest.json` — files this
lane does not own and did not modify.

## Honesty limits of this record

- This is an **agent-authored inventory, not an independent review**. Nothing here is reviewed,
  approved, audited, certified, qualified or compliant. `acceptance` stays `NOT RUN`.
- Every class label below comes from **reading shipped files plus runs executed on this host on
  2027-01-01**: `npm run smoke` twice (real Playwright bundled chromium — 48 checks before this lane's
  harness change, 49 after, both exit 0), the two `lab-browser` browser commands
  (`node tools/qa-browser-controls.mjs --inventory` and `ZARC_VISUAL_MATRIX=1 …`, both exit 0), and
  `npm test` (exit 0 baseline, see "Measurement basis"). A surface marked IMPLEMENTED-TESTED was
  executed by an automated test in one of those runs; **a surface is not labelled demonstrated unless
  the run that executed it is named in its row.**
- What was *not* done for this record: no GPU (software rasterization only), no real ECU, no vcan,
  no ZARC native runtime host, no accessibility audit beyond the automated axe leg, no human visual
  review (`report.visualReview` rows carry `review: NOT REVIEWED`), no second machine, no clean
  fresh-clone rebuild (reachability is argued from the shipped files and the served-source byte match,
  not from a `git clone` of this tip into an empty directory).
- Classification was made from control *counts* and module *imports*, so "extent" measures the shipped
  markup, not the semantic depth of each control.

## Classes used

| Class | Meaning |
|---|---|
| IMPLEMENTED-TESTED | Shipped, reachable from the entrypoint, and driven by a named automated test that ran on this host |
| IMPLEMENTED-UNTESTED | Shipped and reachable, but no test drives it (at most its bytes/text are pinned) |
| EXPERIMENTAL | Shipped but needs a host capability the documented standalone path does not supply (native runtime host, ZARC estate, python, GPU, electron, network); real legs skip |
| HISTORICAL-EVIDENCE-ONLY | Digest-pinned bytes of a superseded authority, rendered/refused as evidence, not a supported product path |
| NOT-PRESENT | Referenced or described but absent from this checkout / from the entrypoint |

## Measurement basis

Command ledger (full transcript in `evidence/browser-demo-2027-01-01/commands.txt`):

```
node tools/serve.mjs 8760 --bind 127.0.0.1 --quiet        # entrypoint host, kept running
npm run smoke                                             # pre-change baseline, exit 0, 48 checks -> build/browser/studio-ZQsX68/run.json
npm run smoke                                             # post-change, exit 0, 49 checks -> evidence/browser-demo-2027-01-01/run.json
node tools/qa-browser-controls.mjs --inventory            # exact lab-browser line 1
ZARC_VISUAL_MATRIX=1 node tools/qa-browser-controls.mjs    # exact lab-browser line 2 (66-viewport matrix)
npm test (no PATH shim)                                   # exit 1, 34 not-ok, spawnSync python ENOENT
PATH=/tmp/zarc-700/pyshim:$PATH npm test                   # baseline: batch1 2223 tests / 2218 pass / 0 fail / 5 skipped
                                                          #          batch2 1825 tests / 1802 pass / 0 fail / 23 skipped
                                                          #          whole  4048 / 4020 / 0 fail / 28 skipped, exit 0
PATH=/tmp/zarc-700/pyshim:$PATH npm test                   # after this lane's change: batch1 2211 pass / 7 fail,
                                                          #          batch2 unchanged 1802 / 0, whole 4048 / 4013 / 7 / 28, exit 1.
                                                          #          All 7 legs are another lane's untracked
                                                          #          .github/workflows/next-surface.yml (32 workflow files
                                                          #          on disk vs 31 tracked, pinned in docs/licences.md:44);
                                                          #          see evidence/browser-demo-2027-01-01/npm-test-rerun.txt.
```

`npm test` needed `PATH=/tmp/zarc-700/pyshim:$PATH`: without it 34 assertions failed on
`spawnSync python ENOENT` (host has no `python` binary). The product path itself needs no python.
The root suite never *executes* `tools/browser-smoke.mjs` — five suites pin its literal text
(`tests/dev-server-compression.test.mjs:222`, `tests/graphics-runtime-engine.test.mjs:401/455/518`,
`tests/next-studio.test.mjs:1110`, `tests/oaif5-zonal-lab.test.mjs:325`,
`tests/w3-test-harness.test.mjs:64`); only `npm run smoke` / `node tools/qa-browser-controls.mjs`
run it, i.e. the manually invoked `lab-browser` leg. Rows citing "smoke" therefore describe a real
browser execution that `npm test` does not reproduce.

## A — Entrypoint and shell surfaces

| # | Surface | Extent | Implementing file | Clean-clone reachable | Runtime dependency | Executed by | Class |
|---|---|---|---|---|---|---|---|
| A1 | Loopback static host + document load | 1 008 element ids served; brotli on 33/33 compressible sources; first load 155 requests / 2 171 710 B transfer | `tools/serve.mjs` | yes (`node tools/serve.mjs 8760`) | none | `npm run smoke` `served-source-byte-match`, `compression-state-recorded`, `first-load-transfer-recorded`; `tests/dev-server-compression.test.mjs` (real browser) | IMPLEMENTED-TESTED |
| A2 | `npm start` python server route | one script line | `package.json` `"start"` | **no** on a host without `python` | python3 | root suite fails 34 assertions without a `python` shim | EXPERIMENTAL |
| A3 | Shell boot order / interactive-ready / render paint | 3 ordered marks | `studio/app.mjs` | yes | none | `tests/next-studio.test.mjs` "shell boot order…" (real chromium) | IMPLEMENTED-TESTED |
| A4 | Topbar chrome (project title, maturity badge, `#demoCenterOpen`, Quick start, Search, Explorer/Inspector/Focus/Present, Settings) | 8 buttons + the brand link in the served HTML; badge text "Local development candidate · no acceptance claim" | `index.html:37`, `studio/app.mjs:555` | yes | none | smoke `vehicle-entry`; `tests/next-studio.test.mjs` "every view states its provenance class…" | IMPLEMENTED-TESTED |
| A5 | Rail nav + tab strip + guard notice geometry | 11 nav buttons built at runtime (`data-page-id` is absent from the served HTML: 0 matches in `index.html`) | `studio/app.mjs:611` | yes | none | `tests/next-studio.test.mjs` "first-screen geometry…" | IMPLEMENTED-TESTED |
| A6 | Command palette (Ctrl/⌘K, 4 category filters, arrow/Home/End nav) | grouped results, per-category counts | `studio/app.mjs` (search) | yes | none | smoke `engineering-search`, `categorized-command-search-and-keyboard-navigation` | IMPLEMENTED-TESTED |
| A7 | Locale switching / RTL / persistence / a11y labels / Unicode | `languages()` set | `studio/i18n.mjs` | yes | none | `tests/i18n-browser.test.mjs` "locale browser matrix…" (real chromium) | IMPLEMENTED-TESTED |
| A8 | Viewport + theme + named layouts + six role presets | 6 review viewports (`tools/qa-workspace-coverage.mjs:6` — 1280×720, 1920×1080, 2560×1440, 3840×2160, 3440×1440, 390×844); named save/load/remove with refusal; 6 presets | `studio/layout-recovery.mjs`, `studio/nested-docking.mjs`, `studio/workspace-presets.mjs` | yes | none | smoke `layout-and-theme`, `named-layout`, `layout-removal-refusal`, `six-role-presets-preserve-project-scratch`; the 66-frame matrix needs `ZARC_VISUAL_MATRIX=1` | IMPLEMENTED-TESTED |
| A9 | Android-central reference journey (auto-imported) | separate reference page | `studio/android-central-demo.mjs`, `tools/android-central-browser.mjs` | yes | none | smoke `android-central-reference-journey`; `tests/android-central-browser-admission.test.mjs` | IMPLEMENTED-TESTED |
| A10 | Zero-backend / zero-external-origin guarantees | 0 off-origin requests observed | `docs/standalone-demo.md` | yes | none | smoke `no-page-errors-or-external-requests` (`external` and `errors` both `[]`); `tests/standalone-external-origins.test.mjs`, `tests/standalone-no-backend.test.mjs` | IMPLEMENTED-TESTED |

## B — The eleven engineering perspectives

`studio/app.mjs:298` lists 11 ids and `index.html` ships 11 `<section data-page=…>` with a
`data-provenance` attribute each (`vehicle` SYNTHETIC, `architecture` AUTHORED, `hardware` SYNTHETIC,
`software` AUTHORED, `simulation` SYNTHETIC, `measurement` SYNTHETIC, `diagnostics` SYNTHETIC,
`requirements` AUTHORED, `verification` SYNTHETIC, `project` AUTHORED, `assistant` CANDIDATE).
Claim (a) of the external assessment is therefore **true as measured**: eleven perspectives with one
shared project/ECU selection (`#activeProject`, `#projectTitle`, `#componentList` "shared across
workspaces", `#selectedInfo`). Note `tools/qa-workspace-coverage.mjs` `REQUIRED_WORKSPACES` covers
only **10** — `assistant` is excluded from the coverage requirement, and smoke's
`all-workspaces-reachable` iterates the 11.

| # | Perspective | Extent measured in shipped markup | Implementing modules | Clean-clone | Runtime dependency | Executed by | Class |
|---|---|---|---|---|---|---|---|
| B1 | vehicle | 58 buttons / 83 inputs / 7 details / 180 ids; 13 subsections (hierarchy, transform, gizmos, snapping, alignment, layers, tags, material, collision, pivot, lighting, HDRI, media companion) | `lab/renderer.mjs`, `lab/vehicle-geometry.mjs`, `lab/gltf.mjs`, `studio/scene-editor.mjs` | yes | WebGL2 under SwiftShader (no GPU) | smoke `vehicle-entry`, `reference-capture-and-analysis`; `tests/stu-3d-*.test.mjs`; `report.renderer="WebGL2"`, `telemetryLine="WebGL2 · 2 · software-minimum …"` | IMPLEMENTED-TESTED |
| B2 | architecture | 13/14/8/57; component selection, connections, service placement, reference alternatives | `lab/architecture-model.mjs`, `studio/service-allocation.mjs`, `studio/oaif5-zonal-lab.mjs` (lazy) | yes | none | smoke `architecture-selection`, `selected-component-network-electrical-software-graphs`, `five-reference-architecture-semantic-comparison`, `architecture-tradeoff-bom-and-unknown-assumptions`, `architecture-snapshot-review-refusal-restore-undo-redo` | IMPLEMENTED-TESTED |
| B3 | hardware | **0 buttons / 2 inputs / 0 details / 7 ids** — declared allocation, observed reference signals, vendor signal extensions, observed reference hardware; read-only in shipped markup | `studio/app.mjs` (allocation text), `lab/native-twin-observations.mjs` | yes | observed rows need a native host | smoke `all-workspaces-reachable` only (reachability) | IMPLEMENTED-UNTESTED |
| B4 | software | 38/26/3/84; compiler profile planning, compiler diagnostics, authorized native development | `core/source-workbench.mjs`, `studio/development.mjs` | yes | native development + compiler actions need an authorized pinned host | smoke `source-preview`, `source-preview-invalidated-on-edit`, `source-preview-refusal-preserves-text`; `tests/native-development.test.mjs` (1 skip: host authorization) | IMPLEMENTED-TESTED (offline path); EXPERIMENTAL (native-authorised path) |
| B5 | simulation | 25/32/12/87; educational reference simulation, authorized native runtime, native P01 observation twin | `lab/simulation-reference.mjs`, `lab/simulation-sweep.mjs`, `studio/runtime.mjs`, `studio/virtual-simulation.mjs` (lazy) | yes | native runtime needs a ZARC host bridge (`ui/runtime-client.mjs` fetches a provider origin); reference sim needs none | smoke `worker-synthetic-scenario`, `reference-parameter-sweep`; `tests/virtual-simulation.test.mjs`, `tests/runtime-bridge.test.mjs` (12 host skips), `tests/runtime-workspace.test.mjs` (5 host skips) | IMPLEMENTED-TESTED (reference); EXPERIMENTAL (native) |
| B6 | measurement | 50/49/11/141; signal analysis, compare recordings, offline calibration, retained samples | `lab/measurement.mjs`, `lab/measurement-analysis.mjs`, `lab/instruments.mjs`, `studio/measurement-tools.mjs` | yes | none | smoke `retained-event-replay`, `triggered-capture`, `synchronized-tracks-and-annotations`, `measurement-track-layout-export-import`, `recording-replacement-refusal`; `tests/de-measurement-views.test.mjs` (real chromium) | IMPLEMENTED-TESTED |
| B7 | diagnostics | 15/6/5/34; no `<h2>` subsection titles in shipped markup | `diagnostics/view.mjs`, `diagnostics/session.mjs`, `diagnostics/injection.mjs` | yes | virtual diagnostic env is in-process | smoke `all-workspaces-reachable`; `tests/diag-session-start.test.mjs` (real chromium), `tests/core-dump-analysis.test.mjs`, `tests/crash-analysis.test.mjs` | IMPLEMENTED-TESTED (node + session legs), IMPLEMENTED-UNTESTED (browser click-through of its own panel) |
| B8 | requirements | 32/23/5/75; trace table, exchange, local project requirement draft | `requirements/trace-model.mjs`, `requirements/draft-model.mjs`, `studio/requirements.mjs` | yes | draft save is browser-local storage | smoke `requirements-exchange`, `draft-reset-refusal-preserves-record`; `tests/runtime-workspace.test.mjs` "requirements studio browser: explicit local save, reload, stale save refusal and ReqIF roundtrip" (real chromium, ok 338) | IMPLEMENTED-TESTED |
| B9 | verification | 28/16/8/65; synthetic assertion results, verify exported evidence package, controlled evidence | `studio/scenario-regression.mjs`, `studio/virtual-simulation.mjs`, `core/qa-release-gate.mjs` | yes | controlled evidence needs a retained package | smoke `local-safety-review`; `tests/scenario-assertions.test.mjs`, `tests/scenario-regression.test.mjs`, `tests/qa-release-gate.test.mjs` | IMPLEMENTED-TESTED |
| B10 | project | 95/47/12/235 — the largest surface: open configurations, recovery, engineering review export, trusted native workspace, exact stored project build, engineering collaboration, workspace notes, component explorer, inspector, reference signal monitor, scratch checkpoint, portable configuration | `lab/project.mjs`, `studio/project-services.mjs`, `studio/engineering.mjs`, `core/saved-project-build.mjs`, `core/workspace-selection.mjs` | yes | native workspace / stored build need a host bridge | smoke `project-create-cancel-preserves-selection`, `project-isolation`, `six-role-presets-preserve-project-scratch`; `tests/workspace-selection.test.mjs`, `tests/workspace-persistence-scope.test.mjs`, `tests/project-history.test.mjs`, `tests/project-artifacts.test.mjs`, `tests/collaboration-artifacts.test.mjs` (native workspace + stored build legs skip with the runtime-host family) | IMPLEMENTED-TESTED |
| B11 | assistant | **0 controls in shipped markup**; built at runtime by `studio/assistant-workspace.mjs` (`$('assistantWorkspace')`, `studio/app.mjs:2199`); providers `deterministic-mock` + `local-engineering` offline, `operator-model` disabled until a host admission (64-hex token) is presented | `studio/assistant-workspace.mjs`, `core/assistant-context.mjs`, `core/assistant-policy.mjs` | yes | operator-model needs a same-origin `/api/v1/assistant/…` backend — absent standalone | smoke reachability only; node tests `assistant-*.test.mjs`; **no browser leg clicks inside the assistant panel**, and it is outside `REQUIRED_WORKSPACES` | IMPLEMENTED-TESTED (offline contract) / EXPERIMENTAL (operator-model path, unreachable without a backend) |

## C — Cross-cutting journey surfaces (the Demo Center path)

| # | Surface | Extent | Implementing file | Clean-clone | Runtime dependency | Executed by | Class |
|---|---|---|---|---|---|---|---|
| C1 | Demo Center dialog open/close, 25 guides list | `#demoCenterOpen` → `dialog.demo-center`; `DEMOS` = guides 01–25 (guide `05` = `FLAGSHIP`) | `studio/app.mjs:2402`, `studio/ecu-replacement.mjs:DEMOS` | yes | none | smoke `all-guided-demo-browser-routes` (24 guides ×4 recorded inspections + flagship) | IMPLEMENTED-TESTED |
| C2 | Flagship Genesis journey, 20 steps | dialog text as rendered: "DEMO 05 / 25 · Multi-vendor ECU replacement · Traverses 5 workspaces (vehicle, architecture, simulation, measurement, verification) in 20 steps, on data this workspace declares as SYNTHETIC / AUTHORED · Expected outcome · Reject the under-budget candidate, accept the alternative and restore the original"; contract table at step 3 (`obstacle_front_left`), 2 contract tables at step 6 | `studio/ecu-replacement.mjs:FLAGSHIP`, `studio/app.mjs:execute()` | yes | none | smoke `genesis-flagship-contract-replacement-regression-export-restore` — all 20 steps ran with `.dc-error` count 0 at every step; `evidence/browser-demo-2027-01-01/demo-center.png` and `demo-flagship-export.png` are captures of that dialog at step 1 and step 19/20 | IMPLEMENTED-TESTED |
| C3 | Six-node Genesis project creation from the demo | confirm dialog "Create a separate Genesis demonstration project…" accepted; nodes `hpc` + FL/FR/RL/RR/cabin-body, 5 declared links | `lab/project.mjs:createGenesisProject` | yes | none | same smoke check; `tests/genesis-zonal-reference.test.mjs`, `tests/ecu-replacement.test.mjs` | IMPLEMENTED-TESTED |
| C4 | ECU selection + validated virtual controller replacement | `SUPPLIER_FIXTURE` with an `insufficient` (cpu 0) and an `alternate` (cpu 48) candidate; `planDemoReplacement` throws `/CPU budget exceeded/` | `studio/ecu-replacement.mjs` | yes | none | smoke `virtual-ecu-replacement-refusal-apply-undo`, `ecu-removal-preview-refusal-preserves-selection` (dialog records show dismiss then accept) | IMPLEMENTED-TESTED |
| C5 | Scenario reference run + regression compare | `runDemoReference` 50 `INPUTS` steps; `compareDemoRuns` → `match`; `records.find(step 15).outcome.match === true` asserted | `studio/ecu-replacement.mjs`, `studio/scenario-regression.mjs` | yes | none | smoke flagship check (export parsed in-browser) | IMPLEMENTED-TESTED |
| C6 | Demo report export (`zarc-demo-05.json`) | download at flagship step 18, `classification:'Synthetic demonstration candidate'`, 19 step records, 555 434 B | `studio/app.mjs:exportReport()` | yes | none | smoke flagship check reads the downloaded bytes and now retains them (`demo-journey-artifacts-retained`); **before this lane the harness asserted the export and discarded it with the browser context** | IMPLEMENTED-TESTED |
| C7 | Live / again-rendered signal charts | live hold/freeze latch, plot + table of admitted samples | `studio/runtime.mjs`, `lab/instruments.mjs` | yes | real live rows need a native grant host; reference rows are in-process | smoke `retained-event-replay`, `synchronized-tracks-and-annotations`; native live rows: `tests/runtime-native-measurement.test.mjs` skips on this host | IMPLEMENTED-TESTED (reference) / EXPERIMENTAL (native grant) |
| C8 | Recording save + replay | capture replacement refusal, triggered capture, track export/import round-trip | `lab/measurement.mjs` | yes | none | smoke `recording-replacement-refusal`, `triggered-capture`, `measurement-track-layout-export-import`, `retained-event-replay` | IMPLEMENTED-TESTED |
| C9 | Engineering review / report export from the project page | export section + review text | `studio/engineering.mjs` | yes | none | smoke `requirements-exchange`, `reference-capture-and-analysis` | IMPLEMENTED-TESTED |
| C10 | OAIF 7 native declaration admission (positive) | browser twin admits an authored `oaif.semantic-library/1` + `oaif.typed-composition/1` pair; refuses `CONTEXT_REQUIRED`, then `Source SHA-256 mismatch`, then ADMIT | `core/oaif-browser-admission.mjs`, `studio/oaif-review-panel.mjs`, `core/oaif-admission-core.mjs` | yes | WebCrypto SHA-256 (browser) | smoke `oaif7-native-declaration-context-refusal-and-inspection`; `tests/oaif-native-admission.test.mjs` "production browser panel admits native frozen declarations and refuses a changed source" (ok 2000) | IMPLEMENTED-TESTED |
| C11 | OAIF 7 admission negative historical vector | `examples/temperature.json` fed to the OAIF 7 admission refuses `SCHEMA`, asserted in-page via `#oaifReviewStatus` | `tools/browser-smoke.mjs:267-338` | yes | none | smoke `oaif-retired-declaration-refused-in-browser` — the refusal is the **expected** result | IMPLEMENTED-TESTED |
| C12 | OAIF 6.0.0 digest-pinned carrier corpus (59 payloads, 35-vector conformance set) | 6 payloads carry Edition-6-era `format` strings, **0 of 59** use any of the 10 admitted `oaif.*/1` ids; 45 refuse `SCHEMA`, 14 `PARSE_REFUSE`; carrier refusal set (`consumer_cutover:NOT_AUTHORIZED`, `release_authorization:NOT_GRANTED`, …) | `studio/oaif5-authority.mjs`, `studio/oaif5-zonal-lab.mjs`, `studio/oaif5-conformance.mjs` | yes | none | smoke `oaif5-canonicalisation-corpus-in-browser`, `oaif5-zonal-vocabulary-placement-and-refusal`; `tests/oaif5-contract.test.mjs`, `tests/oaif-single-authority.test.mjs`, `tests/oaif5-conformance.test.mjs` | HISTORICAL-EVIDENCE-ONLY |
| C13 | ZARC estate interop bridge (sibling checkout) | `ZARC_SOURCE` else default sibling `../../ZARC` → `/run/media/sharp/white/projects/ZARC`, **which does not exist on this host** | `lab/demo-runtime-interop.mjs:36-43` | no | ZARC checkout | `tests/demo-runtime-interop.test.mjs` skips with "ZARC estate not present … Set `ZARC_REQUIRE_ZARC_ESTATE=1` to turn this skip into a failure" | EXPERIMENTAL |
| C14 | Electron desktop candidate workspace | `npm run start:workspace`, `start:desktop-candidate` | `desktop/main.mjs` | **no** — electron is not an admitted dependency; `productEntrypoint` is the browser workspace | electron | `tests/desktop-candidate-preflight.test.mjs` asserts `runtimeAdmitted:false`, `launchableFromCleanClone:false`, `NOT_QUALIFIED` | EXPERIMENTAL |
| C15 | `next/` second frontend | own `next/index.html`, own test entrypoint | `next/**` | not from the product entrypoint (`index.html` has 0 references to `next/`) | tsx loader | `next/tests/*` (49 tests) — outside this lane's ownership | NOT-PRESENT (relative to this entrypoint) |
| C16 | Retired lab page | measured absent: `ls lab/index.html` → "No such file or directory"; `docs/standalone-demo.md` records the retirement at commit `122205d0` | `lab/index.html` | no | — | none (nothing to execute) | NOT-PRESENT |

## Counts

One primary class per row; 37 rows (A 10 + B 11 + C 16).

| Class (primary) | Rows | Which |
|---|---|---|
| IMPLEMENTED-TESTED | 30 | A1, A3–A10, B1, B2, B4–B11, C1–C11 |
| IMPLEMENTED-UNTESTED | 1 | B3 (`hardware`: reachability check only, 0 buttons) |
| EXPERIMENTAL | 3 | A2 (`npm start` python), C13 (ZARC estate sibling), C14 (electron candidate) |
| HISTORICAL-EVIDENCE-ONLY | 1 | C12 (OAIF 6.0.0 carrier corpus) |
| NOT-PRESENT | 2 | C15 (`next/` from this entrypoint), C16 (retired `lab/index.html`) |

Five of the 30 IMPLEMENTED-TESTED rows carry a **secondary host gap** — the offline/reference leg
runs, the native leg skips: B4 (native-authorised development), B5 (native runtime mount),
B7 (no browser click-through of its own panel), B11 (operator-model provider) and C7 (native grant
live rows). B3 is the one primary IMPLEMENTED-UNTESTED row. That gap list, not the primary count, is
the honest denominator for "works on a real host".

Zero browser-capability skips were recorded: the chromium legs in the root suite ran for real
(`tests/next-studio.test.mjs`, `tests/i18n-browser.test.mjs`, `tests/dev-server-compression.test.mjs`,
`tests/de-measurement-views.test.mjs`, `tests/diag-session-start.test.mjs`,
`tests/oaif-native-admission.test.mjs`, `tests/android-central-browser-admission.test.mjs`,
`tests/w2-ux-completion.test.mjs`).

## Genuine gaps this inventory found

1. `npm test` does **not** execute `tools/browser-smoke.mjs`; the flagship Demo Center journey
   (C1–C6) is gated only by the manually invoked `lab-browser` leg, which no `pull_request` trigger
   runs. A regression in the Demo Center can therefore land green locally.
2. `hardware` (B3) ships 0 buttons and 2 inputs and is exercised only by the workspace-reachability
   check — the thinnest perspective by an order of magnitude.
3. `assistant` (B11) is the 11th perspective but is excluded from
   `tools/qa-workspace-coverage.mjs:REQUIRED_WORKSPACES` (10 ids), so the coverage gate cannot fail
   if it renders nothing, and no browser leg drives its controls.
4. The harness discarded the evidence its own Demo Center journey produced: the exported
   `zarc-demo-05.json` was read from the Playwright download path (deleted with the browser context)
   and the open dialog was never captured, so `run.json` recorded a pass with no retained bytes. Fixed
   in this lane — the export and two dialog screenshots are now written to the run directory, registered
   in `report.demoArtifacts` with SHA-256 digests, and guarded by the new
   `demo-journey-artifacts-retained` check.
5. `npm start` still points at a python module (`AGENTS.md`/`docs/standalone-demo.md` record this as
   `NEEDS-INTEGRATION`), and three root suites hardcode `python` instead of using
   `tests/python-bridge.mjs:requirePython()` — `tests/completion-dashboard.test.mjs:22,47` (vs
   `tests/tasks.test.mjs:9`, `tests/requirements.test.mjs:7` which honour `$PYTHON`). Handoff, not
   this lane's files.
6. A surface can be **executed only by a leg no local command runs**. `tools/browser-smoke.mjs` is
   text-pinned by five suites and executed by none, so the only thing standing between a Demo Center
   regression and a green `npm test` is a manually invoked workflow — and this repository has no
   `pull_request` CI at all (`AGENTS.md`, enforced by `tests/ci-main-consolidation.test.mjs`).
7. Concurrent-lane interference is measurable, not imagined: an untracked
   `.github/workflows/next-surface.yml` added by another lane during this task turned 7 root-suite legs
   red (`tests/ci-main-consolidation`, `tests/generated-surface-drift` ×3, `tests/licence-review` ×2,
   `tests/licence`) because `docs/licences.md:44` pins "31 workflow files" while the directory now
   holds 32. None of those legs touch this lane's files; the fix belongs to the lane that added the
   workflow (`node tools/licence.mjs` plus the consolidation enumeration).
8. The harness wrote its own report without a final newline, so any `run.json` copied into `evidence/`
   reopens `tests/source-hygiene.test.mjs:69` — which is what happened to the first drop of this lane's
   evidence directory. Fixed at the writer rather than by adding `EVIDENCE-ARTIFACT` rows to
   `docs/governance/source-hygiene-2026-12-18.json`, which already carries 214 evidence-file offenders as
   recorded debt and is outside this lane's ownership.

## Assessment claims, re-measured

- (a) "eleven engineering perspectives with shared project/ECU selection" — **confirmed** (see B).
- (b) "Demo Center describing a six-node Genesis project and a local synthetic evaluator walkthrough"
  — **confirmed** (C1–C3; `README.md:96-98` "Use the existing Demo Center and its six-node Genesis
  project for the local synthetic evaluator walkthrough", `docs/virtual-demo-coverage.md`).
- (c) "CI's `lab-browser` leg fails because the admitted OAIF payload corpus is stale (0 of 59 …
  so the panel refuses with `SCHEMA`)" — **the number is real, the causation is false.** 0 of 59
  carried payloads use an admitted `oaif.*/1` id, but they are the digest-pinned OAIF 6.0.0 upstream
  carrier (C12), the OAIF 7 positive path authors its own context pair and never reads them (C10,
  ADMIT observed), and the one corpus payload that reaches OAIF 7 admission is the *deliberate*
  negative vector whose `SCHEMA` refusal is asserted (`oaif-retired-declaration-refused-in-browser`).
  `npm run smoke` exits 0 with 48/48 checks on this host, and both browser commands of the documented
  `lab-browser` leg exit 0 here: `node tools/qa-browser-controls.mjs --inventory` and
  `ZARC_VISUAL_MATRIX=1 node tools/qa-browser-controls.mjs` (51 checks, 66 visual rows —
  `evidence/browser-demo-2027-01-01/commands.txt`). Regenerating the carrier corpus would manufacture
  OAIF 7 payloads the upstream authority does not publish, so it was **not** done; see
  `evidence/browser-demo-2027-01-01/` for the executed evidence.
