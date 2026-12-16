# Architecture boundaries

Published by `tools/architecture.py` from `architecture/boundaries.json` and the resolved import graph. Every statement below is a fact read from this repository; edit the manifest or the code, never this file.

## Layers

| Layer | Files | May import | Node built-ins | Description |
| --- | --- | --- | --- | --- |
| core | 16 | nothing | refused | Headless contracts and services: error taxonomy, fixed-step clock, bounded event bus, versioned schema registry, and the protocol-version-1 contracts shared by every consumer. Environment-neutral, so no Node built-in may appear here. |
| domain | 135 | core | refused | Engineering model: project document and lifecycle, dynamics, signal namespace, declarative packages, bounded geometry admission, and the vehicle geometry kernel. Pure data and rules, no rendering and no DOM. |
| view | 7 | core, domain | refused | Presentation: the Babylon viewport and its scene graph. Consumes immutable snapshots and never owns engineering state. |
| studio | 31 | core, domain, view, ui, diagnostics | refused | Clean-sheet vehicle-centric application and direct presentation composition over admitted engineering modules. No imports from previous application controllers or privileged host layers. |
| services | 16 | core, domain | permitted | Trusted local storage and opt-in collaboration candidate services. No renderer imports or implicit filesystem authority; workspace and project-session services remain planned. |
| ui | 4 | core, domain | refused | Reusable browser runtime transport and explicit local draft storage. Never decides native authorization. |
| cli | 9 | core, domain, services, runtime | permitted | Command-line entry points that reuse services and contracts rather than reimplementing them. Main and workspace are separate local entry points; workspace takes an explicitly operator-selected directory. |
| desktop | 12 | core, domain, services, ui, runtime | permitted | Trusted desktop host, runtime IPC, presentation-only layout and optional native shell; isolated native main with explicit one-shot document, local storage-only and revision-scoped presentation docking grants. CommonJS preloads have dedicated tests outside the ES-module graph. Structural checks do not qualify native process isolation. |
| runtime | 1 | core | permitted | Trusted host-only native execution adapters. Supervises fixed upstream providers and consumes core contracts; no renderer or direct hardware authority. |
| tooling | 81 | core, domain, view, studio | permitted | Repository tools and validators. May read the code they check, and may use Node built-ins. Trusted presentation benchmarks may import presentation modules; no reverse edge is admitted. |
| diagnostics | 10 | nothing | refused | Offline read-only diagnostic inspection, synthetic model and review presentation. No transport, device I/O, host authority or Node built-ins. |
| test | 316 | core, domain, view, services, ui, cli, desktop, tooling, runtime, diagnostics, studio, collaboration, contracts | permitted | Node tests for the active engineering modules, new application, trusted services and host. |
| collaboration | 2 | core, domain | refused | Browser-side collaboration page modules served from the static origin. They reach admitted engineering modules through browser-origin specifiers only and hold no transport, device, host or native authority. |
| contracts | 2 | nothing | refused | Mechanical consumers of the vendored ZARC interfaces schema package. The layer validates records against the published contract definitions and holds no transport, device, host or native authority; it is pure ES module code with no import outside itself. |

## Members

### core

- `core/assistant-context.mjs` imports: core/assistant-policy.mjs
- `core/assistant-engineering.mjs` imports: none
- `core/assistant-model-admission.mjs` imports: core/assistant-policy.mjs
- `core/assistant-policy.mjs` imports: none
- `core/bus.mjs` imports: core/errors.mjs
- `core/clock.mjs` imports: core/errors.mjs
- `core/contracts.mjs` imports: core/errors.mjs
- `core/desktop-layout.mjs` imports: none
- `core/errors.mjs` imports: none
- `core/portable-project-paths.mjs` imports: none
- `core/project-context.mjs` imports: none
- `core/saved-project-build.mjs` imports: core/project-context.mjs
- `core/schema.mjs` imports: core/errors.mjs
- `core/semantic-rename.mjs` imports: none
- `core/source-workbench.mjs` imports: none
- `core/workspace-selection.mjs` imports: none

### domain

