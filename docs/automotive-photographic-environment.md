# Photographic studio environment

The optional **Photographic studio (CC0)** mode loads a bundled, local Radiance RGBE 1K panorama, Studio Small 03 by Greg Zaal / Poly Haven. It is not downloaded from the network at application runtime. The fixed path, exact size and SHA-256 are verified before texture creation; unavailable floating-point filtering or failed integrity checks retain the previous environment. Procedural LDR/HDR remains usable independently.

## Provenance and actual measurements

- Primary asset page: https://polyhaven.com/a/studio_small_03 (Greg Zaal, CC0).
- Primary licence: https://polyhaven.com/license (CC0 asset redistribution).
- The exact binary in two independently documented public mirrors has identical Git blob identity `c4d32e709713c53e25e4f09de9239086b0eaccaf`. The admitted bytes were retrieved from Rinellasky/open-3d-viewer, and the second mirror is JENW1N/ohmlet. Their fixed revisions and paths are in the manifest. The primary CDN download was not accessible for independent byte comparison; the primary publisher's author attribution is authoritative.
- SHA-256: `30933d55e45f0795daf49f3cbefbe0e5ebcb821ee04fb0a2818c02ffc3938817`; size 1,686,299 bytes.
- Actual repository decoder execution in isolated JavaScript: 1024 × 512 pixels, peak RGB radiance 3552, six finite 128 × 128 RGBA cube faces. The computed SHA-256 implementation was checked against the standard abc test vector; copying the binary preserved the source Git blob identity.
- No actual Babylon-rendered screenshot, material appearance or GPU timing was obtained here. Node test and browser diagnostics are committed, but not asserted to have passed.

The exact rights/provenance record is in `lab/assets/studio_small_03.manifest.json`. This addresses bundling a legally redistributable photographic HDRI (mission item 5), not certified photorealistic output. The GPU reflection fidelity, calibrated materials, actual hardware qualification, full WebGPU backend and GPU-native compression remain open. No controlled requirements were promoted.
