# Phase E — UI/UX Audit and Professional Assessment

**Date:** 2026-12-12  
**Auditor:** Phase E automated audit  
**Scope:** All HTML/CSS pages in ZARC Studio repository  

---

## 1. Executive Summary

ZARC Studio is a browser-based engineering environment comprising 9 HTML pages and 9 stylesheets. The application is functionally dense, with approximately 180+ interactive controls across all pages. Overall UI/UX quality is **functional but inconsistent**:

- **Strengths:** All controls are wired to real logic (no fake/disconnected buttons found). Extensive use of `role="status"` and `aria-live` regions. The workspace shell has a mature theme system with dark/light/high-contrast/system modes. Focus indicators are present on all pages.
- **Weaknesses:** No shared design token system across pages. Each page defines its own colors, spacing, and typography independently. Six of nine pages have no theme support. Contrast ratios are generally acceptable but not verified systematically. No ARIA landmarks on several pages. Keyboard navigation is functional but not documented visually.

**Overall grade: B-** — Functionally solid, visually inconsistent, accessibility partially addressed.

---

## 2. Page-by-Page Audit

### 2.1 `index.html` (Root — Foundation 0.1 Draft)

**Purpose:** Frozen 0.1 Canvas 2D demonstration (legacy, not current product surface).  
**Stylesheet:** `src/style.css`  
**Script:** `src/app.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Orbit slider | `orbit` | range | ✅ | Drives canvas redraw |
| Zoom slider | `zoom` | range | ✅ | Drives canvas redraw |
| Throttle slider | `throttle` | range | ✅ | Simulation input |
| Brake slider | `brake` | range | ✅ | Simulation input |
| Steer slider | `steering` | range | ✅ | Simulation input |
| Run button | `run` | button | ✅ | Toggle simulation loop |
| Reset button | `reset` | button | ✅ | Reset simulation |
| Preview removal | `preview` | button | ✅ | Preview ECU removal |
| Commit removal | `commit` | button | ✅ | Disabled until preview |
| Restore ECU | `restore` | button | ✅ | Restore removed ECU |
| Canvas | `scene` | canvas | ✅ | Has `aria-label` |
| Plot canvas | `plot` | canvas | ✅ | Has `aria-label` |

**Findings:**
- No `<nav>` or landmark elements
- No skip link
- No theme support (dark only)
- Canvas has `aria-label` — good
- `aria-live="polite"` on inspector and impact regions — good
- Minified HTML on single line — poor maintainability

---

### 2.2 `lab/index.html` (Virtual Lab)

**Purpose:** Main 3D engineering laboratory with Babylon.js.  
**Stylesheet:** `lab/style.css`  
**Script:** `lab/app.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Role selector | `mode` | select | ✅ | Populated from `roles` |
| Layout selector | `workspace` | select | ✅ | Toggles body classes |
| Vehicle type | `kind` | select | ✅ | Populated from `types` |
| Architecture | `architecture` | select | ✅ | Populated from `architectures` |
| Load template | `template` | button | ✅ | Loads template |
| Project name | `projectName` | input | ✅ | Displayed in UI |
| New button | `new` | button | ✅ | Creates new project |
| Undo/Redo | `undo`/`redo` | button | ✅ | Project undo/redo |
| Export project | `save` | button | ✅ | Downloads JSON |
| Import project | `load` | file | ✅ | Parses and loads |
| Large text | `large` | checkbox | ✅ | Toggles font size |
| Search ECUs | `search` | search | ✅ | Filters ECU list |
| ECU type | `ecuType` | select | ✅ | Populated dynamically |
| ECU name | `ecuName` | input | ✅ | Used in add ECU |
| Add ECU | `add` | button | ✅ | Adds virtual ECU |
| Vendor install | `vendor` | file | ✅ | Installs package |
| View selector | `view` | select | ✅ | Changes renderer view |
| Camera | `camera` | select | ✅ | Changes camera |
| Quality | `quality` | select | ✅ | Adaptive/high/low |
| Animated flows | `flows` | checkbox | ✅ | Toggles renderer flows |
| Import asset | `asset` | file | ✅ | Loads .glb/.gltf |
| Apply anchors | `applyAnchors` | button | ✅ | Disabled until asset |
| Procedural model | `clearAsset` | button | ✅ | Clears imported asset |
| Motion model | `motionModel` | select | ✅ | Legacy/SI reference |
| Throttle/Brake/Steer | `throttle`/`brake`/`steering` | range | ✅ | Simulation input |
| Surface friction | `friction` | select | ✅ | Dry/wet/low grip |
| Run/Pause | `run` | button | ✅ | Toggle simulation |
| Reset motion | `reset` | button | ✅ | Resets simulation |
| Single step | `simStep` | button | ✅ | Steps simulation |
| Stop | `simStop` | button | ✅ | Stops simulation |
| Preview removal | `preview` | button | ✅ | Preview ECU removal |
| Remove ECU | `remove` | button | ✅ | Disabled until preview |
| Restore | `restore` | button | ✅ | Restores ECU |
| Position X/Z | `x`/`z` | number | ✅ | Reposition ECU |
| Apply position | `move` | button | ✅ | Moves ECU |
| Service/Host | `service`/`host` | select | ✅ | Populated dynamically |
| Assign service | `assign` | button | ✅ | Assigns service |
| Version | `version` | input | ✅ | Service version |
| Update service | `update` | button | ✅ | Updates version |
| Signal selector | `signal` | select | ✅ | Plot signal |
| Start capture | `record` | button | ✅ | Toggle capture |
| Export recording | `export` | button | ✅ | Downloads recording |
| Import recording | `importRecord` | file | ✅ | Replay recording |
| Vendor recording | `vendorCapture` | file | ✅ | Vendor format import |
| Return to sim | `live` | button | ✅ | Clears replay |
| Replay slider | `replay` | range | ✅ | Scrub replay frames |
| Lamp/Button/Analog/PWM | `hwSwitch`/`hwButton`/`hwAnalog`/`hwPwm` | various | ✅ | Hardware inputs |
| Import hardware | `loadHardware` | file | ✅ | Loads hardware config |
| Export checkpoint | `saveCheckpoint` | button | ✅ | Downloads checkpoint |
| Restore checkpoint | `loadCheckpoint` | file | ✅ | Restores checkpoint |
| Fault target | `faultTarget` | select | ✅ | Populated dynamically |
| Fault ticks | `faultTicks` | number | ✅ | Fault duration |
| Queue fault | `queueFault` | button | ✅ | Queues synthetic fault |
| Scenario | `scenario` | select | ✅ | Acceleration/braking/wet |
| Execute | `test` | button | ✅ | Runs scenario |
| Export report | `report` | button | ✅ | Disabled until scenario |
| Search/filter | `filter` | search | ✅ | Filters samples |

