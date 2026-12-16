# Programme C track C01 report — Professional desktop and workspace

Branch: `prog-c/c01-desktop-workspace` · base: `592af34` · ownership: `docs/governance/prog-c/C01-ownership.json`

## Audit findings (plan target → current state → implemented → remaining)

- **Native desktop runtime**: `desktop/` trusted host (main.mjs loopback server, ipc.mjs
  router, native-shell.mjs Electron candidate, window/session/dock/workspace/document/
  performance modules) is complete and harness-tested. Electron is NOT admitted
  (package.json `desktopCandidate` is policy-bearing and forbidden); work stayed inside
  the native desktop direction. Remaining: no Electron binary/display exists in this
  environment, so the real shell was never executed here (see NOT RUN).
- **Window management**: `desktop/window-manager.mjs` (sandboxed windows, permission and
  navigation denial, unsaved-close decision, crash recovery, window cycling) — audited,
  consistent with `tests/native-window-manager.test.mjs`; no gap found.
- **Dockable panels / tab management**: `studio/nested-docking.mjs` + `core/desktop-layout.mjs`
  (groups, splits, move/split/detach/reattach transactions, RTL-aware sides) — audited;
  the remaining gap was untranslated presentation strings (below).
- **Workspace layouts / themes / preferences**: `studio/workspace-presets.mjs`,
  `studio/layout-recovery.mjs`, `studio/scratch-recovery.mjs`, display settings in
  `studio/app.mjs` (dark/light/contrast/system, text scale, density, arrangement,
  reduced motion, idle rendering) and `studio/style.css` (forced-colors,
  prefers-reduced-motion, prefers-color-scheme) — audited complete for supported scope.
- **Keyboard shortcuts / command palette**: Ctrl/Cmd+K palette with filter and arrow-key
  list navigation, dock keyboard transactions, native window-cycle accelerators —
  audited; UI-015 already IMPLEMENTED in the plan.
- **Accessibility (wp06 supported criteria)**: existing wp06 tests pass; this track
  completes the localized a11y surface of nested docking and the virtual window
  (below). Full WCET/conformance remains an owner-level claim and is NOT made here.
- **Multi-monitor (supported scope)**: `recoverWindowBounds` + `recover-displays` action
  + display-event wiring in native-shell are implemented and tested
  (`tests/native-window-manager.test.mjs` display-snapshot test). No new runtime
  capability was needed.
- **Internationalization (selected languages)**: 13 provisional catalogs were complete
  (catalogIssues() = 0), but `studio/nested-docking.mjs` and `studio/virtual-window.mjs`
  still rendered hardcoded English status text, dock announcements, drop-zone captions,
  resize-handle aria labels/valuetext and virtual-window help/status with `lang='en'`.
  **Implemented**: 12 new catalog keys in all 13 languages (en, de, fr, es, it, pt,
  zh-Hans, zh-Hant, ja, ko, hi, ml, ar); both modules now route every remaining
  presentation string through the existing `translate` parameter with document-language
  `lang` attributes; `studio/app.mjs` supplies `translate:t` to `mountVirtualWindow`;
  fallbacks are byte-identical to the English catalog entries; new test
  `tests/c01-desktop-workspace-i18n.test.mjs` (4 tests) locks key completeness,
  placeholder parity, technical-name preservation, module binding and fallback parity.
  `tests/i18n.test.mjs` key-binding scan list extended with `virtual-window` so the
  new bindings are enforced by the existing unused/unknown-key audit.
  Remaining: the virtual-window root aria-label suffix `' continuous preview'` in
  `studio/app.mjs` and the Electron main-process menus/dialogs in `desktop/` remain
  English (native menus cannot consume the web catalogs; integrator decision needed).
- **Error reporting**: `classifyHostCause` + refusal categories in `desktop/ipc.mjs` /
  `desktop/main.mjs` and operator dialogs in native-shell — audited complete.
