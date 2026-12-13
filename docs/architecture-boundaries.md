# Architecture boundaries

Published by `tools/architecture.py` from `architecture/boundaries.json` and the resolved import graph. Every statement below is a fact read from this repository; edit the manifest or the code, never this file.

## Layers

| Layer | Files | May import | Node built-ins | Description |
| --- | --- | --- | --- | --- |
| core | 9 | nothing | refused | Headless contracts and services: error taxonomy, fixed-step clock, bounded event bus, versioned schema registry, and the protocol-version-1 contracts shared by every consumer. Environment-neutral, so no Node built-in may appear here. |
| domain | 27 | core | refused | Engineering model: project document and lifecycle, dynamics, signal namespace, declarative packages, bounded geometry admission, and the vehicle geometry kernel. Pure data and rules, no rendering and no DOM. |
| view | 3 | core, domain | refused | Presentation: the Babylon viewport and its scene graph. Consumes immutable snapshots and never owns engineering state. |
| app | 10 | core, domain, view, ui | refused | Composition root of the browser application: wires elements, provider and view to the domain. |
| studio | 5 | core, domain, view, ui, diagnostics | refused | Clean-sheet vehicle-centric application and direct presentation composition over admitted engineering modules. No imports from previous application controllers or privileged host layers. |
| services | 1 | core, domain | permitted | Workspace, storage and project-session services. File access is authorized by the trusted local operator or host-issued grants; no renderer may import this layer. Only storage.mjs currently exists; workspace.mjs and project-session.mjs are planned (see _planned). |
| ui | 1 | core, domain | refused | Professional shell: commands, panels and themes. Environment-neutral presentation over immutable contracts; never reaches the filesystem and never decides authorization. Only runtime-client.mjs currently exists; shell.mjs, commands.mjs, panels.mjs, and themes.mjs are planned (see _planned). |
| cli | 2 | core, domain, services, runtime | permitted | Command-line entry points that reuse services and contracts rather than reimplementing them. Main and workspace are separate local entry points; workspace takes an explicitly operator-selected directory. |
| desktop | 4 | core, domain, services, ui, runtime | permitted | Desktop host: main process, inter-process protocol and IPC adapters. The main.mjs, ipc.mjs, development.mjs and build-evidence.mjs modules currently exist; protocol.mjs is planned (see _planned). Only ES modules are classified, so a CommonJS preload under desktop/ is outside this manifest and outside the check; until tools/architecture.py gains a CommonJS-aware resolver, the preload require() graph is unverified and the native boundary must not be called enforced. |
| runtime | 1 | core | permitted | Trusted host-only native execution adapters. Supervises fixed upstream providers and consumes core contracts; no renderer or direct hardware authority. |
| legacy | 1 | nothing | refused | Historical 0.1 domain model retained only for its regression tests; its obsolete renderer has been removed. No product layer may import it. |
| tooling | 14 | core, domain, view, app | permitted | Repository tools and validators. May read the code they check, and may use Node built-ins. |
| diagnostics | 5 | nothing | refused | Offline read-only diagnostic inspection, synthetic model and review presentation. No transport, device I/O, host authority or Node built-ins. |
| test | 68 | core, domain, view, app, services, ui, cli, desktop, tooling, legacy, runtime, diagnostics, studio | permitted | Node test suite. May observe every layer, including the server-side services and the desktop host it must keep honest, and the legacy demonstration. |

## Members

### core

- `core/bus.mjs` imports: core/errors.mjs
- `core/clock.mjs` imports: core/errors.mjs
- `core/contracts.mjs` imports: core/errors.mjs
- `core/errors.mjs` imports: none
- `core/project-context.mjs` imports: none
- `core/saved-project-build.mjs` imports: core/project-context.mjs
- `core/schema.mjs` imports: core/errors.mjs
- `core/semantic-rename.mjs` imports: none
- `core/source-workbench.mjs` imports: none

### domain