**Findings:**
- CSP header present — excellent
- `aria-label` on canvas — good
- Multiple `role="status"` regions — good
- No skip link
- No `<nav>` landmark (uses `<nav>` element but no `aria-label`)
- No theme support (dark only)
- ~60 interactive controls all functional — impressive density
- `confirm()` used for destructive actions — acceptable but could be a modal dialog

---

### 2.3 `lab/workspace.html` (Engineering Workspace)

**Purpose:** Main shell integrating all perspectives.  
**Stylesheet:** `lab/workspace.css`  
**Script:** `lab/workspace.mjs` (710 lines)

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Skip link | — | a.skip-link | ✅ | Focus-visible shows |
| Commands button | `openCommands` | button | ✅ | Opens dialog |
| Display settings | `openSettings` | button | ✅ | Opens dialog |
| Tab buttons (7) | `*Tab` | button | ✅ | aria-pressed toggled |
| Activity toggle | `activityToggle` | button | ✅ | Hides/shows sidebar |
| Welcome/Architecture/Runtime/Notes/Project/Dashboard | `*Pane` | section | ✅ | Hidden/shown |
| Split workspace | `splitTab` | button | ✅ | Grid layout |
| Dock controls | `dockFirst`/`dockSecond`/`dockArrangement`/`dockWidth` | select | ✅ | Panel docking |
| Swap panels | `dockSwap` | button | ✅ | Swaps dock order |
| Dashboard toggles | `dashboard*Toggle` | checkbox | ✅ | Show/hide cards |
| Explorer import | `explorerImport` | file | ✅ | Loads project JSON |
| Explorer clear/export | `explorerClear`/`explorerExport` | button | ✅ | Conditional enable |
| Explorer group/filter | `explorerGroup`/`explorerFilter` | select/input | ✅ | Disabled until snapshot |
| Explorer pagination | `explorerPrevious`/`explorerNext` | button | ✅ | Page through records |
| Note controls (15+) | `note*` | various | ✅ | Full note management |
| Recovery controls | `recovery*` | button | ✅ | Scratch recovery |
| Runtime: Token | `token` | password | ✅ | Operator auth |
| Runtime: Connect | `connect` | button | ✅ | Connects to host |
| Runtime: Profile | `profile` | select | ✅ | Populated on connect |
| Runtime: Run/Pause/Stop/Reset/Step | `run`/`pause`/etc. | button | ✅ | Conditional enable |
| Runtime: Export | `exportSummary`/`exportMeasurement*` | button | ✅ | After completion |
| Commands dialog | `commandsDialog` | dialog | ✅ | Search + execute |
| Settings dialog | `settingsDialog` | dialog | ✅ | Theme/text/density |
| Theme setting | `themeSetting` | select | ✅ | system/dark/light/contrast |
| Text setting | `textSetting` | select | ✅ | Standard/large |
| Density setting | `densitySetting` | select | ✅ | Comfortable/compact |
| Motion setting | `motionSetting` | checkbox | ✅ | Reduce motion |
| Startup view | `startupSetting` | select | ✅ | Default perspective |
| Activity sidebar | `activitySetting` | select | ✅ | Left/right/hidden |
| Note actions dialog | `noteActionsDialog` | dialog | ✅ | Rename/reorder |

