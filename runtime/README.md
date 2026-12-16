# ZARC Studio runtime bridge (Agent 02)

Host-side, Linux-only initial implementation. The bridge invokes selected existing ZARC providers rather than replacing their runtime logic. It never falls back to JavaScript. The bridge itself remains host-only; the optional authenticated desktop workspace presents admitted results. No physical-device access is included. This is development evidence, not product acceptance or an approved runtime ICD.

## Reproduce locally, offline after provisioning

Provision Git, Python 3, Node 22, GCC/Clang, CMake 3.21+ and CTest. Obtain separate clean Studio and ZARC Git checkouts once. Use the exact native host revision recorded in `native-host-revision.txt`. Execute on Linux (or a Linux VM/WSL2 filesystem); the supervisor explicitly refuses other hosts. No commercial tools required.

From a committed, clean Studio checkout:

    export ZARC_SOURCE=/absolute/path/to/ZARC
    export ZARC_COMMIT=$(cat runtime/native-host-revision.txt)
    python3 -B runtime/bridge.py discover --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT"
    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile native-service --output /tmp/zarc-native-service-new --timeout 120
    node --test tests/runtime-bridge.test.mjs

Use a fresh output directory outside both repositories for every run. The local host operator, not a renderer, selects the trusted checkout, tools, capture paths and output directory. No arbitrary commands, devices or network endpoints are accepted. The bridge is process supervision for trusted local tools, not a security sandbox.

## Profiles

| Profile | Origin | Scope |
|---|---|---|
| native-service | fresh-native-core-scenario | Compiles actual upstream guest_lifecycle.c and someip_service.c against the fixed Studio C fixture. Starts two logical nodes; expires a service, restarts a guest and restores service/session. Captures actual native JSON output. |
| native-core-scenario | fresh-native-core-scenario | Configurable batch request value 0..100; actual core.c lifecycle, codec, admission, repeated request and event queue, fault and stop. Preserves the merged PR #20 native core scenario contract and fixture. |
| native-core | fresh-native-core-test | Three selected existing native C/C++ CTest cases; test results, not fabricated ECU values. |
| host-guest-pair | fresh-native-host-guest-scenario | Two actual host subprocesses using the upstream QemuGuest adapter; fixed message, independent restart and shutdown, observed retained value. No emulator claim. |
| host-guests | fresh-native-host-guest-test | Existing two-guest host process protocol tests; not QEMU execution. |
| host-vehicle | fresh-compiled-reference-fixture | Upstream fixed C vehicle fixture and independent frame comparison. |
| host-socket | fresh-compiled-reference-fixture | Existing C vehicle and verified host local socket delivery; no wire claim. |
| qemu-vectors | fresh-native-target-vector-test | Existing ARM/RV32 QEMU fixed vectors, requires provisioned tools and operator-pinned executable SHA-256 values (--arm and --riscv). |
| renode-native | fresh-native-firmware-fixture | Upstream ProviderSession four-role native firmware, two matched UART runs; requires provisioned pinned SDK/workspace, Renode 1.17.1 and working namespace containment. |
| qemu-zephyr-native | fresh-native-firmware-fixture | Upstream ProviderSession Zephyr board batch, verified ELF and UART digests; requires provisioned pinned SDK/workspace, trusted emulator and working namespace containment. |
| runtime-qemu-grant | fresh-native-qemu-grant-campaign | Fixed actual ARM QEMU two-guest logical grant batch, independent restart and shutdown, with retained firmware, executable, logs and raw capture verification. Requires host-owned --grant-config. |
| runtime-lockstep | fresh-native-synchronized-campaign | Selected upstream Renode/SIL Kit/ARM and RV32 QEMU synchronized batch, with retained artifact verification. Requires host-owned --grant-config. Native execution verification remains outstanding for the integrated candidate. |
| p01-native | fresh native P01 campaign | Dedicated pinned fixed-topology project, provisional matched grants and independently verified completion. |
| p01-sustained | fresh native P01 sustained recording | Dedicated pinned sustained schedule, progress, retained recording and replay agreement. |
| renode-capture | recorded-replay | Existing validated four-node UART capture, requires --capture, --pins (JSON role-to-SHA256 map selected independently), --variant baseline/revised. Producer authenticity is not verified. |

