# Programme C track C15 report — Packaging, performance and product hardening

Branch `prog-c/c15-packaging-hardening`, base `592af34`. Worktree
`C:\workspace\prog-c-wt\c15`. Nothing merged.

## Audit: plan target -> current state -> implemented -> remaining

1. **Clean installation.** State: documented path is `npm ci --ignore-scripts`
   plus `npm start`; `tools/graphics-dependency.mjs` binds the runtime engine
   path to the locked dependency. Implemented: executed `npm ci --ignore-scripts`
   in the clean worktree ("added 1 package in 3m", exit 0) and ran
   `node tools/graphics-dependency.mjs --check` against the installed tree
   (exit 0). Remaining: none in owned files.
2. **Supported packaging per the platform matrix.** State: `tools/package-native.py`
   produces unsigned candidates for windows-x64, linux-x64/arm64 and macos-x64/arm64
   from an operator-reviewed Electron runtime; `tools/native-release.mjs` verifies
   release manifests offline. Implemented: audited, no code gap found; ran
   `python -m unittest tests.test_native_package` ("Ran 13 tests in 7.690s",
   "OK (skipped=5)"). Remaining: actual builds are NOT RUN (see gaps).
3. **Dependency locks and reproducible builds.** State: committed lockfile,
   `SOURCE_DATE_EPOCH` from the commit epoch, deterministic Linux candidate
   versioning, staged-payload tree fingerprints. Audited: no gap.
4. **Application recovery.** Owned angle is distribution readiness; recovery
   features live in other tracks (existing recovery tests untouched). No owned gap.
5. **Localization and accessibility.** Owned angle is distribution readiness:
   the public site keeps its accessibility surface (lang, skip link, viewport,
   image alt/width/height) and this is now enforced by a new test. Feature
   modules belong to C01/C05.
6. **Performance profiling.** State: `tools/performance-harness.mjs` and
   `tools/reference-performance.mjs`. Implemented: ran the reference campaign
   on this host (numbers below). Remaining: wp09 browser benchmarks NOT RUN.