- `lab/architecture-model.mjs` imports: lab/domain.mjs
- `lab/architecture-topology.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs
- `lab/dbc-profile.mjs` imports: none
- `lab/domain.mjs` imports: none
- `lab/extension-sdk-v1.mjs` imports: lab/domain.mjs
- `lab/gltf.mjs` imports: none
- `lab/legacy-format-metadata.mjs` imports: none
- `lab/measurement-analysis.mjs` imports: lab/measurement.mjs
- `lab/measurement.mjs` imports: core/contracts.mjs, lab/simulation-reference.mjs, lab/vendor.mjs
- `lab/network-observations.mjs` imports: lab/measurement.mjs
- `lab/project.mjs` imports: lab/domain.mjs
- `lab/retention-policy.mjs` imports: none
- `lab/safety-project.mjs` imports: requirements/draft-model.mjs
- `lab/si-motion.mjs` imports: lab/domain.mjs
- `lab/simulation-engine.mjs` imports: core/clock.mjs, core/errors.mjs
- `lab/simulation-reference.mjs` imports: core/errors.mjs, lab/domain.mjs, lab/si-motion.mjs, lab/simulation-engine.mjs, lab/virtual-hardware.mjs
- `lab/simulation-sweep.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs
- `lab/standards-inventory.mjs` imports: none
- `lab/topology-workspace.mjs` imports: lab/architecture-topology.mjs, lab/domain.mjs, lab/project.mjs
- `lab/vehicle-geometry.mjs` imports: none
- `lab/vendor.mjs` imports: lab/domain.mjs
- `lab/virtual-hardware.mjs` imports: core/errors.mjs
- `requirements/artifact-signature.mjs` imports: none
- `requirements/draft-model.mjs` imports: none
- `requirements/reqif.mjs` imports: requirements/draft-model.mjs
- `requirements/trace-model.mjs` imports: none
- `requirements/upstream-applicability.mjs` imports: none

### view

- `lab/architecture-viewport.mjs` imports: lab/vehicle-geometry.mjs
- `lab/instruments.mjs` imports: lab/measurement.mjs
- `lab/renderer.mjs` imports: lab/gltf.mjs, lab/vehicle-geometry.mjs

### app

