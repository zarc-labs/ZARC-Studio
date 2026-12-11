# Internal checks

## Foundation entry — 2026-12-10

Execution: Node 22.16.0 and Python 3.13.5.

- Eight Node domain tests passed (see node-tests.txt).
- Register uniqueness and generated publication check passed (71 records).
- Browser script syntax check passed.

## Premium 3D entry — 2026-12-10

Execution: Node v26.13.0, Python 3.14.10, Babylon.js 7.54.3, Playwright 1.58.2. Branch `feat/studio-premium-3d`.

- 28 Node tests passed: domain, virtual lab, vendor adapter and glTF asset parser (see node-tests-premium-3d.txt).
- `node tools/make-asset.mjs` reproduced `examples/lab-asset.glb` at 32 704 bytes, sha256 `0b4e6459f6c7ae151633c1d7e77d21971619118024826bacad4af795734921c7`.
- Every lab module and tool passed `node --check`.
- `python tools/verify.py` reported 71 unique requirements with a consistent generated publication (see register-check.txt).
- `tools/browser-smoke.mjs` was executed against headless Chrome (channel `chrome`, ANGLE/SwiftShader software rasterization) on a local server with every non-local request blocked. Result: renderer initialized as WebGL2, frame rate measured and reported, adaptive scaling engaged, view/camera/graphics/workspace switching, local GLB import (422 triangles, metres), component-anchor application through an undoable edit, removal and undo, vendor package and recording capture, scenario run, and project export all passed. No page errors and no external requests were observed. Observed rate was 8–16 fps under software rasterization with the "adaptive (reduced)" tag shown.
- Screenshots captured by the same run: `build/browser/premium-3d-presentation.png` (imported shell) and `build/browser/premium-3d-procedural.png` (procedural vehicle), plus `build/browser/diagnostics.json`. The browser workflow uploads the same paths as artifacts.

No hardware GPU benchmark, sustained-load or thermal profiling, accessibility audit, XR or independent review was performed. The browser run is an internal smoke test on software rasterization, not render qualification. At that run all 71 product requirements were DRAFT / NOT RUN for full acceptance; the 0.1 manifest hashes describe the foundation snapshot only.

## Dependency admission and asset fidelity entry — 2026-12-10

Execution: Node v26.13.0, Python 3.14.10, npm 11, Babylon.js 7.54.3, Playwright 1.58.2. Branch `feat/studio-admission`.

- 38 Node tests passed: domain, virtual lab, vendor adapter, asset parser and licence policy (see node-tests-admission.txt).
- `package-lock.json` was regenerated at lockfile version 3 with the pinned 0.3.0-draft package and committed, so both workflows install with `npm ci --ignore-scripts` instead of `npm install`.
- `node tools/licence.mjs --check` reported one admitted dependency (babylonjs 7.54.3, Apache-2.0) and a current `docs/licences.md`.
- `node tools/make-asset.mjs` reproduced `examples/lab-asset.glb` at 73 480 bytes, sha256 `d5c10520228f4f48e5767dad6aaa9a748752c0342aca0b2315c487d929cee18a`: 716 triangles, 18 meshes, six authored PBR materials, one embedded 64×64 PNG and four declared wheels.
- Every lab module and tool passed `node --check`.
- `python tools/verify.py` reported 71 unique requirements with a consistent generated publication.
- `tools/browser-smoke.mjs` (headless Chrome, ANGLE/SwiftShader, every non-local request blocked) imported the fixture and reported "716 triangles · 6 materials · m" in the asset status line and "4 wheels · Fictional OEM demonstrator shell" in the renderer tag; view, camera, layout, anchor, removal/undo, vendor capture, recording, scenario and export steps passed with no page errors and no external requests. Observed rate was 10 fps under software rasterization with the "adaptive (reduced)" tag.
- A separate local probe read the imported wheel pivots at -14.158 rad after 2.5 s at 70 % throttle, then confirmed they were disposed when "Procedural model" was restored. This probe is exploratory and is not part of the committed smoke test.

## Requirements evidence ladder entry — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2. Branch `feat/studio-evidence-ladder`.

