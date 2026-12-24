# Upstream requirements baseline

Recorded from [zarc-labs/ZARC](https://github.com/zarc-labs/ZARC) at commit `5fb3c33e011c42ddf763127b75eff42d744ff9e6`, baseline `requirements` in `docs/requirements`. Change request: NONE: no active change request authorizes this approval; issue #345 is closed as completed (2026-12-08T18:41:38Z); approval is blocked on owner action.

This report is published by `tools/baseline.py` from `requirements/upstream-baseline.json`. Edit the snapshot through `--record`; hand edits fail validation.

Recorded with reason: owner-directed re-point 2026-12-24; transcribing actor DELEGATED_AGENT (provenance DELEGATED_AGENT_BASELINE_REPOINT_2026-12-24). Upstream de-versioned its requirements tree at ZARC 167d1a437, so the pinned path docs/requirements/5.0.0 no longer resolves; re-pinned to ZARC 5fb3c33e011c42ddf763127b75eff42d744ff9e6 at docs/requirements, where the historical mapping register is named requirement-id-mapping.csv and the baseline label and change_request are read from the manifest at that revision. That revision is a dated pin: it is neither the upstream tip nor a standing claim about any branch. Measured 2026-12-24 (checkout last fetched 19:17 CET) against the zarc-labs/ZARC repository, origin/main was 27994bcd6bfbc629b348055bcaeadd65d79fbc08 and the pinned commit sat 31 commits behind it, so the registers below describe that revision and not current upstream. Do not carry that count forward: re-derive it with `git -C <ZARC checkout> fetch origin main && git -C <ZARC checkout> rev-list --count 5fb3c33e011c42ddf763127b75eff42d744ff9e6..origin/main`, and move the pin only through `python tools/baseline.py --record <checkout>/docs/requirements --reason <what changed>`, which re-measures every count, identifier set and digest against the new path instead of carrying it forward. Every count, identifier set and digest was re-measured against the new path rather than carried forward. Location only: this is not acceptance, not re-verification and not a signature; approval stays PENDING, signer null, acceptance_evidence NOT RUN.

## Counts

| Register | Rows | Declared in manifest |
| --- | --- | --- |
| requirements.csv | 382 | 382 |
| clauses.csv | 46 | 46 |
| needs.csv | 54 | 54 |
| vocabulary.csv | 132 | 132 |
| trace.csv | 382 | 382 |
| requirement-id-mapping.csv | 267 | 267 |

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
- every historical mapping points at a listed requirement and carries a disposition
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
| README.md | 5306 | `f5358193804cf2a0…` | `3f37651328d1ba89cd425c4b71b682597b1ca3b7` |
| approval.json | 810 | `a5f8d8dec2eccb64…` | `f06ea3f0cece6f40efe65b1058c47d632439fc88` |
| clauses.csv | 14432 | `3119a25a5f72ec78…` | `8b4b2b61bd50c9bdc331bdd39b8363cae85c12e4` |
| manifest.json | 1791 | `6a53f8e29b14234f…` | `c8a79e7846ab1bc72a6326ed29eeb86604ea05b8` |
| needs.csv | 2550 | `3f05b32c99e29107…` | `6791f76f6362de2fc360db328b20dd532c4cab67` |
| requirement-id-mapping.csv | 71606 | `1b46854d92fcdd24…` | `ca4e5dfaee968ece4cb6f4fab60693325822cca4` |
| requirements.csv | 202705 | `1cfa7a08803f2bdb…` | `34b6193e02ee211625856ba5d3a8b2d5cbd41457` |
| software-requirements.docx | 618455 | `8885db88a2d40387…` | `192890bdd3798009a5a13336ff2f42f73eb1a403` |
| software-requirements.pdf | 2375909 | `8f03ae3227726a29…` | `aba00f316538c409a4841d823af00aa5cfdf3580` |
| trace.csv | 22350 | `485a073c294486e1…` | `f8b37585b01593e5462cfb67ae70bfe1019294e3` |
| vocabulary.csv | 14611 | `12f8d40216cf7a22…` | `d6dbf8481f83fefa88711e82346aad38c26b1399` |

## Discrepancies

The Phase 1 audit reconciled the counts and claims made in the supplied directive against this baseline; the disposition of each is recorded in [repository-audit.md](repository-audit.md). Two findings stay open: approval is PENDING, and the upstream pins these files by git blob in `manifest.json` rather than by an immutable commit.
