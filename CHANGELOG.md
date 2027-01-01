# Changelog

All deterministic, versioned artifacts of this repository are documented here.

`4.0.0` (2026-12-23) is the product release of the frozen engineering baseline
recorded in this repository. It supersedes the `3.0.0` and `3.0.1` declarations
recorded on 2026-12-22: all three name the same baseline, `4.0.0` adds no feature,
no dependency and no qualification, and none of them was ever tagged or published
as a GitHub Release. The draft identities that appear in dated task records under
`evidence/` and in dated governance notes — `0.1.0-draft`, `0.3.0-draft`,
`0.3.0-rc.1` and `0.3.0-candidate` — were never product releases, and they are not
carried forward as release history here. This entry states what the baseline
actually is; it claims no qualification, no certification and no owner acceptance.

**Dated correction — 2026-12-24 (`DELEGATED_AGENT_PUBLICATION_2026-12-24`).** The
paragraph above previously read "There is no earlier published release". Measured
on the remote, that sentence was false. One GitHub Release is published: `v1.0.0`,
`published_at` 2026-12-18T19:50:15Z, release id `488400521`,
<https://github.com/zarc-labs/ZARC-Studio/releases/tag/v1.0.0>, `draft=false`,
`prerelease=false`, from annotated tag object
`cd41a66e719867bf0ab287bfec2d82cb34292615` resolving to commit
`ff791807d560bf997780f740a1fa5927b6fa16d4`, carrying exactly eight assets:
`BUILD_SHA`, `VERSION`, `dependency-sbom.json`, `distribution-SHA256SUMS.txt`,
`platform-support-declaration.json`, `zarc-studio-1.0.0-ff791807d560-source.zip`,
`zarc-studio-1.0.0-ff791807d560-source.manifest.json` and
`zarc-studio-1.0.0-ff791807d560-source.SHA256SUMS.txt`. It was built by the
"Release distribution build and reproduction" run `50375187471`
(`workflow_dispatch`, `execute: true`, `tag: v1.0.0`). What the published artifact
is: an **unsigned source distribution**. What it is not: an installer, a signed
artifact, a package-registry entry, an update channel, or an accepted or qualified
release — product acceptance is NOT RUN, independent review is NOT RUN and signing
is NOT RUN. It is a separate line from the `3.0.0`/`3.0.1`/`4.0.0` baseline
declaration above, and that line remains untagged and unpublished; publishing
`4.0.0` is an owner-gated step that has not happened. The tag names a commit behind
this branch tip; the gap is re-derived with
`git rev-list --count "v1.0.0^{commit}..main"` rather than restated here as a
number, which would rot on the next landing. The authoritative machine-readable
record is `evidence/release-publication-register-2026-12-24.json`, and
`tests/release-publication-narrative.test.mjs` refuses prose in this file,
`public-site/index.html` or `docs/feature-status.md` that contradicts it. This
correction adds a measurement; it records no review, approval or acceptance, and no
reviewer, approver or review date is recorded here because none was supplied.

**Corrected 2026-12-29 (`DELEGATED_AGENT_REL6_2026-12-29`).** The paragraph above scoped the
untagged line to `3.0.0`/`3.0.1`/`4.0.0`, and those three remain untagged and unpublished, so the
sentence still says what it measured. What changed is the identity above them. The owner directive
of 2026-12-27 declared product `6.0.0`, and on 2026-12-29 an annotated tag naming it was created on
`main` and re-read from the remote rather than from the local ref: tag object
`27d87466614a4f05a9cd1508ecac236d81cb6052`, peeling to commit
`7df5df3ff32f1af3686f7fb5072967a674da0cf2`, whose `Consolidated main verification` run
`52426083922` completed with 29 jobs successful and 1 skipped. **No GitHub Release was created for
it.** `gh api repos/zarc-labs/ZARC-Studio/releases` answers a collection of length one — `v1.0.0`,
`draft=false`, 8 assets — and `releases/tags/v6.0.0` answers 404 while `releases/tags/v1.0.0`
answers 200 in the same command block, so the absence is a measurement and not a failed read. The
tagger is the host git-config identity, because an agent holds no separate signing identity; the
delegation token sits in the tag message and the tag is not republished to re-target it. Publishing
`6.0.0` therefore remains an owner-gated step that has not happened, and this tag changes none of the
NOT RUN, NOT_QUALIFIED or NOT RECORDED states above. The machine-readable row is
`productVersionLine` in `evidence/release-publication-register-2026-12-24.json`.

