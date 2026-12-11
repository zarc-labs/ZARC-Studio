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
