# Superseded branch history reconciliation

Reviewed against `aff8daf8652298caa0271f9a66b581d011c6981a`; benchmark restored separately by PR #105 at `01213bdceea425eaad2f47a36eb2f8234cc263f9`. The owner requested preservation of the 22 remaining branch histories without replacing newer implementations.

## Disposition

The table records the audited branch names and exact tip commits. Their commits are retained as additional parents of a history-preservation merge. Its content tree is the benchmark-integrated main tree plus this audit record only. This is a deliberate resolution of superseded content, not a replay of every historical patch. All earlier variants remain recoverable by their original commit IDs; no old source, generated report, workflow, evidence record or requirement verdict is restored over current main.

Review compared changed paths against main, checked byte-identical retained files and known relocations, inspected superseding integrations and checked named regression coverage where relevant. These are structural and source-review findings, not proof of semantic equivalence, complete test execution, product qualification or independent acceptance.

| Original branch | Preserved tip | Review disposition |
| --- | --- | --- |
| `agent01/reconcile-source-workbench-76` | `f3bb232574cbbf918d40873b48158ba76934de16` | Source workbench superseded by expanded implementation in PR #93. |
| `agent01/workspace-main-integration` | `021edd875c5e627d595d8a27a0ea4c50a8b5c204` | Workspace routing, host and tests retained or expanded; all original named workspace tests present. |
| `agent05/architecture-topology-inspection` | `1d0928c6a1e1b525096869ca8d8d0764569988cb` | Topology inspection extracted into dedicated module and five named regression cases retained via PR #96. |
| `agent05/architecture-workbench-main` | `95b80c1989d7c2ef49e22b4731064b4b23ed73f2` | Seven non-shared workbench implementation, test and documentation files byte-identical in main; generated architecture files newer. |
| `agent05/architecture-workbench-v2` | `7ed56f8995d421b9f756c493220c9b48bf400ef7` | Seven non-shared workbench files byte-identical in main; newer architecture inventory retained. |
| `agent06/standards-offline-profile` | `e65d9e63926243600b4370cb554cf1941b12a2b4` | DBC module byte-identical after relocation; newer standards inventory and tests retained via PR #92. |
| `agent06/standards-reconciled` | `f4e3fb869d59b73bd16ca0688ab91b70103f5fd7` | DBC source and regression test byte-identical; expanded standards metadata implementation from PR #92 retained. |
| `agent09/offline-replay-viewer` | `67f34fa9516ea099cc4c585d69198daae0be1dc6` | Replay HTML and CSS byte-identical; measurement and replay implementation expanded and original named tests present. |
| `agent09/seekable-measurement-replay` | `e01f65b836fad6094ce07e14a90ae2042b493fa2` | Seekable measurement functions and named regression coverage present in current replay integration. |
| `agent12/exact-revision-qa-gate` | `04469617dc8df8fec303f0990b7d31e90dc301ee` | Exact-revision QA gate retained and expanded; original named tests present. |
| `feat/agent02-verified-runtime-closure` | `0e51690657b5e591ed97072fdb75bcc02a596a3c` | Retained-evidence verification, capture rehash, execution mode and original named tests present; newer firmware/grant profiles retained. |
| `feat/agent07-source-build-trace` | `0a83a37c54cd44e0cece7a9086df411ed961d275` | Superseded by PR #93; source workbench implementation retained and expanded. |
| `feat/agent07-workbench-integration` | `6d713ae3a18128cf30c13f260b66c9bc121c6241` | PR #93 supersedes candidate; all ten original named tests present in expanded suite. |
| `feat/studio-desktop-foundations` | `233ce65b543d6ad1eb7ef4c6016ccac888d2b314` | All 34 changed paths present; 26 byte-identical including historical evidence, geometry and licence artifacts; preserve newer overlapping files. |
| `feat/studio-project-evidence-correction` | `95bbed99628efd2518417bc55f960e176564cfe8` | All 15 changed paths present; ten byte-identical, including historical evidence and project lifecycle implementation/tests; preserve newer evidence and app integration. |
| `integration/actual-host-router-ci` | `b9e43f8a2c63437458efbd0aeb8c5ea85da29659` | Old workflow path superseded by runtime-host-router.yml with pinned upstream and retained native evidence; do not install duplicate workflow. |
| `integration/complete-native-workspace` | `db511e3eaabf10ef6f72015472548feb6f0498e9` | All changed paths present, five exact including native workspace workflow; all seven named workspace regressions retained. |
| `integration/execution-contract-reconciled` | `19c6f68009a883f282a3aaf1ec5b0db043f32d89` | Execution contracts byte-identical; all 32 original named regressions present in current expanded suite. |
| `integration/host-router-test-proof` | `cb590d5407d7a59bbbb2a8d55f0cc385356cbf44` | Historical malformed workflow superseded by corrected native-host routing workflow; do not reintroduce defective YAML. |
| `integration/replay-viewer-reconciled` | `f2fb5c57212204461ddf081cba8ca49b6b256681` | Measurement model, replay HTML/CSS and tests byte-identical; newer replay timestamp handling and documentation retained. |
| `integration/runtime-workspace-main` | `3520db28791b770247890eac278018fad99e98b8` | All changed paths present and original named workspace regressions retained; newer workspace shell and routing retained. |
| `integration/topology-evidence-safe` | `69839f665866081ebaf4387ff2bcc4c0af0c5c35` | Ten files byte-identical including topology UI/model/tests and DBC; lifecycle module byte-identical at relocated diagnostics path; overlapping newer workbench, standards and diagnostics retained. |

## Cleanup and recovery

Original branch refs have not been deleted by this integration. After merging this history-preservation PR, check each branch's exact current tip is reachable from current main and that it is not an active PR or protected/default branch before deletion. A branch that moved after review requires a fresh audit. Recover an old variant by checking out its listed commit, not by replacing main with the old tree.

No controlled task or requirement status is promoted by recording ancestry. No runtime, browser, native or acceptance test result is asserted for this audit document.
