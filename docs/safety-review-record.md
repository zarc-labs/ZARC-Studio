# SAF-023 — independent review record inspection

The offline tool `node tools/safety-review-record.mjs SAFETY_JSON REVIEW_JSON`
inspects an explicitly supplied review record against the exact safety project
bytes, identifier and revision. The schema requires a declared reviewer,
independence declaration, review scope and one or more bounded findings
referencing actual items, hazards or goals. Findings retain their declared
dispositions and are ordered deterministically. Duplicate or unresolved
findings, stale or foreign project identities and approval fields are refused.

The command does not create, sign, transmit or authenticate a review. A
synthetic fixture is not a reviewer, and a declared reviewer is not
independently verified. Even a record with no open findings has NOT RUN
acceptance and NOT QUALIFIED status. Actual review and release authorization
are separate governance processes.

Repeat: `node --test tests/safety-review-record.test.mjs`.
