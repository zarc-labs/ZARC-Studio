# Phase G — Functional 3D Vehicle Representation Review

**Date:** 2026-12-12
**Branch:** phase-g/3d-vehicle-20261212
**Scope:** Assessment of existing 3D visualization capability against directive Section 10 requirements

---

## 1. Executive Summary

ZARC Studio already operates a mature, production-grade Babylon.js 3D visualization stack. The renderer (`lab/renderer.mjs`) delivers PBR materials, post-processing (ACES tonemapping, bloom, FXAA, vignette), environment cubemaps, shadow mapping, five view modes, three camera presets, adaptive quality scaling, ECU marker selection, network topology arcs with animated flow packets, and a bounded glTF asset import pipeline. The procedural vehicle geometry kernel (`lab/vehicle-geometry.mjs`) generates four vehicle silhouettes (EV, ICE, Hybrid, Commercial) with up to 30+ named components per kind, proper normal smoothing with crease-aware vertex splitting, and correct winding/orientation for both right-handed authoring and left-handed Babylon consumption.

The critical directive requirement — "Visual motion must consume actual simulation state. Do not calculate independent decorative vehicle motion inside the rendering layer" — is **already satisfied**. The renderer's `motion(state)` method receives the simulation engine's vehicle state (speed, acceleration, steering, heading) and derives pitch, roll, wheel spin, and steering angle exclusively from those values. No decorative or independent animation is computed.

The main gaps are: no suspension movement visualization, no dedicated interior view mode, no explicit time-synchronized playback driving the 3D viewport, and no orthographic camera toggle.

---

## 2. Renderer Assessment

### 2.1 Babylon.js Setup

| Aspect | Implementation |
|--------|---------------|
| Backend | WebGL 2 (deliberate; WebGPU UMD fetches external wasm, violating offline rule) |
| Engine | `B.Engine` with `powerPreference: 'high-performance'`, stencil, preserveDrawingBuffer false |
| Scene clear | Dark studio blue `(0.026, 0.043, 0.066, 1)` |
| Environment | Procedural 32³ raw cube texture with gradient sky, horizon glow and studio lighting |
| Shadows | `ShadowGenerator` 1024², blur ESM, kernel 24, darkness 0.4 |
| Post-processing | `DefaultRenderingPipeline`: FXAA, ACES tonemapping (exposure 1.25, contrast 1.12), vignette, bloom (weight 0.12, kernel 48) |

### 2.2 Lighting Rig

Four-light studio setup:
- **Hemispheric** (ambient): intensity 0.42, cool diffuse, warm ground
- **Key** (directional): intensity 2.6, warm white, casts shadows
- **Rim** (directional): intensity 0.7, cool blue, backlight separation
- **Fill** (directional): intensity 0.4, cool, softens shadow side

### 2.3 Camera System

`ArcRotateCamera` named "engineering" with:
- Lower/upper radius: 1.2 – 24 m
- Beta limits: 0.15 – π/2.05 (prevents underground views)
- Wheel delta: 2% per scroll
- Panning sensibility: 900

**Three presets** exposed via `setCamera()`:
| Preset | Alpha | Beta | Radius | Target |
|--------|-------|------|--------|--------|
| Engineering | −π/3.4 | 1.12 | 6.0 | (0, 0.7, 0) |
| Chase | π | 1.2 | 6.4 | (0, 0.7, 0) |
| Cockpit | 0 | 1.45 | 1.5 | (−0.6, 1.2, 0) |

**Missing:** Orthographic camera toggle. The camera is always perspective.

### 2.4 Scene Graph

```
root (TransformNode 'vehicle')
├── shell (TransformNode) — receives pitch/roll from motion state
│   ├── chassis, body, cabin, roof sensor, sills (Box meshes, procedural)
│   ├── assetRoot (TransformNode) — imported glTF geometry
│   │   └── mesh per geometry surface, wheel pivots for asset wheels
│   └── (procedural wheels disabled when asset loaded)
├── wheelPivots[] (TransformNode × 4) — steering rotation
│   └── axle (TransformNode) — spin rotation
│       ├── tyre (Cylinder)
│       └── rim (Cylinder)
├── markers (Map<ecuId, Cylinder>) — ECU position indicators
├── arcs[] (Tube meshes) — network topology links
├── packets[] (Sphere meshes) — animated flow indicators
├── ground (Mesh) — grid-textured floor
├── contactShadow (Mesh) — radial gradient shadow plane
└── dais (Torus) — accent ring
```