- `lab/app.mjs` imports: lab/domain.mjs, lab/project.mjs, lab/renderer.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/vendor.mjs
- `lab/architecture-studio.mjs` imports: lab/architecture-model.mjs, lab/architecture-viewport.mjs, lab/domain.mjs, lab/project.mjs, lab/simulation-reference.mjs, ui/runtime-client.mjs
- `lab/measurement-entry.mjs` imports: lab/measurement-studio.mjs
- `lab/measurement-studio.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, ui/runtime-client.mjs
- `lab/replay.mjs` imports: lab/measurement.mjs
- `lab/source-studio.mjs` imports: core/semantic-rename.mjs, core/source-workbench.mjs, ui/runtime-client.mjs
- `lab/topology-studio.mjs` imports: lab/domain.mjs, lab/project.mjs, lab/topology-workspace.mjs, ui/runtime-client.mjs
- `lab/workspace.mjs` imports: core/contracts.mjs, lab/domain.mjs, lab/instruments.mjs, lab/measurement.mjs, lab/project.mjs, lab/renderer.mjs, ui/runtime-client.mjs
- `requirements/draft-store.mjs` imports: requirements/draft-model.mjs
- `requirements/explorer.mjs` imports: requirements/artifact-signature.mjs, requirements/draft-model.mjs, requirements/draft-store.mjs, requirements/reqif.mjs, requirements/trace-model.mjs, requirements/upstream-applicability.mjs, ui/runtime-client.mjs

### studio

- `studio/app.mjs` imports: core/source-workbench.mjs, diagnostics/view.mjs, lab/architecture-model.mjs, lab/domain.mjs, lab/measurement-analysis.mjs, lab/measurement.mjs, lab/project.mjs, lab/renderer.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, requirements/trace-model.mjs, studio/development.mjs, studio/project-services.mjs, studio/requirements.mjs, studio/runtime.mjs
- `studio/development.mjs` imports: ui/runtime-client.mjs
- `studio/project-services.mjs` imports: core/saved-project-build.mjs, lab/project.mjs, ui/runtime-client.mjs
- `studio/requirements.mjs` imports: requirements/draft-model.mjs
- `studio/runtime.mjs` imports: core/contracts.mjs, lab/measurement.mjs, lab/project.mjs, lab/renderer.mjs, ui/runtime-client.mjs

### services

- `services/storage.mjs` imports: lab/project.mjs

### ui

- `ui/runtime-client.mjs` imports: core/contracts.mjs, core/project-context.mjs, core/saved-project-build.mjs, lab/project.mjs

### cli

- `cli/main.mjs` imports: core/source-workbench.mjs, lab/architecture-model.mjs, lab/domain.mjs, lab/extension-sdk-v1.mjs, lab/measurement.mjs, lab/project.mjs
- `cli/workspace.mjs` imports: services/storage.mjs

### desktop

- `desktop/build-evidence.mjs` imports: none
- `desktop/development.mjs` imports: core/contracts.mjs, desktop/build-evidence.mjs, lab/architecture-model.mjs, lab/project.mjs
- `desktop/ipc.mjs` imports: core/contracts.mjs, core/errors.mjs, lab/project.mjs, runtime/bridge.mjs
- `desktop/main.mjs` imports: core/contracts.mjs, core/project-context.mjs, desktop/development.mjs, desktop/ipc.mjs, lab/project.mjs, services/storage.mjs

### runtime

- `runtime/bridge.mjs` imports: core/contracts.mjs

### legacy

- `src/domain.mjs` imports: none

### tooling

- `tools/browser-smoke.mjs` imports: none
- `tools/licence-policy.mjs` imports: none
- `tools/licence.mjs` imports: tools/licence-policy.mjs
- `tools/make-asset.mjs` imports: none
- `tools/measurement-archive.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, tools/measurement-inspect.mjs
- `tools/measurement-inspect.mjs` imports: lab/measurement.mjs
- `tools/measurement-review.mjs` imports: lab/measurement-analysis.mjs, tools/measurement-archive.mjs
- `tools/performance-harness.mjs` imports: none
- `tools/qa-browser-controls.mjs` imports: none
- `tools/qa-release-gate.mjs` imports: none
- `tools/reference-performance.mjs` imports: lab/domain.mjs, lab/simulation-reference.mjs, tools/performance-harness.mjs
- `tools/replay-browser-smoke.mjs` imports: lab/measurement.mjs
- `tools/safety-project.mjs` imports: lab/safety-project.mjs
- `tools/simulation-headless.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/simulation-sweep.mjs

### diagnostics

- `diagnostics/app.mjs` imports: diagnostics/view.mjs, diagnostics/virtual-ecu.mjs
- `diagnostics/lifecycle.mjs` imports: none
- `diagnostics/review.mjs` imports: none
- `diagnostics/view.mjs` imports: diagnostics/review.mjs
- `diagnostics/virtual-ecu.mjs` imports: none

### test

- `tests/agent02-engineering-cli.test.mjs` imports: cli/main.mjs, lab/architecture-model.mjs, lab/project.mjs
- `tests/agent05-architecture.test.mjs` imports: lab/architecture-model.mjs, lab/domain.mjs, lab/simulation-reference.mjs, lab/vehicle-geometry.mjs
- `tests/agent06-interoperability.test.mjs` imports: lab/dbc-profile.mjs
- `tests/agent06-legacy-formats.test.mjs` imports: lab/legacy-format-metadata.mjs
- `tests/agent06-standards-inventory.test.mjs` imports: lab/standards-inventory.mjs
- `tests/agent06-xml-metadata.test.mjs` imports: none
- `tests/architecture-topology.test.mjs` imports: lab/architecture-model.mjs, lab/architecture-topology.mjs, lab/domain.mjs
- `tests/architecture.test.mjs` imports: none
- `tests/baseline.test.mjs` imports: none
- `tests/benchmark.test.mjs` imports: none
- `tests/build-evidence.test.mjs` imports: desktop/build-evidence.mjs
- `tests/cli.test.mjs` imports: lab/project.mjs
- `tests/contracts.test.mjs` imports: core/contracts.mjs, core/errors.mjs
- `tests/core.test.mjs` imports: core/bus.mjs, core/clock.mjs, core/errors.mjs, core/schema.mjs
- `tests/diagnostic-lifecycle.test.mjs` imports: diagnostics/lifecycle.mjs
- `tests/diagnostic-odx.test.mjs` imports: none
- `tests/diagnostic-review.test.mjs` imports: diagnostics/review.mjs
- `tests/diagnostic-view.test.mjs` imports: diagnostics/view.mjs
- `tests/diagnostic-virtual.test.mjs` imports: diagnostics/virtual-ecu.mjs
- `tests/domain.test.mjs` imports: src/domain.mjs
- `tests/evidence.test.mjs` imports: lab/domain.mjs, lab/vendor.mjs
- `tests/extension-sdk-v1.test.mjs` imports: cli/main.mjs, lab/extension-sdk-v1.mjs, lab/project.mjs
- `tests/features.test.mjs` imports: none
- `tests/gltf.test.mjs` imports: lab/gltf.mjs
- `tests/lab.test.mjs` imports: lab/domain.mjs, lab/renderer.mjs
- `tests/licence-policy.test.mjs` imports: tools/licence-policy.mjs
- `tests/licence.test.mjs` imports: tools/licence.mjs
- `tests/measurement-analysis.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement-studio.mjs, lab/measurement.mjs
- `tests/measurement-archive.test.mjs` imports: lab/measurement.mjs, tools/measurement-archive.mjs
- `tests/measurement-inspect.test.mjs` imports: lab/measurement.mjs, tools/measurement-inspect.mjs
- `tests/measurement-review.test.mjs` imports: lab/measurement-analysis.mjs, lab/measurement.mjs, tools/measurement-review.mjs
- `tests/measurement.test.mjs` imports: lab/instruments.mjs, lab/measurement.mjs, lab/simulation-reference.mjs
- `tests/native-development.test.mjs` imports: core/contracts.mjs, desktop/development.mjs, lab/project.mjs
- `tests/native-grant.test.mjs` imports: runtime/bridge.mjs
- `tests/native-project-switch.test.mjs` imports: desktop/ipc.mjs
- `tests/network-observations.test.mjs` imports: lab/network-observations.mjs
- `tests/next-studio.test.mjs` imports: desktop/main.mjs
- `tests/p01-live.test.mjs` imports: desktop/ipc.mjs
- `tests/p01-sustained-progress.test.mjs` imports: desktop/ipc.mjs, desktop/main.mjs
- `tests/performance-harness.test.mjs` imports: tools/performance-harness.mjs
- `tests/project-context.test.mjs` imports: core/project-context.mjs
- `tests/project.test.mjs` imports: lab/domain.mjs, lab/project.mjs
- `tests/qa-release-gate.test.mjs` imports: tools/qa-release-gate.mjs
- `tests/reference-performance.test.mjs` imports: tools/reference-performance.mjs
- `tests/register-provenance.test.mjs` imports: none
- `tests/requirements-draft.test.mjs` imports: requirements/draft-model.mjs
- `tests/requirements-exchange.test.mjs` imports: requirements/artifact-signature.mjs, requirements/draft-model.mjs, requirements/reqif.mjs
- `tests/requirements-explorer.test.mjs` imports: requirements/trace-model.mjs
- `tests/requirements.test.mjs` imports: none
- `tests/retention-policy.test.mjs` imports: lab/retention-policy.mjs
- `tests/runtime-bridge.test.mjs` imports: runtime/bridge.mjs
- `tests/runtime-host-routing.test.mjs` imports: core/contracts.mjs, desktop/ipc.mjs
- `tests/runtime-native-measurement.test.mjs` imports: core/contracts.mjs, desktop/ipc.mjs, lab/measurement.mjs
- `tests/runtime-workspace.test.mjs` imports: core/contracts.mjs, core/saved-project-build.mjs, desktop/ipc.mjs, desktop/main.mjs, lab/project.mjs, services/storage.mjs, ui/runtime-client.mjs
- `tests/safety-project.test.mjs` imports: lab/safety-project.mjs
- `tests/saved-project-build.test.mjs` imports: core/saved-project-build.mjs
- `tests/semantic-rename.test.mjs` imports: core/semantic-rename.mjs
- `tests/si-motion.test.mjs` imports: lab/domain.mjs, lab/si-motion.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs
- `tests/simulation-engine.test.mjs` imports: core/contracts.mjs, lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/virtual-hardware.mjs
- `tests/simulation-sweep.test.mjs` imports: lab/domain.mjs, lab/simulation-engine.mjs, lab/simulation-reference.mjs, lab/simulation-sweep.mjs
- `tests/source-trace.test.mjs` imports: requirements/trace-model.mjs
- `tests/source-workbench.test.mjs` imports: core/source-workbench.mjs
- `tests/storage.test.mjs` imports: lab/project.mjs, services/storage.mjs
- `tests/tasks.test.mjs` imports: none
- `tests/topology-workspace.test.mjs` imports: lab/domain.mjs, lab/topology-workspace.mjs
- `tests/upstream-applicability.test.mjs` imports: requirements/upstream-applicability.mjs
- `tests/vehicle-geometry.test.mjs` imports: lab/domain.mjs, lab/vehicle-geometry.mjs
- `tests/vendor.test.mjs` imports: lab/vendor.mjs

