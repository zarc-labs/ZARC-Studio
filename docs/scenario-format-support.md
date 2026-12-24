# OpenDRIVE and OpenSCENARIO import support

Modules: `lab/scenario-opendrive.mjs`, `lab/scenario-openscenario.mjs`, on the shared
reader `lab/scenario-xml.mjs`.
Coverage: `tests/scenario-formats.test.mjs` (21 cases) added at this revision.
Fixtures under test: `tests/fixtures/w2/urban-intersection.xodr`,
`tests/fixtures/w2/mini-story.xosc`.

Both importers are **bounded subset importers**, not conformance implementations.
The modules declare this themselves via `OPENDRIVE_COMPATIBILITY.classification` and
`OPENSCENARIO_COMPATIBILITY.classification`, both `PARTIAL_SUBSET_IMPORT`, each with a
`notClaimed` field. Neither module is reachable from the Studio application; see
[protocol reachability](protocol-reachability.md). Passing `node --test
tests/scenario-formats.test.mjs` is unit evidence for these parsers only. It is not
OpenDRIVE or OpenSCENARIO compliance, not evidence against a surveyed or
vendor-authored road network, and not product acceptance.

## What coverage existed before

`evidence/tasks/std-026.txt` and `evidence/tasks/std-027.txt` recorded that the
parsers were "Covered by tests/agent06-xml-metadata.test.mjs fixtures including
tests/fixtures/w2/urban-intersection.xodr". That is not accurate:
`tests/agent06-xml-metadata.test.mjs` contains no reference to `.xodr`, `.xosc`,
`readFile` or that fixture directory, and it never imports either parser. It tests
`tools/standards-xml.py` header metadata. Before this revision no test imported
`parseOpenDrive` or `parseOpenScenario`. The correction notices
`evidence/tasks/std-026-correction.txt` and `std-027-correction.txt` record this; the
original records were not edited.

## OpenDRIVE subset

Accepted and verified against the fixture:

- Root must be `<OpenDRIVE>`; the version is read from `@version` or `@revMajor`, and
  reported as `unspecified (no version attribute in file)` when absent — never assumed.
- `<road>` with `@id` and `@length` in 1–5000 m.
- `<planView>` geometry of type `line` and `arc` only, resampled to `[s, x, y]` points
  (arc sampling `ceil(length/2)+1`, clamped to 2–64), rounded to 1e-6 and bounded by
  `SCENARIO_LIMITS.geometryPoints` (256).
- `<laneRecord>` with `@id` → direction (`positive`/`negative`/`none`), `@type` retained
  as `laneSourceTypes`, constant width from `<width @a>` evaluated at `s=0`, clamped to
  2–6 m.
- `<speed><elem @value @unit>` with unit `m/s` or `km/h`; km/h is converted to m/s and
  capped at 83.4 m/s. Any other unit is recorded as `speed-unit:<unit>` and **not**
  converted into a limit.
- `<signals><signal>` positions only, emitted as `type:"unspecified"`, `schedule:null`.
  Signal state timing is not part of OpenDRIVE and is never fabricated.

Rejection behaviour (each is asserted in the test suite): a wrong root element throws
`Not an OpenDRIVE file: root element is <X>`; a document with no root throws
`XML document has no root element`; per-road problems are recorded in
`compatibility.rejectedRoads` with one of `missing or out-of-range id/length (1–5000 m)`,
`no planView geometry`, `unsupported geometry subset`, `no lane records`,
`centerline collapsed to fewer than 2 points`, `centerline shorter than declared length
(…)`, `geometry chain is not contiguous`. If no road survives, the import throws
`OpenDRIVE import yielded no usable road: <id> (<reason>); …` rather than returning an
empty world. Unknown elements are collected into `compatibility.ignoredElements` and the
road is kept; `line`/`arc`-external geometry types cause that road to be rejected and
recorded as `geometry-type:<type>`.

## OpenSCENARIO subset

Accepted and verified against the fixture:

- Root must be `<OpenSCENARIO>` with a numeric `@revMajor`; `revMajor >= 2` is rejected
  with the recorded rationale in `OPENSCENARIO_DECISION.version2`, not half-parsed.
