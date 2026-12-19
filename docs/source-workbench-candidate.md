# Source workbench — Agent 07 candidate

Scope: headless, local text-processing primitives in `core/source-workbench.mjs`.
The offline editor is not a complete IDE; optional pinned-source development actions are available from the trusted host below.

| Task | Candidate contribution | Remaining boundary |
| --- | --- | --- |
| DEV-002–DEV-011 | Source/configuration language identification | Language-aware editing, syntax and LSP integration |
| DEV-023 | Bounded literal search and replacement preview for a supplied document | Workspace traversal and explicit transactional apply |
| BLD-021–BLD-022 | Parse conventional GCC/Clang diagnostic locations and retain log line numbers | Toolchain execution and UI navigation |
| DBG-024, DBG-031–DBG-032 | Parse, filter and export a recorded timeline using a declared clock | Recording providers, visualization and target verification |

The offline editor introduces no filesystem or process access, executable expressions, remote transport or hardware controls. Callers must supply authorized text. The trace format is candidate-only NDJSON with exactly clock, kind, label and timeUs; timeUs is a nonnegative safe integer relative to one declared clock, nondecreasing. This is not a timestamp accuracy or synchronization claim. Diagnostic paths are display strings, not access grants. Source offsets are UTF-16 code units. Unrecognized diagnostic lines remain in the original log.

Limits: 2,000,000 UTF-8 bytes per input/output, 10,000 rows or matches, 4,096 bytes per query/label. Refusal leaves input unchanged.

Repeatable candidate verification: `node --test tests/source-workbench.test.mjs`, followed by `npm test` and the existing architecture and register validators. No requirement or task verdict is advanced by this change; integration, remaining tasks and independent review are outstanding.

## Local workbench and native fixture

`lab/source-studio.html`, the page this section described, was removed in commit `122205d0` ("Retire previous frontend applications and legacy tree") and does not exist. `npm start` is `python -m http.server 8760 --bind 127.0.0.1`, which serves the repository root, and the only tracked product frontend is `index.html`; the URL formerly given here does not resolve. The primitives behind the workbench are still wired into the product frontend — `studio/app.mjs:12` imports `core/source-workbench.mjs`, and `index.html` loads `studio/app.mjs` — but the standalone editor page is gone. The remainder of this section describes the retired editor rather than a page a reader can open. Import authorized UTF-8 files, choose a document, edit it in memory, preview a literal replacement across all imported documents and explicitly apply it, or download a copy. Duplicate names are refused. Generated source templates have version 1; the Python test template deliberately skips its placeholder rather than reporting false success. No original file is modified. On static hosting the page has no local host API or debugger access. This is a basic editor, not a professional IDE; approximate lexical highlighting, declaration discovery, prefix completion and whitespace trimming are available; General multi-language LSP completion, persistent indexing and language-aware formatting remain unimplemented; the optional host offers bounded C semantic actions, including an explicit rename of imported copies.

Trusted operator CLI (not accessible from the browser):

```sh
python3 tools/source_build.py discover
python3 tools/source_build.py build-fixture --compiler gcc --variant debug --authorize-local-compiler
python3 tools/source_build.py build-fixture --compiler clang --variant release --authorize-local-compiler
```

Discovery reports executable availability only; it is not toolchain qualification. The fixed C fixture is compiled into a temporary object using installed GCC or Clang, with a 30-second compile timeout. It records source and artifact hashes, compiler version, flags and byte size; the object is deleted with the temporary directory and never executed. The fixture command admits no general workspace build, cross compiler, signing, SBOM, cache, dependency locking or DAP adapter. CMake, Ninja, Cargo, west and other debugger discovery does not imply integration. No physical target is supported. This fixture is not production build or acceptance evidence.

The workspace API additionally provides exact line-change windows, immutable multi-document replacement previews (refusing stale source snapshots) and versioned deterministic template generation. Recorded traces can be compared positionally on the same declared clock. This is not semantic trace alignment, synchronization or timestamp accuracy verification.

Run `node --test tests/source-workbench.test.mjs`, `python3 tools/architecture.py` and `npm test` from the checkout. The fixture test reports an explicit skip if neither admitted compiler is installed. No claim is made for independent review, formal requirement acceptance or all 102 workstream tasks.

## Additional candidate capabilities

The browser's Analyze source action shows approximate lexical highlighting, declaration names and conflict marker locations. Completion uses a fixed keyword vocabulary and words already in the current document. These are not language-server results; no semantic refactoring or automatic merge is attempted. Whitespace trimming is an explicit, confirmed edit. Trace summaries report the recorded interval and event counts, with timestamp accuracy UNKNOWN.

