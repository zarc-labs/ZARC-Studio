# Change control

Studio changes follow a branch, pull request and merged review record. Baseline changes follow the same route plus the rules below.

## Changing a recorded upstream baseline
1. Take a new read-only checkout of `zarc-labs/ZARC` and identify the exact commit.
2. Run `python tools/baseline.py --record <checkout>/docs/requirements/5.0.0 --reason "<what changed and why>"`. An existing snapshot cannot be replaced without a reason, and a record that fails any integrity check is refused.
3. Run `python tools/baseline.py --generate` and include both files in the pull request. `docs/upstream-baseline.md` is generated; a hand edit fails validation.
4. State in the pull request which registers changed, which identifiers were added or removed, and whether the approval state changed. A changed approval is a new snapshot, never an edit of the old one.
5. Re-run the full gate: `python tools/verify.py`, `python tools/tasks.py`, `python tools/features.py`, `node tools/licence.mjs --check`, `node --test tests/`.

## Changing a Studio feature
A feature in `requirements/features.json` names its Studio requirements, any recorded baseline records it applies to, the tests that exercise it and the documents that describe it. Adding, removing or reclassifying a feature follows the same pull request route; the requirement-to-feature-to-test matrix is regenerated with `python tools/features.py --generate` and cannot be hand edited.

## What this process cannot do
No step in this repository can approve an upstream baseline, sign a Studio requirement as ACCEPTED, or turn internal test evidence into independent qualification. Those acts need a named owner outside the agent, recorded with an approval and a digest.

## Independent baseline lifecycle

The [owner-approved lifecycle direction and current compatibility matrix](governance/requirements-baseline-lifecycle-2026-12-12.json) distinguish the independently versioned Studio specification from the pinned ZARC baseline. Each future baseline amendment preserves retired identities and predecessor/successor dispositions, records scope and impact, reconciles the direct applicability ledger, and withholds affected evidence reuse pending review. Regenerate publications and verify exact revision identities before obtaining authenticated requirements approval. Product acceptance remains separate. Never move a published tag. The matrix records candidate trace coverage, not verified compatibility.
