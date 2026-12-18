# ZARC browser cutover compatibility gate

This check pins an exact ZARC revision rather than a branch, so that the compatibility
claims below are made about a fixed tree and cannot silently follow ZARC forward. The
active pins are candidate `3892706850379f6778a637a692e417006647ab05` with pre-change
base `d17fce3d5d81123957d68b63d05fc99b0854ee1d` (the candidate was retargeted twice on
2026-12-18; see Pin history below). It independently verifies the product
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


**Second retarget (2026-12-18).** The candidate moved to
`3892706850379f6778a637a692e417006647ab05`, the ZARC `main` revision being certified for
the `1.0.0` baseline, and `runtime/native-host-revision.txt` moved to the same commit so
that this gate and the native host pairing agree on one tree. The base stays
`d17fce3d5d81123957d68b63d05fc99b0854ee1d`, and the guard keeps its original meaning at
that base: measured with `git rev-parse <revision>:<path>`, the tree for
`docs/requirements/5.0.0` is `28377d144ee8b6de870078616f582d4309b20288` and the tree for
`src/runtime` is `a2ed89d0c81c1d85705996545b2f37a3bcc28295` at both the base and the new
candidate, so `git diff --exit-code` over those paths is empty. The five retired editor
paths are absent at the candidate, `docs/verify_requirements_5.py` and
`tests/test_studio_portal_link.py` are present, and the candidate resolves the
historical baselines by pinned commit rather than by tag name.

What the retarget does not do is restate old evidence as new. Between the previous native
pin `353d903663424fcceaa754cdfd54f242d41afa13` and this one, `src/runtime/core` differs in
367 files and `src/engineering/simulation` in 160 files, so every native-host result
recorded under `runtime/evidence/` and `evidence/` stays attributed to the revision at
which it was produced. The current pairing is established by the legs that build and
exercise the pinned tree — this workflow plus `native-grant.yml`, `paired-native.yml`,
`runtime-bridge.yml`, `runtime-host-router.yml` and `runtime-lockstep.yml`, the six
workflows that read `runtime/native-host-revision.txt` — and a green run of those legs is
a compatibility result for the pinned revision only. It does not mark product acceptance
or physical verification complete, and it makes no hardware qualification claim.
