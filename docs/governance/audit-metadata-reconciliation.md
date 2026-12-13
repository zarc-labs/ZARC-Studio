# Independent audit metadata reconciliation

## STUDIO-REV-000001 — candidate applicability

The ledger previously bound Studio register blob `bf863a58a512183b5dc61a412a8c3f718602f4e0`. The replacement is the exact current blob `748e3af9a41ffd685b510675873fa0397498e9ff`, reviewed at Studio commit `8031b8a3630399337e0d70d5385ca81a77ffcf16`. The upstream snapshot blob `a10f1338b8194e9c49cf14cbe4db2e448240f6a5` and source commit `9800eea6666e158f48b291eda43d99078f0bb36e` are unchanged.

All 71 local requirement IDs were compared, including their statements, acceptance criteria, verification IDs, methods and domains. There are 17 changed records, 12 of which are linked by the ledger. All differences are evidence/status changes to DRAFT / NOT RUN, not changes to the engineering obligations. Every existing linked ID remains valid; all 426 upstream requirement and clause identities are represented once, with 47 partial candidate dispositions and 379 pending dispositions. No rationale, allocation, owner decision, evidence status or normative requirement is promoted.

Changed records: STU-3D-003, STU-ARC-001, STU-ARC-002, STU-ARC-003, STU-ARC-004, STU-ARC-005, STU-ARC-006, STU-SIG-001, STU-SIG-002, STU-SIG-003, STU-SIG-006, STU-SIG-007, STU-EXT-001, STU-SIM-002, STU-SIM-004, STU-SDV-001, STU-SAFE-002.

The existing exact-byte validator remains unchanged. The new tracked-file test exercises the actual bundled artifacts, not just synthetic fixtures. Future changes to the register must reconcile the candidate allocations before updating the ledger identity. The pending dispositions require accountable semantic review; this correction is not approval or a conformance claim.

## STUDIO-REV-000002 — foundation snapshot

The root manifest originated at commit [a37c20c57446fa177de152713be2302915f6259a](https://github.com/zarc-labs/ZARC-Studio/commit/a37c20c57446fa177de152713be2302915f6259a), whose tree contains all 34 listed paths. The original manifest blob is `0ae569f61e466af0dc06d3c2501b91705438c5b3`. Three retired frontend paths are absent from the current tree, as expected after migration. Keep the original file hashes and version for historical provenance, explicitly label their scope, and do not treat them as current-release integrity or acceptance evidence. The historical file bytes are available at the original commit. Individual SHA-256 digests have not been independently reverified in this review.

Current Studio product authority remains in `requirements/authority.json`; current native package inventories are generated separately by `tools/package-native.py`. No release, signature or approval is issued by this change.
