<!-- GENERATED FILE — do not hand-edit the tables. Re-derive:
     node <generator> <repo-root> > studio/SURFACE-INVENTORY.md
     §0 and §7 are the authored sections; §1-§6 are computed from the tree. -->

# ZARC Studio — frontend use-case surface inventory

Lane L7 (studio-product), Genesis campaign, derived at base `4286b4ad343657459018ff1a55fa96d4982f25ee`.
Ownership: `studio/`, `core/`, `services/`, plus the app HTML/CSS entry surfaces they load.

This inventory is the **gate** for the rest of the lane: a surface may only be linked from the
Genesis first-run flow if it has a row here and a class in §7.

## 0. Reading this document

| question | where the answer comes from |
|---|---|
| Which documents can a user open? | §1 — HTML files in the tree, module refs counted from their markup |
| Which workspaces does the product shell expose? | §2 — every `data-page` section in `index.html` |
| Which modules exist and does the browser load them? | §3 — computed import closure |
| Which owned modules never reach a browser? | §4 — node-only or orphan, with their importers |
| Is recorded-vs-synthetic data labelled? | §6 — provenance declaration coverage per workspace |
| Is the workflow actually implemented? | §7 — authored, against the stated admission rules |

## 1. Entry documents in the tree

| document | bytes | element ids | `data-page` workspaces | module refs | eager `<script type=module>` | stylesheets |
|---|---|---|---|---|---|---|
| `index.html` | 164611 | 1006 | 11 | 127 | 5 | lab/design-tokens.css, studio/style.css, studio/nested-docking.css, studio/vehicle-live.css |
| `collaboration/collaboration.html` | 9089 | 76 | 0 | 0 | 1 | /collaboration.css |
| `examples/observability/index.html` | 5247 | 12 | 0 | 0 | 0 | — |
| `public-site/index.html` | 24200 | 7 | 0 | 0 | 0 | — |

Only `index.html` is the product. The other three are separate surfaces; see §7.3.

## 2. Workspaces exposed by the product shell

The shell navigation is generated from a single array in `studio/app.mjs` (`const pages=[…]`),
so a workspace with no `data-page` section is unreachable and vice versa. Both lists are in §5.

Column `ext` counts `<input type=file>` inside the workspace: a workflow with `ext>0` cannot
complete from a clean clone without an operator-supplied file, so it is GENESIS-CONDITIONAL by
construction. `controls` = buttons + selects + inputs declared in markup for that section.

| # | workspace | provenance class | heading in markup | controls | ext (file inputs) |
|---|---|---|---|---|---|
| 1 | `vehicle` | SYNTHETIC | Vehicle | 137 | 3 |
| 2 | `architecture` | AUTHORED | Architecture | 27 | 3 |
| 3 | `hardware` | SYNTHETIC | Hardware | 2 | 2 |
| 4 | `software` | AUTHORED | Software | 60 | 3 |
| 5 | `simulation` | SYNTHETIC | Simulation | 56 | 3 |
| 6 | `measurement` | SYNTHETIC | Measurement | 96 | 8 |
| 7 | `diagnostics` | SYNTHETIC | Diagnostics | 21 | 1 |
| 8 | `requirements` | AUTHORED | Requirements | 52 | 3 |
| 9 | `verification` | SYNTHETIC | Verification | 40 | 6 |
| 10 | `assistant` | CANDIDATE | Engineering assistant | 0 | 0 |
| 11 | `project` | AUTHORED | Project | 141 | 4 |

## 3. Owned modules (124 under `studio/`, `core/`, `services/`)

`eager:` = named directly by that HTML document. `graph (shell)` = loaded transitively by the
product. `node-only` = reached only from a Node entry point. `orphan` = reached from nowhere.
`tokens` = provenance vocabulary words that appear in the module source (not proof of display).

