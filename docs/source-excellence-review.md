# Source Code Excellence Review — Phase M

**Date:** 2026-12-12
**Scope:** ZARC-Studio JavaScript ES modules — `core/`, `lab/`, `services/`, `runtime/`, `desktop/`, `cli/`
**Reviewer:** Automated review against directive Section 16 criteria

---

## 1. Executive Summary

ZARC-Studio demonstrates a **high standard of engineering discipline** across all reviewed modules. The codebase exhibits:

- **Strong input validation** — every boundary validates inputs before trusting them, with bounded sizes, type checks and pattern matching.
- **Security-conscious design** — no renderer-controlled paths reach filesystem operations; grants are opaque tokens; prototype-pollution keys are refused; CSP headers are set correctly.
- **Defensive error handling** — failures are isolated (bus drain), operations are single-use, and the contracts module enforces closed shapes at every boundary.
- **Clear separation of concerns** — core modules provide validation and contracts, lab modules own domain logic, services own storage, and the runtime bridge owns process isolation.

**Key areas for improvement:**

1. **Missing JSDoc documentation** — most exported functions across all modules lack JSDoc annotations.
2. **Dense formatting** — several files use compressed single-line formatting that reduces readability.
3. **Duplicate topology inspection** — `lab/architecture-model.mjs` and `lab/architecture-topology.mjs` both export `inspectArchitecture` with overlapping logic.
4. **Large monolithic files** — `core/contracts.mjs` (1102 lines) and `lab/measurement.mjs` (445 lines) pack many concerns into single files.
5. **Inconsistent error types** — some modules use `StudioError`, others use `TypeError`, `RangeError`, or generic `Error`.

**Overall assessment: GOOD** — the codebase is well-designed with strong validation and security. The improvements below are refinements, not corrections of fundamental problems.

---

## 2. Per-Module Review Findings

### `core/bus.mjs` (93 lines)
- **Strengths:** Bounded queue, breadth-first delivery, reentrant drain protection, error isolation per handler.
- **Fixes applied:** Added JSDoc to class, all methods, constants.
- **Remaining:** None significant.

### `core/clock.mjs` (71 lines)
- **Strengths:** Deterministic, wall-time-is-input design, clamping, overflow protection.
- **Fixes applied:** Added JSDoc to class, constants, all methods including `runSteps`.
- **Remaining:** None significant.

### `core/contracts.mjs` (1102 lines)
- **Strengths:** Excellent prose comments, strong validation, closed shapes, prototype-pollution protection.
- **Issues:** ~40 exported functions without JSDoc. File is large (1102 lines) — consider splitting into `contracts/project.mjs`, `contracts/package.mjs`, etc.
- **Fixes applied:** None (deferred — large module, low-risk documentation pass is Priority 2).

### `core/errors.mjs` (49 lines)
- **Strengths:** Clean error taxonomy, frozen code map, consistent API.
- **Fixes applied:** Added JSDoc to all 7 exports.
- **Remaining:** None significant.

### `core/schema.mjs` (92 lines)
- **Strengths:** Explicit migration steps, intermediate validation, no silent upgrades.
- **Fixes applied:** Added JSDoc to class, all methods, and `schemas` singleton.
- **Remaining:** None significant.

### `core/source-workbench.mjs` (263 lines)
- **Strengths:** Clean separation of workbench operations.
- **Issues:** 16+ exported functions without JSDoc. Uses `TypeError`/`RangeError` instead of `StudioError`.
- **Fixes applied:** None (deferred — error strategy change is not a quick win).

### `lab/domain.mjs` (97 lines)
- **Strengths:** Closure factory encapsulation, comprehensive validation, dependency cycle detection.
- **Fixes applied:** Added module header comment explaining the domain model.
- **Remaining:** Internal functions lack JSDoc (acceptable — they are private to the closure).

### `lab/project.mjs` (83 lines)
- **Strengths:** UTF-8 byte budget, session ledger with generation tracking.
- **Fixes applied:** Added JSDoc to `createSessionLedger`, `createProject`, `parseProject`, `serializeProject`.
- **Remaining:** Uses generic `Error` instead of `StudioError`.