- `<Entities><ScenarioObject @name>` declarations. Actor `kind` (vehicle/pedestrian/
  cyclist) is inferred from the entity name and that inference is written into
  `compatibility.assumptions`, because OpenSCENARIO 1.x `ScenarioObject` carries no kind.
- `<Init><Private>` spawns: `entityRef` (attribute **or** child element), `worldPosition`
  x/y, and `<property name="Speed" @value>` accepted only for 0–33 m/s.
- `<Story><Event><Then><Private><trajectory><Waypoint @timegap @position_x @position_y>`
  → absolute `tMs` by accumulating `timegap`.
- Start conditions: `<ByObjectCondition>` rules `standstill`/`moving`/`lessThan`/
  `greaterThan`/`equal` on property `Speed`, and `<ByEntityCondition><Standstill
  property="speed">`. These become **observational** triggers with empty action lists —
  no actuation is implied, and that is recorded as an assumption.
- `durationMs` is the longest trajectory plus a 1 s tail, clamped to 100–60000 ms.
- The produced document is returned through `validateScenarioDocument`, so it is schema
  normalised (defaults such as `dimensions`, `updateEveryMs`, `trigger.condition` are
  filled by the validator, not by the importer).

Rejection behaviour: `Not an OpenSCENARIO file: root element is <X>`;
`OpenSCENARIO file declares no revMajor; version cannot be determined`; the 2.x
rationale including the offending `revMajor=<n>`; `OpenSCENARIO import yielded no
actors`. Malformed input inside an otherwise valid file is recorded, not guessed:
`malformed-trajectory`, `trajectory-first-waypoint-within-one-step`,
`Private-without-entityRef`, `unsupported-condition-rule:<rule>`,
`unsupported-entity-condition`, `unknown-condition`. Out-of-subset content such as the
fixture's `CatalogReference` and `ShortOrLongAction` appears in `ignoredElements`.

## Defects found while adding coverage

1. **Fixed** — `lab/scenario-opendrive.mjs` `sampleGeometry()` called
   `unsupportedEncountered.push(…)` on a `Set` for the two degenerate-geometry paths
   (zero/negative line length, arc without curvature). Both raised
   `TypeError: compat.unsupportedEncountered.push is not a function` instead of the
   documented record-and-reject behaviour, so a file with such geometry crashed the
   importer rather than being reported. `.add()` is used now; the two paths are
   regression-tested. Verified by re-applying the old line in a scratch copy: it raises
   `TypeError`, the committed module raises a descriptive `Error`.
2. **Fixed (issue #903)** — `parseOpenScenario(text,{sourceName})` used to interpolate
   `sourceName` straight into `document.id`, but the scenario schema only allows
   `[a-z][a-z0-9-]`. A `sourceName` containing a dot (e.g. `mini-story.xosc`) therefore
   made the parser throw `scenario.id: must match …`, even though the ASAM 1.x FileHeader
   `sourceName` attribute is free-form. The id is now derived *from* the file name instead
   of embedding it: the directory part and one trailing extension are dropped and the
   residue reduced to `[a-z0-9-]`, which is exactly what the shipped CLI call site
   (`tools/scenario-tool.mjs`) already computed, so API and CLI mint the same id for one
   file and an extension-free `sourceName` keeps the id it always had. Empty, non-string,
   over-long (240 characters) and control-character-bearing values are still refused up
   front. The original `sourceName` is preserved verbatim in the document's display name
   (bounded to the schema's 120-character limit). Two consequences worth stating: the
   filename→id map is many-to-one, so same-basename files in different directories share
   an id deterministically, and identifiers of previously exported scenarios are unchanged
   only for extension-free input — a dotted value that previously failed to import now
   yields the stem id rather than an error. `document.id` is identity and provenance only;
   nothing resolves a path from it, so this is not a traversal surface.
3. **Not present** — there is no `.xodr`/`.xosc` file input in the product surface. The
   importers are reached from `tools/scenario-tool.mjs` only.

## Not supported

Junctions, road linking, elevation/profile, other geometry types, lane-border and
polynomial-width variation along s, OpenSCENARIO 2.x, catalogs, `ManeuverGroup`/
`StandardManeuver` actions, `EnvironmentActions`, controller paths, S/T/L offsets,
conditions beyond the bounded speed rules, and any actuation. Each is listed in the
module's own `unsupported` array, which the tests assert against.
