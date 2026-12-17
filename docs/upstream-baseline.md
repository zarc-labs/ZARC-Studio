# Upstream requirements baseline

Recorded from [zarc-labs/ZARC](https://github.com/zarc-labs/ZARC) at commit `a5455760d7acac5d92ac1242a1e85c735e55a27f`, baseline `requirements-v5.0.0-terminology-draft.1` in `docs/requirements/5.0.0`. Change request: https://github.com/zarc-labs/ZARC/issues/345.

This report is published by `tools/baseline.py` from `requirements/upstream-baseline.json`. Edit the snapshot through `--record`; hand edits fail validation.

Recorded with reason: upstream re-pin: refresh commit pin from 057cd992 to adopted ZARC main a5455760 (380-to-382 register adoption via ZARC PR #1405; register tree 28377d14; baseline file digests changed with the adopted rows; approval still PENDING).

## Counts

| Register | Rows | Declared in manifest |
| --- | --- | --- |
| requirements.csv | 382 | 382 |
| clauses.csv | 46 | 46 |
| needs.csv | 54 | 54 |
| vocabulary.csv | 132 | 132 |
| trace.csv | 382 | 382 |
| mapping-1.0.0-to-5.0.0.csv | 267 | 267 |

The vocabulary splits into 112 activation conditions and 20 scope qualifiers. Every declared count equals the rows read.

The snapshot also records 382 requirement, 46 clause, 54 need and 132 condition identifiers, so Studio mappings are checked offline against this baseline rather than against a moving checkout.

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

- requirement status: DRAFT 382
- requirement evidence: NOT RUN 382
- verification methods: Analysis and Test 29, Analysis, Test and HIL 17, Independent review and test when the acceptance criterion specifies a fixture 18, Review 3, Review and Analysis 83, Review and Test 22, Simulation 10, Test 6, Test and Analysis 27, Test and HIL 1, Test and Inspection 137, Test and Review 11, Test and Simulation 18
- trace evidence: NOT RUN 382
- mapping dispositions: CONSOLIDATED 2, REALLOCATED 13, RETAINED_ID 252
- SRS coverage: 382 of 382 requirement and 46 of 46 clause identifiers appear in `software-requirements.docx`

No requirement holds executed evidence, and every verification row is `NOT RUN`. Coverage of the baseline by implementation does not exist yet and is not claimed here.

## Files

| File | Bytes | SHA-256 | Git blob |
| --- | --- | --- | --- |
| README.md | 5113 | `32bb9f5786cbed5e…` | `2f633bb46e5228bd8ceed03b6e11d1f61f384081` |
| approval.json | 731 | `93843b34595fb1a4…` | `20a49c68ca83fe283dad9046fb1c45024064bc6e` |
| clauses.csv | 14432 | `3119a25a5f72ec78…` | `8b4b2b61bd50c9bdc331bdd39b8363cae85c12e4` |
| manifest.json | 1772 | `97728ea3b396e98b…` | `bcda01805217ff51e46c9185afaef335469b11d5` |
| mapping-1.0.0-to-5.0.0.csv | 71606 | `74d5d982c1983543…` | `ee825a9c06d02ce580e89f2198ed5e48ba3198e2` |
| needs.csv | 2550 | `3f05b32c99e29107…` | `6791f76f6362de2fc360db328b20dd532c4cab67` |
| requirements.csv | 202705 | `1cfa7a08803f2bdb…` | `34b6193e02ee211625856ba5d3a8b2d5cbd41457` |
| software-requirements.docx | 618455 | `8885db88a2d40387…` | `192890bdd3798009a5a13336ff2f42f73eb1a403` |
| software-requirements.pdf | 2375909 | `8f03ae3227726a29…` | `aba00f316538c409a4841d823af00aa5cfdf3580` |
| trace.csv | 22350 | `485a073c294486e1…` | `f8b37585b01593e5462cfb67ae70bfe1019294e3` |
| vocabulary.csv | 14611 | `12f8d40216cf7a22…` | `d6dbf8481f83fefa88711e82346aad38c26b1399` |

## Discrepancies

The Phase 1 audit reconciled the counts and claims made in the supplied directive against this baseline; the disposition of each is recorded in [repository-audit.md](repository-audit.md). Two findings stay open: approval is PENDING, and the upstream pins these files by git blob in `manifest.json` rather than by an immutable commit.
