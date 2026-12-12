# ZARC / ZARC-Studio separation and virtual verification cutover

Status: proposed development migration; not acceptance evidence.

Source ZARC commit: `c07b205633eedf47d8bffdb07a599aeab374a165`. Studio starting commit: `497afbe42306d3480f4105fb6024cd05bdb9657f`.
Historical [delivery plan](archive/zarc/engineering-studio-plan.md) is imported from [the immutable upstream source](https://github.com/zarc-labs/ZARC/blob/c07b205633eedf47d8bffdb07a599aeab374a165/docs/design/local-engineering/engineering-studio-plan.md); its terminology, references and statuses are historical, not updated claims. Upstream [MIT license](https://github.com/zarc-labs/ZARC/blob/c07b205633eedf47d8bffdb07a599aeab374a165/LICENSE) continues to apply to that material.

## Ownership and compatibility

ZARC owns normative requirements, production runtime, HAL, SDK/public contracts, product engineering services, reference target builds, core unit tests, physical qualification procedures and historical product evidence. Studio owns engineering UI, project editing, virtual vehicle/ECU orchestration, simulated peripherals and environments, measurement and scenario authoring, headless integration campaigns and their reports. Simulation-only providers may migrate only after their ZARC consumers have a supported independent replacement or explicit dependency boundary.

Use existing core/contracts.mjs, runtime/bridge.mjs and runtime/bridge.py; extend via coordinated versioned changes, not a second bridge. Keep UI, model, execution and observation layers separate. Existing native and synthetic modes stay distinct. A missing native provider must produce a blocked/unavailable result; synthetic data cannot silently stand in for observed native data.

## Migration batches and gates

| Batch | Source paths in ZARC | Studio destination or disposition | Gate before removal |
| --- | --- | --- | --- |
| 0 | docs/design/local-engineering/engineering-studio-plan.md | docs/archive/zarc/engineering-studio-plan.md | preserve bytes, immutable provenance, upstream pointer |
| 1 | website/studio.js, website/studio-workspace.js, website/lab.js, src/website/studio_page.py | existing lab/, ui/ and project model; legacy route compatibility | feature/format parity; browser journeys; product portal still builds |
| 2 | src/engineering/local_exchange/studio_*.py, engineering_studio.py, src/engineering/tooling/studio/ | existing runtime/, desktop/, cli/, services/ and measurement | dependency audit; packaging, capture/replay, project and session tests; product services independent |
| 3 | src/engineering/simulation/studio_*.py, reference_studio.py, simulation/virtual-lab/visualization/ | lab/simulation/, runtime/ and measurement | provider contract, actual native and synthetic provenance, topology and scenario parity |
| 4 | simulation/vehicle/, simulation/providers/, simulation/renode/, simulation/os-profiles/, simulation/peripheral-models/, simulation/processor-profiles/ | split virtual-lab infrastructure vs reference product builds and fixtures | import/build/CI dependency closure; provider and target execution tests; preserve independent ZARC core gates |
| 5 | tests/local_exchange/, tests/simulation/, tests/studio_*.py, tests/test_studio_*.py, .github/workflows/verify-studio-*.yml | move Studio-specific tests only; preserve product regression and evidence | compare exact test inventory, outcomes and coverage; replace cross-repo gates before retirement |

Do not import overlapping functionality as new production code without reviewing Studio's current modules. ZARC PR #961 and Studio PRs #109 and #115 were open at discovery; reconcile their actual head changes before touching shared files. Preserve published tags, historic source and reports. No force pushes, unreviewed deletes or status promotion.

## End-to-end virtual validation contract

A campaign binds upstream source commit, built artifact digest, requirements baseline/manifest, Studio commit, provider versions and configuration, model fidelity, scenario, deterministic seed, logical time/clock domains and test identity. Deploy actual ZARC builds into admitted host/emulated targets. A virtual ECU must exchange real observable software commands and data with providers; animation consumes solver/observed state rather than inventing telemetry. Capture raw observations, expected values, tolerances, assertions, logs and exit status; distinguish actual execution, synthetic model results, review, analysis, inspection and physical-only evidence.

Scope by the pinned requirements register (380 requirement rows at discovery). Every row maps to verification obligations and evidence states; every applicable nonphysical software obligation should have a runnable procedure. Unimplemented functionality, unsupported provider/target combinations and failed or unavailable checks stay visible; HIL and real hardware obligations remain separate. The controlling baseline approval is PENDING and acceptance NOT RUN at the observed source revision. Do not equate CI or simulated execution with product acceptance.

## Cross-repository release gate

ZARC builds and core tests must not require Studio. The Studio integration campaign consumes an immutable ZARC revision/artifact; record both commits in its report. Required candidate checks run on the same pair of revisions, including applicable native-provider and browser gates. No cleanup of a functional legacy path until the replacement is merged, compatibility and equivalent tests are evidenced, and product traceability/publication remains intact. Review a new exact head after any concurrent changes.

The first PR intentionally contains documentation and provenance only. Functional migration and execution remain pending; this is not a claim of full simulator support.