- `tools/register.py` enforces a three-step verdict ladder: DRAFT (nothing executed), TESTED (a complete record in `requirements/evidence.json`) and ACCEPTED (a named owner approval with a manifest digest in `requirements/authority.json`). `tools/verify.py` delegates to it, so `python tools/verify.py` stays the documented command.
- Every TESTED record pins sha256 hashes of the files it rests on. Editing any pinned file makes the record stale and fails verification until the evidence is re-run.
- `python tools/register.py --self-test` rejected ten negative cases: missing field, duplicate ID, dangling trace, DRAFT with evidence, TESTED without a record, evidence kind mismatch, stale source hash, ACCEPTED without approval, orphan record and unknown status.
- Four requirements moved to TESTED with internal records: STU-GOV-001 (structural separation review), STU-GOV-002 (validator rejects missing, duplicate and dangling IDs), STU-GOV-004 (byte-exact publication regeneration) and STU-TEST-002 (evidence classes separated; unsupported acceptance rejected). The other 67 remain DRAFT / NOT RUN.
- `python tools/register.py` reported "71 unique requirements; 4 tested; 0 accepted; publication consistent", and `node --test` passed 41 tests including the three new register tests. No owner approval exists, so nothing is accepted and the agent cannot author an ACCEPTED verdict.

## Requirement evidence batch two — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2. Branch `feat/studio-requirement-evidence`.

- A contract defect was found and fixed before any claim was recorded: `schemas/extension.schema.json` required `dependencies` and `capabilities` and admitted only seven properties, while `lab/domain.mjs` rejected both fields and accepted `protocol`, `license` and `ecuTypes`. Schema, runtime validator, fixture and lab test now describe one contract.
- Seventeen further requirements moved to TESTED with internal records: STU-3D-003, STU-ARC-001/002/004/005, STU-SIG-001/002/003/005/006/007, STU-SIM-002/004 and STU-EXT-001/002/004/007. `requirements/register.json` (0.3.0-draft) now reports 21 tested and 50 DRAFT; nothing is accepted.
- `python tools/verify.py` reported "71 unique requirements; 21 tested; 0 accepted; publication consistent"; `python tools/register.py --self-test` rejected all ten defect cases; `node --test` passed 51 tests, ten of them in the new `tests/evidence.test.mjs`.
- Every record carries a limitations field. Recorded limits include: no backpressure signal to producers, no producer of invalid or stale samples, a source scan rather than a runtime sandbox for EXT-004, replacement modelled as uninstall plus add, and an educational longitudinal dynamics model only.
- Regenerating `docs/requirements.md` changed a pinned file, so the four earlier records were re-derived from the same executed commands instead of being left stale.
- No owner approval exists in `requirements/authority.json`; every verdict above is internal evidence and confers no acceptance.

## Requirement evidence batch three — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2. Branch `feat/studio-requirement-evidence-3`.

- Five further requirements reached TESTED: STU-ARC-003 (incompatible reassignment), STU-ARC-006 (declared links), STU-DATA-001 (save/load round trip), STU-DATA-002 (offline network behaviour, browser smoke) and STU-DOC-003 (feature catalog labels). The register reports 26 tested, 45 DRAFT and nothing accepted at 0.4.0-draft.
- STU-DATA-002 rests on the committed browser smoke, workflow run 48678067803 at commit 86e1580, which aborts and records every non-local request and asserts both page errors and external requests are empty. This is the first BROWSER SMOKE record in the ladder; it is still internal, software-rasterized evidence.
- STU-DOC-003 was recorded as an internal review that found prose labels without a defined set. `docs/feature-status.md` now defines Planned, Prototype, Verified, Released and Retired, and every row carries one.
- `python tools/verify.py` reported "71 unique requirements; 26 tested; 0 accepted; publication consistent"; `node --test` passed 54 tests; `node tools/licence.mjs --check` admitted one dependency with a current inventory.
- Regeneration was run before the records were written this time: doing it afterwards makes `docs/requirements.md` stale, which the validator reports as designed.

## Requirement evidence batch four — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2. Branch `feat/studio-requirement-evidence-4`.

