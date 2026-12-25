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
node tools/serve.mjs   # same tree, same port, gzip/brotli negotiation (tools/serve.mjs)
```

The server binds to loopback only. Open `http://127.0.0.1:8760/`; that serves `index.html`, the product frontend. `http://127.0.0.1:8760/lab/` returns HTTP 200 but serves a directory listing titled `Directory listing for /lab/`, not a virtual lab — `lab/index.html` was removed in commit `122205d0` ("Retire previous frontend applications and legacy tree"). Stop with Ctrl+C. Never expose private project files through this server; there is no authentication or TLS on the plain development server.

`tools/serve.mjs` is the compression-capable form of the same loopback server. It
negotiates `gzip`/`br` against `Accept-Encoding`, names the state it served in the
`X-ZARC-Dev-Compression` header and on its console, refuses path traversal with `400`,
and refuses to bind a non-loopback address. Measured on this checkout on 2026-12-25 with
`node tools/first-load-census.mjs --with-server=python,serve`, the
first load of `index.html` transfers 10,292,924 B across 116 served responses with either
server when the client sends no encoding or when the Python server answers a `gzip` offer
(10,292,924 B again, uncompressed); `tools/serve.mjs` answers the same graph at 2,489,842 B
with `Accept-Encoding: gzip` and 2,052,669 B when brotli is offered. A live Playwright
chromium navigation over the same two servers gives 113 responses and 10,132,664 B decoded:
10,166,264 B transferred uncompressed, 2,050,198 B with brotli. The census command and
the per-server table are in [getting started](getting-started.md); the gate that re-measures
them is `tests/dev-server-compression.test.mjs`. `npm start` keeps the Python command
because `package.json` is a sensitive surface under
[the dependency/contract change gate](dependency-change-gate.md) and the entrypoint
declaration test pins its exact string, so repointing the default is an owner decision.
The browser leg of CI (`.github/workflows/lab-browser.yml`) does start
`tools/serve.mjs`, so the encoding is negotiated and asserted there rather than merely
documented.

## Display, scaling and rendering

The workspace exposes display settings rather than adapting to the host silently. The controls live in the "Display settings" dialog (`index.html:28`); `applyDisplay()` (`studio/app.mjs:238`) writes them onto the document and persists them to the browser `localStorage` key `zarc.next.display.v1`, and every change dispatches a `resize` event so the renderer re-measures (`studio/app.mjs:239`).

| Control | Admitted values | Default |
| --- | --- | --- |
| Theme | `dark`, `light`, `contrast`, `system` | `dark`; `system` follows `prefers-color-scheme: light` |
| Text size | 100%, 115%, 130%, 150%, 200% | 100% (root `font-size` is 87.5% × size) |
| Panel density | `comfortable`, `compact` | `comfortable` |
| Explorer width | 160–340 px | 210 px |
| Inspector width | 200–380 px | 248 px |
| Monitor chart height | 100–360 px | 150 px |
| Panel arrangement | `standard` (explorer left), `reverse` (inspector left) | `standard` |
| Reduce decorative motion | on/off | off; the host `prefers-reduced-motion` query is honoured independently of it |
| Suspend idle viewport GPU frames | on/off | on |
| Workspace role preset | explorer, student, engineer, developer, OEM, executive | presentation only — the dialog states these are "not project data or access permissions" |

Restore validates rather than trusts: `studio/app.mjs:240` re-checks every stored value against those ranges and the control's own option list inside a `try`/`catch`, so a corrupt or older payload is ignored instead of applied. `Reset layout` returns geometry to 210/248/150 px with `standard` arrangement (`studio/app.mjs:202`). Themes are implemented in `studio/style.css` (`[data-theme=light]`, `[data-theme=contrast]`, and `prefers-color-scheme: light` for `system`) with layout breakpoints at 1100 px and 740 px.

These settings are **per browser profile, not per project**. They live in `localStorage` and sit outside the persisted project scope, alongside notes, recordings and layout — see [session state and restart](project-storage.md#session-state-and-restart). Clearing browser storage, or opening the workspace in a different browser or profile, resets them; they do not travel with an exported project file. Named layouts and the opt-in layout-retention preference are local-only too — the dialog states "No project data or credentials" and "No engineering data is saved by this preference", and that retention is off by default.

Two rendering surfaces report rather than guess. Two-dimensional charts cap the device pixel ratio at 2 (`studio/app.mjs:651`), so a chart on a high-DPI display is drawn at that cap and scaled by the browser. The Babylon viewport reports observed frame rate, quality mode, hardware scaling and degradation through `onStats` and `stats()` (`lab/renderer.mjs:1028`, `:1541`), where `hardwareGpuQualification` is `'NOT ASSERTED'`.

**No display, scaling or GPU combination is qualified by this repository.** The owner-approved host matrix records six OS/architecture targets and explicitly does not qualify any combination; exact browser and GPU capability, versions and resource minima require measured qualification ([platform stack](platform-stack.md)). Nothing in this guide is a multi-monitor, per-monitor DPI or operating-system scaling qualification, and none is claimed.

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