Native firmware batch launch is admitted only after the actual bubblewrap PID and network namespace preflight succeeds. Detached upstream child groups are bounded by the PID namespace and die-with-parent; the firmware verification gate exercises cancellation and timeout against a deliberately detached test child. These profiles fail closed if namespace creation is unavailable. The network namespace prevents external network access; the local tools and source checkout remain trusted, and the filesystem is not a security sandbox. The fixed synchronized lockstep and ARM QEMU grant batches are available through the trusted runtime bridge, not as interactive Studio controls. All initial profiles are fixed batch or recorded import; arbitrary step, stimuli, reset and physical-health capabilities are refused. Native-service fixed stimuli and their observed effects are retained; native-core-scenario accepts a bounded batch request value, not live device authority; service discovery is not SOME/IP wire execution. The multi-process host guest campaign is distinct from the in-process logical node scenario.

## Declarative virtual target selection

`lab/virtual-hardware.mjs` also exposes a declarative selection layer for virtual board targets, processor profiles, memory configuration, operating-system configuration and per-board virtual ECU roles, plus a firmware deployment plan bound to one fixed bridge profile (`normalizeVirtualTarget`, `virtualFirmwareDeploymentPlan`, `VIRTUAL_BOARD_TARGETS`). The vocabulary mirrors the profiles and boards this bridge already admits, so selection reuses the upstream ZARC providers instead of competing with them; Studio never emulates, flashes or executes firmware in that layer and every execution field of a plan stays NOT RUN. The plan names the host-owned admission arguments (`trustedInputs`) that `runtime/bridge.mjs` requires for the selected profile. No emulator is installed in the contributing environment; board-level execution remains NOT RUN until the provisioned firmware campaigns above actually run.

The upstream provider-session facade, reference Studio, local exchange adapters, native runtime core and virtual-lab/Docker campaigns are reusable. PR #854 is model-only visualization and is deliberately untouched.

To execute two actual core request stimuli, run the native-core-scenario profile with --value 17 and --value 83, selecting distinct new output directories. Both the raw native JSONL and executable digest are retained and verified.

## Provisioned firmware and target execution

Use Ubuntu 24.04 for the tested native toolchain profile. Provision bubblewrap, the exact upstream Zephyr v4.2.0 commit (413b789deb391d3a37d06b463288a5fe765ee57e), SDK 0.17.2, west 1.4.0, Renode 1.17.1 and QEMU using the upstream setup scripts or the dedicated CI workflow. Provisioning may require internet once; native firmware execution itself uses a private network namespace. A host that disallows PID/network namespace creation cannot run these firmware profiles; no privileged fallback is attempted. For QEMU vectors provision clang, lld and ARM/RV32 QEMU.

Example with operator-selected executable digest pins, provisioned paths and a new output directory per run:

    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile renode-native --workspace /absolute/zephyr-workspace --sdk /absolute/zephyr-sdk --binary-sha256 "$RENODE_SHA256" --output /tmp/zarc-renode-new --timeout 1800

    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile qemu-zephyr-native --workspace /absolute/zephyr-workspace --sdk /absolute/zephyr-sdk --binary /usr/bin/qemu-system-arm --binary-sha256 "$ARM_SHA256" --board qemu_cortex_m3 --output /tmp/zarc-qemu-new --timeout 1800

    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile qemu-vectors --arm "$ARM_SHA256" --riscv "$RISCV_SHA256" --output /tmp/zarc-vectors-new --timeout 240

For the fixed grant profiles, see [native grant campaigns](grant-campaign.md) for the operator-selected configuration fields. For example, with a pre-provisioned toolchain and independently selected executable digests:

    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile runtime-qemu-grant --grant-config /absolute/arm-grant.json --output /tmp/zarc-arm-grant-new --timeout 1800

    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile runtime-lockstep --grant-config /absolute/lockstep.json --output /tmp/zarc-lockstep-new --timeout 1800

The native firmware adapter clones the selected source locally into a new output directory so cancelled QEMU worktrees never modify the caller's repository metadata. Retain the output for diagnosis; it may include a large isolated checkout/build directory. The report verifies native firmware and UART digests and retains selected tool identities; it does not attest all transitive toolchain files. Capture replay uses an independently selected role-to-SHA256 map. A replay is never relabeled as fresh execution.

## Host contract and provenance

