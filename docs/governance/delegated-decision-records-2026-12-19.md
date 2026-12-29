# Delegated decision records — 2026-12-19 (Studio review residue)

Provenance token: `DELEGATED_AGENT_DECISION_2026-12-19`

Authority: on 2026-12-19 the repository owner instructed, verbatim, "Just taken every recommended decision
on behalf of me. implement all remaining and Merge all changes to main. Dont loose any of valid branches, or PRs.
Just merge to main, push to remote main. Delete every stale branches" (quoted with the original spelling).
That delegation is exercised here for the residues of the 2026-12-19 independent technical review of this
repository that bands 1–7 did not implement.

Decider: a delegated engineering agent acting on the owner's stated authority. **No human name is recorded here
as decider, reviewer or approver, and no human signature or ratification is asserted.** Date recorded: 2026-12-19.
Measured basis revision: `e838dd565e93b7e5835ba6917e3c6665339c1cba` (`pre-main`, equal to remote `pre-main` and `main`).

Companion precedent for delegated decisions in this repository:
[delegated-decision-records-2026-12-18.md](delegated-decision-records-2026-12-18.md)
(`DELEGATED_AGENT_DECISION_2026-12-18`),
[dependency-approval-2026-12-18.md](dependency-approval-2026-12-18.md)
(the `@unlisted` transcription pattern for `OWNER` dependency records),
[release-approval-2026-12-17.md](release-approval-2026-12-17.md) and
[owner-decisions-2026-12-17.md](owner-decisions-2026-12-17.md).

## What this record is

An engineering decision record for the review findings whose remediation is outside the delegated write set, so
the residue is dispositioned, dated and traceable instead of silently parked. This record is a successor record;
it mutates nothing that landed earlier. It:

- changes no requirement-level verdict;
- does not and cannot change any §30 baseline state: formal requirements signing remains NOT RECORDED,
  `docs/requirements/approval.json` upstream remains unsigned and `PENDING`, product acceptance remains
  NOT RUN, conformance remains C0 and the requirements freeze remains unrecorded;
- records no reviewer, approver or `review_date` disposition;
- weakens no gate; every gate cited below is quoted or measured as it exists;
- takes no tracker action: no issue was closed or filed, so no hand-back below is orphaned.

