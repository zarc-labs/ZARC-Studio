# Getting started

Scope: educational development candidate. This guide describes only behaviour that exists in this repository at the current revision. No qualification, certification or owner acceptance is claimed anywhere in ZARC Studio documentation.

## What ZARC Studio is

ZARC Studio is a vendor-neutral, local-first visual engineering environment for software-defined vehicle (SDV) exploration: synthetic vehicle projects, E/E architecture views, virtual signals and reproducible local verification. The product scope is controlled by the [requirements register](../requirements/register.json); current requirement status is published in the [generated register](requirements.md). See the [README](../README.md) for the overall position statement.

## Prerequisites

- Node.js 22+ and Python 3.10+.
- Git for source checkout.
- No cloud account, no physical vehicle hardware and no network exposure are required for the local synthetic workflow.

## Install and start

From a clean checkout:

```sh
npm ci --ignore-scripts
npm start
```

`npm start` serves the repository on loopback only (`python -m http.server 8760 --bind 127.0.0.1`). The Python handler serves every path under the directory it is started in — in this repository that is the whole checkout, including `.git/` and `node_modules/` — so loopback binding is not access control: start it only in a checkout you are willing to read out over the local machine, and never widen `--bind`. Open `http://127.0.0.1:8760/` for the Studio workspace document; that is `index.html`, and it is the only product frontend served. `http://127.0.0.1:8760/lab/` returns HTTP 200 but serves a directory listing titled `Directory listing for /lab/`, not a virtual lab — `lab/index.html` was removed in commit `122205d0` ("Retire previous frontend applications and legacy tree"). The single admitted dependency is Babylon.js 7.54.3 (Apache-2.0, pinned in `package-lock.json`); the browser loads it from `node_modules/babylonjs/babylon.js` at runtime, so `npm ci --ignore-scripts` is required before `npm start`. Serve only synthetic files; never use the development server for private data or network exposure. See [operations](operations.md) for host and dependency detail.

## The compressing development server

`python -m http.server` has no content negotiation: it answers `Accept-Encoding: gzip`
with the whole file, so the first load of the workspace transfers the entire module
graph uncompressed. `tools/serve.mjs` serves the same tree on the same loopback port
and compresses text responses when (and only when) the client offers an encoding, with
no new dependency:

```sh
node tools/serve.mjs                      # http://127.0.0.1:8760/ with gzip/brotli
node tools/serve.mjs 8899 --quiet         # another loopback port, no per-request log
node tools/serve.mjs --compression off    # same server, compression disabled
```

Every response names its state in `X-ZARC-Dev-Compression` (`gzip`, `br` or
`identity`) and prints it on the console, and `Vary: Accept-Encoding` plus an ETag are
set so a conditional reload answers `304`. Path traversal is refused by construction:
the URL is decoded, and any `..` segment, embedded NUL, drive-absolute path or
percent-encoded sneak gets `400` instead of a file.

Measured on this checkout on 2026-12-25 with the census tool this row added
(`node tools/first-load-census.mjs --with-server=python,serve`, which starts each
server on a free port, walks the served reference graph from `index.html` over HTTP,
and counts the bytes each socket carried before decompression):

| server | client offer | unique GETs | first-load transfer |
|---|---|---|---|
| `python -m http.server` (`npm start`) | none | 116 | 10,292,924 B |
| `python -m http.server` (`npm start`) | `gzip` | 116 | 10,292,924 B — offer ignored |
| `python -m http.server` (`npm start`) | `gzip, deflate, br` | 116 | 10,292,924 B — offer ignored |
| `node tools/serve.mjs` | none | 116 | 10,292,924 B |
| `node tools/serve.mjs` | `gzip` | 116 | 2,489,842 B (75.8 % less) |
| `node tools/serve.mjs` | `gzip, deflate, br` | 116 | 2,052,669 B (80.1 % less) |