- Four further requirements reached TESTED: STU-SDV-001 (service metadata and resource comparison), STU-SDV-003 (placement and unavailable functions after host removal), STU-SAFE-002 (no certification claim, documentation review) and STU-UX-005 (source disclosure, browser smoke). The register reports 30 tested, 41 DRAFT and nothing accepted at 0.5.0-draft.
- STU-SAFE-002 was recorded as a documentation review after scanning every committed document for certification, compliance, ASIL and qualification claims. `docs/trust.md` denies certification explicitly and the feature catalog marks safety and cybersecurity as not assessed; the remaining hits are requirement text or qualified-host phrasing.
- `python tools/verify.py` reported "71 unique requirements; 30 tested; 0 accepted; publication consistent"; `node --test` passed 56 tests; `node tools/licence.mjs --check` admitted one dependency with a current inventory.
- Recorded limits in this batch: interfaces are signal plus unit rather than typed contracts, cost is declared ECU cost rather than a BOM, placement has no topology diagram, the safety review is not a legal review, and no live acquisition source exists.

## Requirement evidence batch five — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2, Playwright 1.58.2 with the installed Chrome channel on software-rasterized ANGLE. Branch `feat/studio-requirement-evidence-5`.

- Four requirements reached TESTED through an extended browser smoke: STU-UX-001 (six roles on one project), STU-3D-002 (five view modes render distinct frames without changing engineering state), STU-3D-004 (all 20 kind-by-architecture templates apply) and STU-3D-005 (scenario output is identical at low, high and automatic graphics quality). The register reports 34 tested, 37 DRAFT and nothing accepted at 0.6.0-draft.
- The smoke now screenshots the canvas in every view mode and requires at least four distinct frame hashes, compares the inspector, sample list and asset status before and after each switch, loops over all 20 templates and re-runs the scenario at three quality settings.
- `python tools/verify.py` reported "71 unique requirements; 34 tested; 0 accepted; publication consistent"; `node --test` passed 56 domain tests and the extended smoke passed locally before the branch was pushed.
 Recorded limits in this batch: frame distinctness is a hash comparison rather than visual assessment, render quality is a proxy for frame rate, and roles currently change guidance text only.

## Master task register entry — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2. Branch `feat/studio-task-register`.

- The supplied master directive was preserved byte for byte as `requirements/studio-directive.md` (77,299 bytes, sha256 `fb8e4396...`) and imported into `requirements/tasks.json`: 1,207 identified tasks with their original identifier, phase, priority and wording. Sections without identifiers (definition of done, execution loop, reporting format, final acceptance criteria) remain process rules and are not renumbered.
- `tools/tasks.py` validates, imports and publishes. `python tools/tasks.py --self-test` rejected 18 negative cases: unknown status, duplicate ID, dropped task, reworded task, wrong phase, wrong priority, stale directive hash, TESTED without evidence, TESTED without tests, evidence on an idle task, DRAFT-requirement promotion, BLOCKED without reason, ACCEPTED without approval, agent-signed acceptance, dangling dependency, dependency cycle, unknown requirement and malformed commit.
- `ZARC_STUDIO_MASTER_TODO.md` and `docs/studio-progress.md` are generated from the register, so every count is computed rather than typed. Foundation checks now run the validator and its self-test.
- Four tasks were recorded TESTED: EXEC-001, EXEC-002, CTL-001 and CTL-002. Requirement verdicts were untouched at 34 of 71 TESTED and none accepted; the task register cannot promote a requirement, only point at ones already at that level.

## Phase 1 repository audit entry — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2, upstream `zarc-labs/ZARC` at `9800eea`. Branch `feat/studio-repository-audit`.

