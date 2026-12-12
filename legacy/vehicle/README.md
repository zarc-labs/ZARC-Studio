# Retained vehicle trace compatibility viewer

The table and 3D HTML are transferred byte-for-byte from ZARC commit `d539364134d053e6cfa90414160c538985fdb836`. The server route implementation is adapted from the same source, and the original model-trajectory, signal, HTTP, page contract and shared trace provider tests are retained with an explicit upstream checkout. Upstream and new code are MIT licensed. Source paths and original blob IDs for the HTML: `legacy/vehicle/vehicle-studio.html` — `3143672e1d4432df337593c618b73513f6353a90`; `legacy/vehicle/vehicle-live-3d.html` — `e390599d07b9ac2f3fc563ae4eaf7e2ed241cd52`.

    python3 -B legacy/vehicle/vehicle_view.py --source /path/to/ZARC --commit EXACT_COMMIT --trace /path/to/vehicle.jsonl --port 8767

Open http://127.0.0.1:8767/live. The viewer binds loopback and reads the actual product snapshot and signal providers and the existing versioned Three.js asset/notice from the selected trusted ZARC checkout. No network download at runtime, no emulator launch, no actuator command and no synthetic substitution. The retained model-only trace remains model-only; no product acceptance or physical evidence is asserted. Product parsers and native evidence export stay in ZARC; the browser is owned by Studio. The ZARC cleanup must preserve product tests and update Docker usage before retiring the legacy viewer.