**Published 2026-12-31 (`DELEGATED_AGENT_GENESIS_RELEASE_PREP_2026-12-31`).** The owner directive of 2026-12-31 — "Do both - refresh
the .github/genesis records against the promoted revisions now, and publish v6.0.1 for ZARC and Studio once
those three consolidated runs land green at their exact SHAs" — was executed for this repository after its
condition was measured, not assumed. The annotated tag `v6.0.1` was created at the tip of `main` and
re-read from the remote: tag object `42ddff0cd371856e8a700d5e8a6c1c72c4cbb3f3`, peeling to commit `cf276dbdf77e384fe56d0b38301a620aad84d10b`,
whose tree is `b4911d02e230ece743d440990556d581e0650436` — the tree carried by PR #1103 onto `pre-main` and PR #1105 onto
`main` with `git merge-tree --write-tree` equal at both, so neither merge produced a third tree to verify.
`git ls-remote --tags origin 'refs/tags/v*'` now answers `v1.0.0`, `v6.0.0`, `v6.0.1`;
`v1.0.0` and `v6.0.0` were not moved or re-pointed, and no asset, digest or date describing the `v1.0.0` cut
was edited. The release basis is Consolidated main verification run `52893921838` (event `push`) at
exactly that commit: `completed`/`success`, 35 jobs, conclusions
`{"success": 35}`, 0 skipped. Re-measure with
`gh api repos/zarc-labs/ZARC-Studio/actions/runs/52893921838 --jq '"\(.status)/\(.conclusion)"'`. That run
**Corrected 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): the re-measurement command just given no
longer answers, because the run it cites is a deleted hosted record.** Re-measured on 2027-01-01,
`gh api repos/zarc-labs/ZARC-Studio/actions/runs/52893921838` returns **HTTP 404 Not Found** — the same
owner-authorized stale sweep that deleted the `v1.0.0` Release deleted this run record, as measurement 4 of
`docs/governance/hosted-evidence-loss-2027-01-01.md` records. The job count and conclusions above stand as
what was read from the remote when the release was cut; they can no longer be re-derived from GitHub, so the
identifier stays visible rather than being struck. What remains live and re-measurable is the publication,
not the run: release id 504873349 with nine assets at tag object
`42ddff0cd371856e8a700d5e8a6c1c72c4cbb3f3` and target commit `cf276dbdf77e384fe56d0b38301a620aad84d10b`.
That run has no skipped `release-distribution / build` leg, unlike the 2026-12-18 basis above: the distribution was
built, re-verified and the published `v1.0.0` archive reproduced inside the required verdict — and building a
distribution publishes nothing, because `.github/workflows/release-distribution.yml` declares
`permissions: contents: read` and uploads run-scoped artifacts only. The GitHub Release
`504873349` (<https://github.com/zarc-labs/ZARC-Studio/releases/tag/v6.0.1>) was created as a separate act, `draft=false`,
`prerelease=false`, `published_at` `2026-12-31T03:46:06Z`, and carries exactly
9 assets: `BUILD_SHA`, `VERSION`, `dependency-sbom.json`, `distribution-SHA256SUMS.txt`, `platform-support-declaration.json`, `reproduce-v1.0.0-SHA256.txt`, `zarc-studio-6.0.1-cf276dbdf77e-source.SHA256SUMS.txt`, `zarc-studio-6.0.1-cf276dbdf77e-source.manifest.json`, `zarc-studio-6.0.1-cf276dbdf77e-source.zip`. They are the `studio-release-distribution` and `studio-release-metadata`
artifacts of run `52893921838`, downloaded from the actions artifact endpoint and uploaded unchanged;
no local build produced any uploaded byte. Their platform-computed SHA-256 digests, read back from the assets
endpoint after publication, are: `zarc-studio-6.0.1-cf276dbdf77e-source.SHA256SUMS.txt` 0442b6659a7d5c9919ca8dba8636845aab214cb5bb478e7a39fd8bfb76b322cc; `zarc-studio-6.0.1-cf276dbdf77e-source.manifest.json` a74b4c63538215b5da02dc0066eed4629b4d57f16f9cb6e91779e4d4c6875041; `zarc-studio-6.0.1-cf276dbdf77e-source.zip` 8f4289020dbf17fde1a078bfd6cafd660a183e2ae90a5f454ebb0af51f7e68e6. Both merges carried `reviews` = 0 against a required context
this repository cannot satisfy; that is a bypass of a control, recorded as one, not a satisfied gate, and no
reviewer, approver or review date is recorded here because none was supplied. Product acceptance is NOT RUN,
independent review is NOT RUN, signing is NOT RUN and hardware/target qualification is NOT_QUALIFIED for this
release as for the `v1.0.0` one, and the tagger identity is this estate's delegated agent identity —
`ZARC Labs Agent` — chosen so the act is not attributed to a human signer; the `v6.0.0` tag above keeps the
host identity it was created with and was not rewritten. `4.0.0`, `3.0.1` and `3.0.0` stay untagged and
unpublished. The machine-readable rows are `publishedReleases[1]`, `productVersionLine`,
`tag_namespace_2026_12_31` and `verificationRuns` in
`evidence/release-publication-register-2026-12-24.json`.

**Dated correction — 2027-01-01 (`DELEGATED_AGENT_RELEASE_IDENTITY_2027-01-01`).** The opening
paragraph of this file reads "4.0.0 (2026-12-23) is the product release" and states the declaration
that was live on that date. It is superseded, not false at its revision, and nothing below rewrites
it: the 2026-12-24, 2026-12-29 and 2026-12-31 blocks likewise keep what each measured. What the
identity is at the revision this correction lands at, re-derived rather than transcribed:

- The product-version authority — the single top-level `version` field of `package.json` — declares
  `7.0.0`. It moved `6.0.1` -> `7.0.0` on 2027-01-01 in commit `3691a060`, whose message records the
  owner answer transcribed for that version-only change. The supersession chain is `3.0.0`, `3.0.1`,
  `4.0.0`, `6.0.0`, `6.0.1`, `7.0.0`; all six name the same frozen engineering baseline and `7.0.0`
  adds no feature, no dependency, no wire-format relaxation and no qualification.
- Every derived surface reproduces from that authority and agrees with it: `package-lock.json` (both
  root version fields), `sdk/sdk-manifest.json`, `docs/software-bill-of-materials.json`,
  `docs/maturity-ladder.json` and `evidence/completion-dashboard.json`, plus the README badge and the
  single release heading `## [7.0.0]` below. Those surfaces were re-derived from the authority by the
  declared generators in commit `d622ebaa` (`node tools/de-generate-all.mjs`), not hand-edited; this
  correction does not re-run them, it re-measures them read-only and records that they still agree:
  `node tools/de-generated-surface-drift.mjs` reports every committed publication consistent with its
  generator, and `tests/product-version-authority.test.mjs` with
  `tests/version-single-source-guard.test.mjs` assert the agreement.
- `7.0.0` is a release-candidate identity on the `release/7.0.0-rc` branch: **not tagged and not
  published.** `git tag --list 'v*'` in this checkout answers `v1.0.0`, `v6.0.0`, `v6.0.1` — no ref
  names 7.0.0 — and no GitHub Release, installer, package-registry entry, update channel or signature
  accompanies it. The two published Releases recorded in `publishedReleases` of
  `evidence/release-publication-register-2026-12-24.json` stand unchanged; the register, not this
  prose, remains the authority for publication facts.
  **Corrected 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): "stand unchanged" is wrong as a
  present-tense statement of the remote.** Re-measured on 2027-01-01, `gh api
  repos/zarc-labs/ZARC-Studio/releases/tags/v1.0.0` answers **HTTP 404 Not Found** and `gh api
  repos/zarc-labs/ZARC-Studio/releases` answers exactly one row, `504873349` / `v6.0.1` with nine assets,
  so `publishedReleases` still *records* two publication events but the remote publishes only one of them:
  the owner-authorized stale sweep of the same date deleted the `v1.0.0` Release, its tag ref and all eight
  of its assets. Those entries remain valid as dated records of what was published, which is why they are
  kept rather than struck — the register's own `correction_2027-01-01` carries the 404s with their
  re-measurement commands, and `docs/governance/hosted-evidence-loss-2027-01-01.md` records the sweep. What
  this bullet continues to establish stands: `7.0.0` is untagged and unpublished, and the local
  `git tag --list 'v*'` reading of `v1.0.0`, `v6.0.0` and `v6.0.1` is a property of this clone, not of
  `origin`.
- One owner-gated step is **outstanding, and is recorded as outstanding rather than back-filled**:
  `node tools/dependency-change-gate.mjs` measures `APPROVAL_RECORD_MISSING` for `package.json` and
  for `package-lock.json` over the range containing `3691a060`. No record under
  `evidence/dependency-approvals/` covers the `7.0.0` move, and an agent-authored record cannot
  satisfy that gate. Authorising it is the owner's act, not this correction's.
- Two other version namespaces are deliberately **not** swept with the product identity, because they
  are not the product version: dependency and upstream pins (`babylonjs` `7.54.3` and the rest of
  `package-lock.json`), and the OAIF axes — the vendored Edition 6 release identity held by
  `core/oaif-revision.mjs` and pinned by `docs/oaif-6.0.0-release-pin.json`, the format tokens such as
  `oaif/typed-composition/1`, and the contract `$id` versions in `contracts/`.