### 2.5 PBR Material System

Nine procedural materials plus one selected-highlight material:

| Material | Role | Notable properties |
|----------|------|--------------------|
| paint | Body panels | Metallic 0.65, roughness 0.28, clear coat |
| trim | Chassis, sills, roof sensor | Metallic 0.7, roughness 0.38 |
| glass | Cabin | IoR 1.5, alpha 0.24, two-sided |
| rubber | Tyres | Metallic 0.02, roughness 0.92 |
| rim | Wheel discs | Metallic 0.95, roughness 0.18 |
| accent | ECU markers (enabled), arcs | Emissive teal |
| ring | Dais accent | Emissive teal, low intensity |
| offline | ECU markers (disabled), faulted arcs | Emissive red-brown |
| selected | ECU marker (selected) | Emissive amber, pulsing |

The `setAlpha()` helper correctly handles the Babylon PBR cloning pitfall: cloned materials capture transient alpha state, so per-view alpha is always reapplied through this central function rather than relying on material clones.

---

## 3. Asset Pipeline

### 3.1 glTF Parser (`lab/gltf.mjs`)

A strict, bounded, declarative glTF 2.0 / GLB parser:
- **Rejects:** external buffers, glTF extensions (required), sparse accessors, normalized accessors, non-triangle primitives, external textures
- **Accepts:** embedded PNG/JPEG textures, data URI buffers, PBR metallic-roughness materials, base color textures
- **Budgets:** 8 MB total, 256 nodes, 64 meshes, 128 primitives, 300k triangles, 64 anchors, 32 materials, 8 images
- **Output:** Engine-neutral geometry (positions, normals, indices, UVs, material references) — no GPU objects, no Babylon dependency

### 3.2 Coordinate System Handling

The glTF-to-Babylon bridge correctly handles the handedness conversion:
- Z positions and normals are negated (right-handed → left-handed)
- Triangle winding is reversed (swap indices 1 and 2) so back-face culling remains correct
- Wheel pivots are detected by mesh name pattern (`/wheel|tyre|tire/i`) and metadata is extracted (pivot centre, axle axis, radius)

### 3.3 Asset Anchors

glTF nodes can declare `extras.zarcEcu` to anchor ECU markers to asset geometry positions. The `applyAnchors` action in `app.mjs` maps these to project ECU positions. Unmatched anchors are reported but ignored.

### 3.4 Material Fidelity

Authored glTF materials are rendered as declared: base colour, metallic, roughness, texture, double-sided culling and alpha mode. Nothing is re-guessed from mesh names. The `assetMaterial()` function caches materials per surface and uses `setAlpha()` for view-mode transparency.

---

## 4. Feature Inventory

### 4.1 View Modes

| Mode | Body alpha | Glass alpha | Procedural body | Asset | ECU markers | Arcs | Packets | Dais |
|------|-----------|-------------|-----------------|-------|-------------|------|---------|------|
| X-ray | 0.24 | 0.18 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Solid | 1.0 | 0.45 | ✓ | ✓ | hidden | ✗ | ✗ | ✓ |
| Exploded | 0.6 | 0.38 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Isolated | 0.2 | 0.2 | ✓ | ✓ | selected only | ✓ | ✓ | ✓ |
| Network | 0 | 0 | ✗ | ✗ | ✓ | ✓ | ✓ | ✗ |

### 4.2 Exploded View

Each procedural part has an authored `explodeOffset` vector. The renderer interpolates toward the target explode factor (0 or 1) with exponential smoothing (`dt * 6`). ECU markers rise by `explode * 0.95` during explosion.

### 4.3 Component Selection

ECU markers are pickable cylinders. The `PointerObservable` fires `onPick` with the ECU id. Selected markers get the amber `selectedMat` and a pulsing scale animation (`1 + sin(t/260) * 0.08`).

### 4.4 Network Topology

Links are rendered as quadratic Bézier tubes (max 96 arcs) with a mid-point lift proportional to link length. Animated flow packets (max 16 spheres) traverse the arc paths at varying speeds. Both arcs and packets use the accent material when both endpoints are enabled, or the offline material otherwise.

### 4.5 Procedural Vehicle Geometry