116 unique GETs, every one a 200; nothing in the graph resolves to a missing file.
`node_modules/babylonjs/babylon.js` is 6,794,120 B of the 10,292,924 B identity total
(66 % of the transfer) and 1,462,527 B gzipped, so the engine bundle is why the
uncompressed path costs what it costs; the next three contributors are
`studio/i18n-catalogs.mjs` (1,107,827 B), `studio/app.mjs` (301,234 B) and
`index.html` (155,026 B). `tests/dev-server-compression.test.mjs`
re-runs the negotiation, the byte round-trip, the traversal refusal and this census
budget; run it with `ZARC_S2006_SERVER=python` to watch the same assertions fail
against the non-negotiating server.

### The same load measured by a real browser

The census above walks a static reference graph. A browser asks for a different
set, so the row was re-measured with one: Playwright 1.58.2 chromium, headless,
`page.goto('http://127.0.0.1:8760/')` on this checkout on 2026-12-25, reading
Resource Timing (`transferSize` = encoded body + response headers,
`encodedBodySize` = bytes on the wire, `decodedBodySize` = bytes after decode)
and the per-response `Content-Encoding` header. 113 responses, all 200:

| server | `Content-Encoding` | decoded body | wire body | transfer (incl. headers) |
|---|---|---|---|---|
| `python -m http.server` (`npm start`) | absent on all 113 | 10,132,664 B | 10,132,664 B | 10,166,264 B |
| `node tools/serve.mjs 8760` | `br` on all 113 | 10,132,664 B | 2,016,598 B | 2,050,198 B |
| `node tools/serve.mjs 8760`, client forced to `Accept-Encoding: gzip` | `gzip` on all 113 | 10,132,664 B | 2,451,921 B | not separately recorded |

The live browser eager graph is 113 requests / 10,132,664 decoded bytes, three
requests and ~160 KB below the 116-request census graph: the census walks modules
the running page does not always need on the first navigation, and neither
number is a substitute for the other, so both are stated. `npm run smoke`
(`tools/browser-smoke.mjs`) records the same pair in its `compression` and
`transfer` report sections, and the browser leg of CI
(`.github/workflows/lab-browser.yml`) starts `tools/serve.mjs` rather than the
Python handler so that the marker-gated encoding assertion actually runs;
`tests/dev-server-compression.test.mjs` pins that.

What did NOT improve: in the same single pair of runs `studio-interactive-ready`
landed at 1,365 ms uncompressed and 1,154 ms compressed, and
`studio-renderer-ready` at 2,725 ms uncompressed and 3,035 ms compressed. On a
loopback connection over software GL the brotli encode/decode cost sits on the
same machine as the decode consumer, so this row's win is bytes, not locally
measured latency; single samples, not a distribution.


`npm start` still names the Python command. That is a gate limit, not an oversight:
`tests/package-entrypoint-declaration.test.mjs` pins `scripts.start` to that exact
string, and `tools/dependency-change-gate.mjs` lists `package.json` among the sensitive
surfaces that only an OWNER approval record can change (`docs/dependency-change-gate.md`),
so switching the default is an owner decision rather than a delegated one. The
compression-capable server above is the documented way to serve the same tree; the
plain Python form stays reachable as the default until that decision is recorded.

Mandate §6 WP10 does not allow the standalone browser demonstration to *require* Python, so the
invocation the [standalone demo guide](standalone-demo.md) documents is the Node-only one —
`node tools/serve.mjs` — which imports only Node built-ins (`tools/serve.mjs:34-39`) and binds
loopback by default, refusing a non-loopback `--bind` (`tools/serve.mjs:301-303`) — so it works on a
machine with no Python at all. `npm start` remains a Python-named alias until the owner act lands;
the requirement to
change it, and the test that pins it, are recorded as an integration item rather than worked around
here. Neither form reaches a remote service: see
`tests/standalone-external-origins.test.mjs` and `tests/standalone-no-backend.test.mjs`.

## The hardened host, measured

`npm run start:workspace` (`node desktop/main.mjs`) is the path where the
transfer and header work actually lives: brotli/gzip negotiation over an
admitted module list, `private, no-cache` plus a content-digest ETag with 304
handling, and a Content-Security-Policy on every response. Measured on this
checkout on 2026-12-24: the 124 admitted modules of the browser graph
transferred 3,491,874 bytes identity against 840,097 bytes brotli (75.9% less),
`/` answered 200 with `Content-Encoding: br`, and a conditional repeat of
`/studio/app.mjs` answered 304 with a 0-byte body. The same probe found 162
further modules under those directories refused — the node host serves an
allowlist, where `python -m http.server` serves the whole checkout.

