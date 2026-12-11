# Agent 02 — offline engineering CLI integration

This increment reuses the admitted project, topology, extension and source workbench models. It is an offline command surface, not a native runtime, physical hardware qualification, semantic language server, executable extension loader or product acceptance claim.

`node cli/main.mjs --help` lists the commands. All data commands return JSON on stdout and use exit 0 for successful operation, 1 for invalid input, unsupported command or I/O errors; diagnostics go to stderr. Architecture validation means structural validation of the declared virtual project; warnings remain explicit and are not physical network measurements. Architecture comparison is deterministic for the supplied documents. Service listing reports declared allocations and dependencies only. Package validation uses the existing runtime admission policy (API v1, no executable capabilities, dependencies or permissions); it is not publisher/signature verification, schema certification or marketplace trust. Package install/remove and configuration normalization print a new project for explicit operator review; they never overwrite input files. Source symbols are lexical candidates only. Compiler diagnostics refer to locations in a supplied log, not filesystem grants. Trace comparison uses one declared clock, index alignment and unknown timestamp accuracy.

Batch automation accepts a local JSON object with exactly version 1 and commands (1–16 argument arrays), for example:

```json
{"version":1,"commands":[["architecture","report","project.json"],["package","list","project.json"],["service","list","project.json"]]}
```

Run `node cli/main.mjs batch run batch.json`. Paths are relative to the operator's current working directory. Only the documented local engineering commands are admitted; nested batches, shell/process execution and interactive actions are refused. Each input is limited to 2 MB; batch output is bounded and buffered, with no partial stdout results on validation or command failure. Do not redirect output over an input path; use a different file for review. The CLI has no direct target, provider, or extension execution privileges.

Candidate task links (no tested or accepted verdict promotion): AST-024/026/027/030, DEV-017, BLD-021/022, DBG-024/031/033/034, SDV-003/015, EXT-004/005/008/009/024/028, CLI-001/007/013/017/018/019/020/021/022/024/025. CLI-017 and CLI-018 are moved from NOT_STARTED to IN_PROGRESS as bounded initial implementations; their dependencies and broader acceptance remain unresolved. Full package update/rollback, schema parity, publisher verification, isolated executable SDK, full automation orchestration and remaining acceptance checks are not claimed.

The admitted architecture layering remains unchanged; the generated import graph includes the new edges: CLI imports existing admitted core and domain services. Agent 01 and Agent 03 contract implementations are not modified; this change requires their integration review where applicable. Verification command: `node --test tests/cli.test.mjs tests/agent02-engineering-cli.test.mjs`, followed by the Foundation and applicable exact-head gates. The local checkout could not be established in the current execution environment; actual CI evidence must be recorded from the run, not inferred from test source.

Initial CI run [48890332921](https://github.com/zarc-labs/ZARC-Studio/actions/runs/48890332921) failed at the generated architecture publication check before Node tests ran. The follow-up regenerates the affected publication entries from the actual new imports and recomputes the two task-state publication deltas; the official validators must confirm exact consistency.
