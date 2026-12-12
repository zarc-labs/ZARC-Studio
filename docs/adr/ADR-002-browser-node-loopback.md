# ADR-002: Browser and Node loopback platform selection

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio must run an engineering workbench that combines a 3D viewport, project lifecycle, simulation, and measurement analysis. The platform choice determines the rendering surface, the host process model, the dependency inventory, and the qualification surface.

Three candidates were evaluated and recorded in `architecture/platform-stack.json`:

| Candidate | State | Integration | Trade-off |
|-----------|-------|-------------|-----------|
| `browser-node-loopback` | retain-current | Existing ES-module workspace, browser viewport, and separate Node loopback host; no framework migration | Uses installed browser and Node; no native installer, detachable OS windows, multi-monitor qualification, or bundled runtime |
| `electron` | deferred-candidate | Existing desktop packaging plan; could reuse web renderer and host contracts with a separately admitted runtime and native window layer | Additional runtime and installer inventory, notices, lifecycle, IPC boundary, and platform tests required; no installed Electron package is evidenced |
| `tauri` | deferred-candidate | Earlier ADR alternative; would require a separately designed Rust host and WebView integration | Additional toolchain and platform-specific WebView/GPU qualification; no implementation or comparative measurement is evidenced |

## Decision

Retain `browser-node-loopback` as the current development candidate. The workbench runs as native ES modules served by a local HTTP server, with a separate Node.js desktop host (`desktop/main.mjs`) providing filesystem access and native runtime bridging through an IPC protocol (`core/contracts.mjs`).

The toolchain is pinned: Node.js 22, Python 3.12, runner: ubuntu-latest. No framework migration is planned.

## Rationale

1. **No additional runtime inventory.** The browser and Node are already installed and qualified for development.
2. **Existing ES-module codebase.** The entire domain, view, and application code is written as native ES modules.
3. **Deferred candidates remain available.** The desktop host already implements the IPC protocol; replacing it with Electron or Tauri later is a host-layer change, not a domain-layer change.
4. **Qualification is explicit.** `platform-stack.json` records all unqualified aspects honestly.

## Consequences

- **Positive:** Zero framework migration cost. The codebase remains portable ES modules.
- **Positive:** The desktop host is a thin adapter over the existing IPC contract.
- **Negative:** No detachable OS windows or bundled installer until a desktop framework is qualified.
- **Negative:** The local HTTP server is a development aid, not a production deployment.
