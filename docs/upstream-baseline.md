# Upstream requirements baseline

Recorded from [zarc-labs/ZARC](https://github.com/zarc-labs/ZARC) at commit `057cd9924db1937137b57ab36bf8e46653d74887`, baseline `requirements-v5.0.0-terminology-draft.1` in `docs/requirements/5.0.0`. Change request: https://github.com/zarc-labs/ZARC/issues/345.

This report is published by `tools/baseline.py` from `requirements/upstream-baseline.json`. Edit the snapshot through `--record`; hand edits fail validation.

Recorded with reason: closure-w8 re-pin: refresh upstream commit pin from 9800eea to current ZARC main checkout 057cd992 (baseline file digests unchanged; approval still PENDING).

## Counts

| Register | Rows | Declared in manifest |
| --- | --- | --- |
| requirements.csv | 380 | 380 |
| clauses.csv | 46 | 46 |
| needs.csv | 54 | 54 |
| vocabulary.csv | 131 | 131 |
| trace.csv | 380 | 380 |
| mapping-1.0.0-to-5.0.0.csv | 267 | 267 |

The vocabulary splits into 111 activation conditions and 20 scope qualifiers. Every declared count equals the rows read.

The snapshot also records 380 requirement, 46 clause, 54 need and 131 condition identifiers, so Studio mappings are checked offline against this baseline rather than against a moving checkout.

## Approval

| Field | Value |
| --- | --- |
| status | PENDING |
| signer | not named |
| approved_at | not signed |
| signature | absent |
| selected_scope | not selected |
| acceptance_evidence | NOT RUN |

The baseline is **not approved**. Its requirements remain DRAFT and this repository must not present them as approved product requirements or as accepted acceptance criteria.

## Integrity checks

Each item below is proved by `python tools/baseline.py` against the recorded snapshot, and again against a checkout when `ZARC_UPSTREAM` points at one:

- every register carries the approved header and no ragged rows
- manifest counts equal the rows read, including the vocabulary kind split
- identifiers are unique across requirements, clauses, needs and verifications
- every requirement parent and stakeholder reference resolves to a listed need
- every clause parent resolves to a listed requirement
- trace.csv covers every requirement exactly once and repeats its verification method
- every historical mapping points at a live requirement with a disposition
- approval.json agrees with the manifest, including the manifest digest
- every pinned git blob and artefact digest matches the recorded bytes
- every register identifier appears in the Word SRS text

## Observed state

- requirement status: DRAFT 380
- requirement evidence: NOT RUN 380
- verification methods: Analysis and Test 28, Analysis, Test and HIL 16, Independent review and test when the acceptance criterion specifies a fixture 18, Review 3, Review and Analysis 83, Review and Test 22, Simulation 10, Test 6, Test and Analysis 27, Test and HIL 1, Test and Inspection 137, Test and Review 11, Test and Simulation 18
- trace evidence: NOT RUN 380
- mapping dispositions: CONSOLIDATED 2, REALLOCATED 13, RETAINED_ID 252
- SRS coverage: 380 of 380 requirement and 46 of 46 clause identifiers appear in `software-requirements.docx`

No requirement holds executed evidence, and every verification row is `NOT RUN`. Coverage of the baseline by implementation does not exist yet and is not claimed here.

## Files

| File | Bytes | SHA-256 | Git blob |
| --- | --- | --- | --- |
| README.md | 5113 | `32bb9f5786cbed5e…` | `2f633bb46e5228bd8ceed03b6e11d1f61f384081` |
| approval.json | 731 | `5a13ae2fd7c94a69…` | `caf64f6261756d0e332fe61703adc0c9655809bd` |
| clauses.csv | 14445 | `aaf3b914aba2546e…` | `6a3c80f21acb57b63022d2da17c5518ecadc6719` |
| manifest.json | 1772 | `72ea4672c84f8688…` | `c65474ec631c24de0965c477aeeeff53bb473060` |
| mapping-1.0.0-to-5.0.0.csv | 71606 | `74d5d982c1983543…` | `ee825a9c06d02ce580e89f2198ed5e48ba3198e2` |
| needs.csv | 2550 | `3f05b32c99e29107…` | `6791f76f6362de2fc360db328b20dd532c4cab67` |
| requirements.csv | 200388 | `2ef276eb347b65f3…` | `ca1cb795f040ca570d81c2a241ca0770ec75cb7a` |
| software-requirements.docx | 615677 | `d3e2b05f8e8fc822…` | `1e3b92485aae2ef98ee156af76c088969cd3efb5` |
| software-requirements.pdf | 1692653 | `2ad28c949a250947…` | `ab48c4f2b34de31c4b334cbf03cd47589db7b302` |
| trace.csv | 22235 | `509a4a5ffed6b468…` | `2de7ab245fb60030bf156d7d7eb1c797afcaf5db` |
| vocabulary.csv | 14424 | `65c0800e33ba71ea…` | `de62cc458cad49a89a4d188dae93ddd38eff1a6d` |

## Discrepancies

The Phase 1 audit reconciled the counts and claims made in the supplied directive against this baseline; the disposition of each is recorded in [repository-audit.md](repository-audit.md). Two findings stay open: approval is PENDING, and the upstream pins these files by git blob in `manifest.json` rather than by an immutable commit.