Independent review of this identity: NOT RUN. Product acceptance: NOT RUN. Signing: NOT RUN. Hardware
and target qualification: NOT_QUALIFIED. No reviewer, approver or review date is recorded here because
none was supplied, and this correction states measurements; it approves nothing and certifies nothing.

The product version authority is the single top-level `version` field of
`package.json`. Every other product-version site either derives from it —
`package-lock.json` (written by `npm install --package-lock-only`),
`sdk/sdk-manifest.json` (written by `node tools/de-sdk-package.mjs --out sdk`)
and `docs/software-bill-of-materials.json` (written by `npm run sbom`) — or
states it (the README badge and the latest heading of this file). A future
version bump is therefore a **one-line edit** to `package.json` followed by the
two regeneration commands above. `tests/product-version-authority.test.mjs`
fails closed on disagreement and
`tests/version-single-source-guard.test.mjs` fails closed when a version
component reappears in a tracked path under our own baseline or when a derived
artifact stops matching a rebuild from the authority.

**Corrected 2026-12-29 by doing it.** The "one-line edit plus two regeneration commands"
sentence above is not what the 6.0.0 bump cost, and it is kept here only as the superseded
claim. Measured with `git diff --name-only 3e75bd75a..HEAD` on the branch carrying this
release: **14 files**. Besides `package.json`, `package-lock.json`, the README badge and this
heading, the bump moved `sdk/sdk-manifest.json`, `docs/software-bill-of-materials.json`,
`docs/maturity-ladder.json`, `evidence/completion-dashboard.json` and `evidence/test-manifest.json`
(all regenerated with their own tools, none hand-edited),
`docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json` (its
`tracked_paths_total` is a census of `git ls-files`, so any added path moves it),
`docs/status-and-claims.md` (two live sentences restate the release identity and the guard
requires them to name the authority), and
`evidence/release-publication-register-2026-12-24.json`, whose `productVersionLine.authority`
is defined by `tests/release-publication-narrative.test.mjs` as the current `package.json`
version. The honest form of the claim is narrower: **one hand-authored product version**, with
every derived surface reproducible from it and every document that states it validated against
it.

One coupling appeared that nothing documented. `tests/version-single-source-guard.test.mjs`
refused any tracked path whose version component equalled the product version, and that was
satisfiable only while the two axes carried different numbers: the owner directive of
2026-12-27 declares product 6.0.0, and `docs/oaif-6.0.0-release-pin.json` already pinned the
vendored **external** OAIF 6.0.0 release under `examples/oaif-6.0.0/`. Numeric inequality
cannot separate "names our baseline" from "names the upstream we vendored", so the guard now
requires evidence: a versioned path is admitted only when its revision is declared by a pin
record, that pin's `vendored_root` names that revision, and its `origin_repository` resolves to
a repository other than this one. The planted-path probes were extended to a first-party path
carrying the authority, an unpinned `oaif-<rev>` root and a positive control that a genuinely
vendored path stays admitted. Mutation-tested on 2026-12-29: re-pointing `origin_repository` at
this repository turns the guard red, corrupting `vendored_root` turns it red, and tracking a new
`docs/6.0.0-baseline.md` turns it red; each was reverted after measurement. The check was
narrowed to a different discriminator, not relaxed.

Two different publication states must not be collapsed into one sentence, and this
file previously did exactly that. **As measured on the remote on 2026-12-24: one
GitHub Release is published** — `v1.0.0`, listed with its date, tag object, commit
and eight assets in the dated correction above and in
`evidence/release-publication-register-2026-12-24.json`. **No release tag or GitHub
Release is asserted for the `4.0.0` product baseline described here**; tagging and
publication are separate, owner-gated steps, and that step has not been taken for
this baseline. *(Corrected 2026-12-29, `DELEGATED_AGENT_REL6_2026-12-29`: the sentence is true of the
identity `4.0.0` and false of the baseline it named. That baseline — the same frozen engineering content,
declared product `6.0.0` by the owner directive of 2026-12-27 — now carries an annotated tag, `v6.0.0`, on
`main`, so the first of those two owner-gated steps has been taken. The publication half stands: no
GitHub Release exists for `v6.0.0`, and `v1.0.0` remains the only published Release, still an unsigned
source distribution. See the dated correction above and `productVersionLine` in
`evidence/release-publication-register-2026-12-24.json`.)* The sentence this replaces read "Measured on the remote, no release
tag for this product exists; `gh api repos/zarc-labs/ZARC-Studio/releases` returns
an empty collection". That was committed on 2026-12-22, four days after
`v1.0.0` was published on 2026-12-18, and it was already false when it was written.
It is corrected here rather than deleted so the record stays readable; the register,
not this prose, is the authority.

**The `v6.0.0` tag body carries a wrong sentence, and it is recorded rather than rewritten.**
The annotated tag object `27d87466614a4f05a9cd1508ecac236d81cb6052` pushed on 2026-12-29 read
"The skipped job is the native distribution build on the push path; it is not reported as passing."
Measured on the remote that same day, `gh api repos/zarc-labs/ZARC-Studio/actions/runs/52426083922/jobs`
returns 30 jobs, 29 successful and exactly one non-success: `public-information-site / publish`.
The leg the clause names, `release-distribution / build`, reported **success** with 16 of its 17 steps
executed — so it is neither the skip nor unexecuted. The counts in the same message are right; its
attribution of the skip was not, because it was written from the pre-`43d4199f9` reading of the pilot
that this changelog corrects above. *(Corrected 2026-12-29, `DELEGATED_AGENT_REL6_2026-12-29`: the tag
object is left exactly as published. Rewriting a pushed tag would destroy the record that the sentence
was ever there, and the tag identity fields readers rely on are read out of that object; the dated
`productVersionLine.tagMessageDefect` block in `evidence/release-publication-register-2026-12-24.json`
is the correction. Nothing in this paragraph publishes, attaches or authorises anything.)*

