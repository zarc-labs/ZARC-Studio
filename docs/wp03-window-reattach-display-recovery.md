# Desktop layout: atomic window reattachment and display recovery

Source baseline: `d604c23f8b8aca7aaab98fbdc3bfa8a3be5d4955`. This increment extends the existing presentation-only layout model; it does not create OS windows or authorize engineering mutations.

- `reattach-window` atomically moves the entire detached layout tree into a new split around an existing destination group, preserving nested groups, ordering, active tabs and other windows. Self-docking, identifier collisions, unknown windows and invalid ratios are rejected. Existing optimistic revision admission and tree budgets apply.
- `recover-displays` recovers all window work-area bounds in a single revision, using the existing primary-first greatest-overlap policy. The trusted caller must provide actual work areas. No project data or layout tree is changed by display recovery.

Verification in this implementation session: all 8 test bodies in tests/desktop-workspace-layout.test.mjs executed against the exact candidate source in isolated V8, 47 assertion calls passed using a strict equality/deep equality/throws shim. Full Node test runner, native OS integration, GUI and physical multi-monitor execution NOT RUN: Git checkout DNS unavailable. Reproduce in a full checkout with `node --test tests/desktop-workspace-layout.test.mjs`.

The native desktop host still needs to connect actual window lifecycle and display-change events to this model, and protect unsaved engineering edits before closing a real window. No desktop product requirement or acceptance status is promoted.
