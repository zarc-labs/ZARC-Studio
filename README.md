# ZARC Studio | clean-room foundation

Status: 0.1.0-draft, development candidate; not an approved baseline or a ZARC implementation/conformance claim.

Studio is a vendor-neutral, local-first visual engineering environment for authorized synthetic, recorded and read-only live vehicle information. Product scope is controlled by [register](requirements/register.json) and [authority](requirements/authority.json). Upstream ZARC remains separate. No formal freeze or license change is implied.

## Start here
- [Vision and scope](docs/vision.md)
- [Generated requirements](docs/requirements.md)
- [System architecture](docs/architecture.md) and [technology decisions](docs/decisions.md)
- [Extension SDK](docs/extensions.md), [signal and timing contracts](docs/signals.md), [virtual vehicle](docs/simulation.md)
- [UX](docs/experience.md), [trust and privacy](docs/trust.md), [verification](docs/verification.md)
- [Roadmap](docs/roadmap.md), [governance](docs/governance.md), [operations](docs/operations.md), [interoperability](docs/interoperability.md), [risk register](docs/risks.md)

## Run the initial vertical slice
Requires Node.js 22+ and Python 3.10+; no npm dependencies. `node --test tests/*.test.mjs` and `python tools/verify.py`. Start `python -m http.server 8760 --bind 127.0.0.1` from this directory, open `http://127.0.0.1:8760/`. Only serve synthetic files; never use this development server for private data or network exposure.

The prototype has an illustrative interactive projected 3D schematic, synthetic motion and signals, component selection, removal preview/commit, restore and declarative vendor signal examples. It is not the final Babylon.js product, not physical telemetry, not a validated simulator and not a production plugin sandbox. See verification report. Browser execution has not been independently qualified. No executable vendor code or hardware connection is supported.

[Feature status](docs/feature-status.md) · [Internal verification evidence](evidence/README.md) · [Trace register](requirements/trace.json)