7. **Offline operation.** State: `tools/verify-offline-install.sh` performs a
   seeded-cache npm offline restoration. Implemented: fixed a genuine Windows
   Git Bash portability bug in the repository-root guard (Git reports
   `C:/...` paths while `pwd -P` reports `/c/...`; normalization now goes
   through cygpath/realpath, identity on POSIX) and ran the script end-to-end
   (exit 0, final stage `complete`, "Scoped npm offline restoration completed;
   no product acceptance or network-isolation claim."). Remaining: the Linux/Bash
   python regression is NOT RUN on this host (see gaps).
8. **Documentation and distribution artifacts.** State: `public-site/` had no
   installation or distribution guidance. Implemented: added an
   "Installation and distribution" panel to `public-site/index.html` (clean-install
   path, offline restoration check, unsigned native packaging candidates, host
   support matrix status, reference performance scope) and
   `tests/distribution-public-site.test.mjs` (5 tests: static script-free
   surface, in-repo reference integrity, sitemap/canonical agreement, honest
   distribution wording, accessibility surface). Remaining: no shipped binary
   artifact exists — unsigned candidates require owner runtime admission; this
   is stated plainly on the site.
9. **Hardening / security events.** State: `lab/security-events.mjs` records
   security/configuration events with mandatory redaction. Audited: model
   intact, `tests/security-events.test.mjs` exists. No gap.

## Gate results (verbatim totals)

1. `npm test` (final run, after the architecture regeneration):
   `tests 1178 / pass 1143 / fail 2 / cancelled 0 / skipped 33 / todo 0`.
   The 2 failures are known baseline failures owned by PR #631:
   `exactly one automatic main workflow reaches every existing standalone
   verification workflow` (tests/ci-main-consolidation.test.mjs) and
   `direct source trace pins and unique selectors resolve in current checkout`
   (tests/source-trace.test.mjs). Baseline failure 1 (stale
   `docs/architecture-boundaries.md`) legitimately disappeared after the
   permitted regeneration; `node --test tests/architecture.test.mjs` then
   passed 15/15. An earlier overlapping run (concurrent background npm install)
   showed one additional `source-workbench.test.mjs` failure that did not
   reproduce on the clean re-run; it is recorded as a load-flake artifact, not
   counted.
2. `python tools/architecture.py`: `14 layers, 364 classified files, 567 edges;
   publication consistent`, exit 0.
3. `python tools/register.py`: `71 unique requirements; 9 tested; 0 accepted;
   publication consistent`, exit 0. `python tools/verify.py`: same line, exit 0.
4. `python tools/source_quality.py`: exit 0 (`Tracked checkout paths and Python
   syntax; naming candidates require caller review.`). `node tools/licence.mjs
   --check`: `1 dependencies admitted; docs/licences.md is current`, exit 0.
5. Area gates: `node tools/host-support-matrix.mjs` report mode exit 0
   (`qualifiedHosts: 0`, `unqualifiedHosts: 6`). `node tools/graphics-dependency.mjs
   --check` (after `npm ci`): exit 0 — "the runtime path, the admitted dependency
   and the documented commands agree and the engine file the app loads is
   present. No rendering claim is made."

## Reference performance run (verbatim, this host)

`node tools/reference-performance.mjs`, result `MEASURED`, sourceRevision
`104fe2a7f8cb535e6c88b659391b3055f020e6e4`, host win32 10.0.26300 x64,
Node v26.13.0, 13th Gen Intel Core i7-1355U, 12 parallelism, 16876888064 bytes.
All five workloads `deterministic=true` (3 measured repetitions each, 1 warmup,
128 steps):

| workload | rep | elapsedMs | p50Ms | p95Ms | steps/s | budget |
|---|---|---|---|---|---|---|
| distributed | 1 | 324.7 | 0.836 | 5.196 | 394.2 | NOT SET |
| distributed | 2 | 253.0 | 0.863 | 2.737 | 505.9 | NOT SET |
| distributed | 3 | 296.3 | 0.835 | 1.673 | 432.0 | NOT SET |
| domain | 1 | 117.9 | 0.679 | 1.590 | 1085.3 | NOT SET |
| domain | 2 | 278.0 | 0.806 | 2.720 | 460.5 | NOT SET |
| domain | 3 | 336.8 | 0.741 | 7.686 | 380.0 | NOT SET |
| zonal | 1 | 419.8 | 0.752 | 18.764 | 304.9 | NOT SET |
| zonal | 2 | 492.5 | 0.679 | 26.242 | 259.9 | NOT SET |
| zonal | 3 | 107.9 | 0.667 | 1.227 | 1186.2 | NOT SET |
| centralized | 1 | 167.7 | 0.725 | 1.478 | 763.0 | NOT SET |
| centralized | 2 | 144.0 | 0.791 | 2.158 | 889.1 | NOT SET |
| centralized | 3 | 142.5 | 0.756 | 2.028 | 898.2 | NOT SET |
| hybrid | 1 | 232.4 | 0.706 | 2.618 | 550.7 | NOT SET |
| hybrid | 2 | 301.9 | 0.618 | 15.820 | 424.0 | NOT SET |
| hybrid | 3 | 106.2 | 0.661 | 1.189 | 1204.7 | NOT SET |

Scope: synthetic reference host only; not a product benchmark or acceptance.

## Honest gaps / NOT RUN

- **Windows, Linux and macOS packaging and release: NOT RUN.** `makensis`,
  `dpkg-deb` and `hdiutil` are absent on this host, and the operator-reviewed
  Electron runtime ZIP plus binary admission JSON do not exist in this checkout
  (Electron runtime admission is pending owner review per `package.json`
  `desktopCandidate`). No installer artifact was produced or claimed.
- **wp09 browser tools NOT RUN** (`tools/wp09-browser-benchmark.mjs`,
  `tools/wp09-virtual-browser.mjs`, `tools/wp09-windowed-browser.mjs`,
  `tools/wp09-asset-worker-browser.mjs`): Playwright/Chromium is not installed
  and installing it is prohibited by the brief.
- **`tests/test_offline_install.py` NOT RUN on this host**: Windows
  `CreateProcess` resolves `bash` to `C:\Windows\System32\bash.exe` (the WSL
  relay, which fails `execvpe(/bin/bash)`) before consulting PATH, so the
  Linux/Bash regression cannot launch Git Bash here. The script itself was
  executed directly and passed end-to-end after the guard fix.
- **Platform matrix approval**: owner-level; not claimed. The host support
  matrix reports six candidate hosts, none qualified.
- Physical adapter compatibility, external services and marketplace
  participation: out of scope, never claimed.

## Integration items

- None required: no register update completes from this track's work, and
  `docs/licences.md` is current (no licence-tool output change).
- Note for the integrator: the `verify-offline-install.sh` root-guard change
  affects only Windows Git Bash path forms; on Linux/macOS CI the normalization
  is the identity and behaviour is unchanged.
- The regenerated `docs/architecture-boundaries.md` also absorbs the known
  2-line baseline reordering; it stays safe if PR #631 merges first.