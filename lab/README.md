# ZARC Studio Virtual Lab — 0.2 development candidate

Run from the root with Node 22+ and Python 3.10+:
1. `npm install --ignore-scripts` (exact Babylon.js 7.54.3 candidate; dependency admission/lockfile audit still required).
2. `npm test` and `python tools/verify.py`.
3. `npm start`; open http://127.0.0.1:8760/lab/ in a supported browser. The original 0.1 demo remains at the root.

The renderer is locally served Babylon.js, not CDN. It attempts WebGPU and falls back to WebGL or the list. Procedural geometry is illustrative, not OEM CAD. All driving, service and ECU operations are virtual. Import examples/lab-vendor.json for declarative supplier signal and ECU type definitions. No proprietary protocol decoder or executable extension is loaded. Projects and recordings are exported/imported as local JSON; the app has no mandatory cloud or hardware interface.

Implemented candidates: architecture/vehicle templates; reversible ECU availability and repositioning; declared CPU placement and dependency validation; simulated service updates; namespaced definitions; bounded synthetic capture/replay; search and plotting; scenarios and reports; accessible list selection; visual modes and camera presets. Limitations: no glTF import, no physical dynamics validation, no external simulators, no real telemetry, no plugin execution, no complete user-mode layouts, no qualified GPU benchmarks, no browser/independent evidence yet. Render and provider clocks are separate but the educational provider currently runs in the UI thread.

The authoritative 71-requirement register and foundation manifest are unchanged. Manifest describes the original 0.1 snapshot. Neither this increment nor the original baseline is formal product acceptance. See docs/lab-increment.md.