| module | lines | browser reach | owned importers | tokens | what the source says it is |
|---|---|---|---|---|---|
| `core/aaos-commands.mjs` | 43 | eager:index.html | `studio/aaos-bridge-session.mjs` | — | The AAOS central-ECU command vocabulary: the VHAL property table, the two dumpsys value readers, the write-admission rule and the bridge argument parser. Held in `core` s |
| `core/assistant-context.mjs` | 38 | eager:index.html | `studio/app.mjs` `studio/assistant-workspace.mjs` | — | Bounded local-only retrieval and non-safety configuration admission. |
| `core/assistant-engineering.mjs` | 136 | eager:index.html | `core/incident-assistance.mjs` `studio/assistant-workspace.mjs` | — | Deterministic engineering analysis over explicitly admitted context. No network, execution, persistence or authority to attest verification. |
| `core/assistant-model-admission.mjs` | 25 | **node-only** | `services/assistant-broker.mjs` | — | Studio's engineering-only model admission record; not a native runtime gate. Operator assertions are references to review records, not proof of authenticity. |
| `core/assistant-policy.mjs` | 91 | eager:index.html | `core/assistant-context.mjs` `core/assistant-engineering.mjs` `core/assistant-model-admission.mjs` `core/incident-assistance.mjs` | VERIFIED | Optional engineering assistant policy. No network, filesystem, execution or deployment authority. |
| `core/bus.mjs` | 97 | **node-only** | — | — | Ordered, bounded notification. Delivery is breadth-first from the queue, so a handler that publishes cannot starve the handlers that were already waiting. |
| `core/canonical-order.mjs` | 90 | eager:index.html | `core/oaif-canonical.mjs` `services/demo-c-campaign.mjs` `services/runtime-session-manager.mjs` `studio/runtime-observation.mjs` | — | The rule token the pinned conformance corpus carries with every vector that * canonicalises an object, kept in one place so a refusal message and a test can * name the sa |
| `core/clock.mjs` | 84 | eager:index.html | `core/criticality-scheduler.mjs` | — | Deterministic fixed-step time. Wall time is an input, never a source: the same sequence of deltas produces the same sequence of ticks on every host, which is what makes a |
| `core/contracts.mjs` | 1342 | eager:index.html | `core/assistant-model-admission.mjs` `core/assistant-policy.mjs` `services/oaif-compatibility.mjs` `studio/runtime-observation.mjs` | NATIVE | Budgets are deliberately generous for real documents and small enough that a malformed or hostile message is refused before it is walked. |
| `core/criticality-scheduler.mjs` | 85 | eager:index.html | `studio/criticality-panel.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `core/desktop-layout.mjs` | 89 | eager:index.html | `studio/nested-docking.mjs` | — | Presentation-only desktop layout model. No project data or native authority. |
| `core/errors.mjs` | 49 | eager:index.html | `core/bus.mjs` `core/clock.mjs` `core/contracts.mjs` `core/schema.mjs` | — | Error taxonomy for the headless core. Codes are stable strings so that a caller, a log reader and a test can agree without parsing prose. |
| `core/incident-assistance.mjs` | 45 | eager:index.html | `studio/incident-assistance-ui.mjs` | SYNTHETIC VERIFIED | SPDX-License-Identifier: Apache-2.0 |
| `core/oaif-canonical.mjs` | 445 | eager:index.html | `studio/oaif5-conformance.mjs` `studio/oaif5-contract.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `core/oaif-revision.mjs` | 86 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `core/oaif-yaml.mjs` | 490 | eager:index.html | `core/oaif-canonical.mjs` | — | Copied from `oaif/contract.py`: MAX_BYTES, MAX_DEPTH, SAFE_INT. |
| `core/portable-project-paths.mjs` | 29 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs * PRJ-016: portable directory declarations only. Never resolves or opens files. |
| `core/project-context.mjs` | 28 | eager:index.html | `core/saved-project-build.mjs` `studio/project-services.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `core/saved-project-build.mjs` | 48 | eager:index.html | `studio/project-services.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `core/schema.mjs` | 102 | **node-only** | — | — | Versioned document contracts. A document is admitted only when its name and integer version are registered, and it reaches a newer version only through a registered step. |
| `core/semantic-rename.mjs` | 56 | eager:index.html | `studio/development.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `core/source-workbench.mjs` | 302 | eager:index.html | `studio/app.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `core/workspace-selection.mjs` | 38 | eager:index.html | `studio/project-services.mjs` | — | Revision-scoped presentation selection, never an engineering write or grant. |
| `services/assistant-broker.mjs` | 130 | **node-only** | — | — | Trusted operator-only provider broker. No tool calls, file reads or execution. |
| `services/collaboration-artifacts.mjs` | 73 | **node-only** | `services/collaboration-metadata.mjs` `services/collaboration.mjs` | — | Explicitly shared engineering documents; never executable or filesystem paths. |
| `services/collaboration-credentials.mjs` | 145 | **node-only** | `services/collaboration-http.mjs` `services/sso-identity-provider.mjs` | — | Trusted-operator credential registry; no network or renderer-controlled paths. |
| `services/collaboration-http.mjs` | 160 | **node-only** | — | — | Explicit loopback test transport or configured TLS collaboration host. No runtime authority. |
| `services/collaboration-metadata.mjs` | 254 | **node-only** | `services/collaboration.mjs` `services/storage.mjs` | — | Project-scoped durable collaboration metadata. Engineering approval is not certification. |
| `services/collaboration.mjs` | 274 | **node-only** | — | VERIFIED HISTORICAL | Optional trusted-service collaboration boundary. Not a network endpoint. |
| `services/demo-c-campaign.mjs` | 314 | **node-only** | — | NATIVE | SPDX-License-Identifier: Apache-2.0 |
| `services/ecu-update-provider.mjs` | 270 | **node-only** | — | SYNTHETIC VERIFIED | SPDX-License-Identifier: Apache-2.0 |
| `services/fleet-management-surface.mjs` | 152 | **node-only** | — | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `services/oaif-compatibility.mjs` | 130 | **node-only** | — | RECORDED CANDIDATE VERIFIED | SPDX-License-Identifier: Apache-2.0 |
| `services/ota-admission.mjs` | 130 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `services/ota-deployment-surface.mjs` | 209 | **node-only** | — | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `services/runtime-bridge-transport.mjs` | 116 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `services/runtime-loopback-transport.mjs` | 87 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `services/runtime-session-manager.mjs` | 451 | **node-only** | `services/demo-c-campaign.mjs` `services/runtime-typed-communication.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `services/runtime-typed-communication.mjs` | 298 | **node-only** | `services/demo-c-campaign.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `services/sdv-placement.mjs` | 220 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `services/service-orchestration.mjs` | 622 | **node-only** | `services/sdv-placement.mjs` | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `services/sim-loopback-transport.mjs` | 128 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `services/sso-identity-provider.mjs` | 207 | **node-only** | — | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `services/storage.mjs` | 221 | **node-only** | — | — | Trusted local operator storage. No renderer, network, provider, or implicit path access. |
| `studio/aaos-bridge-session.mjs` | 88 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/analysis.mjs` | 334 | eager:index.html | `studio/app.mjs` `studio/measurement-tools.mjs` `studio/runtime.mjs` `studio/scenario-regression.mjs` | SYNTHETIC RECORDED | Local presentation calculations. No physical measurement, runtime authority or external services. |
| `studio/android-central-demo.mjs` | 53 | graph (shell) | `studio/app.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/android-central-model.mjs` | 57 | graph (shell) | `studio/android-central-demo.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/app.mjs` | 2578 | eager:index.html | — | SYNTHETIC RECORDED AUTHORED CANDIDATE IMPORTED VERIFIED SIMULATED HISTORICAL | Clean-sheet application composition. Existing engineering services are reused directly. |
| `studio/assistant-workspace.mjs` | 94 | eager:index.html | `studio/app.mjs` | — | Modern workspace; only an explicitly configured trusted host may contact a model. User-facing strings route through the shared catalog; callers may inject the active tran |
| `studio/bus-campaign.mjs` | 105 | eager:index.html | — | VERIFIED | This module is a shell entry (index.html loads it directly), so unlike the panels app.mjs mounts it has no caller that can pass `t` down. assistant-workspace.mjs:9-11 is  |
| `studio/causal-inspector.mjs` | 52 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/causal-timeline.mjs` | 85 | eager:index.html | `studio/causal-inspector.mjs` | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `studio/collaboration-launch.mjs` | 30 | eager:index.html | — | — | Optional collaboration navigation only. No project data or runtime token leaves Studio. |
| `studio/criticality-panel.mjs` | 29 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/demo-cockpit-views.mjs` | 116 | **node-only** | — | RECORDED | Declarative view descriptors for the demo shell: admitted perspective, layout shape (matching the reviewed restore path), honest coverage note and bound data sources. Pur |
| `studio/demo-shell.mjs` | 120 | **node-only** | — | SIMULATED | SPDX-License-Identifier: Apache-2.0 |
| `studio/demonstration-mode.mjs` | 143 | eager:index.html | `studio/mission-workbench.mjs` | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `studio/development.mjs` | 88 | eager:index.html | `studio/app.mjs` | — | Native development: bounded actions on the explicitly authorized pinned host. |
| `studio/digital-twin.mjs` | 261 | eager:index.html | `studio/app.mjs` | VERIFIED | SPDX-License-Identifier: Apache-2.0 |
| `studio/ecu-replacement.mjs` | 236 | eager:index.html | `studio/app.mjs` | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `studio/engineering.mjs` | 47 | eager:index.html | `studio/app.mjs` | — | Integrated project review tools; no host authority, network access, or qualification inference. |
| `studio/feature-runtime-ui.mjs` | 33 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/feature-runtime.mjs` | 151 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/fleet-rollout-ui.mjs` | 48 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/genesis-native-capture.mjs` | 163 | eager:index.html | `studio/runtime.mjs` | — | A read-only retained evidence surface, deliberately independent of the selected project, live native operation and synthetic vehicle renderer. |
| `studio/i18n-ar.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "ar". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-catalogs.mjs` | 31 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/i18n-de.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "de". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-en.mjs` | 1234 | eager:index.html | `studio/i18n-catalogs.mjs` `studio/i18n.mjs` | — | Interface catalog for "en". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-es.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "es". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-fr.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "fr". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-hi.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "hi". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-it.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "it". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-ja.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "ja". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-ko.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "ko". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-locales.mjs` | 46 | eager:index.html | `studio/i18n.mjs` | — | Values are relative to THIS file, i.e. studio/, so each names the module beside it under every host. |
| `studio/i18n-ml.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "ml". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-pt.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "pt". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-registry.mjs` | 47 | eager:index.html | `studio/i18n-ar.mjs` `studio/i18n-de.mjs` `studio/i18n-en.mjs` `studio/i18n-es.mjs` | — | Deduplicating loader: `fetcher` is invoked at most once per code, and concurrent requests for the same locale share one module fetch. A failed load is evicted so a retry  |
| `studio/i18n-zh-Hans.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "zh-Hans". Provisional engineering UI translations; not normative translations. |
| `studio/i18n-zh-Hant.mjs` | 1234 | **node-only** | `studio/i18n-catalogs.mjs` | — | Interface catalog for "zh-Hant". Provisional engineering UI translations; not normative translations. |
| `studio/i18n.mjs` | 124 | eager:index.html | `studio/app.mjs` `studio/assistant-workspace.mjs` `studio/bus-campaign.mjs` `studio/recovery-workbench.mjs` | — | Fetch one locale catalog into the store. Idempotent and deduplicated: concurrent callers for the same code share a single module fetch. |
| `studio/icons.mjs` | 83 | eager:index.html | `studio/app.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/incident-assistance-ui.mjs` | 33 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/layout-recovery.mjs` | 70 | eager:index.html | `studio/app.mjs` | — | Explicitly enabled presentation-only current-layout retention. |
| `studio/live-topology.mjs` | 91 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/measurement-tools.mjs` | 72 | eager:index.html | `studio/app.mjs` | HISTORICAL | Local analysis and annotations over admitted immutable recording snapshots. |
| `studio/mission-board.mjs` | 87 | eager:index.html | `studio/feature-runtime.mjs` `studio/mission-workbench.mjs` `studio/mission.mjs` | NATIVE | SPDX-License-Identifier: Apache-2.0 |
| `studio/mission-workbench.mjs` | 716 | eager:index.html | `studio/vehicle-live.mjs` | NATIVE |  |
| `studio/mission.mjs` | 537 | eager:index.html | `studio/demonstration-mode.mjs` `studio/mission-workbench.mjs` `studio/vehicle-live.mjs` | SYNTHETIC | Separate AAOS central-compute demonstration. Firmware labels describe the * modeled deployment, and do not imply that Android or ZARC is running here. |
| `studio/nested-docking.mjs` | 62 | eager:index.html | `studio/analysis.mjs` `studio/app.mjs` | — | Optional nested presentation workbench; existing live panels are moved, never cloned. |
| `studio/oaif-review-panel.mjs` | 173 | eager:index.html | — | RECORDED | SPDX-License-Identifier: Apache-2.0 |
| `studio/oaif5-admission-pair.mjs` | 240 | **node-only** | — | CANDIDATE | SPDX-License-Identifier: Apache-2.0 |
| `studio/oaif5-authority.mjs` | 643 | eager:index.html | `studio/oaif5-conformance.mjs` `studio/oaif5-contract.mjs` `studio/oaif5-zonal-lab.mjs` `studio/oaif5-zonal.mjs` | RECORDED | SPDX-License-Identifier: Apache-2.0 |
| `studio/oaif5-conformance.mjs` | 210 | graph (shell) | `studio/oaif5-zonal-lab.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/oaif5-contract.mjs` | 665 | eager:index.html | `studio/oaif-review-panel.mjs` `studio/oaif5-admission-pair.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/oaif5-zonal-lab.mjs` | 5353 | graph (shell) | `studio/app.mjs` | SYNTHETIC DERIVED AUTHORED CANDIDATE | SPDX-License-Identifier: Apache-2.0 |
| `studio/oaif5-zonal.mjs` | 419 | graph (shell) | `studio/oaif5-zonal-lab.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/project-services.mjs` | 377 | eager:index.html | `studio/app.mjs` | VERIFIED | Direct trusted storage/build integration for the new workbench. |
| `studio/provenance-panel.mjs` | 24 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/provenance-policy.mjs` | 73 | eager:index.html | `studio/provenance-panel.mjs` | PROVISIONAL VERIFIED HISTORICAL | SPDX-License-Identifier: Apache-2.0 |
| `studio/recovery-workbench.mjs` | 23 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/requirements.mjs` | 265 | eager:index.html | `studio/app.mjs` | VERIFIED | New local project requirement editor; no controlled baseline mutation. |
| `studio/runtime-observation.mjs` | 691 | eager:index.html | `studio/genesis-native-capture.mjs` | PROVISIONAL VERIFIED NATIVE HISTORICAL | Read-only projection of already admitted native runtime reports. No sampling, clock conversion, transport authority or qualification. |
| `studio/runtime.mjs` | 497 | eager:index.html | `studio/app.mjs` | CANDIDATE PROVISIONAL VERIFIED NATIVE | New native execution view. Direct use of the trusted host protocol, no old UI. |
| `studio/scenario-editor.mjs` | 201 | graph (shell) | `studio/virtual-simulation.mjs` | RECORDED AUTHORED SIMULATED | SPDX-License-Identifier: Apache-2.0 |
| `studio/scenario-regression.mjs` | 100 | eager:index.html | `studio/app.mjs` | SYNTHETIC VERIFIED | Local synthetic regression review. No qualification, signatures or native control. |
| `studio/scenario-worker.mjs` | 20 | graph (shell) | `studio/app.mjs` `studio/engineering.mjs` | — | Isolated synthetic scenario calculation. No host transport, filesystem or native authority. |
| `studio/scene-editor.mjs` | 263 | eager:index.html | `studio/app.mjs` | — | Scene editor panel (W1-SCENE). DOM controller for the authoritative scene document that lives inside the project (lab/scene-model.mjs via lab/domain.mjs Project). |
| `studio/scratch-recovery.mjs` | 39 | eager:index.html | `studio/app.mjs` | — | Explicit local checkpoint of configuration and source/notes only. |
| `studio/service-allocation.mjs` | 34 | eager:index.html | `studio/app.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/synthetic-observability.mjs` | 84 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/vehicle-composer-ui.mjs` | 91 | eager:index.html | `studio/vehicle-live.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/vehicle-live.mjs` | 123 | eager:index.html | — | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/vendor-contract-campaign.mjs` | 86 | eager:index.html | `studio/vendor-contract-ui.mjs` | SYNTHETIC | SPDX-License-Identifier: Apache-2.0 |
| `studio/vendor-contract-ui.mjs` | 23 | eager:index.html | `studio/mission-workbench.mjs` | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/virtual-simulation.mjs` | 362 | graph (shell) | `studio/app.mjs` | SIMULATED | SPDX-License-Identifier: Apache-2.0 |
| `studio/virtual-window.mjs` | 54 | eager:index.html | `studio/app.mjs` `studio/digital-twin.mjs` | — | Bounded continuous-scroll windows. The normal paginated native table/tree * remains available as a complete, wrapping and screen-reader-friendly alternative. |
| `studio/w2-ux-completion.mjs` | 590 | eager:index.html | `studio/app.mjs` | — | Build the admitted network-topology model from a declared project snapshot. * Nodes are ECUs; channels are declared links. |
| `studio/w3-ux-cockpit.mjs` | 432 | eager:index.html | `studio/app.mjs` | — | W3-UX engineering cockpit wiring: menu bar, console, terminal, problem explorer, test explorer, notification center, the 20 workspace perspectives and the workspace tab c |
| `studio/w4-loading-states.mjs` | 189 | eager:index.html | `studio/app.mjs` | — | Classify what a region should say. visible rows the region is about to render; required non-negative integer. |
| `studio/w4-render-surfaces.mjs` | 163 | **node-only** | — | — | SPDX-License-Identifier: Apache-2.0 |
| `studio/workspace-presets.mjs` | 18 | eager:index.html | `studio/app.mjs` | — | SPDX-License-Identifier: Apache-2.0 |

