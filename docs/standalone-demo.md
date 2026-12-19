# Standalone virtual demo

Scope: educational development candidate. This guide describes the existing local demonstration path. The requirement-level acceptance criterion (disconnect the network after an approved local setup and perform the demo) is an owner verification step and is not claimed as performed here.

## What the demo shows

A complete software-defined-vehicle engineering walkthrough that runs entirely on one machine:

- Create or import a synthetic vehicle project (vehicle kind, E/E architecture, ECUs, services, links).
- Explore the 3D vehicle and E/E architecture in the browser workspace and virtual lab.
- Run the synthetic simulation provider, observe declared signals with explicit quality, and record/replay measurements.
- Exercise the closed virtual hardware fixture (ECUs, relays, lamps, motors, sensors, isolation faults, declarative peripheral topology).
- Inspect the digital-twin hierarchy and run local CLI commands against the same portable project model.

No physical hardware, vehicle connection, cloud account or mandatory network service is involved. The lab application "has no mandatory cloud or hardware interface" (see [lab README](../lab/README.md)); all driving, service and ECU operations are virtual and synthetic.

## Setup (once, online)

```sh
npm ci --ignore-scripts        # pins the single admitted Babylon.js dependency
npm start                      # loopback server, 127.0.0.1:8760
```

After installation completes, every demo step below runs from local files only. The browser loads the 3D engine from the locally installed `node_modules/babylonjs/babylon.js`; no CDN is used.

## Demo sequence

1. Start the server: `npm start`, open `http://127.0.0.1:8760/` (workspace). The former `http://127.0.0.1:8760/lab/` virtual-lab entry point now returns a directory listing titled `Directory listing for /lab/`, not an application: `lab/index.html` was removed in commit `122205d0` ("Retire previous frontend applications and legacy tree").
2. Create a project from a template, or import `examples/lab-project.json`.
3. Select an ECU and observe service availability and signal values with explicit quality states.
4. Run the simulation and record a measurement session; replay and group signals.
5. Import the declarative vendor package `examples/lab-vendor.json` and its recording `examples/lab-vendor-recording.json` (see [vendor guide](vendor-guide.md)).
6. Optionally run the CLI path with no browser at all:

```sh
node cli/main.mjs project create --name "Demo" --kind EV --architecture zonal > demo.json
node cli/main.mjs project validate demo.json
node cli/main.mjs package validate examples/lab-vendor.json
node --test tests/cli.test.mjs
```

## Automated demonstration checks

- `npm run smoke` runs `tools/browser-smoke.mjs`, the internal browser smoke check.
- `node --test tests/lab.test.mjs tests/measurement.test.mjs` exercises the lab domain and measurement paths deterministically.
- The 18-step demonstration journey is assessed step-by-step in [e2e demonstration assessment](e2e-demonstration-assessment-phase-t.md); treat that document as an assessment record, not a passed demo verdict.

## Boundaries

- Synthetic simulation is longitudinal + kinematic yaw only — an educational reference, not a validated simulator.
- Browser checks are internal smoke evidence, not independent qualification.
- For evidence handling and verdict language, follow [verification](verification.md).