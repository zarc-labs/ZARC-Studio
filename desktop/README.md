# Optional local engineering workspace

The trusted host prints the next-generation root application URL. The new shell directly consumes existing engineering modules, without embedding old frontend pages. Fixed native profiles remain separate from the editable synthetic project; the trusted host serves only the new frontend and reusable admitted resources.

## Product surface and the native candidate

The product is the browser workspace plus this trusted Node loopback host: `npm start` serves the workspace at `http://127.0.0.1:8760/` and `npm run start:workspace` starts the host that provides admitted runtime and local storage operations. `browser-node-loopback` is the selected stack in `architecture/platform-stack.json` and [ADR-002](../docs/adr/ADR-002-browser-node-loopback.md).

The Electron shell (`desktop/native-shell.mjs`, kept as `package.json` `main` with `mainStatus: candidate-only` and a `desktopCandidate` declaration) is a candidate surface, not the product. Electron is not installed and not an admitted dependency: `package.json`, `package-lock.json` and the CI install carry no electron entry, and Electron binary admission remains pending owner review ([platform stack](../docs/platform-stack.md)). `npm run start:desktop-candidate` therefore only resolves when an operator separately supplies a reviewed Electron executable on `PATH`; it has not been executed here and its native framework, installer and host matrix remain NOT_QUALIFIED. No claim of desktop product readiness or launchability from a clean clone is made.

From the root of a committed clean Studio checkout, with a separate clean ZARC checkout at the exact revision in `runtime/native-host-revision.txt` and an existing empty or dedicated output directory outside both repositories:

    npm ci --ignore-scripts
    export ZARC_COMMIT=$(cat runtime/native-host-revision.txt)
    npm run start:workspace -- --authorize-runtime --source /absolute/ZARC --commit "$ZARC_COMMIT" --output-root /absolute/evidence --profile native-service --profile native-core-scenario

Open the printed loopback workspace URL, select Simulation Studio and enter the printed operator token. The token is held in browser memory only; do not share it. The host binds IPv4 loopback, checks Host, Origin and token, serves only exact static paths and admits only configured fixed profiles. Do not expose it through a proxy or port forwarding. This is a trusted local development host, not a security sandbox or a multi-user server.

Run starts a new fixed batch or admitted recorded import. Stop requests cooperative cancellation; the terminal verdict comes from the actual adapter. Pause, Reset and Step are unavailable for these fixed profiles. Failed or unavailable native execution is never replaced with synthetic data. Results preserve source/studio revisions, original mode and origin, evidence digest and acceptance NOT RUN. Only admitted native frame schemas are projected; full raw evidence remains in the operator-selected directory. Exported summaries are not signed evidence packages. The synthetic and native project scopes are explicitly separate until an actual project-to-runtime mapping is admitted.

Verification:

    node --test tests/runtime-workspace.test.mjs tests/runtime-host-routing.test.mjs

The workspace HTTP and browser tests use explicitly identified adapter fixtures. Real native router execution is a separate pinned-source integration test. Optional browser test uses the existing Playwright verification dependency. No commercial service, physical vehicle network or external runtime request is needed.

The new runtime perspective projects admitted native-core-scenario queue delivery through the shared measurement and instrumentation modules, using only the actual carried logical timestamp. It disposes old instrumentation on profile, connection or operation changes. Untimed native service and guest profiles keep raw summary observations but explicitly refuse timestamped measurement export. The actual native workspace browser gate requires both the service scenario and timestamped native-core measurement scenario, including provenance and stale-panel checks.

## Provisioned native firmware profiles

After provisioning the exact upstream toolchain as documented in ../runtime/README.md, select only operator-trusted absolute paths and independently selected emulator digests. Set timeout to 1790 seconds for firmware builds. From the Studio root, read the same native host pin before launching:

    export ZARC_COMMIT=$(cat runtime/native-host-revision.txt)

    npm run start:workspace -- --authorize-runtime --source /absolute/ZARC --commit "$ZARC_COMMIT" --output-root /absolute/evidence --timeout 1790 --profile renode-native --firmware-workspace /absolute/zephyr-workspace --firmware-sdk /absolute/zephyr-sdk --renode-sha256 "$RENODE_SHA256"

    npm run start:workspace -- --authorize-runtime --source /absolute/ZARC --commit "$ZARC_COMMIT" --output-root /absolute/evidence --timeout 1790 --profile qemu-zephyr-native --firmware-workspace /absolute/zephyr-workspace --firmware-sdk /absolute/zephyr-sdk --qemu-binary /usr/bin/qemu-system-arm --qemu-sha256 "$ARM_SHA256" --qemu-board qemu_cortex_m3

Profiles are fixed batches. Actual firmware observations are projected into a bounded summary; host paths remain private. Firmware workspace tests require provisioned Linux containment and emulator prerequisites.

### Provisional native P01 observation

