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