`vehicle-geometry.mjs` (606 lines) is a pure, deterministic, engine-neutral ESM kernel:
- **Four silhouettes:** EV (fastback), ICE (sedan), Hybrid (SUV), Commercial (van with cargo body)
- **Two detail levels:** low (~12k triangle budget) and standard (~32k budget)
- **Component inventory per kind:** body lower, body upper/roof, cargo (Commercial), interior shell, windscreen, rear screen, side glazing ×2, pillars ×2, wheel arches ×4, tyres ×4, rims ×4, grille/fascia, headlamps ×2, tail lamps ×2, shut lines, rockers, underbody, chassis rails, powertrain, mirrors ×2, roof rails (Hybrid)
- **Geometry techniques:** superellipse lofting, curved panels (windshields), beam extrusion, revolution (tyres, rims), disc closure, arch band sweep
- **Normal smoothing:** crease-aware vertex splitting at 60° threshold, signed volume orientation for closed shells, outward projection for open surfaces

---

## 5. Simulation-State Coupling

### 5.1 Architecture

```
SimulationEngine → BehaviouralReferenceProvider → SIMotionProvider / ReferenceProvider
        ↓ snapshot()
    observation.vehicle (speed, acceleration, steering, heading, x, y, yawRate)
        ↓ app.mjs renderTelemetry()
    renderer.motion(observation.vehicle)
        ↓ renderer.mjs onBeforeRenderObservable
    pitch, roll, wheel spin, steering angle, heading
```

### 5.2 Motion Derivation (renderer.mjs lines 247–255)

```javascript
if (motionState) {
  const targetPitch = clamp(-motionState.acceleration * 0.012, -0.05, 0.05);
  const targetRoll = clamp(-motionState.steering * motionState.speed * 0.0014, -0.07, 0.07);
  pitch += (targetPitch - pitch) * Math.min(1, dt * 4);
  roll += (targetRoll - roll) * Math.min(1, dt * 4);
  shell.rotation.x = pitch;
  shell.rotation.z = roll;
  root.rotation.y = motionState.heading;
  spin += motionState.speed * dt / (assetWheels[0]?.radius || 0.36);
  for (const axle of wheelSpin) axle.rotation.y = spin;
  for (const pivot of wheelPivots) pivot.rotation.y = -motionState.steering * 0.42;
  for (const wheel of assetWheels) wheel.pivot.rotation[wheel.axis] = spin * wheel.sign;
}
```

**Assessment:** All visual motion is derived from simulation state:
- **Pitch** → proportional to acceleration (nose dip under braking, rise under acceleration)
- **Roll** → proportional to steering × speed (body lean in turns)
- **Heading** → direct consumption of `motionState.heading`
- **Wheel spin** → integrated from `motionState.speed / wheelRadius`
- **Wheel steering** → proportional to `motionState.steering`

No independent decorative motion is calculated. The directive requirement is **fully met**.

### 5.3 Replay Coupling

During replay, `renderTelemetry()` calls `renderer?.motion(s)` only when `!replay` (line 58 of app.mjs). This means the 3D viewport **freezes** during replay playback rather than consuming replay frames. This is a gap: the directive requires time-synchronized playback to drive the visualization.

---

## 6. Gap Analysis

### 6.1 Directive Requirements vs Current State

| Requirement | Status | Detail |
|-------------|--------|--------|
| Interactive vehicle rotation and zoom | ✅ Supported | ArcRotateCamera with full orbit, zoom, pan |
| Perspective views | ✅ Supported | Default camera is perspective |
| Orthographic views | ❌ Missing | No orthographic camera option |
| Vehicle exterior | ✅ Supported | Solid view mode |
| Vehicle interior | ⚠️ Partial | Interior shell exists in procedural geometry; no dedicated interior camera or strip-away mode beyond x-ray |
| Component selection | ✅ Supported | ECU marker picking, selected highlight |
| Transparent vehicle layers | ✅ Supported | X-ray mode with alpha control per material role |
| Exploded views | ✅ Supported | Exploded mode with per-component authored offsets |
| Wheel visualization | ✅ Supported | Detailed tyres + spoked rims, both procedural and asset |
| Steering visualization | ✅ Supported | Wheel pivots rotate from simulation steering state |
| Suspension movement | ❌ Missing | No suspension geometry or animation; body pitch/roll is a rigid-body approximation, not per-wheel suspension travel |
| Powertrain visualization | ⚠️ Partial | Powertrain box exists (battery pack for EV, engine block for ICE); no internal animation or detail |
| ECU/sensor positioning | ✅ Supported | Cylindrical markers at authored XYZ, repositionable |
| Network topology overlays | ✅ Supported | Bézier tube arcs + animated flow packets in xray/network modes |
| Signal and service inspection | ✅ Supported | Telemetry panel with signal table, plot canvas, replay |
| Time-synchronized playback | ⚠️ Partial | Replay exists in telemetry panel but does not drive 3D viewport motion |
| Adaptive rendering quality | ✅ Supported | Auto/high/low modes; auto scales hardware resolution and disables bloom/shadows under frame budget |