Import discoverRuntime and RuntimeSession from runtime/bridge.mjs in the trusted desktop host. discoverRuntime uses the existing core/contracts.mjs provider shape, with explicit unsupported reasons; health unknown means prerequisites were discovered, not verified execution. The supervisor reads the provider-bridge protocol advertisement published by the pinned ZARC checkout at `interfaces/schemas/studio-bridge/provider-protocol.json` and reports it in the discovery payload as `provider_protocol` with the state `advertised`, `absent` or `invalid`. `runtime/bridge.mjs` is the single place that decides compatibility: an exact major match inside both declared ranges. A descriptor adopts only the version the provider stated; when nothing was advertised or the advertisement cannot be used, the descriptor version is `null`, the `protocol` block names the state and cause, and every runtime capability is withdrawn. The distinct causes (nothing published, unusable publication, unsupported version, missing local tools) are never merged, and no version is ever stamped onto a descriptor the bridge did not receive. RuntimeSession is single-use, emits CONFIGURED -> RUNNING -> COMPLETED/FAILED/TIMED_OUT/CANCELLED, offers subscribe/unsubscribe and cancellation requests, and returns a cloned observation snapshot. A cancellation request is not a terminal verdict. No renderer IPC surface has been changed; Agent 01 owns admission, grants and operation/resource routing.

The JavaScript bridge verifies the retained provider digest and compares session.json against the supervisor's completed response before publishing completion. ARM grant completion independently checks the raw three-frame observation record, guest lifecycle, firmware, upstream test binary, pair executable and both retained logs. Earlier ARM grant reports lacking the log inventory are not accepted by the strengthened verifier; regenerate the run rather than fabricate missing digests. The synchronized profile independently checks the native summary and exact retained artifact inventory. Completed runs retain provider.json and session.json with revision, source/compiler/binary identities where exposed, result hash and actual observations. CTest profiles retain XML/log and artifact identities. The supervisor checks both clean checkout revisions before and after the campaign, bounds subprocess streams and execution duration, and terminates the supervised Linux process group. For native firmware the PID namespace contains detached descendants; other profiles rely on the documented supervised process group. Disk quotas, arbitrary untrusted toolchains, filesystem sandboxing and physical health are outside its claims. Only verified terminal results are published; incomplete output is not successful evidence. All profiles retain acceptance NOT RUN.

## Verification

Run the Python unit tests directly with python3 -B tests/test_runtime_bridge.py. The Node test runs them and, when ZARC_SOURCE and ZARC_COMMIT are supplied, executes the real native service, host socket, two-guest host scenario, full guest regression and native core profiles. Without these variables the actual-provider tests explicitly skip. Set ZARC_TEST_NAMESPACE=1 to require the actual detached process cancellation/timeout tests. Separate CI jobs provision target tools and run QEMU vectors, actual Renode firmware with capture replay roundtrip, and Zephyr QEMU firmware. Artifacts retain session/provider JSON and selected native files. CI results, including failed provisioning and unexecuted profiles, must be consulted before asserting verified readiness. CI is separate from product acceptance. See evidence/native-service-source-subset.json for the initial local exact-blob native test; it is not a full checkout/session proof.

## Agent 01 coordination

New owned paths: runtime/bridge.py, runtime/bridge.mjs, runtime/fixtures/, runtime/evidence/, runtime/README.md, tests/test_runtime_bridge.py, tests/runtime-bridge.test.mjs, and dedicated runtime verification workflow. Existing contracts and UI are unchanged. Wire the host adapter to authorized operation/resource routing in a separate integration workstream; do not expose unbounded raw reports or host paths directly to the renderer. Module ownership and interface review are requested, not claimed approved. PR #20 was merged into main during this work. This branch is reconciled with main, retains its native-core-scenario profile, fixture, record shape, stimulus capability and timeout state, and extends the common adapter rather than creating a duplicate provider.

## Authorized host routing

The trusted host composition module `desktop/ipc.mjs` admits fixed operator-configured profiles and checks the active project session and authorization before launch, polling, cancellation or evidence access. Firmware tool paths and digests are host-only options; renderer requests cannot choose them. The router projects closed, bounded actual native-service, core, guest-pair, Renode UART, Zephyr QEMU and QEMU vector observations. Renode replay remains recorded origin. Raw artifacts and paths stay host-side. The router is not a GUI, authenticated transport, or OS sandbox; caller authentication must be enforced by the host transport. Interactive controls remain explicitly unavailable. Runtime CI exercises actual firmware routing after provisioned firmware verification; the separate host-router workflow exercises the native service route.

## Modern P01 integration

See [desktop workspace setup](../desktop/README.md) for short and sustained profiles, explicit project switching, provisional observations and final evidence. See [upstream fixed-project compilation](https://github.com/zarc-labs/ZARC/blob/main/simulation/virtual-lab/native-project-execution.md). The historical examples above refer to their original reference revision; select a clean revision containing the newer P01 entry points for the new profiles.
