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

## WP02 continuation — source-backed closure increment

Reviewed Studio main `d604c23f8b8aca7aaab98fbdc3bfa8a3be5d4955` and upstream main identity `98348fd1877f911cd9778c0ddcefbe65b0304a84`. This increment extends the existing architecture, not a new frontend or provider.

- The Architecture workspace exposes a directed component relationship graph with containment, allocation, dependency, power and network edges, paginated in bounded neighborhoods. Selection is shared with the existing explorer and inspector. Imported identities remain independent of synthetic physical geometry.
- Restricted classic CAN little-endian DBC import reuses the repository's existing parser. The operator supplies stable dataset ID and revision. Declared participants, messages, fields, units and receiver references are retained; participants are not asserted to be actual physical ECUs and no runtime value is invented. The same limited DBC profile and unsupported-record refusals apply.
- Semantic revision comparison ignores object and trace-reference ordering. Portable dataset byte admission applies to generated models as well as file input. Search also covers provenance, properties and trace references.
- Detached signature admission reuses `requirements/artifact-signature.mjs`: exact original UTF-8 bytes, DER SPKI RSA key, detached binary RSA-PSS/SHA-256 signature, independently supplied 64-hex-character key fingerprint, 5,000,000-byte signed input cap. Invalid signatures and mismatched pins are refused. The local verification report records hashes and operator pin; an imported document never gains independent source authority. Preserve the original signed file; a normalized export is not the signed byte stream.
- Native measurement hierarchy extends the completed host-admitted measurement flow for P01, native core queue measurements and the two Renode measurement modes. It preserves provider/session/provenance, separate clock domains, source identities, all retained signal samples at the selected exact timestamp and diagnostic events. Missing samples remain unavailable. No cross-clock conversion or physical allocation is inferred. Report-only profiles remain in the existing structured report view, not fictional measurements.
- Four new hierarchy tests and one additional native hierarchy test were executed together with the existing nine test bodies (14 passed in the isolated JavaScript harness). The browser controls, signature workflow and additional provider modes require full integration execution; no native campaign was run. Git DNS remains blocked locally. No acceptance or normative status is promoted.

### Remaining external and qualification limits
Authentic manufacturer CAD/EDA/PCB and embedded resource inventories, trusted signer identity and authority records, actual scheduler observations, device-level memory/CPU/thermal measurements and real-hardware execution evidence remain externally dependent. The importer currently supports portable JSON and the existing restricted DBC profile, not general CAD/EDA exchange. Reference dataset scope remains session-based unless the user supplies a portable dataset ID; no global asset registry is asserted. Full browser, GPU, native package, repository tests, and controlled acceptance remain NOT RUN in this session.

Reconciled the continuation with concurrent Studio main `1831546a987fb52e44db0adc7fa2072908a7d26f`, preserving accessibility focus restoration, report charts, measurement optimizations and asset inspection. No requirement or performance target was relaxed.

## WP02 continuation — portable asset registry and CAD/EDA admission

Implemented against Studio main `7f78a55a8af2b6e8e24fa58cc8ce93a5d09f241c`.

