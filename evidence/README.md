# Internal checks

## Foundation entry — 2026-12-10

Execution: Node 22.16.0 and Python 3.13.5.

- Eight Node domain tests passed (see node-tests.txt).
- Register uniqueness and generated publication check passed (71 records).
- Browser script syntax check passed.

## Premium 3D entry — 2026-12-10

Execution: Node v26.13.0, Python 3.14.10, Babylon.js 7.54.3, Playwright 1.58.2. Branch `feat/studio-premium-3d`.

- 28 Node tests passed: domain, virtual lab, vendor adapter and glTF asset parser (see node-tests-premium-3d.txt).
- `node tools/make-asset.mjs` reproduced `examples/lab-asset.glb` at 32 704 bytes, sha256 `0b4e6459f6c7ae151633c1d7e77d21971619118024826bacad4af795734921c7`.
- Every lab module and tool passed `node --check`.
- `python tools/verify.py` reported 71 unique requirements with a consistent generated publication (see register-check.txt).
- `tools/browser-smoke.mjs` was executed against headless Chrome (channel `chrome`, ANGLE/SwiftShader software rasterization) on a local server with every non-local request blocked. Result: renderer initialized as WebGL2, frame rate measured and reported, adaptive scaling engaged, view/camera/graphics/workspace switching, local GLB import (422 triangles, metres), component-anchor application through an undoable edit, removal and undo, vendor package and recording capture, scenario run, and project export all passed. No page errors and no external requests were observed. Observed rate was 8–16 fps under software rasterization with the "adaptive (reduced)" tag shown.
- Screenshots captured by the same run: `build/browser/premium-3d-presentation.png` (imported shell) and `build/browser/premium-3d-procedural.png` (procedural vehicle), plus `build/browser/diagnostics.json`. The browser workflow uploads the same paths as artifacts.

No hardware GPU benchmark, sustained-load or thermal profiling, accessibility audit, XR or independent review was performed. The browser run is an internal smoke test on software rasterization, not render qualification. All 71 product requirements remain DRAFT / NOT RUN for full acceptance; the 0.1 manifest hashes describe the foundation snapshot only.
