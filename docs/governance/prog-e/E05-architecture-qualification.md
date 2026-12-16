# E05 — Five-architecture vehicle qualification campaign

Programme E integration-preparation track (plan §7.5). ZARC-Studio, branch
`prog-e/e05-architecture-qualification`, base `origin/main e09625b` (includes
merged PR #631). Date: 2026-12-16.

**Scope statement: virtual demonstration scope only.** No physical vehicle is
referenced, instrumented or claimed. Every "execution" below is software
execution on the current Studio tree in virtual scope. Nothing here is an
approval, acceptance, certification or qualification of a physical platform.

## 1. Method

`tools/e05-architecture-campaign.mjs` iterates the five admitted architecture
templates (`distributed`, `domain`, `zonal`, `centralized`, `hybrid`, vehicle
kind `EV`) from the read-only lab domain (`lab/domain.mjs`,
`lab/architecture-model.mjs` — open C04 PR #632; never modified by this track)
and drives the 13 qualification dimensions of plan §7.5 through what current
Studio main actually supports. Each of the 65 matrix cells is recorded with
one honest state:

- **PASS** — executed for real on this tree; verbatim evidence recorded
  (configuration validation, deterministic recording, sha256 artifact hashes).
- **NOT RUN** — the dependency is absent and named verbatim (emulator binaries
  `renode`, `qemu-system-arm`, `qemu-system-aarch64`, SIL Kit; Playwright).
  Nothing was executed or simulated in its place.
- **PENDING** — the capability depends on a merged B/C increment; the
  prerequisite PR is named. Declared-configuration scaffolding, where it ran,
  is labelled as scaffolding and never presented as the qualified capability.

Executed campaign command (verbatim):

```
node tools/e05-architecture-campaign.mjs --output C:/tmp/e05-campaign-final
```

Campaign summary (verbatim, `generatedAt 2026-12-16T11:12:16.678Z`):

```
e05 campaign: 20 PASS / 15 NOT RUN / 30 PENDING across 65 cells; artifacts in C:/tmp/e05-campaign-final
{"total":65,"pass":20,"notRun":15,"pending":30}
```

## 2. Full 5×13 matrix

| # | Dimension | distributed | domain | zonal | centralized | hybrid |
|---|---|---|---|---|---|---|
| 1 | Configuration generation | PASS | PASS | PASS | PASS | PASS |
| 2 | ECU software compilation | NOT RUN | NOT RUN | NOT RUN | NOT RUN | NOT RUN |
| 3 | Virtual deployment | PENDING | PENDING | PENDING | PENDING | PENDING |
| 4 | ECU initialization | PENDING | PENDING | PENDING | PENDING | PENDING |
| 5 | Distributed communication | PENDING | PENDING | PENDING | PENDING | PENDING |
| 6 | Service discovery/lifecycle | PENDING | PENDING | PENDING | PENDING | PENDING |
| 7 | Shared simulation time | PENDING | PENDING | PENDING | PENDING | PENDING |
| 8 | Vehicle visualization | NOT RUN | NOT RUN | NOT RUN | NOT RUN | NOT RUN |
| 9 | Measurement/recording | PASS | PASS | PASS | PASS | PASS |
| 10 | Debugging | NOT RUN | NOT RUN | NOT RUN | NOT RUN | NOT RUN |
| 11 | Recovery | PENDING | PENDING | PENDING | PENDING | PENDING |
| 12 | Reproducibility | PASS | PASS | PASS | PASS | PASS |
| 13 | Evidence generation | PASS | PASS | PASS | PASS | PASS |

Totals: **20 PASS / 15 NOT RUN / 30 PENDING / 65 cells.** No cell is
fabricated; every PASS carries the verbatim evidence in §3, every NOT RUN and
PENDING cell names its dependency in §4–§5.

## 3. PASS cells — verbatim evidence

### 3.1 Per-template declared configuration facts (dimension 1)

`template('EV', architecture)` → `validate()` → `inspectArchitecture()`:

| Architecture | Configured ECUs | Enabled | Services | Network links | Power links | Declared warnings | Available services | configuration.json sha256 |
|---|---|---|---|---|---|---|---|---|
| distributed | 6 | 6 | 6 | 5 | 0 | 0 | 6 | `b0c4450933946d1f2641b0f22b9e54454f72158bd55c4338a519ac7435b251c7` |
| domain | 3 | 3 | 6 | 2 | 0 | 0 | 6 | `66e96bbeb2ab843d9956f7da9ce6892007cef249fca80b67517e4d9a74a974d9` |
| zonal | 3 | 3 | 6 | 2 | 0 | 0 | 6 | `7a327b0084f2ce17700223f6a878455e286b241ace470daad686f0a96c9d7375` |
| centralized | 1 | 1 | 6 | 0 | 0 | 0 | 6 | `9462f64f546d697f68fbc6c038b431e5e37ec68f18214bd577104b2b9f5ea67e` |
| hybrid | 3 | 3 | 6 | 2 | 0 | 0 | 6 | `b4f9d30246d8ffb0815bb5fb577a8d461fb9eeb8b5e163367c00eeda3c17d146` |

`validate()` returned `true` for all five templates; every service of every
template was available in the declared configuration (6/6), with zero
`NO_DECLARED_NETWORK_PATH` / `DISABLED_ENDPOINT` warnings.

### 3.2 Virtual measurement/recording (dimension 9)

Fixed deterministic 24-step stimulus per template through the lab domain
scenario recorder (`ReferenceProvider`, educational longitudinal + kinematic
yaw fidelity — not multi-ECU synchronized measurement):

| Architecture | Frames | Dropped | Final time (ms) | Final speed (m/s) | recording.json sha256 |
|---|---|---|---|---|---|
| distributed | 24 | 0 | 2400 | 3.0326278967726967 | `0279d0592f9f2af8a235852475def5fdea099637a324d402f50e2190c21d4bdc` |
| domain | 24 | 0 | 2400 | 3.0326278967726967 | `11e70fc04015f2af78b338c3e5fe71ef912429bc1c4828271caecda9fb1344c7` |
| zonal | 24 | 0 | 2400 | 3.0326278967726967 | `98f20c397890572cec7839a447b31e780b9b0623e27c6cb2d77f1c3802f84f14` |
| centralized | 24 | 0 | 2400 | 3.0326278967726967 | `ff77b9ed71f5955a885191d85223e5f5bd837577a13eb441d295e1a9178f4bf9` |
| hybrid | 24 | 0 | 2400 | 3.0326278967726967 | `7e57a4fdb9d9c9cb9eb1114950239720b6cbb549b35d0bb2b6be9140fd39c249` |

The identical final speed across templates is expected and honest: the single
reference provider's dynamics depend on the vehicle parameters and service
availability, and all six services are available in every template. It is not
evidence of architecture-independent behaviour at runtime.

### 3.3 Reproducibility (dimension 12)

Two independent recordings per template compared as canonical JSON by sha256;
template regeneration compared the same way:

| Architecture | Recording artifact sha256 (run 1 = run 2) | Identical | Template repeat sha256 |
|---|---|---|---|
| distributed | `6d1d24002d30c87576acb670cd303a1fe9dda692da4b69b09037612239e4cae7` | true | `aff6b9356956a4d24404a8a822b5302f6c2182863c9bd7a79f8b53906d99564d` |
| domain | `6a67179e202ea3aca2ed7e605998e8717dd8024bc1a38c24f1cf8f7b1d1b24ed` | true | `42e349794d0f7ba1324805684561f6b8deddf21c43f61d5a7a73e1a5dc34c843` |
| zonal | `3777911e9e370c8ba7a4961c9cdb174a2c26f95a2a8c640855a91562b8a920cb` | true | `743ba5faa0c09c4018c4aedb4e84f66ad5397df8d53e4e13e2ec19374b19c72d` |
| centralized | `cba00883bb4ad5002134a4ab7f184540097372b72669c17cbaf9d83f18d843dc` | true | `a66646f6f7861d545c258f2325114589bbdf029f779677e51bb26c69e5d83ef6` |
| hybrid | `5da16ef892d9383059e89b5ab3889307c20bb39d30440adb538a081a11afa490` | true | `e5c00f5719a9e2586948027a09fed36727f2ad18578de25545161c406b35ba0a` |

### 3.4 Evidence scaffolding (dimension 13)

Per-template deterministic artifacts written and hashed (`manifest.json`
covers configuration/inspection/recording). Shown as first 16 hex of sha256
plus byte size; full 64-hex digests are in
`C:/tmp/e05-campaign-final/<architecture>/manifest.json`, and the §3.1–§3.3
tables carry the load-bearing full hashes.

| Architecture | configuration.json | inspection.json | recording.json | manifest.json |
|---|---|---|---|---|
| distributed | `b0c4450933946d1f` (2233 B) | `c13b3041ba21adf4` (235 B) | `0279d0592f9f2af8` (23170 B) | `01226248432ae0eb` (496 B) |
| domain | `66e96bbeb2ab843d` (1613 B) | `1e60afdcd1dee0ad` (230 B) | `11e70fc04015f2af` (23165 B) | `1009bfa0d5365b67` (491 B) |
| zonal | `7a327b0084f2ce17` (1608 B) | `c4b6d245af68eacd` (229 B) | `98f20c397890572c` (23164 B) | `5388cb005dea47b7` (490 B) |
| centralized | `9462f64f546d697f` (1275 B) | `cdcaf76fd03c57c0` (235 B) | `ff77b9ed71f5955a` (23170 B) | `3b2ff8085ad7690b` (496 B) |
| hybrid | `b4f9d30246d8ffb0` (1613 B) | `79b36a04aa7185ea` (230 B) | `7e57a4fdb9d9c9cb` (23165 B) | `d0dc73a8ae11f5b6` (491 B) |

This is evidence **scaffolding**:
the register evidence ladder (`tools/register.py`, `requirements/evidence.json`)
was deliberately not extended by this track — owner review stands.

## 4. NOT RUN cells — named missing dependencies (15 cells)

| Dimension | Verbatim dependency |
|---|---|
| ECU software compilation (×5) | No ECU firmware compilation toolchain exists in Studio main, and no emulator binaries are installed (`renode`, `qemu-system-arm`, `qemu-system-aarch64`; no SIL Kit). Compilation was neither executed nor simulated. |
| Vehicle visualization (×5) | Browser/viewport qualification requires Playwright with Chromium; Playwright is not installed in this environment. Related unmerged increment: Programme C PR #645 (C03 digital twin). |
| Debugging (×5) | No debugger was attached to a virtual ECU: emulator binaries (`renode`, `qemu-system-arm`) are not installed and the Studio native debug tooling requires native runtime grants not exercised here. Related unmerged increment: Programme C PR #633 (C09 debug and trace). |

## 5. PENDING cells — named prerequisite PRs (30 cells)

| Dimension | Prerequisite (open, not merged) | Scaffolding recorded |
|---|---|---|
| Virtual deployment (×5) | Programme C PR #637 (C08 virtual hardware and deployment) | none |
| ECU initialization (×5) | Programme C PR #637 (C08); Programme C PR #644 (C07 build and toolchain management) | none |
| Distributed communication (×5) | Programme C PR #638 (C10 vehicle networking and diagnostics) | none |
| Service discovery/lifecycle (×5) | Programme C PR #637 (C08) | declared availability + remove/restore preview (below) |
| Shared simulation time (×5) | Programme C PR #641 (C12 simulation and co-simulation) | none |
| Recovery (×5) | Programme C PR #637 (C08) | declared remove/restore preview (below) |

Declared-configuration scaffolding (ran for real; **not** the qualified
runtime capability): for every template, removing `ecu-0` impacted 6 services
and restoring it returned 6/6 available services (`removedEcu: "ecu-0"`,
`impactedServices: 6`, `restoredEcu: "ecu-0"`,
`servicesAvailableAfterRestore: 6`). Runtime service discovery, lifecycle,
fault recovery and synchronized multi-ECU simulation time are not admitted on
this tree and remain PENDING until the named PRs merge.

## 6. Limitations and honesty statement

- Virtual demonstration scope only. No physical vehicle, firmware, wiring,
  power, price or market claim is made or implied.
- Emulator and browser dependent checks are NOT RUN, never simulated or
  approximated into PASS.
- PENDING cells name the exact prerequisite PR; none were executed.
- PASS cells evidence declared virtual configuration, single-provider
  recording and deterministic artifacts on Studio main `e09625b` + this track's
  commits. The educational reference provider is longitudinal + kinematic yaw
  only; it is not a validated physical model.
- No approval, acceptance, certification or marketplace participation is
  claimed; those remain owner-gated.