- The new `lab/twin-imports.mjs` extends the existing bounded glTF/GLB parser, retaining mesh inventory, coordinates in metres, material names, explicit anchors, source revision and SHA-256. Geometry is user-supplied and not asserted to represent the active vehicle. Existing asset rendering remains a separate workspace workflow.
- Restricted KiCad exported S-expression netlists D/E (1 MiB) retain component reference, value, footprint, datasheet, pins, declared pin function and net endpoints. Unsupported root/endpoint records, dangling references and duplicate pins are refused. Metadata outside the projection is not a complete schematic.
- Restricted date-versioned KiCad PCB board files (1 MiB) retain layers, optional stackup material/thickness/dielectric values, footprint placement, footprint-local pad geometry, named nets, straight tracks and vias. Net membership is declared source data, not verified physical connectivity. Other records such as arcs, zones, fill, graphics and DRC are not reconstructed; the board reports omitted top-level record count. Board syntax reference: https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/ and https://dev-docs.kicad.org/en/file-formats/sexpr-intro/.
- The hierarchy has additive node kinds for geometry, mesh inventory, anchors, electrical nets, pins, pads, trace segments and vias, and a connected-to relationship. Older validators of `studio.digital-twin/1` may refuse the new kinds; no silent downgrade or loss is performed.
- `studio.twin-asset-registry/1` is a portable, explicit operator-maintained cross-revision identity registry. Stable UUIDs associate dataset/revision/node coordinates and component kind with a stated basis. No name/position/ordinal matching, automatic equivalence or implicit cross-revision mapping. Export and reopen the saved registry in another session; registry contents do not grant source authority. The registry is independent of the current project, capped at 2 MiB and 10,000 bindings. Unexported registry changes participate in the existing unload guard. It is not a centrally administered enterprise registry.
- The imported geometry and board source files are SHA-256 hashed before projection. Original bytes must be retained for later signature review. Restored scratch data cannot reassert a current-session signature verification.
- Regression tests: 19 hierarchy/import/registry test bodies passed against connector-fetched branch source in an isolated V8 harness with browser primitive shims and minimal DOM. The separate cryptographic regression is committed for the normal Node suite; an independently executed Node Web Crypto check using exact copied verification/digest functions confirmed valid signature, digest equality and mutated-byte refusal. Full repository checkout still fails DNS and no full application or physical hardware campaign was run.

### Limits after this increment

CAD/EDA inventory admission now exists for the declared limited profiles; this is not arbitrary CAD/EDA interoperability or full board rendering. Actual manufacturer source packages, trusted supplier identity administration, current RTOS/peripheral inventories, physical timing/CPU/memory telemetry, full browser/GPU/native qualification and controlled acceptance remain outstanding. Asset registry persistence is operator-mediated via a portable file, not central identity management or automatic asset reconciliation. No fabricated real-world data, acceptance or performance relaxation.

Reconciled with concurrent Studio main `1e0fce59a59e866c1a0b2f2f45737f8de922ac0a`; existing WP02 controller and model were unchanged on that baseline. Preserved parallel architecture and desktop changes.

## WP02 continuation — imported geometry visualization

Implemented against Studio main `3709997abba62f1cd9986ea3914bbec6d637d10f`.

- The existing engineering assembly viewport now accepts a bounded imported geometry projection. Supported PCB copper tracks, three-point circular routing arcs, vias, front-side pad geometry and footprint placement markers map to exact hierarchy IDs. Selecting the hierarchy highlights the corresponding geometry; picking geometry selects its imported component. Isolation and schematic layer separation are available. Uniform horizontal display scale preserves relative imported coordinates; layer heights and footprint markers are illustrative, not physical stackup or package CAD. Back-side pad transforms, board outline, filled copper, drilled hole subtraction, package body reconstruction and unsupported pad profiles remain unqualified or omitted. The projection is bounded to 6,000 primitives; the hierarchy remains available if that limit is exceeded.
- Locally admitted glTF/GLB geometry uses the actual admitted triangle positions, normals and indices with uniform display normalization and schematic materials. The mesh index matches the imported hierarchy ID; no automatic physical asset association is inferred. The original source must be reopened after a session restore to reconstruct mesh triangles, as portable hierarchy JSON stores inventory rather than the original binary geometry. The existing vehicle asset workflow remains available for full admitted material rendering.
- The KiCad board parser retains explicit three-point circular arcs and refuses degenerate arcs; the viewport approximates each supported arc with bounded straight segments. No fabricated routes, net voltages or physical connectivity claims.
- Ten targeted import/registry/geometry test bodies passed in an isolated V8 harness using actual connector-fetched module source and minimal browser-primitive shims. The three new geometry cases cover identity, finite display dimensions, curved track projection and actual glTF triangle mapping. The real Web Crypto test was not rerun here. Full browser/Babylon/GPU, native desktop and controlled acceptance remain NOT RUN.