**Findings:**
- **Best-designed page in the project** — skip link, ARIA landmarks, dialog elements, `aria-pressed`, `aria-haspopup`, `aria-controls`, `aria-expanded`
- Full theme support: dark/light/high-contrast/system
- Reduce motion support via `prefers-reduced-motion` and manual toggle
- Text size and density settings
- Language selector (English/Deutsch)
- Keyboard shortcuts documented in welcome pane
- Responsive breakpoints at 1050px, 740px, 600px
- `kbd` element for shortcut display
- Favorite toolbar with `role="group"` and `aria-label`

---

### 2.4 `lab/measurement.html` (Measurement Studio)

**Purpose:** Offline measurement analysis and calibration.  
**Stylesheet:** `lab/measurement.css`  
**Script:** `lab/measurement-entry.mjs` → `lab/measurement-studio.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Record file | `record-file` | file | ✅ | Opens recording |
| Open recording | `open-record` | button | ✅ | Loads file |
| Signal select | `signal-select` | select | ✅ | Populated from catalog |
| Filter from/to | `filter-from`/`filter-to` | number | ✅ | Time range filter |
| Filter quality | `filter-quality` | select | ✅ | Quality levels |
| Apply filter | `apply-filter` | button | ✅ | Applies filter |
| Statistics | `stats` | button | ✅ | Computes stats |
| FFT | `fft` | button | ✅ | Frequency analysis |
| Second signal | `second-signal` | select | ✅ | For derived series |
| Operation | `operator` | select | ✅ | Add/subtract/ratio |
| Derived series | `derive` | button | ✅ | Computes derived |
| Cursor time | `cursor-time` | number | ✅ | Cursor inspection |
| Cursor show | `cursor-show` | button | ✅ | Shows same-clock |
| Cadence period | `cadence-period` | number | ✅ | Cadence inspection |
| Cadence show | `cadence-show` | button | ✅ | Shows gaps |
| Replay position | `replay-position` | number | ✅ | Replay scrub |
| Replay show | `replay-show` | button | ✅ | Shows consumed |
| Comparison file | `comparison-file` | file | ✅ | Second recording |
| Open comparison | `open-comparison` | button | ✅ | Loads comparison |
| Compare aligned | `compare-aligned` | checkbox | ✅ | Confirmation gate |
| Compare runs | `compare-runs` | button | ✅ | Timestamp compare |
| Annotate | `annotate` | button | ✅ | Attaches note |
| Report | `report` | button | ✅ | Shows report |
| Report export | `report-export` | button | ✅ | Exports JSON |
| Archive controls | `archive-*` | various | ✅ | Append/page/export |
| Calibration file | `calibration-file` | file | ✅ | Opens dataset |
| Parameter select | `parameter-select` | select | ✅ | Populated from data |
| Surface angle | `surface-angle` | select | ✅ | 3D view angle |
| Edit cell | `edit-cell` | button | ✅ | Modifies offline cell |
| Calibration diff | `calibration-diff` | button | ✅ | Compares revision |
| Calibration export | `calibration-export` | button | ✅ | Exports dataset |

**Findings:**
- Light theme only (inconsistent with rest of app which is dark)
- No CSS variables used
- No dark mode support
- Good `role="status"` and `aria-live` usage
- SVG plots have `role="img"` and `aria-label`
- Tables have proper `<caption>` elements
- No skip link
- No responsive breakpoints

---

### 2.5 `lab/replay.html` (Offline Replay)

**Purpose:** Historical measurement replay inspector.  
**Stylesheet:** `lab/replay.css`  
**Script:** `lab/replay.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Recording file | `recording` | file | ✅ | Loads JSON/CSV |
| Clock domain | `clock` | select | ✅ | Populated from data |
| Position slider | `position` | range | ✅ | Scrub events |
| First/Previous/Next/Last | `first`/`previous`/`next`/`last` | button | ✅ | Navigation |

