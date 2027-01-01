# Status and claims

This page collects, verbatim, the status, qualification and claim-limiting
prose of this repository's front page so the README can stay a concise
entry point without weakening or dropping any disclaimer. Every block below
is preserved exactly as it was written for the README; nothing here is a
release, a qualification or an owner acceptance unless a block says so.

## Product status

*Concept artwork illustrating the visual digital twin vision; not a product screenshot or acceptance claim.*

Status: ZARC Studio 7.0.0 is the product declaration of the frozen engineering baseline recorded in this repository. It supersedes the 3.0.0, 3.0.1, 4.0.0, 6.0.0 and 6.0.1 declarations recorded on 2026-12-22, 2026-12-23, 2026-12-29, 2026-12-31 and 2027-01-01: all six name the same baseline, 7.0.0 adds no runtime dependency and no qualification, and it aligns the product identity with the frozen OAIF 7.0.0 interface baseline. The authority moved from 6.0.1 to 7.0.0 on 2027-01-01 under the owner decision transcribed on that commit ("Yes, I am the owner and approve this version-only change"). Its version is declared in exactly one place — the top-level `version` field of `package.json` — and every other site either derives from it (`package-lock.json`, `sdk/sdk-manifest.json`, `docs/software-bill-of-materials.json`) or is validated against it by `tests/product-version-authority.test.mjs`. Publication state of the 7.0.0 declaration: not tagged and not published, and no ref or GitHub Release names 7.0.0. Correction dated 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): this sentence previously read "`git tag --list 'v*'` answers v1.0.0, v6.0.0 and v6.0.1", which is a measurement of this local clone and no longer describes the remote. Re-measured on 2027-01-01: `git tag --list 'v*'` still answers v1.0.0, v6.0.0 and v6.0.1 here, while `gh api repos/zarc-labs/ZARC-Studio/tags` and `gh release list -R zarc-labs/ZARC-Studio` answer exactly one release tag and one GitHub Release, v6.0.1, because an owner-authorized stale sweep on 2027-01-01 deleted the v1.0.0 tag ref, its Release and all eight of its assets, together with the v6.0.0 tag ref and the archive tags. Those earlier publications are not denied — `evidence/release-publication-register-2026-12-24.json` records them with their re-measurement commands and carries the dated 2027-01-01 correction, and it is the authority for publication facts rather than this sentence. The superseded 6.0.1 declaration is a different case and remains a published fact: the tag `v6.0.1` and a GitHub Release naming it were both created on 2026-12-31 under the owner decision of that date, at the tip whose Consolidated main verification push run 52893921838 concluded green at that exact commit, and both are recorded with their tag object, target commit, Release id and re-measurement commands in `evidence/release-publication-register-2026-12-24.json`, which is the authority for publication facts rather than this sentence. `v6.0.0` likewise remains an annotated tag without a Release, created on 2026-12-29 under the owner directive of 2026-12-27 (it names a superseded declaration, not the current authority). Tagging and publication are separate, owner-gated steps. The next-generation vehicle-centric root frontend is the released surface and remains unreviewed independently (independent review NOT RUN). Existing engineering services are reused directly. Previous frontend application code has been retired from the current tree. Git history, tags and historical evidence remain available; old frontend evidence is not current product verification. No ZARC conformance, certification or hardware/target qualification claim is made by this release.

Studio is a vendor-neutral, local-first visual engineering environment for authorized synthetic and recorded vehicle information. A live session in this repository is a locally generated real-time simulation over the same `simulated`/`recorded` frame surface that [the lab domain model](../lab/domain.mjs) admits; no live vehicle telemetry source is admitted by the frame validator. Product scope is controlled by [register](../requirements/register.json) and [authority](../requirements/authority.json). Upstream ZARC remains separate. This release freezes the engineering baseline it releases; no license change is implied.

## Explore ZARC Studio

ZARC Studio 7.0.0 is the declared version of this software-defined vehicle (SDV) surface for virtual vehicle exploration, vehicle signals, electrical/electronic (E/E) architecture visualization and reproducible software verification; it is not a qualified or certified product, and this declaration is a release candidate rather than a published release. The local synthetic demonstration and virtual lab provide a starting point for students, embedded software developers and automotive engineers. The [feature-status snapshot](feature-status.md) describes the prototype; its aggregate count is historical. For current requirement and evidence status, use the [generated requirements register](requirements.md). For task progress, use the [generated task dashboard](studio-progress.md).

