# Hosted evidence objects deleted by the 2027-01-01 stale sweep

Token: `DELEGATED_AGENT_REMEDIATION_2027-01-01`
Lane: `studio-release-candidate`. No reviewer, approver or review date is recorded here; none was
supplied. Every row below is a command run on 2027-01-01 against `github.com/zarc-labs/ZARC-Studio`
with `gh` authenticated as the repository owner account, plus the run identifiers it came from. This
record changes no workflow, no assertion and no register entry; it is a dated observation of hosted
state, appended because the estate's published history is append-only.

## Why this exists

The owner-authorized stale sweep of 2027-01-01 deleted remote objects that this repository's
verification legs address **by value**. `evidence/release-publication-register-2026-12-24.json`
section `correction_2027-01-01` already records the first of them (the `v1.0.0` tag, Release and its
eight assets, and the `v6.0.0` tag). Two further objects have since been measured as gone, and one of
them turns a required pilot leg red for a reason no code change caused. The sweep is also still
running, so the set below is a snapshot, not a closed list.

## Measured

| # | Claim | Command | Observed |
| --- | --- | --- | --- |
| 1 | The historical native-firmware run still exists and is green | `gh api repos/zarc-labs/ZARC-Studio/actions/runs/48842832341` | `completed` / `success`, created `2026-12-11T18:02:08Z` |
| 2 | …and it now carries **no** artifacts | `gh api repos/zarc-labs/ZARC-Studio/actions/runs/48842832341/artifacts` | `total_count: 0` |
| 3 | The artifact the leg pins by id is gone | `gh api repos/zarc-labs/ZARC-Studio/actions/artifacts/16555501466` | HTTP 404 `Not Found` |
| 4 | The run that built the surviving published Release is gone as a record | `gh api repos/zarc-labs/ZARC-Studio/actions/runs/52893921838` | HTTP 404 `Not Found` (the Release itself, id 504873349 / `v6.0.1`, is intact with 9 assets — see measurement 6) |
| 5 | The leg was green and then red across two pilot runs of the same branch, with no commit to the leg between them | `gh api repos/zarc-labs/ZARC-Studio/actions/runs/53145754360/jobs` at `25829709`, dispatched 13:34:14Z; `…/runs/53152997253/jobs` at `b3e95e08`, dispatched 14:38:12Z | `actual-renode-measurement / retained-native`: **success** in the first, **failure** in the second at step 4 "Fetch digest-pinned successful actual native firmware evidence" (job 164596203666), log line `gh: Not Found (HTTP 404)`, job wall time 9 s |
| 6 | The published bytes the release leg reproduces are still there | `gh api repos/zarc-labs/ZARC-Studio/releases/tags/v6.0.1 --jq '.assets[]|select(.name|endswith("-source.zip"))|{name,size,digest}'` | `zarc-studio-6.0.1-cf276dbdf77e-source.zip`, 19 318 530 B, `sha256:8f4289020dbf17fde1a078bfd6cafd660a183e2ae90a5f454ebb0af51f7e68e6`; `release-distribution / build` passed in 20 s in run 53152997253 |
| 7 | Nothing in this repository retains the lost bytes | `grep -rn 32389f0e84b46855b3e8437cae4e2e40bdac0660e20232a089b04d03a896fa84 .` (excluding `.git`, `node_modules`) | one file: `.github/workflows/actual-renode-measurement.yml` — the digest appears only as the value the leg compares against, never as a checked-in artifact |

## What this breaks, stated exactly

`.github/workflows/actual-renode-measurement.yml:33-38` fetches run `48842832341`, requires
`conclusion=="success"` and `head_sha=="86a52f2dfc204dade24d6b76176db6a577d546fb"`, then fetches
artifact `16555501466`, requires `expired==false` and the digest above, downloads its zip, and
re-verifies it with `sha256sum -c`. Measurements 2 and 3 make that chain unexecutable: the fetch of
the artifact id fails before any test runs. The leg is one of the 29 admitted legs of
`main-verification-pilot.yml`, so the consolidated pilot verdict cannot go green at any revision
until the basis is restored or the owner changes it.

Measurement 7 is the reason this is an evidence loss and not a cache miss. The only copy of the
`studio-native-firmware-evidence` bytes was hosted, and the only in-tree reference to them is the
digest they are checked against. `ZARC_COMMIT: 9800eea6666e…` on line 20 of the same file, and
`docs/zarc-upstream-pin-census-2026-12-24.md:43`, both describe this leg as a *retained-evidence*
leg whose measurement basis is historical; that basis is no longer retrievable from this estate.

## Deliberately not done

- The pinned run id, artifact id and digest were **not** re-pointed at another run. Substituting a
  different run would silently change what the leg proves; the census already names "repository owner,
  only together with the retained run" as the re-anchor owner for precisely this reason.