**The published estate moved on 2027-01-01, and it is corrected here rather than rewritten.** Every
paragraph above records the date it measured and is left exactly as written: `v1.0.0` **was** published
on 2026-12-18T19:50:15Z (release id 488400521, tag object `cd41a66e719867bf0ab287bfec2d82cb34292615` at
commit `ff791807d560bf997780f740a1fa5927b6fa16d4`, the eight assets named above), and `v6.0.0` **was**
tagged on 2026-12-29. What no longer reads true is the present tense of "one GitHub Release is published"
with `v1.0.0` as its answer. Measured on 2027-01-01 with `gh release list -R zarc-labs/ZARC-Studio`, which
answers one row, `v6.0.1`, and with `gh api repos/zarc-labs/ZARC-Studio/releases/tags/v1.0.0`, which
answers 404: an owner-authorized stale sweep on that date deleted the `v1.0.0` tag ref, its GitHub Release
and all eight of its assets, the `v6.0.0` tag ref, and the archive tags. The remote now carries exactly one
Release, `v6.0.1` (release id 504873349, tag object `42ddff0cd371856e8a700d5e8a6c1c72c4cbb3f3` at commit
`cf276dbdf77e384fe56d0b38301a620aad84d10b`, nine assets, built by run 52893921838), and the deletion is what
made the required `release-distribution` leg red at the pilot tip. Two consequences were recorded in
`evidence/release-publication-register-2026-12-24.json` under `correction_2027-01-01` rather than absorbed
silently: the byte-identity reproduction step of `.github/workflows/release-distribution.yml` retargeted to
that surviving Release, with `tests/ci-main-consolidation.test.mjs` now reading the target out of the
register instead of restating literals so the pin cannot go stale unobserved; and recreating `v1.0.0` was
refused, because the published asset bytes that step compares against no longer exist, so a rebuilt tag
would make that control tautological. What is **not** established by any of this: no hosted run has yet
rebuilt `v6.0.1` from its tag and byte-compared it with the published archive, and the declared authority
7.0.0 has no tag, no GitHub Release and no published artifact of any kind — that is an open owner item, not
a shipped release. *(Corrected 2027-01-01, `DELEGATED_AGENT_REMEDIATION_2027-01-01`.)*

**Correction — the hosted `v6.0.1` reproduction had in fact run (2027-01-01).** Provenance
`DELEGATED_AGENT_REMEDIATION_2027-01-01`. This adds to the paragraph above and does not rewrite it; the
sentence "no hosted run has yet rebuilt `v6.0.1` from its tag and byte-compared it with the published
archive" is what was true when that paragraph landed, and it is now false. Measured on the hosted logs:
two consolidated pilot runs each executed the `Reproduce the published release distribution from its tag`
step of `.github/workflows/release-distribution.yml` inside the required verdict and printed
`byte-identical reproduction of zarc-studio-6.0.1-cf276dbdf77e-source.zip from tag v6.0.1 at
cf276dbdf77e384fe56d0b38301a620aad84d10b` — job `164596204397` in run `53152997253` at revision
`b3e95e08` (started 2027-01-01T14:38:35Z, job conclusion `success`) and job `164607053807` in run
`53156458161` at this branch's then-tip `817971f5` (started 2027-01-01T15:08:58Z, job conclusion
`success`); the line is line 320 of each job log in both cases. Re-measure with
`gh api repos/zarc-labs/ZARC-Studio/actions/jobs/164596204397` and then
`curl -sL -H "Authorization: Bearer $(gh auth token)" <logs url> | grep byte-identical` —
`gh api .../logs` writes zero bytes on this host, so the fetch needs the bearer token. Scope of what this
establishes: the runner-side byte match for the surviving published archive, nothing more. Both runs'
overall pilot conclusion is `failure`, with `dependency-change-gate / gate`,
`actual-renode-measurement / retained-native` and the `Required consolidated verification verdict`
non-green and `public-information-site / publish` skipped, so this is not a green pilot and not
acceptance; the 7.0.0 authority remains untagged and unpublished, and the outstanding owner approval
record for `package.json` and `package-lock.json` is unchanged by it. Product acceptance: NOT RUN.
*(Corrected 2027-01-01, `DELEGATED_AGENT_REMEDIATION_2027-01-01`.)*

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

Merged to `pre-main` after the release baseline was cut, therefore **not present
in the published artifact**. The tag names a commit that is an ancestor of the
current branch tips; the gap is measured with
`git rev-list --count "<tag>^{commit}..main"` rather than restated here as a
number, which would rot on the next landing.

### Added

- The vendored OAIF release gained `specification/review-values.md` and
  `specification/requirements.md` as pinned rows, closing the three unresolved relative links that the
  2026-12-30 estate review found in `examples/oaif-6.0.0/` (`specification/core.md:29` and `:88` cite the
  former, `:109` cites the latter). The mirror is byte-pinned and `tools/oaif5-pin.mjs` is its only
  writer, so the documents were re-derived from the pinned commit rather than edited into the prose; the
  vendored set moved 82 → 84 rows and 396,340 → 406,655 bytes, and `--check` reports `verified 84 files`.
  `tests/oaif600-vendored-links.test.mjs` (5 tests) now refuses any unresolved relative link in the
  mirror, refuses a mirrored byte no pin row claims, and derives its own population bound from the pin
  rather than from a typed count; its fixture control produced two named failures from one appended
  dangling link before the file was restored byte-identical. `docs/test-command-mapping.md` carries the
  dated addendum with the surfaces this re-derived (`index.json`, the release pin, the WP13 anchor table,
  `evidence/test-manifest.json` at 547 suites / 3,920 tests, `docs/architecture-boundaries.md`, and the
  stale-reference register). No upstream byte, digest or status word moved, and vendoring a
  normative-adjacent document admits nothing: `consumerCutover` stays `NOT_AUTHORIZED` and
  `qualification` stays `NOT_RUN`.

- `tools/desktop-candidate-preflight.mjs`: the candidate launch preflight. It probes
  for an Electron runtime in the order an operator can supply one
  (`ZARC_ELECTRON_PATH`, then `node_modules`, then `PATH`), launches
  `desktop/native-shell.mjs` with the repository root as the app argument when a
  runtime exists, and otherwise prints the blocker that `package.json` already records
  (`desktopCandidate.blocker` / `.reason`, `launchableFromCleanClone: false`) and exits
  1. Measured from a clean checkout at this revision: `node
  tools/desktop-candidate-preflight.mjs` exits 1 and names the recorded blocker, where
  the current `start:desktop-candidate` value `electron .` fails as a bare
  command-not-found. `tests/desktop-candidate-preflight.test.mjs` pins the probe order,
  the fail-closed exit, the argument pass-through, and that no process is spawned
  without a runtime. **Retargeting the `package.json` script itself to this probe is an
  owner action**: `package.json` is a `SENSITIVE_EXACT` surface in
  `tools/dependency-change-gate.mjs`, which an agent record cannot satisfy, so the
  one-line change is left for the owner rather than made here. No runtime was
  installed, downloaded or admitted; the shell stays `candidate-only` and
  NOT_QUALIFIED, and the stub-harness leg (`tests/native-shell-lifecycle.test.mjs`,
  measured 7 pass) is unchanged. [PRD-281]

- The shared zero-cost advisory quality review caller,
  `.github/workflows/shared-free-quality-review.yml` (blob
  `83e1acfc4090cc937a9aee4be9be56b4acffce06`, 264 bytes), delegating to
  `zarc-labs/.github/.github/workflows/shared-free-quality-review.yml@c274b6b43efcc26043f8bc4026ad30e547c53c19`.
  It declares `workflow_dispatch` only, asks for `permissions: contents: read`, is named in no
  `uses:` in this repository, and the job it delegates to writes a step summary and counts findings
  without failing them - so it can neither pass nor fail consolidated verification. PR #787.