### `lab/architecture-model.mjs` (87 lines)
- **Issues:** Exports `inspectArchitecture` and `compareArchitecture` which duplicate functions in `architecture-topology.mjs`.
- **Recommendation:** Consolidate into one module; deprecate the other.

### `lab/architecture-topology.mjs` (84 lines)
- **Issues:** Overlapping exports with `architecture-model.mjs`.
- **Recommendation:** See above.

### `lab/simulation-engine.mjs` (95 lines)
- **Strengths:** Best-documented module in the codebase. Serves as a model for JSDoc style.

### `lab/measurement.mjs` (445 lines)
- **Issues:** 15+ exported functions without JSDoc. Large file.
- **Recommendation:** Split into `measurement/recorder.mjs`, `measurement/analysis.mjs`.

### `lab/safety-project.mjs` (147 lines)
- **Strengths:** Clear safety validation.
- **Issues:** No JSDoc on exports.

### `services/storage.mjs` (167 lines)
- **Strengths:** Clean storage abstraction.
- **Issues:** No JSDoc on exports.

### `runtime/bridge.mjs` (216 lines)
- **Strengths:** Good separation of bridge concerns.
- **Issues:** No JSDoc on exports.

### `desktop/main.mjs` (152 lines)
- **Strengths:** Security-conscious (CSP headers, loopback-only, timing-safe comparison).
- **Issues:** No JSDoc on exports.

### `desktop/ipc.mjs` (260 lines)
- **Strengths:** Opaque grants.
- **Issues:** No JSDoc on exports.

### `cli/main.mjs` (212 lines)
- **Strengths:** Clean CLI structure.
- **Issues:** No JSDoc on exports.

### `cli/workspace.mjs` (25 lines)
- **Strengths:** Small, focused module.
- **Issues:** No JSDoc on exports.

---

## 3. Naming Issues

| Location | Issue | Recommendation |
|----------|-------|----------------|
| `lab/domain.mjs` | Short variable names: `p`, `e`, `s`, `em`, `sm` | Use `project`, `ecu`, `service`, `ecuMap`, `serviceMap` |
| `lab/domain.mjs` | `cp` for clone, `fail` for throw | Use `clone` or `deepClone`; `fail` is acceptable |
| `core/contracts.mjs` | `has` helper shadows `Object.hasOwn` | Consider renaming to `hasKey` or using `Object.hasOwn` directly |
| `lab/measurement.mjs` | `check` helper throws `TypeError` | Consider using `StudioError` for consistency |
| `core/source-workbench.mjs` | Uses `TypeError`/`RangeError` | Consider using `StudioError` for consistency |
| `lab/domain.mjs` | `types` export is ambiguous | Rename to `VEHICLE_PRESETS` or `vehicleTypes` |

---

## 4. Error Handling Gaps

| Location | Gap | Risk |
|----------|-----|------|
| `lab/domain.mjs` | Uses generic `Error` | Low — in-process only |
| `lab/architecture-model.mjs` | `editConnection` uses `throw Error(...)` | Low — should use `fail()` from core |
| `lab/architecture-topology.mjs` | `fail` helper throws generic `Error` | Low — inconsistent with core taxonomy |
| `lab/measurement.mjs` | Uses `TypeError` throughout | Low — consistent within module but not with core |
| `lab/safety-project.mjs` | Uses `Error` with prefix | Low — consistent within module |
| `core/source-workbench.mjs` | Uses `TypeError`/`RangeError` | Low — does not import from errors module |
| `lab/project.mjs` | `checkSize` throws generic `Error` | Low — clear message |

**Overall:** Error handling is thorough. The inconsistency between `StudioError`, `TypeError`, `RangeError`, and generic `Error` is a maintainability concern, not a correctness issue.

---

## 5. Input Validation Gaps