Use the `p01-native` profile with the operator-pinned project and a ZARC revision containing `p01_live.py`. The modern Runtime workspace follows bounded matched native application grants through the existing authenticated polling transport. Open the 3D view after the first grant; the slider follows the latest grant unless an earlier grant is selected. Provisional frames have no final campaign digest and are not exported as verified evidence. A failed, cancelled or interrupted connection is explicitly marked; final measurement/export remains gated on independently validated completion. This is not physical timing, vehicle motion, interactive control or native qualification.

### Editable native project session selection

A dedicated `--profile p01-native` or `--profile p01-sustained` host can explicitly enable `--allow-project-switch`. Connect with its token, edit the existing P01 project authoring fields in Project explorer (exact source revision and up to 32 short or 3600 sustained demand grants), then choose **Select for authorized native runtime**. The host generates a fixed-schema project rather than accepting browser paths or provider commands, retains immutable project bytes in its output directory, binds the digest to a new session generation and invalidates old subscriptions. Switching is refused during execution or cleanup; the next run independently re-admits the project upstream. Synthetic workspace storage remains separate; arbitrary topology edits remain unsupported.

### Sustained native runtime and recording

Configure a dedicated `--profile p01-sustained --timeout 10800` with the same `--p01-project` and `--p01-project-sha256` flags as the short profile. The project must have an explicit sustained demand schedule (up to 3600 grants); with `--allow-project-switch`, the authoring panel generates the sustained schema even for shorter schedules. The existing upstream recorder runs in the admitted PID/network namespace. The operation panel shows provisional complete-grant progress, not a seal or timing verdict. On success the summary includes recording/replay agreement, row count and retained file digests; complete recording.jsonl, replay.jsonl and campaign evidence stay in the operator-selected output directory. Long deadlines are restricted to a dedicated sustained profile. No 3600-grant execution or physical acceptance is claimed by this implementation.

For explicitly authorized local source tooling, add `--authorize-development` (and `--authorize-local-debug` only when intended). The [Source Workbench](../docs/source-workbench-candidate.md) uses actual pinned-source clangd semantic queries, compilation and a fixed native GDB breakpoint. A bounded rename preview may be explicitly applied to matching imported copies in memory, never to the pinned checkout. The token never becomes a path or command grant. Runtime and development execution are mutually excluded.

### Actual P01 browser and resource evidence gate

On an operator-provisioned Linux host with the exact current ZARC checkout, matching five-node firmware inventory, working existing namespace/TAP containment, local Babylon dependency and Playwright Chromium, supply a pinned 32-grant short project. Set `ZARC_NATIVE_P01=1`, `ZARC_SOURCE`, `ZARC_COMMIT`, `ZARC_P01_PROJECT`, `ZARC_P01_PROJECT_SHA256` and an existing external `ZARC_RUNTIME_EVIDENCE` directory. Run:

```sh
node --test --test-name-pattern='^actual P01 provisional grants through modern 3D viewport$' tests/runtime-workspace.test.mjs
```

The opt-in test requires genuine provisional observations before completion, advancing grants while the 3D renderer is open, exact final native population and retained screenshots. It records browser WebGL renderer identity; that string is not physical GPU qualification. Use `ZARC_GPU_HEADFUL=1` on an appropriate display host for headful evidence. Missing prerequisites or failed live observation cause failure rather than a synthetic fallback. Sustained reports from revisions providing host resource counters now include scoped Linux CPU/fault/RSS data in Studio's summary, explicitly not ECU or GPU resource evidence. No successful actual P01 browser run is claimed until the gate executes.

### Shared stored project handoff

The Architecture and Topology workbenches now use the same optional trusted workspace store as Project explorer. Create or select a project and save the workspace from Project explorer; in either editor enter the operator token and load the stored active project. Edits save explicitly using the exact loaded workspace SHA-256; a concurrent change is refused and requires reload. Other projects are preserved. Local template/import replacement detaches the binding. This is shared portable configuration storage, not a unified runtime, requirements, source or measurement lifecycle; those remain separately scoped.

The opt-in local debug authorization also exposes a bounded persistent GDB/MI session in Source Workbench: pinned portable-core harness, core.c breakpoints, stepping, continue, local variables and explicit close. This does not support arbitrary binaries, firmware attachment or physical hardware.

### Saved architecture build

With `--authorize-development`, `--workspace-directory` and the existing trusted `--output-root`, Architecture Workbench can read the stored active-project identity and start/cancel a bounded per-ECU host composition build. The current source must include the upstream distributed topology builder. Retained `project-build-*` directories include the exact project, topology, context and build report. The API accepts no compiler flags, target path or commands. One build is active at a time; the session retains at most 32 build requests and does not delete evidence. No physical deployment is supported.

### Runtime observation recovery

