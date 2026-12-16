# E03 — Studio–OAIF integration

Programme E track E03, ZARC-Studio, branch `prog-e/e03-studio-oaif-integration`,
base `e09625b` (merged PR #631). This document records what the Studio side of
the OAIF integration is, what it consumes and what it deliberately does not
claim. The track report with verbatim gate totals is
[E03-track-report.md](E03-track-report.md); the ownership boundary is
[E03-ownership.json](E03-ownership.json).

## Plan target and current state

Plan §7.3 asks Studio to use OAIF contracts for engineering observations,
interface inspection, service representation, configuration semantics, virtual
execution metadata and interoperability evidence, and to complete the transition
beyond Studio's existing read-only review inspection.

| State | Fact |
| --- | --- |
| Before E03 | Studio's only OAIF surface was the pinned read-only review inspection: `lab/oaif-review-inspection.mjs` validates one pinned review record and `studio/oaif-review-panel.mjs` presents it. That module is declared by open C-track PR #638 and was not touched. |
| Implemented by E03 | A separate read-only consumption layer, `studio/oaif-consumer.mjs`, over the OAIF DRAFT contract surface, plus a tooling-layer sibling-checkout resolver and a command-line report. |
| Remaining | Approved OAIF contracts do not exist. Programme D is still producing them, so contract approval is **PENDING** and nothing here is normative. |

## What is consumed

The consumer names eleven repository-relative OAIF artifacts across the six
plan areas. Every one is a DRAFT review artifact or the experimental review
candidate `0.1.0-candidate.1`.

| Plan area | OAIF artifact | Projection |
| --- | --- | --- |
| engineering-observations | `test-vectors/draft-observation-v1.json` | record vectors |
| engineering-observations | `test-vectors/draft-observation-envelope-v1.json` | record vectors |
| engineering-observations | `schemas/draft-observation-v1.json` | declared JSON profile |
| engineering-observations | `schemas/draft-observation-envelope-v1.json` | declared JSON profile |
| interface-inspection | `registry/draft-interfaces.json` | draft interface registry entries |
| service-representation | `test-vectors/draft-governed-service-v1.json` | governed service traces |
| service-representation | `test-vectors/draft-stateful-v1.json` | service-lifecycle section only |
| configuration-semantics | `test-vectors/draft-diagnostic-correlation-v1.json` | build and configuration identity digests |
| virtual-execution-metadata | `test-vectors/draft-resource-measurement-v1.json` | host and supplied-sample measurement metadata |
| interoperability-evidence | `metamodel/compatibility-review-01/matrix.json` | open review compatibility matrix |
| interoperability-evidence | `candidates/0.1.0-candidate.1/manifest.json` | MIT experimental candidate record |

The sibling OAIF checkout is read-only. Its root comes from `OAIF_STUDIO_ROOT`,
defaulting to `../../OAIF` resolved against the Studio repository root, which is
the layout the programme worktrees use. An absent checkout, an absent artifact
or an unreadable artifact produces an explicit skip reason; a malformed artifact
is reported as a refusal. Neither is ever reported as an empty success.

## How to run it

```
node tools/oaif-consume.mjs
```

The command prints one JSON report: the resolved source, then the consumption
report. It exits 0 when the sibling checkout is absent, because a missing
sibling reference is a declared skip and not a defect in this repository. Set
`OAIF_STUDIO_ROOT` to point at a different checkout.

## Invariants the code enforces

- `scope` is `READ_ONLY_CONSUMPTION`, `normative_admission` is `false`,
  `contract_approval` is `PENDING`, and `acceptance`, `physical_qualification`
  and `independent_verification` are all `NOT RUN`. `semantic_equivalence` is
  `NOT ESTABLISHED`.
- The `studio` layer refuses Node built-ins, so `studio/oaif-consumer.mjs` holds
  no filesystem authority. Document bytes arrive through a reader injected by
  `tools/oaif-consumer-source.mjs`, which is bounded, refuses paths that leave
  the checkout and never writes.
- Every artifact digest is the SHA-256 of the exact bytes consumed, so a report
  can be tied to a specific checkout state.
- Positive vectors and accepted correlation collections are validated field by
  field against the declared draft profiles. A negative vector or a refused
  correlation collection intentionally violates its profile, so it is projected
  by declared shape only and never presented as a valid record.
- Output is bounded: 2 MiB per artifact, 4096 rows per projection, and a
  registry limited to 512 entries.

## Known limitations, stated plainly

- **No approved contracts.** Everything consumed is DRAFT or an experimental
  review candidate. Approval, acceptance and marketplace participation remain
  owner-gated.
- **Configuration semantics is partial.** OAIF DRAFT has no dedicated
  configuration contract. The only configuration semantics carrier today is the
  `configuration_sha256` and `build_sha256` identity digests on
  `draft.oaif.diagnostic-correlation/1` records.
- **Virtual execution metadata is partial.** It is carried by the
  `host-process`, `host-domain`, `target` and `supplied-samples` scopes of
  `draft.oaif.resource-measurement/1`. Those are declarations of scope and
  origin, not physical measurement, and no host qualification is claimed.
- **The stateful vector document is only partly consumed.** Its clock, sequence
  and compatibility sections are named by `section_identities` but are not
  projected by this track.
- **Specification prose is not consumed.** The registry names each contract's
  specification path; only machine-readable artifacts are read.
- **The default root assumes the worktree layout.** `../../OAIF` resolves
  correctly from `C:/workspace/prog-e-wt/e0X` and from a checkout two levels
  below the workspace root. A checkout directly at `C:/workspace/ZARC-Studio`
  would resolve to `C:/OAIF`, so `OAIF_STUDIO_ROOT` must be set there.
- **The pre-existing review inspection is untouched.** `lab/oaif-review-inspection.mjs`
  belongs to open PR #638. This consumption layer validates overlapping OAIF
  records with independent code; unifying the two needs that PR merged first.

## Integration items

See [E03-ownership.json](E03-ownership.json) for the full list. The ones that
need another owner are: approved OAIF contracts (Programme D and owner review),
a studio-layer host binding if an owner wants one declared in
`architecture/boundaries.json`, OAIF-side configuration and virtual-execution
contracts, unification with PR #638 after it merges, and a decision on whether
E03 gets a requirements-register entry.