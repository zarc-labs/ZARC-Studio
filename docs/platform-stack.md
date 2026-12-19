# Platform stack assessment — ARC-003 / ARC-004

Scope: existing 0.3 development candidate. This is a repeatable source-level
assessment and incremental framework decision, not a measured platform
qualification or owner approval.

## Observed stack

- The workspace uses browser HTML/CSS and ES modules, with Babylon.js for the
  3D viewport. The Node.js entry point is a separate local loopback host.
- The package manifest and npm lockfile pin the existing Babylon dependency.
  Foundation uses Node 22, Python 3.12 and ubuntu-latest, with
  `npm ci --ignore-scripts`. These toolchain selectors are not exact host
  image or toolchain patch pins.
- Continuous integration runs on Ubuntu only. Every `runs-on:` declaration in
  `.github/workflows/` names an Ubuntu runner and no Windows or macOS job
  exists, so no verdict produced by this repository qualifies a non-Linux host.
  The CR-011 candidate host matrix recorded below is not qualified by that
  measurement, and neither is this bullet.
- The headless domain/contracts and local project model remain independent
  of any native window framework. Existing licence and architecture checks
  continue to own their respective gates.
- Python tooling and native upstream providers remain separate from rendering;
  provider/platform qualification is profile-specific, not inferred from npm.

## Framework decision

Retain the existing browser/Node loopback composition for the current candidate.
This reuses actual application code and avoids replacing the existing UI,
contracts and host with a new framework just to obtain a different window.
The decision does not satisfy native desktop installation, arbitrary native
window docking, process isolation, multi-monitor support or signed distribution.

| Option | Current disposition | Tradeoff |
| --- | --- | --- |
| Browser + Node host | Retain | Reuses existing code and dependency policy; relies on an installed browser and Node. |
| Electron | Deferred packaging candidate | Reuse the web UI if the runtime, notice set, IPC boundary, packaging and host tests are separately admitted. |
| Tauri | Deferred alternative | Would need additional host/toolchain implementation and WebView/GPU qualification. |

No React, TypeScript, Rust, Electron or Tauri dependency is introduced here.
The existing Electron packaging plan is not binary admission. A native
framework decision for a qualified release requires owner review, pinned
artifacts and notices, an actual host matrix and measured workload comparisons.
The Three.js comparison and independent accessibility review remain open.

## Repeat the source assessment

```sh
python tools/platform-stack.py
python tools/platform-stack.py
python tools/platform-stack.py --self-test
node --test tests/architecture.test.mjs
```

The report is deterministic for the same input bytes, includes their SHA-256
digests, identifies the reviewed lock inventory and current launch entry
points, and explicitly refuses to claim qualification. A changed dependency,
lock integrity, framework selection, entry point or CI toolchain requires
review rather than silent reuse of this assessment. The negative checks
exercise those refusal paths. Foundation executes the regression through
the existing architecture test file.

The assessment does not measure throughput, startup, memory, GPU performance,
installation, upgrade, uninstallation or cross-platform behavior. No
requirement status, signature, release verdict or binary admission is implied.

## CR-011 host support direction

The [owner-approved candidate host matrix](governance/cr-011-host-support-direction.json) records six OS/architecture targets for portable engineering and browser/Node workflows. This does not qualify any combination or select a native desktop framework. Exact browser/GPU capability, versions, resource minima, installer behavior and offline scope require measured qualification, with provider-specific Linux requirements kept separate.

## Owner direction — reuse-first technology selection

The [shared approved policy](governance/reuse-first-technology-selection-2026-12-12.json) retains the current browser/Node and Babylon.js composition. Reuse existing code before introducing new frameworks or dependencies; require a measured, requirement-linked comparison and applicable distribution review for any change. Existing platform-stack checks remain authoritative for their stated scope. Native packaging and alternative framework qualification remain open.
