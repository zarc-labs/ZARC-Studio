# ADR-004: Native ES modules as the module system

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio runs in the browser and in Node.js. The module system determines how code is loaded, tested, and shared between the browser application and the desktop host.

## Decision

Use **native ES modules** exclusively. Every `.mjs` file uses `import` and `export`. The browser loads modules via `<script type="module">`. The desktop host runs `node desktop/main.mjs`. No bundler is used. The architecture check parses static `import`, re-export, and literal dynamic `import()` forms.

## Rationale

1. **Zero build step.** The local HTTP server serves `.mjs` files directly. No bundler configuration to maintain.
2. **Shared code between browser and Node.** The `core/` and `lab/domain.mjs` layers are environment-neutral and run in both hosts.
3. **Architecture enforcement.** Native ES modules have deterministic path-based resolution that the checker can follow.
4. **Browser compatibility.** All target browsers support native ES modules.

## Consequences

- **Positive:** No build configuration, no bundler version to track, no source-map drift.
- **Positive:** The same modules are testable in Node.js and runnable in the browser.
- **Negative:** The browser loads many small files over HTTP; acceptable for local development.
- **Negative:** Should a CommonJS module be added under `desktop/`, it would fall outside the architecture check.