```sh
python3 tools/source_build.py verify-fixture --compiler gcc --variant release --authorize-local-compiler
python3 tools/source_build.py debug-fixture --compiler gcc --authorize-local-debug
```

The first command compares actual object hashes from two separate temporary builds; it reports equality rather than assuming it. The second requires an installed GDB and compiler and launches only the built-in synthetic local program, verifies the expected breakpoint variable and normal exit, and records a bounded log. It accepts no executable path, target address, process ID, remote debugger connection or user commands. It requires a local environment that allows debugging one's own processes. Set `ZARC_TEST_LOCAL_GDB=1` for the opt-in integration test when explicitly authorized. No physical target, full DAP session, RTOS-aware debug, or independent qualification is implied.

This branch is integrated as development work at owner request without waiting for Actions. Test definitions are not test execution evidence; no task or requirement status is promoted on that basis.

### Authorized actual portable runtime development

The optional trusted desktop host now accepts `--authorize-development` and separately `--authorize-local-debug`. The trusted host serves an allowlist of assets (`desktop/main.mjs`): `/` and `/index.html` map to `index.html`, and the `/lab/` entries are module routes only. There is no route for any `lab/*.html`, so `/lab/source-studio.html` — removed in `122205d0` — does not resolve on the host either; the host root `/` is the only product frontend it serves. The host can request actual clangd document symbols for the pinned upstream core.c, compile the existing native core scenario using its real runtime library, and optionally run a fixed local GDB breakpoint at zarc_admit. Results retain the exact ZARC and Studio revisions and source/artifact identities. Compiler logs are associated with the imported core.c only if its bytes match the source digest. No renderer-supplied path, executable, source write, arbitrary command, device connection or process attachment is allowed. The static editor remains offline. These are bounded actions, not a general LSP completion engine, interactive DAP debugger, arbitrary workspace build, firmware flashing or independent qualification.

### Semantic language services for pinned portable runtime sources

The authorized host now enumerates tracked C sources and headers under `src/runtime/core/src` and `src/runtime/core/include/zarc`. Choose Documents in the source workbench, then choose the exact file, import the identical file into the editor and position the cursor. Completion, definition and hover request real clangd results with the generated compile database. Definitions link only to admitted pinned source locations and can jump to an identical imported document. No suggested edits or commands are automatically applied. Dirty, untracked, unsupported or mismatched source files are refused; this is not yet a general multi-language IDE or a persistent workspace index.

### Interactive local GDB/MI session candidate

The operator-owned portable runtime fixture now has a persistent, bounded GDB/MI session CLI. It starts the real compiled harness at the existing `zarc_admit` breakpoint, admits additional pinned core.c line breakpoints, owned-breakpoint deletion, step-over/step-into, continue and local variable inspection. It accepts only sequenced JSON-line actions on stdin; no arbitrary MI commands, expressions, target executables, remote connections or attachment are admitted. It records source/artifact identity and closes its owned inferior. The same session is exposed in the trusted Source Workbench only when the operator explicitly enables local debugging. It is not a general firmware debugger or physical qualification. Start at the native breakpoint, set/delete owned line breakpoints, step, continue, inspect locals and explicitly close. While the debugger owns the session, other runtime/development execution is refused. A lost response does not imply a known inferior state.

### Additional scoped semantic and debugger operations

The exact-source clangd transport now exposes reference navigation, matching publishDiagnostics notifications and a bounded rename preview. Renames are never applied to the pinned checkout: every target must belong to the admitted inventory, every edit is digest-bound, and unsupported or oversized workspace edits are refused. Import every affected document before requesting the final rename preview. If an initial preview reveals missing files, import them and request the preview again. Review the final preview and use Apply semantic rename to imported copies. The browser checks the full edit count, SHA-256 of every affected copy, unambiguous file identity, UTF-16 ranges, nonoverlap and the requested identifier before replacing any copy. Missing, stale, ambiguous or changed workspace inputs refuse the entire operation. Downloads are explicit; no host file is written. The previous native result is not retained as evidence for the edited copies. Diagnostics apply to exact imported bytes, not unsaved edits. The owned GDB session can list its first sixteen stack frames and select a frame for local variable inspection. This remains a one-shot C semantic service and single-harness debugger, not persistent multi-language indexing, general project refactoring, arbitrary memory access or multi-ECU debugging. Run `node --test tests/semantic-rename.test.mjs` for the scoped in-memory edit regressions; real browser and clangd integration qualification remains outstanding.

Native development requests are now issued by the shared fixed-method same-origin UI transport; the source workbench owns no direct fetch or arbitrary URL. The host still validates authorization, session generation and action. The existing lab no-network guard remains unchanged.
