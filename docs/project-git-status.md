# PRJ-020 — local Git-aware project status candidate

Run from the Studio repository:

    node cli/project-git-status.mjs /absolute/path/to/local/project-checkout
    node --test tests/project-git-status.test.mjs

The operator selects a trusted local Git worktree root explicitly. The report
contains the local HEAD object identity, branch, locally known upstream and
ahead/behind counts (null when unavailable), staged/unstaged/untracked/conflict
counts and a clean flag. No file names, content, remote URLs, credentials or
diffs are emitted. Staged and unstaged counts may overlap; untracked directories
are counted as Git reports them. Submodules and ignored files are outside scope;
rename detection is disabled, so moves may appear as deletion and addition.

This is a read-only, bounded standalone CLI, not a new storage model or a
browser filesystem grant. Git optional index locks, fsmonitor and untracked
cache use are disabled; no fetch, push, checkout, staging, commit or network
operation is performed. The tool refuses nested directories, bare repositories,
invalid status records and command failures. It does not sandbox untrusted
repositories or qualify all Git installations. Ahead/behind is local and can be
stale. Native GUI integration, project-to-repository identity binding and
cross-platform qualification remain open. No task or requirement status is
promoted by the implementation.
