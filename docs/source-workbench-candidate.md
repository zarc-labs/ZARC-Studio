# Source workbench — Agent 07 candidate

Scope: headless, local text-processing primitives in `core/source-workbench.mjs`.
They are not a complete IDE, native build runner or debugger.

| Task | Candidate contribution | Remaining boundary |
| --- | --- | --- |
| DEV-002–DEV-011 | Source/configuration language identification | Language-aware editing, syntax and LSP integration |
| DEV-023 | Bounded literal search and replacement preview for a supplied document | Workspace traversal and explicit transactional apply |
| BLD-021–BLD-022 | Parse conventional GCC/Clang diagnostic locations and retain log line numbers | Toolchain execution and UI navigation |
| DBG-024, DBG-031–DBG-032 | Parse, filter and export a recorded timeline using a declared clock | Recording providers, visualization and target verification |

No filesystem or process access, executable expressions, remote transport or hardware controls are introduced. Callers must supply authorized text. The trace format is candidate-only NDJSON with exactly clock, kind, label and timeUs; timeUs is a nonnegative safe integer relative to one declared clock, nondecreasing. This is not a timestamp accuracy or synchronization claim. Diagnostic paths are display strings, not access grants. Source offsets are UTF-16 code units. Unrecognized diagnostic lines remain in the original log.

Limits: 2,000,000 UTF-8 bytes per input/output, 10,000 rows or matches, 4,096 bytes per query/label. Refusal leaves input unchanged.

Repeatable candidate verification: `node --test tests/source-workbench.test.mjs`, followed by `npm test` and the existing architecture and register validators. No requirement or task verdict is advanced by this change; integration, remaining tasks and independent review are outstanding.

## Local workbench and native fixture

Start the existing local synthetic-only development server with `npm start` and open `http://127.0.0.1:8760/lab/source-studio.html`. Import authorized UTF-8 files, choose a document, edit it in memory, preview a literal replacement across all imported documents and explicitly apply it, or download a copy. Duplicate names are refused. Generated source templates have version 1; the Python test template deliberately skips its placeholder rather than reporting false success. No original file is modified. The page has no local host API or debugger access. This is a basic editor, not a professional IDE; syntax highlighting, LSP, semantic navigation, formatting and refactoring remain unimplemented.

Trusted operator CLI (not accessible from the browser):

```sh
python3 tools/source_build.py discover
python3 tools/source_build.py build-fixture --compiler gcc --variant debug --authorize-local-compiler
python3 tools/source_build.py build-fixture --compiler clang --variant release --authorize-local-compiler
```

Discovery reports executable availability only; it is not toolchain qualification. The fixed C fixture is compiled into a temporary object using installed GCC or Clang, with a 30-second compile timeout. It records source and artifact hashes, compiler version, flags and byte size; the object is deleted with the temporary directory and never executed. No general workspace build, cross compiler, signing, SBOM, cache, dependency locking or debug adapter is admitted. CMake, Ninja, Cargo, west and debugger discovery does not imply integration. No physical target is supported. This fixture is not production build or acceptance evidence.

The workspace API additionally provides exact line-change windows, immutable multi-document replacement previews (refusing stale source snapshots) and versioned deterministic template generation. Recorded traces can be compared positionally on the same declared clock. This is not semantic trace alignment, synchronization or timestamp accuracy verification.

Run `node --test tests/source-workbench.test.mjs`, `python3 tools/architecture.py` and `npm test` from the checkout. The fixture test reports an explicit skip if neither admitted compiler is installed. No claim is made for independent review, formal requirement acceptance or all 102 workstream tasks.
