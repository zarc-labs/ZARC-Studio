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