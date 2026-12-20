# Interchange-format dispositions and open-format backlog state (S04-18 / §40)

- Date: 2026-12-21
- Provenance: DELEGATED_AGENT_EXECUTED_2026-12-21 (agent-authored measurement record; not an
  independent human review; no reviewer or approver is recorded here — none supplied for this
  record).
- Scope: inventory item S04-18 ("Import and export."), adjudicated in SDV completion campaign
  wave W-STUDIO-2A. The adjudication's remaining work: "complete the open-format
  import/export task backlog with tests (lab/w3-assets-pipeline.mjs, lab/gltf.mjs); decide
  section 40 interchange formats per format - FBX/STEP/IGES BLOCKED-EXTERNAL (S40-06/08/09),
  recorded per-format in the ledger."

## Measured task-backlog state (2026-12-21)

`requirements/tasks.json` holds 1207 tasks: 1111 IMPLEMENTED, 82 TESTED, 4 NOT_STARTED,
9 BLOCKED, 1 NOT_APPLICABLE, 0 IN_PROGRESS.

- The four `NOT_STARTED` tasks are HW-011 (firmware programming), DBG-005 (optional J-Link
  adapters), PER-001 (documented reference hardware) and PRO-035 (physical demonstration
  acceptance report). None is an open-format import/export task.
- All nine `BLOCKED` tasks are physical-hardware/HIL items (HW-026, SIM-037, TST-019, PRO-017,
  PRO-028..PRO-031, ACC-029). None is an open-format import/export task.
- Correction to two stale premises: the inventory evidence for S04-18 ("21 IN_PROGRESS,
  12 NOT_STARTED" in the import/export domain) is stale — no IN_PROGRESS tasks remain anywhere
  in the ledger. The adjudication's step "complete the open-format import/export task backlog"
  is measured as already satisfied at this revision.

## Shipped open-format import/export surface (tested)

- `lab/w3-assets-pipeline.mjs`: Wavefront OBJ (text), STL (binary + ASCII), PLY (ASCII + binary
  little-endian, meshes and point clouds), ASPRS LAS 1.4/1.5 point records, PCD 0.7, glTF/GLB
  export round-trips and bounded glTF animation inspection.
- `lab/gltf.mjs`: glTF 2.0 / GLB reader-writer.
- `lab/twin-imports.mjs`: KiCad netlist/board, vehicle parameters, twin components.
- Focused run at this revision:
  `node --test tests/w3-assets-pipeline.test.mjs tests/gltf.test.mjs tests/stu-3d-003-gltf-import.test.mjs`
  -> `ℹ tests 48`, `ℹ pass 48`, `ℹ fail 0`.

## Per-format section 40 dispositions

| Format | Inventory item | Status at this revision | Evidence |
|---|---|---|---|
| glTF | S40-01 | IMPLEMENTED | lab/gltf.mjs; tests/gltf.test.mjs, tests/stu-3d-003-gltf-import.test.mjs |
| GLB | S40-02 | IMPLEMENTED | lab/gltf.mjs round-trip; tests/w3-assets-pipeline.test.mjs |
| OBJ | S40-03 | IMPLEMENTED | lab/w3-assets-pipeline.mjs; tests/w3-assets-pipeline.test.mjs |
| STL | S40-04 | IMPLEMENTED | lab/w3-assets-pipeline.mjs; tests/w3-assets-pipeline.test.mjs |
| PLY | S40-05 | IMPLEMENTED | lab/w3-assets-pipeline.mjs; tests/w3-assets-pipeline.test.mjs |
| FBX | S40-06 | DEFERRED — BLOCKED-EXTERNAL | requires a proprietary Autodesk toolchain not present in this repository; refused, not faked (lab/w3-assets-pipeline.mjs:15-17) |
| USD | S40-07 | IMPLEMENTED (bounded, "where feasible") | lab/de-usda-reader.mjs (USDA text); `node --test tests/de-usda.test.mjs` -> `ℹ tests 4`, `ℹ pass 4`, `ℹ fail 0` |
| STEP | S40-08 | DEFERRED — BLOCKED-EXTERNAL | requires external CAD integration; refused, not faked (lab/w3-assets-pipeline.mjs:15-17) |
| IGES | S40-09 | DEFERRED — BLOCKED-EXTERNAL | requires external CAD integration; refused, not faked (lab/w3-assets-pipeline.mjs:15-17) |

Citation correction: the W-STUDIO-2A adjudication row for S04-18 names "S40-06/S40-08/S04-09"
as the BLOCKED-EXTERNAL trio. Measured against `requirements/mission-inventory.json`, S04-09 is
the measurement-separation item (IMPLEMENTED); the IGES item is S40-09. The correct trio is
S40-06 (FBX), S40-08 (STEP), S40-09 (IGES).

## Limits of this record

- The BLOCKED-EXTERNAL classification for FBX/STEP/IGES is inherited from the 2026-12-21
  adjudication and from the pipeline's own stated refusal; this record is not an owner scope
  decision and does not close S40-06/S40-08/S40-09.
- The remaining S40 DEFERRED/PARTIAL items (S40-10, S40-11, S40-13, S40-17, S40-19, S40-20,
  S40-21) are asset-tooling items outside the FBX/STEP/IGES interchange trio and are not
  dispositioned here.
