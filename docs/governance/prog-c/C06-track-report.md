# Programme C — Track C06 report: Source code development

Branch: `prog-c/c06-source-development` · Base: `592af34` (origin/main)

## Audit: plan targets (§5.6 / directive Phase 9) → current state → implemented → remaining

| Plan target | State at audit | Implemented in this track | Remaining (honest) |
|---|---|---|---|
| C support (DEV-002) | Language detection, lexical tokens, struct/class symbols, clangd C integration (`tools/native_development.py`) | `sourceSymbols` now recognises conventional C/C++ function declarations (`<type keyword> name(`) as lexical `function` symbols — the previous gap missed `int main(void)`-style declarations in the Studio outline and CLI | Semantic truth stays with clangd; lexical layer remains approximate by design (macros, multi-line signatures) |
| C++ support (DEV-003) | Detection + cpp keyword set + clangd path | Function-declaration symbols extend to `cpp`; coverage test added | Same lexical-approximation boundary |
| Rust support (DEV-004) | Detection, rust keyword set, completions, `fn`/`trait` symbols | Coverage test added (keywords, symbols, completions) | No rust-analyzer integration: the trusted worker inventory is pinned to the zarc portable C runtime layout; extending it is an integration item, not a local change |
| Python support (DEV-005) | Detection, python keyword set, `def`/`class` symbols, completions | Coverage test added | No Python language server wired; same inventory-pin integration item |
| Syntax highlighting (DEV-012) | `sourceTokens` lexical scanner (comments, strings, numbers, keywords, identifiers, punctuation) | Verified per language in the new coverage suite; UTF-16 offsets re-asserted | Not a parser; deliberately lexical |
| Language-server integration (DEV-013) | Real clangd LSP transport in `tools/native_development.py` (initialize/didOpen/request/shutdown/exit, bounded framing) — integrated, not duplicated | `formatting` action added to the worker: `textDocument/formatting` via the existing clangd connection, projected by a new pure `apply_formatting_edits` (UTF-16-unit splice, order/overlap/surrogate/bound validation, never writes the pinned source) | Exposure through `desktop/development.mjs` and `desktop/main.mjs` is staged: `desktop/main.mjs` hard-codes the semantic action list and is C01-owned — integration item. clangd absent on this host: real-clangd formatting test SKIPPED (NOT RUN) |
| Persistent indexing | clangd runs with `--background-index=false`; Studio workspace symbol index is per-session in-memory | Audited; no safe local change possible | Persistent on-disk clangd cache would write inside the pinned checkout, conflicting with revision-purity re-verification. Owner decision needed (trusted operator cache directory) — integration item |
| Symbol navigation (DEV-017) | Lexical outline in Studio, CLI `source symbols`, clangd `documentSymbol` | C/C++ function symbols added; multi-ECU navigation verified via workspace primitives | Approximate until a language server answers |
| Code completion (DEV-014) | Lexical `sourceCompletions` + clangd completion | Per-language coverage verified | — |
| Semantic rename (DEV-020) | `core/semantic-rename.mjs` + clangd rename preview with digest pins | New `tests/c06-semantic-rename-safety.test.mjs`: cross-ECU consistency, CRLF preservation, identifier-boundary and surrogate-split refusal, stale digest/ambiguity/duplicate-path refusal, report-shape and totalEdits gates, 64-character identifier boundary | — |
| Refactoring | Workspace-wide preview/apply replacement with stale-snapshot refusal | Verified across ECU-qualified document identities | No further refactoring operations claimed |
| Formatting (DEV-019) | `formatSourceWhitespace` (horizontal trailing whitespace only) | clangd-backed formatting projection implemented and unit-tested in the worker (see above) | UI/service exposure pending the C01-owned gate update; no language-aware formatter vendored (by design) |
| Diagnostics (DEV-022) | GCC/Clang log parsing, clangd publishDiagnostics, exact-line binding without basename guessing | Multi-ECU binding test added (`ecu-a`/`ecu-b`/`ecu-c` documents) | — |
| Source comparison / diffs (DEV-025/026) | `lineChange`, `compareRecordedTraces`, conflict-marker inspection | Verified across ECU copies | Deliberately not a semantic merge resolver |
| Multi-ECU source context | Workspace primitives accept ECU-qualified names; project builds are topology-bound | New coverage suite exercises search/replace/diagnostics-binding across `ecu-a`, `ecu-b`, shared headers | — |

