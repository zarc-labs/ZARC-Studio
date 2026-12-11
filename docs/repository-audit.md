# Repository audit

Phase 1 of the master directive, executed as a reading of two repositories rather than an
assertion about them. Every figure below comes from `evidence/baseline-2026-12-11.txt`,
which `build/audit-baseline.mjs` regenerates by running the commands again; the audit is
internal and is not an independent review.

Revisions audited: Studio `be0415a` (merge of PR #9), upstream `zarc-labs/ZARC` `9800eea`
(`2026-12-10T19:27:23-05:00`, 2,037 files, 27.6 MB, 30 workflows, 746 `src/` files, 391
`tests/` files of which 363 are `test_*.py`, 472 `simulation/` files, 340 `docs/` files).

## Upstream baseline reconciliation

The earlier roadmap entry called the directive's upstream counts unverifiable because the
repository was never cloned here. It is public, so it was cloned read-only at `build/upstream`
(gitignored; the clone is disposable, the recorded commit is the artefact) and the counts were
checked against the files.

| Claim | Result | Evidence |
|---|---|---|
| 380 authoritative requirements | Verified: `requirements.csv` has 381 lines including the header; `manifest.counts.requirements` is 380 | `docs/requirements/5.0.0/requirements.csv` |
| 46 independently scoped clauses | Verified: `clauses.csv` has 47 lines; `manifest.counts.clauses` is 46 | `docs/requirements/5.0.0/clauses.csv` |
| 54 stakeholder needs | Verified: `needs.csv` has 55 lines; `manifest.counts.needs` is 54 | `docs/requirements/5.0.0/needs.csv` |
| 111 vocabulary entries | Verified as `manifest.counts.activation_conditions` 111 plus 20 `scope_qualifiers`, which is the 131 data rows of `vocabulary.csv` | `manifest.json`, `vocabulary.csv` |
| 161 previously deferred files | Verified in meaning, not in wording: 161 *paths* on the excluded branch `fix/audit-register-batch-2` at `bebd0d1`, whose PR #768 was closed in favour of the five-file subset #774 | `docs/verification/historical-branch-reconciliation.md` |
| 426 technical assessments | Partly verified: upstream issue #823 uses the phrase "426 technical assessment records" and is open, while `docs/verification/requirements-gap-analysis.md` defines 426 as 380 requirements plus 46 clauses, the controlled obligations; no separate 426-row assessment file was found | `requirements-gap-analysis.md`, issue #823 |
| 27-gate exact-main process | Partly verified: 27 restored gate files and a 27-name test list; no numbered 27-gate procedure exists | `docs/verification/historical-branch-reconciliation.md`, `.github/workflows/` |

The baseline is also **not approved**: `approval.json` reports `status: PENDING`, `signer: null`,
`approved_at: null`, `signature: null`, and `acceptance_evidence: NOT RUN`. Our pinned upstream
README blob `2f633bb4...` equals the blob at upstream `HEAD`, so the pin resolves to this revision.

## Studio health

- 71 product requirements: 34 TESTED on internal records, 37 DRAFT, 0 ACCEPTED, owner approval null.
- 1,207 directive tasks: 40 implemented or better (the four master control tasks, the 30 Phase 1 reconciliation tasks and seven control records this audit supplies), 0 blocked, the remainder not started.
- 64 node tests in 8 files; 10 register negative cases; 18 task-register negative cases; licence gate green.
- 2 workflows (`Foundation checks`, `Virtual Lab browser`); no release, packaging or publication pipeline.
- 1 runtime dependency, Babylon.js 7.54.3 (Apache-2.0); browser tooling is dev-only; Python is stdlib-only.
- 5 ADRs, all marked proposed; 0 tags, 0 releases; 27 relative documentation links, all resolving.
- No `LICENSE` file in this repository. Upstream declares MIT; Studio relicensing still needs owner review.

## Existing features

Domain model and transaction history (`lab/domain.mjs`), Babylon WebGL 2 viewport with adaptive
quality (`lab/renderer.mjs`), bounded glTF/GLB admission (`lab/gltf.mjs`, `tools/make-asset.mjs`),
lab UI with four vehicle kinds, five architectures, six roles, five views, scenario runs and
render-quality independence (`lab/app.mjs`), evidence ladder and requirement publication
(`tools/register.py`), task register (`tools/tasks.py`), licence inventory (`tools/licence.mjs`),
browser smoke (`tools/browser-smoke.mjs`), frozen 0.1 Canvas demonstration (`src/`).

## Missing features

Everything the directive asks for beyond a single-page lab is absent: desktop shell and IDE
surface, project workspace and import/export, requirements studio UI, architecture editor,
source development studio, build/toolchain and hardware adapters, debug and trace, vehicle
network and diagnostics protocols, measurement/calibration, additional simulators and FMI,
test studio, timing analysis, safety and cybersecurity workflows, SDV deployment, evidence
exchange packages, data analytics, collaboration services, AI assistance, extension
installation and isolation, CLI, standards adapters, reporting exports, packaging and
distribution, and performance measurement on reference hardware.

## Technical debt register

| Item | Severity | State |
|---|---|---|
| No `LICENSE` file and no owner decision on Studio licensing | Release-blocking | Open, needs owner |
| Upstream pinned by blob only; the exact authoritative commit is not recorded | High | Open, needs owner revision |
| Upstream baseline approval is PENDING with no signer | High | Open, external |
| Only internal review; no independent reviewer, signing key or audit trail | High | Open, external |
| Browser evidence is software-rasterised smoke, not GPU or accessibility qualification | Medium | Documented limitation |
| React/TypeScript workspace decision unresolved (ADR-STU-002 proposed) | Medium | Open |
| Frozen 0.1 demonstration still served at the repository root beside the 0.3 candidate | Medium | Intended, documented |
| No packaging, versioning or release pipeline; no tags | Medium | Open |
| No format adapters (DBC, ARXML, MDF, ODX, ReqIF, FMI) | Medium | Backlog |
| No plugin installation or sandbox; vendor code cannot execute | Medium | Backlog |
| No audit logging, roles or credential storage | Medium | Backlog |
| No reference hardware, benchmarks or regression thresholds | Low | Backlog |
| Single reference vehicle model, no second simulator provider | Low | Backlog |

## Dependency and integration map

`babylonjs@7.54.3` (Apache-2.0, bundled UMD, no network at runtime) is the only admitted
dependency; `docs/licences.md` is generated and gated. Node 22+ and Python 3.10+ are required
toolchain, not shipped artefacts. Playwright is a development tool used by the browser workflow
and never loaded by the lab page, whose CSP blocks non-local requests. Upstream ZARC is a
reference at a pinned revision; no upstream code is vendored and no upstream claim is inherited.

## External dependencies and blockers

Owner approval of the Studio register and licence; an exact upstream revision and its approval;
independent reviewers and signing keys; physical hardware for any hardware claim; a named
performance host for any performance claim. The agent can record evidence for none of these.

## Task dispositions

Statuses are recorded in `requirements/tasks.json`; `REP-030` produced the baseline record.

| Task | Status | Note |
|---|---|---|
| REP-001 | TESTED | `git ls-remote` and `gh repo view` resolved the public upstream |
| REP-002 | TESTED | Read-only clone at `build/upstream`, commit `9800eea`, not committed |
| REP-003 | TESTED | One remote, no tags, no unmerged remote branch |
| REP-004 | TESTED | Upstream `9800eea`; Studio `be0415a` |
| REP-005 | TESTED | No open pull requests after #9 |
| REP-006 | TESTED | No open issues |
| REP-007 | TESTED | Studio sources inventoried by file and size |
| REP-008 | TESTED | Upstream runtime/platform layout counted by directory |
| REP-009 | TESTED | 8 Studio test files, 64 tests; 363 upstream test modules |
| REP-010 | TESTED | 2 Studio workflows, 30 upstream; no release pipeline |
| REP-011 | TESTED | 5 Studio ADRs, all proposed; upstream architecture docs |
| REP-012 | TESTED | Register, trace, evidence and upstream CSVs reconciled |
| REP-013 | TESTED | Upstream approval PENDING, unsigned; Studio approval null |
| REP-014 | TESTED | No shared logic between `src/` and `lab/`; two separate surfaces |
| REP-015 | TESTED | Frozen `src/` and root `index.html` identified as historical |
| REP-016 | TESTED | No TODO/FIXME markers; non-implementations listed as missing features |
| REP-017 | TESTED | 27 links resolve; licence gate green; schema defect fixed in 0.3.1 |
| REP-018 | TESTED | Upstream reconciliation, gap-analysis and measurement-plan records read |
| REP-019 | TESTED | 161 deferred paths reconciled to the branch and PR that left them |
| REP-020 | TESTED | No open correctives here; upstream #825, #826, #823 are open and recorded |
| REP-021 | TESTED | `git branch -r --no-merged main` is empty |
| REP-022 | TESTED | Upstream VHL workflow is `disabled_manually`; must stay disabled |
| REP-023 | NOT_APPLICABLE | No GitHub Pages site exists (API 404), so nothing to reconcile |
| REP-024 | TESTED | One dependency inventoried; no Studio LICENSE; obligation open |
| REP-025 | TESTED | This document |
| REP-026 | TESTED | Existing-features section above |
| REP-027 | TESTED | Missing-features section above |
| REP-028 | TESTED | Technical debt register above |
| REP-029 | TESTED | Dependency and integration map above |
| REP-030 | TESTED | `evidence/baseline-2026-12-11.txt`, regenerated by script |

Control records satisfied by this audit: CTL-003 capability matrix (existing and missing
features), CTL-007 dependency inventory, CTL-013 test inventory, CTL-015 historical assessment
reconciliation, CTL-016 technical debt, CTL-019 external dependencies, CTL-020 blocked tasks.
The remaining control files stay unstarted until they have content of their own.
