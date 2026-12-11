# ZARC Studio runtime bridge (Agent 02)

Host-side, Linux-only initial implementation. The bridge invokes selected existing ZARC providers rather than replacing their runtime logic. It never falls back to JavaScript. No GUI, renderer, or physical-device access is included. This is development evidence, not product acceptance or an approved runtime ICD.

## Reproduce locally, offline after provisioning

Provision Git, Python 3, Node 22, GCC/Clang, CMake 3.21+ and CTest. Obtain separate clean Studio and ZARC Git checkouts once. The initial reference upstream revision is 9800eea6666e158f48b291eda43d99078f0bb36e. Execute on Linux (or a Linux VM/WSL2 filesystem); the supervisor explicitly refuses other hosts. No commercial tools required.

From a committed, clean Studio checkout:

    export ZARC_SOURCE=/absolute/path/to/ZARC
    export ZARC_COMMIT=9800eea6666e158f48b291eda43d99078f0bb36e
    python3 -B runtime/bridge.py discover --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT"
    python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile native-service --output /tmp/zarc-native-service-new --timeout 120
    node --test tests/runtime-bridge.test.mjs

Use a fresh output directory outside both repositories for every run. The local host operator, not a renderer, selects the trusted checkout, tools, capture paths and output directory. No arbitrary commands, devices or network endpoints are accepted. The bridge is process supervision for trusted local tools, not a security sandbox.

## Profiles

| Profile | Origin | Scope |
|---|---|---|
| native-service | fresh-native-core-scenario | Compiles actual upstream guest_lifecycle.c and someip_service.c against the fixed Studio C fixture. Starts two logical nodes; expires a service, restarts a guest and restores service/session. Captures actual native JSON output. |
| native-core-scenario | fresh-native-core-scenario | Actual portable core.c linked with a fixed Studio harness. Batch request value 0..100; composition/start, codec/admission, repeat, event queue, fault and stop observations. |
| native-core | fresh-native-core-test | Three selected existing native C/C++ CTest cases; test results, not fabricated ECU values. |
| host-guest-pair | fresh-native-host-guest-scenario | Two actual host subprocesses using the upstream QemuGuest adapter; fixed message, independent restart and shutdown, observed retained value. No emulator claim. |
| host-guests | fresh-native-host-guest-test | Existing two-guest host process protocol tests; not QEMU execution. |
| host-vehicle | fresh-compiled-reference-fixture | Upstream fixed C vehicle fixture and independent frame comparison. |
| host-socket | fresh-compiled-reference-fixture | Existing C vehicle and verified host local socket delivery; no wire claim. |
| qemu-vectors | fresh-native-target-vector-test | Existing ARM/RV32 QEMU fixed vectors, requires provisioned tools and operator-pinned executable SHA-256 values (--arm and --riscv). |
| renode-capture | recorded-replay | Existing validated four-node UART capture, requires --capture, --pins (JSON role-to-SHA256 map selected independently), --variant baseline/revised. Producer authenticity is not verified. |

Renode native and Zephyr-QEMU batch launch are explicitly unavailable until detached subprocess containment is implemented and tested. Existing lockstep and interactive QEMU guest providers are inventoried, not admitted as interactive Studio controls. All initial profiles are fixed batch or recorded import; arbitrary step, stimuli, reset and physical-health capabilities are refused. Native-service fixed stimuli and their observed effects are retained; service discovery is not SOME/IP wire execution. The multi-process host guest campaign is distinct from the in-process logical node scenario.

The upstream provider-session facade, reference Studio, local exchange adapters, native runtime core and virtual-lab/Docker campaigns are reusable. PR #854 is model-only visualization and is deliberately untouched.

## Host contract and provenance

Import discoverRuntime and RuntimeSession from runtime/bridge.mjs in the trusted desktop host. discoverRuntime uses the existing core/contracts.mjs provider shape, with explicit unsupported reasons; health unknown means prerequisites were discovered, not verified execution. RuntimeSession is single-use, emits CONFIGURED -> RUNNING -> COMPLETED/FAILED/CANCELLED, offers subscribe/unsubscribe and cancellation requests, and returns a cloned observation snapshot. A cancellation request is not a terminal verdict. No renderer IPC surface has been changed; Agent 01 owns admission, grants and operation/resource routing.

Completed runs retain provider.json and session.json with revision, source/compiler/binary identities where exposed, result hash and actual observations. CTest profiles retain XML/log and artifact identities. The supervisor checks both clean checkout revisions before and after the campaign, bounds subprocess streams and execution duration, and terminates the supervised Linux process group. Detached descendants, disk quotas, arbitrary untrusted toolchains, OS-level sandboxing and physical health are outside its claims. Only verified terminal results are published; incomplete output is not successful evidence. All profiles retain acceptance NOT RUN.

## Verification

Run the Python unit tests directly with python3 -B tests/runtime_bridge_test.py. The Node test runs them and, when ZARC_SOURCE and ZARC_COMMIT are supplied, executes the real native service, host socket, two-guest host scenario, full guest regression and native core profiles. Without these variables the actual-provider tests explicitly skip. CI is separate from product acceptance. See evidence/native-service-source-subset.json for the initial local exact-blob native test; it is not a full checkout/session proof.

## Agent 01 coordination

New owned paths: runtime/bridge.py, runtime/bridge.mjs, runtime/fixtures/, runtime/evidence/, runtime/README.md, tests/runtime_bridge_test.py, tests/runtime-bridge.test.mjs, and dedicated runtime verification workflow. Existing contracts and UI are unchanged. Wire the host adapter to authorized operation/resource routing in a separate integration workstream; do not expose unbounded raw reports or host paths directly to the renderer. Module ownership and interface review are requested, not claimed approved.

## Consolidation

PR #20 configurable native core scenario is retained as native-core-scenario; PR #23 supplies the common runtime bridge, native service and guest execution. Prior execution evidence: https://github.com/zarc-labs/ZARC-Studio/actions/runs/48826350343 and https://github.com/zarc-labs/ZARC-Studio/actions/runs/48836622427. The unified host adapter checks retained provider/session evidence and the configurable scenario binary and UART-independent JSONL capture. QEMU vector CI provisions distribution packages and records selected executable hashes; offline operators supply independent pins. Detached firmware and lockstep launch remain refused. No product acceptance.
