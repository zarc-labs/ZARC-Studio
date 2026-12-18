# Protocol and format module reachability

Measured at Studio revision `04b27c34` (`pre-main`) by `fix/protocol-parser-coverage`.
Reproduce with:

```sh
grep -rn -F "<module>" studio ui desktop cli index.html   # product surface
grep -rln -F "<module>" tests/                            # unit coverage
```

This page exists because "implemented in `lab/`" and "reachable in the product" are
different claims. A module being present, exported and unit-tested does **not**
mean the Studio application can use it. Nothing here is an acceptance,
conformance or qualification claim.

## Definitions

- **Product-reachable** — imported (directly or transitively) by `studio/`, `ui/`,
  `desktop/`, `cli/` or `index.html`, i.e. something a user of the application can
  invoke.
- **Library-level** — implemented and exercised by `tests/` and/or `tools/`, but
  not imported by any product surface. Available to a future integration; not
  offered by the application today.

## Automotive protocol and measurement modules

| Module | In repo | Unit-tested | Product-reachable | How it is used today |
| --- | --- | --- | --- | --- |
| `lab/comm-uds.mjs` | yes | yes (`tests/comm-modules.test.mjs`) | **no** | tests + `tools/comm-reference-run.mjs` |
| `lab/comm-doip.mjs` | yes | yes (`tests/comm-modules.test.mjs`) | **no** | tests + reference run tool |
| `lab/comm-someip.mjs` | yes | yes (`tests/comm-modules.test.mjs`, `tests/de-comm-sd.test.mjs`) | **no** | tests + reference run tool |
| `lab/comm-dds.mjs` | yes | yes (`tests/comm-dds.test.mjs`) | **no** | tests only |
| `lab/comm-mqtt.mjs` | yes | yes (`tests/comm-modules.test.mjs`) | **no** | tests + `lab/demo-comms-mqtt-tcp.mjs` |
| `lab/comm-isotp.mjs` | yes | yes (`tests/comm-isotp.test.mjs`) | **no** | tests only |
| `lab/comm-flexray.mjs` | yes | yes (`tests/comm-flexray.test.mjs`) | **no** | tests only |
| `lab/comm-lin.mjs` | yes | **no test file names it** | **no** | `tools/comm-reference-run.mjs`, `tools/w3-test-harness.mjs` |
| `lab/comm-j1939.mjs` | yes | yes (`tests/comm-j1939.test.mjs`) | **no** | tests only |
| `lab/comm-a2l.mjs` | yes | yes (`tests/comm-modules.test.mjs`) | **no** | tests only |
| `lab/comm-can.mjs`, `comm-bus.mjs`, `comm-pcap.mjs`, `comm-asc.mjs`, `comm-faults.mjs`, `comm-network.mjs`, `comm-transports.mjs`, `comm-compatibility.mjs` | yes | yes (several suites) | **no** | tests + tools |
| `lab/de-mdf-reader.mjs` | yes | yes (`tests/de-mdf.test.mjs`) | **no** | tests only |
| `lab/scenario-opendrive.mjs` | yes | yes (from this revision: `tests/scenario-formats.test.mjs`) | **no** | `tools/scenario-tool.mjs` (CLI tool, not the app) |
| `lab/scenario-openscenario.mjs` | yes | yes (from this revision: `tests/scenario-formats.test.mjs`) | **no** | `tools/scenario-tool.mjs` |
| `requirements/reqif.mjs` | yes | yes (`tests/requirements-exchange.test.mjs`, `tests/requirements-engineering-completion.test.mjs`, `tests/reqif-interchange.test.mjs`) | **yes** | imported by `studio/requirements.mjs`; file input in `index.html` |

### Measured product-surface reference counts

References to each of `comm-uds`, `comm-doip`, `comm-someip`, `comm-dds`,
`comm-mqtt`, `comm-isotp`, `comm-flexray`, `comm-lin`, `comm-j1939`, `comm-a2l`,
`de-mdf-reader`, `scenario-opendrive`, `scenario-openscenario` in `studio/`, `ui/`,
`desktop/`, `cli/` and `index.html`: **0 for every one of them.**

File inputs: `index.html` declares **37** `<input type="file">` elements (an earlier
review reported 12 because it counted source *lines*; several inputs share a line).
36 carry an `accept` attribute, 1 (the local evidence-file hasher in the Requirements
page) carries none. The complete set of `accept` values in the product surface is:

`.zarc-project,.json,application/json` · `.zarc-workspace,.json` · `.glb,.gltf,.gz` ·
`.hdr` · `.json` · `.json,.csv` · `.csv,.reqif,.xml` ·
`.c,.h,.cpp,.hpp,.py,.mjs,.js,.txt` · `.dbc,.txt`

No `accept` list contains a binary automotive transport or measurement extension
(`.mdf`, `.mf4`, `.pcap`, `.blf`, `.dat`, `.a2l`, `.arxml`, `.fex`, `.ldf`). This is
deliberate: see the next section.

## Why no file filter was widened

An `accept` attribute is a picker hint, not a capability. Adding `.mdf` or `.pcap`
to a file input would tell the user the application ingests those files. It does
not: no product-surface code imports the readers, so a chosen file would reach a
handler with no parser behind it. Widening a filter without a wired, tested import
path creates a false capability, which is a worse defect than the one being fixed.

The readers are real and bounded, and they are tested — `tests/de-mdf.test.mjs`
decodes an embedded asammdf-written MDF 4.10 reference file (as a hex literal, so
it needs no binary fixture in git) and asserts the HD → DG → CG → CN walk, plus
budget refusals. `lab/comm-*.mjs` are similarly exercised. That coverage makes a
future integration cheap; it does not make the integration exist.

## Existing statements this page agrees with

- `studio/w2-ux-completion.mjs` states the protocol simulators are deliberately not
  imported into the browser bundle ("the browser bundle is not dragged through that
  module's nine protocol simulators").
- `docs/measurement-mdf.md` states the MDF tool "is not part of Studio's application,
  default installation, runtime bridge, or shipped dependency set".
- `docs/standards-applicability-matrix-phase-l.md` §9.2–§9.4 records no live UDS,
  DoIP or ISO-TP capability. Note for whoever owns that document: its §9.3/§9.4
  wording ("Studio has no DoIP implementation", "no ISO-TP implementation",
  "Supported features: None") is true of the **product** but understates the
  library-level modules `lab/comm-doip.mjs` and `lab/comm-isotp.mjs`, which exist
  and are unit-tested. That file is outside this change's ownership, so the
  discrepancy is recorded here rather than edited.
- `docs/interoperability.md` lists these protocols under an *evaluation* scope with
  authorized adapters; it does not claim the shipped application speaks them.

## Known limitations

- `lab/comm-lin.mjs` is not named by any file under `tests/`. It is exercised only
  indirectly through transport/compatibility suites and tool scripts.
- `README.md`, `CHANGELOG.md`, `SUPPORT.md`, `docs/features.md` and
  `requirements/features.json` were not modified here. `docs/features.md` is
  generated by `tools/features.py` from `requirements/features.json`, so any feature
  wording in it must be corrected at that register, not in this document.
- No live bus, network, ECU or hardware access exists or is claimed. These modules
  are offline parsers and deterministic simulators.
