# User guide

Scope: educational development candidate. This guide describes existing Studio behaviour only; nothing here is a qualification, certification or acceptance claim.

## Starting the application

Install and serve locally as described in the [getting-started guide](getting-started.md): `npm ci --ignore-scripts`, then `npm start`, then open `http://127.0.0.1:8760/`. The server binds to loopback only. There is no separate virtual-lab URL: `http://127.0.0.1:8760/lab/` returns a directory listing titled `Directory listing for /lab/`, because `lab/index.html` was removed in commit `122205d0` ("Retire previous frontend applications and legacy tree").

## Workspaces and roles

The workspace shell offers role presets (Explorer, Student, Engineer, Developer, OEM, Executive) that change presentation emphasis only — they never change project authority. The shell provides a command palette (Ctrl/Command+K), keyboard perspective navigation, display settings (theme, text size, density, reduced motion) stored locally as presentation preferences, and a two-panel split layout with an activity sidebar. See [experience](experience.md) for the interaction and visual-system record.

## Projects

- `New` creates a version-1 project from a vehicle kind (EV, ICE, Hybrid, Commercial) and an architecture (distributed, domain, zonal, centralized, hybrid) after the name passes the 1–100 character rule.
- `Import project` reads a local JSON file and validates the document, domain graph and declarative packages before asking to replace the active project; replacement is always explicit.
- `Export project` writes the active configuration only (not recordings, reports, assets or simulation state) to `zarc-project.json` within a 2,000,000-byte UTF-8 limit.

`examples/lab-project.json` is a portable synthetic fixture you can import. The [lab README](../lab/README.md) documents the full project lifecycle, including undo/redo, ECU enable/disable with availability preview, service reassignment and package install/uninstall.

## Signals, measurements and replay

The synthetic reference provider produces service signals each simulation step; recorded data can be inspected, replayed and grouped in the measurement views. Signal quality (`valid`, `stale`, `unavailable`, ...) is always shown explicitly — unavailable values are never silently substituted. See [signals](signals.md) and [measurement inspection](measurement-inspection.md).

## Virtual hardware and digital twin

The virtual lab includes a closed synthetic hardware fixture (`lab/virtual-hardware.mjs`): ECUs, relays, lamps, motors, fans, batteries and sensors with declared signals, isolation faults and a declarative peripheral topology. The [digital twin](wp02-digital-twin-hierarchy.md) is a versioned portable hierarchy for vehicle/ECU/service/signal exploration and search.

## Collaboration (optional)

Collaboration is optional and never mandatory. When an operator explicitly authorizes it, Studio serves an HTTPS collaboration workbench from local operator configuration with local credentials — no cloud account is required. See [WP08 engineering collaboration](wp08-engineering-collaboration.md) and the [operations guide](operations.md); the collaboration service remains a foundation candidate, not a production service.

## Boundaries to keep in mind

- All driving, service and ECU operations are virtual; there is no physical connection or physical telemetry.
- The renderer is locally served Babylon.js over WebGL 2; procedural geometry is illustrative, not OEM CAD.
- Projects and recordings are local JSON artifacts; there is no mandatory cloud or hardware interface.
- Trust and privacy expectations are described in [trust](trust.md).