## 4. Owned modules the product shell never loads

- `core/assistant-model-admission.mjs` — **node-only** — importers: `services/assistant-broker.mjs` `tests/assistant-model-admission.test.mjs`
- `core/bus.mjs` — **node-only** — importers: `lab/asam-xil.mjs` `tests/core.test.mjs` `tools/deadlock-experiment.mjs`
- `core/oaif-revision.mjs` — **node-only** — importers: `tests/oaif-single-authority.test.mjs` `tests/oaif5-conformance.test.mjs` `tests/oaif5-zonal-lab.test.mjs` `tools/oaif-conformance-hook.mjs` `tools/oaif5-authority.mjs` `tools/oaif5-pin.mjs`
- `core/portable-project-paths.mjs` — **node-only** — importers: `cli/project-paths.mjs` `tests/project-paths.test.mjs` `tests/project-restart-recovery.test.mjs`
- `core/schema.mjs` — **node-only** — importers: `tests/core.test.mjs` `tools/project-migration.mjs`
- `services/assistant-broker.mjs` — **node-only** — importers: `desktop/main.mjs` `tests/assistant-broker.test.mjs` `tests/assistant-native-transport.test.mjs` `tests/credential-isolation-status.test.mjs`
- `services/collaboration-artifacts.mjs` — **node-only** — importers: `services/collaboration-metadata.mjs` `services/collaboration.mjs`
- `services/collaboration-credentials.mjs` — **node-only** — importers: `cli/collaboration.mjs` `services/collaboration-http.mjs` `services/sso-identity-provider.mjs` `tests/collaboration-credentials.test.mjs` `tests/credential-isolation-status.test.mjs` `tests/sso-identity-provider.test.mjs`
- `services/collaboration-http.mjs` — **node-only** — importers: `cli/collaboration.mjs` `tests/collaboration-tls.test.mjs` `tests/collaboration.test.mjs` `tests/de-secure-comms.test.mjs`
- `services/collaboration-metadata.mjs` — **node-only** — importers: `cli/collaboration.mjs` `cli/project-artifacts.mjs` `services/collaboration.mjs` `services/storage.mjs` `tests/collaboration-artifacts.test.mjs` `tests/collaboration-integrity.test.mjs` `tests/collaboration-operator.test.mjs` `tests/collaboration-tls.test.mjs` `tests/collaboration-workflows.test.mjs` `tests/de-secure-comms.test.mjs` `tests/project-artifacts.test.mjs` `tests/twin-shared-registry.test.mjs`
- `services/collaboration.mjs` — **node-only** — importers: `cli/collaboration.mjs` `tests/collaboration-artifacts.test.mjs` `tests/collaboration-integrity.test.mjs` `tests/collaboration-storage.test.mjs` `tests/collaboration-tls.test.mjs` `tests/collaboration-workflows.test.mjs` `tests/collaboration.test.mjs` `tests/de-secure-comms.test.mjs` `tests/twin-shared-registry.test.mjs`
- `services/demo-c-campaign.mjs` — **node-only** — importers: `tests/demo-c-campaign.test.mjs` `tests/demo-c-live.test.mjs` `tools/demo-c-campaign.mjs` `tools/demo-c-live.mjs`
- `services/ecu-update-provider.mjs` — **node-only** — importers: `tests/dia-019-ecu-update-provider.test.mjs`
- `services/fleet-management-surface.mjs` — **node-only** — importers: `tests/fleet-management-surface.test.mjs`
- `services/oaif-compatibility.mjs` — **node-only** — importers: `tests/oaif-compatibility.test.mjs`
- `services/ota-admission.mjs` — **node-only** — importers: `cli/ota-test-target.mjs` `tests/ota-admission.test.mjs`
- `services/ota-deployment-surface.mjs` — **node-only** — importers: `tests/ota-deployment-surface.test.mjs`
- `services/runtime-bridge-transport.mjs` — **node-only** — importers: `tests/runtime-bridge-transport.test.mjs` `tools/demo-c-campaign.mjs` `tools/demo-c-live.mjs`
- `services/runtime-loopback-transport.mjs` — **node-only** — importers: `lab/demo-environment-core.mjs` `tests/demo-c-campaign.test.mjs` `tests/demo-c-live.test.mjs` `tests/runtime-session-manager.test.mjs` `tools/demo-c-campaign.mjs` `tools/demo-c-live.mjs` `tools/w3-test-harness.mjs`
- `services/runtime-session-manager.mjs` — **node-only** — importers: `lab/demo-environment-core.mjs` `services/demo-c-campaign.mjs` `services/runtime-typed-communication.mjs` `tests/de-swa-apps.test.mjs` `tests/runtime-bridge-transport.test.mjs` `tests/runtime-session-manager.test.mjs` `tests/runtime-typed-communication.test.mjs` `tools/demo-c-live.mjs` `tools/w3-test-harness.mjs`
- `services/runtime-typed-communication.mjs` — **node-only** — importers: `services/demo-c-campaign.mjs` `tests/de-swa-discovery.test.mjs` `tests/runtime-typed-communication.test.mjs`
- `services/sdv-placement.mjs` — **node-only** — importers: `tests/sdv-placement.test.mjs`
- `services/service-orchestration.mjs` — **node-only** — importers: `examples/virtual-lab/supervisor.mjs` `services/sdv-placement.mjs` `tests/sdv-placement.test.mjs` `tests/service-orchestration.test.mjs`
- `services/sim-loopback-transport.mjs` — **node-only** — importers: `tests/de-sim-remote.test.mjs`
- `services/sso-identity-provider.mjs` — **node-only** — importers: `tests/sso-identity-provider.test.mjs`
- `services/storage.mjs` — **node-only** — importers: `cli/collaboration.mjs` `cli/project-autosave.mjs` `cli/project-watch.mjs` `cli/workspace.mjs` `desktop/main.mjs` `desktop/native-shell.mjs` `tests/collaboration-artifacts.test.mjs` `tests/collaboration-deployment.test.mjs` `tests/collaboration-operator.test.mjs` `tests/collaboration-storage.test.mjs` `tests/collaboration-tls.test.mjs` `tests/collaboration-workflows.test.mjs` `tests/de-secure-comms.test.mjs` `tests/project-autosave.test.mjs` `tests/project-restart-recovery.test.mjs` `tests/project-watch.test.mjs` `tests/runtime-workspace.test.mjs` `tests/storage.test.mjs` `tests/workspace-persistence-scope.test.mjs` `tools/wp08-collaboration-browser.mjs`
- `studio/demo-cockpit-views.mjs` — **node-only** — importers: `tests/demo-cockpit-views.test.mjs`
- `studio/demo-shell.mjs` — **node-only** — importers: `tests/demo-shell.test.mjs` `tests/render-loop-guard.test.mjs` `tools/demo-shell-server.mjs`
- `studio/i18n-ar.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-catalogs.mjs` — **node-only** — importers: `tests/assistant-credential-placement.test.mjs` `tests/c01-desktop-workspace-i18n.test.mjs` `tests/e2e/ui-features-e2e.test.mjs` `tests/empty-state-guidance.test.mjs` `tests/graphics-quality-control.test.mjs` `tests/graphics-runtime-engine.test.mjs` `tests/i18n-browser.test.mjs` `tests/i18n-split-parity.test.mjs` `tests/i18n-usage.test.mjs` `tests/i18n-visible-coverage.test.mjs` `tests/i18n.test.mjs` `tests/next-studio.test.mjs` `tests/onboarding-next-step.test.mjs` `tests/w4-loading-states.test.mjs` `tests/wp06-localized-controls.test.mjs`
- `studio/i18n-de.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-es.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-fr.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-hi.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-it.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-ja.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-ko.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-ml.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-pt.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-zh-Hans.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/i18n-zh-Hant.mjs` — **node-only** — importers: `studio/i18n-catalogs.mjs`
- `studio/oaif5-admission-pair.mjs` — **node-only** — importers: `tests/wp13-paired-admission.test.mjs`
- `studio/w4-render-surfaces.mjs` — **node-only** — importers: `tests/w4-render-surfaces.test.mjs`