- The upstream repository was cloned read-only at `build/upstream` (gitignored, disposable) and its baseline was counted rather than assumed: `requirements.csv` 381 lines including header, `clauses.csv` 47, `needs.csv` 55, `vocabulary.csv` 132, `trace.csv` 381; `manifest.counts` reports 380 requirements, 46 clauses, 54 needs, 111 activation conditions and 20 scope qualifiers.
- The upstream baseline is unapproved: `approval.json` reports `status: PENDING`, `signer: null`, `approved_at: null`, `signature: null` and acceptance evidence `NOT RUN`. Our pinned README blob `2f633bb4...` matches upstream `HEAD`, so the pin resolves to this revision.
- Reconciliation corrected one claim: 426 is 380 requirements plus 46 clauses, which upstream calls controlled obligations, although issue #823 also uses the phrase "426 technical assessment records". 161 is confirmed as deferred paths on the excluded `fix/audit-register-batch-2` branch, not as files in the current tree.
- 30 REP tasks were dispositioned (29 TESTED, REP-023 NOT_APPLICABLE because no GitHub Pages site exists) and seven control records were satisfied by the audit document. The task register reports 40 implemented or better, all internal.
- The audit found two release-blocking gaps that the agent cannot close: there is no `LICENSE` file, and the upstream revision is pinned by blob rather than commit. It also confirmed the upstream VHL workflow is `disabled_manually` and that issues #823, #825 and #826 remain open.
- `python tools/verify.py` reported 71 unique requirements, 34 tested and none accepted; `node --test` passed 64 tests; the licence gate admitted one dependency. `evidence/baseline-2026-12-11.txt` records the executed commands and their output.

## PHASE 2 baseline entry — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2, upstream `zarc-labs/ZARC` at `9800eea`. Branch `feat/studio-baseline-integrity`.

- `python tools/baseline.py --record build/upstream/docs/requirements/5.0.0` recorded the baseline into `requirements/upstream-baseline.json` and `--generate` published `docs/upstream-baseline.md`; a hand edit of either now fails validation.
- The checks are executed rather than asserted: manifest counts against rows read, unique identifiers, every requirement parent and stakeholder token resolving to a need, every clause parent resolving to a requirement, trace coverage of all 380 requirements exactly once with the registered method, all 267 historical mappings targeting live requirements, approval agreement with the manifest including its digest, and nine git blob pins plus two artefact digests matching the recorded bytes.
- `--self-test` rejected 24 negative cases: 20 register defects (count drift, duplicate identifiers, empty acceptance, unknown parent, unknown stakeholder, unknown clause parent, vocabulary split drift, untraced requirement, unknown traced requirement, duplicate verification, method mismatch, unknown mapping target, signer on a PENDING approval, signature on a PENDING approval, approval without signature, artefact digest drift, manifest digest drift, blob pin drift, wrong header, scope drift) and 4 snapshot defects.
- Running with `ZARC_UPSTREAM=build/upstream` re-verified every recorded digest against the checkout at the same commit and confirmed `approval PENDING` with a null signer; without that variable the report states that the source was not re-verified.
- 23 PHASE 2 tasks were recorded TESTED (REQ-001 to REQ-013, REQ-015 to REQ-020, REQ-026 to REQ-028 and REQ-030). REQ-014 stays IN_PROGRESS: artefacts are matched by digest, but the SRS prose is not compared with the CSV register. The task register reports 63 implemented or better and none accepted; `node --test` passed 70 tests.

## PHASE 2 feature specification entry — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2, upstream `zarc-labs/ZARC` at `9800eea`. Branch `feat/studio-feature-spec`.

- The SRS is now compared with the registers instead of only hashed: the Word package is opened, and all 380 requirement and 46 clause identifiers must appear in its text. `--self-test` covers an omitted identifier and an unreadable package, raising the baseline suite to 28 negative cases.
- The snapshot now records the identifier sets (380 requirements, 46 clauses, 54 needs, 131 conditions) and a recording reason. Replacing an existing snapshot without `--reason` is refused, which is the mechanical part of frozen-baseline protection; `docs/change-control.md` states the rest of the route.
- `requirements/features.json` defines ten Studio features with stable identifiers, the Studio requirements each realises, the one baseline record it defensibly applies to, its tests and its documents. `tools/features.py` rejects unknown links, missing files, TESTED without tests, PROPOSED with tests, duplicates and empty summaries: 10 negative cases. (The register later gained STU-FEAT-011 for PHASE 6, so it now holds eleven.)
- `docs/features.md` is generated and carries the requirement-to-feature-to-test matrix for all 71 Studio requirements; a hand edit is rejected as stale. `tests/features.test.mjs` holds six tests.
- Seven further tasks were recorded TESTED: REQ-014 (SRS identifier coverage), REQ-021 to REQ-025 and REQ-029. The task register reports 70 implemented or better, none accepted and none blocked.

