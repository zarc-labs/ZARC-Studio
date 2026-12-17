# Integration guide

Scope: educational development candidate. This guide explains how the Studio workstreams integrate into one repository: contract order, registration, preflight and interface admission. The coordination record itself is the [integration register](integration-register.md); this guide is the reading path, not a second authority.

## Integration order

Integrate in dependency order, never composition-first:

1. Versioned contracts (`core/contracts.mjs`, `contracts/`) first.
2. Source-specific adapters and domain modules (`lab/`, `core/`) next.
3. Current-main composition (`studio/`, `cli/`, `desktop/`) last.

The authoritative implementation of the execution contract is `core/contracts.mjs`; `examples/execution-contract-v1.json` is a test-only fixture. Keep execution contract v1 separate from IPC v1 and domain payload schemas; new incompatible fields require a versioned change and coordinated consumer tests.

## Ownership and dependency map

`docs/integration-register.md` records observed module ownership per workstream (architecture, runtime, simulation, measurement, measurement CLI, domain/rendering/project) with each workstream's integration dependency. Entries are candidate implementation until exact integrated-head gates pass and applicable owner review is recorded. Confirm owner assignment before modifying another workstream's modules; preserve existing owner changes.

## Preflight

Run the local integration preflight before proposing an integration:

```sh
python tools/integration_preflight.py
python tools/verify.py
npm test
```

The preflight projects recorded repository state; a green preflight is not an integration approval.

## Interface admission

Candidate interfaces (CAN/CAN FD, LIN, FlexRay, Automotive Ethernet, SOME/IP, DDS, MQTT and proprietary transports) and formats (DBC, ARXML, FIBEX, LDF, MDF, BLF, ASC, CSV and others) are evaluated per the admission checklist in [interoperability](interoperability.md): licensing, interface scope, exact version, semantics, test vectors, known gaps, performance, data rights, trust boundary, migration and independent peer. Reject unsupported features explicitly. The vendored package under `contracts/zarc-interfaces/` is pinned to `contracts/integrity.json`, not to moving upstream main.

## Extension and plugin integration

Extensions are declarative data, never executable code: see the [extension SDK v1](extension-sdk-v1.md) contract and the [extensions](extensions.md) lifecycle. Discover and validate manifests locally:

```sh
node cli/main.mjs package discover examples/alpha.json examples/beta.json
```

Plugin admission is fail-closed and trust-gated (`lab/w3-plugin-host.mjs`); no plugin code is loaded or executed.

## Boundaries

- Never replace unavailable native execution with synthetic data; synthetic provenance is always explicit.
- Do not assign new host privileges through a fixture or provider descriptor.
- This guide documents the recorded integration path only; it claims no completed integration approval.