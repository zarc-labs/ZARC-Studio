# Branch consolidation — 2026-12-16

This record preserves the exact branch tips in the ancestry of main. It is not a qualification or CI result.

- PR #630 integrated the PR verification triggers (existing consolidated main verification retained).
- Renderer branch: four changed files have identical blobs on main; the renderer and frame tests already contain the wheel-travel changes with later additions, so main's newer implementation is retained.
- Host-support branch: main already contains the newer deterministic inventory, allocation/digest checks and regression tests; its candidate-only usage document is included here.
- The 33 verification branches add one-off temporary workflow files; their complete historical revisions are preserved as merge parents, not installed into the active workflow directory. This avoids re-enabling obsolete runs or overwriting same-named temporary files. Retrieve the exact revision by its commit SHA below if evidence or a workflow must be reproduced. Historical workflow presence is not evidence that a workflow ran.
- No full test suite or hardware/production acceptance was performed in this consolidation.

| Original branch | Preserved head | Disposition |
|---|---|---|
| `ops/renderer-current-base-20261215` | `c07c7cca34848ca27c8459b7bfff95741349388d` | Implementation already present; retain newer main |
| `ops/verify-arc-001-foundation-20261215` | `318418de8897f4f24dd9807be9e6fb653a45ec26` | Historical verification workflow only |
| `ops/verify-arc001-integrated-7a26b5e` | `e6360cabd7a78df8d1e7e877658a7bf81979409f` | Historical verification workflow only |
| `ops/verify-ctl-011-611` | `effa0084b0ac46a026e84af1fb5d891492ca1d5d` | Historical verification workflow only |
| `ops/verify-ctl-011-611-current` | `5892173968e9c13e44254992c14fa045471fa959` | Historical verification workflow only |
| `ops/verify-ctl-012-host-matrix-20261215` | `c66bebf104bfc45391718fc2098e50a28041c1a2` | Historical verification workflow only |
| `ops/verify-ctl-023-safety-applicability` | `7e7608221ba1930eb4a17208e2d5e68a03c38d2a` | Historical verification workflow only |
| `ops/verify-desktop-assistant-status-20261215` | `b3b102d80242f4dae8deb8d577b9666825fd38d5` | Historical verification workflow only |
| `ops/verify-foundation-parallel-20261215` | `7d80db94c94a0c2c40e89bf523c5cfa8452c324a` | Historical verification workflow only |
| `ops/verify-independent-increments-607` | `d2234a2fa07c53fc087653c7c47dfd103788a026` | Historical verification workflow only |
| `ops/verify-integration-607-609-task-status` | `e71a051282a7d076b773a3d3f5774f6494fe0818` | Historical verification workflow only |
| `ops/verify-main-source-status-delta-20261215` | `706f9f00add35b376c68d30eff2c00bc6e64a47d` | Historical verification workflow only |
| `ops/verify-pending-integration-20261215` | `ba470f6b9a62acf0613d83cbc4fd882d08e41e34` | Historical verification workflow only |
| `ops/verify-pr617-architecture-8da22e5` | `6feec537573939814e109df323fdbb865ed10cee` | Historical verification workflow only |
| `ops/verify-pr621-extension-88e1467` | `97b549b71686b4f686a7733bb7800bb173f8b7f8` | Historical verification workflow only |
| `ops/verify-pr624-feature-842ef8b` | `314616c91d9bb16e969f348c96c3298463d8cd5b` | Historical verification workflow only |
| `ops/verify-prj-010-011-20261215` | `32186798377e2a5a6f1cab9ca7231333ddb859e5` | Historical verification workflow only |
| `ops/verify-prj-014-migration-admission-20261215` | `1f7064dc4000911afce68657c9cf02a2abb5fa67` | Historical verification workflow only |
| `ops/verify-prj-016-portable-paths-20261215` | `868019f7ac307e9e3945fc4571ffae4c810aad5d` | Historical verification workflow only |
| `ops/verify-prj-020-git-status-20261215` | `ea0051e7165e5852f5c951c83dcd12ac8fbcb38c` | Historical verification workflow only |
| `ops/verify-prj-022-sharing-20261215` | `cf3b5b46c13e5ab2301e74d52cae46338c58cb32` | Historical verification workflow only |
| `ops/verify-project-dependency-uniqueness-20261215` | `d6ae5050a20ca4097b3a6573308a7d1b1f2b0471` | Historical verification workflow only |
| `ops/verify-project-name-admission-20261215` | `1cff0db4a592601cebc3cd2883c00474526c8365` | Historical verification workflow only |
| `ops/verify-ready-safety-hardware-20261215` | `d61a024d575540abcf9869bf236f8572fab6ebad` | Historical verification workflow only |
| `ops/verify-remaining-engineering-batch-605` | `a73bd21c79ee992af2aebdd06cb3325083e7c127` | Historical verification workflow only |
| `ops/verify-render-target-png-20261215` | `a8528ed039dfc73d44a89ab8ccb5ec1e73c6af8f` | Historical verification workflow only |
| `ops/verify-saf-017-018-20261215` | `bf1d9a218e60bf37520b0612b4f679ffb3b2fd5d` | Historical verification workflow only |
| `ops/verify-saf-017-018-current-20261215` | `a773fe4e65bb2bc3bc662586253eb99dd6e0bbcf` | Historical verification workflow only |
| `ops/verify-saf-017-validation-plan-20261215` | `d109af252d211d1ce6b3344d8643877ad0d2f7c6` | Historical verification workflow only |
| `ops/verify-saf-024-614` | `6fdc38d1700eef7071f4b6c55f3e067c4eda31e1` | Historical verification workflow only |
| `ops/verify-source-backed-task-status-20261215` | `fa6cbd6c62fb1c7a6649db6891eec912ce0d128f` | Historical verification workflow only |
| `ops/verify-source-trace-repair-20261215` | `e962900ced512f367a73ff43f493aed7390388eb` | Historical verification workflow only |
| `ops/verify-task-queue-phase-20261215` | `a78749e04381065328cb6ad0fc1fc0d4766a7fda` | Historical verification workflow only |
| `ops/verify-track-layout-restore-20261215` | `28afdafb91a284f3e920126616953c31d1899dfe` | Historical verification workflow only |
| `workstream/ctl-012-host-support-matrix` | `fe8cc2d8525c6290ffb43e98f4c85aa25d67333c` | Document integrated; newer implementation retained |