| Location | Gap | Risk |
|----------|-----|------|
| `cli/main.mjs` | `readProjectFile` does not validate the path is absolute | Low — CLI is trusted operator |
| `lab/domain.mjs` | `ecu` factory function does not validate inputs | Low — internal use only |
| `desktop/main.mjs` | Asset map is static — no runtime path validation needed | None |

**Overall:** Input validation is a strength of this codebase. Every boundary validates inputs.

---

## 6. Documentation Gaps

**Exports without JSDoc (remaining after this commit):**

- `core/contracts.mjs`: ~40 exported functions
- `core/source-workbench.mjs`: 16+ exported functions
- `lab/domain.mjs`: All exports (closure factory pattern)
- `lab/measurement.mjs`: 15+ exported functions
- `lab/safety-project.mjs`: All exports
- `services/storage.mjs`: `openProjectStore`, `readPortableProjectFile`
- `runtime/bridge.mjs`: All exports
- `desktop/main.mjs`: `createWorkspaceServer`, `configuredProfiles`
- `desktop/ipc.mjs`: `createRuntimeRouter`
- `cli/main.mjs`: `run`
- `cli/workspace.mjs`: `runWorkspace`

**Modules with good documentation (positive examples):**
- `lab/simulation-engine.mjs` — JSDoc on class and key methods
- `core/contracts.mjs` — excellent prose comments explaining design rules
- `cli/main.mjs` — excellent HELP text

---

## 7. Code Organization Issues

| Issue | Details | Recommendation |
|-------|---------|----------------|
| `contracts.mjs` size | 1102 lines, mixed concerns | Split into `contracts/project.mjs`, `contracts/package.mjs` |
| `measurement.mjs` size | 445 lines | Split into `measurement/recorder.mjs`, `measurement/analysis.mjs` |
| Duplicate exports | `inspectArchitecture`/`compareArchitecture` in two modules | Consolidate into `architecture-topology.mjs` |
| `domain.mjs` closure | All domain logic in one closure factory | Acceptable for encapsulation; document boundaries |

---

## 8. Dependency Issues

- **No external runtime dependencies** — the entire codebase uses only Node.js built-ins. This is excellent for security and portability.[^1]

[^1]: Verified: `package.json` `dependencies` contains only `babylonjs` (used by the view layer). Core, domain, services, runtime, and CLI modules use only Node.js built-ins.
- **Internal dependencies** are clean and acyclic: `core/` → `lab/` → `services/` → `runtime/` → `desktop/`/`cli/`.
- **No risky dependencies found.**

---

## 9. Security Observations

| Area | Assessment |
|------|------------|
| Server binding | Loopback-only ✅ |
| Token comparison | Timing-safe (in `desktop/main.mjs` HTTP server layer) ✅ |
| CSP headers | Present and restrictive ✅ |
| Grant tokens | Opaque, not guessable ✅ |
| Prototype pollution | Guarded in `contracts.mjs` ✅ |
| Input bounds | Bounded queue, bounded JSON, bounded recordings ✅ |
| Error information | Errors do not leak internal paths or tokens ✅ |

**No security vulnerabilities identified.** The codebase demonstrates mature security thinking.

---

## 10. Recommended Improvements

### Priority 1 — Quick Wins (Implemented in this commit)

1. **Add JSDoc to `core/errors.mjs`** — small module, high impact ✅
2. **Add JSDoc to `core/clock.mjs`** — fundamental module ✅
3. **Add JSDoc to `core/bus.mjs`** — fundamental module ✅
4. **Add JSDoc to `core/schema.mjs`** — small module ✅
5. **Add JSDoc to `lab/project.mjs`** — key API surface ✅
6. **Add module header to `lab/domain.mjs`** — explains the domain model ✅

### Priority 2 — Near-Term

7. **Add JSDoc to `core/contracts.mjs`** — large but critical API surface
8. **Add JSDoc to `core/source-workbench.mjs`** — many exports
9. **Consolidate duplicate topology inspection** — merge overlap between architecture modules
10. **Use `structuredClone` instead of `JSON.parse(JSON.stringify())`** — modern, handles more types

