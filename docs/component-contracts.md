# Component Contracts

This document formalizes the component interface specifications, data flow contracts, schema versioning policy, dependency direction rules, and compatibility policy for ZARC-Studio.

## 1. Component Interface Specifications

### 1.1 Layer Boundaries

Every component belongs to exactly one layer. The layer determines what the component may import and what it may not.

| Layer | Environment | May Import | Node Built-ins |
|-------|-------------|-----------|----------------|
| core | neutral | nothing | refused |
| domain | neutral | core | refused |
| view | browser | core, domain | refused |
| app | browser | core, domain, view, ui | refused |
| services | node | core, domain | permitted |
| ui | neutral | core, domain | refused |
| cli | node | core, domain, services, runtime | permitted |
| desktop | node | core, domain, services, ui, runtime | permitted |
| runtime | node | core | permitted |
| legacy | browser | nothing | refused |
| tooling | node | core, domain, view, app | permitted |
| diagnostics | neutral | nothing | refused |
| test | node | all layers | permitted |

`architecture/boundaries.json` is the enforced authority for layer classification (§4.1, rule 1). Two layers in the table above are no longer declared in it: `app` and `legacy` were retired in commit `122205d0` ("Retire previous frontend applications and legacy tree"), and the manifest contains neither. Three layers the manifest does declare are not enumerated here: `studio`, `collaboration` and `contracts`. The table is therefore a subset of the enforced layer set, and where it disagrees with the manifest, the manifest governs.

### 1.2 Component Categories

Components are classified by reuse decision in `architecture/reuse-catalog.json`:

| Decision | Meaning |
|----------|---------|
| `reuse` | Use existing implementation as-is. Tests are review leads, not per-module acceptance evidence. |
| `adapter` | Existing implementation adapted at the layer boundary. The adapter never makes the adapted component authoritative for a different concern. |
| `retain-only` | Frozen historical artifact. Retained as a record; no active layer may import it. |

### 1.3 Component Inventory