The upstream [ZARC project](https://github.com/zarc-labs/ZARC) provides automotive engineering requirements, architecture and candidate runtime software. See the [ZARC engineering portal](https://zarc-labs.github.io/ZARC/) and [ZARC Labs organization](https://github.com/zarc-labs). Studio is a separate product with its own scope and approval state.

## Documentation pointers and their qualifications

- [Competitive benchmark](competitive-benchmark.md): sourced partial competitor review and unmeasured product targets
- [Paired engineering closure and verification snapshots](governance/engineering-closure-status.md): dated audit findings, exact revision basis and unresolved gates
- [Historical foundation manifest](../manifest.json): unsigned 0.1.0-draft snapshot; paths and hashes apply only to its recorded source commit, not the current release. `tools/manifest_pins.py` compares each pin with the committed tree at that commit and refuses a record that measures itself against a different baseline.
- [Audit metadata reconciliation](governance/audit-metadata-reconciliation.md): exact-byte applicability basis and historical manifest scope.
- [Historical repository audit](repository-audit.md): revision-pinned Phase 1 snapshot, not current project status
- [Upstream baseline](upstream-baseline.md): recorded digests, integrity checks and approval state of the ZARC 5.0.0 registers
- [Studio features](features.md): feature identifiers, requirement mappings and the requirement-to-feature-to-test matrix; [change control](change-control.md) covers baseline and feature changes

## Run the new ZARC Studio — qualifications

Requires Node.js 22+ and Python 3.10+. `npm ci --ignore-scripts` installs the single admitted dependency (Babylon.js 7.54.3, Apache-2.0; see [dependency licences](licences.md)) and is **required before `npm start`**: the browser loads its 3D engine at runtime from `node_modules/babylonjs/babylon.js`, which Git does not track. Skipping it leaves a clean clone without a 3D engine — the vehicle workspace then states that the admitted engine is missing and names this install step instead of rendering a quiet fallback. `node tools/graphics-dependency.mjs --check` binds that runtime path to the declared dependency and to the commands below; CI runs it as the `graphics_runtime_path` and `documented_start_path` gates and before every browser check. Then `npm test`, `node tools/licence.mjs --check`, `python tools/verify.py`, `python tools/tasks.py`, `python tools/baseline.py` and `python tools/features.py`. Start with `npm start` and open `http://127.0.0.1:8760/` for the new ZARC Studio. The trusted local host additionally provides admitted runtime and native storage operations. Only serve synthetic files; never use this development server for private data or network exposure.

The product surfaces are the browser workspace started by `npm start` (loopback `http://127.0.0.1:8760/`) and the trusted Node loopback host started by `npm run start:workspace`. The native Electron shell is candidate-only: `package.json` keeps `main` at `desktop/native-shell.mjs` and declares it as `mainStatus: candidate-only` in its `desktopCandidate` block, and `npm run start:desktop-candidate` requires an operator-supplied Electron executable. Electron is not an admitted dependency — `package.json` and `package-lock.json` carry no electron entry and Electron binary admission is pending owner review, so the candidate cannot start from a clean clone and is not qualified ([platform stack](platform-stack.md), [ADR-002](adr/ADR-002-browser-node-loopback.md)). `tests/package-entrypoint-declaration.test.mjs` refuses a manifest that advertises an entry the admitted dependencies cannot run. See [desktop setup](../desktop/README.md).

The new root application implements eleven integrated engineering perspectives with shared project/ECU selection, authored fictional vehicle geometry, bounded local glTF/GLB import, synthetic simulation, recording and replay inspection, native host operations, project storage and builds, requirements and verification. The count is the frozen catalog `desktopWorkspacePages` in [core/desktop-layout.mjs](../core/desktop-layout.mjs) — vehicle, architecture, hardware, software, simulation, measurement, diagnostics, requirements, verification, project and assistant — which the native shell and the presentation reducer both admit. It is not physical telemetry, a validated simulator or a production plugin sandbox. See [implementation scope and remaining gaps](next-generation-implementation-increment-01.md). See [verification](verification.md) and [feature status](feature-status.md); browser checks are internal smoke evidence, not independent qualification. No executable vendor code or hardware connection is supported.

Run `node tools/reference-performance.mjs` from a clean tracked checkout to measure the fixed synthetic reference workload on each of the five architecture templates. Foundation retains the host metrics, raw step intervals and deterministic output digests as a scoped artifact. See [performance verification](verification.md#reference-host-performance-campaign); this is not native, GPU or physical qualification.

For the Linux Foundation verification of a new-directory installation from a seeded npm cache, see [offline dependency installation](operations.md#reproduce-dependency-installation-offline-linux-candidate). This is separate from offline browser operation and does not qualify native or browser-tool installation.

## Run genuine ZARC software without hardware — qualifications

The [native runtime bridge](../runtime/README.md) is a separate host-side Linux candidate. It invokes revision-pinned upstream ZARC code, not the browser's synthetic vehicle model. It does not expose a production hardware connection or interactive native control through the lab page.

Use separate clean Git checkouts of Studio and ZARC, Node.js 22, Python 3, GCC/Clang, CMake 3.21+ and CTest. On Ubuntu 24.04, from the committed Studio checkout:

```sh
export ZARC_SOURCE=/absolute/path/to/ZARC
export ZARC_COMMIT=$(cat runtime/native-host-revision.txt)
python3 -B runtime/bridge.py discover --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT"
python3 -B runtime/bridge.py run --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --profile native-service --output /tmp/zarc-native-service-new --timeout 120
node --test tests/runtime-bridge.test.mjs
```

Check out the specified ZARC revision before running these commands. Choose a new output directory outside both repositories on every execution. The native-service profile exercises actual upstream guest lifecycle and service APIs using a fixed C fixture; the output retains revision and provider evidence. The test suite explicitly skips actual-provider tests if the source and revision variables are absent.

Additional profiles cover native core tests, host guest processes, vehicle and socket reference fixtures, QEMU target vectors, Renode and Zephyr-QEMU firmware batches and recorded Renode captures. See the [runtime setup and profile guide](../runtime/README.md) for additional toolchain pins, namespace prerequisites, evidence boundaries and commands. Recorded capture import is not fresh execution; reference fixtures are not physical measurements. All profiles retain product acceptance as NOT RUN. Consult the current [runtime CI results](https://github.com/zarc-labs/ZARC-Studio/actions) for the exact revision and actual test outcomes.

[Feature status](feature-status.md) · [Internal verification evidence](../evidence/README.md) · [Trace register](../requirements/trace.json)

## Workspace, desktop and workbench qualifications

The trusted local [desktop workspace](../desktop/README.md) includes provisional P01 native grant visualization and completed retained-evidence measurement. Static hosting does not run native tools. For the supported native build CLI see [ZARC native project execution](https://github.com/zarc-labs/ZARC/blob/main/simulation/virtual-lab/native-project-execution.md).

For a dedicated switch-enabled P01 host, the existing Project explorer can select an edited short or sustained native project without restarting the host; see [native project session selection](../desktop/README.md). Static pages remain offline authoring only.

The dedicated local `p01-sustained` profile connects the existing native acquisition, progress and sealed recording/replay path to the modern workspace. See [runtime setup and evidence boundaries](../desktop/README.md).

The optional trusted [Source Workbench](source-workbench-candidate.md) integrates bounded actual clangd symbol queries, native portable-runtime compilation and opt-in interactive local GDB debugging of a fixed portable-core harness. Static hosting remains offline.

Pinned portable-runtime source tooling also supports clangd completion, definition and hover against exact imported source bytes. See [Source Workbench](source-workbench-candidate.md).

The architecture workbench now exports revision-bound portable logical topologies for upstream native core composition builds across the five declared architecture families. See [native project execution](https://github.com/zarc-labs/ZARC/blob/main/simulation/virtual-lab/native-project-execution.md).

Architecture and Topology workbenches can explicitly load/save the active shared local workspace project using revision-checked storage; see [desktop setup](../desktop/README.md).

The shared architecture workbench now supports explicit saved-project build requests against a revision-pinned per-ECU native host composition builder. See [architecture workbench](agent05-architecture-workbench.md) and [desktop setup](../desktop/README.md) for scope and retained evidence.

The local Runtime perspective can explicitly reattach to an existing same-session host operation after browser reload; no native run is silently restarted. See [desktop setup](../desktop/README.md).

Requirements, measurement, source-development and runtime views support explicit digest-bound saved-project evidence associations. See [project storage](project-storage.md); associations are not proof of source authenticity or acceptance.

Reopening a project restores validated configurations, not session work: notes, local source text, recordings, captures, drafts and layout are deliberately outside the persisted scope, and Studio names whatever is at risk in a visible footer warning plus the close, replace and install prompts. Optional browser recovery and the scratch checkpoint are opt-in and configuration-limited. See [session state and restart](project-storage.md#session-state-and-restart).

Saved architecture projects now support an optional operator-authorized per-ECU Renode target-emulation mode and read-only retained build history inspection after a host restart. See [desktop setup](../desktop/README.md). These are scoped engineering candidates; general distributed communication, physical deployment and full qualification remain outstanding.

The [approved paired engineering work-package scope](governance/engineering-work-packages.md) records the ten user-approved implementation targets; it is not acceptance evidence.

See the [revision-bound engineering closure status](governance/engineering-closure-status.md) for the latest recorded integration review and outstanding qualification. The [criterion/evidence provenance candidate](criterion-evidence-provenance.md) defines a proposed stronger record identity; it does not migrate or approve existing evidence.

## Offline recipient delivery preview

Inspect an explicitly selected synthetic ZARC delivery using the locally pinned contract package:

```sh
node cli/main.mjs delivery preview delivery.json "$FILE_SHA256" "$SOURCE_SHA256"
```

Supply the expected SHA-256 of the **raw delivery file bytes** and the expected source-manifest SHA-256 separately from a trusted process. The raw file hash is not the canonical-object digest in ZARC's local pin file. The command refuses malformed UTF-8/JSON, duplicate member names, oversized inputs, incorrect pins and structural schema failures. It prints a bounded read-only JSON summary without changing the source file, contacting a network service or granting any runtime or write authority.

This is a synthetic structural preview, not recipient admission or semantic verification. Use the existing ZARC standalone recipient verifier and selected profile to check canonical digests and declared comparison semantics. Source authenticity, organizational authorization, independent review and acceptance remain unverified. The paired CI workflow generates real synthetic producer outputs at its pinned ZARC revision; its locally derived hashes are loopback evidence only.

## Licensing

Eligible first-party ZARC Studio material is governed by [Apache License 2.0](../LICENSE). Existing third-party code, assets, dependencies and applicable notices retain their original terms; see [dependency licences](licences.md). This policy does not confer rights to material that ZARC Labs is not authorized to license or change published evidence and releases.