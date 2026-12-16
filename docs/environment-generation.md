# Environment generation and environmental conditions (W2-ENVIRONMENT)

Modules: `lab/environment-generator.mjs`, `lab/environment-conditions.mjs`,
`lab/environment-serialization.mjs`, `lab/environment-validation.mjs`,
`lab/environment-random.mjs`, `lab/environment-surfaces.mjs`. CLI:
`tools/environment-campaign.mjs`. Tests: `tests/w2-environment-*.test.mjs`.

All products are simulated, deterministic, uncalibrated educational fixtures
(mission §12/§13). No photorealism claim, no real-world data acquisition, no
measurement, and nothing here is a qualification. Rendering consumption is
owned by the renderer workstream; physics/sensor consumption by the physics
and sensor workstreams. This wave exposes data and contracts only.

## Integration contracts

### Renderer

- `terrainMeshData(terrain)` and `roadMeshData(road, terrain)` return plain
  `{positions, normals, indices}` arrays in Babylon.js `VertexData` layout
  (left-handed, y-up, metres). Apply via `VertexData.applyToMesh`; these
  modules never import Babylon.
- Lane centrelines: `roadLaneGeometry(roadEntry)` (precomputed per road in
  the environment document's `lanes` field). Markings are declarative
  (`road.markings`: edge/center lines, lane dividers, crosswalk waypoint
  indices).
- Signs/signals/buildings/vegetation/furniture/obstacles are positional
  records with bounded vocabularies (`SIGN_TYPES`, `SIGNAL_KINDS`,
  `BUILDING_USES`, `VEGETATION_KINDS`, `FURNITURE_KINDS`, `OBSTACLE_KINDS`).
- `seasonalAppearance(season)` gives declarative tint/coverage hints.

### Physics and sensors

- `simulationConditionContract(conditions)` →
  `zarc-studio.simulation-conditions/1`: `friction.effectiveMu` + band,
  `maximumBrakingDecelerationMps2` (mu·g), `visibilityM`, sensor ranges
  (`cameraRangeM`, `lidarRangeM`, `radarRangeM`), `lightingIntensity`,
  `headlightsOn`, wind/precipitation/temperature. Accepts a condition state
  or an already-derived contract.
- `physicsFrictionInput(contract)` and `sensorAtmosphereInput(contract)` are
  thin adapters exposing only the fields each workstream owns.
- Terrain interaction: `sampleElevationM(terrain, xM, zM)` (bilinear) and
  `terrainGradePercent(...)`; road surfaces carry `muBand` via
  `surfaceProperties.roadSurfaces` (STU-SIM-006 bands plus documented
  uncalibrated `gravel`/`dirt` extensions in `lab/environment-surfaces.mjs`).

### Scenario

- `createConditionsScheduler({seed, season, latDeg, dayOfYear, wrap, script})`
  is the deterministic time-of-day/weather scheduler: keyframes interpolate
  continuous quantities and forward-hold discrete state; `conditionsAt(tH)`
  yields a full condition state at any hour.
- `generateEnvironment({kind, seed, ...})` produces byte-reproducible
  environments for all 18 admitted kinds (urban, residential, rural,
  motorway, test-track, parking, tunnel, bridge, intersection, roundabout,
  industrial, factory, laboratory, garage, charging-station, mountain,
  off-road, custom), including terrain from procedural noise or imported
  heightmaps, geographic anchoring (`createGeoAnchor`/`geoToLocal`/
  `localToGeo`, equirectangular local approximation) and bounded large-world
  tiles (`createWorldCoordinates`).

### Persistence

- `serializeEnvironmentScene({environment, conditions, scheduler})` →
  canonical bounded JSON (`zarc-studio.environment-scene/1`, 4 MB cap, strict
  field set, following `lab/project.mjs` conventions).
- `parseEnvironmentScene(text)` re-admits; `verifyEnvironmentScene(text)`
  re-verifies canonical byte equality (save/reopen/re-verify).

### Headless validation

- `tools/environment-campaign.mjs [--out path]` generates the reference
  urban environment plus a 24 h dynamic-weather script, runs a 240-tick
  deterministic campaign consuming the contracts, and writes a JSON artifact
  (committed example: `evidence/environment-campaign-20261216.json`).
- `runConditionCampaign(...)` (`lab/environment-validation.mjs`) is the
  reusable tick consumer; `campaignDigest` gives a stable content hash.

## Honesty notes

- Friction/visibility use the STU-SIM-006 surface-weather band model plus
  documented heuristic extensions; educational fixtures, never calibrated
  tyre models.
- The solar model is a simplified declination/hour-angle fixture, not an
  ephemeris.
- Geographic mapping is an equirectangular local approximation, not a
  geodetic datum; the ≤50 km half-extent cap bounds float32 coordinate
  precision.
- The validation campaign's ego consumer is a minimal longitudinal fixture
  demonstrating contract consumption; it is not a vehicle dynamics model.