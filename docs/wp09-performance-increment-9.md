# WP09 — Native provider performance campaign

Status: implementation candidate; actual native execution NOT RUN in this environment. No existing performance or physical timing target changed.

The new operator-only tool uses the existing admitted `RuntimeSession` and `verifyCompleted` interfaces. It does not expose any new runtime control or renderer capability. Linux host only; exact clean Studio and ZARC revisions, explicit authorization and a new external evidence directory are mandatory. The controlled requirements manifest is hashed before and after the campaign. Each run has its own output directory and retained evidence. Supported profiles: native-core-scenario, native-service, host-vehicle, host-socket, host-guest-pair, host-guests and native-core.

The benchmark separates runtime discovery, full session wall time (including setup/build, IPC, and initial verification), and a repeated retained-evidence verification pass. Raw samples, nearest-rank p50/p95/p99, maximum, fixed workload outcome checks and available provider-reported host batch usage are recorded. Warmups are labeled and excluded from measured summaries. Failed sessions, evidence mismatches, changed source, cancellation and incorrect workload outcomes prevent a measured campaign verdict. Native host timing does not establish a physical ECU deadline, WCET or driver qualification.

## Run
With both exact reviewed clean repositories available, and the admitted native toolchain installed:
```sh
node --test tests/wp09-native-provider-benchmark.test.mjs
node tools/wp09-native-provider-benchmark.mjs --authorize-runtime --source /absolute/ZARC --commit FULL_ZARC_COMMIT --output /existing/external/parent/new-run --profile native-core-scenario --profile native-service --repetitions 3 --warmups 1
```
For a longer build/host campaign choose the other fixed profiles explicitly. Do not run against live or physical systems. Keep the report and per-run evidence together.

## Executed verification
28 assertions passed against the actual fetched provider validator in a V8 isolate, using synthetic outcome fixtures. Two tests cover positive and negative identities, core scenario outcome, frame counts, guest and service lifecycle, native test failure and unknown profile. The actual bridge, executable, provider capture, native host and CLI integration were not executed here. Local Git remote lookup again failed with DNS resolution failure; Node v22.16.0 is available, no Electron executable or DRM sysfs is available. Full test suite and physical qualification remain NOT RUN.

This tool supports PER-012, PER-016, PER-017 (serial workload timing only, not parallel scaling), PER-018, PER-034 and the native performance portion of WP09. It does not replace the independently qualified timing evidence, controlled baseline or approval process.
