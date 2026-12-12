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
4. **Large monolithic files** — `core/contracts.mjs` (1169 lines) and `lab/measurement.mjs` (454 lines) pack many concerns into single files.
5. **Inconsistent error types** — some modules use `StudioError`, others use `TypeError`, `RangeError`, or generic `Error`.

**Overall assessment: GOOD** — the codebase is well-designed with strong validation and security. The improvements below are refinements, not corrections of fundamental problems.

---

## 2. Per-Module Review Findings

### 2.1 `core/bus.mjs` (61 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | `Bus`, `subscribe`, `publish`, `drain` are clear |
| Error handling | Good | Handler throws are caught and recorded |
| Input validation | Good | All public methods validate inputs |
| Documentation | Good (fixed) | JSDoc added to all exports in this commit |
| Code organization | Good | Single responsibility, bounded queue |

**Findings:**
- Compressed single-line formatting makes the code harder to read.
- The `subscribe` return comment describes unsubscribe behavior inside the subscribe method.
- `MAX_QUEUE`, `MAX_DRAIN`, `MAX_ERRORS` are exported constants — now documented.

### 2.2 `core/clock.mjs` (48 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | `Clock`, `step`, `advance`, `runSteps` are clear |
| Error handling | Good | Overflow detected via safe integer check |
| Input validation | Good | Validates step, delta, maxTicks |
| Documentation | Good (fixed) | JSDoc added to all exports in this commit |
| Code organization | Good | Clean single responsibility |

**Findings:**
- `MAX_STEP_MS` and `MAX_TICKS` exported — now documented.
- `runSteps` accepts `sink==null` — JSDoc now explains when null is appropriate.

### 2.3 `core/contracts.mjs` (1169 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Consistent `validate*`, `create*` patterns |
| Error handling | Good | Uses `fail()` consistently |
| Input validation | Excellent | Closed shapes, bounded sizes, byte budgets |
| Documentation | Fair | Excellent prose comments, no JSDoc on exports |
| Code organization | Fair | Very large file; many concerns |

**Findings:**
- **File size:** 1169 lines is large. The execution subsystem (lines 1064-1169) could be a separate module.
- **Missing JSDoc** on ~40 exported functions — recommended for Priority 2.
- **Deep switch statements** in `validatePayload` and `validateResult` — inherent to the contract design.
- **`has` helper** (line 172) uses `Object.prototype.hasOwnProperty.call` — could use `Object.hasOwn`.
- The `clone` function (line 720) uses manual recursion; `structuredClone` is available in modern Node.js.

### 2.4 `core/errors.mjs` (23 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | `CODES`, `StudioError`, `fail`, `expect` |
| Error handling | Good | Validates its own error codes |
| Documentation | Good (fixed) | JSDoc added to all exports in this commit |
| Code organization | Good | Small, focused module |

### 2.5 `core/schema.mjs` (61 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | `SchemaRegistry`, `register`, `admit`, `migrate` |
| Error handling | Good | Uses `fail()` from errors module |
| Input validation | Good | Validates names, versions |
| Documentation | Good (fixed) | JSDoc added to class and all methods in this commit |
| Code organization | Good | Small, focused module |

### 2.6 `core/source-workbench.mjs` (266 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Throws `TypeError` and `RangeError` appropriately |
| Input validation | Good | Bounded text, query validation |
| Documentation | Poor | Brief comments, no JSDoc on 16+ exports |
| Code organization | Good | Logical grouping of text workbench primitives |

**Findings:**
- Uses `TypeError` and `RangeError` instead of `StudioError` — inconsistent with the core error taxonomy.
- The `extensions` map (line 15) is a hard-coded dictionary that could be configuration.
- `languageWords` (line 198) is a large static dictionary embedded in source.

### 2.7 `lab/domain.mjs` (92 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Fair | Abbreviated variable names (`p`, `e`, `s`, `em`, `sm`) |
| Error handling | Good | Validation failures throw clearly |
| Input validation | Good | Extensive validation in `validate()` |
| Documentation | Fair (fixed) | Module header comment added in this commit |
| Code organization | Fair | Closure pattern is unusual |

**Findings:**
- **Closure factory pattern:** Everything is inside `createLabDomain()` and destructured on export.
- **Dense formatting:** Many functions are single-line.
- **Short variable names:** `p` for project, `e` for ECU, `s` for service.
- **JSON.parse/stringify for cloning:** Could use `structuredClone`.
- **Hard-coded vehicle types** (line 10) — magic numbers for mass, drag, traction.

### 2.8 `lab/project.mjs` (65 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Wraps validation errors with context |
| Input validation | Good | Size checks, JSON validation |
| Documentation | Good (fixed) | JSDoc added to all exports in this commit |
| Code organization | Good | Clean, focused module |

### 2.9 `lab/architecture-model.mjs` (89 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Fair | Uses generic `Error` in some places |
| Input validation | Good | Validates via `validate()` |
| Documentation | Poor | No JSDoc |
| Duplication | **Issue** | Overlaps with `architecture-topology.mjs` |

**Findings:**
- **Duplicate `inspectArchitecture`:** Both `architecture-model.mjs` and `architecture-topology.mjs` export `inspectArchitecture` with similar but not identical logic.
- **Duplicate `compareArchitecture`:** Same overlap.
- `editConnection` uses `throw Error(...)` instead of `fail()` from the errors module.