- `lab/accessibility-model.mjs` imports: none
- `lab/adas-contract.mjs` imports: core/errors.mjs
- `lab/adas-controllers.mjs` imports: core/errors.mjs, lab/adas-contract.mjs, lab/sensor-views.mjs
- `lab/adas-demo-b.mjs` imports: core/errors.mjs, lab/adas-contract.mjs, lab/adas-controllers.mjs, lab/adas-sha256.mjs, lab/domain.mjs, lab/sensor-models.mjs, lab/sensor-recording.mjs, lab/sensor-scene.mjs, lab/si-motion.mjs, lab/simulation-engine.mjs
- `lab/adas-sha256.mjs` imports: none
- `lab/architecture-model.mjs` imports: lab/domain.mjs
- `lab/architecture-topology.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `lab/calibration-datasets.mjs` imports: lab/calibration-maps.mjs, lab/calibration-parameters.mjs
- `lab/calibration-external.mjs` imports: none
- `lab/calibration-maps.mjs` imports: none
- `lab/calibration-parameters.mjs` imports: lab/domain.mjs
- `lab/calibration-simulation.mjs` imports: lab/calibration-datasets.mjs, lab/calibration-maps.mjs
- `lab/comm-a2l.mjs` imports: none
- `lab/comm-asc.mjs` imports: none
- `lab/comm-bus.mjs` imports: none
- `lab/comm-can.mjs` imports: lab/comm-bus.mjs, lab/dbc-profile.mjs
- `lab/comm-compatibility.mjs` imports: none
- `lab/comm-doip.mjs` imports: none
- `lab/comm-exporters.mjs` imports: none
- `lab/comm-faults.mjs` imports: none
- `lab/comm-lin.mjs` imports: lab/comm-bus.mjs, lab/legacy-format-metadata.mjs
- `lab/comm-mqtt.mjs` imports: none
- `lab/comm-network.mjs` imports: lab/comm-bus.mjs, lab/comm-can.mjs, lab/comm-doip.mjs, lab/comm-faults.mjs, lab/comm-lin.mjs, lab/comm-mqtt.mjs, lab/comm-someip.mjs, lab/comm-transports.mjs, lab/comm-uds.mjs
- `lab/comm-pcap.mjs` imports: none
- `lab/comm-protobuf.mjs` imports: none
- `lab/comm-someip.mjs` imports: none
- `lab/comm-transports.mjs` imports: none
- `lab/comm-uds.mjs` imports: none
- `lab/comm-zarc-native.mjs` imports: none
- `lab/dbc-profile.mjs` imports: none
- `lab/de-environment-view.mjs` imports: lab/environment-conditions.mjs, lab/environment-generator.mjs, lab/environment-surfaces.mjs
- `lab/de-scene-binary.mjs` imports: none
- `lab/demo-environment-core.mjs` imports: core/clock.mjs, diagnostics/injection.mjs, lab/adas-controllers.mjs, lab/adas-sha256.mjs, lab/architecture-model.mjs, lab/comm-network.mjs, lab/dbc-profile.mjs, lab/digital-twin.mjs, lab/domain.mjs, lab/measurement-analysis.mjs, lab/measurement.mjs, lab/network-observations.mjs, lab/physics-powertrain.mjs, lab/physics-vehicle.mjs, lab/project.mjs, lab/sensor-models.mjs, lab/sensor-recording.mjs, lab/sensor-scene.mjs, lab/simulation-engine.mjs, lab/twin-components.mjs, lab/twin-functions.mjs, lab/twin-persistence.mjs, lab/twin-vehicle-classes.mjs, lab/vehicle-geometry.mjs, lab/virtual-hardware.mjs, lab/w3-devws-codegen.mjs, services/runtime-loopback-transport.mjs, services/runtime-session-manager.mjs
- `lab/demo-render-coverage.mjs` imports: lab/sensor-schema.mjs, lab/sensor-views.mjs
- `lab/demo-render-daynight.mjs` imports: lab/environment-conditions.mjs
- `lab/digital-twin.mjs` imports: lab/dbc-profile.mjs
- `lab/domain.mjs` imports: lab/scene-model.mjs
- `lab/environment-conditions.mjs` imports: lab/environment-random.mjs, lab/environment-surfaces.mjs
- `lab/environment-generator.mjs` imports: lab/environment-random.mjs, lab/environment-surfaces.mjs
- `lab/environment-models.mjs` imports: none
- `lab/environment-random.mjs` imports: none
- `lab/environment-serialization.mjs` imports: lab/environment-conditions.mjs, lab/environment-generator.mjs
- `lab/environment-surfaces.mjs` imports: lab/environment-models.mjs
- `lab/environment-validation.mjs` imports: lab/environment-conditions.mjs, lab/environment-random.mjs
- `lab/extension-lifecycle.mjs` imports: lab/domain.mjs
- `lab/extension-sdk-v1.mjs` imports: lab/domain.mjs
- `lab/gltf.mjs` imports: none
- `lab/interaction-budget.mjs` imports: none
- `lab/legacy-format-metadata.mjs` imports: none
- `lab/measurement-advanced.mjs` imports: lab/measurement.mjs
- `lab/measurement-analysis.mjs` imports: lab/measurement.mjs
- `lab/measurement.mjs` imports: core/contracts.mjs, lab/simulation-reference.mjs, lab/vendor.mjs
- `lab/native-twin-observations.mjs` imports: lab/measurement.mjs
- `lab/network-observations.mjs` imports: lab/dbc-profile.mjs, lab/measurement.mjs
- `lab/oaif-review-inspection.mjs` imports: none
- `lab/physics-kernel.mjs` imports: none
- `lab/physics-powertrain.mjs` imports: lab/simulation-fidelity.mjs
- `lab/physics-tires.mjs` imports: none
- `lab/physics-vehicle.mjs` imports: lab/domain.mjs, lab/environment-models.mjs, lab/physics-kernel.mjs, lab/physics-powertrain.mjs, lab/physics-tires.mjs, lab/simulation-fidelity.mjs
- `lab/project.mjs` imports: lab/domain.mjs, lab/environment-generator.mjs, lab/scene-model.mjs
- `lab/release-record.mjs` imports: none
- `lab/render-config.mjs` imports: none
- `lab/render-features.mjs` imports: lab/render-config.mjs
- `lab/retention-policy.mjs` imports: none
- `lab/safety-project.mjs` imports: requirements/draft-model.mjs
- `lab/scenario-batch.mjs` imports: lab/scenario-document.mjs, lab/scenario-simulation.mjs
- `lab/scenario-document.mjs` imports: core/errors.mjs
- `lab/scenario-opendrive.mjs` imports: lab/scenario-document.mjs, lab/scenario-xml.mjs
- `lab/scenario-openscenario.mjs` imports: lab/scenario-document.mjs, lab/scenario-xml.mjs
- `lab/scenario-simulation.mjs` imports: core/errors.mjs, lab/scenario-document.mjs, lab/simulation-engine.mjs
- `lab/scenario-xml.mjs` imports: none
- `lab/scene-model.mjs` imports: none
- `lab/sdv-bindings.mjs` imports: lab/measurement.mjs
- `lab/security-events.mjs` imports: core/assistant-policy.mjs
- `lab/sensor-models.mjs` imports: core/errors.mjs, lab/sensor-rng.mjs, lab/sensor-scene.mjs, lab/sensor-schema.mjs
- `lab/sensor-recording.mjs` imports: core/errors.mjs, lab/sensor-schema.mjs
- `lab/sensor-rng.mjs` imports: core/errors.mjs
- `lab/sensor-scene.mjs` imports: core/errors.mjs, lab/sensor-schema.mjs
- `lab/sensor-schema.mjs` imports: core/errors.mjs
- `lab/sensor-views.mjs` imports: core/errors.mjs, lab/sensor-schema.mjs
- `lab/si-motion.mjs` imports: lab/domain.mjs
- `lab/signal-views.mjs` imports: lab/measurement.mjs
- `lab/simulation-adapters.mjs` imports: lab/virtual-hardware.mjs
- `lab/simulation-engine.mjs` imports: core/clock.mjs, core/errors.mjs
- `lab/simulation-fidelity.mjs` imports: core/clock.mjs, lab/virtual-hardware.mjs
- `lab/simulation-reference.mjs` imports: core/errors.mjs, lab/domain.mjs, lab/si-motion.mjs, lab/simulation-engine.mjs, lab/virtual-hardware.mjs
- `lab/simulation-sweep.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs
- `lab/standards-inventory.mjs` imports: none
- `lab/topology-workspace.mjs` imports: lab/architecture-topology.mjs, lab/domain.mjs, lab/project.mjs
- `lab/twin-component-geometry.mjs` imports: none
- `lab/twin-components.mjs` imports: lab/twin-component-geometry.mjs
- `lab/twin-functions.mjs` imports: none
- `lab/twin-imports.mjs` imports: lab/digital-twin.mjs, lab/gltf.mjs, lab/twin-components.mjs, lab/twin-vehicle-parameters.mjs
- `lab/twin-persistence.mjs` imports: lab/twin-components.mjs, lab/twin-functions.mjs, lab/twin-vehicle-parameters.mjs
- `lab/twin-registry.mjs` imports: none
- `lab/twin-vehicle-classes.mjs` imports: lab/twin-vehicle-parameters.mjs
- `lab/twin-vehicle-parameters.mjs` imports: none
- `lab/vehicle-geometry.mjs` imports: none
- `lab/vendor.mjs` imports: lab/domain.mjs
- `lab/viewport-cameras.mjs` imports: none
- `lab/virtual-hardware.mjs` imports: core/errors.mjs
- `lab/w3-ai-scenario.mjs` imports: none
- `lab/w3-assets-pipeline.mjs` imports: lab/adas-sha256.mjs
- `lab/w3-camera-cinematic-systems.mjs` imports: lab/viewport-cameras.mjs, lab/w3-camera-math.mjs
- `lab/w3-camera-math.mjs` imports: none
- `lab/w3-data-platform.mjs` imports: lab/retention-policy.mjs
- `lab/w3-devws-codegen.mjs` imports: core/errors.mjs
- `lab/w3-devws-virtual-ecu.mjs` imports: core/errors.mjs
- `lab/w3-devws-workspace.mjs` imports: core/errors.mjs
- `lab/w3-ee-architectures.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `lab/w3-interop-fmi.mjs` imports: core/errors.mjs
- `lab/w3-interop-models.mjs` imports: core/errors.mjs
- `lab/w3-perf-scene.mjs` imports: none
- `lab/w3-perf-stream.mjs` imports: none
- `lab/w3-plugin-host.mjs` imports: none
- `lab/w3-project-lifecycle.mjs` imports: lab/project.mjs
- `lab/w3-reliability-runtime.mjs` imports: none
- `lab/w3-security-gate.mjs` imports: lab/security-events.mjs
- `lab/w3-sim-execution.mjs` imports: core/clock.mjs, core/errors.mjs, lab/simulation-engine.mjs
- `lab/w3-swa-model.mjs` imports: lab/domain.mjs
- `lab/w3-test-execution.mjs` imports: core/errors.mjs, lab/w3-test-model.mjs
- `lab/w3-test-model.mjs` imports: core/errors.mjs
- `lab/w3-test-report.mjs` imports: core/errors.mjs, lab/w3-test-model.mjs
- `lab/w3-ux-cockpit.mjs` imports: none
- `lab/w3-ux-perspectives.mjs` imports: none
- `lab/w3-viz-engineering-views.mjs` imports: lab/w3-camera-math.mjs
- `lab/w4-render-effects.mjs` imports: lab/render-features.mjs
- `lab/w4-render-lighting.mjs` imports: lab/render-config.mjs
- `lab/w4-render-materials.mjs` imports: none
- `lab/w4-render-pipeline.mjs` imports: lab/render-features.mjs
- `requirements/artifact-signature.mjs` imports: none
- `requirements/draft-model.mjs` imports: none
- `requirements/reqif.mjs` imports: requirements/draft-model.mjs
- `requirements/trace-model.mjs` imports: none
- `requirements/upstream-applicability.mjs` imports: none

### view

- `lab/architecture-viewport.mjs` imports: lab/vehicle-geometry.mjs
- `lab/asset-worker-client.mjs` imports: lab/gltf.mjs
- `lab/asset-worker.mjs` imports: lab/gltf.mjs
- `lab/demo-diagnostics-view.mjs` imports: diagnostics/dtc.mjs, diagnostics/fault-tree.mjs, diagnostics/injection.mjs
- `lab/electronic-assembly.mjs` imports: lab/twin-imports.mjs
- `lab/instruments.mjs` imports: lab/measurement.mjs
- `lab/renderer.mjs` imports: lab/asset-worker-client.mjs, lab/de-environment-view.mjs, lab/electronic-assembly.mjs, lab/gltf.mjs, lab/render-config.mjs, lab/render-features.mjs, lab/scene-model.mjs, lab/vehicle-geometry.mjs

### studio

- `studio/analysis.mjs` imports: studio/nested-docking.mjs
- `studio/app.mjs` imports: core/assistant-context.mjs, core/source-workbench.mjs, diagnostics/view.mjs, lab/architecture-model.mjs, lab/asset-worker-client.mjs, lab/digital-twin.mjs, lab/domain.mjs, lab/gltf.mjs, lab/measurement-analysis.mjs, lab/measurement.mjs, lab/project.mjs, lab/renderer.mjs, lab/simulation-reference.mjs, lab/vehicle-geometry.mjs, lab/w3-ux-perspectives.mjs, requirements/draft-model.mjs, requirements/trace-model.mjs, studio/analysis.mjs, studio/assistant-workspace.mjs, studio/development.mjs, studio/digital-twin.mjs, studio/ecu-replacement.mjs, studio/engineering.mjs, studio/i18n.mjs, studio/layout-recovery.mjs, studio/measurement-tools.mjs, studio/nested-docking.mjs, studio/project-services.mjs, studio/requirements.mjs, studio/runtime.mjs, studio/scenario-regression.mjs, studio/scene-editor.mjs, studio/scratch-recovery.mjs, studio/service-allocation.mjs, studio/virtual-window.mjs, studio/w3-ux-cockpit.mjs, studio/workspace-presets.mjs
- `studio/assistant-workspace.mjs` imports: core/assistant-context.mjs, core/assistant-engineering.mjs, core/assistant-policy.mjs
- `studio/collaboration-launch.mjs` imports: none
- `studio/demo-cockpit-views.mjs` imports: lab/w3-ux-cockpit.mjs, lab/w3-ux-perspectives.mjs
- `studio/demo-shell.mjs` imports: none
- `studio/development.mjs` imports: core/semantic-rename.mjs, ui/runtime-client.mjs
- `studio/digital-twin.mjs` imports: lab/digital-twin.mjs, lab/electronic-assembly.mjs, lab/gltf.mjs, lab/twin-imports.mjs, lab/twin-registry.mjs, requirements/artifact-signature.mjs, studio/virtual-window.mjs
- `studio/ecu-replacement.mjs` imports: lab/domain.mjs
- `studio/engineering.mjs` imports: lab/architecture-model.mjs, lab/dbc-profile.mjs, lab/network-observations.mjs, lab/safety-project.mjs
- `studio/i18n-catalogs.mjs` imports: none
- `studio/i18n.mjs` imports: studio/i18n-catalogs.mjs
- `studio/layout-recovery.mjs` imports: none
- `studio/measurement-tools.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, studio/analysis.mjs
- `studio/nested-docking.mjs` imports: core/desktop-layout.mjs
- `studio/oaif-consumer.mjs` imports: none
- `studio/oaif-review-panel.mjs` imports: lab/oaif-review-inspection.mjs
- `studio/project-services.mjs` imports: core/project-context.mjs, core/saved-project-build.mjs, core/workspace-selection.mjs, lab/architecture-model.mjs, lab/project.mjs, ui/native-workspace-client.mjs, ui/runtime-client.mjs
- `studio/requirements.mjs` imports: requirements/draft-model.mjs, requirements/draft-store.mjs, requirements/reqif.mjs
- `studio/runtime-observation.mjs` imports: core/contracts.mjs
- `studio/runtime.mjs` imports: core/contracts.mjs, lab/architecture-model.mjs, lab/measurement.mjs, lab/native-twin-observations.mjs, lab/project.mjs, lab/renderer.mjs, studio/analysis.mjs, studio/runtime-observation.mjs, ui/runtime-client.mjs
- `studio/scenario-editor.mjs` imports: lab/scenario-document.mjs, lab/scenario-simulation.mjs
- `studio/scenario-regression.mjs` imports: lab/domain.mjs, studio/analysis.mjs
- `studio/scenario-worker.mjs` imports: lab/simulation-reference.mjs, lab/simulation-sweep.mjs, studio/analysis.mjs
- `studio/scene-editor.mjs` imports: lab/scene-model.mjs
- `studio/scratch-recovery.mjs` imports: none
- `studio/service-allocation.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `studio/virtual-window.mjs` imports: none
- `studio/w3-ux-cockpit.mjs` imports: lab/w3-ux-cockpit.mjs, lab/w3-ux-perspectives.mjs
- `studio/w4-render-surfaces.mjs` imports: lab/render-config.mjs, lab/w4-render-effects.mjs, lab/w4-render-lighting.mjs, lab/w4-render-materials.mjs, lab/w4-render-pipeline.mjs
- `studio/workspace-presets.mjs` imports: none

### services

- `lab/demo-runtime-interop.mjs` imports: none
- `lab/package-discovery.mjs` imports: lab/extension-sdk-v1.mjs
- `services/assistant-broker.mjs` imports: core/assistant-model-admission.mjs, core/assistant-policy.mjs
- `services/collaboration-artifacts.mjs` imports: requirements/draft-model.mjs
- `services/collaboration-credentials.mjs` imports: none
- `services/collaboration-http.mjs` imports: services/collaboration-credentials.mjs
- `services/collaboration-metadata.mjs` imports: lab/twin-registry.mjs, services/collaboration-artifacts.mjs
- `services/collaboration.mjs` imports: services/collaboration-artifacts.mjs, services/collaboration-metadata.mjs
- `services/demo-c-campaign.mjs` imports: lab/sdv-bindings.mjs, services/runtime-session-manager.mjs, services/runtime-typed-communication.mjs
- `services/oaif-compatibility.mjs` imports: none
- `services/oaif-deep-consumer.mjs` imports: none
- `services/runtime-bridge-transport.mjs` imports: runtime/bridge.mjs
- `services/runtime-loopback-transport.mjs` imports: none
- `services/runtime-session-manager.mjs` imports: none
- `services/runtime-typed-communication.mjs` imports: services/runtime-session-manager.mjs
- `services/storage.mjs` imports: lab/project.mjs, services/collaboration-metadata.mjs

### ui

- `requirements/draft-store.mjs` imports: requirements/draft-model.mjs
- `ui/native-workspace-client.mjs` imports: core/workspace-selection.mjs
- `ui/response-text.mjs` imports: none
- `ui/runtime-client.mjs` imports: core/contracts.mjs, core/project-context.mjs, core/saved-project-build.mjs, core/workspace-selection.mjs, lab/project.mjs, ui/response-text.mjs

### cli

- `cli/collaboration.mjs` imports: services/collaboration-credentials.mjs, services/collaboration-http.mjs, services/collaboration-metadata.mjs, services/collaboration.mjs, services/storage.mjs
- `cli/delivery-preview.mjs` imports: contracts/contract-package.mjs, core/contracts.mjs
- `cli/main.mjs` imports: cli/delivery-preview.mjs, core/source-workbench.mjs, lab/architecture-model.mjs, lab/domain.mjs, lab/extension-sdk-v1.mjs, lab/measurement.mjs, lab/project.mjs
- `cli/project-artifacts.mjs` imports: services/collaboration-metadata.mjs
- `cli/project-autosave.mjs` imports: services/storage.mjs
- `cli/project-git-status.mjs` imports: none
- `cli/project-paths.mjs` imports: core/portable-project-paths.mjs
- `cli/project-watch.mjs` imports: services/storage.mjs
- `cli/workspace.mjs` imports: services/storage.mjs

### desktop

- `desktop/build-evidence.mjs` imports: none
- `desktop/development.mjs` imports: core/contracts.mjs, desktop/build-evidence.mjs, lab/architecture-model.mjs, lab/project.mjs
- `desktop/ipc.mjs` imports: core/contracts.mjs, core/errors.mjs, lab/project.mjs, runtime/bridge.mjs
- `desktop/main.mjs` imports: core/contracts.mjs, core/errors.mjs, core/project-context.mjs, core/workspace-selection.mjs, desktop/development.mjs, desktop/ipc.mjs, lab/project.mjs, services/assistant-broker.mjs, services/storage.mjs
- `desktop/native-dock.mjs` imports: core/desktop-layout.mjs
- `desktop/native-documents.mjs` imports: none
- `desktop/native-performance.mjs` imports: none
- `desktop/native-session.mjs` imports: desktop/window-manager.mjs
- `desktop/native-shell.mjs` imports: desktop/main.mjs, desktop/native-dock.mjs, desktop/native-documents.mjs, desktop/native-performance.mjs, desktop/native-session.mjs, desktop/native-workspace.mjs, desktop/window-manager.mjs, services/storage.mjs
- `desktop/native-workspace.mjs` imports: core/workspace-selection.mjs
- `desktop/window-manager.mjs` imports: desktop/workspace-layout.mjs
- `desktop/workspace-layout.mjs` imports: core/desktop-layout.mjs

### runtime

- `runtime/bridge.mjs` imports: core/contracts.mjs

### tooling

- `lab/demo-comms-blf.mjs` imports: core/errors.mjs
- `lab/demo-comms-canxl.mjs` imports: core/errors.mjs, lab/comm-transports.mjs
- `lab/demo-comms-ipc.mjs` imports: core/errors.mjs
- `lab/demo-comms-mqtt-tcp.mjs` imports: core/errors.mjs, lab/comm-mqtt.mjs
- `lab/demo-comms-ptp.mjs` imports: core/errors.mjs
- `lab/demo-comms-serial.mjs` imports: core/errors.mjs
- `lab/demo-comms-ws.mjs` imports: core/errors.mjs
- `lab/w3-sim-batch.mjs` imports: core/errors.mjs
- `tools/accessibility-browser.mjs` imports: none
- `tools/browser-smoke.mjs` imports: studio/workspace-presets.mjs, tools/qa-control-snapshot.mjs, tools/qa-dialog-plan.mjs, tools/qa-visual-artifact.mjs, tools/qa-workspace-coverage.mjs
- `tools/comm-reference-run.mjs` imports: lab/comm-asc.mjs, lab/comm-can.mjs, lab/comm-compatibility.mjs, lab/comm-doip.mjs, lab/comm-exporters.mjs, lab/comm-faults.mjs, lab/comm-lin.mjs, lab/comm-mqtt.mjs, lab/comm-network.mjs, lab/comm-pcap.mjs, lab/comm-someip.mjs, lab/comm-transports.mjs, lab/comm-uds.mjs, lab/comm-zarc-native.mjs
- `tools/demo-b-headless.mjs` imports: lab/adas-demo-b.mjs
- `tools/demo-b-live.mjs` imports: lab/adas-demo-b.mjs, lab/adas-sha256.mjs, lab/comm-transports.mjs, lab/demo-comms-blf.mjs, lab/demo-comms-canxl.mjs, lab/demo-comms-ipc.mjs, lab/demo-comms-mqtt-tcp.mjs, lab/demo-comms-ptp.mjs, lab/demo-comms-serial.mjs, lab/demo-comms-ws.mjs, lab/sensor-views.mjs
- `tools/demo-c-campaign.mjs` imports: services/demo-c-campaign.mjs, services/runtime-bridge-transport.mjs, services/runtime-loopback-transport.mjs
- `tools/demo-c-live.mjs` imports: lab/demo-runtime-interop.mjs, services/demo-c-campaign.mjs, services/runtime-loopback-transport.mjs, services/runtime-session-manager.mjs, tools/oaif-consumer-source.mjs
- `tools/demo-d-live.mjs` imports: diagnostics/export.mjs, lab/demo-diagnostics-view.mjs, tools/demo-d.mjs
- `tools/demo-d.mjs` imports: diagnostics/export.mjs, diagnostics/fault-tree.mjs, diagnostics/history.mjs, diagnostics/injection.mjs, diagnostics/session.mjs, lab/measurement-advanced.mjs, lab/measurement.mjs, tools/w2-file-store.mjs
- `tools/demo-e-live.mjs` imports: lab/demo-render-coverage.mjs, lab/demo-render-daynight.mjs, lab/render-features.mjs, lab/sensor-models.mjs, tools/w3-demo-e.mjs
- `tools/demo-environment.mjs` imports: contracts/contract-package.mjs, lab/demo-environment-core.mjs, tools/demo-b-live.mjs, tools/demo-c-live.mjs, tools/demo-d-live.mjs, tools/demo-e-live.mjs
- `tools/demo-shell-server.mjs` imports: lab/demo-environment-core.mjs, studio/demo-shell.mjs
- `tools/e05-architecture-campaign.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `tools/environment-campaign.mjs` imports: lab/environment-conditions.mjs, lab/environment-generator.mjs, lab/environment-serialization.mjs, lab/environment-validation.mjs
- `tools/graphics-dependency.mjs` imports: none
- `tools/host-support-matrix.mjs` imports: none
- `tools/inspect-oaif-review.mjs` imports: lab/oaif-review-inspection.mjs
- `tools/licence-policy.mjs` imports: none
- `tools/licence.mjs` imports: tools/licence-policy.mjs
- `tools/make-asset.mjs` imports: none
- `tools/make-reference-assets.mjs` imports: lab/gltf.mjs, lab/vehicle-geometry.mjs
- `tools/make-twin-examples.mjs` imports: lab/twin-components.mjs, lab/twin-functions.mjs, lab/twin-persistence.mjs, lab/twin-vehicle-classes.mjs, lab/twin-vehicle-parameters.mjs
- `tools/measurement-archive.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, tools/measurement-inspect.mjs
- `tools/measurement-inspect.mjs` imports: lab/measurement.mjs
- `tools/measurement-review.mjs` imports: lab/measurement-analysis.mjs, tools/measurement-archive.mjs
- `tools/native-release.mjs` imports: requirements/artifact-signature.mjs
- `tools/oaif-conformance-hook.mjs` imports: none
- `tools/oaif-consume.mjs` imports: tools/oaif-consumer-source.mjs
- `tools/oaif-consumer-source.mjs` imports: studio/oaif-consumer.mjs
- `tools/performance-harness.mjs` imports: none
- `tools/project-migration.mjs` imports: core/schema.mjs, lab/project.mjs
- `tools/project-sharing-package.mjs` imports: lab/project.mjs
- `tools/qa-browser-controls.mjs` imports: none
- `tools/qa-control-snapshot-fixture.mjs` imports: tools/qa-control-snapshot.mjs
- `tools/qa-control-snapshot.mjs` imports: none
- `tools/qa-dialog-plan.mjs` imports: none
- `tools/qa-release-gate.mjs` imports: none
- `tools/qa-visual-artifact.mjs` imports: none
- `tools/qa-workspace-coverage.mjs` imports: none
- `tools/reference-performance.mjs` imports: lab/domain.mjs, lab/simulation-reference.mjs, tools/performance-harness.mjs
- `tools/replay-browser-smoke.mjs` imports: lab/measurement.mjs
- `tools/run-tests.mjs` imports: none
- `tools/safety-project.mjs` imports: lab/safety-project.mjs
- `tools/safety-review-record.mjs` imports: lab/safety-project.mjs
- `tools/safety-validation-plan.mjs` imports: lab/safety-project.mjs
- `tools/scenario-tool.mjs` imports: lab/scenario-batch.mjs, lab/scenario-document.mjs, lab/scenario-opendrive.mjs, lab/scenario-openscenario.mjs, lab/scenario-simulation.mjs
- `tools/simulation-headless.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/simulation-sweep.mjs
- `tools/twin-campaign.mjs` imports: lab/twin-components.mjs, lab/twin-functions.mjs, lab/twin-imports.mjs, lab/twin-persistence.mjs, lab/twin-registry.mjs, lab/twin-vehicle-classes.mjs, lab/twin-vehicle-parameters.mjs
- `tools/visualization-qualification.mjs` imports: none
- `tools/w2-file-store.mjs` imports: diagnostics/history.mjs, lab/calibration-datasets.mjs
- `tools/w3-assets-pipeline.mjs` imports: lab/gltf.mjs, lab/w3-assets-pipeline.mjs
- `tools/w3-delivery-package.mjs` imports: none
- `tools/w3-delivery-platform-support.mjs` imports: none
- `tools/w3-delivery-sbom.mjs` imports: none
- `tools/w3-demo-a.mjs` imports: contracts/contract-package.mjs, lab/architecture-model.mjs, lab/dbc-profile.mjs, lab/digital-twin.mjs, lab/domain.mjs, lab/measurement-analysis.mjs, lab/measurement.mjs, lab/network-observations.mjs, lab/physics-powertrain.mjs, lab/physics-vehicle.mjs, lab/project.mjs, lab/simulation-engine.mjs, lab/vehicle-geometry.mjs, lab/virtual-hardware.mjs
- `tools/w3-demo-e.mjs` imports: lab/domain.mjs, lab/electronic-assembly.mjs, lab/environment-models.mjs, lab/gltf.mjs, lab/measurement.mjs, lab/project.mjs, lab/renderer.mjs, lab/si-motion.mjs, lab/simulation-reference.mjs, lab/vehicle-geometry.mjs, lab/viewport-cameras.mjs, studio/analysis.mjs
- `tools/w3-evidence-collect.mjs` imports: lab/w3-data-platform.mjs
- `tools/w3-perf-benchmarks.mjs` imports: lab/w3-perf-scene.mjs, lab/w3-perf-stream.mjs, lab/w3-reliability-runtime.mjs, tools/performance-harness.mjs
- `tools/w3-test-run.mjs` imports: core/contracts.mjs, lab/w3-test-execution.mjs, lab/w3-test-model.mjs, lab/w3-test-report.mjs
- `tools/wp08-collaboration-browser.mjs` imports: cli/collaboration.mjs, lab/project.mjs, requirements/draft-model.mjs, services/storage.mjs
- `tools/wp09-asset-worker-browser.mjs` imports: lab/gltf.mjs
- `tools/wp09-browser-benchmark.mjs` imports: tools/wp09-drm-clients.mjs, tools/wp09-host-metrics.mjs
- `tools/wp09-drm-clients.mjs` imports: none
- `tools/wp09-host-metrics.mjs` imports: none
- `tools/wp09-measurement-benchmark.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs
- `tools/wp09-native-host-benchmark.mjs` imports: tools/wp09-host-metrics.mjs
- `tools/wp09-native-provider-benchmark.mjs` imports: runtime/bridge.mjs, tools/performance-harness.mjs
- `tools/wp09-overlay-benchmark.mjs` imports: studio/analysis.mjs
- `tools/wp09-plot-benchmark.mjs` imports: studio/analysis.mjs
- `tools/wp09-retained-window-benchmark.mjs` imports: studio/analysis.mjs
- `tools/wp09-twin-search-benchmark.mjs` imports: lab/digital-twin.mjs
- `tools/wp09-virtual-browser.mjs` imports: none
- `tools/wp09-windowed-browser.mjs` imports: lab/domain.mjs, lab/project.mjs, lab/simulation-reference.mjs

### diagnostics

- `diagnostics/dtc.mjs` imports: diagnostics/session.mjs
- `diagnostics/export.mjs` imports: diagnostics/session.mjs
- `diagnostics/fault-tree.mjs` imports: none
- `diagnostics/history.mjs` imports: diagnostics/session.mjs
- `diagnostics/injection.mjs` imports: diagnostics/dtc.mjs
- `diagnostics/lifecycle.mjs` imports: none
- `diagnostics/review.mjs` imports: none
- `diagnostics/session.mjs` imports: none
- `diagnostics/view.mjs` imports: diagnostics/review.mjs
- `diagnostics/virtual-ecu.mjs` imports: none

### test

- `tests/adas-controllers.test.mjs` imports: lab/adas-contract.mjs, lab/adas-controllers.mjs
- `tests/agent02-engineering-cli.test.mjs` imports: cli/main.mjs, lab/architecture-model.mjs, lab/project.mjs
- `tests/agent05-architecture.test.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs, lab/simulation-reference.mjs, lab/vehicle-geometry.mjs
- `tests/agent06-interoperability.test.mjs` imports: lab/dbc-profile.mjs
- `tests/agent06-legacy-formats.test.mjs` imports: lab/legacy-format-metadata.mjs
- `tests/agent06-standards-inventory.test.mjs` imports: lab/standards-inventory.mjs
- `tests/agent06-xml-metadata.test.mjs` imports: none
- `tests/architecture-topology.test.mjs` imports: lab/architecture-model.mjs, lab/architecture-topology.mjs, lab/domain.mjs
- `tests/architecture-tradeoff.test.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `tests/architecture.test.mjs` imports: none
- `tests/assistant-broker.test.mjs` imports: services/assistant-broker.mjs
- `tests/assistant-context.test.mjs` imports: core/assistant-context.mjs
- `tests/assistant-engineering.test.mjs` imports: core/assistant-engineering.mjs
- `tests/assistant-model-admission.test.mjs` imports: core/assistant-model-admission.mjs
- `tests/assistant-native-transport.test.mjs` imports: core/assistant-engineering.mjs, core/assistant-policy.mjs, services/assistant-broker.mjs
- `tests/assistant-policy.test.mjs` imports: core/assistant-policy.mjs
- `tests/assistant-provider-contract.test.mjs` imports: core/assistant-engineering.mjs, core/assistant-policy.mjs
- `tests/automotive-pbr.test.mjs` imports: lab/gltf.mjs
- `tests/baseline.test.mjs` imports: none
- `tests/benchmark.test.mjs` imports: none
- `tests/build-evidence.test.mjs` imports: desktop/build-evidence.mjs
- `tests/c01-desktop-workspace-i18n.test.mjs` imports: studio/i18n-catalogs.mjs, studio/i18n.mjs
- `tests/c04-ee-architecture.test.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs, lab/topology-workspace.mjs
- `tests/c06-semantic-rename-safety.test.mjs` imports: core/semantic-rename.mjs
- `tests/c06-source-language-coverage.test.mjs` imports: core/source-workbench.mjs, desktop/development.mjs
- `tests/c07-build-toolchain.test.mjs` imports: desktop/build-evidence.mjs
- `tests/c07-cmake-fixture.test.mjs` imports: none
- `tests/c07-project-build-guard.test.mjs` imports: none
- `tests/c12-simulation-completion.test.mjs` imports: lab/domain.mjs, lab/environment-models.mjs, lab/si-motion.mjs, lab/simulation-engine.mjs, lab/simulation-fidelity.mjs, lab/simulation-reference.mjs
- `tests/calibration-environment.test.mjs` imports: lab/calibration-datasets.mjs, lab/calibration-external.mjs, lab/calibration-maps.mjs, lab/calibration-parameters.mjs, lab/calibration-simulation.mjs, lab/domain.mjs, lab/legacy-format-metadata.mjs
- `tests/ci-main-consolidation.test.mjs` imports: none
- `tests/cinematic-visualization.test.mjs` imports: lab/gltf.mjs, lab/renderer.mjs, lab/vehicle-geometry.mjs
- `tests/cli.test.mjs` imports: lab/project.mjs
- `tests/clock-finite-advance.test.mjs` imports: core/clock.mjs
- `tests/collaboration-artifacts.test.mjs` imports: lab/project.mjs, requirements/draft-model.mjs, services/collaboration-metadata.mjs, services/collaboration.mjs, services/storage.mjs
- `tests/collaboration-client.test.mjs` imports: collaboration/client.mjs
- `tests/collaboration-credentials.test.mjs` imports: services/collaboration-credentials.mjs
- `tests/collaboration-deployment.test.mjs` imports: cli/collaboration.mjs, lab/project.mjs, services/storage.mjs
- `tests/collaboration-integrity.test.mjs` imports: services/collaboration-metadata.mjs, services/collaboration.mjs
- `tests/collaboration-launch.test.mjs` imports: studio/collaboration-launch.mjs
- `tests/collaboration-operator.test.mjs` imports: cli/collaboration.mjs, lab/project.mjs, services/collaboration-metadata.mjs, services/storage.mjs
- `tests/collaboration-storage.test.mjs` imports: lab/project.mjs, services/collaboration.mjs, services/storage.mjs
- `tests/collaboration-tls.test.mjs` imports: lab/project.mjs, services/collaboration-http.mjs, services/collaboration-metadata.mjs, services/collaboration.mjs, services/storage.mjs
- `tests/collaboration-workflows.test.mjs` imports: lab/project.mjs, services/collaboration-metadata.mjs, services/collaboration.mjs, services/storage.mjs
- `tests/collaboration.test.mjs` imports: services/collaboration-http.mjs, services/collaboration.mjs
- `tests/comm-modules.test.mjs` imports: lab/comm-a2l.mjs, lab/comm-asc.mjs, lab/comm-bus.mjs, lab/comm-compatibility.mjs, lab/comm-doip.mjs, lab/comm-exporters.mjs, lab/comm-faults.mjs, lab/comm-mqtt.mjs, lab/comm-pcap.mjs, lab/comm-protobuf.mjs, lab/comm-someip.mjs, lab/comm-transports.mjs, lab/comm-uds.mjs, lab/comm-zarc-native.mjs
- `tests/contracts.test.mjs` imports: core/contracts.mjs, core/errors.mjs
- `tests/core.test.mjs` imports: core/bus.mjs, core/clock.mjs, core/errors.mjs, core/schema.mjs
- `tests/dbc-arxml-profiles.test.mjs` imports: lab/dbc-profile.mjs, lab/network-observations.mjs
- `tests/de-environment-conditions.test.mjs` imports: lab/de-environment-view.mjs, lab/environment-conditions.mjs, lab/environment-generator.mjs, lab/physics-tires.mjs, lab/sensor-models.mjs, lab/sensor-scene.mjs, lab/sensor-schema.mjs
- `tests/de-environment-render.test.mjs` imports: lab/de-environment-view.mjs, lab/environment-conditions.mjs, lab/environment-generator.mjs, lab/physics-kernel.mjs, lab/physics-tires.mjs, lab/project.mjs, lab/renderer.mjs
- `tests/de-perf-decoupling.test.mjs` imports: lab/simulation-engine.mjs
- `tests/de-scene-binary.test.mjs` imports: lab/de-scene-binary.mjs
- `tests/debug-coordination.test.mjs` imports: diagnostics/lifecycle.mjs
- `tests/demo-b-live.test.mjs` imports: tools/demo-b-live.mjs
- `tests/demo-b.test.mjs` imports: lab/adas-demo-b.mjs, lab/adas-sha256.mjs
- `tests/demo-c-campaign.test.mjs` imports: services/demo-c-campaign.mjs, services/runtime-loopback-transport.mjs
- `tests/demo-c-live.test.mjs` imports: services/demo-c-campaign.mjs, services/runtime-loopback-transport.mjs, tools/demo-c-live.mjs
- `tests/demo-cockpit-views.test.mjs` imports: studio/demo-cockpit-views.mjs
- `tests/demo-comms-blf.test.mjs` imports: lab/demo-comms-blf.mjs
- `tests/demo-comms-canxl.test.mjs` imports: lab/demo-comms-canxl.mjs
- `tests/demo-comms-ipc.test.mjs` imports: lab/demo-comms-ipc.mjs
- `tests/demo-comms-mqtt-tcp.test.mjs` imports: lab/demo-comms-mqtt-tcp.mjs
- `tests/demo-comms-ptp.test.mjs` imports: lab/demo-comms-ptp.mjs
- `tests/demo-comms-serial.test.mjs` imports: lab/demo-comms-serial.mjs
- `tests/demo-comms-ws.test.mjs` imports: lab/demo-comms-ws.mjs
- `tests/demo-d-live.test.mjs` imports: lab/demo-diagnostics-view.mjs, tools/demo-d-live.mjs, tools/demo-d.mjs
- `tests/demo-d.test.mjs` imports: tools/demo-d.mjs, tools/w2-file-store.mjs
- `tests/demo-e-live.test.mjs` imports: tools/demo-e-live.mjs, tools/w3-demo-e.mjs
- `tests/demo-environment-aggregate.test.mjs` imports: none
- `tests/demo-environment-cli.test.mjs` imports: tools/demo-environment.mjs
- `tests/demo-environment-core.test.mjs` imports: contracts/contract-package.mjs, lab/demo-environment-core.mjs
- `tests/demo-render-coverage.test.mjs` imports: lab/demo-render-coverage.mjs, lab/sensor-models.mjs, lab/sensor-schema.mjs
- `tests/demo-render-daynight.test.mjs` imports: lab/demo-render-daynight.mjs, lab/environment-conditions.mjs, lab/render-features.mjs
- `tests/demo-runtime-interop.test.mjs` imports: lab/demo-runtime-interop.mjs
- `tests/demo-shell.test.mjs` imports: lab/demo-environment-core.mjs, studio/demo-shell.mjs, tools/demo-shell-server.mjs
- `tests/derived-expression.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs
- `tests/desktop-host-cause.test.mjs` imports: core/contracts.mjs, core/errors.mjs, desktop/ipc.mjs, desktop/main.mjs
- `tests/desktop-static-allowlist.test.mjs` imports: none
- `tests/desktop-workspace-layout.test.mjs` imports: desktop/workspace-layout.mjs
- `tests/diagnostic-fault-tree.test.mjs` imports: diagnostics/fault-tree.mjs
- `tests/diagnostic-injection-recovery.test.mjs` imports: diagnostics/export.mjs, diagnostics/history.mjs, diagnostics/injection.mjs, tools/w2-file-store.mjs
- `tests/diagnostic-lifecycle.test.mjs` imports: diagnostics/lifecycle.mjs
- `tests/diagnostic-odx.test.mjs` imports: none
- `tests/diagnostic-review.test.mjs` imports: diagnostics/review.mjs
- `tests/diagnostic-session.test.mjs` imports: diagnostics/dtc.mjs, diagnostics/session.mjs
- `tests/diagnostic-view.test.mjs` imports: diagnostics/view.mjs
- `tests/diagnostic-virtual.test.mjs` imports: diagnostics/virtual-ecu.mjs
- `tests/digital-twin.test.mjs` imports: lab/digital-twin.mjs, lab/electronic-assembly.mjs, studio/digital-twin.mjs
- `tests/display-layout-dense-work-areas.test.mjs` imports: core/desktop-layout.mjs
- `tests/distribution-public-site.test.mjs` imports: none
- `tests/domain.test.mjs` imports: lab/domain.mjs, lab/vendor.mjs
- `tests/e03-oaif-consumer-source.test.mjs` imports: studio/oaif-consumer.mjs, tools/oaif-consumer-source.mjs
- `tests/e03-oaif-consumer.test.mjs` imports: studio/oaif-consumer.mjs
- `tests/e05-architecture-campaign.test.mjs` imports: tools/e05-architecture-campaign.mjs
- `tests/ecu-impact-preview.test.mjs` imports: lab/domain.mjs
- `tests/ecu-replacement.test.mjs` imports: lab/domain.mjs, studio/ecu-replacement.mjs
- `tests/environment-models.test.mjs` imports: lab/environment-models.mjs
- `tests/evidence.test.mjs` imports: lab/domain.mjs, lab/vendor.mjs
- `tests/extension-lifecycle.test.mjs` imports: lab/extension-lifecycle.mjs
- `tests/extension-schema-parity.test.mjs` imports: lab/extension-sdk-v1.mjs, lab/project.mjs
- `tests/extension-sdk-v1.test.mjs` imports: cli/main.mjs, lab/extension-sdk-v1.mjs, lab/project.mjs
- `tests/features.test.mjs` imports: none
- `tests/gltf.test.mjs` imports: lab/gltf.mjs
- `tests/graphics-runtime-engine.test.mjs` imports: tools/graphics-dependency.mjs
- `tests/historical-manifest.test.mjs` imports: none
- `tests/host-support-matrix.test.mjs` imports: tools/host-support-matrix.mjs
- `tests/i18n-browser.test.mjs` imports: desktop/main.mjs, studio/i18n-catalogs.mjs
- `tests/i18n.test.mjs` imports: studio/i18n-catalogs.mjs, studio/i18n.mjs
- `tests/interaction-budget.test.mjs` imports: lab/interaction-budget.mjs
- `tests/lab.test.mjs` imports: lab/domain.mjs, lab/renderer.mjs
- `tests/layout-recovery.test.mjs` imports: studio/layout-recovery.mjs
- `tests/licence-policy.test.mjs` imports: tools/licence-policy.mjs
- `tests/licence.test.mjs` imports: tools/licence.mjs
- `tests/maturity-ladder.test.mjs` imports: none
- `tests/measurement-advanced.test.mjs` imports: lab/measurement-advanced.mjs, lab/measurement.mjs
- `tests/measurement-analysis.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs
- `tests/measurement-archive.test.mjs` imports: lab/measurement.mjs, tools/measurement-archive.mjs
- `tests/measurement-dense-annotations.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs
- `tests/measurement-dense-catalog.test.mjs` imports: lab/measurement.mjs
- `tests/measurement-inspect.test.mjs` imports: lab/measurement.mjs, tools/measurement-inspect.mjs
- `tests/measurement-plot-projection.test.mjs` imports: studio/analysis.mjs
- `tests/measurement-presentation-range.test.mjs` imports: lab/measurement.mjs, studio/analysis.mjs, studio/measurement-tools.mjs
- `tests/measurement-review.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, tools/measurement-review.mjs
- `tests/measurement-virtual-experiment.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, lab/simulation-reference.mjs
- `tests/measurement.test.mjs` imports: lab/architecture-model.mjs, lab/instruments.mjs, lab/measurement.mjs, lab/simulation-reference.mjs
- `tests/native-crash-recovery.test.mjs` imports: desktop/window-manager.mjs
- `tests/native-development.test.mjs` imports: core/contracts.mjs, desktop/development.mjs, lab/project.mjs
- `tests/native-dock.test.mjs` imports: desktop/native-dock.mjs
- `tests/native-documents.test.mjs` imports: desktop/native-documents.mjs
- `tests/native-grant.test.mjs` imports: runtime/bridge.mjs
- `tests/native-project-switch.test.mjs` imports: desktop/ipc.mjs
- `tests/native-release.test.mjs` imports: tools/native-release.mjs
- `tests/native-session.test.mjs` imports: desktop/native-session.mjs
- `tests/native-shell-harness.mjs` imports: none
- `tests/native-shell-hooks.mjs` imports: tests/native-shell-harness.mjs
- `tests/native-shell-lifecycle.test.mjs` imports: desktop/native-dock.mjs, desktop/native-documents.mjs, desktop/native-workspace.mjs, desktop/window-manager.mjs, tests/native-shell-harness.mjs
- `tests/native-twin-observations.test.mjs` imports: lab/measurement.mjs, lab/native-twin-observations.mjs
- `tests/native-twin-topology.test.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `tests/native-window-manager.test.mjs` imports: desktop/window-manager.mjs
- `tests/native-workspace-authority.test.mjs` imports: desktop/native-workspace.mjs
- `tests/native-workspace-client.test.mjs` imports: ui/native-workspace-client.mjs
- `tests/nested-docking.test.mjs` imports: core/desktop-layout.mjs, studio/nested-docking.mjs
- `tests/network-observations.test.mjs` imports: lab/network-observations.mjs
- `tests/network-topology-view.test.mjs` imports: lab/network-observations.mjs
- `tests/next-studio.test.mjs` imports: desktop/main.mjs, studio/analysis.mjs, studio/engineering.mjs, studio/workspace-presets.mjs, tools/qa-workspace-coverage.mjs
- `tests/oaif-conformance-hook.test.mjs` imports: tools/oaif-conformance-hook.mjs
- `tests/oaif-deep-consumer.test.mjs` imports: services/oaif-compatibility.mjs, services/oaif-deep-consumer.mjs
- `tests/oaif-review-inspection.test.mjs` imports: lab/oaif-review-inspection.mjs
- `tests/oaif-review-panel.test.mjs` imports: lab/oaif-review-inspection.mjs, studio/oaif-review-panel.mjs
- `tests/oaif-root-discovery.test.mjs` imports: tools/oaif-consumer-source.mjs
- `tests/p01-live.test.mjs` imports: desktop/ipc.mjs
- `tests/p01-sustained-progress.test.mjs` imports: desktop/ipc.mjs, desktop/main.mjs
- `tests/package-discovery.test.mjs` imports: lab/package-discovery.mjs
- `tests/package-entrypoint-declaration.test.mjs` imports: none
- `tests/performance-harness.test.mjs` imports: tools/performance-harness.mjs
- `tests/photographic-studio-environment.test.mjs` imports: lab/renderer.mjs
- `tests/physical-adapter-boundary.test.mjs` imports: lab/network-observations.mjs
- `tests/physics-kernel.test.mjs` imports: lab/physics-kernel.mjs
- `tests/physics-powertrain.test.mjs` imports: lab/physics-powertrain.mjs
- `tests/physics-tires.test.mjs` imports: lab/physics-tires.mjs
- `tests/physics-vehicle.test.mjs` imports: lab/domain.mjs, lab/environment-models.mjs, lab/physics-tires.mjs, lab/physics-vehicle.mjs
- `tests/pre-region-focus.test.mjs` imports: none
- `tests/project-artifacts.test.mjs` imports: cli/project-artifacts.mjs, services/collaboration-metadata.mjs
- `tests/project-autosave.test.mjs` imports: cli/project-autosave.mjs, lab/project.mjs, services/storage.mjs
- `tests/project-context.test.mjs` imports: core/project-context.mjs
- `tests/project-git-status.test.mjs` imports: cli/project-git-status.mjs
- `tests/project-migration.test.mjs` imports: lab/project.mjs, tools/project-migration.mjs
- `tests/project-paths.test.mjs` imports: cli/project-paths.mjs, core/portable-project-paths.mjs
- `tests/project-restart-recovery.test.mjs` imports: cli/project-autosave.mjs, core/portable-project-paths.mjs, lab/project.mjs, services/storage.mjs, tools/project-sharing-package.mjs
- `tests/project-sharing-package.test.mjs` imports: lab/project.mjs, tools/project-sharing-package.mjs
- `tests/project-watch.test.mjs` imports: cli/project-watch.mjs, lab/project.mjs, services/storage.mjs
- `tests/project.test.mjs` imports: lab/domain.mjs, lab/project.mjs
- `tests/qa-dialog-plan.test.mjs` imports: tools/qa-dialog-plan.mjs
- `tests/qa-inventory-graph.test.mjs` imports: none
- `tests/qa-release-gate.test.mjs` imports: tools/qa-release-gate.mjs
- `tests/qa-visual-artifact.test.mjs` imports: tools/qa-visual-artifact.mjs
- `tests/qa-workspace-coverage.test.mjs` imports: tools/qa-workspace-coverage.mjs
- `tests/reference-performance.test.mjs` imports: tools/reference-performance.mjs
- `tests/register-provenance.test.mjs` imports: none
- `tests/release-record.test.mjs` imports: lab/release-record.mjs
- `tests/requirement-evidence-chain.test.mjs` imports: requirements/trace-model.mjs, studio/analysis.mjs
- `tests/requirements-draft.test.mjs` imports: requirements/draft-model.mjs
- `tests/requirements-engineering-completion.test.mjs` imports: requirements/artifact-signature.mjs, requirements/draft-model.mjs, requirements/reqif.mjs
- `tests/requirements-exchange.test.mjs` imports: requirements/artifact-signature.mjs, requirements/draft-model.mjs, requirements/reqif.mjs
- `tests/requirements-explorer.test.mjs` imports: requirements/trace-model.mjs
- `tests/requirements.test.mjs` imports: none
- `tests/response-text.test.mjs` imports: ui/response-text.mjs
- `tests/retention-policy.test.mjs` imports: lab/retention-policy.mjs
- `tests/runtime-bridge-admission.test.mjs` imports: lab/virtual-hardware.mjs, runtime/bridge.mjs
- `tests/runtime-bridge.test.mjs` imports: runtime/bridge.mjs
- `tests/runtime-host-routing.test.mjs` imports: core/contracts.mjs, desktop/ipc.mjs
- `tests/runtime-native-measurement.test.mjs` imports: core/contracts.mjs, desktop/ipc.mjs, lab/measurement.mjs
- `tests/runtime-observation.test.mjs` imports: core/contracts.mjs, studio/runtime-observation.mjs
- `tests/runtime-protocol.test.mjs` imports: core/contracts.mjs, runtime/bridge.mjs
- `tests/runtime-session-manager.test.mjs` imports: services/runtime-loopback-transport.mjs, services/runtime-session-manager.mjs
- `tests/runtime-typed-communication.test.mjs` imports: services/runtime-session-manager.mjs, services/runtime-typed-communication.mjs
- `tests/runtime-workspace.test.mjs` imports: core/contracts.mjs, core/saved-project-build.mjs, desktop/ipc.mjs, desktop/main.mjs, lab/project.mjs, services/storage.mjs, ui/runtime-client.mjs
- `tests/safety-evidence-binding.test.mjs` imports: lab/safety-project.mjs
- `tests/safety-project.test.mjs` imports: lab/safety-project.mjs
- `tests/safety-review-record.test.mjs` imports: lab/safety-project.mjs, tools/safety-review-record.mjs
- `tests/safety-validation-plan.test.mjs` imports: lab/safety-project.mjs, tools/safety-validation-plan.mjs
- `tests/saved-project-build.test.mjs` imports: core/saved-project-build.mjs
- `tests/scenario-assertions.test.mjs` imports: studio/analysis.mjs
- `tests/scenario-regression.test.mjs` imports: lab/domain.mjs, studio/analysis.mjs, studio/scenario-regression.mjs
- `tests/scene-editor.test.mjs` imports: lab/domain.mjs, lab/project.mjs, lab/scene-model.mjs
- `tests/scratch-recovery-consistency.test.mjs` imports: studio/scratch-recovery.mjs
- `tests/scratch-recovery.test.mjs` imports: studio/scratch-recovery.mjs
- `tests/sdv-bindings.test.mjs` imports: lab/sdv-bindings.mjs
- `tests/security-events.test.mjs` imports: lab/security-events.mjs
- `tests/semantic-rename.test.mjs` imports: core/semantic-rename.mjs
- `tests/sensor-boundary.test.mjs` imports: lab/adas-contract.mjs, lab/adas-controllers.mjs, lab/sensor-models.mjs, lab/sensor-recording.mjs, lab/sensor-schema.mjs
- `tests/sensor-framework.test.mjs` imports: lab/sensor-models.mjs, lab/sensor-recording.mjs, lab/sensor-rng.mjs, lab/sensor-scene.mjs, lab/sensor-schema.mjs, lab/sensor-views.mjs
- `tests/service-allocation.test.mjs` imports: lab/domain.mjs, studio/service-allocation.mjs
- `tests/si-motion.test.mjs` imports: lab/domain.mjs, lab/si-motion.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs
- `tests/signal-views.test.mjs` imports: lab/measurement.mjs, lab/signal-views.mjs
- `tests/simulation-adapters.test.mjs` imports: lab/simulation-adapters.mjs
- `tests/simulation-checkpoint-boundary.test.mjs` imports: lab/simulation-engine.mjs
- `tests/simulation-engine.test.mjs` imports: core/contracts.mjs, lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/virtual-hardware.mjs
- `tests/simulation-fidelity.test.mjs` imports: lab/simulation-fidelity.mjs
- `tests/simulation-result-admission.test.mjs` imports: lab/simulation-engine.mjs, lab/w3-data-platform.mjs
- `tests/simulation-sweep.test.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/simulation-sweep.mjs
- `tests/source-trace.test.mjs` imports: requirements/trace-model.mjs
- `tests/source-workbench.test.mjs` imports: core/source-workbench.mjs
- `tests/storage.test.mjs` imports: lab/project.mjs, services/storage.mjs
- `tests/tasks.test.mjs` imports: none
- `tests/test-discovery.test.mjs` imports: tools/run-tests.mjs
- `tests/tool-confidence.test.mjs` imports: none
- `tests/topology-workspace.test.mjs` imports: lab/domain.mjs, lab/topology-workspace.mjs
- `tests/trace-timeline.test.mjs` imports: diagnostics/view.mjs
- `tests/twin-imports-registry.test.mjs` imports: lab/digital-twin.mjs, lab/electronic-assembly.mjs, lab/gltf.mjs, lab/twin-imports.mjs, lab/twin-registry.mjs, requirements/artifact-signature.mjs
- `tests/twin-observed-visualization.test.mjs` imports: lab/measurement.mjs, lab/native-twin-observations.mjs, lab/renderer.mjs
- `tests/twin-shared-registry.test.mjs` imports: lab/twin-registry.mjs, services/collaboration-metadata.mjs, services/collaboration.mjs
- `tests/upstream-applicability.test.mjs` imports: requirements/upstream-applicability.mjs
- `tests/ux-accessibility.test.mjs` imports: lab/accessibility-model.mjs
- `tests/vehicle-geometry.test.mjs` imports: lab/domain.mjs, lab/vehicle-geometry.mjs
- `tests/vendor.test.mjs` imports: lab/vendor.mjs
- `tests/viewport-cameras.test.mjs` imports: lab/viewport-cameras.mjs
- `tests/virtual-hardware-deployment.test.mjs` imports: core/errors.mjs, lab/virtual-hardware.mjs
- `tests/visualization-controls.test.mjs` imports: lab/gltf.mjs, lab/renderer.mjs
- `tests/w1-render-configurations.test.mjs` imports: lab/render-config.mjs
- `tests/w1-render-features-nullengine.test.mjs` imports: lab/render-features.mjs
- `tests/w1-renderer-integration-nullengine.test.mjs` imports: lab/render-config.mjs, lab/renderer.mjs
- `tests/w2-environment-conditions.test.mjs` imports: lab/environment-conditions.mjs
- `tests/w2-environment-generator.test.mjs` imports: lab/environment-generator.mjs
- `tests/w2-environment-serialization.test.mjs` imports: lab/environment-conditions.mjs, lab/environment-generator.mjs, lab/environment-serialization.mjs
- `tests/w2-environment-validation.test.mjs` imports: lab/environment-conditions.mjs, lab/environment-generator.mjs, lab/environment-validation.mjs
- `tests/w2-scenario-document.test.mjs` imports: lab/scenario-document.mjs
- `tests/w2-scenario-simulation.test.mjs` imports: lab/scenario-document.mjs, lab/scenario-simulation.mjs
- `tests/w2-twin-components.test.mjs` imports: lab/twin-component-geometry.mjs, lab/twin-components.mjs, lab/twin-vehicle-classes.mjs
- `tests/w2-twin-functions.test.mjs` imports: lab/twin-components.mjs, lab/twin-functions.mjs, lab/twin-vehicle-classes.mjs
- `tests/w2-twin-integration.test.mjs` imports: lab/twin-components.mjs, lab/twin-functions.mjs, lab/twin-persistence.mjs, lab/twin-vehicle-classes.mjs
- `tests/w2-twin-vehicle-parameters.test.mjs` imports: lab/twin-vehicle-classes.mjs, lab/twin-vehicle-parameters.mjs
- `tests/w3-ai-scenario.test.mjs` imports: lab/w3-ai-scenario.mjs
- `tests/w3-asset-catalog.test.mjs` imports: lab/w3-data-platform.mjs
- `tests/w3-assets-pipeline.test.mjs` imports: lab/gltf.mjs, lab/w3-assets-pipeline.mjs
- `tests/w3-camera-cinematic-systems.test.mjs` imports: lab/w3-camera-cinematic-systems.mjs
- `tests/w3-camera-math.test.mjs` imports: lab/w3-camera-math.mjs
- `tests/w3-camera-nullengine.test.mjs` imports: lab/w3-camera-cinematic-systems.mjs
- `tests/w3-data-platform.test.mjs` imports: lab/w3-data-platform.mjs
- `tests/w3-delivery-package.test.mjs` imports: tools/w3-delivery-package.mjs
- `tests/w3-delivery-platform-support.test.mjs` imports: tools/w3-delivery-platform-support.mjs
- `tests/w3-delivery-sbom.test.mjs` imports: tools/w3-delivery-sbom.mjs
- `tests/w3-demo-a.test.mjs` imports: tools/w3-demo-a.mjs
- `tests/w3-demo-e.test.mjs` imports: tools/w3-demo-e.mjs
- `tests/w3-devws-codegen.test.mjs` imports: core/errors.mjs, lab/w3-devws-codegen.mjs
- `tests/w3-devws-virtual-ecu.test.mjs` imports: core/errors.mjs, lab/w3-devws-virtual-ecu.mjs
- `tests/w3-devws-workspace.test.mjs` imports: core/errors.mjs, lab/w3-devws-workspace.mjs
- `tests/w3-ee-architectures.test.mjs` imports: lab/domain.mjs, lab/w3-ee-architectures.mjs
- `tests/w3-evidence-collect.test.mjs` imports: tools/w3-evidence-collect.mjs
- `tests/w3-interop-fmi.test.mjs` imports: lab/w3-interop-fmi.mjs
- `tests/w3-interop-models.test.mjs` imports: lab/w3-interop-models.mjs
- `tests/w3-perf-benchmarks.test.mjs` imports: tools/w3-perf-benchmarks.mjs
- `tests/w3-perf-scene.test.mjs` imports: lab/w3-perf-scene.mjs
- `tests/w3-perf-stream.test.mjs` imports: lab/w3-perf-stream.mjs
- `tests/w3-plugin-host.test.mjs` imports: lab/w3-plugin-host.mjs
- `tests/w3-project-lifecycle.test.mjs` imports: lab/project.mjs, lab/w3-project-lifecycle.mjs
- `tests/w3-reliability-runtime.test.mjs` imports: lab/w3-reliability-runtime.mjs
- `tests/w3-security-gate.test.mjs` imports: lab/w3-security-gate.mjs
- `tests/w3-sim-batch.test.mjs` imports: lab/w3-sim-batch.mjs
- `tests/w3-sim-execution.test.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/w3-sim-execution.mjs
- `tests/w3-swa-model.test.mjs` imports: lab/domain.mjs, lab/w3-swa-model.mjs
- `tests/w3-test-execution.test.mjs` imports: lab/w3-test-execution.mjs
- `tests/w3-test-model.test.mjs` imports: lab/w3-test-model.mjs
- `tests/w3-test-report.test.mjs` imports: lab/w3-test-execution.mjs, lab/w3-test-report.mjs
- `tests/w3-test-run.test.mjs` imports: core/contracts.mjs, tools/w3-test-run.mjs
- `tests/w3-ux-cockpit.test.mjs` imports: lab/w3-ux-cockpit.mjs, lab/w3-ux-perspectives.mjs, studio/analysis.mjs
- `tests/w3-viz-engineering-views.test.mjs` imports: lab/w3-viz-engineering-views.mjs
- `tests/w3-viz-nullengine.test.mjs` imports: lab/w3-viz-engineering-views.mjs
- `tests/w4-render-effects.test.mjs` imports: lab/w4-render-effects.mjs
- `tests/w4-render-lighting.test.mjs` imports: lab/w4-render-lighting.mjs
- `tests/w4-render-materials.test.mjs` imports: lab/w4-render-materials.mjs
- `tests/w4-render-pipeline.test.mjs` imports: lab/w4-render-pipeline.mjs
- `tests/w4-render-surfaces.test.mjs` imports: studio/w4-render-surfaces.mjs
- `tests/workspace-persistence-scope.test.mjs` imports: lab/project.mjs, services/storage.mjs
- `tests/workspace-presets.test.mjs` imports: studio/workspace-presets.mjs
- `tests/workspace-selection.test.mjs` imports: core/workspace-selection.mjs
- `tests/wp06-accessibility.test.mjs` imports: studio/analysis.mjs
- `tests/wp06-assembly-recovery.test.mjs` imports: lab/electronic-assembly.mjs, studio/scratch-recovery.mjs
- `tests/wp06-asset-description.test.mjs` imports: lab/gltf.mjs
- `tests/wp06-dock-controls.test.mjs` imports: studio/nested-docking.mjs
- `tests/wp06-layout-review.test.mjs` imports: studio/layout-recovery.mjs
- `tests/wp06-live-presentation.test.mjs` imports: studio/analysis.mjs
- `tests/wp06-localized-controls.test.mjs` imports: studio/i18n.mjs
- `tests/wp06-media-companion.test.mjs` imports: studio/analysis.mjs
- `tests/wp06-scenario-input.test.mjs` imports: studio/analysis.mjs
- `tests/wp09-asset-worker.test.mjs` imports: lab/asset-worker-client.mjs
- `tests/wp09-batching-virtual.test.mjs` imports: lab/renderer.mjs, studio/virtual-window.mjs
- `tests/wp09-drm-clients.test.mjs` imports: tools/wp09-drm-clients.mjs
- `tests/wp09-host-metrics.test.mjs` imports: tools/wp09-host-metrics.mjs
- `tests/wp09-native-provider-benchmark.test.mjs` imports: tools/wp09-native-provider-benchmark.mjs
- `tests/wp09-overlay-performance.test.mjs` imports: studio/analysis.mjs
- `tests/wp09-plot.test.mjs` imports: studio/analysis.mjs
- `tests/wp09-renderer-frame.test.mjs` imports: lab/renderer.mjs
- `tests/wp09-retained-native.test.mjs` imports: desktop/native-documents.mjs, desktop/native-performance.mjs, studio/analysis.mjs
- `tests/zarc-contract-package.test.mjs` imports: contracts/contract-package.mjs, contracts/schema-subset.mjs, core/contracts.mjs