**Findings:**
- Minimal but functional
- `color-scheme: light dark` — follows system preference
- Uses system colors (`GrayText`, `Canvas`, `CanvasText`, `Highlight`) — good for accessibility
- No skip link, no landmarks
- `<label for="...">` used correctly
- `<output>` element for position label — semantic
- Controls section starts `hidden` — good progressive disclosure
- No CSS variables

---

### 2.6 `lab/architecture-studio.html` (Architecture Workbench)

**Purpose:** Full architecture editor with 3D, topology, deployment.  
**Stylesheet:** `lab/architecture-studio.css`  
**Script:** `lab/architecture-studio.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Vehicle/Architecture | `kind`/`architecture` | select | ✅ | Template selection |
| Load template | `template` | button | ✅ | Loads template |
| Undo/Redo | `undo`/`redo` | button | ✅ | History navigation |
| Set baseline | `captureBaseline` | button | ✅ | Captures comparison |
| Import/Export project | `importProject`/`exportProject` | file/button | ✅ | JSON round-trip |
| Export report | `exportReport` | button | ✅ | Engineering report |
| Display/Camera/Geometry | `view`/`camera`/`detail` | select | ✅ | Renderer controls |
| From/To/Link kind | `from`/`to`/`linkKind` | select | ✅ | Topology editing |
| Connect/Disconnect | `connect`/`disconnect` | button | ✅ | Link management |
| Component selector | `component` | select | ✅ | ECU selection |
| Preview/Remove/Restore | `preview`/`remove`/`restore` | button | ✅ | ECU lifecycle |
| Position X/Y/Z | `x`/`y`/`z` | number | ✅ | 3D positioning |
| Apply position | `move` | button | ✅ | Moves ECU |
| New ECU name/CPU | `newName`/`cpu` | input | ✅ | Add ECU form |
| Add ECU | `add` | button | ✅ | Creates ECU |
| Service/Host | `service`/`host` | select | ✅ | Assignment |
| Assign service | `assign` | button | ✅ | Validates and assigns |
| Hardware: Throttle/Lamp/Button/Analog/PWM | various | various | ✅ | Hardware simulation |
| Step/Reset | `step`/`resetHardware` | button | ✅ | Hardware step |
| Import hardware | `importHardware` | file | ✅ | Loads config |

**Findings:**
- Dark theme only, no CSS variables
- Custom focus indicator color `#ffd780` (amber) — good contrast on dark bg
- SVG topology has `role="group"` and `aria-label`
- Canvas has `aria-label`
- `prefers-reduced-motion` media query present
- Responsive at 850px
- No skip link
- CSP header present

