# Programme C — Track C04 track report: Vehicle and E/E architecture

Branch: `prog-c/c04-ee-architecture` · Base: `592af34` (origin/main)

## Mission

Complete architecture creation, topology editing, ECU placement, service
allocation, network assignment, architecture comparison, resource allocation,
configuration constraints, variant handling and architecture validation, and
support all five selected vehicle architecture templates through the same
shared architecture model (plan §5.4; register.json line 208: distributed,
domain, zonal, centralized, hybrid).

## Audit: plan target → current state → implemented → remaining

| Plan target | Current state at base | Implemented in C04 | Remaining |
|---|---|---|---|
| Architecture creation | `template(kind,architecture)` in shared `lab/domain.mjs`; `createTopologyWorkspace().newTemplate` | Verified across all 5 architectures × 4 vehicle kinds | None |
| Topology editing | `ArchitectureProject.connect/disconnect`, `editConnection`, workspace undo/redo/import | Verified; workspace edits atomic and reversible | None |
| ECU placement | `Project.reposition` existed in shared domain but was **not exposed** by the topology workspace | Added `reposition(id,xyz)` to `lab/topology-workspace.mjs` as a validated undoable workspace edit | None |
| Service allocation | `studio/service-allocation.mjs::planServiceAllocation` + `Project.assign` existed; workspace had no allocation path | Added `assign(serviceId,hostId)` to `lab/topology-workspace.mjs` (validated, reversible, refuses disabled/over-budget/unknown hosts) | None |
| Network assignment | `connect/disconnect` network vs power layers; `componentDependencyView`, `filterDeclaredLinks` | Verified | None |
| Architecture comparison | `compareArchitecture` / `compareArchitectureReports`, tradeoff comparison | Verified | None |
| Resource allocation | CPU budget + capability validation in shared domain; allocation planner checks transitive paths | Verified | None |
| Configuration constraints | `validate` (identity, limits, CPU budget, cycles, capability), `validatePackage` | Verified | None |
| Variant handling | `buildVariantMatrix` over five architectures | **Refactored** to read the single shared `architectures` list from `lab/domain.mjs` instead of a hardcoded literal (3 call sites) | None |
| Architecture validation | `inspectArchitecture` warnings for `NO_DECLARED_NETWORK_PATH`, `DISABLED_ENDPOINT` | **Strengthened**: added `DUPLICATE_DECLARED_LINK` warning so repeated legacy link declarations are surfaced (portable export still refuses them) | None |

Five-template support: all five architectures now flow from the one shared
`architectures` list exported by `lab/domain.mjs`; `buildVariantMatrix`,
`compareArchitectureTradeoffs` and `referenceArchitectureReview` were aligned to
that single source, removing three duplicated literals. This is the "same shared
architecture model" requirement, made structural rather than coincidental.

## Files changed

- `lab/architecture-model.mjs` — import shared `architectures`; replace 3 hardcoded five-architecture literals; add `duplicateDeclarations` + `DUPLICATE_DECLARED_LINK` validator warning.
- `lab/topology-workspace.mjs` — expose `reposition` and `assign` as validated undoable edits.
- `tests/c04-ee-architecture.test.mjs` (new) — 4 honest tests: workspace ECU placement (validated, undo/redo, atomic rejects); workspace service allocation (reversible, refuses disabled/over-budget/unknown); single shared five-template source across all vehicle kinds; duplicate-link validation surfacing without changing availability, portable-export refusal, workspace duplicate refusal.
- `docs/architecture-boundaries.md` — regenerated via `python tools/architecture.py --generate` (final file step).

No register files, shared primitives, forbidden paths, or other tracks' files
were touched. `lab/sdv-bindings.mjs` and `lab/electronic-assembly.mjs` were
audited and found complete for their topics; no change needed.

## Gate results (verbatim totals)

- `python tools/architecture.py` → `14 layers, 364 classified files, 570 edges; publication consistent` (exit 0)
- `python tools/register.py` → `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0)
- `python tools/verify.py` → `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0)
- `python tools/source_quality.py` → exit 0; `path_findings: []`, `python_findings: []`; 9 pre-existing snake_case naming candidates (informational, not C04 files)
- `node tools/licence.mjs --check` → `1 dependencies admitted; docs/licences.md is current` (exit 0)
- Area tests (C04 + adjacent architecture/topology/allocation/SDV suites) → `tests 48, pass 48, fail 0`
- `npm test` (full suite, observed) → `ℹ tests 1177` · `ℹ suites 0` · `ℹ pass 1140` · `ℹ fail 2` · `ℹ cancelled 0` · `ℹ skipped 35` · `ℹ todo 0` · `ℹ duration_ms 367412.2993`
  - The 2 failures are `tests/ci-main-consolidation.test.mjs` ("exactly one automatic main workflow reaches every existing standalone verification workflow") and `tests/source-trace.test.mjs` ("direct source trace pins and unique selectors resolve in current checkout") — exactly baseline failures 2 and 3, both owned by open PR #631 and untouched by C04.
  - Baseline failure 1 (`tests/architecture.test.mjs`, stale `docs/architecture-boundaries.md`) is NOT in the failure list: it passed because C04 regenerated the publication. Net result: 2 failures vs the 3-test pristine baseline, zero failures attributable to C04.

## Baseline disclosure

Pristine main `592af34` fails exactly 3 tests (open PR #631): (1)
`tests/architecture.test.mjs` stale `docs/architecture-boundaries.md`;
(2) `tests/ci-main-consolidation.test.mjs`; (3) `tests/source-trace.test.mjs`.
Baseline failure 1 legitimately disappears on this branch because C04
regenerated `docs/architecture-boundaries.md` via the sanctioned command. The
architecture-publication regeneration also admits the new C04 test file and
reorders two pre-existing import lines deterministically from the manifest.
Failures 2 and 3 are owned by PR #631 and are untouched here.

## Honest gaps / NOT RUN

- Hardware/emulator/browser-dependent checks: NOT RUN (no device, emulator or browser binary in this environment).
- Physical adapter compatibility: never claimed.
- No register promotion, ACCEPTED/verified/owner-approved states claimed anywhere.

## Integration items

1. Register linkage: the five-template acceptance criterion (register.json line
   208, "Load five fixtures and compare graph semantics") is exercised by
   `tests/architecture-topology.test.mjs`, `tests/agent05-architecture.test.mjs`,
   `tests/architecture-tradeoff.test.mjs` and `tests/c04-ee-architecture.test.mjs`.
   The integrator/owner may record this evidence linkage centrally via
   `tools/register.py` (registers are C04-forbidden to edit).
2. The new `reposition`/`assign` workspace API is purely additive; if a consumer
   UI (`studio/app.mjs`, not C04-owned) wants to surface them, that is an
   integrator action. No consumer change is required for correctness.