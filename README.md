# ZARC Studio | Visual vehicle engineering and simulation

![ZARC Studio — visual digital twin for vehicle engineering](public-site/zarc-studio-hero.webp)

*Concept artwork illustrating the visual digital twin vision; not a product screenshot or acceptance claim.*

Status: the next-generation vehicle-centric root frontend is a development candidate. Existing engineering services are reused directly. Previous frontend application code has been retired from the current tree. Git history, tags and historical evidence remain available; old frontend evidence is not current product verification. No approved baseline or ZARC conformance claim.

Studio is a vendor-neutral, local-first visual engineering environment for authorized synthetic, recorded and read-only live vehicle information. Product scope is controlled by [register](requirements/register.json) and [authority](requirements/authority.json). Upstream ZARC remains separate. No formal freeze or license change is implied.

## Explore ZARC Studio

ZARC Studio is a development candidate for software-defined vehicle (SDV) engineering, virtual vehicle exploration, vehicle signals, electrical/electronic (E/E) architecture visualization and reproducible software verification. The local synthetic demonstration and virtual lab provide a starting point for students, embedded software developers and automotive engineers. The [feature-status snapshot](docs/feature-status.md) describes the prototype; its aggregate count is historical. For current requirement and evidence status, use the [generated requirements register](docs/requirements.md). For task progress, use the [generated task dashboard](docs/studio-progress.md).