---

### 2.7 `lab/topology-studio.html` (Topology Workspace)

**Purpose:** Declared connection editor and ECU allocation view.  
**Stylesheet:** `lab/topology-studio.css`  
**Script:** `lab/topology-studio.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Vehicle/Architecture | `kind`/`architecture` | select | ✅ | Template selection |
| New template | `new` | button | ✅ | Creates template |
| Import/Export | `import`/`export` | file/button | ✅ | JSON round-trip |
| Export report | `report` | button | ✅ | Engineering report |
| From/To/Type | `from`/`to`/`kind-link` | select | ✅ | Connection editing |
| Connect/Disconnect | `connect`/`disconnect` | button | ✅ | Link management |
| Undo/Redo | `undo`/`redo` | button | ✅ | History |
| Set baseline | `baseline` | button | ✅ | Comparison baseline |
| SVG graph | `graph` | svg | ✅ | Interactive topology |

**Findings:**
- `color-scheme: light dark` — follows system
- Uses system colors (`Canvas`, `CanvasText`, `Highlight`, `GrayText`) — excellent for accessibility
- `role="status"` and `aria-live="polite"` on status
- SVG has `role="img"` and `aria-label`
- Tables have proper `<caption>` elements
- Navigation links at top
- No skip link
- No CSS variables

---

### 2.8 `lab/source-studio.html` (Source Workbench)

**Purpose:** Local text editor for source files with analysis.  
**Stylesheet:** `lab/source-studio.css`  
**Script:** `lab/source-studio.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Import files | `files` | file (multiple) | ✅ | Imports UTF-8 |
| Document selector | `documents` | select | ✅ | Switches documents |
| Source textarea | `source` | textarea | ✅ | Edit in memory |
| Analyze | `analyze` | button | ✅ | Lexical analysis |
| Completion prefix | `prefix` | input | ✅ | Completion input |
| Suggest | `complete` | button | ✅ | Shows completions |
| Format | `format` | button | ✅ | Trims whitespace |
| Download | `download` | button | ✅ | Downloads copy |
| Search/Replace | `needle`/`replacement` | input | ✅ | Search text |
| Search/Preview/Apply | `search`/`preview`/`apply` | button | ✅ | Find and replace |
| Template selector | `template` | select | ✅ | Code templates |
| Identifier | `name` | input | ✅ | Template parameter |
| Generate | `generate` | button | ✅ | Creates from template |
| Compiler log | `log` | textarea | ✅ | Paste log |
| Parse diagnostics | `diagnostics` | button | ✅ | Parses compiler output |
| Clock/Trace | `clock`/`trace`/`kind` | input/textarea | ✅ | Trace input |
| Filter/Summary | `filter`/`summary` | button | ✅ | Trace analysis |

**Findings:**
- `color-scheme: light dark` — follows system
- Monospace font for source editing — appropriate
- Syntax highlighting with token classes
- `aria-label` and `aria-live="polite"` on result areas
- No skip link, no landmarks
- No CSS variables
- Minimal styling

