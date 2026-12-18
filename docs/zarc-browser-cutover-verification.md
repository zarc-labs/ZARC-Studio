# ZARC browser cutover compatibility gate

This check pins an exact ZARC revision rather than a branch, so that the compatibility
claims below are made about a fixed tree and cannot silently follow ZARC forward. The
active pins are candidate `77aa0ca2f41243135ca4e7127ebae7b8a11fcf60` with pre-change
base `d17fce3d5d81123957d68b63d05fc99b0854ee1d`. It independently verifies the product
publication, absence of the retired editor files, unchanged requirements and native
runtime, the relocated original contract and browser tests, and the seven actual native
host tests. It deliberately does not mark product acceptance or physical verification
complete. Review new candidate commits explicitly before changing the pinned revision.
The normal ZARC CI remains authoritative for the rest of the product checks.

## Pin history

**Original pin (2026-12-11 to 2026-12-18).** Candidate
`dc72d0c32bedb972975c16be4702c3d9dc3fc605`, the ZARC #982 cleanup candidate, with
pre-cutover base `84f405c1ca2e8b6b9e4a416296f83c0d38682282`. Everything this gate proved
at that revision stands as a historical result; the revision itself is an ancestor of
current ZARC `main` and its content is unchanged.

**Why it was retargeted.** On 2026-12-18 the owner directed that the entire pre-1.0.0
tag namespace be deleted across the estate so that `1.0.0` could be cut as the first
release from a clean namespace. `docs/verify_requirements_5.py` at any ZARC revision
older than zarc-labs/ZARC#1472 addressed those historical baselines by tag name, so the
gate became unsatisfiable rather than failing on a real defect: consolidated run
`50283182501` ended with

    fatal: ambiguous argument 'requirements-v1.0.0^{commit}': unknown revision or path not in the working tree.
    requirements 5.0.0: Command '[... git rev-parse requirements-v1.0.0^{commit}]' returned non-zero exit status 128.

ZARC#1472 replaced tag-name resolution with a pinned commit **and** tree digest per
historical baseline, which is a stronger immutability claim than a movable ref, so the
pin had to move to a revision at or after that change.

**How the new pair was chosen.** The `docs/requirements/5.0.0` and `src/runtime` trees
at `77aa0ca2` were compared against ZARC first-parent history and found byte-identical
at `d17fce3d`, so the unchanged-requirements-and-runtime assertion keeps its original
meaning at a one-step base instead of being widened or dropped. The retired editor paths
(`website/studio.js`, `website/studio-workspace.js`, `tests/test_studio_workspace.py`,
`tests/test_studio_portal.py`, `tests/studio_browser_journey.py`) are absent at the new
candidate, and `runtime/native-host-revision.txt` (`353d903663424fcceaa754cdfd54f242d41a
fa13`) is reachable from it, so the native worktree step still resolves.

