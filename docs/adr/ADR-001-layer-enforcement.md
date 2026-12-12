# ADR-001: Enforced thirteen-layer architecture

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio is a browser-based automotive engineering workbench that combines a 3D viewport, project lifecycle, simulation, measurement analysis, requirements management and a native runtime bridge in a single repository. Without structural enforcement, feature growth would create circular dependencies, environment leaks into the headless core, and the renderer would accumulate engineering state it cannot safely own.

The repository contains thirteen layers — `core`, `domain`, `view`, `app`, `services`, `ui`, `cli`, `desktop`, `runtime`, `legacy`, `tooling`, `diagnostics`, and `test` — classified by `architecture/boundaries.json` and verified by `tools/architecture.py`.

## Decision

Layering is a **machine-checked invariant**, not a convention. Every ES module in the covered trees is assigned to exactly one layer. `tools/architecture.py` resolves the real import graph and refuses:

- A file that belongs to no layer.
- An edge the source layer does not declare in `may_import`.
- A Node built-in outside the tooling layers (`core` and `domain` are environment-neutral).
- A bare specifier not admitted for the importing file.
- An import cycle.
- A hand-edited `docs/architecture-boundaries.md` (the publication is generated from the manifest).

The dependency direction is strictly downward: `core` imports nothing; `domain` imports only `core`; `view` imports `core` and `domain`; `app` imports `core`, `domain`, `view`, and `ui`; `services` imports `core` and `domain`; `ui` imports `core` and `domain`; `runtime` imports only `core`; `cli` imports `core`, `domain`, `services`, and `runtime`; `desktop` imports `core`, `domain`, `services`, `ui`, and `runtime`; `test` may observe all layers.

The `legacy` layer is frozen and imported by nothing. The `diagnostics` layer is self-contained and imports nothing outside itself.

## Rationale

1. **Environment neutrality of the core.** The headless core (`core/`) holds the error taxonomy, fixed-step clock, bounded event bus, versioned schema registry, and protocol-version-1 contracts. By refusing Node built-ins, the core remains testable in any JavaScript host — browser, Node, or future embedded runtime — without conditional imports.

2. **Renderer never owns engineering state.** The view layer consumes immutable snapshots. It may import `core` and `domain` for type shapes but never `services`, `app`, or `runtime`. This prevents the 3D viewport from accumulating file access, provider state, or IPC authority.

3. **Closed import graph.** A legal edge requires the source layer to declare the target in `may_import`. An undeclared edge is a failure, not a warning. This makes dependency direction a checked property of every commit, not a review guideline.

4. **Bare specifier admission.** External packages (Babylon.js, Playwright) are admitted per-file with a stated reason. An unlisted bare specifier fails the check, so a new dependency cannot be introduced silently.

## Consequences

- **Positive:** Circular dependencies, environment leaks, and silent dependency additions are CI failures, not review findings. The architecture document and the code cannot drift.
- **Positive:** The headless core is independently testable and portable across JavaScript hosts.
- **Positive:** The renderer can be tested with fixed snapshots without a running application.
- **Negative:** New modules must be classified in `boundaries.json` before they are imported, which adds a manifest edit to every new file.
- **Negative:** The check parses static `import`, re-export, and literal dynamic `import()` forms. Computed module specifiers would escape the check; there are none today.
- **Neutral:** The check is structural only. It implies nothing about runtime process isolation, IPC, resource limits, or security trust boundaries.

## Verification

```
python tools/architecture.py
```

A passing run reports the layer count, classified files, and edge count from the manifest. A failure names the violating file and edge.
