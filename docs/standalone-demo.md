# Standalone virtual demo

Scope: educational development candidate. This guide describes the existing local demonstration path
and the checks that pin its claims. Nothing here is an independent qualification: no reviewer,
approver or review date is recorded, because none was supplied.

## What the demo shows

A complete software-defined-vehicle engineering walkthrough that runs entirely on one machine:

- Create or import a synthetic vehicle project (vehicle kind, E/E architecture, ECUs, services, links).
- Explore the 3D vehicle and E/E architecture in the browser workspace and virtual lab.
- Run the synthetic simulation provider, observe declared signals with explicit quality, and record/replay measurements.
- Exercise the closed virtual hardware fixture (ECUs, relays, lamps, motors, sensors, isolation faults, declarative peripheral topology).
- Inspect the digital-twin hierarchy and run local CLI commands against the same portable project model.

No physical hardware, vehicle connection, cloud account or mandatory network service is involved. The
lab application "has no mandatory cloud or hardware interface" (see [lab README](../lab/README.md));
all driving, service and ECU operations are virtual and synthetic. Every value on screen belongs to a
provenance class recorded in [the standalone provenance ledger](standalone-provenance.md).

## Invocation (documented, and what each form needs)

| Step | Command | Needs | Offline after install |
| --- | --- | --- | --- |
| Install | `npm ci --ignore-scripts` | network access once, to fetch the single admitted dependency `babylonjs` | n/a |
| Serve | `node tools/serve.mjs` | Node only. Loopback bind `127.0.0.1:8760` by default (`tools/serve.mjs:44`, `:300`) | yes |
| Open | `http://127.0.0.1:8760/` | a browser; no login, no backend, no ZARC checkout | yes |