### 6.2 Secondary Observations

1. **Architecture viewport duplication:** `architecture-viewport.mjs` creates a second Babylon engine/scene for the workspace iframe. It consumes the same procedural geometry but has its own independent material system, camera, and sync logic. This is intentional (separate read-only view) but means feature parity requires changes in two places.

2. **No wheel position/normal data in renderer's procedural model:** The renderer's four procedural wheels are simple cylinders (tyre + rim discs). The `vehicle-geometry.mjs` kernel produces much richer wheel geometry (spoked rims, barrel, backing plate, hub) but this is only used through the architecture viewport or when imported as a glTF asset.

3. **Packet animation is decorative:** Flow packets animate along arcs at constant speed regardless of signal data. This is acceptable as a visual indicator but is not consuming actual signal throughput or bandwidth data.

4. **No LOD system:** The renderer uses a single level of detail. The adaptive quality system only adjusts hardware scaling (pixel resolution) and post-processing, not mesh complexity.

---

## 7. Performance Considerations

### 7.1 Adaptive Quality

The `setQuality(mode)` function and the auto-quality monitor in the render loop:

| Mode | Hardware scaling | Bloom | Shadow refresh | Behaviour |
|------|-----------------|-------|----------------|-----------|
| High | 1× (native) | ✓ | Every frame | Fixed full quality |
| Auto | 1× – 2.5× | ✓ until <26 fps | Every frame → once when degraded | Degrades under 36 fps, recovers above 56 fps |
| Low | 2× (half res) | ✗ | Once | Fixed reduced quality |

The auto-quality monitor samples FPS every second and adjusts in 0.5× increments. Below 26 fps it also disables bloom and freezes shadows.

### 7.2 Budget Controls

- Max 96 network arcs, 16 flow packets
- Max 8 MB asset size
- Procedural geometry: 48 components, 12k (low) / 32k (standard) triangles
- `prefers-reduced-motion` disables flow animations
- Flow toggle available in UI

### 7.3 Renderer Statistics

The `onStats` callback reports: backend, FPS, quality mode, scaling level, active flow count, link count, triangle count, material count, wheel count, and asset title. This is displayed in the lab's status bar.

---

## 8. Recommended Implementation Priorities

### Priority 1 — Replay-to-viewport coupling

**Gap:** During replay, the 3D viewport does not animate.
**Fix:** When replay is active, feed the replay frame's vehicle state to `renderer.motion()` instead of skipping it. The replay frames already contain `vehicle` state with speed, acceleration, steering, heading.

### Priority 2 — Orthographic camera

**Gap:** No orthographic projection option.
**Fix:** Add an `OrthographicCamera` alongside the existing `ArcRotateCamera`, toggled via the camera select. Switch the rendering pipeline's camera list when toggling.

### Priority 3 — Suspension visualization

**Gap:** No per-wheel suspension travel; body pitch/roll is rigid-body.
**Fix:** Add spring/damper geometry at each wheel station. Derive per-wheel compression from acceleration and steering state (not from a physics engine — the directive says to consume simulation state, not add new physics). This requires the motion state to expose per-wheel load or at minimum a richer state vector.

### Priority 4 — Interior view enhancement

**Gap:** Interior shell exists but no dedicated "interior" camera or strip-away mode.
**Fix:** Add an "Interior" camera preset that positions inside the cabin looking forward, and optionally a "Strip body" mode that hides paint/glass/roof while keeping interior visible at full alpha.

### Priority 5 — Powertrain detail

**Gap:** Powertrain is a single box per kind.
**Fix:** Subdivide the powertrain component into motor, battery pack, inverter (EV), or engine, transmission, exhaust (ICE). These could be individual exploded-view groups.

