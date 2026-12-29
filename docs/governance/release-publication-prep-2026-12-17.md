# Prepared release publication procedure — 2026-12-17 (REL-031 / REL-034 prep)

Internal preparation note. **This procedure was NOT executed in this wave**: no tag was created, no
GitHub release was published and nothing was pushed. REL-031 and REL-034 stay NOT_STARTED until the
orchestrator executes the steps below against the final integration commit and records the evidence.

Authority: delegated owner decision 6 in
[owner-decisions-2026-12-17.md](owner-decisions-2026-12-17.md) — publication follows the existing
release procedure exactly; reproduction from the exact tag is verified by re-execution.
Approval record: [release-approval-2026-12-17.md](release-approval-2026-12-17.md).

Let `C` be the final integration commit (40-hex) on `main` that contains this wave's governance work.

## 1. Pre-publication verification at C (exact commit, clean tree)

```sh
git checkout main && git pull --ff-only        # ensure C is origin/main HEAD
git status --porcelain                         # must be empty for tracked files
python tools/verify.py
python tools/tasks.py
python tools/maturity.py
python tools/architecture.py                   # must be violation-free at C
python tools/known_limitations.py --verify     # register current
node --test tests/native-release.test.mjs tests/release-record.test.mjs tests/qa-release-gate.test.mjs
```

All commands must exit 0 at C. Any failure blocks publication (the release gate refuses; there is
no automatic release on tests alone).

## 2. Build the deterministic candidate distribution (REL-031, part 1)

```sh
npm ci                                         # pinned lockfile install
npm run package                                # tools/w3-delivery-package.mjs
npm run package:verify                         # re-verify the produced artifacts
```

Produces `dist/zarc-studio-<version>-<C-prefix12>-source.zip`, its `.manifest.json` and its
`.SHA256SUMS.txt` (deterministic, byte-identical for the same tree and revision). Record the
SHA-256 of every artifact. Optionally emit the SBOM (`npm run sbom`) and the platform-support
declaration (`npm run platform-support`, ubuntu-latest declared; all other targets PENDING).

## 3. Tag creation (local, annotated, exact commit)

```sh
git tag -a <tag-name> C -m "ZARC Studio <version> engineering release candidate at C"
```

- The only existing tag is the pre-1.0.0 placeholder `pre-1.0.0`; the candidate tag name follows
  the repository convention chosen by the orchestrator (for example `v0.3.0-candidate`); the tag
  must point at exactly `C`.
- Do not move or force-update a published tag.

## 4. Publication (REL-031, part 2 — orchestrator only)

```sh
git push origin <tag-name>                     # publishes the tag
gh release create <tag-name> dist/*.zip dist/*.manifest.json dist/*.SHA256SUMS.txt \
  --title "ZARC Studio <version> candidate (<C-prefix12>)" \
  --notes "Engineering release candidate. Unsigned; product acceptance NOT RUN."
```

Publication follows the existing release procedure exactly (decision 6). The release notes must
state the unsigned-candidate posture and that product acceptance is NOT RUN. Record the release URL
and asset SHA-256 values in `evidence/tasks/rel-031.txt`.

## 5. Reproduction from the exact tag (REL-034)

```sh
git clone --depth 1 --branch <tag-name> <repo-url> reproduce   # fresh checkout at the tag
cd reproduce && git rev-parse HEAD                             # must equal C
npm ci
npm run package && npm run package:verify
python tools/verify.py && python tools/tasks.py && python tools/maturity.py && python tools/architecture.py
```

Then verify the reproduced distribution bytes against the published ones: the reproduced
`zarc-studio-<version>-<C-prefix12>-source.zip` SHA-256 must equal the published `.SHA256SUMS.txt`
entry (deterministic packaging makes this byte equality the reproduction proof). For candidate
manifest verification use the offline verifier, which never downloads, installs, launches or signs:

```sh
node tools/native-release.mjs --manifest <candidate-manifest.json> --signature <signature> \
  --key <public-key> --key-sha256 <pinned-key-sha256> --target <target> \
  --minimum-sequence <n> --artifact <artifact> --inventory <inventory>
```

(The candidate manifest path applies once signed candidate material exists; until then the
SHA-256 equality of the reproduced source distribution is the reproduction evidence.) Record the
re-execution outcome in `evidence/tasks/rel-034.txt`. A mismatch refuses the claim: no silent
re-pin, no refreshed digest.

## Constraints honoured by this prep note

- No remote tags, no GitHub releases, no pushes were performed in this wave.
- `requirements/authority.json` and register verdicts are unchanged; product acceptance stays NOT RUN.
- No new npm runtime dependencies were added.
---

## Correction and status — 2026-12-18 (`DELEGATED_AGENT_EXECUTED_2026-12-18`)

Steps 2 and 5 of this procedure (build the distribution, then rebuild it from the published tag and
compare) had no CI home: no workflow invoked `npm run package`, so the only way to produce the
artifacts was the local sequence written above. That contradicts the estate model, where
verification and packaging evidence comes from a runner at a revision, not from a workstation.

`.github/workflows/release-distribution.yml` now owns those steps: `npm ci` from the pinned
lockfile, `npm run package`, `npm run package:verify`, the SBOM regeneration plus drift gate, the
artifact digests, and a reproduction pass that rebuilds from a supplied tag inside the same run and
requires byte-identical `dist/*` digests. It is reachable from `main-verification-pilot.yml` with
`execute: false`, so a verification run never builds or publishes a release; the leg is dispatched
with `execute: true` (and, for REL-034, `tag: <published-tag>`) at release time.

> Corrected 2026-12-29 (`DELEGATED_AGENT_REL6_2026-12-29`): the first two clauses above were true at this
> record's revision and are superseded for later ones. `43d4199f9` (X2-013, 2026-12-25) admits that leg in
> the pilot with `execute: true`, so every consolidated push run builds the distribution, re-verifies the
> artifacts and reproduces the published `v1.0.0` archive from its tag; measured in run `52426083922`. What
> remains true as written: nothing is *published* by a verification run — the workflow declares
> `permissions: contents: read` and uploads run-scoped artifacts only — and the tag-argument pass is still a
> dispatch-time input, so REL-034 reproduction against a supplied tag still needs the dispatch below.
> See `distributionLeg` in `evidence/release-publication-register-2026-12-24.json` for both readings.
>
> Corrected again the same day (`DELEGATED_AGENT_REL6_2026-12-29`): while re-measuring the surface for that
> correction, the body of the `v6.0.0` annotated tag object `27d87466614a4f05a9cd1508ecac236d81cb6052` was
> read back from the remote and found to attribute run `52426083922`'s single skip to the distribution leg.
> The measured job list puts that skip at `public-information-site / publish` and shows
> `release-distribution / build` as success. The tag object is not rewritten — the wrong sentence is kept as
> the artifact of its own revision and the correction lives in `productVersionLine.tagMessageDefect`. No
> publication step follows from any of this: tagging, releasing and re-attaching assets stay owner-gated.

    gh workflow run release-distribution.yml -R zarc-labs/ZARC-Studio -f execute=true -f tag=v1.0.0

The local commands in steps 1-5 remain valid for reproducing the build by hand, but they are no
longer the evidence route. Signatures: NOT RUN. No signing key is enrolled, no artifact is signed,
and product acceptance stays NOT RUN. No reviewer, approver or review date is recorded here; none
was supplied.