## Admitted bare specifiers

- `babylonjs` in `lab/renderer.mjs`: Locally served UMD build of the pinned viewport engine.
- `playwright` in `tools/browser-smoke.mjs`, `tools/replay-browser-smoke.mjs`: Browser automation used only by the smoke runner.
- `playwright` in `tests/runtime-workspace.test.mjs`: Optional browser integration fixture test in the existing browser verification environment.
- `playwright` in `tools/qa-browser-controls.mjs`: Agent 12 synthetic browser controls and renderer fallback regression runner.
- `playwright` in `tests/next-studio.test.mjs`: New vehicle-centric frontend browser journey in the existing browser verification environment.

## Rules enforced here

- A file in a covered tree that belongs to no layer is a failure, so a new directory cannot be added silently.
- A relative import must resolve inside a covered tree; the layering is closed, not advisory.
- An edge is permitted only when the source layer lists the target layer in `may_import`.
- Node built-ins are refused outside the tooling layers, so `core` and `domain` stay environment-neutral.
- A bare specifier is permitted only for the file that declares it, with a stated reason.
- An import cycle is a failure: layering that loops cannot be compiled down or tested independently.

## Limits

- The check parses static `import`, re-export and literal dynamic `import()` forms. It does not evaluate computed module specifiers, so a path built at run time would escape the check; there are none today.
- Layer membership is expressed by directory and file patterns, not by symbol, so a legal edge can still carry an unsuitable symbol.
- This is a structural check inside one repository. It says nothing about runtime isolation, process boundaries or packaging, which remain unbuilt.
