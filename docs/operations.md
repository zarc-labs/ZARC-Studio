# Operations

## Development
Python 3.10+ and Node 22+; the virtual lab uses the pinned Babylon.js dependency in `package-lock.json`. Install with `npm ci --ignore-scripts` and check `node tools/licence.mjs --check`. Run `python tools/verify.py` and `node --test tests/*.test.mjs`. Generate requirements using `python tools/verify.py --generate`. Serve only on loopback with Python http.server as described in README. Stop server with Ctrl+C. Do not expose private project files via this server.

## Reproduce dependency installation offline (Linux candidate)

From a clean committed checkout with Bash, Git, GNU core utilities, Python and Node/npm available, run:

```sh
bash tools/verify-offline-install.sh build/offline-install-evidence
python -B tests/test_offline_install.py -v
```

The first command performs the ordinary online locked installation in the checkout (replaces `node_modules`), seeds a new private temporary npm cache, verifies the cache, copies the unchanged manifests to a new temporary directory and runs `npm ci --offline --ignore-scripts --no-audit --no-fund` using that cache. It checks dependency inventory and compares the installed trees. Use a new evidence path every time; an existing report is never overwritten. The cache and restored working copy are removed afterwards. No cache or third-party dependency is distributed by this runner.

Inspect `final-stage.txt` and `exit-code.txt`, source and toolchain identities, seed/cache/restore logs, both inventories and the tree-comparison report. Zero means the scoped restoration succeeded. Missing or nonzero results are not a pass. The local fixture test uses only a loopback registry and checks that restoration needs no additional fixture request, install scripts are disabled, source drift is refused and failed seed acquisition is retained.

This is npm offline-mode restoration, not OS-level network isolation, long-term cache qualification or approval of an offline distribution bundle. Playwright, browsers, native toolchains and OS packages are outside the npm runtime lockfile; their installation qualification remains separate. See [verification](verification.md).

## Local Studio CLI (candidate)

The CLI uses the same portable project model as the browser application. No extra dependencies or installed executable are required:

```sh
node cli/main.mjs --help
node cli/main.mjs project create --name "Fleet CLI" --kind EV --architecture zonal > project.json
node cli/main.mjs project validate project.json
node --test tests/cli.test.mjs
```

Creation prints version-1 configuration JSON; validation prints a local configuration-only result. Unknown commands, unsupported project types, malformed or oversized inputs and invalid options produce a diagnostic on stderr and a nonzero exit status. Validation is read-only. Neither command starts a simulation, connects to a target, establishes compliance or makes an acceptance decision. The tests are supplied for execution on the exact revision; this document does not record a passing run. Task scope: CLI-001, with initial command discovery and project creation/validation candidates for CLI-002 through CLI-004; dependent tasks remain subject to their own gates.

## Release
Run checks on exact commit; record supported host, dependencies and hashes, test evidence, open limitations, approved license and scope. Use branch/PR and immutable release tags; do not force-push or rewrite unrelated code. Production packaging, signed updates, backup, recovery, support and vulnerability disclosure process require qualification.
## Troubleshooting
If browser view fails, check loopback URL and JavaScript console. If publication drifts regenerate from register. If manifest invalid, correct schema rather than bypass validation. No physical connections supported in this candidate.