### collaboration

- `collaboration/client.mjs` imports: none
- `collaboration/collaboration.mjs` imports: collaboration/client.mjs

### contracts

- `contracts/contract-package.mjs` imports: contracts/schema-subset.mjs
- `contracts/schema-subset.mjs` imports: none

## Admitted bare specifiers

- `babylonjs` in `lab/renderer.mjs`: Locally served UMD build of the pinned viewport engine.
- `playwright` in `tools/browser-smoke.mjs`, `tools/replay-browser-smoke.mjs`: Browser automation used only by the smoke runner.
- `playwright` in `tests/runtime-workspace.test.mjs`: Optional browser integration fixture test in the existing browser verification environment.
- `playwright` in `tools/qa-browser-controls.mjs`: Agent 12 synthetic browser controls and renderer fallback regression runner.
- `playwright` in `tests/next-studio.test.mjs`: New vehicle-centric frontend browser journey in the existing browser verification environment.
- `electron` in `desktop/native-shell.mjs`: Optional operator-supplied native candidate; not an admitted default runtime dependency or release qualification.
- `playwright` in `tests/i18n-browser.test.mjs`, `tools/accessibility-browser.mjs`, `tools/qa-control-snapshot-fixture.mjs`, `tools/visualization-qualification.mjs`, `tools/wp09-browser-benchmark.mjs`: Optional browser verification runners already introduced by concurrent work packages.
- `axe-core` in `tools/accessibility-browser.mjs`: Optional accessibility verification runner, not a renderer dependency.
- `/lab/renderer.mjs` in `tools/visualization-qualification.mjs`: Browser-origin dynamic import inside a visualization qualification test.
- `/lab/domain.mjs` in `tools/visualization-qualification.mjs`: Browser-origin dynamic import inside a visualization qualification test.
- `playwright` in `tools/wp08-collaboration-browser.mjs`, `tools/wp09-asset-worker-browser.mjs`, `tools/wp09-virtual-browser.mjs`, `tools/wp09-windowed-browser.mjs`: Browser automation for the WP08 and WP09 qualification harnesses, provisioned without a lockfile entry by the workflow that runs them.
- `playwright` in `tools/demo-e-live.mjs`: Demo E live media-export leg: optional browser capture provisioned outside the lockfile by the verifying workflow (no new npm dependency); the leg stays on the INJECTED-STUB surface when Playwright or Chromium is absent.
- `/lab/asset-worker-client.mjs` in `tools/wp09-asset-worker-browser.mjs`: Browser-origin import of the asset worker client served at the page origin.
- `/studio/virtual-window.mjs` in `tools/wp09-virtual-browser.mjs`: Browser-origin import of the virtual window composition served at the page origin.
- `/lab/project.mjs` in `collaboration/collaboration.mjs`: Browser-origin import of the project document by the collaboration page.
- `/lab/architecture-model.mjs` in `collaboration/collaboration.mjs`: Browser-origin import of architecture comparison by the collaboration page.
- `/core/source-workbench.mjs` in `collaboration/collaboration.mjs`: Browser-origin import of line change diffing by the collaboration page.
- `/lab/twin-registry.mjs` in `collaboration/collaboration.mjs`: Browser-origin import of the asset registry by the collaboration page.
- `/requirements/draft-model.mjs` in `collaboration/collaboration.mjs`: Browser-origin import of requirement draft comparison by the collaboration page.
- `/lab/render-features.mjs` in `tools/demo-e-live.mjs`: Browser-origin import of the admitted W1 render features inside the Demo E live capture fixture page.

