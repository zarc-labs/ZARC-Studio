# Operations

## Development
Python 3.10+ and Node 22+; no third-party dependencies for prototype. Run `python tools/verify.py` and `node --test tests/*.test.mjs`. Generate requirements using `python tools/verify.py --generate`. Serve only on loopback with Python http.server as described in README. Stop server with Ctrl+C. Do not expose private project files via this server.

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
