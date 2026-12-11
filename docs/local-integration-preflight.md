# Local integration preflight

Agent 01 maintains a local Foundation runner for review when hosted job logs are unavailable.
This supplements, never replaces, the hosted Foundation workflow, applicable browser and
provider campaigns, branch protection, independent review or the Agent 12 QA gate.

## Run

From a clean full Studio checkout with Git, Python 3.10+ and Node.js 22+:

```sh
npm ci --ignore-scripts
python -B tests/test_integration_preflight.py
python -B tools/integration_preflight.py --revision "$(git rev-parse HEAD)" > /tmp/studio-foundation.json
```

PowerShell:

```powershell
npm ci --ignore-scripts
python -B tests/test_integration_preflight.py
python -B tools/integration_preflight.py --revision (git rev-parse HEAD) > "$env:TEMP/studio-foundation.json"
```

Keep the report outside the checkout. Commands are fixed, execute sequentially
without a shell and do not install dependencies. Each command has a bounded
timeout (300 seconds by default; `--timeout SECONDS` sets 1–1800).
The runner sends command output to stderr and writes a revision-bound JSON summary
to stdout. It verifies clean tracked and untracked status before each command and
at the end; any observed revision change, unavailable executable, timeout or
failed command blocks the local result. Only tracked top-level Node tests are
selected, matching the scope of the Foundation workflow in a clean checkout.

The local status `LOCAL_FOUNDATION_PASSED` means these local command exit codes
were zero on the reported revision. It does not imply that individual optional
tests ran rather than skipped, that dependencies or tools were independently
qualified, or that concurrent transient checkout modifications were impossible.
This is not process isolation or an authenticated evidence record. Browser,
native providers, independent QA and product acceptance are explicitly not run
by this runner. Do not copy the report into an acceptance register as CI or
hardware evidence. Product acceptance remains `NOT_RUN`.

The new runner's own six unit tests exercise synthetic success and failure
vectors, dirty and changed revisions, empty plans and actual temporary Git
checkout/test selection. The hosted Foundation workflow runs those tests without
changing any existing check. Full local execution requires the complete checkout
and admitted dependencies.