---

### 2.9 `diagnostics/index.html` (Offline Diagnostics)

**Purpose:** Synthetic dataset diagnostic review.  
**Stylesheet:** `diagnostics/style.css`  
**Script:** `diagnostics/app.mjs`

| Element | ID | Type | Connected? | Notes |
|---------|-----|------|-----------|-------|
| Dataset textarea | `dataset` | textarea | ✅ | Primary dataset |
| Comparison textarea | `comparison` | textarea | ✅ | Optional comparison |
| Run synthetic example | `simulate` | button | ✅ | Generates thermal example |
| Review dataset | `review` | button | ✅ | Parses and renders |
| Compare datasets | `compare` | button | ✅ | Diff two datasets |

**Findings:**
- Very minimal page — functional but bare
- No CSS variables
- No theme support
- No skip link
- `<label for="...">` used correctly
- `role="status"` and `aria-live="polite"` on status
- Missing `<!doctype html>` closing `</head>` — malformed HTML (no `<head>` wrapper)
- No responsive design

---

## 3. Interactive Element Audit Summary

| Page | Total Controls | Functional | Disabled State | Feedback | Invalid Input |
|------|---------------|-----------|----------------|----------|---------------|
| `index.html` | 12 | 12 ✅ | ✅ | ✅ | ⚠️ No validation |
| `lab/index.html` | ~60 | ~60 ✅ | ✅ | ✅ | ✅ File size checks |
| `lab/workspace.html` | ~55 | ~55 ✅ | ✅ | ✅ | ✅ |
| `lab/measurement.html` | ~30 | ~30 ✅ | ✅ | ✅ | ✅ |
| `lab/replay.html` | 6 | 6 ✅ | ✅ | ✅ | ✅ File validation |
| `lab/architecture-studio.html` | ~30 | ~30 ✅ | ✅ | ✅ | ✅ |
| `lab/topology-studio.html` | ~12 | ~12 ✅ | ✅ | ✅ | ✅ |
| `lab/source-studio.html` | ~18 | ~18 ✅ | ✅ | ✅ | ✅ |
| `diagnostics/index.html` | 5 | 5 ✅ | N/A | ✅ | ⚠️ No validation |

**Disconnected/fake controls found: 0** — Every button, input, and select is wired to real logic.

---

## 4. Design System Assessment

### Current State

**No shared design token system exists.** Each page defines its own:

| Token | `index.html` | `lab/index.html` | `workspace.html` | `measurement.html` | `replay.html` | `architecture-studio.html` | `topology-studio.html` | `source-studio.html` | `diagnostics/index.html` |
|-------|-------------|-----------------|-----------------|-------------------|--------------|--------------------------|----------------------|--------------------|-----------------------|
| Background | `#101722` | `#0b111c` | `var(--background)` | `#f5f7fb` | system | `#0b1521` | system | system | none |
| Foreground | `#e4edf7` | `#e8f0fa` | `var(--foreground)` | `#17233a` | system | `#e2eef7` | system | system | `#1c2430` |
| Accent | `#7ee9cc` | `#65e8c1` | `var(--accent)` | `#2060aa` | Highlight | `#ffd780` | Highlight | none | none |
| Panel | `#192432` | `#131e2d` | `var(--surface)` | `white` | none | `#152638` | none | none | none |
| Border | `#2c4054` | `#26394c` | `var(--border)` | `#cbd4e4` | GrayText | `#30475b` | GrayText | `#8887` | none |
| Font | system-ui | system-ui | system-ui | system-ui | system-ui | system-ui | system-ui | system-ui | system-ui |
| Font size | 15px | 15px | 15px | 16px | 16px | 15px | 16px | 16px | 16px |
| CSS variables | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Theme support | ❌ | ❌ | ✅ 4-mode | ❌ | system | ❌ | system | system | ❌ |

### Inconsistencies