After a browser reload, reconnect using the current operator token and choose **Find retained operations / Reattach** in Runtime. The authorized host lists at most its existing 16 same-session operations, including terminal outcomes; a confirmed reattachment replaces that operation's previous observation subscriptions, without rerunning or cancelling the provider. Different project generations and unauthorized providers are refused. This works only while the same host process retains the operation; after host exit, retained artifact inspection remains separate. Credentials and operation state are not stored in browser persistence. Native 3D rendering also avoids redundant indication material writes, retains unchanged provisional prefixes, and suspends the render loop's scene work while the document is hidden. These are scoped efficiency changes, not GPU benchmarks.

The P01 browser gate retains renderer-reported graphics identity and actual viewport frame interval statistics. It requires WebGL2 and positive rendered frame count/FPS; software rendering is not promoted to hardware GPU qualification.

The saved project identity endpoint is available with workspace storage and a trusted source revision independently of development authorization. Local evidence panels associate an exact saved revision only on explicit operator confirmation; no runtime binding or acceptance is inferred.

#### Architecture-to-target emulation

An operator may configure saved-project builds with `--authorize-project-target-emulation --firmware-workspace <absolute path> --firmware-sdk <absolute path> --renode-sha256 <64 hex>` in addition to the authorized development, workspace and output-root arguments. The fixed profile validates Zephyr/SDK/Renode identities, requires existing PID/network namespace containment, compiles each selected ECU and executes it independently in Renode. The renderer cannot select commands, paths or flash hardware. The build summary reports `PER_ECU_RENODE` mode and `EMULATED_PASS_SCOPED` only after the actual retained native report validates. Target logs remain in the job directory. Cross-ECU communication, target synchronization and physical acceptance remain separate.

#### Retained build recovery after host restart

The saved-project build panel can inspect the operator's bounded `project-build-*` directories even in a new host session. It checks retained project, topology and report identities and refuses redirected paths. `REPORT_DIGEST_MATCHED` indicates that the retained report bytes, ECU identities and aggregate outcomes match. For reports declaring per-ECU artifacts, recovery also checks every declared artifact against its SHA-256 using the existing bounded file reader. `artifactVerification: MATCHED` and `artifactCount` describe that separate inspection; `NOT_AVAILABLE` explicitly identifies older report-only records. A missing, changed, oversized or inconsistent artifact requires review. The inspection is bounded to 64 MiB per artifact and 256 MiB across one history request; exhaustion cannot establish a full match. None of these states is a new execution, proof of cleanup or acceptance evidence. Incomplete jobs are `UNSEALED_OR_INTERRUPTED`, inconsistent jobs require review, and a different upstream revision remains separately identified. No automatic replay, resume, deletion or physical deployment occurs.

For upstream revisions supplying the producer-side `grant-host-timing.json`, Studio independently verifies its retained digest and ordered samples and surfaces the host observation window and one-hour window result. Older source revisions without that field remain usable without claiming wall-clock qualification. Boot and post-run cleanup time are excluded; neither a logical hour nor a host observation span establishes physical real-time guarantees.

The shared renderer now reports local advisory hardware hints, a reversible adaptive quality tier and bounded recent p50/p95/p99 visible-frame intervals. Automatic adaptation changes only presentation cost, never the underlying native observation population. Manual high/low modes remain stable; renderer identity and software-renderer hints are not GPU qualification.

### Provisional per-ECU build progress

The existing project build status panel shows revision- and topology-bound checkpoints from the native producer. The host checks mode, ordered ECU prefix and monotonic stage sequence. A final checkpoint digest is verified when supplied by the pinned producer. Checkpoints do not establish deployment, qualification, cleanup or authorization to resume; older producers without checkpoints remain supported.

Retained-build recovery also checks a supplied final checkpoint digest and compares its ordered ECU outcomes with the native report. A missing, changed or inconsistent checkpoint on a report that claims one requires review; it is not treated as an interrupted job or a valid completed report. Older reports without checkpoint claims retain their prior inspection scope.

### Saved-project build identity

The host classifies each start, status and cancellation response against the current saved workspace at observation time. `MATCHED_STORED_REVISION` compares all seven identity fields; `STALE_STORED_REVISION` preserves the old build without attributing it to a new project; `STORED_CONTEXT_UNAVAILABLE` or `INVALID_BUILD_CONTEXT` cannot establish a match. Older hosts lacking the field are shown as unconfirmed. This is a point-in-time comparison, not a transaction that prevents later workspace edits, nor an authorization to resume. Unsaved editor changes are excluded. The build remains cancellable by its original active job ID even if the stored revision changes.

### One-action saved configuration and build

The Architecture Workbench's **Save edits and build** uses the already authorized workspace and project-build endpoints. It checks the current project selection and build state, saves the captured configuration using optimistic workspace revision admission, and only then requests the native build for the re-read exact SHA-256 identity. A failed or uncertain stage is not retried automatically; a saved project may remain saved without a confirmed build. No new endpoint, command authority, native synchronization or deployment acceptance is implied.
