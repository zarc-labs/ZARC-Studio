# Vendor guide

Scope: educational development candidate. This guide describes the existing declarative vendor interfaces in this repository. No executable vendor code, proprietary protocol decoder, transport acquisition or hardware connection is supported, and no partner or supplier claim is made.

## What vendors may supply

Studio admits two declarative artifact types from an authorized vendor:

1. A **signal/ECU-type definition package** — validated by `validatePackage` in `lab/domain.mjs`.
2. A **recorded data file** — frames of recorded signal values, imported by `importVendorCapture` in `lab/vendor.mjs` and `importVendorMeasurement` in `lab/measurement.mjs`.

Both are plain local JSON. There is no network transport, no reverse engineering, no raw bus decoding and no executable content.

## Definition package contract

A package has `apiVersion: 1`, a reverse-DNS `id`, a semantic `version`, empty `permissions` and `dependencies`, `capabilities` exactly `["signal-definitions"]`, a `signals` array (at most 128 uniquely identified signal definitions with `id`, `unit`, `schemaVersion`, `type: "number"`) and optional `protocol`, `license` and `ecuTypes` metadata. Unknown fields are rejected. Signal identities are never flattened into global IDs; extension ID, schema version and local ID are preserved.

Working example: `examples/lab-vendor.json` (fictional supplier `fictional.supplier` with one `wheelSpeed` signal and one ECU type). Full contract: [extensions](extensions.md) and [component contracts](component-contracts.md).

## Recorded data contract

A recording has `version: 1`, the exact `packageId` and `packageVersion` of an installed package, a `clockDomain`, and up to 10,000 monotonically timestamped frames. Each frame maps declared signal IDs to finite numeric values or `null` (unavailable). Unknown signal IDs are refused — no inferred decoding. Working example: `examples/lab-vendor-recording.json`.

## Installing and using packages

```sh
node cli/main.mjs package validate examples/lab-vendor.json
node cli/main.mjs package install <project.json> examples/lab-vendor.json
node cli/main.mjs package list <project.json>
node cli/main.mjs package discover examples/alpha.json examples/beta.json
```

Installation goes through the transactional project model (`Project.install` in `lab/domain.mjs`), so the package is validated before it changes any project snapshot. Discovery validates manifests only; it is not installation or publisher approval.

## Onboarding expectations

The [extensions](extensions.md) document records the vendor onboarding sequence: obtain interface rights and data processing scope, select schema and source adapters, create namespace, fixtures and compatibility tests, provide sample assets, validate offline, and document limitations, support and exit/export. Independent review confirms no core changes are required. Until an agreement exists, no partner claim is made.

## Limits vendors should know

- Declarative packages only; executable capabilities are not admitted.
- Signature verification, publisher trust, a commercial registry and version coexistence/migration adapters are not implemented.
- A breaking contract requires a new major API version and explicit migration ([extension SDK v1](extension-sdk-v1.md)).