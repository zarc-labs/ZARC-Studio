# SDV workload placement and delivery

The host-only placement controller extends the existing local deployment
coordinator, supervisor, and durable journal in
`services/service-orchestration.mjs`. It selects among operator-provisioned
targets using declared target kind, capabilities, CPU units and MiB. Selection
is deterministic by target ID. Replacing an active workload reuses its target
and accounts for the previous allocation. The coordinator stops the previous
process before starting the candidate and restores it if health checks fail.
This is a local test deployment mechanism and can have downtime.

## Host provisioning

Use `createProvisionedSdvTarget` with a `LabSupervisor`, a private journal
directory, version-to-profile mappings, artifact registry, and a host-owned
observation function. Each registry entry contains `name`, `version`, absolute
`path`, SHA-256 `sha256`, positive integer `cpu`, `memoryMiB`, and
`requires` capability IDs. The operator binds each profile to its exact
artifact and ensures files, executables and journal directories are protected
against modification. The probe must identify the running process and return
`{healthy, version, sha256}` from actual observations. It receives an abort
signal and must honor cancellation. The coordinator verifies the bounded
artifact bytes and the probe's identity before committing. A digest establishes
byte identity, and does not establish signer authorization.

Call each target's `coordinator.recover()` before admitting requests. Recovery
requires the operator to fence orphan processes from earlier host instances.
Use one placement controller as the exclusive owner of its coordinators and
journals. The controller serializes requests within that instance. Separate
controllers and direct coordinator calls are outside that serialization.
Use separate supervisors and directories for separate targets.

Construct `SdvPlacementController` with the provisioned targets and an
`authorize({principal, action, name})` policy. Host callers supply an already
authenticated principal. The control-plane server derives it from a configured
bearer credential. Supply TLS key and certificate for network use. HTTP is
available only with explicit `allowLoopbackHttp` on 127.0.0.1. Store credentials
outside source control and use appropriate certificate and credential rotation.

## Control plane

| Method | Route | Request |
| --- | --- | --- |
| POST | /v1/placement/plan | `{name, version, kind}` |
| POST | /v1/placement/deploy | `{requestId, name, version, kind}` |
| POST | /v1/placement/rollback | `{requestId, name, version, kind}` |
| GET | /v1/placement/status | None |

Use a unique request ID for each operation. Repeat IDs return the coordinator's
recorded outcome for the same workload and version. Rollback requires a
previously deployed version on the selected target and separate authorization.
The host rejects unknown fields, oversized requests and unprovisioned versions.
No executable paths, commands or credentials are accepted in request bodies.
The status response contains desired versions, process states and bounded
placement events. The coordinator's journal retains deployment outcomes.

## Verification and limits

Run `node --test tests/sdv-placement.test.mjs`. The tests use real supervised
local processes, child-reported artifact hashes and PID checks, plus an opt-in
loopback HTTP control plane. They cover successful deployment, retry,
authorized rollback, failed health recovery, tampering and authorization
refusals. The plan operation provides an offline placement preview.

The test targets are local host processes. This adapter does not provision a
cloud account, deploy to a physical ECU, provide distributed consensus or
implement Ankaios. Connect an authorized cloud client to the TLS endpoint for
an external deployment environment. Target-specific adapters and independent
native execution evidence are required before claiming those integrations.
Placement events are in memory and bounded. Durable coordinator journals
provide deployment outcomes, not a durable copy of every placement event.