### 2.10 `lab/architecture-topology.mjs` (86 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Fair | Uses generic `Error` |
| Input validation | Good | Validates via `validate()` |
| Documentation | Fair | Has SPDX header and brief comments |
| Duplication | **Issue** | Overlaps with `architecture-model.mjs` |

### 2.11 `lab/simulation-engine.mjs` (99 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear class and method names |
| Error handling | Good | Status-aware guards, proper cleanup |
| Input validation | Good | Provider interface validation |
| Documentation | Good | JSDoc on class and key methods |
| Code organization | Good | Clean state machine |

**Findings:**
- One of the better-documented modules — serves as a model for others.

### 2.12 `lab/measurement.mjs` (454 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Type errors for validation |
| Input validation | Excellent | Extensive provenance and identity checks |
| Documentation | Poor | Brief comments, no JSDoc |
| Code organization | Fair | Large file with many concerns |

**Findings:**
- **File size:** 454 lines with 15+ exported functions.
- **Dense formatting:** Many functions are extremely long single lines.
- **Uses `TypeError` instead of `StudioError`** — inconsistent with core error taxonomy.

### 2.13 `lab/safety-project.mjs` (150 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Validates before mutating |
| Input validation | Good | Exact field sets, bounded sizes |
| Documentation | Fair | Brief comments |
| Code organization | Good | Clean separation |

### 2.14 `services/storage.mjs` (170 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Detailed error messages |
| Input validation | Good | Path validation, size checks |
| Documentation | Good | Security model comments |
| Code organization | Good | Clean, focused module |

### 2.15 `runtime/bridge.mjs` (218 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | `failed()` helper for error results |
| Input validation | Excellent | Extensive path and digest validation |
| Documentation | Fair | Brief header comment |
| Code organization | Good | Clear separation of concerns |

### 2.16 `desktop/main.mjs` (154 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Catch-all with proper response |
| Input validation | Good | Token validation, body limits |
| Documentation | Fair | Brief header comment |
| Security | Good | CSP headers, loopback-only, timing-safe comparison |

**Findings:**
- **Large static asset map** (lines 12-49) — 50+ entries that should be generated or loaded from configuration.

### 2.17 `desktop/ipc.mjs` (263 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Uses `fail()` from core |
| Input validation | Excellent | Extensive frame and observation validation |
| Documentation | Fair | Brief header comment |
| Code organization | Good | Clean composition |

### 2.18 `cli/main.mjs` (224 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear command structure |
| Error handling | Good | Catch-all with exit codes |
| Input validation | Good | Argument validation |
| Documentation | Good | Excellent HELP text |
| Code organization | Good | Clean command dispatch |

### 2.19 `cli/workspace.mjs` (27 lines)

| Aspect | Rating | Notes |
|--------|--------|-------|
| Naming | Good | Clear function names |
| Error handling | Good | Proper cleanup in finally |
| Documentation | Fair | HELP text present |
| Code organization | Good | Small, focused |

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

| Issue | Location | Recommendation |
|-------|----------|----------------|
| Large file | `core/contracts.mjs` (1169 lines) | Extract execution subsystem (lines 1064-1169) into `core/execution.mjs` |
| Large file | `lab/measurement.mjs` (454 lines) | Extract trigger/triggered capture into a separate module |
| Duplicate logic | `architecture-model.mjs` + `architecture-topology.mjs` | Consolidate `inspectArchitecture` and `compareArchitecture` |
| Unusual pattern | `lab/domain.mjs` closure factory | Consider converting to direct exports |
| Static asset map | `desktop/main.mjs` (50+ entries) | Generate from filesystem or move to configuration |
| Dense formatting | Multiple files | Apply consistent formatting for readability |

---

## 8. Dependency Issues

| Observation | Location | Risk |
|-------------|----------|------|
| `JSON.parse(JSON.stringify(x))` for cloning | `lab/domain.mjs`, `lab/project.mjs`, `lab/measurement.mjs` | Low — works but `structuredClone` is available |
| `babylonjs` in asset map | `desktop/main.mjs` | Low — external 3D library |
| No external runtime dependencies | All core/lab modules | Positive — only Node.js built-ins used |

---

## 9. Security Observations

**Strengths:**
- **Loopback-only server** (`desktop/main.mjs`) — binds to `127.0.0.1` only
- **Timing-safe token comparison** — uses `timingSafeEqual` for authentication
- **CSP headers** — strict Content-Security-Policy, no inline scripts
- **No renderer-controlled paths** — all filesystem access is through trusted host
- **Opaque grants** — grants are tokens, not paths
- **Prototype pollution protection** — `__proto__`, `constructor`, `prototype` are refused
- **Bounded JSON** — byte budget in UTF-8, not string length
- **NOFOLLOW symlinks** — storage uses `O_NOFOLLOW` where available
- **Lock-based concurrency** — project store uses file locking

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

## 11. Test Coverage Observations

The `tests/` directory contains 45+ test files covering core, lab, and CLI modules. Key observations:

- Core modules have dedicated test files (`core.test.mjs`, `contracts.test.mjs`)
- Lab modules are well-tested (`architecture.test.mjs`, `measurement-*.test.mjs`)
- CLI has test coverage (`cli.test.mjs`)
- Integration tests exist (`tests/integration/`)
- All 93 non-browser tests pass with the changes in this commit.

---

*Review completed 2026-12-12. All findings documented. Quick-win fixes applied in the same commit.*
