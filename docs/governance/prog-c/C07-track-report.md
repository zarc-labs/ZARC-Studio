# Programme C track C07 — Build and toolchain management track report

Branch `prog-c/c07-build-toolchain`, based on `origin/main` `592af34`.
Ownership: `docs/governance/prog-c/C07-ownership.json`.

## Audit: plan targets (§5.7) → current state → implemented → remaining

| Plan target | Current state at audit | Implemented this track | Remaining |
|---|---|---|---|
| Toolchain discovery | `tools/source_build.py discover` reported availability + executable path only | Versioned discovery: bounded `--version` probe (3 s timeout, first-line capture) through a 4-worker pool; discovery never fails on a probe | None |
| Fixed synthetic fixture builds | Direct compiler invocation (`build-fixture`/`verify-fixture`) | `cmake-fixture` and `verify-cmake-fixture` subcommands: configure + build the same fixed fixture through CMake with an installed generator (Ninja / MinGW Makefiles / Unix Makefiles), bounded parallel jobs (1..16), temp directory, single-object assertion, source/CMakeLists/artifact/build-log digests | None |
| Reproducible builds | `verify-fixture` single-compiler reproduction | `verify-cmake-fixture` runs the CMake build twice and reports `identicalObject` from artifact digest equality | None |
| Build progress and evidence review | `desktop/build-evidence.mjs` artifact verification only | `validateBuildProgress` (strict reconciliation of a retained VERIFYING checkpoint against native evidence and summary — never invents progress states) and `inspectBuildLog` (bounded, purely textual severity counts; acceptance always NOT RUN) | UI wiring of the two new functions is outside ownership (`desktop/main.mjs` — C01 area) |
| Project build guard | `tools/project_build.py` pre-existing | Audited unchanged; guard test `tests/c07-project-build-guard.test.mjs` pins current behavior | None |

## Gates (verbatim, observed by the integrator)

1. `npm test` — `ℹ tests 1185 / ℹ pass 1147 / ℹ fail 3 / ℹ skipped 35 / ℹ duration_ms 392681.1836`. The failures are baseline #2 (`ci-main-consolidation`) and #3 (`source-trace`) — both PR #631-owned and untouched — plus one load flake: `agent06-xml-metadata` (file not in this branch's diff), which passes 3/3 on a standalone re-run on this branch and on pristine `main`. Baseline failure 1 (stale publication) disappears via the sanctioned regeneration.
2. `python tools/architecture.py` — `14 layers, 366 classified files, 568 edges; publication consistent` after `python tools/architecture.py --generate` (commit `3dbc7a3`).
3. `python tools/register.py` / `python tools/verify.py` — `71 unique requirements; 9 tested; 0 accepted; publication consistent` (both exit 0).
4. `python tools/source_quality.py` — exit 0; `node tools/licence.mjs --check` — `1 dependencies admitted; docs/licences.md is current`.
5. Area evidence (real execution on this host):
   - `python tools/source_build.py discover` — cargo 1.100.0, cmake 4.4.4, gcc 16.2.0 (MinGW-W64 ucrt-posix-seh), gdb 18.1, ninja 1.13.2; clang NOT available (named).
   - `python tools/source_build.py verify-cmake-fixture --compiler gcc --variant release --jobs 2 --authorize-local-compiler` — `identicalObject: true`, generator Ninja, artifact sha256 `e326a3fbd575065c…` identical across both runs, `acceptance: NOT RUN`.
   - `node --test tests/c07-build-toolchain.test.mjs tests/c07-cmake-fixture.test.mjs tests/c07-project-build-guard.test.mjs` — `tests 12 / pass 12 / fail 0`.

## Honest gaps / NOT RUN

- clang toolchain path: NOT RUN — clang binary absent on this host.
- `debug-fixture`: not executed in this verification pass (GDB present but debugger path unchanged by this track).
- No real user-project builds, no installs, no network, no hardware; `acceptance: NOT RUN` and `physicalHardware: false` are hard-coded in the CMake evidence schema.
- Linux/macOS packaging and release paths: NOT RUN (Windows host only).

## Integration items

- Wire `validateBuildProgress` / `inspectBuildLog` into the desktop UI when the owning track touches `desktop/main.mjs`.
- No requirements register change is claimed; DEV-*/BLD-* evidence linkage, if desired, is a central `tools/register.py` action.
- `docs/architecture-boundaries.md` regenerated via the sanctioned command (one-time exception per COMMON.md); diff contains the three new test entries plus the legitimate 2-line reordering that constitutes baseline failure 1.

## Disclosure

- Baseline failures 2 (`ci-main-consolidation`) and 3 (`source-trace`) are owned by open PR #631 and were not touched.
- The one non-baseline failure in the full-suite run was a load flake in an untouched file, proven to pass standalone on this branch and on pristine `main`.