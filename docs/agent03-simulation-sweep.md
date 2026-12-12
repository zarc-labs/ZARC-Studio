# Agent 03: offline parameter sweep candidate (SIM-023)

Scope: bounded Cartesian sweeps of the existing educational reference simulation's mass, drag and traction parameters. No real vehicle connections, hardware support, commercial format conformance, calibration approval or physical accuracy is asserted.

Run:
```sh
node tools/simulation-headless.mjs examples/simulation-sweep.json
node --test tests/simulation-sweep.test.mjs tests/simulation-engine.test.mjs
```

The version-1 scenario accepts an optional `sweep` object with one to three axes (`mass`, `drag`, `traction`), each with distinct finite numbers within existing project limits. Axis names are sorted; values retain input ordering. Each combination starts an independent reference engine with the same project, hardware, inputs and seed. Reports contain simulated final vehicle state, parameter values, ticks, logical time, provider version and SHA-256 of the parsed scenario serialized with JSON.stringify. This is a digest of the parsed representation, not a byte hash of the original file or a canonical JSON standard. The input fixture is retained for reproduction. Bounds: at most 32 runs, 10,000 total logical steps, no frame retention. Sweep mode rejects checkpoint and capture options. No partial report is printed if execution fails.

Decision: use the existing CLI and SimulationEngine rather than creating a parallel scheduler or introducing a dependency. No signed requirement changes. SIM-023 depends on SIM-001, which was IN_PROGRESS in the inspected baseline ff04ed759ec340d4e1d5bef7243219ba40211023; its prerequisite AST-001 must also be resolved. This is candidate implementation only, not a status promotion. The controlled task register and generated publications remain unchanged pending actual test evidence and dependency review. Test execution is not claimed by this document.

Limitations: no UI, external model sweep, real-time guarantees, physical measurement or independently validated model. The same seed across cases is deliberate for reproducible comparisons, not a statistical uncertainty study.

Architecture and evidence decision: preserve the evidence-bound reference simulation module byte-for-byte; classify the isolated sweep module in the existing domain layer. Regenerate the architecture publication from the pinned baseline graph plus the new module, test and CLI import edges. The reproduced baseline publication matched before regeneration; the repository Python architecture check remains authoritative. No evidence digests or verification verdicts were changed.
