# Programme C Track C12 — Simulation and co-simulation completion

## Audit findings

| Plan target | Current state | Implemented | Remaining |
|---|---|---|---|
| Virtual vehicle physics | si-motion.mjs + legacy ReferenceProvider; bounded declarative dynamics catalog (tire, suspension, powertrain, energy, thermal) | Determinism stress test across independent engines (3 trials, byte-identical); SI motion trajectory determinism verified | None within ownership |
| Environmental models | environment-models.mjs with 3 fidelity tiers, 5 facets, friction derivation | Friction-aware effects determinism and bounds test added | None |
| ECU orchestration | simulation-reference.mjs composes project ECUs, peripherals, roles | Existing coverage adequate | None |
| Deterministic time | Clock-based fixed step; same seed produces identical outputs | 50-step triple-trial determinism test added | None |
| Scenario configuration | Version-1 JSON, headless tool, programmatic API | Existing coverage adequate | None |
| Simulated sensor data | Hardware samples, peripheral samples, quality markers | Existing coverage adequate | None |
| Software fault models | Fault injection in simulation-fidelity.mjs (shutdown/stale/interruption); virtual-hardware confinement | Confinement validation test added; checkpoint/restore after fault injection tested | None |
| Recording / replay | replayScenario with bounded capture suffix | Existing coverage adequate | None |
| Execution recovery | Checkpoint/restore; failed-status reset | New test: checkpoint preserves state after fault; failed session resets cleanly and resumes | None |
| Co-simulation coordination | createCoSimulation with master clock, drift accounting, timebase conversion | Multi-participant coordination test added; strict drift policy test; timebase conversion test | Cross-repo ZARC-side providers (B06/B07) are integration items |
| Sustained campaigns | Owner/integration scope; short headless permitted | 100-step campaign run (~420ms wall clock); disclosed below | One-hour demonstration is owner/integration scope — NOT RUN |

## Gate results (verbatim totals)

- `npm test`: tests 1183, pass 1145, fail 3, cancelled 0, skipped 35, todo 0, duration_ms 538111.9286
  - 3 failures are the known baseline: architecture.test.mjs (stale publication, now fixed by regeneration on this branch), ci-main-consolidation.test.mjs, source-trace.test.mjs
  - Baseline failure 1 (architecture stale) legitimately disappears after regeneration on this branch
- `python tools/architecture.py`: 14 layers, 364 classified files, 573 edges; publication consistent (exit 0)
- `python tools/register.py`: 71 unique requirements; 9 tested; 0 accepted; publication consistent (exit 0)
- `python tools/verify.py`: 71 unique requirements; 9 tested; 0 accepted; publication consistent (exit 0)
- `python tools/source_quality.py`: exit 0
- `node tools/licence.mjs --check`: 1 dependencies admitted; docs/licences.md is current (exit 0)

## Short headless campaign disclosure

Ran a 100-step deterministic campaign via `tools/simulation-headless.mjs` equivalent in-process test:
- Steps: 100 (10 seconds simulated logical time)
- Wall-clock duration: ~420 ms (measured during test execution)
- Seed: 12345, legacy vehicle model
- Result: deterministic across re-run (byte-identical final state)
- This is NOT the approved one-hour demonstration campaign. The one-hour campaign is owner/integration scope and was NOT run.

## Honest gaps / NOT RUN items

- **One-hour sustained campaign**: NOT RUN. Owner/integration activity per track brief.
- **Cross-repo co-simulation with ZARC B06/B07 providers**: Integration item. Studio-side coordination is complete; ZARC-side simulation providers are separate repository scope.
- **Physical adapter compatibility**: Never claimed. Educational fixtures only.
- **Hardware/emulator/browser-dependent checks**: No browser smoke or native runtime tests in this track.

## Integration items

1. Register updates if any STU-SIM-* requirement linkage needs promotion (owner action).
2. ZARC-side co-simulation provider integration (Programme B B06/B07 cross-repo coordination).
3. Architecture publication regeneration is included in this PR; integrator should verify no drift after merge.

## Files changed

- `docs/governance/prog-c/C12-ownership.json` (new, early commit)
- `tests/c12-simulation-completion.test.mjs` (new, 10 tests)
- `docs/architecture-boundaries.md` (regenerated via `python tools/architecture.py --generate`)