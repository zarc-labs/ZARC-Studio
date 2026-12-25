# Troubleshooting guide

Scope: educational development candidate. Common failure scenarios, diagnostic commands and resolution steps for a local ZARC Studio installation. Every step is local and read-only unless stated; nothing here is a qualification claim. Start with the diagnostics table, then the scenarios.

## Diagnostic commands

| Check | Command | Healthy result |
| --- | --- | --- |
| Repository verification | `python tools/verify.py` | exits 0, register validation passes |
| Full test suite | `npm test` | all deterministic suites pass |
| Licence policy | `node tools/licence.mjs --check` | exits 0 |
| Browser smoke | `npm run smoke` | headless check passes |
| CLI discovery | `node cli/main.mjs --help` | usage printed |
| Documentation gate | `python tools/documentation_verification.py` | executable-behaviour gate PASS |
| Report service | `python tools/report_generation.py --list` | kinds and formats listed |

## Installation failures

**`npm ci` fails or the lockfile is rejected.**
Diagnose with `node tools/licence.mjs --check` and confirm `package-lock.json` is unmodified (`git status`). Resolution: restore the committed lockfile, then reinstall with `npm ci --ignore-scripts`. Never install dependencies without `--ignore-scripts`; install scripts are disabled by policy.

**Offline restoration fails.**
Rerun `bash tools/verify-offline-install.sh build/offline-install-evidence` with a fresh evidence path and inspect `final-stage.txt` and `exit-code.txt`. A missing or nonzero result is not a pass; the runner removes its cache and restored copy afterwards, so existing reports are never overwritten.

## Server failures

**Port 8760 is already in use.**
`npm start` binds `127.0.0.1:8760` only. Diagnose with `netstat -ano | findstr 8760` (Windows) or `ss -ltnp` (Linux). Resolution: stop the process holding the port, or serve on another loopback port with `python -m http.server <port> --bind 127.0.0.1` (or `node tools/serve.mjs <port>`, which serves the same tree and negotiates gzip/brotli) and open the matching URL. Never bind to a non-loopback interface; `tools/serve.mjs` refuses a non-loopback `--bind` outright.

The browser instruments keep that documented port as their default and take an override, so a concurrent run does not have to share it: `ZARC_STUDIO_ORIGIN` (full URL) or `ZARC_STUDIO_PORT` (loopback port) drive `tools/browser-smoke.mjs` and `tools/accessibility-browser.mjs`, and `tools/r3b-demo-browser-verification.mjs` additionally accepts `--origin`/`R3B_ORIGIN` and uses an OS-assigned loopback port when nothing is named. `node tools/serve.mjs 0` prints the port it actually bound, and every run records the origin it used in its report, which is what makes a shared-port collision legible as a harness condition rather than product evidence.

**The page loads but the lab is blank.**
Confirm the dependency set is intact (`npm ci --ignore-scripts`), then run `npm run smoke` to exercise the headless browser path. Babylon.js is served locally from the pinned lockfile; a CDN or network fetch is never expected. The smoke runner also needs playwright, which is deliberately not a declared dependency: `npm ci` does not install it, and the smoke refuses to start without it and prints the install command (`npm install --no-save --no-package-lock playwright@1.58.2`, then `npx playwright install --with-deps chromium`). That install is transient by design (`--no-save --no-package-lock`) and never modifies the committed dependency set.

## Test and verification failures

**`npm test` reports a failure.**
Isolate with a single file: `node --test tests/<file>.test.mjs`. Suites are deterministic; a flake usually means local state leaked between runs. Re-run once, then check `git status` for modified fixtures or registers before suspecting the suite.

**`python tools/verify.py` fails.**
The register validator owns the ladder and publication rules. Read the printed `register:` message, then regenerate the controlled publications with `python tools/verify.py --generate` only when the register itself changed deliberately; never hand-edit `docs/requirements.md`.

**Task register validation fails after editing `requirements/tasks.json`.**
Statuses must follow the rules in `tools/tasks.py`: evidence-carrying statuses need recorded tests and evidence, idle statuses may not claim them, and the register must mirror `requirements/studio-directive.md` byte for byte. Re-run `python tools/tasks.py` to see the exact violation.

## Report and export failures

**A report kind or format is refused.**
`python tools/report_generation.py` refuses unknown kinds and formats with a stated reason and records the refusal in its run log. List valid values with `python tools/report_generation.py --list`. A refusal is correct behaviour, not a crash.

**A report is not reproducible.**
Reports are content-addressed projections of recorded artefacts. If two runs differ, an input artefact changed between runs; compare the `inputs` SHA-256 map in the run log (`evidence/reports/run-log.jsonl` or `<out>/run-log.jsonl`) to find the changed source.

## Collaboration failures

Collaboration is optional and never mandatory. If the collaboration workbench does not start, check the local operator configuration and credentials described in [operations](operations.md) and the [WP08 record](wp08-engineering-collaboration.md). Disable collaboration and continue with local-only workflows; nothing in Studio requires it.

## Escalation

When a scenario is not covered here, capture the exact command, exit code and stderr, then record the finding against the owning workstream in `docs/integration-register.md`. Do not patch around a failing gate: gates fail loudly by design and a bypassed gate is never evidence.