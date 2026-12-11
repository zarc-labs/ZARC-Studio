# Runtime bridge — candidate

Dedicated, offline Python CLI sidecar for Studio. No browser, renderer, real
vehicle access, arbitrary command execution, or synthetic fallback. Trusted
local operator selects the checkout and tool paths. This is not a sandbox or
an authenticated service; do not expose the CLI to untrusted clients.

## Run (Linux/WSL, Python 3.11+, Git, C11 compiler)

Use a clean checkout of zarc-labs/ZARC at
`9800eea6666e158f48b291eda43d99078f0bb36e`. Provision tools separately.
No network needed after checkout and tool provisioning.

    python runtime/bridge.py --source ../ZARC discover
    python runtime/bridge.py --source ../ZARC run native-core --value 73 --output /tmp/zarc-native-73
    python runtime/bridge.py --source ../ZARC run reference-socket --timeout 180 --output /tmp/zarc-reference
    ZARC_SOURCE="$(realpath ../ZARC)" python -m unittest discover -s runtime -p 'test_*.py' -v

The headless Studio JavaScript host-tooling adapter is exported from
`tools/runtime-bridge.mjs`: discoverRuntime and launchRuntime use the existing
createProvider contract, preserve authorization as not-requested, launch a fixed
Python entry point, and verify the retained result and native binary/capture
digests. Renode and Zephyr QEMU remain unavailable in this adapter until cleanup
and actual execution are verified. No renderer or IPC exposure is added.

For the three QEMU fixed-vector reference targets, the CLI additionally accepts
`reference-qemu --config /absolute/config.json`, with exactly one key
`emulator_sha256` mapping arm-m3, arm-m4 and riscv32 to the independently
selected emulator SHA-256 digests. This is target fixture execution, not
production firmware or interactive control.

Every output directory must be new and outside the source checkout. A successful
session.json is a bounded, revision-identified observation envelope; failures
have no verified observations. The native-core scenario compiles the actual
upstream core.c and calls its lifecycle, request codec/admission and event
queue. The input is a fixed batch value 0..100; two logical services are not
two virtual ECU processes. Health denotes completion of this session, not
physical health. No live stepping, live fault injection or hardware control.

The reference-host and reference-socket modes reuse upstream compiled C fixture
campaigns and their validated 24 frames / 21 logical roles. They are NOT
production ECU firmware. Socket transcript is logical local datagram delivery.

Renode and QEMU use upstream ProviderSession batch entry points. Supply a
trusted local JSON config file with --config and a provisioned toolchain:
Renode keys zephyr_workspace and variant (baseline/revised); QEMU keys
zephyr_workspace, sdk, binary and optional board. No emulator tool installation
or automatic network access. Emulator modes are integration candidates until
run against actual provisioned tools. No interactive control advertised.
Upstream subprocesses that create independent process groups may survive an
outer timeout; full descendant cancellation for these modes is unverified.
Do not use as an unattended execution service. Inspect and clean remaining
provider processes/worktrees after interrupted emulator builds.

## Boundaries

The CLI emits a separate versioned JSON envelope. Agent 01 must admit the
bridge and its operations into the Studio host authority/IPC architecture
before GUI consumption. No existing contracts, architecture publications,
requirements, GUI, synthetic engine or renderer changed. Product acceptance
NOT RUN, no conformance or physical timing claims. Git HEAD and clean status
are checked before/after execution; local trusted tools are not attested.
