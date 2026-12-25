# Operations

## Development
Python 3.10+ and Node 22+; the virtual lab uses the pinned Babylon.js dependency in `package-lock.json`. Install with `npm ci --ignore-scripts` and check `node tools/licence.mjs --check`. Run `python tools/verify.py` and `node --test tests/*.test.mjs`. Generate requirements using `python tools/verify.py --generate`. Serve only on loopback with Python http.server as described in README, or with the compression-capable loopback server `node tools/serve.mjs` (`tools/serve.mjs`, no extra dependency) which negotiates gzip/brotli, names the served state in `X-ZARC-Dev-Compression` and refuses path traversal; see [getting started](getting-started.md) for the measured transfer difference. Stop server with Ctrl+C. Do not expose private project files via this server.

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

One entry per failure domain. Each names the first diagnostic to run; follow
the recorded output rather than guessing.

### Installation and dependencies
Symptom: `npm ci` fails, or the licence gate fails.
Diagnose with `npm ci --ignore-scripts` (clean `node_modules` first) and
`node tools/licence.mjs --check`. The only admitted runtime dependency is the
pinned Babylon.js in `package-lock.json`; any other bare specifier in a
production module is a boundary violation, not a missing package. Never edit
the lockfile to admit a new dependency without a licence review.

### Browser view and rendering
Symptom: blank or frozen Studio view.
Diagnose: confirm the server is loopback-only (`python -m http.server 8760
--bind 127.0.0.1`), open the loopback URL, then read the browser JavaScript
console. Rendering failures are usually a missing asset or a failed WebGL2
context; the console names the failing module. No physical I/O is attempted by
the browser view.

### Requirements, register and publication drift
Symptom: `python tools/verify.py --check`, `python tools/register.py --check`
or `python tools/maturity.py` reports drift.
Diagnose: publications (`docs/feature-status.md`, `docs/maturity-ladder.*`)
are generated; never hand-edit them. Re-run the generating tool
(`python tools/verify.py --generate`, `python tools/maturity.py --generate`)
after fixing the underlying register, then re-run the check. A gate that fails
after regeneration indicates a real register inconsistency — fix the register,
not the publication.

### Test suites
Symptom: `npm test` fails.
Diagnose: `node tools/run-tests.mjs` discovers `tests/*.test.mjs`; run the
failing suite directly (`node --test tests/<file>.test.mjs`) and read the
first assertion. Suites are deterministic; a failure that disappears on retry
usually means the working tree changed mid-run (for example a regenerated
publication) — finish the regeneration, then re-run once.

### CLI
Symptom: `node cli/main.mjs ...` exits nonzero.
Diagnose: read the stderr diagnostic; unknown commands, unsupported project
kinds, malformed or oversized input and invalid options all produce one.
Validation is read-only and never starts a simulation or connects to a target.

### Packaging and delivery
Symptom: `npm run package` or `npm run package:verify` fails.
Diagnose: the delivery packager hashes the tracked tree; uncommitted changes
or a dirty revision make two runs differ. Commit or stash first, then re-run.
`node tools/de-sdk-package.mjs --out sdk` rebuilds the SDK package; the
`tests/de-sdk-surface.test.mjs` suite verifies committed digests. The build
replaces its output directory rather than merging into it, so a module that
leaves the packaged closure loses its `sdk/` mirror in the same run; the suite
also rejects any `sdk/` file a fresh build does not emit, byte-diffs the whole
package against a fresh build, and requires the manifest revision to be an
ancestor of `HEAD`.

### Collaboration and secure transport
Symptom: collaboration host refuses connections or TLS handshake fails.
Diagnose: the plain transport binds 127.0.0.1 only by construction — a
non-loopback bind is refused, not a bug. The TLS host requires an explicit
certificate, key, IP bind address, port and `https:` origin
(`tests/collaboration-tls.test.mjs` shows the full configuration path);
TLS 1.3 minimum. Missing or expired certificates fail closed.

### Native/desktop session
Symptom: desktop or native twin session does not start.
Diagnose: `npm run start:workspace` (candidate) or the documented Electron
path; check `docs/host-support-matrix.md` for the host you are on before
filing anything. Native toolchains and OS packages are outside the npm
lockfile and are not qualified by the Node test suite.