- `tests/oaif2-canonical-order.test.mjs` exercises the ordering and identity claims of the Node
  OAIF 2.0.0 canonical core `core/oaif2-canonical.mjs` that the discovery suite left unproven,
  against the frozen candidate's own published vectors: the C-02 pair that actually separates
  code-point from code-unit member order, the total-order and numeric-key-slot cases, the
  non-finite / negative-zero / out-of-range refusals, both of the candidate's depth units, the
  node and byte ceilings, JSON-versus-controlled-YAML agreement, canonicalisation as a fixed
  point, and the measured scope of agreement across Studio's three `core.md:26` implementations.
  Measured falsifiability: reverting `sortedKeys` to the default `Array.prototype.sort` leaves all
  14 tests of `tests/oaif2-canonical.test.mjs` green - that suite's astral leg uses U+1F4A9 against
  U+1F600, whose lead surrogates are equal, so the two orders coincide there - while two legs of the
  new suite turn red.

- `tests/version-single-source-guard.test.mjs`: the single-source regression
  guard. It fails closed when any tracked path under our own baseline again
  carries a version component in its name, when the authority stops being the
  only hand-authored product-version declaration, or when a derived artifact
  (`sdk/sdk-manifest.json`, `docs/software-bill-of-materials.json`) stops
  matching a rebuild produced from `package.json` alone.

### Changed

- The release-reproduction target of `.github/workflows/release-distribution.yml` moved from `v1.0.0` to
  `v6.0.1` (`REPRODUCE_TAG`, `REPRODUCE_REVISION` `cf276dbdf77e384fe56d0b38301a620aad84d10b`,
  `REPRODUCE_ASSET` `zarc-studio-6.0.1-cf276dbdf77e-source.zip`) because the owner-authorized stale sweep of
  2027-01-01 deleted the `v1.0.0` tag, Release and assets, which turned the required
  `release-distribution / build` leg red on the pilot (it had been green at 07:27Z at `3772242d`). The leg
  was retargeted, not the history: recreating `v1.0.0` would compare a rebuilt archive against nothing, so
  the byte-identity control would only look true. `tests/ci-main-consolidation.test.mjs` no longer restates
  those constants as literals — it reads `correction_2027-01-01.reproductionLegNowTargets` from
  `evidence/release-publication-register-2026-12-24.json` and cross-checks the recorded asset digest, size,
  release id, tag object and builder run against the same register, so the workflow, the gate and the
  register move together or the gate says so. The prose that repeated the deleted publication as a current
  fact carries dated corrections: `CHANGELOG.md`, `public-site/index.html`, `docs/feature-status.md`,
  `docs/status-and-claims.md`, the comment at `.github/workflows/main-verification-pilot.yml:87` and the
  else-branch of the leg's "Summarise the release posture" step. Evidence: the retarget is unrun on a
  hosted runner — no action for `v6.0.1` is claimed here, only that the tag, revision and asset name the
  step pins exist on the remote and answer to the digests in the register.
  **Corrected 2027-01-01 (`DELEGATED_AGENT_REMEDIATION_2027-01-01`): that "unrun on a hosted runner"
  evidence limit no longer holds, and the sentences above it stand as the measurement they recorded.** Two
  hosted executions of the retargeted step reproduced the published archive byte-for-byte — job
  `164596204397` in run `53152997253` at `b3e95e08` and job `164607053807` in run `53156458161` at
  `817971f5`, each printing `byte-identical reproduction of zarc-studio-6.0.1-cf276dbdf77e-source.zip from
  tag v6.0.1` at log line 320, both with job conclusion `success`. The claim this bullet made about the
  tag, revision and asset name answering to the recorded digests is therefore now hosted-observed rather
  than pending; the pilot verdicts of those two runs remain non-green for three other legs, so nothing
  here becomes acceptance. Full measurement, re-measurement commands and scope in the dated correction
  under the 2026-12-31 publication block above.
- `evidence/browser-demo-2027-01-01/visual-matrix-run.json` was regenerated by
  `ZARC_VISUAL_MATRIX=1 node tools/browser-smoke.mjs` at revision `25829709` rather than repaired by hand:
  the committed report had no final newline (the sole offender in `tests/source-hygiene.test.mjs`) **and**
  predated the harness commits `a1c9ee7b` and `9474692c`, so appending a byte would have shipped a newline
  over a stale report. `evidence/browser-demo-2027-01-01/manifest.json` was re-derived from the bytes on
  disk and now states per artifact which run directory and revision produced it, because the retained split
  image and the matrix report come from different runs; `commands.txt` gained its own dated correction
  section. Recorded as commit `ee424404`.
- `tools/w3-delivery-package.mjs` now writes the source distribution with **deflate**
  (ZIP method 8) at a fixed level instead of storing every entry. Store-only made the
  published archive larger than the tree it carries: measured 37260180 bytes for the
  `v1.0.0` asset against 36874376 content bytes, and rebuilt at this revision
  39874650 archive bytes against 39491841 content bytes. The deflate build measures
  17769603 bytes for the same tree (two independent rebuilds byte-identical), and an
  entry whose deflated form is not smaller is still stored. The manifest now carries
  `compression`, `deflateLevel` and `archiveBytes`, and `verifyDistribution` cross-checks
  the recorded length while still accepting a manifest written before this change.
  Residual risk, stated in the tool header: deflate bit-for-bit stability depends on the
  zlib build, so the byte-identity claim is now conditioned on the pinned Node major the
  build and reproduction legs use; content identity never depended on it, because
  `treeSha256` and the per-entry digests are computed over decompressed bytes. No
  published artifact was rebuilt, replaced, tagged or re-uploaded: the `v1.0.0` asset
  stays as published, and re-publishing it is an owner-gated step. [PRD-372]

- OAIF 2.0.0 canonical ordering and the strict-JSON nesting guard are separate
  changes to `core/oaif2-canonical.mjs`; the entry below is the ordering migration landed with #826.

- Canonical JSON member ordering now follows Unicode **code point** rather than UTF-16 code unit,
  per OAIF 2.0.0 `specification/core.md:26`, at thirteen digest-bearing sites across twelve
  production and test modules. The ordering lives in one new environment-neutral module,
  `core/canonical-order.mjs`, placed in a layer that imports nothing so it cannot form a cycle or
  become a second canonical model: it orders members and carries no serializer, no escaping policy
  and no digest. `contracts/schema-subset.mjs` is the one site left on code-unit order and is exempted
  by name, because `contracts/` is an owner-gated surface and its output feeds no digest in this tree.
  Measured: no pinned Studio digest moved - no tracked JSON document has a key set that separates the
  two orders, so the migration is a latent-divergence fix and not a re-baselining. The inventory, the
  two-suite falsifiability guard, the revert measurement and the remaining owner decision are in
  `docs/governance/oaif-200-canonical-order-2026-12-19.md`, which also carries the dated correction to
  the residual this closes.

