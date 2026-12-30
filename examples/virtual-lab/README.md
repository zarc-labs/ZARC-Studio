# Local virtual ECU process supervisor

Import `LabSupervisor` from `supervisor.mjs` in a trusted local Node host.
Supply an array of profiles with id, command, args and optional dependsOn
and cwd. Commands execute directly without a shell. Only use profiles
provided by a trusted operator. This module is not a remote execution API.

Start dependencies before their consumers using `await lab.start(id)`.
Subscribe to `event` for lifecycle and stdout/stderr events, and use
`lab.snapshot()` for process status. `await lab.stop(id)` stops dependants
first. `await lab.close()` stops all running processes. Set maxRunning and
stopTimeoutMs in the constructor options to bound concurrency and shutdown.

Run the local tests with

```sh
node --test examples/virtual-lab/supervisor.test.mjs
```

RUNNING means the OS spawned the process, not that an ECU is healthy.
This example does not provision emulator images, configure virtual buses,
expose Studio controls or implement a security boundary. Native profiles
require separately installed tools and platform-specific adapters.

## Local deployment coordination

`LocalDeploymentCoordinator` in `supervisor.mjs` accepts an existing
`LabSupervisor`, a private state directory, an operator-provisioned map of
workload versions to profile IDs, and a health callback. Call `recover()`
before `deploy({requestId, name, version})`. Requests are idempotent and
conflicting reuse is refused. A failed health check restores the previous
version when possible. The callback receives an abort signal on timeout.

This example controls local child processes. Profile commands and the health
callback must come from trusted operator configuration. The coordinator itself does not authenticate callers, download artifacts or
provision vehicles. The optional control adapter below authenticates requests. The state directory must be protected from other
writers. After a crash, terminate orphaned child processes and remove a stale
`.coordinator-lock` only after confirming the old coordinator has stopped.
Recovery reconstructs the last committed active versions. Filesystem
power-loss durability depends on the host filesystem.

## Deployment control adapter

`serveDeploymentControl` exposes the coordinator through an opt-in HTTPS
listener. Supply a TLS key and certificate, an explicit host and port, and
principals with high-entropy tokens and viewer, operator or admin roles.
Keep credentials outside the repository. The default listener is loopback.
Plain HTTP is available only for explicitly enabled loopback tests.

Authenticated routes are `GET /v1/status`, `POST /v1/deploy` and
`POST /v1/recover`. Deployment accepts only requestId, name and version.
The operator or admin role may deploy provisioned versions. Recovery requires
an admin. Configure TLS trust, network access and token rotation in the
hosting environment. The optional audit callback receives identity and result
metadata without the bearer token. This adapter does not provision cloud
infrastructure or attest the target hardware.

## Local zone recovery

`ZoneRecoveryController` monitors supervisor-owned zone profiles using a
caller-supplied health probe. Call `poll()` for a single cycle or
`monitor(intervalMs)` for periodic checks. The controller stops the
previous process before starting a replacement, and stops retrying after
the configured attempt limit. Call `close()` to stop monitoring and
owned zone processes. Use separate profiles from deployment coordination.

This is process-level fencing in a trusted local lab. Hardware fencing,
state transfer, distributed leases and native ECU failover require
platform-specific integration.