1. **Background colors:** 6 different dark backgrounds (`#0b111c`, `#0b1521`, `#101722`, `#131e2d`, `#152638`, `#192432`)
2. **Accent colors:** 4 different accent colors (`#65e8c1`, `#7ee9cc`, `#ffd780`, `#2060aa`)
3. **Border radius:** Values range from `4px` to `12px` with no consistent scale
4. **Spacing:** Padding values are arbitrary (`8px`, `12px`, `14px`, `16px`, `17px`, `20px`, `22px`)
5. **Typography:** All use `system-ui` but at different base sizes (15px vs 16px)
6. **Button styling:** 5 different button styles across pages
7. **Focus indicator:** 4 different focus colors and 2 different widths

---

## 5. Accessibility Assessment (WCAG 2.2 AA)

### Strengths

- **Focus indicators:** Present on all pages via `:focus-visible`
- **Skip link:** Present in `workspace.html`
- **ARIA live regions:** Used extensively (`role="status"`, `aria-live="polite"`)
- **Canvas labels:** `aria-label` on all canvas elements
- **Dialog elements:** Native `<dialog>` with proper `aria-labelledby`
- **Keyboard navigation:** Tab order follows DOM order; `aria-pressed` on tabs
- **Reduce motion:** `prefers-reduced-motion` media query in workspace and architecture-studio
- **Form labels:** All inputs have associated `<label>` elements
- **Table captions:** Used in measurement, topology, replay pages

### Gaps

| WCAG Criterion | Level | Status | Pages Affected |
|---------------|-------|--------|----------------|
| 1.4.3 Contrast (Minimum) | AA | ⚠️ Not verified | All — colors not checked |
| 1.4.4 Resize Text | AA | ⚠️ Partial | Only workspace has text size toggle |
| 1.4.10 Reflow | AA | ⚠️ Not tested | Most pages lack mobile testing |
| 1.4.11 Non-text Contrast | AA | ⚠️ Not verified | Canvas elements, SVG |
| 2.1.1 Keyboard | A | ✅ Pass | All controls reachable via keyboard |
| 2.4.1 Bypass Blocks | A | ⚠️ Partial | Only workspace has skip link |
| 2.4.2 Page Titled | A | ✅ Pass | All pages have descriptive titles |
| 2.4.3 Focus Order | A | ✅ Pass | Logical DOM order |
| 2.4.4 Link Purpose | A | ⚠️ Partial | Some links lack context |
| 2.4.6 Headings and Labels | AA | ✅ Pass | All sections have headings |
| 2.4.7 Focus Visible | AA | ✅ Pass | All pages have `:focus-visible` |
| 3.2.3 Consistent Navigation | AA | ⚠️ Fail | No consistent nav pattern across pages |
| 3.3.1 Error Identification | A | ⚠️ Partial | Some pages show errors via `message()` |
| 4.1.2 Name, Role, Value | A | ✅ Pass | Controls have proper semantics |
| 4.1.3 Status Messages | AA | ✅ Pass | `role="status"` used consistently |

### Contrast Spot-Check (estimated)

| Foreground | Background | Ratio | AA Pass? |
|-----------|-----------|-------|----------|
| `#e8f0fa` on `#0b111c` | ~14:1 | ✅ |
| `#a7bacd` on `#0b111c` | ~7:1 | ✅ |
| `#65e8c1` on `#0b111c` | ~10:1 | ✅ |
| `#c0d0e0` on `#0b111c` | ~9:1 | ✅ |
| `#17233a` on `#f5f7fb` | ~12:1 | ✅ |
| `#ffd780` on `#0b1521` | ~9:1 | ✅ |
| `#b4c5d5` on `#0b1521` | ~7:1 | ✅ |

Estimated: All primary text passes AA 4.5:1 minimum. Muted text appears to pass as well.

---

## 6. Disconnected/Fake Controls

**None found.** Every interactive element across all 9 pages is connected to functional JavaScript logic. This is a significant strength of the codebase.