## Admitted cross-layer edges

- `tools/wp08-collaboration-browser.mjs` imports `services/storage.mjs`: The collaboration browser harness seeds a real project store, so it opens the storage service it is qualifying.
- `tools/wp08-collaboration-browser.mjs` imports `cli/collaboration.mjs`: The harness reuses the reviewed collaboration entry point to provision and start a session instead of reimplementing it.
- `tools/wp09-native-provider-benchmark.mjs` imports `runtime/bridge.mjs`: The native provider benchmark supervises the runtime bridge it measures under an explicit operator authorization.
- `cli/delivery-preview.mjs` imports `contracts/contract-package.mjs`: The explicit offline recipient preview reuses the vendored contract validator; the contracts layer remains independent and has no host authority.
- `tools/demo-d.mjs` imports `diagnostics/injection.mjs`: The Demo D harness (mission §54) composes the virtual diagnostic environment modules into one headless end-to-end scenario.
- `tools/demo-d.mjs` imports `diagnostics/session.mjs`: The Demo D harness (mission §54) composes the virtual diagnostic environment modules into one headless end-to-end scenario.
- `tools/demo-d.mjs` imports `diagnostics/fault-tree.mjs`: The Demo D harness (mission §54) composes the virtual diagnostic environment modules into one headless end-to-end scenario.
- `tools/demo-d.mjs` imports `diagnostics/history.mjs`: The Demo D harness (mission §54) composes the virtual diagnostic environment modules into one headless end-to-end scenario.
- `tools/demo-d.mjs` imports `diagnostics/export.mjs`: The Demo D harness (mission §54) composes the virtual diagnostic environment modules into one headless end-to-end scenario.
- `tools/demo-d.mjs` imports `diagnostics/dtc.mjs`: The Demo D harness (mission §54) composes the virtual diagnostic environment modules into one headless end-to-end scenario.
- `tools/w2-file-store.mjs` imports `diagnostics/history.mjs`: The tooling file store persists and reloads append-only diagnostic history entries and revalidates them on load.
- `tools/w3-demo-a.mjs` imports `contracts/contract-package.mjs`: Reference demonstration A (mission S51-08) integrates the vendored ZARC interface contract package with full SHA-256 and git-blob integrity verification; the contracts layer stays independent and this edge grants no host authority.
- `services/runtime-bridge-transport.mjs` imports `runtime/bridge.mjs`: The W2 runtime-session bridge transport wraps the existing runtime bridge mechanisms (discoverRuntime/RuntimeSession, fixed profiles, sha256-chained evidence) instead of inventing a second execution path; Linux/CI-only real-upstream execution stays exactly as the bridge defines it.
- `tools/demo-c-campaign.mjs` imports `services/demo-c-campaign.mjs`: The mission §53 Demo C campaign CLI runs the reference campaign service headless and writes its honest evidence report.
- `tools/demo-c-campaign.mjs` imports `services/runtime-loopback-transport.mjs`: The Demo C campaign CLI offers the documented FIXTURE loopback transport for development runs, tagged FIXTURE and never presented as real interop.
- `tools/demo-c-campaign.mjs` imports `services/runtime-bridge-transport.mjs`: The Demo C campaign CLI can select the real-upstream bridge transport on Linux/CI, which wraps runtime/bridge.mjs through the session transport contract.
- `lab/demo-environment-core.mjs` imports `diagnostics/injection.mjs`: The WS1 demo-environment orchestrator wires the existing virtual diagnostic environment into the deterministic build order (diagnostics stage) instead of reimplementing it; the environment remains VIRTUAL_ONLY observation-only.
- `lab/demo-environment-core.mjs` imports `services/runtime-session-manager.mjs`: The WS1 demo-environment orchestrator deploys the generated executable-app skeleton through the existing runtime session manager (S51-10) rather than reimplementing session lifecycle; the session stays FIXTURE-class with real_interop:false.
- `lab/demo-environment-core.mjs` imports `services/runtime-loopback-transport.mjs`: The WS1 demo-environment orchestrator uses the documented loopback FIXTURE transport for its runtime session leg; it is never evidence of real ZARC interop (mission §25) and is labelled as such in the report.
- `tools/demo-environment.mjs` imports `contracts/contract-package.mjs`: The WS1 demo-environment CLI loads the vendored ZARC contract package for the S51-08 integrity record, mirroring the admitted edge of tools/w3-demo-a.mjs; the contracts layer remains independent and holds no host authority.
- `tools/demo-c-live.mjs` imports `services/demo-c-campaign.mjs`: The Demo C live runner reuses the reviewed campaign to trace all thirteen §53 legs over the admitted loopback fixture transport rather than reimplementing the protocol.
- `tools/demo-c-live.mjs` imports `services/runtime-loopback-transport.mjs`: The Demo C live runner drives the deterministic loopback FIXTURE transport; every leg is tagged real_interop:false and never claims real ZARC interop.
- `tools/demo-c-live.mjs` imports `services/runtime-session-manager.mjs`: The Demo C live runner builds the in-memory hash-chained evidence ledger and re-verifies its chain end to end as committed evidence.
- `tools/demo-c-live.mjs` imports `lab/demo-runtime-interop.mjs`: The Demo C live runner records the honest ZARC peer interop status (genuine exchange or fail-closed NOT-RUN with reason) instead of faking real interop.
- `tools/demo-d-live.mjs` imports `diagnostics/export.mjs`: The Demo D live runner re-validates the generated result bundle through the admitted export module, enforcing the class-equality rule rather than relabelling classes.
- `lab/demo-diagnostics-view.mjs` imports `diagnostics/fault-tree.mjs`: The diagnostics workspace view binds its fault-tree panel to the admitted fault-tree layout and node-state contract; it consumes state through admitted edges only and adds no transport or host surface.
- `lab/demo-diagnostics-view.mjs` imports `diagnostics/dtc.mjs`: The diagnostics workspace view binds its DTC panel to the admitted DTC memory snapshot and code-validation contract.
- `lab/demo-diagnostics-view.mjs` imports `diagnostics/injection.mjs`: The diagnostics workspace view binds its injection, recovery and defined-state panels to the admitted injection/recovery reports, keeping every panel hard-labelled VIRTUAL_ONLY.

## Rules enforced here

- Every file pattern a layer declares must resolve to at least one source on disk, so the manifest cannot keep naming a module that a later consolidation removed.
- A `_planned` entry must not name a file that exists: if it does, that file is either an unclassified source or a claim about work that is already finished.
- A file in a covered tree that belongs to no layer is a failure, so a new directory cannot be added silently.
- A relative import must resolve inside a covered tree; the layering is closed, not advisory.
- An edge is permitted only when the source layer lists the target layer in `may_import`.
- Node built-ins are refused outside the tooling layers, so `core` and `domain` stay environment-neutral.
- A bare specifier is permitted only for the file that declares it, with a stated reason.
- An edge outside a layer's `may_import` is admitted only when both files are named individually, so a grant for one harness never opens the edge for its layer.
- An import cycle is a failure: layering that loops cannot be compiled down or tested independently.

## Limits

- The check parses static `import`, re-export and literal dynamic `import()` forms. It does not evaluate computed module specifiers, so a path built at run time would escape the check; there are none today.
- Layer membership is expressed by directory and file patterns, not by symbol, so a legal edge can still carry an unsuitable symbol.
- This is a structural check inside one repository. It says nothing about runtime isolation, process boundaries or packaging, which remain unbuilt.
