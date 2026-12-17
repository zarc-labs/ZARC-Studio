# Final verification evidence — 2026-12-17 (REL-025)

Internal executed evidence, not acceptance or physical qualification. Product acceptance remains NOT RUN.

- Source revision (pinned): `a88aca2f4eab5842144c736c9ba844581717b382`
- Execution host: Windows 10 (Git Bash), Node v26.13.0, Python 3.14.10, npm 11.20.0 (versions recorded as actually executed; the wave brief anticipated Node 24 / Python 3.12 — the executed environment is recorded honestly instead)
- Executed: 2026-12-17, before the four release-governance register rows (REL-021/025/029/030) were updated; post-update validator runs are recorded in `evidence/tasks/rel-021.txt`, `evidence/tasks/rel-025.txt`, `evidence/tasks/rel-029.txt` and `evidence/tasks/rel-030.txt`.

## Commands and outcomes

| # | Command | Outcome | Exit |
| --- | --- | --- | --- |
| 1 | `python tools/verify.py` | `71 unique requirements; 9 tested; 0 accepted; publication consistent` | 0 |
| 2 | `python tools/tasks.py` | `1207 tasks; 1093 implemented or better; 82 tested or better; 22 blocked; publications consistent; 10 ready` plus planning line `763 requirement-linked, 444 dispositions, 67/71 requirements and 29/39 features referenced, 1207 planned checks, 1207 planned artefacts` | 0 |
| 3 | `python tools/maturity.py` | `71 requirements assessed (L1 14, L4 51, L5 6); chain and publications consistent` | 0 |
| 4 | `python tools/architecture.py` | FAILED — 9 unclassified `lab/*.mjs` files (`asam-osi`, `hw-board-registry`, `safety-case`, `safety-dependent-failure`, `safety-fmea`, `safety-fmeda`, `safety-mechanisms`, `safety-metrics`, `safety-sotif`) | 1 |
| 5 | `node --test tests/native-release.test.mjs tests/release-record.test.mjs tests/qa-release-gate.test.mjs` | 14 tests, 14 pass, 0 fail, 0 skipped | 0 |
| 6 | `python tools/known_limitations.py --verify` | register verified: 22 BLOCKED tasks, 13 hardware exclusions, 11 documented gaps all present; on-disk document current | 0 |
| 7 | `python tools/known_limitations.py --generate` (twice) | byte-identical output both runs (SHA-256 `74301a3f4c38061d33b8a9def721207549db8e3a9f62912d8ed8bfebb1710cfb`); regeneration is deterministic for the same inputs | 0 |

## Honest limitations

- Item 4: every unclassified module is an **untracked file from concurrent wave work in the shared tree** (`git status` shows all nine as `??`); none belongs to the release-governance additions of this task. The release-governance additions (`tools/known_limitations.py`, governance documents) introduce zero architecture violations — Python tools are outside the `.mjs` layer coverage of `architecture/boundaries.json`. Classifying those nine modules belongs to their owning agents.
- Item 5 is a **scoped** release-governance test run (release manifest verification, release record, release gate), not the full npm suite. The full-suite concurrency state across the eleven concurrently editing agents is owned by the integration step; no exact-main integrated pass is established by this record.
- The register counts in item 2 are as executed at the pinned revision before this wave's four row updates; they are recorded as observed, not adjusted.
- These results establish internal execution only. No requirement verdict, authority record, tag or publication changes; product acceptance remains NOT RUN.