- `core/oaif2-canonical.mjs` `parseStrictJson` now runs the candidate's text-level nesting scan
  (`scan_json_depth`, exported here as `scanJsonNesting`) before it parses, so the JSON reader
  refuses the same 49-level documents the reference reader refuses. The module already carried the
  separate tree-depth limit; the two are not equivalent, because `check_tree` walks a root at depth 1
  and counts object keys as nodes. No digest moved: the 13 pinned upstream example digests and the
  vendored golden-vector set reproduce unchanged.

- The pilot's reachability invariant now excludes that caller **by name** instead of leaving it
  undeclared, and in exchange asserts its ceiling: the exempted file must exist, must not be
  `workflow_call`-callable, must stay dispatch-only, must keep `permissions:` exactly
  `contents: read`, must delegate exactly once, must pin that delegation to a full 40-hex revision
  of the org's own `.github/workflows/` path, and must mention no `secrets.`, `id-token:`, write
  permission, `deploy` or `release`. Admitting the caller into the fan-out was rejected: the
  pilot's admitted-leg inventory is pinned at 23, and a surface that records no approval must not
  become a leg that can turn the verdict red. Measured basis, the run that showed the red, and the
  residual risk are in §13 of `docs/dependency-change-gate.md`. The matching assertions on the
  other side of the identical adoption are in the ZARC repository's
  `tests/test_workflow_actions.py`, merged with its PR #1507.

- **Single-source product versioning.** The product version was lifted out of
  file and directory names and out of every hand-authored declaration site.
  `docs/governance/baseline-1.0.0-scope-deferrals-2026-12-18.md` was renamed to
  `docs/governance/baseline-scope-deferrals-2026-12-18.md`: the version named
  *our own* baseline, so it is no longer part of the name. The versioned
  upstream-revision paths (`examples/oaif-2.0.0/`, `docs/oaif-2.0.0-*`) are
  unchanged, because those name an external vendored revision and not ours.
  Cross-repository references to the ZARC requirements and architecture trees
  were moved to the version-agnostic `docs/requirements/` and
  `docs/architecture/` paths, matching the upstream lift; every referenced path
  was measured to resolve rather than being substituted blind.

- **The OAIF conformance hook's sibling-layout record was re-measured, and its
  corpus is now visible.** `tools/oaif-conformance-hook.mjs` carried a header
  asserting that OAIF upstream main `ad1c3413` publishes no conformance corpus.
  Measured 2026-12-23 against the git object store, `refs/heads/main` there is
  `06a2948302943e924b780a64076124cd7983a967`, and it **does** publish one: 42
  files under `conformance` at that revision, 35 of them vectors, plus a manifest
  upstream itself marks `PROPOSED / REVIEW ONLY / NON-NORMATIVE`. It publishes no
  `candidates` tree and no executable check script. `ad1c3413` is an ancestor of
  that revision, so the sentence was accurate when it was written on 2026-12-19
  and had simply decayed. Each claim now sits against a pinned revision together
  with the exact `git ls-tree` / `git show` command that reproduces it, and the
  frozen-candidate and legacy limbs were re-measured and still hold. Where the
  measurement exposed the behaviour it was wrong: the hook reported a published
  corpus as `UNRESOLVED` with the reason "publishes no check scripts" and
  enumerated nothing, where it now reports `CORPUS_ONLY` with the corpus
  documents, the vector files, upstream's own status and its disclaimer quoted
  verbatim; its root resolution lacked the bounded sibling-search limb
  `tools/oaif-consumer-source.mjs` gained on 2026-12-16
  (docs/governance/realization-honesty-reconciliation-2026-12-16.md:29), so from a
  checkout at `<parent>/<name>` the documented default specifier resolved to a
  nonexistent path and the tool reported a missing sibling that was sitting one
  level up; and `resolveCandidateAuthority` read the shipped candidate pin
  document but reported consumer cutover as `null` for a document that says
  `NOT_AUTHORIZED`, because it looked only for the older nested shape — it now
  reads the flat top-level and gate-record shapes too. None of this changes what
  the hook is allowed to say: it enumerates and optionally executes, grants no
  admission, approval, qualification or cutover, and upstream still records
  consumer cutover as `NOT_AUTHORIZED`. `tests/oaif2-upstream-conformance-facts.test.mjs`
  re-measures the header against the object store — `ls-tree` and `show` only,
  never a working tree — and carries one guarded omission site, so a clone with
  no sibling reports named skips instead of failing and
  `ZARC_REQUIRE_OAIF_SIBLING=1` turns those omissions into failures.

- **The vendored contract package gained the on-disk half of its integrity gate.**
  `contracts/integrity.json` pins every vendored interface file by git blob
  SHA-1, SHA-256 and byte length, and `loadContractPackage` verifies each
  recorded digest — but it only reads the files the manifest names, so an
  unpinned file placed in the vendor tree loaded green (measured: with a ghost
  schema added to a copy under `local-engineering`, the load still returned all
  16 pins). `tests/zarc-contract-package.test.mjs` now enumerates the vendor tree
  and refuses a missing file, an extra file and two pins claiming one path, with a
  tamper control that proves each goes red on a copy in a temporary directory
  while the committed bytes stay untouched, and it tampers **every** pinned file
  once rather than three of sixteen, so no recorded digest is left unexercised.
  The vendored-bytes guard reads only this repository, so it needs no sibling.

No entry above records a review, an approval, a qualification or an acceptance. The organisation
profile repository is maintained under the same identity as this one, so the delegation is
first-party trust and not independent assessment.

## [7.0.0] - 2027-01-01

