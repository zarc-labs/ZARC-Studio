# Tutorial workflows

Scope: educational development candidate. Interactive, text-driven tutorial workflows for students and new engineers. Each workflow is a repeatable sequence of local commands with expected results; a reviewer can run any workflow end to end and reproduce the recorded outcome. No video production exists in this repository; the interactive written workflows below are the tutorial deliverable, and every step is virtual — no physical hardware is touched.

## Workflow T1 — first project

Goal: create, validate and export a project entirely through the CLI.

1. Confirm the toolchain: `node cli/main.mjs --help` — usage prints, exit code 0.
2. Create a project: `node cli/main.mjs project create --name TutorCar --kind ev --architecture domain` — a project document is written locally.
3. Validate it: `node cli/main.mjs project validate <file>` — validation passes.
4. Open the browser workspace: `npm start`, then `http://127.0.0.1:8760/`; import the project JSON and observe the ECU list.
5. Expected end state: the project round-trips between CLI and browser with no configuration drift.

## Workflow T2 — extensions and discovery

Goal: understand that extensions are declarative data, never executable code.

1. Inspect a manifest: `examples/alpha.json` — note `apiVersion`, reverse-DNS `id`, empty `permissions` and `dependencies`, and `signal-definitions` capability.
2. Discover: `node cli/main.mjs package discover examples/alpha.json examples/beta.json` — both manifests are listed.
3. Validate: `node cli/main.mjs package validate examples/alpha.json` — passes; try an edited copy with a non-empty `permissions` array and observe the loud refusal.
4. Read the contract: [extension SDK v1](extension-sdk-v1.md) and [extensions](extensions.md).
5. Expected end state: the student can explain why unknown fields, permissions and executable entries are refused.

## Workflow T3 — measurements and replay

Goal: see recorded data, quality states and deterministic replay.

1. Start the application: `npm start` and open `http://127.0.0.1:8760/`.
2. Run the reference simulation, record a short session and open the measurement views.
3. Observe signal quality labels (`valid`, `stale`, `unavailable`, ...); unavailable values are never silently substituted.
4. Replay the recording and confirm deterministic re-execution from logical time zero.
5. Read [signals](signals.md) and [measurement inspection](measurement-inspection.md); inspect a recording offline with `node tools/measurement-inspect.mjs` on a recorded file.
6. Expected end state: the student distinguishes recorded data from live synthetic output.

## Workflow T4 — verification and evidence culture

Goal: learn how this repository records truth.

1. Run `python tools/verify.py` — the register validator passes.
2. Run `npm test` — deterministic suites pass.
3. Read [verification](verification.md) and the [trust record](trust.md); note the verdict ladder and that documentation and successful compilation raise nothing.
4. Generate the controlled publications: `python tools/tasks.py --generate` and `python tools/maturity.py --generate`.
5. Expected end state: the student can explain the difference between a plan (acceptance, expected evidence) and recorded evidence.

## Running the workflows

Every command above runs from the repository root after `npm ci --ignore-scripts`. Workflows are independent; T1 and T2 need only the CLI, T3 the browser workspace, T4 the Python toolchain. Findings from a tutorial run belong in the owning workstream's register entry, never in a bypassed gate. See [troubleshooting](troubleshooting.md) when a step fails.