- **Session startup and shutdown**: native-shell `will-quit`/`before-quit` retention and
  restore prompt, debounced layout flush, `desktop/main.mjs` SIGINT/SIGTERM shutdown
  awaiting provider cleanup — audited complete.
- **CLI (`cli/main.mjs`, `cli/workspace.mjs`)**: audited; argument/length validation,
  bounded reads and JSON output are consistent. No gap found inside ownership.

## Gate results (verbatim)

1. `npm test` (final full run after all edits, `tools/run-tests.mjs`):
   `ℹ tests 1177` · `ℹ suites 0` · `ℹ pass 1138` · `ℹ fail 4` · `ℹ cancelled 0` ·
   `ℹ skipped 35` · `ℹ todo 0` · `ℹ duration_ms 507003.3834`
   The 4 observed failures: `tests/ci-main-consolidation.test.mjs` and
   `tests/source-trace.test.mjs` (known baseline failures #2 and #3 — not mine to fix);
   `tests/agent06-xml-metadata.test.mjs` ("XML content projections…", 19.7 s) and
   `tests/collaboration-tls.test.mjs` ("independent verified TLS clients…", 43.2 s)
   failed under heavy concurrent machine load and were RE-RUN individually: both pass
   (3/3 and 1/1). A third line, "nested fixture", is the intentional child-fixture leak
   of `tests/test-discovery.test.mjs`, which passes 4/4 on re-run. Baseline failure #1
   (`docs/architecture-boundaries.md` stale) legitimately DISAPPEARED on this branch
   because the publication was regenerated after new files were added.
   Net: no failures beyond the known baseline set were observed as real.
2. `python tools/architecture.py` → `14 layers, 364 classified files, 569 edges; publication consistent` (exit 0), after `python tools/architecture.py --generate`.
3. `python tools/register.py` → `71 unique requirements; 9 tested; 0 accepted; publication consistent` (exit 0); `python tools/verify.py` → same output (exit 0).
4. `python tools/source_quality.py` → exit 0 ("Tracked checkout paths and Python syntax; naming candidates require caller review."); `node tools/licence.mjs --check` → `1 dependencies admitted; docs/licences.md is current` (exit 0).
5. Area-specific validators:
   - `tests/nested-docking-browser-test.py` — **NOT RUN**: `playwright` Python module not installed and no `chromium` binary found.
   - `tools/wp09-virtual-browser.mjs` — **NOT RUN**: browser-dependent (needs Chromium); shared tool, not edited.
   - Electron native shell execution — **NOT RUN**: no `electron` binary or display in this environment; verification is harness-level only (`tests/native-shell-harness.mjs`, which passes in the full run).
   - `node tools/host-support-matrix.mjs` — not run (C15-owned per the track brief).

## Honest gaps / NOT RUN

- All browser-dependent checks above are NOT RUN with the missing tooling named; no
  browser or hardware result is claimed.
- Translations for the 12 new keys are provisional (matching the catalog header
  "Provisional engineering UI translations; not normative translations"); no native
  reviewer was consulted.
- Electron menu/dialog strings remain English (see audit above).
- No physical adapter compatibility, external service, or marketplace claim is made.

## Integration items

- Integrator with a browser toolchain: run `tests/nested-docking-browser-test.py` and
  `tools/wp09-virtual-browser.mjs` after merge (both exercise the migrated docking and
  virtual-window DOM code that could not run here).
- Owner decision: whether Electron main-process menus/dialogs and the
  `studio/app.mjs` virtual-window aria-label suffix should be localized (needs new
  catalog keys or a native i18n mechanism; outside this track's web-catalog scope).
- No register updates are required by this track; feature-state promotions
  (UI-009, UI-013, UI-018, i18n breadth, UI-025/026/027 supported scope) remain
  owner/integrator actions.
- `docs/architecture-boundaries.md` was regenerated with `python tools/architecture.py
  --generate` (the only permitted write to that file) after all file additions; the
  regeneration also removes baseline failure #1 on this branch.