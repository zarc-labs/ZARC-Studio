# Administrator guide

Scope: educational development candidate. This guide covers operating, serving and maintaining a local ZARC Studio installation. It makes no qualification, certification or acceptance claim; authority and change control live in [governance](governance.md) and the operational runbook in [operations](operations.md).

## Installing

Requirements: Python 3.10+ and Node 22+. Install the pinned browser dependency set without running install scripts:

```sh
npm ci --ignore-scripts
node tools/licence.mjs --check
python tools/verify.py
```

`npm ci --ignore-scripts` is the only supported installation path; the lockfile `package-lock.json` is the dependency authority and the SBOM projection is generated with `npm run sbom` (`tools/w3-delivery-sbom.mjs`, output `docs/software-bill-of-materials.json`).

## Serving the application

```sh
npm start          # python -m http.server 8760 --bind 127.0.0.1
```

The server binds to loopback only. Open `http://127.0.0.1:8760/`; the virtual lab is served at `http://127.0.0.1:8760/lab/`. Stop with Ctrl+C. Never expose private project files through this server; there is no authentication or TLS on the plain development server.

## Verification and maintenance routines

| Routine | Command | Expected result |
| --- | --- | --- |
| Repository verification | `python tools/verify.py` | register validation passes |
| Full test suite | `npm test` | deterministic `node:test` suites pass |
| Licence policy | `node tools/licence.mjs --check` | policy passes |
| Browser smoke | `npm run smoke` | headless browser check passes |
| Task register publication | `python tools/tasks.py --generate` | TODO and progress dashboard rewritten |
| Maturity publication | `python tools/maturity.py --generate` | ladder publications rewritten |
| Hardware compatibility view | `python tools/hardware_compatibility.py` | deterministic read-only inventory |
| Report generation | `python tools/report_generation.py --list` | report kinds and formats listed |

## Offline installation restoration

From a clean committed checkout, reproduce the locked offline installation with `bash tools/verify-offline-install.sh build/offline-install-evidence` and inspect `final-stage.txt` and `exit-code.txt` as described in [operations](operations.md). Zero means the scoped restoration succeeded; missing or nonzero results are never a pass.

## Release administration

Release records carry approval state, scope, file hashes, dependency inventory and mandatory limitations. Owner approval remains PENDING with a null signer until a named owner signs; no tooling in this repository signs or approves a release. The release process, delivery packaging (`npm run package`, `npm run package:verify`) and platform support declaration (`npm run platform-support`) are documented in [operations](operations.md) and [governance](governance.md).

## Public information site

The static site under `public-site/` is validated and published by `.github/workflows/public-information-site.yml` (validate job, then a `github-pages` deployment gated on `main` and an explicit publish decision). Administrators review changes to `public-site/` or the workflow as publication-scope changes.

## Boundaries

- All driving, service and ECU operations are virtual; no physical connection or telemetry.
- Collaboration is optional, locally configured and locally credentialed; no cloud account is required and none is claimed.
- This guide documents existing behaviour only; troubleshooting steps live in [troubleshooting](troubleshooting.md).