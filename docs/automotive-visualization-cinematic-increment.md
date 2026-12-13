# Automotive visualization — cinematic increment

Extends PR #337. The implementation uses the existing Babylon renderer and reference geometry, not a second frontend. Concurrent main changes to engineering assemblies, accessibility, localization and idle rendering are retained.

## Implementation and traceability

| Original scope | Increment | Status |
|---|---|---|
| 1–4 | Four deterministic, distributable reference GLBs and SHA-256 manifest; runtime export with provenance | Implemented for illustrative reference geometry, not photorealistic OEM-quality assets |
| 5 | Floating-point authored environment, local bounded Radiance RGBE panorama decoder and cube conversion, declared source/licence/attribution, LDR alternative | Candidate; GPU validation pending; no photographic HDRI bundled |
| 6–10 | Existing PBR and studio lights, optional Babylon SSAO with status reporting | Candidate; physical material calibration and GPU verification outstanding |
| 11–15 | Vehicle-specific interior eye point, keyboard and button walkthrough, transparent mode and eased opacity transitions | Implemented in source; browser qualification pending |
| 16–18 | Existing adaptive LOD retained; actual reference GLBs and bounded HDR decoding | KTX2/Basis and Draco compression remain outstanding |
| 19 | Actual local WebGPU adapter probe with bounded timeout and WebGL status | WebGPU rendering startup and fallback not qualified or implemented; no unadmitted compiler dependencies |
| 20 | Explicit 720p/1080p/1440p/4K video buffer selection, existing PNG export; capture runner verifies decoded video dimensions | Candidate; real rendering and video qualification pending |
| 21–22 | Existing asset progress, cancellation, validation and procedural fallback preserved; local HDR import rejects invalid or unbounded input | Browser recovery testing pending |

## Reference asset provenance

The four committed GLBs are generated from repository-authored illustrative geometry, Apache-2.0. No OEM marks or externally obtained CAD models are incorporated. The manifest at `examples/reference-vehicles/manifest.json` records exact bytes, SHA-256, source identity and licence. `node tools/make-reference-assets.mjs --check` is the reproducibility check. User-imported HDRI declarations are not independent licence verification.

| Vehicle | Bytes | Triangles | Components |
|---|---:|---:|---:|
| EV | 639444 | 14684 | 41 |
| ICE | 639964 | 14696 | 41 |
| Hybrid | 646216 | 14768 | 42 |
| Commercial | 696560 | 16688 | 41 |

## Evidence

Six new source test bodies were executed successfully in a JavaScript isolate, with assertion and text-encoding support, covering walkthrough mathematics, transitions and dimensions, adapter-probe cases, four GLB round trips and malformed/bounded HDR decoding and conversion. This is not a full Node test-suite execution. Reconciliation static review found 548 HTML IDs, no duplicate IDs and no missing literal app references; it does not prove browser behavior.

The new workflow `.github/workflows/automotive-visualization.yml` runs the real browser qualification runner with default and software rendering profiles, collects screenshots and video evidence, and retains artifacts. It does not substitute software rendering for measured integrated/discrete GPU qualification. No workflow outcome is asserted here. Local checkout/package acquisition was DNS-blocked and Babylon was unavailable locally. No actual rendered screenshots, videos, FPS or visual acceptance evidence were generated in this session.

Remaining: genuine photorealistic licensed models and photographic HDRI, full material fidelity, locally admitted WebGPU dependencies and active backend/fallback, texture/geometry compression, all-control and hardware qualification. No controlled requirement has been promoted to verified or complete based on these source changes alone.