Remaining gaps include complete board geometry and material rendering, filled copper and additional source profiles, centrally governed identity and trust infrastructure, actual manufacturer/RTOS source data and real hardware qualification. No requirement or performance target was weakened.

## WP02 continuation — source board surfaces and imported material factors

Baseline: Studio main `0de2aa2a6d1d18ad9e51ceaf3bc606ba8a68213a`.

- The restricted KiCad importer now admits a single simple closed Edge.Cuts contour (rectangle, polygon, or exactly connected straight line chain), and source-stored simple copper fill polygons. Both have dedicated hierarchy identities, source provenance and bounded portable coordinates. Copper fill links retain declared net membership. No fill is generated from a zone definition. Multiple outlines, holes/bridged contours, degenerate geometry and unsupported polygons are omitted and counted, not silently converted to solid material. KiCad format basis: https://dev-docs.kicad.org/en/file-formats/sexpr-intro/ and https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/.
- The existing assembly viewport triangulates accepted simple concave or convex polygons, preserves uniform horizontal scale, assigns pick IDs, and renders double-sided outline/fill surfaces. Vertical separation is schematic, not reconstructed stackup. No DRC, hole subtraction, outline extrusion, arbitrary zone geometry or physical continuity claim.
- Imported glTF mesh projections preserve declared base color, metallic and roughness factors, alpha mode/cutoff and double-sided material settings. Texture maps and extensions remain outside this hierarchy viewport; use the existing full asset workflow for its supported material profile. Material resources associated with a replaced imported geometry are disposed.
- Five added regression cases cover closed outline/fill rendering data, concave triangulation area, unsupported holes and multiple contours, unordered line-chain closure and material factors. Fifteen targeted test bodies passed against actual connector-fetched branch source in an isolated V8 harness with browser primitive shims. The real Web Crypto case was not rerun here. No actual Babylon browser/GPU or native hardware execution was performed.

Remaining: full board solid reconstruction including holes and flipped pads, detailed package CAD, arbitrary filled copper profiles, texture-map parity in the hierarchy viewport, enterprise registry and independently governed trust, actual manufacturer/RTOS inputs, and full controlled verification. Implementation of a restricted profile is not full normative closure.

## WP02 continuation — shared project asset registry

Baseline: Studio main `b76b6944535078932f958bb9211dc5e431e9a2dd`.

- The portable asset registry supports deterministic additive merging. An identical association is retained; a conflicting UUID, component kind or stated association basis is refused. No silent overwrite, deletion or inferred matching.
- The existing optional authenticated collaboration service now supports an administrator-authorized, current-project-revision-pinned `asset-registry-merge` event on an anchored version-2 ledger. The existing per-project queue, expected activity sequence, operation identity, membership checks, durable metadata save, replay, backup and recovery mechanisms are reused. The registry remains scoped to the authorized project and is reconstructed from its event history. Ordinary project members can inspect/export authorized associations but cannot merge them.
- The collaboration workbench exposes explicit local file preview, queued submission and portable export. The Studio explorer can explicitly merge the exported registry into its local registry. No implicit upload, automatic transmission or runtime authority was introduced. A batch is limited to 128 bindings and 128,000 UTF-8 bytes; the existing registry and ledger bounds still apply.
- Three targeted tests passed using actual connector-fetched registry, collaboration ledger and service source in an isolated V8 harness with synthetic in-memory store fixtures: immutable additive merge and conflict refusal; anchored revision and role checks, idempotency and replay; competing operations, project isolation, revocation and service recreation. Actual HTTPS/browser transport and filesystem-backed tests remain NOT RUN here. The existing collaboration ledger gains an additive event type; older readers cannot replay a ledger containing it and must be upgraded before use.

This is a shared project-scoped registry implementation, not a deployed enterprise asset-management service or independent certification of source identity. Production operator provisioning, independent supplier trust, registry correction governance, full persistence/transport qualification, manufacturer and RTOS source evidence, and complete CAD/EDA/graphics acceptance remain outstanding.
