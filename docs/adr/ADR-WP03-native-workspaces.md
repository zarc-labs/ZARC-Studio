# ADR-WP03 — Native desktop workspaces

Status: incremental implementation decision; native framework admission and product acceptance NOT RUN.
Source baseline: Studio main 4e60b4aa5b1cf2167f9ca3dc165407372a24ab91.

## Source findings

- architecture/platform-stack.json retains browser-node-loopback; Electron and Tauri are deferred candidates. ADR-004 retains native ES modules.
- desktop/main.mjs serves an explicit resource allowlist on loopback with bearer authorization, same-origin checks, bounded JSON and restrictive CSP. desktop/ipc.mjs owns authorized runtime operations. Existing services/storage.mjs owns revision-safe project storage.
- studio/app.mjs already provides tab reordering, a two-pane split, panel resizing, named layouts, independent in-page camera settings, optional recovery and a detached observation monitor. studio/project-services.mjs binds saved revisions and refuses stale writes. Do not equate these with editable native windows.
- docs/world-class-reconciliation.md and docs/integrated-engineering-closure.md explicitly leave editable windows and OS qualification open.

## Decision and alternatives

Retain the modern ES-module frontend and trusted Node host. Implement bounded presentation-only layout transactions independently of OS toolkit, without introducing a second project store or legacy adapter. The recommended native-shell candidate is Electron because it can reuse Node host code and the existing Chromium-oriented frontend while offering native windows, menus and platform distribution. Its bundled Chromium/Node runtime increases distribution size, patch and dependency obligations. Tauri may reduce bundle size but requires a Rust/native bridge, platform WebView/GPU comparisons and a distinct lifecycle integration. Installed-browser hosting remains the supported current path, but does not satisfy native desktop requirements. Qt/Python would require another web/native integration and distribution stack; do not resurrect deleted frontend code.

No new framework dependency is admitted by this increment. Before selecting or locking a native runtime, measure the candidates on Windows/Linux/macOS, inventory licenses and transitive dependencies, test WebGL, native lifecycle and accessibility, and obtain scoped framework admission consistent with the master specification. No package signing or platform certification is implied.

## Architecture for the remaining integration

Use one host process and an authoritative project-session service. Each native window has independent view state and camera, and receives selection references scoped to project identity and revision. All project writes go through the existing durable storage and optimistic concurrency contract; stale writes fail, and conflicts require explicit resolution. Do not distribute raw credentials or persist them in renderer storage. Host-controlled IPC must validate sender/frame, exact origin, method, payload, capability, session and revision. Do not expose shell, arbitrary filesystem paths, generic commands, Node globals or privileged external navigation. Native dialogs must validate selected file type, size and contents in the host, with explicit user intent. Native menus dispatch bounded existing commands. Closing/detaching a view must not stop engineering execution or silently discard unsaved drafts. Monitor work areas and saved bounds are host-owned; layout recovery must be independent of engineering artifact recovery.

## Delivered increment

desktop/workspace-layout.mjs provides a strict, versioned, bounded presentation layout document, atomic revision-checked edits (activate, reorder/move, split, resize, detach and bounds), empty-container collapse and display work-area recovery. A perspective has exactly one owner across the layout; duplicate views and camera instances are not yet represented. The existing browser layout and runtime IPC are unchanged. This module is not yet wired to actual windows, drag events or named-layout UI and must not be interpreted as product completion. It introduces no dependencies or authority.

## Installation and verification

Existing browser development path remains unchanged: install using the repository lock with npm ci; run npm test; use npm start for the static reference, or npm run start:workspace with the explicit operator flags documented by the existing host. The new isolated layout tests run with Node 22: node --test tests/desktop-workspace-layout.test.mjs. No additional installation steps or native executable are delivered here.

Local isolated Node 22.16.0 execution: five new tests passed, including nested splits, move/reattach, stale revisions, strict schema and simulated display changes. Full checkout failed DNS resolution in the execution environment; the full repository suite, browser integration, real native multi-window tests, crash recovery, unsaved edits, monitor hotplug and Windows/Linux/macOS installers remain NOT RUN. No signing, SBOM, reproducible native build or update system is claimed. Native packaging configuration is deferred until runtime admission and a pinned dependency lock are available.

Next integration: bind the layout reducer to the modern shell and host-owned persisted layout revisions; integrate authoritative project-session state and unsaved draft lifecycle before allowing editable native windows; add native shell and locked packaging after the framework gate; run all platform and security acceptance journeys on real target systems.
