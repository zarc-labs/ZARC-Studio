# WP02 — Engineering digital twin hierarchy (candidate)

## Source baseline and scope
Initial Studio main: 4e60b4aa5b1cf2167f9ca3dc165407372a24ab91. Upstream ZARC main reviewed: 6a3c4edb05da824aa19f4d3d5b4a5bf24063c0d1. Studio requirements v0.6.0-draft and upstream 5.0.0 are not promoted or approved by this work. No upstream code or controlled requirement status is changed.

The hierarchy is an extension of the existing Studio project, Babylon scene, architecture graph, trace workbench and admitted P01 measurement flow, not a legacy frontend adapter. No new package is required.

## Demonstration
Open a reference vehicle, choose an ECU in the vehicle explorer, then navigate the engineering hierarchy through vehicle, domain, subsystem, zone, ECU, assembly, PCB, processor, OS, process, thread and task. Select the illustrative task and inspect its identity, parent, source and unavailable runtime state. Expand software component, service, interface and signal descendants. The separately declared service branch reflects the project configuration rather than asserting that a synthetic task executes that service.

Select a PCB or processor and open the reference assembly. Inspect the schematic layers, leads, core, memory, peripheral and passive elements; select their meshes and observe the inspector. Use explode/isolate and return to the vehicle. Geometry dimensions are illustrative, not manufacturer CAD. The host ECU is synchronized to the existing vehicle/architecture selection; not every software node has a 3D mesh.

Search by name, kind or ID; select up to 20 items for comparison. Impact follows containment and reverse dependency/allocation edges, not a certified safety analysis. Export the portable JSON, reimport it as user-supplied data, and compare another revision of the same dataset.

## Portable data contract
`studio.digital-twin/1` is validated by lab/digital-twin.mjs. Dataset identity and revision, node identities and parent types, node classifications, properties, relationships and trace references are checked. Single root, no duplicate IDs, no dangling internal references. Limits: 8 MiB input, 20,000 nodes, 60,000 relationships. Search is paginated. Stable IDs are scoped to a dataset; the generated reference dataset scope follows the project session, not a persistent external asset registry. External trace references are resolved against the matching controlled Studio register when followed; missing or mismatched references are not accepted as verification evidence.

Imported JSON is always user-supplied, even if it is an exported reference. Classification asserted by an importer is not authentication. Declared configuration and synthetic reference are explicitly separated; unavailable values are not invented. Authenticated actual engineering data requires an independent trust/admission mechanism and is unavailable. Revision comparison is structural; property ordering can affect a comparison. No CAD/EDA format interoperability is claimed.

## Runtime
The native observation projection reads completed admitted P01 measurements using the existing measurement validator. It preserves execution identity, source provenance, role, signal, logical-grant timestamp and quality. Missing values are null/unavailable. No interpolation or invented OS/process/thread/task telemetry. Native observation roles are not silently equated with synthetic ECU identities. Host admission is not independent cryptographic source authentication. No fresh native execution was performed for this change.

## Candidate traceability
| Area | Source and candidate evidence | Related controlled IDs (not closure) |
| --- | --- | --- |
| Identity, hierarchy, import/export, revision and provenance | lab/digital-twin.mjs; tests/digital-twin.test.mjs | ZARC-ENG-001, ZARC-INT-002, ZARC-SYS-011 |
| Assembly, selection, search, isolate/explode | lab/electronic-assembly.mjs, lab/renderer.mjs, studio/digital-twin.mjs; tests/digital-twin.test.mjs | STU-3D-001/002/003/005/006/007 |
| Allocation, connections, comparison and impact | lab/digital-twin.mjs, studio/app.mjs | STU-ARC-002/004/006, ZARC-PL-003/004 |
| Requirement and verification references | studio/digital-twin.mjs, existing trace workbench | ZARC-VER-001, ZARC-VER-008 |
| Admitted native observation projection | lab/native-twin-observations.mjs, studio/runtime.mjs; tests/native-twin-observations.test.mjs | Candidate integration, no new verification verdict |

## Verification
Seven hierarchy/geometry/controller test bodies and two native observation test bodies passed in an isolated JavaScript execution environment with a small assertion harness and minimal DOM fixture. Tests covered a 15,000-added-node dataset, invalid references, duplicates, schema/import, revision comparison, identity stability, geometry mapping and selection. Native observations were tested using a synthetic P01 report fixture through the actual measurement validator; this is not evidence of fresh native execution. Full npm suite, real browser/Babylon/GPU, packaging and controlled acceptance remain NOT RUN here: local full checkout is DNS-blocked. The architecture inventory was updated from the reviewed graph and import edges; full repository validator execution is outstanding.

## Remaining data dependencies and validation
Real ECU schematics, PCB layout/stackup/netlists, processor/SoC inventories, memory maps, linker/ELF data, peripheral assignments, RTOS/process/thread/task inventories, scheduling/trace events, power/net connectivity, actual CAD assets and authenticated source records must be supplied by legitimate engineering sources. They are not fabricated. Format-specific importers, durable asset identity registry, independently authenticated evidence, richer graph visualization, real browser integration verification and full qualification remain open. No safety, conformity or product acceptance is claimed.

## Concurrent integration
Reapplied the WP02 changes onto Studio main 6a4a5c6245a366e11394511f87045fffec0a3c47, preserving concurrent visualization, runtime resource reporting, workspace and localization changes. Added the four new ES modules to the native host static asset allowlist. The earlier targeted test results apply to the WP02 module content; full integrated browser and repository verification remains outstanding. New WP02 controls are currently English; whole-product localization is separately scoped.
