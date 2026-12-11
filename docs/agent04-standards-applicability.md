# Draft standards applicability and profile inventory

This machine-readable companion to [Agent 06 format profiles](agent06-standards.md) covers STD-001–035 and separately lists STD-036–040 as open work items. It does not duplicate parsers or adopt normative editions. Public publisher catalogue links identify candidate standards; full normative texts are not reproduced. Edition selection, rights, applicability and approved scope remain review decisions.

Read-only reporting and rejection tests:

```sh
python tools/standards-applicability.py
python tools/standards-applicability.py --id STD-030
python tools/standards-applicability.py --self-test
node --test tests/architecture.test.mjs
```

The report includes exact input SHA-256 values, separate recognition, metadata, parsing, import, export, round-trip, internal-verification, conformance and certification fields. LIMITED_PROFILE is only the named partial implementation; RELATED_PROFILE_ONLY refers to adjacent project-defined data, not the named standard. NOT_DEMONSTRATED is not proof of absence. TEST_REFERENCES_ONLY identifies source test files, not executed results, independent evidence or certification. Round trips preserve normalized admitted subsets, not necessarily original bytes. The validator rejects missing/duplicate scope, false approval or qualification, impossible capability relationships and invalid referenced paths; its checks cannot establish the truth of an implementation claim.

No controlled requirement or task verdict is promoted: STD-001 and downstream admission remain subject to the actual STU-GOV-003 verification gate. STD-039/040 receive a candidate implementation. Existing Agent 06 parsers and external qualification gates remain authoritative within their limited scope. No network access, protocol execution, device access or signing is added.