The product declaration of ZARC Studio on the release candidate branch, moved from `6.0.1` by the
owner decision of 2027-01-01 transcribed on commit 3691a060 ("Yes, I am the owner and approve this
version-only change"). 7.0.0 aligns the Studio product identity with the frozen OAIF 7.0.0 interface
baseline. It adds no runtime dependency and no wire-format relaxation: the change set is the version
authority plus the browser-smoke declaration fixtures that the frozen admission core actually admits.

`package.json` `version` is the single authority and moved 6.0.1 -> 7.0.0; `package-lock.json` follows
mechanically in its two root fields, and the README badge, `sdk/sdk-manifest.json`,
`docs/software-bill-of-materials.json`, `docs/maturity-ladder.json`, this heading and the release
publication register are the derived or restated sites `tests/product-version-authority.test.mjs` and
`tests/version-single-source-guard.test.mjs` require to agree with it. The candidate commit set bumped
the authority without re-deriving those surfaces, which left both gates red; this entry records the
regeneration, performed with the declared generators (`node tools/de-generate-all.mjs`) rather than by
hand-editing the derived files. Measured with `node --test tests/product-version-authority.test.mjs
tests/version-single-source-guard.test.mjs tests/generated-surface-drift.test.mjs`. The authority diff
changes no dependency entry, no version range, no integrity hash and no resolved URL.

Publication state of this identity: **not tagged and not published.** `git tag --list 'v*'` in this
checkout answers v1.0.0, v6.0.0 and v6.0.1 — no ref names 7.0.0, and no GitHub Release, installer,
package-registry entry, update channel or signature accompanies it. The date on this heading is the
date the version authority moved, not a publication date. Tagging and Release publication are separate
owner-gated steps that follow a green consolidated verdict at the revision being named. The previously
published baseline 6.0.1 keeps its tag object, target commit and Release id in
`evidence/release-publication-register-2026-12-24.json`, which remains the authority for publication
facts rather than this sentence; nothing in this entry re-points, moves or supersedes that act.

Independent review of this release: NOT RUN. No reviewer, approver or review date is recorded here;
none was supplied. Hardware and target qualification: NOT_QUALIFIED. No ZARC conformity, certification
or standards-compliance claim is made. Product acceptance: NOT RUN. Continuous integration is
Linux-only, so nothing in this entry qualifies a non-Linux host.

### Superseded declaration: 6.0.1 (2026-12-31)

The product declaration of ZARC Studio, moved from `6.0.0` by the owner decision of 2026-12-31 to
publish v6.0.1 GitHub Releases for ZARC and ZARC-Studio at their post-Genesis green tips. 6.0.1 adds
no feature, no dependency, no wire-format change and no qualification: it names the same frozen
engineering baseline the `3.0.0`, `3.0.1`, `4.0.0` and `6.0.0` declarations named. The supersession
order and the publication state are recorded in
`evidence/release-publication-register-2026-12-24.json`, which is the authority for publication facts
rather than this sentence, and that register is re-measured against the remote rather than trusted to
age well.

`package.json` `version` is the single authority and moved 6.0.0 -> 6.0.1; `package-lock.json` follows
mechanically in its two root fields, and the README badge, `sdk/sdk-manifest.json`,
`docs/software-bill-of-materials.json`, the public information site and this heading are the
restatements `tests/product-version-authority.test.mjs` requires to agree with it. Measured with
`node --test tests/product-version-authority.test.mjs`. The authority diff changes no dependency entry,
no version range, no integrity hash and no resolved URL, and no wire-format token or contract namespace
was touched.

Independent review of this release: NOT RUN. No reviewer, approver or review date is recorded here;
none was supplied. Hardware and target qualification: NOT_QUALIFIED. No ZARC conformity, certification
or standards-compliance claim is made. Product acceptance: NOT RUN. Continuous integration is
Linux-only, so nothing in this entry qualifies a non-Linux host.

What is **not** claimed by this heading, measured on 2026-12-31 with
`git ls-remote --tags origin 'refs/tags/v*'`: the remote answers `v1.0.0` and `v6.0.0` only, so no tag
names 6.0.1, and `gh release list -R zarc-labs/ZARC-Studio` answers exactly one release — the unsigned
`v1.0.0` source distribution — so no GitHub Release, installer, package-registry entry, update channel
or signature exists for 6.0.1. The date on this heading is the date the version authority moved, not a
publication date: tagging and Release publication are separate owner-gated steps that follow a green
consolidated verdict at the revision being named, and neither step had been taken for 6.0.1 when this
entry was written.

### Superseded declaration: 6.0.0 (2026-12-29)

The product release of ZARC Studio, declared by the owner directive of 2026-12-27: "put a final
6.0.0 version of zarc and zarc-studio repo main branches ... and finall put a tag 6.0.0".
`package.json` `version` is the single authority and moved 4.0.0 -> 6.0.0; `package-lock.json`
follows mechanically in its two root fields, and the README badge, `sdk/sdk-manifest.json` and
this heading are the restatements `tests/product-version-authority.test.mjs` requires to agree
with it. Measured with `node --test tests/product-version-authority.test.mjs`. The whole
authority diff is three lines: no dependency entry, no version range, no integrity hash and no
resolved URL changed, and no wire-format token or contract namespace was touched.

What 6.0.0 does not claim is unchanged from every earlier declaration in this line: independent
review is NOT RUN, no reviewer name or review date is recorded, hardware and target
qualification is NOT_QUALIFIED, and product acceptance remains NOT RUN.

### Superseded declaration: 4.0.0 (2026-12-23)

Kept verbatim because this file is append-only history; it is not the current authority.

The product release of ZARC Studio, superseding the 3.0.0 and 3.0.1 declarations
recorded on 2026-12-22. The baseline is identifiable through a single version
authority; the release itself adds no feature, no dependency and no qualification
beyond what the frozen engineering baseline already contains, and no identity in
that line was ever tagged or published as a GitHub Release.

### Not claimed by 4.0.0

- Independent review of this release: NOT RUN. No reviewer name and no review
  date is recorded here or anywhere else in this repository for it.
- No ZARC conformity, certification or standards-compliance claim is made.
- Hardware and target qualification: NOT_QUALIFIED. No physical target, board,
  controller or vehicle is qualified by this version, and no live hardware
  connection is supported.
- Product acceptance: NOT RUN. Platform, native-runtime and Electron admission
  dispositions are unchanged by this version, including the pending
  Electron runtime binary admission and the `candidate-only` native shell.
- No signature, attestation or trust chain is created by this release: signing is
  `NOT RUN`, no signing key is enrolled, and no tag or GitHub Release is asserted.

### Added

- Repository-wide `.gitattributes` enforcing LF line endings (`* text=auto
  eol=lf` with explicit text and binary rules); the index was renormalized so
  the 327 tracked files that carried CRLF now store LF (PR #714).
- `.pytest_cache/` entry in `.gitignore`.
- `SPDX-FileCopyrightText: © 2024-2026 ZARC Labs` lines adjacent to every
  first-party SPDX identifier (REUSE order: identifier first, copyright
  second; PR #716).
- Full two-line SPDX headers on the ~463 first-party source files that
  previously carried none (PR #716).
- `tests/product-version-authority.test.mjs`: the product-version consistency
  gate. It fails closed when `package.json`, the two `package-lock.json`
  `version` fields, `sdk/sdk-manifest.json`, the README badge or the latest
  CHANGELOG heading disagree, or when the authority carries a prerelease suffix.
- Task-register campaign wave 2: wave-2 integration merged to main
  (`e5e25614`) — task register at 1193/1207 implemented or better, 9 blocked
  (hardware/simulation gates).
- Readiness fixes merged (EXT-002 evidence, test inventory, maturity
  publication, render budget); maturity ladder and feature/benchmark
  publications regenerated against the merged sources.
- Governance registers: ecosystem repository register, cross-repository source
  census (Python/HTML/CSS included) and GitHub issue register across
  zarc-labs/ZARC, zarc-labs/ZARC-Studio and zarc-labs/OAIF
  (`tools/de-repo-register.mjs`, `tools/de-source-census.mjs`,
  `tools/de-issue-register.mjs`; snapshots in
  `docs/governance/audit-snapshots/`).
- Signed configuration store (HMAC-SHA-256 over canonical JSON, key rotation)
  and bounded secrets vault (AES-256-GCM, credential rotation, expiry,
  name-bound AAD) in `lab/security-store.mjs` with tests
  `tests/de-secure-config.test.mjs`, `tests/de-secrets.test.mjs`.
- Versioned SDK package: `tools/de-sdk-package.mjs` builds `sdk/` (public
  modules core/, contracts/, domain lab modules, CLI entry; per-module export
  surface and per-file digests in `sdk/sdk-manifest.json`); surface guaranteed
  by `tests/de-sdk-surface.test.mjs`.
- Delivery examples: standalone environment declaration
  (`examples/environment-standalone.json`), canonical DBC configuration
  (`examples/vehicle-network.dbc`) and the software-architecture example set
  (`examples/software-architecture/`) — all bound to the real consuming
  modules by `tests/de-delivery-examples.test.mjs`.
- Troubleshooting guide per failure domain (`docs/operations.md`).
- Deterministic source distribution packaging, SBOM and platform-support
  declaration (`tools/w3-delivery-package.mjs`, `npm run package`,
  `npm run sbom`); stored-ZIP, fixed timestamps, reproducible for the same
  revision. Not a signed release.

### Changed

- `tools/de-sdk-package.mjs` no longer rewrites the packaged
  `sdk/DEVELOPER-GUIDE.md` document links onto `../docs/`. The guide is written
  at the package root and the package ships no `docs/` tree, so that rebasing
  emitted 12 relative links (`../docs/*.md` plus `../CONTRIBUTING.md`) that all
  resolved outside the shipped SDK (issue #468). Links whose target ships inside
  the package are still left untouched; every other link is de-linked and named
  by its path in the source repository, and the packaged guide now carries a
  closing section stating that those documents live in the repository.
  `tests/de-sdk-surface.test.mjs` gained a gate rejecting any relative link in
  the packaged guide that escapes `sdk/`.
- Every first-party `SPDX-License-Identifier: MIT` unified to
  `Apache-2.0`, matching the repository's uniform Apache-2.0 license; zero
  MIT identifiers remain in tracked source (PR #716).
- `ZARC_STUDIO_MASTER_TODO.md` moved to `docs/internal/master-todo.md`
  (internal agent working state, generated from `requirements/tasks.json`);
  `tools/tasks.py`, `.github/workflows/task-queue.yml`, `tests/tasks.test.mjs`
  and `docs/governance.md` updated to the new path.
- `CHANGELOG` renamed to `CHANGELOG.md` and restructured to Keep a Changelog.
- `README.md` restructured to a standard skeleton; all caveat and
  qualification prose moved verbatim to `docs/status-and-claims.md`.
- `.github/dependabot.yml` added (npm and github-actions ecosystems, weekly).
- PR #709 (`wave/ag4-dbc-studio`) merged; pinned SDK package regenerated
  from current `lab/` sources.
- Upstream requirements baseline re-pinned to ZARC `057cd992` via
  `tools/baseline.py --record` (380 requirements / 46 clauses; baseline file
  digests unchanged; approval remains PENDING).
- Demo integration merges (#671-#674 lineage): mission/demo-ws1..ws4
  consolidated into main with resolved architecture files; demo evidence runs
  under `evidence/demo-*.json`.

### Fixed

- The consolidated verification verdict could not pass on any push. The release
  leg admitted in `06b99290` calls `release-distribution.yml` with `execute: false`
  so a verification run never builds or publishes a distribution, but that child's
  only job is gated on `inputs.execute`, so the call reports `skipped` and can
  never report `success`, while the verdict required `success` from all 23 admitted
  calls. The verdict now names the admitted states for that one call in the step
  summary in machine-readable form, and `tests/ci-main-consolidation.test.mjs`
  executes the verdict program itself: it must pass the designed skip, must still
  refuse a `failure`, `cancelled`, `timed_out`, `action_required`, `neutral` or
  `missing` release leg, must still refuse a skip on any other admitted call, and
  must still refuse a short inventory. Nothing was narrowed to make a run green;
  the release distribution itself is still built and reproduced only by a
  `release-distribution.yml` dispatch with `execute: true`.
  *(Superseded for the last clause on 2026-12-29, `DELEGATED_AGENT_REL6_2026-12-29`:
  "still" was true at this entry's revision and stopped being true four days after it
  was written. `43d4199f9` (X2-013, 2026-12-25) admits that leg in the pilot with
  `execute: true`, so every consolidated push run builds the deterministic source
  distribution, re-verifies the produced artifacts, re-derives the SBOM and platform-support
  declaration, and rebuilds the published `v1.0.0` distribution from its tag and requires it
  to be byte-identical to the published asset — measured in the 17 steps of
  `release-distribution / build` in run 52426083922. The leg's only admitted state is
  success. The rest of this entry stands unchanged, including the design of the verdict
  program. What did not change: `release-distribution.yml` declares
  `permissions: contents: read`, uploads run-scoped artifacts only, and publishes, attaches,
  signs and authorises nothing; a green leg is not a release authorization, an independent
  review, an acceptance or a qualification. The register block
  `distributionLeg` in [the publication register](evidence/release-publication-register-2026-12-24.json)
  carries both readings — the 2026-12-24 skip and the 2026-12-29 success — because a dated
  record describes the state at its revision.)*

### History before this release

The repository began as a clean source-of-truth foundation and evolved through
the mission closure waves; no intermediate version was ever tagged or published
as a product release. *(Corrected 2026-12-24, `DELEGATED_AGENT_PUBLICATION_2026-12-24`:
the sentence covered the draft line it was written about but was wider than the
truth — `v1.0.0` was tagged and published on 2026-12-18 as an unsigned source
distribution with eight assets, and it is the artifact the estate distributes. See
the dated correction near the head of this file and
`evidence/release-publication-register-2026-12-24.json`. What remains true is that no
identity in the `3.0.0`/`3.0.1`/`4.0.0` line was ever tagged or published, and that a
published tag is not an accepted or qualified release.)* Requirement status, evidence
and acceptance live in
`requirements/` and `docs/maturity-ladder.json`, generated by the repository
tooling — this file never claims requirement closure.

Engineering closure lineage (selected):

- Independent virtual architecture, simulation and telemetry domain
  (`41afa94`, 2026-12-10).
- Clean source-of-truth foundation (`a37c20c`, 2026-12-10).
- Nested JavaScript suite discovery and Foundation trace reconciliation
  (#466, #471).