| Component ID | Layer | Decision | Paths | Rationale |
|-------------|-------|----------|-------|-----------|
| `core-contracts` | core | reuse | `core/bus.mjs`, `core/clock.mjs`, `core/contracts.mjs`, `core/errors.mjs`, `core/schema.mjs` | Versioned contracts, bounded bus, errors, clock; environment-neutral |
| `source-model` | core | reuse | `core/source-workbench.mjs` | Source workbench models; no arbitrary native execution |
| `project-graph` | domain | reuse | `lab/domain.mjs`, `lab/project.mjs`, `lab/architecture-model.mjs`, `lab/architecture-topology.mjs`, `lab/topology-workspace.mjs` | Graph, project lifecycle, topology rules |
| `simulation` | domain | reuse | `lab/simulation-engine.mjs`, `lab/simulation-reference.mjs`, `lab/virtual-hardware.mjs`, `lab/vehicle-geometry.mjs`, `lab/si-motion.mjs` | Deterministic reference simulation |
| `measurement` | domain | reuse | `lab/measurement.mjs`, `lab/measurement-analysis.mjs`, `lab/network-observations.mjs` | Sample and offline analysis models |
| `formats` | domain | reuse | `lab/dbc-profile.mjs`, `lab/legacy-format-metadata.mjs`, `lab/standards-inventory.mjs`, `lab/vendor.mjs`, `lab/gltf.mjs` | Bounded parsers and inventories |
| `requirements` | domain | reuse | `requirements/artifact-signature.mjs`, `requirements/draft-model.mjs`, `requirements/reqif.mjs`, `requirements/trace-model.mjs` | Draft and exchange models |
| `safety-project` | domain | reuse | `lab/safety-project.mjs` | Offline safety project records |
| `presentation` | view | adapter | `lab/architecture-viewport.mjs`, `lab/instruments.mjs`, `lab/renderer.mjs` | Presentation adapters at view boundary |
| `browser-composition` | app | adapter | **Retired — none of the listed paths exist.** Formerly `lab/app.mjs`, `lab/architecture-studio.mjs`, `lab/measurement-entry.mjs`, `lab/measurement-studio.mjs`, `lab/replay.mjs`, `lab/source-studio.mjs`, `lab/topology-studio.mjs`, `lab/workspace.mjs` and `requirements/explorer.mjs`, all removed in `122205d0`. `app` is no longer declared in `architecture/boundaries.json`; the current browser composition root is `studio/app.mjs`, loaded by `index.html`. `requirements/draft-store.mjs` still exists, but the manifest classifies it under `ui`, not `requirements`. | Entry points; do not duplicate domain rules |
| `host-client` | ui | adapter | `ui/runtime-client.mjs` | Same-origin client adapter; host is authority. Planned, not yet implemented: `ui/shell.mjs`, `ui/commands.mjs`, `ui/panels.mjs`, `ui/themes.mjs` |
| `cli` | cli | adapter | `cli/main.mjs`, `cli/workspace.mjs` | CLI entry points reusing domain functions |
| `native-host` | desktop | adapter | `desktop/ipc.mjs`, `desktop/main.mjs` | Native operations behind host contracts. Planned, not yet implemented: `desktop/protocol.mjs` |
| `runtime` | runtime | adapter | `runtime/bridge.mjs` | Upstream provider bridge |
| `diagnostics` | diagnostics | adapter | `diagnostics/lifecycle.mjs`, `diagnostics/review.mjs`, `diagnostics/view.mjs`, `diagnostics/virtual-ecu.mjs`. **Retired:** `diagnostics/app.mjs` was removed in `122205d0` and does not exist; the manifest declares this layer by the pattern `diagnostics/*.mjs` rather than by enumeration. | Offline diagnostics boundary |
| `project-storage` | services | reuse | `services/storage.mjs` | Bounded local project store. Planned, not yet implemented: `services/workspace.mjs`, `services/project-session.mjs` |
| `declarative-extension-sdk-v1` | domain | adapter | `lab/extension-sdk-v1.mjs` | Bounded declarative discovery |
| `legacy-demo` | legacy | retain-only | **Retired — neither path exists and `src/` is not present in the tree.** `src/app.mjs` and `src/domain.mjs` were removed in `122205d0`, and `legacy` is no longer declared in `architecture/boundaries.json`. | Frozen historical demonstration |

## 2. Data Flow Contracts Between Layers

### 2.1 Downward Data Flow

Data flows strictly downward through the layers:

```
core (contracts, errors, clock, bus, schema)
  ↓
domain (project, simulation, measurement, formats)
  ↓
view (renderer, instruments, viewport)
  ↓
app (composition root, studios, workspace)
```

### 2.2 Snapshot Contract

The view layer receives **immutable snapshots** of the project state. The renderer never modifies engineering state. The contract is:

1. The domain produces a snapshot via `Project.snapshot()` or `serializeProject()`.
2. The snapshot is a plain JavaScript object (deep-cloned, no references). Deep cloning uses `JSON.parse(JSON.stringify(x))`; `undefined` values, `Date` objects, and `BigInt` are lost in round-trips.
3. The view receives the snapshot via `renderer.sync(snapshot, selectedId)`.
4. The view may read any field but must not mutate the snapshot or retain references that outlive the sync call.

### 2.3 IPC Contract

The desktop host and the browser communicate through the protocol defined in `core/contracts.mjs`:

1. Every request carries `protocolVersion: 1`.
2. Every request is validated by `validateInvocation()` before dispatch.
3. Every result is validated by `validateResult()` before delivery.
4. A file grant is opaque and issued by the host after a dialog. The renderer supplies no path.
5. A save carries `expectedRevision`; a stale revision is a conflict.

### 2.4 Provider Contract

A provider states what it offers and what it refuses:

1. `capabilities` lists supported operations.
2. `unsupported` lists refused capabilities with reasons.
3. A capability cannot appear in both lists.
4. `health` reports `ok`, `degraded`, `unavailable`, or `unknown`.
5. `authorization` reports `not-requested`, `granted`, or `denied`.