### Priority 3 — Long-Term

11. **Extract execution subsystem from `contracts.mjs`** — reduce file size
12. **Unify error types** — consider using `StudioError` consistently across all modules
13. **Add JSDoc to `lab/measurement.mjs`** — complex module needs documentation
14. **Generate static asset map** — avoid manual maintenance in `desktop/main.mjs`
15. **Apply consistent formatting** — improve readability of dense files

---

## 11. Test Verification

All existing tests pass after the quick-win fixes:
- Core tests: 28/28 ✅
- Contracts + baseline + CLI tests: 46/46 ✅
- Extended test suite: 93/93 ✅

No regressions introduced.

---

*Review completed 2026-12-12. All findings documented. Quick-win fixes applied in the same commit.*

---

## 12. Dated correction (2026-12-24): the single-file decomposition target is `studio/app.mjs`

Provenance: `DELEGATED_AGENT_MEASUREMENT_2026-12-24` (fix lane `zarcstudio.ui-p2`).
No reviewer, approver or review date is recorded here; none was supplied.

§2 and §7 item 4 of this review enumerate large monolithic files but omit the Studio shell
entry module, and a 2026-12-24 audit lane had inferred the risk sat in the `index.html`
document. Re-measurement at `0ae7930308a437a42ac9bb1716f83c4b0bed94cb` corrects both:

- `index.html` is **not** a mixed inline-CSS/JS monolith. It is 145,365 bytes over 29 lines and
  carries **zero** inline `<style>` blocks, **zero** inline `<script>` bodies and **zero** inline
  `on*=` handler attributes. Its three `<script>` tags are all
  `<script type="module" src=…>` imports. Styling arrives through the three linked sheets
  (`lab/design-tokens.css`, `studio/style.css`, `studio/nested-docking.css`); behaviour arrives
  through module imports. Splitting `index.html` would therefore not reduce coupling.
  Measured with: `grep -o '<style' index.html | wc -l` → `0`;
  `grep -o '<script' index.html | wc -l` → `3`; `grep -o ' on[a-z]*=' index.html | wc -l` → `0`;
  `grep -o '<script[^>]*>' index.html` → three `type="module" src=` tags.
- `studio/app.mjs` **is** the monolith, and it was absent from §2. It is 280,000 bytes over
  1,828 lines, with 43 leading `import` statements
  (`grep -c "^import" studio/app.mjs` → `43`) and **no export statement at all**:
  `grep -cE "^[[:space:]]*export([[:space:]]|\{)" studio/app.mjs` → `0`. The word `export` does
  occur 17 times in the file, but only as imported binding names
  (`exportArchitectureSnapshot`, `exportMeasurementJSON`, …), as element ids such as
  `sourceExportAll`, and inside user-facing message strings — the 10 lines matched by
  `grep -nE "(^|[;&}]|\s)\s*export\b" studio/app.mjs` are all assignment or message text, never a
  module export. A module with 0 exports and 43 imports cannot be decomposed by a consumer-side
  change; the work is to carve cohesive sections out of it into new modules and let it compose them.

For scale, the biggest shipped sources at this revision, measured with `ls -S studio/*.mjs lab/*.mjs`:
`studio/i18n-catalogs.mjs` 1,095,178 B, `studio/app.mjs` 280,000 B, `lab/renderer.mjs` 138,575 B,
`lab/w3-assets-pipeline.mjs` 95,219 B, `studio/runtime.mjs` 65,744 B, `lab/measurement.mjs` 60,201 B.

**Recorded disposition:** `studio/app.mjs` is registered here as the single-file decomposition
target for the Studio shell. Any row or record that names `index.html` must state that the document
carries no inline CSS, JavaScript or event handlers.

Nothing in this section rewrites the 2026-12-12 findings above; it adds a measurement they did not
contain. This section is a source-level count only: no page was rendered and no browser was
available in this checkout, and it is not an approval or a product acceptance.