## 5. Counts

- owned modules: 124 (studio 80, core 23, services 21)
- reachable from the product shell: 81; not reachable: 43
- shell workspaces: 11 — vehicle, architecture, hardware, software, simulation, measurement, diagnostics, requirements, verification, assistant, project
- shell element ids: 1006; shell module refs: 127 (eager scripts 5)
- shell nav array in `studio/app.mjs` (`const pages=[…]`): 11 — vehicle, architecture, hardware, software, simulation, measurement, diagnostics, requirements, verification, project, assistant
- nav array vs markup sections: same set, DIFFERENT ORDER — nav: vehicle, architecture, hardware, software, simulation, measurement, diagnostics, requirements, verification, project, assistant / markup: vehicle, architecture, hardware, software, simulation, measurement, diagnostics, requirements, verification, assistant, project
- `pageLabel` lookup objects in `studio/app.mjs`: 0 (workspace names come from the i18n catalog, not from markup)

## 6. Provenance-label coverage per workspace (Studio #875)

A **data-bearing surface** is an element whose id names a result container (table, rows,
preview, report, output, status, list, series, samples, graph, chart, matrix, inventory,
result) inside a `data-page` workspace. It is **own-declared** when it carries
`data-provenance` itself, **region-declared** when a nearer ancestor region inside the same
workspace declares it, and **workspace-inherited** when only the workspace section declares
a class. `renderProvenanceChips()` in `studio/app.mjs` turns every declaration into a visible
text chip, so declared = rendered, not declared = silent.