---

## 7. Theme Support

| Page | Dark | Light | High Contrast | System | Manual Toggle |
|------|------|-------|---------------|--------|---------------|
| `index.html` | ✅ hardcoded | ❌ | ❌ | ❌ | ❌ |
| `lab/index.html` | ✅ hardcoded | ❌ | ❌ | ❌ | ❌ |
| `lab/workspace.html` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `lab/measurement.html` | ❌ | ✅ hardcoded | ❌ | ❌ | ❌ |
| `lab/replay.html` | system | system | ❌ | ✅ | ❌ |
| `lab/architecture-studio.html` | ✅ hardcoded | ❌ | ❌ | ❌ | ❌ |
| `lab/topology-studio.html` | system | system | ❌ | ✅ | ❌ |
| `lab/source-studio.html` | system | system | ❌ | ✅ | ❌ |
| `diagnostics/index.html` | ❌ | ✅ hardcoded | ❌ | ❌ | ❌ |

**Only `workspace.html` has a complete theme system.** The workspace CSS defines CSS custom properties for 4 themes. No other page shares this system.

---

## 8. Prioritized Improvement Plan

### Priority 1 — Critical (Accessibility & Consistency)

1. **Create shared design tokens** — Extract common CSS variables into a shared stylesheet that all pages can import. Includes colors, spacing, typography, borders, focus indicators.
2. **Add skip links to all pages** — Every HTML page needs `<a class="skip-link" href="#main">Skip to content</a>`.
3. **Add `<main>` landmark to all pages** — Some pages use `<main>`, some don't. Standardize.

### Priority 2 — High (Theme Propagation)

4. **Propagate workspace theme system to lab/index.html** — The main lab is the second-most-used page and has no theme support.
5. **Propagate theme to architecture-studio.html** — Third most complex page.
6. **Propagate theme to measurement.html** — Currently light-only, inconsistent with dark workspace.

### Priority 3 — Medium (Design Polish)

7. **Unify accent color** — Choose one accent for the product (currently `#65e8c1` in workspace, `#ffd780` in architecture-studio).
8. **Standardize border radius** — Create a scale: `sm: 4px`, `md: 8px`, `lg: 12px`.
9. **Standardize spacing scale** — Use a consistent spacing system: `xs: 4px`, `sm: 8px`, `md: 12px`, `lg: 16px`, `xl: 24px`.
10. **Standardize button styles** — Create `.btn`, `.btn-primary`, `.btn-danger` classes.

### Priority 4 — Low (Enhancement)

11. **Add keyboard shortcut documentation** — Visual indicator (like `?` to show shortcuts) for all pages.
12. **Add ARIA tree/grid where applicable** — ECU list could use `role="listbox"` pattern.
13. **Add loading states** — Buttons that trigger async operations should show loading state.
14. **Standardize error presentation** — Use consistent error/warning/success message styling.
15. **Add print styles** — No page has `@media print` styles.

---

## Appendix: File Statistics

| File | Lines | CSS Variables | Media Queries | ARIA Attributes |
|------|-------|---------------|---------------|-----------------|
| `lab/style.css` | 12 | 3 | 2 | — |
| `lab/workspace.css` | 100 | 10 | 4 | — |
| `lab/measurement.css` | 2 | 0 | 0 | — |
| `lab/replay.css` | 6 | 0 | 0 | — |
| `lab/architecture-studio.css` | 4 | 0 | 2 | — |
| `lab/topology-studio.css` | 1 | 0 | 0 | — |
| `lab/source-studio.css` | 3 | 0 | 0 | — |
| `diagnostics/style.css` | 2 | 0 | 0 | — |
| `src/style.css` | 2 | 0 | 1 | — |

**Total interactive controls audited:** ~228  
**Functional controls:** ~228 (100%)  
**Pages with theme support:** 1 of 9  
**Pages with CSS variables:** 1 of 9  
**Pages with skip link:** 1 of 9  