That 2026-12-24 pair did not survive re-measurement on this revision, so both
figures are kept with their date. Re-derived on 2026-12-25 from the host's own
`assets` allowlist (`desktop/main.mjs:106`) with its own rule
(`ENCODABLE` extensions, `ENCODE_FLOOR` 1024, brotli quality 6): **137 routes,
136 unique files, 12,681,787 identity bytes against 3,879,767 bytes as the host
would actually serve them (69.4% less)**. Restricting that set to the encodable
files and excluding `node_modules/babylonjs/babylon.js` gives 134 files /
4,201,368 identity / 1,021,622 brotli — the closest reproducible match to the
older claim, which is therefore an allowlist subset measured before the ten
routes and the catalogue growth that have landed since. The definition matters:
babylon.js alone is 6,794,120 identity bytes and 1,171,238 brotli bytes, so any
"first load" figure that omits it is describing a different payload.

Measured live against a running host (`node desktop/main.mjs --authorize-runtime
--source <ZARC checkout> --commit <40-hex> --output-root <dir> --profile
native-core --port 8792`, then the same Playwright chromium navigation used
above), 113 responses on the eager first load:

| host | encoding mix | decoded body | wire body | transfer (incl. headers) |
|---|---|---|---|---|
| `python -m http.server` (default `npm start`) | identity ×113 | 10,132,664 B | 10,132,664 B | 10,166,264 B |
| `node tools/serve.mjs 8760` | br ×113 | 10,132,664 B | 2,016,598 B | 2,050,198 B |
| `node desktop/main.mjs` (hardened host) | br ×112, identity ×1 | 10,132,664 B | 1,974,697 B | 2,008,297 B |

The one identity response is the pinned HDRI
(`lab/assets/studio_small_03_1k.hdr`), deliberately left uncompressed because
`lab/renderer.mjs:40` compares the advertised `Content-Length` with the pinned
byte count. Two behaviours of this host were confirmed here and are worth
knowing before it is recommended as anyone's default: it is **GET-only** —
`curl -I http://127.0.0.1:8792/` answers 404, so header probes that work against
the Python handler must use `curl -s -D -` instead — and it refuses anything not
on the allowlist, including `/tests/…`, `/tools/…` and `/node_modules/…`, which
is the point.

`npm start` nonetheless remains the documented default, and that is a measured
gap rather than an oversight. A bare `node desktop/main.mjs` exits with
`Explicit --authorize-runtime, --source, --commit, --output-root and --profile
required`, so the hardened host needs an operator to name a runtime source,
commit, output root and profile before it serves anything; and
`productEntrypoint.default` lives in `package.json`, a sensitive surface whose
change `tools/dependency-change-gate.mjs` accepts only from an OWNER approval
record (a `DELEGATED_AGENT` record never satisfies it). No owner decision is
recorded or implied here; this section states the measurement so the choice can
be made on numbers.

## Run the checks

```sh
npm test                              # full repository test suite (node tools/run-tests.mjs)
node --test tests/lab.test.mjs        # a single test file
node tools/licence.mjs --check        # licence policy check
python tools/verify.py                # repository verification script
```

## First project from the command line

The local CLI uses the same portable project model as the browser application and needs no extra dependencies:

```sh
node cli/main.mjs --help
node cli/main.mjs project create --name "Fleet CLI" --kind EV --architecture zonal > project.json
node cli/main.mjs project validate project.json
```

Creation prints version-1 configuration JSON; validation is read-only and configuration-only. Neither command starts a simulation, connects to a target or makes an acceptance decision. Full command list: `node cli/main.mjs --help`.

## Where to go next

- [User guide](user-guide.md) — working with the workspace, projects and measurements.
- [Developer guide](developer-guide.md) — module layout, tests and the extension SDK.
- [Vendor guide](vendor-guide.md) — supplying declarative signal packages and recorded data.
- [Standalone virtual demo](standalone-demo.md) — the offline, hardware-free demonstration path.
- [Operations](operations.md) and [verification](verification.md) — host procedures and evidence policy.