### Priority 6 — Richer procedural wheels in main renderer

**Gap:** The main renderer uses simple cylinder wheels while `vehicle-geometry.mjs` produces detailed spoked rims.
**Fix:** Use `createVehicleGeometry()` output for the main renderer's procedural vehicle instead of the simplified boxes and cylinders, bringing feature parity with the architecture viewport.

---

## 9. Conclusion

The ZARC Studio 3D visualization stack is architecturally sound and already meets the directive's most critical requirement: rendering consumes actual simulation state with no decorative motion. The procedural geometry kernel is sophisticated, the asset pipeline is secure and bounded, and the view/camera system covers the majority of directive requirements. The primary gaps are in replay-driven viewport animation, orthographic projection, suspension visualization, and interior/powertrain detail. These are addressable as incremental improvements to the existing architecture without structural changes.

---

## Addendum — view-mode and camera-preset count correction (2026-12-21)

Provenance: `DELEGATED_AGENT_DECISIONS_2026-12-21`. This section records a correction to the counts in the dated review above (2026-12-12), made under delegated decision **D-21**. Nothing here rewrites the original findings silently: the §1 summary, the §2.3 preset table and the §4.1 view-mode table are preserved exactly as written, and every correction is itemized below. The original record described the estate at its 2026-12-12 basis; the corrected counts below were re-measured at revision `3794a70285053a047d16c262e9cd7ed6a9f2b40d` (origin `main` == origin `pre-main` at measurement time) and state the estate at that revision only.

### What is stale in the original record

1. **§1, Executive Summary (line 11):** "five view modes, three camera presets" — the renderer now exposes **11 view modes** and the viewport camera catalog now holds **8 camera presets**.
2. **§2.3, Camera System (lines 48–53):** "**Three presets** exposed via `setCamera()`" with a three-row table — the `CAMERA_PRESETS` catalog now holds **8 presets**. The Engineering, Chase and Cockpit alpha/beta/radius/target values in the original table still match their current `CAMERA_PRESETS` entries exactly; the correction is the count, not those values. Five presets (`top`, `side`, `front`, `rear`, `low-front`) are present in the current catalog that the original table does not list.
3. **§4.1, View Modes (lines 127–135):** the five-row mode table (X-ray, Solid, Exploded, Isolated, Network) — the `VEHICLE_VIEWS` catalog now holds **11 entries**: the original five plus `photorealistic`, `wireframe`, `transparent`, `power`, `allocation` and `services`. The original five remain a subset of the current catalog.

### Corrected values, measured at `3794a70285053a047d16c262e9cd7ed6a9f2b40d`

- **11 views** — `lab/renderer.mjs:73`: `export const VEHICLE_VIEWS=Object.freeze(['xray','solid','photorealistic','wireframe','transparent','exploded','isolated','network','power','allocation','services']);`
- **8 camera presets** — `lab/viewport-cameras.mjs:14`, the frozen `CAMERA_PRESETS` object (`engineering`, `chase`, `top`, `side`, `front`, `rear`, `low-front`, `cockpit`), pinned by `tests/viewport-cameras.test.mjs:10`, which asserts `Object.keys(CAMERA_PRESETS).sort()` equals `['chase','cockpit','engineering','front','low-front','rear','side','top']`.
- **Reproduce:** `node --test tests/viewport-cameras.test.mjs` → `ℹ tests 7 / ℹ pass 7 / ℹ fail 0` at this revision; `node --test tests/stu-3d-002-views.test.mjs` → `ℹ tests 5 / ℹ pass 5 / ℹ fail 0` at this revision (requires `npm ci --ignore-scripts` for the admitted Babylon.js dependency).

### What did not change

This addendum corrects the two counts named by decision D-21 and nothing else. Every other statement of the 2026-12-12 record — the motion-derivation assessment (§5), the asset-pipeline description (§3), the gap-analysis rows (§6.1) and the recommended priorities (§8) — describes the 2026-12-12 basis and was not re-measured here; they stand or fall as dated review statements, not as current-state claims. No original conclusion was edited, weakened or deleted.

Reviewer / approver / review_date: NOT RUN — none was supplied. This record is agent-authored; it is not an independent human review and never becomes one by being committed or merged. This is a documentation correction record only; it makes no qualification, certification or conformance claim and no legal determination.