`npm start` currently resolves to `python -m http.server 8760 --bind 127.0.0.1`. The governing mandate
forbids requiring Python for the documented standalone browser demonstration, so **`node tools/serve.mjs`
is the documented invocation** and the `npm start` script is a recorded integration item
(`NEEDS-INTEGRATION`, see [limits](#qualification-limits-and-what-was-not-run)). Both servers answer the
same repository root; `tools/serve.mjs` serves `node_modules/babylonjs/babylon.js` locally, so the 3D
engine never comes from a CDN.

## What the demonstration must never require

Measured at `4dc5a9e6` by `tests/standalone-external-origins.test.mjs` and
`tests/standalone-no-backend.test.mjs`, over the static first-load closure of `index.html` plus
`studio/app.mjs` (136 files: 101 eager `modulepreload` entries, 3 module scripts, 3 stylesheets, 132
modules across `studio/`, `lab/`, `core/`, `diagnostics/`, `requirements/`, `ui/`):

- **Zero external origins.** The closure contains 11 distinct absolute strings, none of which is a
  request target: XML namespace identifiers (SVG, AUTOSAR ARXML, ReqIF), JSON-Schema `$schema`/`$id`
  declaration strings, attribution for the bundled sha256-pinned HDR, one documentation citation, and
  one form placeholder. Each is listed with its reason in the allowlist inside the test; a new
  absolute string fails the gate until it is argued there.
- **Zero off-origin calls.** No `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`,
  `importScripts` or service-worker registration exists in the closure. The request sites that do
  exist read local static files (`requirements/*.json`, `/evidence/test-manifest.json`) or address the
  optional host over same-origin `/api/v1/...` routes.
- **No backend required to boot.** Every `/api/v1/...` call site refuses before it sends: the runtime
  client demands an operator token and a session (`ui/runtime-client.mjs`, "Connect to the local host
  first"), the assistant panel throws on an empty token (`studio/assistant-workspace.mjs:15`), and
  `requestNativeDevelopment` requires the local operator token and an allowlisted path. The static
  server routes no `/api` path at all, so an unbound demo answers 404 rather than pretending.
- **No Node-only runtime in the browser graph.** No module in the closure imports a `node:` built-in,
  and `core/` stays free of Node-only operations as the mandate requires. No `services/`, `tools/`,
  `cli/`, `runtime/`, `desktop/` or `sdk/` module is reachable from the served document.
- **Browser-side enforcement, not just prose.** The served document ships a Content-Security-Policy
  pinning `default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, `img-src 'self' blob: data:`,
  `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`
  (`index.html:2`). Even a run-time-assembled external URL is refused by the browser.
- **No ZARC source checkout.** Vendor and native-provider work is opt-in against a bound local host;
  the demonstration path reads `examples/lab-project.json`, `examples/lab-vendor.json` and
  `examples/lab-vendor-recording.json` from this repository.

## Demo sequence

1. Start the server: `node tools/serve.mjs`, open `http://127.0.0.1:8760/` (workspace). The former
   `http://127.0.0.1:8760/lab/` virtual-lab entry point now returns a directory listing titled
   `Directory listing for /lab/`, not an application: `lab/index.html` was removed in commit
   `122205d0` ("Retire previous frontend applications and legacy tree").
2. Create a project from a template, or import `examples/lab-project.json`.
3. Select an ECU and observe service availability and signal values with explicit quality states.
4. Run the simulation and record a measurement session; replay and group signals.
5. Import the declarative vendor package `examples/lab-vendor.json` and its recording
   `examples/lab-vendor-recording.json` (see [vendor guide](vendor-guide.md)).
6. Optionally run the CLI path with no browser at all:

```sh
node cli/main.mjs project create --name "Demo" --kind EV --architecture zonal > demo.json
node cli/main.mjs project validate demo.json
node cli/main.mjs package validate examples/lab-vendor.json
node --test tests/cli.test.mjs
```

Optional, and outside the zero-backend claim: the assistant, native runtime observation, exact stored
project build and engineering collaboration panels bind to a local host and an operator-entered token.
They are marked CANDIDATE in the provenance ledger and are never required by the sequence above.

## Automated demonstration checks

- `node --test tests/standalone-external-origins.test.mjs` — closure and origin gate over the
  first-party module graph, with nine positive controls that inject a violation into a scratch copy
  outside the checkout, plus the vendor-carrier legs: the pinned `babylonjs` bundle is admitted only by
  measured identity (path, version re-read from `package.json`, byte length, SHA-256) and every origin
  it names must be refused by the served document's own CSP.
- `node --test tests/standalone-no-backend.test.mjs` — no Node-only import, no host requirement to
  boot, pinned host-call surface, and the Python-free invocation check, with five injected-violation
  controls.
- `node --test tests/standalone-provenance.test.mjs` — every data-bearing view carries a provenance
  class, candidate output and limits are marked, and the derived view set cannot grow unlabelled.
- `npm run smoke` runs `tools/browser-smoke.mjs`, the internal browser smoke check.
- `node --test tests/lab.test.mjs tests/measurement.test.mjs` exercises the lab domain and
  measurement paths deterministically.
- The 18-step demonstration journey is assessed step-by-step in
  [e2e demonstration assessment](e2e-demonstration-assessment-phase-t.md); treat that document as an
  assessment record, not a passed demo verdict.

## Qualification limits and what was not run

- `NOT_RUN` — the V-STU-DOC-002 acceptance act ("disconnect the network after an approved local setup
  and perform the demo") has not been executed by any agent in this repository; it needs an operator
  at a machine. No result is claimed for it.
- `NOT_RUN` — the runtime request census over a live server (`tools/first-load-census.mjs`,
  `node tools/de-startup-benchmark.mjs` family) was not executed here; the numbers quoted above come
  from static derivation of the source tree, and the difference is stated rather than smoothed over.
- `NOT_RUN` — no benchmark number for T1/T2/T6 is published. `docs/competitive-benchmark.md` is a
  generator-published surface (`tools/benchmark.py`) and keeps its `not measured` status until the
  integration lead re-derives it from `requirements/benchmark.json`.
- Static analysis cannot see an origin assembled at run time from fragments; the CSP assertion is the
  control that makes such a request fail closed, and it is enforced in the browser, not by these tests.
- Synthetic simulation is longitudinal + kinematic yaw only — an educational reference, not a validated
  simulator. Browser checks are internal smoke evidence, not independent qualification.
- Provenance labels are rendered: each of the 11 page views and the 19 regions whose class differs from
  its page carries a visible chip, enforced by `tests/standalone-provenance.test.mjs` (static, over the
  served markup) and by the driven-browser assertion in `tests/next-studio.test.mjs`. The chip words are
  untranslated catalog-free label vocabulary; see [standalone provenance](standalone-provenance.md) for
  the recorded i18n hand-back.
- For evidence handling and verdict language, follow [verification](verification.md).
