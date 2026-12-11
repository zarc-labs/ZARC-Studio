# Agent 09 — ECU lifecycle diagnostics inspection candidate

This read-only library consumes the existing version-1 admitted host projection
from desktop/ipc.mjs for native-service and host-guest-pair. It has no IPC,
transport, command, credential, filesystem or device authority. Pass a report
only after the existing trusted host has admitted and verified it. The library
checks shapes and identity syntax, not the underlying artifact digest or
producer authenticity. It does not independently establish a native run.
It refuses other profiles, unknown fields, wrong provenance labels, reordered
frames, non-uint32 counters, counter regression and non-boolean flags.

## API

- inspectLifecycle(report): original ordered observations, changes between
  consecutive frames, most recent historical frame and evidence identifiers.
- compareLifecycle(left,right): aligned field differences for matching profile
  and origin; both evidence identities retained. Matching observations are
  not a claim of equivalent configurations, reuse eligibility or acceptance.

Use the existing host's authorized report resource; this module does not add
a new host operation or panel. It is not a DTC decoder, physical health monitor
or protocol conformance implementation. No reset, clearing, flashing, update,
calibration or security-access operation is provided. No device connection.

## Verification and handoff

Base observed: 636f98cb9009a34b2fbfb48a8710871503a0ca52.
Run: node --test tests/diagnostic-lifecycle.test.mjs
Local isolated Node 22.16.0: 4 passed, 0 failed, synthetic parser vectors only.
Full checkout/CI/native execution not established by this result. No task or
requirement status promoted. Product acceptance NOT RUN.

Candidate partial contributions: DIA-007, DIA-010, DIA-011, DIA-016, DIA-017,
DIA-018 and DIA-021. No completed task claim. Provider interface integration,
standard diagnostic definitions/interpretation, database/explorer, DTC and
freeze-frame support, ODX/PDX, virtual ECU model, diagnostic test authoring,
authorized update integration, audit retention, panel and real isolated
provider verification remain open. Coordinate host/UI wiring with Agent 01 and
reuse existing upstream engineering/simulation diagnostic modules. Keep
requirements registers, shared contracts and other agents' files unchanged.
