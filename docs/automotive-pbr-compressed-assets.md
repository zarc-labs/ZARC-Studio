# Automotive PBR and compressed local assets

Continuation of PRs #337 and #360. Scope: requirements 3–4, 6–9, 17–18 and 21–22 of the automotive visualization work package, and the controlled master specification's S03 bounded asset pipeline.

- Embedded base-colour, metallic/roughness (G/B channels), normal, occlusion (R channel), emissive maps; separate sRGB/linear bindings, sampler wraps and filter modes; declared alpha masking/blending, clearcoat scalar factors and IOR.
- Distinct texture bindings are deduplicated and limited to 32 and 8,388,608 decoded pixels in aggregate, independently of the original image budget. Unsupported UV sets, malformed factors, missing UVs, unsupported required extensions and unadmitted clearcoat textures are rejected. Normalized unsigned integer UVs are accepted. Embedded image data URIs are decoded by the existing bounded parser.
- Local gzip transport for self-contained glTF/GLB, using the platform's streaming decompressor; original and inflated bytes are independently limited to 8 MiB. Both hashes, both lengths and compression type are retained; the original source SHA-256 remains authoritative. The existing local parser worker and cancellation lifecycle are reused; the main-thread fallback is explicit. No network downloads or new third-party dependencies. This is transport compression, **not** KTX2/Basis GPU texture compression or Draco mesh decoding.
- Texture URLs are local Blob URLs retained until asset disposal so graphics context restoration can access them. Imported geometry remains user-supplied and unverified. No manufacturer asset or new HDRI was bundled.

## Evidence

Two new parser test bodies passed in an isolated JavaScript execution of the actual source: material maps/sampler/alpha/clearcoat/IOR/normalized UV admission and malformed/over-budget input rejection. The gzip integration test is committed but was not executed in this isolate (Blob/DecompressionStream/Node crypto are not available). Local Git checkout remains DNS-blocked. The diagnostic workflow includes the new test file. No actual Babylon-rendered material, GPU memory, shader fidelity, screenshot/video or benchmark results are asserted. No controlled requirement is promoted.

## Open qualification and scope

Actual WebGPU startup and offline compiler admission, KTX2/Basis or other GPU-native compressed texture formats and Draco/meshopt geometry compression remain open. Premium photorealistic models and photographic HDRI need independently documented redistribution rights and byte provenance, and visual fidelity must be judged from actual rendered output. All hardware and end-to-end rendering acceptance remains pending.
