# Operations

## Development
Python 3.10+ and Node 22+; no third-party dependencies for prototype. Run `python tools/verify.py` and `node --test tests/*.test.mjs`. Generate requirements using `python tools/verify.py --generate`. Serve only on loopback with Python http.server as described in README. Stop server with Ctrl+C. Do not expose private project files via this server.
## Release
Run checks on exact commit; record supported host, dependencies and hashes, test evidence, open limitations, approved license and scope. Use branch/PR and immutable release tags; do not force-push or rewrite unrelated code. Production packaging, signed updates, backup, recovery, support and vulnerability disclosure process require qualification.
## Troubleshooting
If browser view fails, check loopback URL and JavaScript console. If publication drifts regenerate from register. If manifest invalid, correct schema rather than bypass validation. No physical connections supported in this candidate.