## 3. Schema Versioning Policy

### 3.1 Version Model

Every versioned document carries an integer version:

| Document | Current Version | Defined In |
|----------|----------------|------------|
| Protocol | 1 | `core/contracts.mjs` `PROTOCOL_VERSION` |
| Contract | 1 | `core/contracts.mjs` `CONTRACT_VERSION` |
| Project document | 1 | `core/contracts.mjs` `DOCUMENT_VERSION` |
| Perspective | 1 | `core/contracts.mjs` `PERSPECTIVE_VERSION` |
| Execution | 1 | `core/contracts.mjs` `EXECUTION_VERSION` |
| Schema registry entries | per-name integer | `core/schema.mjs` |

### 3.2 Registration Rule

A document is admitted only when its name and integer version are registered in the `SchemaRegistry`. There is no best-effort upgrade: an unregistered version is refused.

### 3.3 Migration Rule

A document reaches a newer version only through a registered step function. Each step:

1. Takes a document at version N.
2. Returns a document at version N+1.
3. Is validated by the registry after every step.

Downgrade is refused. Missing intermediate versions are refused.

### 3.4 Version Refusal Rule

A document written by another schema version is refused rather than half-applied. This applies to:

- Project documents (`DOCUMENT_VERSION`)
- Perspectives (`PERSPECTIVE_VERSION`)
- Session restores (`CONTRACT_VERSION`)
- Protocol requests (`PROTOCOL_VERSION`)
- Execution events (`EXECUTION_VERSION`)

## 4. Dependency Direction Rules

### 4.1 Formal Statement

An edge from file A to file B is legal if and only if:

1. Both A and B are classified in `architecture/boundaries.json`.
2. The layer of A lists the layer of B in its `may_import` array, or both files are in the same layer.
3. No bare specifier is used unless admitted for file A.
4. No Node built-in is used unless the layer of A permits `may_import_node: true`.
5. No import cycle is formed.

### 4.2 Enforcement

`tools/architecture.py` resolves every import in the covered trees and refuses any edge that violates these rules. The check is structural only — it implies nothing about runtime isolation, process boundaries, or security.

### 4.3 Key Direction Constraints

- `core` → nothing (environment-neutral, no dependencies)
- `domain` → `core` only (pure data and rules)
- `view` → `core`, `domain` (presentation consumes contracts and domain shapes)
- `services` → `core`, `domain` (storage uses domain validators)
- `runtime` → `core` only (bridge uses contracts, never domain)
- `ui` → `core`, `domain` (shell uses contracts, never services or view)
- `legacy` → nothing (frozen, isolated) — **retired**: `legacy` is no longer declared in `architecture/boundaries.json` as of `122205d0`
- `diagnostics` → nothing (self-contained, offline)

## 5. Compatibility Policy

### 5.1 Backward Compatibility

A change to a versioned contract is backward-compatible if:

- Existing valid documents at the current version remain valid.
- No field is removed or renamed.
- New fields are optional with documented defaults.
- No enumeration value is removed.

### 5.2 Breaking Changes

A breaking change requires:

1. Incrementing the version constant.
2. Registering a migration step in the schema registry.
3. Updating `PAYLOAD_SCHEMAS` to reflect the new shape.
4. Documenting the change in an ADR.

### 5.3 Deprecation

There is no deprecation period for versioned contracts. A version is current or refused. Migration is step-by-step through registered intermediate versions.

### 5.4 Cross-Repository Compatibility

The ZARC upstream bridge (`runtime/bridge.mjs`) consumes ZARC through reviewed contracts only. The bridge:

- Uses `core/contracts.mjs` `createProvider()` to describe upstream providers.
- Verifies completed sessions by SHA-256 digest comparison of retained evidence.
- Does not expose ZARC internal component APIs (CMP-002, CMP-004) directly.
- Maps ZARC profiles to Studio execution modes (`synthetic`, `recorded`, `native-host`, `emulated`).