The delegation ceiling written in
[ZARC `docs/governance/delegated-decisions-2026-12-18.md`](https://github.com/zarc-labs/ZARC/blob/main/docs/governance/delegated-decisions-2026-12-18.md)
and restated in its 2026-12-19 successor is treated as binding: items outside the authorised write set become
**decision + hand-back**, not completed edits, and a blanket "implement all remaining" is answered by measuring
each item's real blocker — never by fabricating the input.

## Band status at this revision

Shipped and verified this campaign (merge commit, terminal verdict run at that commit):

| Finding | PR | Merge commit | Verdict run |
| --- | --- | --- | --- |
| F-03, F-14, F-16, F-18, F-22 (bands 1–6) | #838–#844 | see `git log` | #844 verdict `50544202575` at `5eec3eb1` |
| F-20 (SDK mirror revision-pointer documentation) | #845 | `ef34ae70` | `50546757263` SUCCESS (30 jobs: 28 success, 2 skipped, 0 failing) |
| F-15 re-measurement half | #846 | `e838dd56` | `50548282025` SUCCESS (30 jobs: 28 success, 2 skipped, 0 failing) |

F-15's deletion half stays `OWNER-DECISION-REQUIRED` (44 modules); the re-measurement appendix in
[module-graph-dead-code-disposition-2026-12-18.md](module-graph-dead-code-disposition-2026-12-18.md) changed no
disposition. F-21, F-24 and F-25 required no action per the review itself.

## Decision D-1 — F-04: keep the `release-distribution` leg at `execute: false`

- **Question as recorded**: `release-distribution` is an admitted `needs:` leg called with `execute: false`
  (`.github/workflows/main-verification-pilot.yml:74-77`; the child gates itself at
  `.github/workflows/release-distribution.yml:31` with `if: inputs.execute`).
- **Delegated decision**: **keep the topology as-is.** The recommendation adopted is the review's own: dropping
  an admitted leg changes what the verdict proves — a scope change, not a fix — and the pilot's in-file comment
  states the design intent verbatim: "Reachability only: the distribution is built and reproduced on demand,
  never as a side effect of a verification run."
- **Basis (measured at `e838dd565e93b7e5835ba6917e3c6665339c1cba`)**: the comment and `execute: false` are present as quoted; the admitted
  child count is pinned by the literal `24` at `tests/ci-main-consolidation.test.mjs:125,217`, so any leg
  addition or removal is a governance-gated topology change; dispatching `execute: true` could publish
  unexpectedly, and F-05/F-04 publication was previously adjudicated as requiring a completed
  release-dispatch verdict first.
- **Reproduce**: `sed -n '70,80p' .github/workflows/main-verification-pilot.yml`;
  `grep -n execute .github/workflows/release-distribution.yml`;
  `grep -n "!= 24\|admitted.length,24" tests/ci-main-consolidation.test.mjs`.
- **Hand-back**: none. The decision is to change nothing; release dispatch is covered by D-2.

### Superseded on 2026-12-29 (`DELEGATED_AGENT_REL6_2026-12-29`)

The D-1 text above stands as written; this section records where the world moved and where this record's
own reasoning was measured false. Nothing here re-decides D-1 at its revision.

- **What changed**: `43d4199f9` (2026-12-25, "fix(ci): execute the release-distribution leg in the required
  pilot [X2-013]") admits the leg with `execute: true`. Measured at `main` =
  `7df5df3ff32f1af3686f7fb5072967a674da0cf2`, the call is now
  `.github/workflows/main-verification-pilot.yml:77-80` (D-1 quoted `:74-77`, correct at its own revision),
  and `tests/ci-main-consolidation.test.mjs` re-pins the admission. So the D-1 "keep the topology as-is"
  disposition no longer describes the workflow, and this file was not updated when that landed — which is the
  defect this section closes, not the change itself.
- **Which limb of the basis was measured false**: "dispatching `execute: true` could publish unexpectedly".
  `.github/workflows/release-distribution.yml:24` declares `permissions: contents: read`, and the job's only
  write actions are `upload-artifact` of run-scoped files; it creates no release, attaches no asset, signs
  nothing and pushes no tag. Measured across the 17 steps of `release-distribution / build` in run
  `52426083922`: build, artifact re-verification, SBOM and platform-support re-derivation and digest
  computation succeeded, and the published `v1.0.0` distribution was rebuilt from its tag and byte-compared
  with the published asset. The publication risk D-1 deferred for did not exist in the mechanism.
- **Which limbs stand**: dropping an admitted leg is a scope change rather than a fix, and the admitted-leg
  count pin is untouched — X2-013 changed a call input, not the inventory, so no leg was added or removed and
  the `24` pin at `tests/ci-main-consolidation.test.mjs` still describes the topology.
- **What this does not record**: no owner approval, no human review, no release authorization. X2-013 was
  authored as a delegated change and this correction is likewise agent-authored; the `OWNER_RECORD_PRESENCE`
  requirement for sensitive surfaces is unchanged and is not satisfied by this section.
- **Reproduce**: `sed -n '75,82p' .github/workflows/main-verification-pilot.yml`;
  `gh api repos/zarc-labs/ZARC-Studio/actions/runs/52426083922/jobs --jq '.jobs[]|select(.name|test("distribution"))|{conclusion,steps:[.steps[]|.name,.conclusion]}'`;
  `node --test tests/release-publication-narrative.test.mjs`.

## Decision D-2 — F-05: release publication stays out-of-band

- **Question as recorded**: no `gh release` exists in any of the 27 workflows; CI builds a deterministic
  distribution and proves byte-identical tag reproduction, then uploads only to `upload-artifact`; Release
  assets are attached out-of-band.
- **Delegated decision**: **defer publication.** The blocking states are owner-owned: the signing key is not
  enrolled (§30 signing remains NOT RECORDED), `approval.json` remains unsigned `PENDING`, and publication is
  shared state. A `signing-keys-studio` directory exists at `C:\workspace\signing-keys-studio`; using any key
  material there is an owner act, and no credential value was read, logged or committed during this decision.
- **Basis (measured at `e838dd565e93b7e5835ba6917e3c6665339c1cba`)**: `grep -rc "gh release" .github/workflows/` returns zero matches
  across 27 workflow files; the release leg is reachability-only per D-1.
- **Hand-back (exact sequence)**: owner completes the §30 signing state → dispatches
  `release-distribution.yml` with `execute: true` and the tag input → the dispatch reaches a completed verdict →
  assets are attached to the Release out-of-band per the established procedure.
- **Reproduce**: `ls .github/workflows/*.yml | wc -l`; `grep -rc "gh release" .github/workflows/`.

## Decision D-3 — F-08: upstream baseline re-pin deferred

- **Question as recorded**: `docs/upstream-baseline.md:3,7` — the snapshot is recorded at ZARC commit
  `a5455760d7acac5d92ac1242a1e85c735e55a27f`, which the review measured as ~620 commits behind ZARC main; the fix path was "owner
  action on ZARC #345, then `python tools/baseline.py --record`".
- **Delegated decision**: **do not re-pin at this revision.** Three measurements drove this:
  1. ZARC #345 is CLOSED `COMPLETED` (2026-12-08T18:41:38Z), but ZARC's own current record says closure does
     not unblock anything: `approval.json` now carries `change_request: "NONE: no active change request
     authorizes this approval; issue #345 is closed as completed (2026-12-08T18:41:38Z); approval is blocked on
     owner action"`, and the 5.0.0 README states the baseline "stays PENDING until an owner opens and
     dispositions a change request". The approval blocker is owner work; fabricating a change-request
     disposition is refused.
  2. The requirement registers themselves have **zero delta**: between the pinned commit and ZARC main
     `76e5ded34c1d4f539ef31456d35bda66cd310ae4` (measured live at recording time — pushed minutes earlier, i.e. a moving target),
     `git diff --stat` over `docs/requirements/` touches only `README.md`, `approval.json` and `manifest.json`
     (governance-note refresh). No register-adoption event exists to pin; the offline mapping check that the
     snapshot exists to serve is unaffected because every CSV is identical.
  3. A cosmetic re-pin against a main that moves daily would go stale within hours and would misrepresent
     pin churn as progress toward approval.
- **Hand-back (exact condition)**: re-pin when a register-adoption event lands or the owner dispositions a
  change request, via `python tools/baseline.py --record <baseline-dir>` (the tool reports the approval state
  and never upgrades it); approval remains `PENDING` either way.
- **Reproduce**: `git -C <ZARC> diff --stat a5455760d7acac5d92ac1242a1e85c735e55a27f..origin/main -- docs/requirements/`;
  `gh issue view 345 --json state,stateReason,closedAt` in `zarc-labs/ZARC`;
  `python -c "import json;print(json.load(open('requirements/upstream-baseline.json'))['source'])"`.

## Decision D-4 — F-09: real hardware

- **Delegated decision**: **no action possible or taken.** Hardware is excluded from the delegation by its
  written rule. Recorded for completeness so the residue ledger is total.

## Decision D-5 — F-10: compressed-asset dependencies stay owner-admitted

- **Question as recorded**: no Draco/KTX2/meshopt support
  (`docs/automotive-pbr-compressed-assets.md:7,16`; the required-extension gate at `tests/gltf.test.mjs:98`
  rejects `KHR_draco_mesh_compression`); adding admitted dependencies touches `package.json`.
- **Delegated decision**: **defer.** `package.json` is `SENSITIVE_EXACT` in
  `tools/dependency-change-gate.mjs`, whose authority model states verbatim that a `DELEGATED_AGENT` record is
  "reported as 'owner approval outstanding' and the gate FAILS", that only an `OWNER` record with the full
  owner fields can satisfy it, and that the tool "cannot be used by an agent to mint the record it demands".
  No specific encoder packages have been selected, so there is no concrete change to approve even in
  principle. The honest declaration (unsupported compression) stays as-is; gates are hardened, not weakened.
- **Hand-back (exact sequence)**: owner selects the encoder packages → `package.json` change → `OWNER`
  approval record authored per the [dependency-approval-2026-12-18.md](dependency-approval-2026-12-18.md)
  pattern (the `@unlisted` handle for an identity-not-stated authorisation, with the gate's own
  `author <path> <- commit <sha>` measurement as `evidenceRef`) → `node tools/dependency-change-gate.mjs
  --base origin/main --head <branch>` passes.
- **Reproduce**: `sed -n '39,47p' tools/dependency-change-gate.mjs`;
  `grep -n "KHR_draco" tests/gltf.test.mjs`.

## Decision D-6 — F-12: default development host stays as documented

- **Question as recorded**: default `npm start` is `python -m http.server 8760 --bind 127.0.0.1`, serving the
  whole tree (including `.git/`, `evidence/`) with no Host/Origin check, while the hardened allow-list host
  (`desktop/main.mjs`, wired as `start:workspace`) is the non-default; the risk is a DNS-rebinding page
  reading the repo. Disclaimed at `status-and-claims.md:35`, `administrator-guide.md:23`,
  `getting-started.md:24`.
- **Delegated decision**: **defer.** Both candidate fixes are outside the delegated write set: the stdlib
  server cannot be origin-checked in place, so the fix is changing the `start` script in `package.json`
  (`SENSITIVE_EXACT`, D-5's gate applies), and making the hardened host the default changes documented
  behaviour — the band-6 documentation describes the `http.server` directory listing at `/lab/`, and the
  retirement tests assert the desktop host's `404` shape — so a doc-sync wave must land with it.
- **Hand-back (exact sequence)**: owner authorises the `package.json` script change (approval record per D-5)
  → switch `start` to the hardened host (or add origin checks to a repo-owned wrapper) → sync
  `user-guide.md`, `getting-started.md`, `standalone-demo.md` and the `404`-asserting tests in the same PR →
  consolidated verdict green.
- **Reproduce**: `python -c "import json;print(json.load(open('package.json'))['scripts'])"`;
  `sed -n '97,100p' desktop/main.mjs`.

## Decision D-7 — F-17: declarative runtime floor stays undeclared

- **Question as recorded**: `engines` is absent from `package.json` while CI pins node 22 / python 3.12
  throughout; `README.md:21` states "Requires Node.js 22+ and Python 3.10+".
- **Delegated decision**: **defer.** Adding `engines` touches `package.json` (`SENSITIVE_EXACT`; D-5's gate).
  The README's Python floor was **not** adjusted in either direction: no 3.10-compatibility evidence has been
  measured (local build batteries are not run; CI is the arbiter), so the claim is left exactly as written.
- **Basis (measured at `e838dd565e93b7e5835ba6917e3c6665339c1cba`)**: `engines` absent from `package.json`; workflow pins measured as
  node `'22'` ×22 and python `'3.12'` ×19.
- **Hand-back**: one-line `engines` addition + approval record per D-5, with any README alignment only on
  measured compatibility evidence.
- **Reproduce**: `grep -c "node-version: '22'" .github/workflows/*.yml | grep -v ":0" | wc -l`;
  `grep -c "python-version: '3.12'" .github/workflows/*.yml | grep -v ":0" | wc -l`;
  `grep -n "engines" package.json` (no output = absent).

## Decision D-8 — F-19: interop feature work stays unstarted

- **Question as recorded**: ARXML support is a bounded CAN subset and FIBEX/MDF/BLF are `NOT_SUPPORTED`
  (`lab/comm-compatibility.mjs:22-58`); the remediation is feature build (ARXML templates, FMI profiles)
  needing register rows.
- **Delegated decision**: **defer to owner prioritisation.** Product prioritisation is undefined, register
  rows move only through the controlled register process, and contributions never self-promote a requirement.
  Starting feature work would fabricate scope; the honest `NOT_SUPPORTED` declarations stay as-is.
- **Reproduce**: `sed -n '22,58p' lab/comm-compatibility.mjs`.

## Decision D-9 — F-23: mission-inventory controlled copy stays canonical

- **Question as recorded**: `requirements/mission-inventory.json` is a `controlled_copy` of the out-of-repo
  source `C:\workspace\studio-program\mission-inventory.json`; the remediation is to edit that source and
  re-import via `python tools/make-mission-inventory.py`.
- **Delegated decision**: **keep the tracked copy canonical.** Measured at recording time: the source
  directory does not exist on this host. Re-deriving the copy from itself would invert the controlled-copy
  relationship, and no source content exists to import.
- **Hand-back**: restore the upstream source on the host, then run the documented generator; the copy's own
  `tool` and `source_path` metadata already records the contract.
- **Reproduce**: `ls /c/workspace/studio-program/` (fails = absent);
  `python -c "import json;m=json.load(open('requirements/mission-inventory.json'));print({k:m[k] for k in ('tool','source_path') if k in m})"`.

## Non-claims

- Nothing here is a human review, a signature, an approval or an acceptance; reviewer / approver /
  `review_date`: NOT RUN for every decision above.
- No §30 state changed, no key material touched, nothing published, no gate weakened, no hardware acted on.
- The hand-backs above remain handed back: none of them is executable under this delegation, and none is
  claimed as completed.
- Every measurement cited is reproducible with the command shown at the recorded basis revision; revisions
  named in this record were injected programmatically, never transcribed.