## PHASE 6 project lifecycle entry — 2026-12-11

Execution: Node v26.13.0, Python 3.14.10, Windows 26H2, Playwright 1.58.2 with Chrome 158.0.8127.108 headless on ANGLE/SwiftShader. Branch `feat/studio-project-lifecycle`, based on `71f698a`. The lifecycle implementation is committed as `4e1fa37` and landed on main as merge `ba330d5` (PR #14); the tested paths are identical in both commits, and every tested digest in the retained run report matches them. The record corrections and the report were committed by the repository workflow as `d046b9e` on `feat/studio-project-evidence-report` and that branch is pushed; the bookkeeping agent ran no git write command and opened no PR. The retained run report `evidence/phase6-project-lifecycle-2026-12-11.txt` carries the exact commands, timestamps, artifact hashes and file digests.

- `lab/project.mjs` adds create, parse and serialise for the admitted version-1 document: trimmed names of 1 to 100 characters, configuration fields only, domain and package validation before any state change, and one 2,000,000-byte UTF-8 limit shared by import and export.
- The Virtual Lab gains a project name field, a `New` action and a confirmed replacement path for `Import project`. Replacement installs a fresh project instance and clears session state while role, layout and graphics preferences stay; an operation epoch discards stale asynchronous file reads.
- Actual verification: `node --check` passed for `lab/project.mjs`, `lab/app.mjs`, `tests/project.test.mjs`, `tests/features.test.mjs` and `tools/browser-smoke.mjs`; `node --test tests/project.test.mjs` passed 10/10; the selected group (lab, domain, gltf, vendor, features, evidence, licence) passed 59/59; `tests/tasks.test.mjs` passed 8/8 and `tests/baseline.test.mjs` 4/4, for 81 passed and 0 failed. The task and feature validators plus self-tests, the baseline validator and `git diff --check` passed. `npm test` as the full suite was not executed and is not claimed.
- One Chrome browser smoke run passed: exit 0, 39.6270929 s, start `2026-12-11T10:12:18.6426353Z`, end `10:12:58.2732135Z`; summary "WebGL2 · 1 fps · adaptive (reduced) · 2 paths · 2 flows · WebGL2 · 19 fps · adaptive (reduced) · 2 paths · 2 flows". It observed 11 download events and 10 payloads read as actual bytes, lifecycle deep and byte equality, keyboard and native confirm/cancel, invalid imports during simulation and capture, geometry/report/replay reset and the deliberately delayed File.text race, with page errors 0 and unexpected external requests 0. The task12 logs are retained; the script does not persist downloaded JSON payloads, so they are not claimed. `build/browser/diagnostics.json` and the premium screenshots were overwritten at 10:21Z by a later session and are not attributed to task12.
- Interactive session (Qoder IDE 1.43.0, Electron 42.11.18 / Chrome 148.0.7778.280) observed nine complementary flows: trimmed-name keyboard creation, ECU pose/service/version edits, keyboard export of a 2707-byte payload, confirm cancel preserving simulation and capture (92 -> 256 frames), blank/101-character rejection, replacement reset with preferences preserved, opening the fixture with metadata/packages/disabled version preserved, and a separately undoable template. The initial native-dialog step hit a tool timeout and was recovered by manual dismissal; native-modal validation is task12 evidence, not this session. No persisted interactive log exists; observations come from the agent transcript cache and three screenshots. Page errors and external requests were 0; three CSP inline-style console violations remain unattributed, so no console-clean claim is made.
- Seven evidence records were refreshed: six browser-smoke records (V-STU-DATA-002, V-STU-UX-005, V-STU-UX-001, V-STU-3D-002, V-STU-3D-004, V-STU-3D-005) were re-pinned to the tested bytes after the single Chrome 158 run and the task5 tests, and the internal-test record V-STU-EXT-007 was re-pinned after `tests/evidence.test.mjs` (15 passed) re-checked the fixture metadata and unchanged content security policy and the run made no unexpected external request. V-STU-SAFE-002 also had to be re-derived: `docs/feature-status.md` gained the project-lifecycle Prototype row, and the documentation claim scan was re-run over the docs; the no-certification conclusion is unchanged and the record pins the current files.
- Tasks PRJ-001, PRJ-002, PRJ-004 and PRJ-005 are TESTED: 74 of 1,207 implemented or better, none accepted, none blocked. PRJ-003 stays NOT_STARTED and STU-DATA-003 stays DRAFT / NOT RUN. `requirements/authority.json` still has `owner_approval` null, so no owner approval, signature or acceptance exists.
- Limits: the export is a browser download, not filesystem persistence, and there is no autosave, multi-project workspace or migration beyond version 1. The browser evidence is one local, software-rasterized run, not CI and not an independent review. Port 8760 was shared by pre-existing and foreign Python listeners; task13 cleaned only the session-owned chain (8120 and the wrappers 30284/22628) and preserved 24024 and the foreign 22236, so no single-server isolation is claimed.
- Superseded record: the earlier untracked `evidence/phase6-project-lifecycle.txt` captured an Edge-channel run at older register counts. It is left unedited for history but is not the basis for any current verdict; the current links point at the retained report above.

## PHASE 4 architecture foundation entry — 2026-12-11

Execution: Windows 26H2, Node v26.13.0, Python 3.14.10, branch `feat/studio-architecture-foundation`, based on `a90afbb`. The commands, their output and the test names are retained in `evidence/phase4-architecture-foundation-2026-12-11.txt`.

- `architecture/boundaries.json` classifies every file in the covered trees into seven layers (core, domain, view, app, legacy, tooling, test), states which layers each may import, whether Node built-ins are permitted, and which bare specifiers are admitted per file with a stated reason. `tools/architecture.py` resolves the real import graph and refuses a file that belongs to no layer, an import that leaves the covered trees, an edge the source layer does not declare, a Node built-in outside the tooling layers, a bare specifier that is not admitted for that file, an import cycle and a hand-edited publication.
- `docs/architecture-boundaries.md` is generated from the manifest and the resolved graph, so the document cannot drift from the code; `docs/architecture.md` states what the check does and does not claim.
- The headless core `core/` is environment-neutral by rule and imports nothing outside itself: an error taxonomy with seven stable codes, a fixed-step clock that clamps a long delta and accounts the dropped time, a bounded ordered event bus with visible backpressure and isolated handler failures, and a versioned schema registry that migrates one registered step at a time and refuses a downgrade or a missing step.
- Actual verification: the self-test rejected 17 mutation classes; the check reported 7 layers, 28 classified files and 24 edges; `tests/architecture.test.mjs` passed 9/9, including a forbidden edge, an unclassified file, a Node built-in, an unadmitted bare specifier, an import cycle, a stale publication and a refused `--generate`; `tests/core.test.mjs` passed 16/16; the full suite passed 113/113; `python tools/verify.py` reported 71 unique requirements with 34 tested and 0 accepted; the register self-test rejected 10 cases and the task self-test 18; the feature matrix reported 11 features (IMPLEMENTED 1, TESTED 10); the licence check admitted 1 dependency.
- One defect was found by the new tests and fixed: `Bus` reported `true` from a second `unsubscribe` call because it returned a constant rather than the result of the removal. It now returns whether this call detached the handler.
- Tasks ARC-001, ARC-005, ARC-014, ARC-016, ARC-018 and ARC-028 are TESTED; ARC-030 is IN_PROGRESS. That is 80 of 1,207 implemented or better, none accepted, none blocked. Every other PHASE 4 task, including storage, interprocess communication, process isolation, the desktop framework, resource management and security trust boundaries, remains NOT_STARTED.
- Limits: the check is structural. It parses static imports, re-exports and literal dynamic imports, so a computed module specifier would escape it; there are none today. Layer membership is by directory and file pattern, not by symbol. No browser run was performed for this increment and the existing browser record is unchanged. A consistent graph proves nothing about runtime isolation, packaging or security.