The upstream [ZARC project](https://github.com/zarc-labs/ZARC) provides automotive engineering requirements, architecture and candidate runtime software. See the [ZARC engineering portal](https://zarc-labs.github.io/ZARC/) and [ZARC Labs organization](https://github.com/zarc-labs). Studio is a separate product with its own scope and approval state.

## Start here
- [Official public information site](https://zarc-labs.github.io/ZARC-Studio/) (static project information, not the running workspace)
- [Vision and scope](docs/vision.md)
- [Generated requirements](docs/requirements.md)
- [System architecture](docs/architecture.md) and [technology decisions](docs/decisions.md)
- [Extension SDK](docs/extensions.md), [signal and timing contracts](docs/signals.md), [virtual vehicle](docs/simulation.md)
- [UX](docs/experience.md), [trust and privacy](docs/trust.md), [verification](docs/verification.md)
- [Roadmap](docs/roadmap.md), [governance](docs/governance.md), [operations](docs/operations.md), [interoperability](docs/interoperability.md), [risk register](docs/risks.md)
- [Master implementation TODO](ZARC_STUDIO_MASTER_TODO.md) and [task progress](docs/studio-progress.md), both generated from [the task register](requirements/tasks.json)
- [Competitive benchmark](docs/competitive-benchmark.md): sourced partial competitor review and unmeasured product targets
- [Paired engineering closure and verification snapshots](docs/governance/engineering-closure-status.md): dated audit findings, exact revision basis and unresolved gates
- [Historical foundation manifest](manifest.json): unsigned 0.1.0-draft snapshot; paths and hashes apply only to its recorded source commit, not the current release. `tools/manifest_pins.py` compares each pin with the committed tree at that commit and refuses a record that measures itself against a different baseline.
- [Audit metadata reconciliation](docs/governance/audit-metadata-reconciliation.md): exact-byte applicability basis and historical manifest scope.
- [Historical repository audit](docs/repository-audit.md): revision-pinned Phase 1 snapshot, not current project status
- [Upstream baseline](docs/upstream-baseline.md): recorded digests, integrity checks and approval state of the ZARC 5.0.0 registers
- [Studio features](docs/features.md): feature identifiers, requirement mappings and the requirement-to-feature-to-test matrix; [change control](docs/change-control.md) covers baseline and feature changes

## Run the new ZARC Studio
Requires Node.js 22+ and Python 3.10+. `npm ci --ignore-scripts` installs the single admitted dependency (Babylon.js 7.54.3, Apache-2.0; see [dependency licences](docs/licences.md)) and is **required before `npm start`**: the browser loads its 3D engine at runtime from `node_modules/babylonjs/babylon.js`, which Git does not track. Skipping it leaves a clean clone without a 3D engine — the vehicle workspace then states that the admitted engine is missing and names this install step instead of rendering a quiet fallback. `node tools/graphics-dependency.mjs --check` binds that runtime path to the declared dependency and to the commands below; CI runs it as the `graphics_runtime_path` and `documented_start_path` gates and before every browser check. Then `npm test`, `node tools/licence.mjs --check`, `python tools/verify.py`, `python tools/tasks.py`, `python tools/baseline.py` and `python tools/features.py`. Start with `npm start` and open `http://127.0.0.1:8760/` for the new ZARC Studio. The trusted local host additionally provides admitted runtime and native storage operations. Only serve synthetic files; never use this development server for private data or network exposure.

The product surfaces are the browser workspace started by `npm start` (loopback `http://127.0.0.1:8760/`) and the trusted Node loopback host started by `npm run start:workspace`. The native Electron shell is candidate-only: `package.json` keeps `main` at `desktop/native-shell.mjs` and declares it as `mainStatus: candidate-only` in its `desktopCandidate` block, and `npm run start:desktop-candidate` requires an operator-supplied Electron executable. Electron is not an admitted dependency — `package.json` and `package-lock.json` carry no electron entry and Electron binary admission is pending owner review, so the candidate cannot start from a clean clone and is not qualified ([platform stack](docs/platform-stack.md), [ADR-002](docs/adr/ADR-002-browser-node-loopback.md)). `tests/package-entrypoint-declaration.test.mjs` refuses a manifest that advertises an entry the admitted dependencies cannot run. See [desktop setup](desktop/README.md).

The new root application implements ten integrated engineering perspectives with shared project/ECU selection, authored fictional vehicle geometry, bounded local glTF/GLB import, synthetic simulation, recording and replay inspection, native host operations, project storage and builds, requirements and verification. It is not physical telemetry, a validated simulator or a production plugin sandbox. See [implementation scope and remaining gaps](docs/next-generation-implementation-increment-01.md). See [verification](docs/verification.md) and [feature status](docs/feature-status.md); browser checks are internal smoke evidence, not independent qualification. No executable vendor code or hardware connection is supported.


Run `node tools/reference-performance.mjs` from a clean tracked checkout to measure the fixed synthetic reference workload on each of the five architecture templates. Foundation retains the host metrics, raw step intervals and deterministic output digests as a scoped artifact. See [performance verification](docs/verification.md#reference-host-performance-campaign); this is not native, GPU or physical qualification.

For the Linux Foundation verification of a new-directory installation from a seeded npm cache, see [offline dependency installation](docs/operations.md#reproduce-dependency-installation-offline-linux-candidate). This is separate from offline browser operation and does not qualify native or browser-tool installation.

## Run genuine ZARC software without hardware

The [native runtime bridge](runtime/README.md) is a separate host-side Linux candidate. It invokes revision-pinned upstream ZARC code, not the browser's synthetic vehicle model. It does not expose a production hardware connection or interactive native control through the lab page.

Use separate clean Git checkouts of Studio and ZARC, Node.js 22, Python 3, GCC/Clang, CMake 3.21+ and CTest. On Ubuntu 24.04, from the committed Studio checkout:

```sh
export ZARC_SOURCE=/absolute/path/to/ZARC
export ZARC_COMMIT=$(cat runtime/native-host-revision.txt)
python3 -B runtime/bridge.py discover --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT"
python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile native-service --output /tmp/zarc-native-service-new --timeout 120
node --test tests/runtime-bridge.test.mjs
```

Check out the specified ZARC revision before running these commands. Choose a new output directory outside both repositories on every execution. The native-service profile exercises actual upstream guest lifecycle and service APIs using a fixed C fixture; the output retains revision and provider evidence. The test suite explicitly skips actual-provider tests if the source and revision variables are absent.

Additional profiles cover native core tests, host guest processes, vehicle and socket reference fixtures, QEMU target vectors, Renode and Zephyr-QEMU firmware batches and recorded Renode captures. See the [runtime setup and profile guide](runtime/README.md) for additional toolchain pins, namespace prerequisites, evidence boundaries and commands. Recorded capture import is not fresh execution; reference fixtures are not physical measurements. All profiles retain product acceptance as NOT RUN. Consult the current [runtime CI results](https://github.com/zarc-labs/ZARC-Studio/actions) for the exact revision and actual test outcomes.

[Feature status](docs/feature-status.md) · [Internal verification evidence](evidence/README.md) · [Trace register](requirements/trace.json)

The trusted local [desktop workspace](desktop/README.md) includes provisional P01 native grant visualization and completed retained-evidence measurement. Static hosting does not run native tools. For the supported native build CLI see [ZARC native project execution](https://github.com/zarc-labs/ZARC/blob/main/simulation/virtual-lab/native-project-execution.md).

For a dedicated switch-enabled P01 host, the existing Project explorer can select an edited short or sustained native project without restarting the host; see [native project session selection](desktop/README.md). Static pages remain offline authoring only.

The dedicated local `p01-sustained` profile connects the existing native acquisition, progress and sealed recording/replay path to the modern workspace. See [runtime setup and evidence boundaries](desktop/README.md).

The optional trusted [Source Workbench](docs/source-workbench-candidate.md) integrates bounded actual clangd symbol queries, native portable-runtime compilation and opt-in interactive local GDB debugging of a fixed portable-core harness. Static hosting remains offline.

Pinned portable-runtime source tooling also supports clangd completion, definition and hover against exact imported source bytes. See [Source Workbench](docs/source-workbench-candidate.md).

The architecture workbench now exports revision-bound portable logical topologies for upstream native core composition builds across the five declared architecture families. See [native project execution](https://github.com/zarc-labs/ZARC/blob/main/simulation/virtual-lab/native-project-execution.md).

Architecture and Topology workbenches can explicitly load/save the active shared local workspace project using revision-checked storage; see [desktop setup](desktop/README.md).

The shared architecture workbench now supports explicit saved-project build requests against a revision-pinned per-ECU native host composition builder. See [architecture workbench](docs/agent05-architecture-workbench.md) and [desktop setup](desktop/README.md) for scope and retained evidence.

The local Runtime perspective can explicitly reattach to an existing same-session host operation after browser reload; no native run is silently restarted. See [desktop setup](desktop/README.md).

Requirements, measurement, source-development and runtime views support explicit digest-bound saved-project evidence associations. See [project storage](docs/project-storage.md); associations are not proof of source authenticity or acceptance.

Reopening a project restores validated configurations, not session work: notes, local source text, recordings, captures, drafts and layout are deliberately outside the persisted scope, and Studio names whatever is at risk in a visible footer warning plus the close, replace and install prompts. Optional browser recovery and the scratch checkpoint are opt-in and configuration-limited. See [session state and restart](docs/project-storage.md#session-state-and-restart).

Saved architecture projects now support an optional operator-authorized per-ECU Renode target-emulation mode and read-only retained build history inspection after a host restart. See [desktop setup](desktop/README.md). These are scoped engineering candidates; general distributed communication, physical deployment and full qualification remain outstanding.

The [approved paired engineering work-package scope](docs/governance/engineering-work-packages.md) records the ten user-approved implementation targets; it is not acceptance evidence.

See the [revision-bound engineering closure status](docs/governance/engineering-closure-status.md) for the latest recorded integration review and outstanding qualification. The [criterion/evidence provenance candidate](docs/criterion-evidence-provenance.md) defines a proposed stronger record identity; it does not migrate or approve existing evidence.

### Offline recipient delivery preview

Inspect an explicitly selected synthetic ZARC delivery using the locally pinned contract package:

```sh
node cli/main.mjs delivery preview delivery.json "$FILE_SHA256" "$SOURCE_SHA256"
```

Supply the expected SHA-256 of the **raw delivery file bytes** and the expected source-manifest SHA-256 separately from a trusted process. The raw file hash is not the canonical-object digest in ZARC's local pin file. The command refuses malformed UTF-8/JSON, duplicate member names, oversized inputs, incorrect pins and structural schema failures. It prints a bounded read-only JSON summary without changing the source file, contacting a network service or granting any runtime or write authority.

This is a synthetic structural preview, not recipient admission or semantic verification. Use the existing ZARC standalone recipient verifier and selected profile to check canonical digests and declared comparison semantics. Source authenticity, organizational authorization, independent review and acceptance remain unverified. The paired CI workflow generates real synthetic producer outputs at its pinned ZARC revision; its locally derived hashes are loopback evidence only.

## Licensing

Eligible first-party ZARC Studio material is governed by [Apache License 2.0](LICENSE). Existing third-party code, assets, dependencies and applicable notices retain their original terms; see [dependency licences](docs/licences.md). This policy does not confer rights to material that ZARC Labs is not authorized to license or change published evidence and releases.