| workspace | workspace class | own-declared | region-declared | workspace-inherited | undeclared |
|---|---|---|---|---|---|
| `vehicle` | SYNTHETIC | 0 | 0 | 13 | 0 |
| `architecture` | AUTHORED | 2 | 4 | 15 | 0 |
| `hardware` | SYNTHETIC | 0 | 0 | 1 | 0 |
| `software` | AUTHORED | 0 | 0 | 16 | 0 |
| `simulation` | SYNTHETIC | 2 | 13 | 0 | 0 |
| `measurement` | SYNTHETIC | 2 | 12 | 15 | 0 |
| `diagnostics` | SYNTHETIC | 2 | 2 | 7 | 0 |
| `requirements` | AUTHORED | 0 | 5 | 9 | 0 |
| `verification` | SYNTHETIC | 1 | 12 | 3 | 0 |
| `assistant` | CANDIDATE | 0 | 0 | 0 | 0 |
| `project` | AUTHORED | 5 | 44 | 4 | 0 |

- data-bearing surfaces with **no** provenance declaration in scope: none

## 7. Release classification (authored)

Classes: **GENESIS-CORE** (shell-reachable, completes on the declared synthetic reference
project), **GENESIS-CONDITIONAL** (completes only with an operator file or a loopback host),
**SUPPORTING** (infrastructure), **NON-PRODUCT** (never reaches the browser product).

Admission rule for the first-run flow: a step is offered only when the control it drives
exists in `index.html` and is not permanently disabled. A screen that renders but cannot
complete is reported as partial here and is NOT linked from the guided flow.

### 7.1 The product shell (one document, eleven workspaces)

`index.html` is the whole product: 11 `data-page` workspaces, 5 eager module scripts
(`studio/app.mjs`, `collaboration-launch.mjs`, `oaif-review-panel.mjs`, `bus-campaign.mjs`,
`vehicle-live.mjs`) plus modulepreload hints. Navigation is a rail of exactly those 11,
generated from `const pages=[…]` in `studio/app.mjs`. There is no router and no second page:
a module that "is a screen" is a panel mounted into one of these 11 sections.

| workspace | entry point | what actually happens | data origin | release class |
|---|---|---|---|---|
| `vehicle` | nav rail; Quick start `quickVehicle` | digital-twin viewport, twin overlay, scene editor, geometry groups, image capture | synthetic reference vehicle (declared) | GENESIS-CORE |
| `architecture` | nav rail | E/E graph of declared ECUs and links, service allocation, ECU replacement, OAIF mapping exports | authored declarations | GENESIS-CORE |
| `hardware` | nav rail | virtual target inventory through the loopback provider; 2 controls in markup, remainder runtime-mounted | provider-dependent | GENESIS-CONDITIONAL |
| `software` | nav rail | local source documents, compiler diagnostics, admitted toolchain runs | authored source; execution needs a host | GENESIS-CONDITIONAL |
| `simulation` | nav rail; `quickSimulation` | reference fixed-step simulation, capture, native connect, mixed-protocol ticks | synthetic by default; `nativeConnect` conditional | GENESIS-CORE (native part CONDITIONAL) |
| `measurement` | nav rail; `quickMeasure` | recorded signal tables, replay, calibration, OAIF review | RECORDED (operator file) or synthetic capture | GENESIS-CONDITIONAL |
| `diagnostics` | nav rail | diagnostic session model, DTC review, health read | synthetic session + supplied dataset | GENESIS-CONDITIONAL |
| `requirements` | nav rail | requirement register trace, draft authoring, evidence gaps | authored register export or local draft | GENESIS-CORE (draft path) |
| `verification` | nav rail | scenario run, regression compare, evidence export | synthetic scenario | GENESIS-CORE |
| `assistant` | nav rail | engineering assistant over admitted local context; 0 controls in markup (fully runtime-mounted) | local context only; class CANDIDATE | GENESIS-CONDITIONAL |
| `project` | nav rail | project lifecycle, artifacts, revisions, portable session, workspace export | authored project | GENESIS-CORE |

### 7.2 Guided flows that already exist

- **Demo Center** (`#demoCenterOpen`; implemented in `studio/app.mjs`, catalog in
  `studio/ecu-replacement.mjs`): 25 guides; guide `05` runs the FLAGSHIP Genesis journey
  (digital twin -> E/E architecture -> interface mapping -> simulation -> ECU replacement ->
  measurement -> regression verification -> evidence export -> restore).
- **Quick start** dialog (`#quickStart`): five journeys that navigate only.
- **Next step** strip (`#nextStep`, `nextStepRules` in `studio/app.mjs`): one state-derived
  next action, including the first-visit prompt at Quick start.
- **Mission workbench** (`studio/mission-workbench.mjs`, eager, reached from the vehicle-live
  strip): AAOS central-compute panels — causal inspector/timeline, criticality panel, synthetic
  observability, fleet rollout UI, incident assistance, recovery workbench, live topology,
  vendor contract UI, provenance panel, demonstration mode, feature runtime UI, AAOS bridge
  session. These are **secondary surfaces**, not workspaces: they are absent from the nav rail.

### 7.3 Non-product surfaces

- `public-site/index.html` — information site, separate workflow, loads no Studio module.
- `collaboration/collaboration.html` — collaboration surface; 1 eager module, no workspace.
- `examples/observability/index.html` — static example page, 0 module refs.
- `studio/demo-shell.mjs`, `studio/demo-cockpit-views.mjs`, `studio/oaif5-admission-pair.mjs`,
  `studio/w4-render-surfaces.mjs` — node-only (served by `tools/demo-shell-server.mjs` or
  asserted by tests); NOT reachable from the product shell. See §4.

## 8. Guided-flow wiring audit (computed)

Every `{page, control}` route in `DEMOS` and `FLAGSHIP` was resolved against the ids declared
in `index.html` and against string literals in `studio/*.mjs` (runtime-created ids). A route
that resolves to neither would be a step the guided flow cannot complete.

- guides: 25; flagship steps: 20; total routes: 94
- routes resolving to an id declared in `index.html`: 94
- routes resolving only to a runtime-created id string in `studio/`: 0
- **routes pointing at nothing (dead steps): 0**

## Appendix A. The generator, embedded so this document is self-re-derivable

No generator was added under `studio/`, `core/` or `services/`: `architecture/boundaries.json
declares `studio/*.mjs` and `core/*.mjs` as layer members, and
`docs/architecture-boundaries.md` publishes the member list, so any new module there strands a
publication this lane does not own (L8 owns `docs/`). The source is therefore carried inline.
Extract and run it with:

```sh
awk '/^\/\/ BEGIN-GENERATOR$/{f=1;next} /^\/\/ END-GENERATOR$/{f=0} f' \
  studio/SURFACE-INVENTORY.md | sed '^```/d' > /tmp/l7-surface-inventory.mjs
node /tmp/l7-surface-inventory.mjs . | diff - studio/SURFACE-INVENTORY.md
```

// BEGIN-GENERATOR
```js
/* ZARC Studio — frontend use-case surface inventory generator.
   Read-only: it parses the tree and prints Markdown to stdout. It writes nothing.

     node tools-ish/l7-surface-inventory.mjs <repo-root> > studio/SURFACE-INVENTORY.md

   WHAT IT MEASURES. The four HTML entry documents, the ES module graph each one loads (static
   `import`, dynamic `import()`, and `new Worker('…mjs')`), and the static text of every module under
   studio/, core/ and services/. Reachability is computed, not asserted: a module is `eager` when an
   HTML document names it, `graph (shell)` when the shell reaches it transitively, `node-only` when
   only tools/, cli/, desktop/, tests/, runtime/, diagnostics/ or examples/ reach it, and `orphan`
   when nothing does.

   WHAT IT DOES NOT PROVE. Static reachability is not functional completeness: a module can be loaded
   by the shell and still present a control that is permanently disabled, and a disabled control is not
   a use case. That distinction is made in §7, by hand, against the rules stated there. */
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {dirname,resolve,relative,join} from 'node:path';