## Gates (verbatim totals, run in this worktree)

1. `npm test` (node tools/run-tests.mjs): `tests 1186 / suites 0 / pass 1149 / fail 2 / cancelled 0 / skipped 35 / todo 0 / duration_ms 247116.4283`.
   The only 2 failures are the known baseline set owned by open PR #631:
   `tests/ci-main-consolidation.test.mjs` and `tests/source-trace.test.mjs`.
   Baseline failure 1 (`tests/architecture.test.mjs` — stale `docs/architecture-boundaries.md`)
   legitimately disappears on this branch because the publication was regenerated
   (`python tools/architecture.py --generate`), which also lists the two new C06 test files.
2. `python tools/architecture.py`: `14 layers, 365 classified files, 570 edges; publication consistent` (exit 0).
3. `python tools/register.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0).
   `python tools/verify.py`: `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0).
4. `python tools/source_quality.py`: exit 0 (naming candidates listed are pre-existing tool files; none in C06 ownership).
   `node tools/licence.mjs --check`: `1 dependencies admitted; docs/licences.md is current` (exit 0).
5. Area checks:
   - `python -m pytest tests/test_native_development.py`: `7 passed, 3 skipped` — the 3 skips are the clangd transport tests (clangd binary not installed on this host).
   - `node --test tests/source-workbench.test.mjs tests/semantic-rename.test.mjs tests/native-development.test.mjs tests/agent02-engineering-cli.test.mjs`: `tests 37 / pass 35 / fail 0 / skipped 2` (skips: explicit opt-in GDB test not authorized; one compiler-variant test).
   - `node --test tests/c06-semantic-rename-safety.test.mjs tests/c06-source-language-coverage.test.mjs`: `tests 13 / pass 13 / fail 0`.
   - `tools/native_development.py` has no check/self-test mode (usage requires `--source`, `--commit` and explicit authorization flags); its verification is the two suites above.

## Honest gaps / NOT RUN

- clangd is not installed on this host: all real-clangd LSP tests (including the new formatting integration test) are SKIPPED — NOT RUN, missing binary `clangd`.
- rust-analyzer exists on this host but is not integrated: the trusted worker inventory is pinned to `src/runtime/core` C files; a Rust/Python language-server design needs an owner decision (integration item). No toolchains vendored or duplicated.
- GDB interactive-debug opt-in test: skipped by design (`ZARC_TEST_LOCAL_GDB` not set).
- Saved-project native build test: skipped without `ZARC_PROJECT_BUILD_SOURCE`/`ZARC_PROJECT_BUILD_COMMIT` (pre-existing design).
- No physical hardware, emulator or browser-dependent check was run or claimed.

## Integration items

1. Wire the worker `formatting` action into the exposed surface once `desktop/main.mjs` (C01-owned) adds `'formatting'` to its semantic query-key list; then extend `desktop/development.mjs` `semantic` set and `studio/development.mjs` `semantic`/`permitted` sets and the action-list assertions in `tests/native-development.test.mjs`. The guard test `semantic query gate keeps the exposed action surface stable` documents the staged state and must be updated in the same change.
2. Persistent clangd background indexing requires an owner decision on a trusted operator cache directory outside the pinned checkout.
3. Rust/Python language-server integration needs a new trusted source-inventory design.
4. Register linkage: DEV-002/DEV-012/DEV-013/DEV-014/DEV-017/DEV-019/DEV-020/DEV-022 mappings, if promoted to feature records, are owner/integrator actions; no register was edited here.