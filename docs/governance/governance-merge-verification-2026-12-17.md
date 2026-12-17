# Governance merge verification — 2026-12-17 (REL-030)

Internal executed verification, not acceptance or physical qualification. Product acceptance remains NOT RUN.

All exact git evidence below was executed on 2026-12-17 at local `main` HEAD
`a88aca2f4eab5842144c736c9ba844581717b382` (the source revision of this wave).

## 1. Campaign work is integrated through normal repository governance

`git log --oneline -4 main` / `git log --oneline -3 origin/main`:

- `023870b6` Merge Studio corrective development integration (merge commit, on `origin/main`)
- `fd6b4156` Complete task-register campaign: 1093/1207 tasks implemented with evidence (on `origin/main`)
- `801d262e` Re-pin OAIF revision to d5e841f after consumed-surface review (on `origin/main`, remote HEAD)
- `a88aca2f` Record delegated owner decisions for the remaining non-hardware task wave (**local only**, see item 4)

Earlier governance merges on main include `5b435041` (Merge pull request #704 from
`fix/verified-production-readiness`) and `e805c1f2` (Merge pull request #706), confirming that
integration has run through pull-request merges, not direct pushes.

## 2. Branch protection enabled on main

`gh api repos/zarc-labs/ZARC-Studio/branches/main/protection` (executed, HTTP 200):

- `required_pull_request_reviews`: enabled — 1 approving review, `require_code_owner_reviews: true`, `dismiss_stale_reviews: true`
- `allow_force_pushes.enabled`: false
- `allow_deletions.enabled`: false
- `block_creations.enabled`: false
- `enforce_admins.enabled`: false — administrators can bypass (recorded honestly; the campaign used admin bypass for its own merges)
- Required status checks: **not configured** (`gh api .../required_status_checks` returns HTTP 404 "Required status checks not enabled"); CI runs are recorded via workflow runs, not enforced as merge gates

`gh pr list --repo zarc-labs/ZARC-Studio --state open` → `[]` (no open pull requests).

## 3. No unmerged local work outstanding (content level)

- Local branches: `main` and `pre-main` only (`git branch`); single worktree (`git worktree list` shows one entry); no stash entries.
- `git merge-base --is-ancestor origin/main main` → true: `origin/main` (`801d262e`) is an ancestor of local main.
- `pre-main` (`7bb92f30`, equal to `origin/pre-main`): `git branch --no-merged main` lists `pre-main` because its merge commit object is not on main, but `git log --format='%p' -1 7bb92f30` shows **both parents** (`da4ca63b`, `5b435041`) are ancestors of main, and `git cherry main pre-main` outputs nothing — every pre-main patch is content-merged into main. Only the merge commit object itself lives on pre-main.

## 4. Outstanding item — recorded honestly

Local `main` is exactly **1 commit ahead** of `origin/main`: `a88aca2f` (the delegated owner
decisions record, committed 2026-12-17T15:51:40+01:00). It is the pinned source revision of this
release-governance wave and is **not yet pushed**; pushing is outside this wave's constraints (no
push, no tag, no release) and belongs to the integration step. Until that push, "main contains the
campaign commits" holds for everything up to `801d262e` on the remote, with `a88aca2f` pending as
the single known local-ahead commit.

## Conclusion

All campaign work is integrated through normal repository governance (PR merges on a protected
main), no unmerged content remains on any local branch, and the only outstanding item is the
single recorded local-ahead commit `a88aca2f`, which the integration step pushes. No requirement
verdicts, authority records, tags or releases were changed by this verification.