const ROOT=resolve(process.argv[2]||process.cwd());
const rel=p=>relative(ROOT,p).split('\\').join('/');
const OWNER_DIRS=['studio','core','services'];
const SCAN_DIRS=['studio','core','services','lab','ui','runtime','contracts','requirements','diagnostics','desktop','cli','tools','examples','tests'];

function walk(dir,out){let es;try{es=readdirSync(dir,{withFileTypes:true})}catch{return out}
  for(const e of es){if(e.name==='.git'||e.name==='node_modules'||e.name==='sdk')continue;
    const p=join(dir,e.name);
    if(e.isDirectory())walk(p,out);else if(e.name.endsWith('.mjs'))out.push(rel(p));}
  return out;}
const modules=new Set(walk(ROOT,[]).filter(f=>SCAN_DIRS.some(d=>f.startsWith(d+'/'))));
const owned=[...modules].filter(f=>OWNER_DIRS.some(d=>f.startsWith(d+'/'))).sort();

const SPEC_RE=/(?:import|export)\s[^'";]{0,600}?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|[\s;()])(?:import|export)\s+['"]([^'"]+)['"]/g;
const WORKER_RE=/new (?:Shared)?Worker\(\s*(?:new URL\(\s*)?['"]([^'"]+\.mjs)['"]/g;
function specs(file){let src;try{src=readFileSync(join(ROOT,file),'utf8')}catch{return{src:'',static:[],dynamic:[]}}
  const st=[],dy=[];let m;
  SPEC_RE.lastIndex=0;while((m=SPEC_RE.exec(src))){const s=m[1]||m[2]||m[3];if(s)st.push(s)}
  WORKER_RE.lastIndex=0;while((m=WORKER_RE.exec(src)))dy.push(m[1]);
  return{src,static:st,dynamic:dy};}
function resolveSpec(from,spec){
  const r=spec.startsWith('.')?relative(ROOT,resolve(dirname(join(ROOT,from)),spec)).split('\\').join('/'):spec;
  return modules.has(r)?r:null;}

const deps=new Map(),rdeps=new Map();
for(const f of modules){const s=specs(f);const d=[...new Set([...s.static,...s.dynamic].map(x=>resolveSpec(f,x)).filter(Boolean))];
  deps.set(f,d);for(const x of d){if(!rdeps.has(x))rdeps.set(x,new Set());rdeps.get(x).add(f)}}

const docs=[];
for(const doc of ['index.html','collaboration/collaboration.html','examples/observability/index.html','public-site/index.html']){
  if(!existsSync(join(ROOT,doc)))continue;
  const h=readFileSync(join(ROOT,doc),'utf8');
  const mods=[...new Set([...h.matchAll(/(?:src|href)="([^"]+\.mjs)"/g)].map(m=>resolveSpec(doc,m[1])).filter(Boolean))];
  const css=[...new Set([...h.matchAll(/<link[^>]*href="([^"]+\.css)"/g)].map(m=>m[1]))];
  const scripts=[...new Set([...h.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+\.mjs)"/g)].map(m=>m[1]))];
  const pages=[...new Set([...h.matchAll(/data-page="([^"]+)"/g)].map(m=>m[1]))];
  docs.push({doc,bytes:h.length,mods,css,scripts,pages,
    ids:[...new Set([...h.matchAll(/id="([A-Za-z0-9_-]+)"/g)].map(m=>m[1]))]});
}
function closure(seeds){const seen=new Set(),q=[...seeds];while(q.length){const f=q.pop();if(seen.has(f))continue;seen.add(f);for(const d of deps.get(f)??[])if(!seen.has(d))q.push(d)}return seen}
const byDoc=new Map(docs.map(d=>[d.doc,{direct:new Set(d.mods),closure:closure(d.mods)}]));
const nodeSeeds=[...modules].filter(f=>/^(tools|cli|desktop|tests|examples|runtime|diagnostics)\//.test(f));
const nodeClosure=closure(nodeSeeds);

const shell=docs.find(d=>d.doc==='index.html')||{ids:[],mods:[],bytes:0};
const shellHtml=existsSync(join(ROOT,'index.html'))?readFileSync(join(ROOT,'index.html'),'utf8'):'';
const pages=[...shellHtml.matchAll(/<section([^>]*data-page="([^"]+)"[^>]*)>/g)].map(m=>{
  const attrs=m[1];const g=re=>{const x=attrs.match(re);return x?x[1]:''};
  return {page:m[2],start:m.index,cls:g(/data-provenance="([^"]+)"/)||'NONE'};});

const sortedPages=[...pages].sort((a,b)=>a.start-b.start);
pages.length=0;pages.push(...sortedPages);
const PROV_TOKENS=['SYNTHETIC','RECORDED','DERIVED','AUTHORED','CANDIDATE','IMPORTED','PROVISIONAL','VERIFIED','NATIVE','SIMULATED','HISTORICAL'];
function describe(file){const {src}=specs(file);
  const c=src.match(/\/\*+([\s\S]{0,900}?)\*\//);
  const first=(c?c[1]:(src.match(/^\/\/(.{0,300})/)?.[1]||'')).replace(/\s+/g,' ').replace(/^\*?\s*/,'').trim();
  return {prov:PROV_TOKENS.filter(t=>src.includes(t)),
    io:/fetch\(|WebSocket|localStorage|indexedDB/.test(src),
    lines:src.split('\n').length,summary:first.split(/(?<=[.!?])\s/).slice(0,2).join(' ').slice(0,170)};}

const out=[];
out.push('<!-- GENERATED FILE — do not hand-edit the tables. Re-derive:');
out.push('     node <generator> <repo-root> > studio/SURFACE-INVENTORY.md');
out.push('     §0 and §7 are the authored sections; §1-§6 are computed from the tree. -->');
out.push('');
out.push('# ZARC Studio — frontend use-case surface inventory');
out.push('');
out.push('Lane L7 (studio-product), Genesis campaign, derived at base `4286b4ad343657459018ff1a55fa96d4982f25ee`.');
out.push('Ownership: `studio/`, `core/`, `services/`, plus the app HTML/CSS entry surfaces they load.');
out.push('');
out.push('This inventory is the **gate** for the rest of the lane: a surface may only be linked from the');
out.push('Genesis first-run flow if it has a row here and a class in §7.');
out.push('');
out.push('## 0. Reading this document');
out.push('');
out.push('| question | where the answer comes from |');
out.push('|---|---|');
out.push('| Which documents can a user open? | §1 — HTML files in the tree, module refs counted from their markup |');
out.push('| Which workspaces does the product shell expose? | §2 — every `data-page` section in `index.html` |');
out.push('| Which modules exist and does the browser load them? | §3 — computed import closure |');
out.push('| Which owned modules never reach a browser? | §4 — node-only or orphan, with their importers |');
out.push('| Is recorded-vs-synthetic data labelled? | §6 — provenance declaration coverage per workspace |');
out.push('| Is the workflow actually implemented? | §7 — authored, against the stated admission rules |');
out.push('');
out.push('## 1. Entry documents in the tree');
out.push('');
out.push('| document | bytes | element ids | `data-page` workspaces | module refs | eager `<script type=module>` | stylesheets |');
out.push('|---|---|---|---|---|---|---|');
for(const d of docs)out.push('| `'+d.doc+'` | '+d.bytes+' | '+d.ids.length+' | '+d.pages.length+' | '+d.mods.length+' | '+d.scripts.length+' | '+(d.css.join(', ')||'—')+' |');
out.push('');
out.push('Only `index.html` is the product. The other three are separate surfaces; see §7.3.');
out.push('');
out.push('## 2. Workspaces exposed by the product shell');
out.push('');
out.push('The shell navigation is generated from a single array in `studio/app.mjs` (`const pages=[…]`),');
out.push('so a workspace with no `data-page` section is unreachable and vice versa. Both lists are in §5.');
out.push('');
out.push('Column `ext` counts `<input type=file>` inside the workspace: a workflow with `ext>0` cannot');
out.push('complete from a clean clone without an operator-supplied file, so it is GENESIS-CONDITIONAL by');
out.push('construction. `controls` = buttons + selects + inputs declared in markup for that section.');
out.push('');
out.push('| # | workspace | provenance class | heading in markup | controls | ext (file inputs) |');
out.push('|---|---|---|---|---|---|');
pages.forEach((p,i)=>{
  const next=sortedPages[i+1];
  const body=shellHtml.slice(p.start,next===undefined?shellHtml.length:next.start);
  const ctl=(body.match(/<(button|select|input)\b/g)||[]).length;
  const ext=(body.match(/<input[^>]*type="file"/g)||[]).length;
  const h1=(body.match(/<h1[^>]*>([\s\S]{0,160}?)<\/h1>/)||[,''])[1].replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
  out.push('| '+(i+1)+' | `'+p.page+'` | '+p.cls+' | '+(h1||'—')+' | '+ctl+' | '+ext+' |');});
out.push('');
out.push('## 3. Owned modules ('+owned.length+' under `studio/`, `core/`, `services/`)');
out.push('');
out.push('`eager:` = named directly by that HTML document. `graph (shell)` = loaded transitively by the');
out.push('product. `node-only` = reached only from a Node entry point. `orphan` = reached from nowhere.');
out.push('`tokens` = provenance vocabulary words that appear in the module source (not proof of display).');
out.push('');
out.push('| module | lines | browser reach | owned importers | tokens | what the source says it is |');
out.push('|---|---|---|---|---|---|');
for(const f of owned){
  const mk=describe(f);
  const inDoc=docs.filter(d=>byDoc.get(d.doc).direct.has(f)).map(d=>'eager:'+d.doc.replace('/index.html','/'));
  const reach=inDoc.length?inDoc.join(' '):(byDoc.get('index.html').closure.has(f)?'graph (shell)':(nodeClosure.has(f)?'**node-only**':'**orphan**'));
  const imOwned=[...(rdeps.get(f)??[])].filter(x=>owned.includes(x)).sort().slice(0,4);
  out.push('| `'+f+'` | '+mk.lines+' | '+reach+' | '+(imOwned.map(x=>'`'+x+'`').join(' ')||'—')+' | '+(mk.prov.join(' ')||'—')+' | '+mk.summary.replace(/\|/g,'\\|')+' |');
}
out.push('');
out.push('## 4. Owned modules the product shell never loads');
out.push('');
for(const f of owned){if(!byDoc.get('index.html').closure.has(f)&&!docs.some(d=>byDoc.get(d.doc).direct.has(f))){
  const im=[...(rdeps.get(f)??[])];
  out.push('- `'+f+'` — **'+(nodeClosure.has(f)?'node-only':'orphan')+'** — importers: '+(im.map(x=>'`'+x+'`').join(' ')||'**none**'));}}
out.push('');
out.push('## 5. Counts');
out.push('');
const shellCount=owned.filter(f=>byDoc.get('index.html').closure.has(f)||docs.some(d=>byDoc.get(d.doc).direct.has(f))).length;
out.push('- owned modules: '+owned.length+' (studio '+owned.filter(f=>f.startsWith('studio/')).length+
  ', core '+owned.filter(f=>f.startsWith('core/')).length+', services '+owned.filter(f=>f.startsWith('services/')).length+')');
out.push('- reachable from the product shell: '+shellCount+'; not reachable: '+(owned.length-shellCount));
out.push('- shell workspaces: '+pages.length+' — '+pages.map(p=>p.page).join(', '));
out.push('- shell element ids: '+shell.ids.length+'; shell module refs: '+shell.mods.length+' (eager scripts '+shell.scripts.length+')');
const appSrc=readFileSync(join(ROOT,'studio/app.mjs'),'utf8');
const navArray=[...((appSrc.match(/const pages=\[([^\]]+)\]/)||[,'',''])[1].matchAll(/'([^']+)'/g))].map(m=>m[1]);
const htmlPages=pages.map(p=>p.page);
out.push('- shell nav array in `studio/app.mjs` (`const pages=[…]`): '+navArray.length+' — '+navArray.join(', '));
const sameSet=navArray.length===htmlPages.length&&navArray.every(x=>htmlPages.includes(x));
out.push('- nav array vs markup sections: '+(navArray.join(',')===htmlPages.join(',')?'identical, same order':
  (sameSet?'same set, DIFFERENT ORDER — nav: '+navArray.join(', ')+' / markup: '+htmlPages.join(', ')
   :'DIVERGENT — only in nav: ['+navArray.filter(x=>!htmlPages.includes(x)).join(', ')+']; only in markup: ['+htmlPages.filter(x=>!navArray.includes(x)).join(', ')+']')));
const labels=[...appSrc.matchAll(/const pageLabels?=\{([^}]+)\}/g)];
out.push('- `pageLabel` lookup objects in `studio/app.mjs`: '+labels.length+' (workspace names come from the i18n catalog, not from markup)');
out.push('');
out.push('## 6. Provenance-label coverage per workspace (Studio #875)');
out.push('');
out.push('A **data-bearing surface** is an element whose id names a result container (table, rows,');
out.push('preview, report, output, status, list, series, samples, graph, chart, matrix, inventory,');
out.push('result) inside a `data-page` workspace. It is **own-declared** when it carries');
out.push('`data-provenance` itself, **region-declared** when a nearer ancestor region inside the same');
out.push('workspace declares it, and **workspace-inherited** when only the workspace section declares');
out.push('a class. `renderProvenanceChips()` in `studio/app.mjs` turns every declaration into a visible');
out.push('text chip, so declared = rendered, not declared = silent.');
out.push('');
const tagRe=/<(\w+)([^>]*\bid="([A-Za-z0-9_-]+)"[^>]*)>/g;
const provStarts=new Map();
const flat=[];let tm;
while((tm=tagRe.exec(shellHtml)))flat.push({tag:tm[1],attrs:tm[2],id:tm[3],start:tm.index});
for(const e of flat){const p=e.attrs.match(/data-provenance="([^"]+)"/);if(p)provStarts.set(e.start,{v:p[1],id:e.id})}
function pageOf(idx){let cur=null;for(const s of sortedPages)if(s.start<=idx)cur=s;return cur}
const DATA_ID=/(table|rows|preview|report|output|status|list|series|samples|graph|chart|matrix|inventory|result)/i;
const tally={};
for(const e of flat){
  if(!DATA_ID.test(e.id))continue;
  const pg=pageOf(e.start);if(!pg)continue;
  const t=tally[pg.page]=tally[pg.page]||{own:0,region:0,inherited:0,none:0,noneIds:[]};
  if(/data-provenance=/.test(e.attrs)){t.own++;continue}
  const nearer=[...provStarts.keys()].filter(s=>s<=e.start&&s>pg.start).sort((a,b)=>b-a)[0];
  if(nearer!==undefined){t.region++;continue}
  if(pg.cls!=='NONE'){t.inherited++}else{t.none++;t.noneIds.push(e.id)}}
out.push('| workspace | workspace class | own-declared | region-declared | workspace-inherited | undeclared |');
out.push('|---|---|---|---|---|---|');
for(const p of pages){const t=tally[p.page]||{own:0,region:0,inherited:0,none:0,noneIds:[]};
  out.push('| `'+p.page+'` | '+p.cls+' | '+t.own+' | '+t.region+' | '+t.inherited+' | '+(t.none||'0')+' |');}
const gapIds=Object.entries(tally).filter(([,t])=>t.noneIds.length).map(([w,t])=>w+': '+t.noneIds.map(x=>'`'+x+'`').join(', '));
out.push('');
out.push('- data-bearing surfaces with **no** provenance declaration in scope: '+
  (gapIds.length?gapIds.join('; '):'none'));
out.push('');
out.push('## 7. Release classification (authored)');
out.push('');
out.push('Classes: **GENESIS-CORE** (shell-reachable, completes on the declared synthetic reference');
out.push('project), **GENESIS-CONDITIONAL** (completes only with an operator file or a loopback host),');
out.push('**SUPPORTING** (infrastructure), **NON-PRODUCT** (never reaches the browser product).');
out.push('');
out.push('Admission rule for the first-run flow: a step is offered only when the control it drives');
out.push('exists in `index.html` and is not permanently disabled. A screen that renders but cannot');
out.push('complete is reported as partial here and is NOT linked from the guided flow.');
out.push('');
out.push('### 7.1 The product shell (one document, eleven workspaces)');
out.push('');
out.push('`index.html` is the whole product: 11 `data-page` workspaces, 5 eager module scripts');
out.push('(`studio/app.mjs`, `collaboration-launch.mjs`, `oaif-review-panel.mjs`, `bus-campaign.mjs`,');
out.push('`vehicle-live.mjs`) plus modulepreload hints. Navigation is a rail of exactly those 11,');
out.push('generated from `const pages=[…]` in `studio/app.mjs`. There is no router and no second page:');
out.push('a module that "is a screen" is a panel mounted into one of these 11 sections.');
out.push('');
out.push('| workspace | entry point | what actually happens | data origin | release class |');
out.push('|---|---|---|---|---|');
out.push('| `vehicle` | nav rail; Quick start `quickVehicle` | digital-twin viewport, twin overlay, scene editor, geometry groups, image capture | synthetic reference vehicle (declared) | GENESIS-CORE |');
out.push('| `architecture` | nav rail | E/E graph of declared ECUs and links, service allocation, ECU replacement, OAIF mapping exports | authored declarations | GENESIS-CORE |');
out.push('| `hardware` | nav rail | virtual target inventory through the loopback provider; 2 controls in markup, remainder runtime-mounted | provider-dependent | GENESIS-CONDITIONAL |');
out.push('| `software` | nav rail | local source documents, compiler diagnostics, admitted toolchain runs | authored source; execution needs a host | GENESIS-CONDITIONAL |');
out.push('| `simulation` | nav rail; `quickSimulation` | reference fixed-step simulation, capture, native connect, mixed-protocol ticks | synthetic by default; `nativeConnect` conditional | GENESIS-CORE (native part CONDITIONAL) |');
out.push('| `measurement` | nav rail; `quickMeasure` | recorded signal tables, replay, calibration, OAIF review | RECORDED (operator file) or synthetic capture | GENESIS-CONDITIONAL |');
out.push('| `diagnostics` | nav rail | diagnostic session model, DTC review, health read | synthetic session + supplied dataset | GENESIS-CONDITIONAL |');
out.push('| `requirements` | nav rail | requirement register trace, draft authoring, evidence gaps | authored register export or local draft | GENESIS-CORE (draft path) |');
out.push('| `verification` | nav rail | scenario run, regression compare, evidence export | synthetic scenario | GENESIS-CORE |');
out.push('| `assistant` | nav rail | engineering assistant over admitted local context; 0 controls in markup (fully runtime-mounted) | local context only; class CANDIDATE | GENESIS-CONDITIONAL |');
out.push('| `project` | nav rail | project lifecycle, artifacts, revisions, portable session, workspace export | authored project | GENESIS-CORE |');
out.push('');
out.push('### 7.2 Guided flows that already exist');
out.push('');
out.push('- **Demo Center** (`#demoCenterOpen`; implemented in `studio/app.mjs`, catalog in');
out.push('  `studio/ecu-replacement.mjs`): 25 guides; guide `05` runs the FLAGSHIP Genesis journey');
out.push('  (digital twin -> E/E architecture -> interface mapping -> simulation -> ECU replacement ->');
out.push('  measurement -> regression verification -> evidence export -> restore).');
out.push('- **Quick start** dialog (`#quickStart`): five journeys that navigate only.');
out.push('- **Next step** strip (`#nextStep`, `nextStepRules` in `studio/app.mjs`): one state-derived');
out.push('  next action, including the first-visit prompt at Quick start.');
out.push('- **Mission workbench** (`studio/mission-workbench.mjs`, eager, reached from the vehicle-live');
out.push('  strip): AAOS central-compute panels — causal inspector/timeline, criticality panel, synthetic');
out.push('  observability, fleet rollout UI, incident assistance, recovery workbench, live topology,');
out.push('  vendor contract UI, provenance panel, demonstration mode, feature runtime UI, AAOS bridge');
out.push('  session. These are **secondary surfaces**, not workspaces: they are absent from the nav rail.');
out.push('');
out.push('### 7.3 Non-product surfaces');
out.push('');
out.push('- `public-site/index.html` — information site, separate workflow, loads no Studio module.');
out.push('- `collaboration/collaboration.html` — collaboration surface; 1 eager module, no workspace.');
out.push('- `examples/observability/index.html` — static example page, 0 module refs.');
out.push('- `studio/demo-shell.mjs`, `studio/demo-cockpit-views.mjs`, `studio/oaif5-admission-pair.mjs`,');
out.push('  `studio/w4-render-surfaces.mjs` — node-only (served by `tools/demo-shell-server.mjs` or');
out.push('  asserted by tests); NOT reachable from the product shell. See §4.');
out.push('');
out.push('## 8. Guided-flow wiring audit (computed)');
out.push('');
out.push('Every `{page, control}` route in `DEMOS` and `FLAGSHIP` was resolved against the ids declared');
out.push('in `index.html` and against string literals in `studio/*.mjs` (runtime-created ids). A route');
out.push('that resolves to neither would be a step the guided flow cannot complete.');
out.push('');
try{
  const {pathToFileURL}=await import('node:url');
  const ecu=await import(pathToFileURL(join(ROOT,'studio/ecu-replacement.mjs')).href);
  const idset=new Set(flat.map(f=>f.id));
  const studioText=owned.filter(f=>f.startsWith('studio/')).map(f=>specs(f).src).join('');
  let dead=0,runtime=0,ok=0,total=0;const deadList=[];
  const allRoutes=[...ecu.DEMOS.map(d=>({n:'guide '+d.id,r:d.routes})),{n:'FLAGSHIP',r:ecu.FLAGSHIP}];
  for(const g of allRoutes)for(const r of g.r){total++;
    if(idset.has(r.control))ok++;
    else if(studioText.includes("'"+r.control+"'"))runtime++;
    else{dead++;deadList.push(g.n+' -> '+r.page+'/'+r.control);}}
  out.push('- guides: '+ecu.DEMOS.length+'; flagship steps: '+ecu.FLAGSHIP.length+'; total routes: '+total);
  out.push('- routes resolving to an id declared in `index.html`: '+ok);
  out.push('- routes resolving only to a runtime-created id string in `studio/`: '+runtime);
  out.push('- **routes pointing at nothing (dead steps): '+dead+'**'+(deadList.length?' — '+deadList.join(', '):''));
}catch(e){out.push('- route audit unavailable: '+String(e.message).slice(0,200))}
out.push('');
out.push('## Appendix A. The generator, embedded so this document is self-re-derivable');
out.push('');
out.push('No generator was added under `studio/`, `core/` or `services/`: `architecture/boundaries.json');
out.push('declares `studio/*.mjs` and `core/*.mjs` as layer members, and');
out.push('`docs/architecture-boundaries.md` publishes the member list, so any new module there strands a');
out.push('publication this lane does not own (L8 owns `docs/`). The source is therefore carried inline.');
out.push('Extract and run it with:');
out.push('');
out.push('```sh');
out.push('awk \'/^\\/\\/ BEGIN-GENERATOR$/{f=1;next} /^\\/\\/ END-GENERATOR$/{f=0} f\' \\');
out.push('  studio/SURFACE-INVENTORY.md | sed \'^```/d\' > /tmp/l7-surface-inventory.mjs');
out.push('node /tmp/l7-surface-inventory.mjs . | diff - studio/SURFACE-INVENTORY.md');
out.push('```');
out.push('');
out.push('// BEGIN-GENERATOR');
out.push('```js');
out.push(readFileSync(resolve(process.argv[1]),'utf8').replace(/\n$/,''));
out.push('```');
out.push('// END-GENERATOR');
out.push('');
console.log(out.join('\n'));
```
// END-GENERATOR

