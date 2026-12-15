# Agent 04 offline safety project candidate

This increment implements a bounded, versioned safety configuration data model and read-only local reporting interface (SAF-001), with preliminary item, hazard and goal records (SAF-002/003/004/006/009/020/026 candidates only).

Run:
- node --test tests/safety-project.test.mjs
- node tools/safety-project.mjs examples/safety-project.json
- node tools/safety-project.mjs examples/safety-project.json examples/lab-project.json

The example uses a synthetic digest deliberately unrelated to the vehicle example. A mismatch returns exit code 2; malformed input returns 1. Digest equality is identity comparison only, not provenance or approval. For a real local project, independently calculate the SHA-256 of the precise authorized project bytes and supply it when creating the safety configuration.

The environment-neutral module exports create/validate/parse/serialize, revision-checked append operations, and deterministic gap reporting. Strict fields prevent accidental admission of approval or qualification fields. Item, hazard and goal references are checked locally; requirement, architecture and evidence links remain declarations. A caller may document a proposed S/E/C assessment and classification; no lookup table or automatic ASIL determination is implemented. No physical commands, external data transfer, credentials or signing.

Architecture decision: standalone offline JSON sidecar linked by explicit project digest, rather than altering the existing vehicle project schema or controlled normative records. It can later be integrated with authenticated workspace services. The in-memory revision check is not durable multi-user locking, history, review authorization or a signature. SAF-001 is internally TESTED for the configuration model and local reporting interface only; see [executed test evidence](../evidence/tasks/saf-001.txt). SAF-002/003/006 are internally TESTED for the offline record lifecycle described below. Official requirement and feature verdicts remain unchanged.

No safety qualification, ISO 26262 compliance, tool confidence classification or independent approval is claimed. HARA methodology, authorized review, full safety requirement lifecycle, FMEA/FMEDA/FTA, SOTIF, UI and managed storage remain open.

## Revision-checked record lifecycle (SAF-002/003/006)

The model now accepts a bounded, atomic set of add/replace/remove operations. It rejects stale revisions, duplicate edit targets, unknown fields, missing IDs and dangling references; it never renames stable IDs or admits a partial edit. Related removals may be submitted in one transaction. Each successful transaction advances one revision. This remains an in-memory comparison, not a durable lock or authorized review.

`node tools/safety-project.mjs edit examples/safety-project.json examples/safety-edits.json` emits the new configuration on stdout without writing inputs. Inspect it before saving a separate local copy. Proposed S/E/C values and external evidence links are still declarations, not safety acceptance. Internal model/CLI verification: Foundation CI executed 408 tests with 383 passes, zero failures and 25 skips. See [SAF-002](../evidence/tasks/saf-002.txt), [SAF-003](../evidence/tasks/saf-003.txt) and [SAF-006](../evidence/tasks/saf-006.txt). These statuses are scoped to offline records; review and product acceptance remain open.

## Offline HARA review and requirements trace inspection

`node tools/safety-project.mjs hara examples/safety-project.json [requirements-draft.json]` produces a deterministic review queue. It lists items without hazard identification, incomplete advisory assessments, missing proposed classifications, hazards without goals and goals missing requirement, architecture or evidence links. An optional caller-supplied project requirements draft is validated using the existing draft model; reference presence and declared allocations are shown, never authenticated or verified. The report remains a candidate engineering aid even when no gaps are listed. No automatic ASIL assignment, methodology validation, product approval, or standards conformity is implied.

This increment contributes to SAF-004/005/009/010/026. Full review authority, controlled methodology, safety requirements authoring and allocation lifecycle remain separate tasks. SAF-026 is internally TESTED for bounded offline report generation; [recorded run](../evidence/tasks/saf-026.txt). SAF-004/005/009/010 remain IN_PROGRESS. No controlled requirement verdict changes.

Initial [Foundation execution](../evidence/agent04-hara-initial-ci.txt) passed. Output expansion is budgeted incrementally so repeated declarations cannot create an unbounded report; a separate exact-head regression checks this guard.

## Offline safety change-impact candidate (SAF-021)

`node tools/safety-project.mjs impact before.json after.json` compares two validated local safety configurations of the same project with increasing revision. It lists added, removed and modified item, hazard and goal declarations, follows both snapshots' item-to-hazard-to-goal links and retains old and new declared requirement, architecture and evidence references. A changed project digest, scope or title conservatively queues all supplied records. It is read-only and deterministic. It does not authenticate either revision, infer a safety verdict, verify external evidence or establish compliance. The output is a candidate review input; independent review and acceptance remain NOT RUN. No task or controlled requirement status is promoted by this implementation.