- No guard was relaxed. `expired==false`, the `# skipped 0` assertion on
  `tests/measurement.test.mjs`, and the `grep -E '^ok …'` on the retained-evidence test name are
  untouched, and this record is not a waiver for them.
- The `v1.0.0` entry in `publishedReleases` was not deleted or re-pointed, consistent with
  `correction_2027-01-01.deliberately_not_done`.
- Nothing was re-published, re-tagged, or re-uploaded to satisfy a gate.

## Owner options, with what each would and would not prove

1. **Re-capture the native firmware evidence** (run the Renode/ZARC firmware batch that produced run
   `48842832341` again, then re-pin run id, artifact id and digest together with `ZARC_COMMIT`). This
   restores a leg that proves conversion of *freshly produced* retained evidence at a stated revision.
   It does not recover the 2026-12-11 measurement, which is gone.
2. **Re-point the leg at surviving evidence and say so in the workflow comment and the census row.**
   Cheaper, but it makes the leg re-verify bytes this estate selected rather than the historical
   capture, and the "actual firmware observation" wording in the job summary would need to change to
   match.
3. **Accept the leg as unsatisfiable and remove it from the admitted set** — requires moving the
   three pinned leg-count sites together (`.github/workflows/main-verification-pilot.yml:196`,
   `tests/ci-main-consolidation.test.mjs:126`, `tests/ci-main-consolidation.test.mjs:443` — the
   latter two moved from the values `AGENTS.md` still cites because 87875d31 edited above them) and is an
   owner decision to reduce coverage, not something an agent should do to obtain a green pilot.

Until one of those is chosen, the honest statement about this capability is: **Studio's actual
native-firmware Renode re-verification is NOT VERIFIABLE at these revisions because the hosted
artifact it re-verifies was deleted on 2027-01-01**; the recorded-capture claims in
`docs/status-and-claims.md:61` and `:89` remain worded as they are because they never claimed fresh
execution.

## Related, already recorded elsewhere

- `evidence/release-publication-register-2026-12-24.json` → `correction_2027-01-01`: the `v1.0.0`
  tag/Release/assets and `v6.0.0` tag deletions, and the retarget of the reproduction leg to
  `v6.0.1`, with the observation that byte identity for `v6.0.1` is *not yet observed hosted*.
- Measurement 4 adds to that correction: the `builtByRun 52893921838` value in the register's own
  `v6.0.1` entry now names a run record that no longer exists remotely, so the "downloaded from the
  actions artifact endpoint and uploaded to the Release unchanged" detail in `builtByRunDetail`
  cannot be re-derived from the remote. The published Release, its tag object, its target commit and
  its asset digests remain live and are what the reproduction leg compares against.

## Correction — the `v6.0.1` byte identity has since been observed hosted (2027-01-01)

Token: `DELEGATED_AGENT_REMEDIATION_2027-01-01`. Appended the same day this record was published; it
corrects one observation in the section above and rewrites nothing. The bullet at line 85 carries the
register's statement that byte identity for `v6.0.1` was *not yet observed hosted* — accurate when this
file landed, and falsified by two later executions of the leg itself.

Measured on the hosted logs on 2027-01-01:

| Job | Run | Revision | Started | Job conclusion | Output |
|---|---|---|---|---|---|
| `164596204397` | `53152997253` | `b3e95e08` | 2027-01-01T14:38:35Z | `success` | line 320: `byte-identical reproduction of zarc-studio-6.0.1-cf276dbdf77e-source.zip from tag v6.0.1 at cf276dbdf77e384fe56d0b38301a620aad84d10b` |
| `164607053807` | `53156458161` | `817971f5` | 2027-01-01T15:08:58Z | `success` | line 320: the identical line |

Both jobs are named `release-distribution / build`, i.e. the retargeted step of
`.github/workflows/release-distribution.yml` ran inside the required verdict and matched the published
asset digest (`sha256:8f4289020dbf17fde1a078bfd6cafd660a183e2ae90a5f454ebb0af51f7e68e6`, 19318530 bytes)
recorded in `correction_2027-01-01.reproductionLegNowTargets`. Re-measure with
`gh api repos/zarc-labs/ZARC-Studio/actions/jobs/164596204397` for the metadata and then
`curl -sL -H "Authorization: Bearer $(gh auth token)" <logs url> | grep -n byte-identical`; the
`gh api .../logs` form writes zero bytes on this host, which is why the fetch is a bearer-token curl.

What this does **not** change in this record: the sweep is still deleting hosted objects, measurement 4's
`builtByRun 52893921838` is still a 404 (re-confirmed the same day, and cited as live evidence at
`docs/feature-status.md:26` and `public-site/index.html:85`, now annotated), and both of the runs above
still conclude `failure` overall — `dependency-change-gate / gate`,
`actual-renode-measurement / retained-native` and the `Required consolidated verification verdict` are
non-green and `public-information-site / publish` is skipped — so a green reproduction leg is not a green
pilot and is not acceptance. Product acceptance: NOT RUN.
