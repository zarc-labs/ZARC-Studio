# E05 track report — Five-architecture vehicle qualification

Programme E (integration preparation, plan §7 Wave 1). Repository ZARC-Studio,
worktree `C:\workspace\prog-e-wt\e05`, branch
`prog-e/e05-architecture-qualification`, base `origin/main e09625b` (merged
PR #631). Date: 2026-12-16. Owner review gate stands; this track never merges.

## 1. Audit — plan §7.5 target → current state → implemented → remaining

**Target (§7.5):** for each approved vehicle architecture template, demonstrate
actual software execution covering multiple virtual ECUs, selected operating
systems, communication buses, distributed services, synchronized simulation and
the vehicle viewport across 13 qualification dimensions, producing a virtual
vehicle platform demonstration without physical vehicles.

**Current state (base `e09625b`):** Studio main admits five architecture
templates (`distributed`, `domain`, `zonal`, `centralized`, `hybrid` —
`lab/domain.mjs` `template()`), declared topology inspection
(`lab/architecture-model.mjs` `inspectArchitecture()`), a deterministic
single-provider virtual simulation with recording (`scenario()`/`Recorder`),
and the register/evidence ladder. No ECU firmware toolchain, no emulator
binaries (`renode`, `qemu-system-arm`, `qemu-system-aarch64`, SIL Kit — none
installed), no Playwright in this environment. Runtime virtual deployment,
distributed communication, synchronized simulation time, service discovery and
recovery depend on open Programme C increments #632–#646.

**Implemented by this track:**

- `tools/e05-architecture-campaign.mjs` — campaign harness iterating the five
  templates through the 13 dimensions; executable dimensions run for real
  (configuration generation + validation + inspection, deterministic virtual
  recording, reproducibility by sha256, evidence scaffolding with per-template
  hashed artifacts); NOT RUN cells name missing binaries; PENDING cells name
  prerequisite PRs. 65/65 cells recorded honestly: **20 PASS / 15 NOT RUN /
  30 PENDING**.
- `tests/e05-architecture-campaign.test.mjs` — bounded smoke (two-template
  subset, five tests) keeping `npm test` fast; asserts matrix shape, honest
  state vocabulary, evidence presence, named dependencies/PRs and cross-run
  artifact reproducibility.
- `docs/governance/prog-e/E05-architecture-qualification.md` — full 5×13
  matrix with verbatim evidence.
- `docs/governance/prog-e/E05-ownership.json` — committed first.

**Remaining / PENDING prerequisites (never fabricated here):**

| Dimension group | Blocking prerequisite |
|---|---|
| ECU software compilation, debugging | Emulator binaries `renode`, `qemu-system-arm`, `qemu-system-aarch64` / SIL Kit not installed; firmware toolchain absent (NOT RUN); related open increments: C07 PR #644, C09 PR #633 |
| Vehicle visualization | Playwright + Chromium not installed (NOT RUN); related open increment: C03 PR #645 |
| Virtual deployment, ECU initialization, service discovery/lifecycle, recovery | C08 PR #637 (and C07 PR #644 for initialization) — open, not merged |
| Distributed communication | C10 PR #638 — open, not merged |
| Shared simulation time | C12 PR #641 — open, not merged |

## 2. Deliverables and ownership

Owned new files (declared in `E05-ownership.json`, committed first):
`tools/e05-architecture-campaign.mjs`,
`tests/e05-architecture-campaign.test.mjs`,
`docs/governance/prog-e/E05-ownership.json`,
`docs/governance/prog-e/E05-architecture-qualification.md`,
`docs/governance/prog-e/E05-track-report.md`.

**Disclosure — `docs/architecture-boundaries.md` regenerated exactly once** via
`python tools/architecture.py --generate` after adding the e05 tool and test
files (the new files fall under the existing `tools/*.mjs` and `tests/*.mjs`
layer globs; no manifest edit was needed). The regeneration diff is +4/−2
lines (file/edge counts only).

Read-only inputs honoured: `lab/architecture-model.mjs` (open C04 PR #632) and
`lab/domain.mjs` were imported, never modified. No files in `lab/`,
`services/`, `cli/`, `desktop/`, `runtime/`, `public-site/`, `examples/` were
added or changed. No file owned by open C-track PRs #632–#646 was touched.
Sibling checkout `C:/workspace/ZARC` untouched. All JSON/MD written with LF
endings.

## 3. Gates — verbatim totals

Executed on 2026-12-16 from the worktree root. The fast gates (§3.2–§3.5) were
run once during implementation and re-run verbatim against the final tree
(commit `fd3fba3`, documentation-only delta on top of code commit `cb16f3c`);
the full `npm test` (§3.1) ran once against the final code tree.

### 3.1 `npm test` (full suite, `node tools/run-tests.mjs`)

Executed once in full against the final code tree (commit `cb16f3c`), verbatim
summary block:

```
ℹ tests 1178
ℹ suites 0
ℹ pass 1143
ℹ fail 0
ℹ cancelled 0
ℹ skipped 35
ℹ todo 0
ℹ duration_ms 186375.751
npm test exit=0
```

Baseline GREEN expectation post-#631 held: 0 failures, so no load-flake
attribution re-runs were needed. The two `✖ nested fixture` lines inside the
log are stdout of a passing test that deliberately spawns a failing nested
test fixture in a temp directory to prove discovery/failure detection (the
outer suite reports `fail 0` and exit 0). The five e05 tests all passed
inside the full run (`✔ the campaign declares five architectures and thirteen
dimensions`, `✔ the campaign refuses unadmitted architectures and duplicates`,
etc.).

### 3.2 Architecture gate

```
$ python tools/architecture.py
14 layers, 365 classified files, 570 edges; publication consistent   (exit 0)
$ python tools/architecture.py --self-test
27 negative cases rejected                                           (exit 0)
```

### 3.3 Verify / register gates

```
$ python tools/verify.py
71 unique requirements; 9 tested; 0 accepted; publication consistent (exit 0)
$ python tools/register.py --check
71 unique requirements; 9 tested; 0 accepted; publication consistent (exit 0)
```

### 3.4 Source quality gate

Final-tree re-run (commit `fd3fba3`):

```
$ python tools/source_quality.py   (exit 0)
tracked_paths: 843, path_findings: [], python_files: 55, python_findings: [],
naming_candidates: 9 (pre-existing files only; none owned by this track)
```

The earlier implementation-tree run was identical except `tracked_paths: 841`
(before the two governance documents were added).

### 3.5 Licence gate

```
$ node tools/licence.mjs --check
1 dependencies admitted; docs/licences.md is current                 (exit 0)
```

### 3.6 E05 campaign execution (real, full 5×13)

```
$ node tools/e05-architecture-campaign.mjs --output C:/tmp/e05-campaign-final
e05 campaign: 20 PASS / 15 NOT RUN / 30 PENDING across 65 cells; artifacts in C:/tmp/e05-campaign-final
{"total":65,"pass":20,"notRun":15,"pending":30}                       (exit 0)
```

### 3.7 Bounded e05 test file

```
$ node --test tests/e05-architecture-campaign.test.mjs
tests 5 / pass 5 / fail 0                                             (exit 0)
```

## 4. Honest gaps

- 45 of 65 matrix cells are NOT RUN or PENDING; only the four dimensions
  executable on current Studio main in virtual scope are PASS. This is the
  honest state of the tree, not a campaign shortfall.
- No emulator (Renode/QEMU/SIL Kit), no Playwright, no ECU firmware toolchain
  in this environment — compilation, debugging and visualization were not run
  and were never approximated.
- The virtual recording uses the single educational reference provider
  (longitudinal + kinematic yaw); it is not synchronized multi-ECU simulation
  and carries no physical fidelity claim.
- Evidence generation is scaffolding only; `requirements/evidence.json` and
  the register ladder were deliberately not extended — owner review stands.
- The campaign output directory `C:/tmp/e05-campaign-final` is ephemeral
  local scratch; the verbatim hashes in the qualification report are the
  durable record.

## 5. Integration items (cross-repo / cross-programme)

1. **C08 PR #637** (virtual hardware and deployment) — unblocks virtual
   deployment, ECU initialization, service discovery/lifecycle and recovery
   cells when merged; re-run the campaign to convert PENDING → executed.
2. **C10 PR #638** (vehicle networking and diagnostics) — unblocks distributed
   communication.
3. **C12 PR #641** (simulation and co-simulation) — unblocks shared simulation
   time (synchronized multi-ECU clock).
4. **C04 PR #632** — touches `lab/architecture-model.mjs`; if the template or
   inspection surface changes, this harness consumes it read-only and the
   campaign must be re-executed before any state claim is reused.
5. **C07 PR #644 / C09 PR #633 / C03 PR #645** — toolchain, debug/trace and
   digital-twin increments related to the NOT RUN compilation/debugging and
   visualization dimensions.
6. **Environment**: qualification runners that must execute compilation,
   debugging or viewport dimensions need `renode`, `qemu-system-arm`,
   `qemu-system-aarch64` (or SIL Kit) and Playwright + Chromium installed;
   none are present on this host.
7. **ZARC (sibling repo)**: no cross-repo artifact was produced or required by
   this track; ZARC-side qualification prerequisites remain tracked by the E
   track leads and were not touched here.

## 6. Honesty statement

No fabricated tests, results or measurements. Emulator/browser/hardware
dependent checks are NOT RUN with the dependency named. Merged-increment
dependent dimensions are PENDING with the PR named. No physical vehicle claim
is made; approval, acceptance and certification remain owner-gated.