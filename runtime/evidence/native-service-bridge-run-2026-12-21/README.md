# Runtime-bridge native-service execution record (S59-05) — 2026-12-21

- Date: 2026-12-21
- Provenance: DELEGATED_AGENT_SDV_CAMPAIGN_2026-12-21 (agent-executed measurement record; not an
  independent human review; not product acceptance; no reviewer, approver or decision-maker is
  recorded here — none was supplied for this record).
- Scope: inventory item S59-05 ("Runtime lifecycle."), adjudicated in the SDV completion campaign
  wave W-STUDIO-2A. This record documents the bridge-mediated lifecycle run the inventory note
  listed as the remaining procedure.

## Host environment (measured)

- Host OS: Windows 11 (10.0.26300); execution host: WSL2 Ubuntu, kernel
  6.6.114.1-microsoft-standard-WSL2 (Linux, satisfying the bridge's Linux-only supervisor).
- Toolchain present: git, Python 3.14.4, Node v22.24.0, gcc 15.2.0
  (x86_64-linux-gnu-gcc-15, Ubuntu 15.2.0-16ubuntu1), cmake, ctest, bubblewrap (bwrap).
- ZARC source: clean local clone checked out detached at the pinned native host revision
  `3892706850379f6778a637a692e417006647ab05` (from `runtime/native-host-revision.txt`);
  `git status --porcelain --untracked-files=all` empty.
- Studio checkout: clean local clone at `106543e5a6108ed00442fd52ebcad708c552e747`
  (branch `feat/sdv-campaign-studio-parity-2a` HEAD at execution time); the Windows worktree
  itself could not serve as the bridge's Studio checkout because its gitdir pointer is a
  Windows-absolute path unknown to Linux git.

## Commands and measured results

1. `python3 -B runtime/bridge.py discover --source <zarc-clone> --commit 38927068...`
   -> exit 0; `discover.json` retained. The `native-service` provider reports
   `health: unknown` with an empty `missing` list (all declared dependencies present).
2. `python3 -B runtime/bridge.py run --source <zarc-clone> --commit 38927068... --profile
   native-service --output /tmp/zarc-native-service-s59-20261221T002142Z --timeout 120`
   -> exit 0; session state `COMPLETED`, health `ok` (scope: "session execution only; not
   physical health"); `session.json` and `provider.json` retained. Observed frames:
   frame 0 service available; frame 1 guest restart (guest_epoch 2, restarts 1) with service
   expiry (service_expiries 1); frame 2 session restored and service re-offered. These are the
   lifecycle events the inventory note required (service expiry, guest restart, session restore),
   captured from actual native execution of upstream `guest_lifecycle.c`/`someip_service.c`
   compiled with gcc 15.2.0 against the fixed Studio fixture.
3. `node --test tests/runtime-bridge.test.mjs` (with `ZARC_SOURCE`/`ZARC_COMMIT` exported, from
   the clean Linux Studio checkout) -> exit 0; `runtime-bridge-test-log.txt` retained:
   16 tests, 13 pass, 0 fail, 3 skipped. The skips are the equipment-gated legs "actual QEMU ARM
   and RV32 target vector execution", "actual Renode four-role native firmware and recorded
   capture roundtrip" and "actual Zephyr QEMU firmware batch" — skipped, not failed; no emulator
   or Renode toolchain was provisioned for this run. The embedded Python sub-suite ran 18 tests,
   1 skipped, `OK`.

## Retention note

The compiled `native-service` ELF executable (21200 bytes) from the run output directory was not
committed; its SHA-256 (`c1896bf4c30a00d4bbfae64d583bf9068d166e94404b84aa7359e4ccecd1e597`) and
the compiler SHA-256 are pinned in `provider.json`, matching the digest-retention convention of
`runtime/evidence/native-service-source-subset.json`.

## Limits of this record

- Per `runtime/README.md`, this is development evidence, not product acceptance or an approved
  runtime ICD; every retained artifact carries `acceptance: "NOT RUN"`.
- The run scope is logical host/guest lifecycle and service discovery; no wire or physical ECU
  claim is made.
- The emulator/Renode/Zephyr firmware profiles remain unexecuted on this host (equipment gate);
  this record closes only the native-service leg of S59-05's expected evidence.
- This record is append-only evidence; later corrections must be added as dated sections, not by
  rewriting the files above.
