# Local project storage — ARC-007 candidate

This storage service uses the existing version-1 project parser and serializer.
It is an operational, trusted local command-line store, not a new project schema.
Choose an existing, dedicated, private local directory explicitly. The service
never receives a directory from a browser, a provider, or a network request.

```sh
node cli/workspace.mjs read /absolute/project-directory
node cli/workspace.mjs save /absolute/project-directory /absolute/export.json none
node cli/workspace.mjs read /absolute/project-directory
node cli/workspace.mjs save /absolute/project-directory /absolute/new-export.json EXPECTED_SHA256
node cli/workspace.mjs restore /absolute/project-directory EXPECTED_SHA256
node --test tests/storage.test.mjs
```

Substitute the exact SHA-256 returned by read/save for EXPECTED_SHA256.
Use `none` only when there is no current file. Read returns MISSING,
VALID, or CORRUPT; a corrupt but bounded regular file still has a raw-byte digest.
Refused operations return a diagnostic and no success output.

## On-disk layout and invariants

- `project.json`: one validated portable configuration.
- `project.previous.json`: prior valid bytes, retained before replacement.
- `project.recovery.json`: exact pre-restore bytes, including bounded corrupt
  bytes; a second destructive restore is refused while that copy exists.
- `.zarc-studio.lock`: exclusive cooperative owner lock. An interrupted owner
  leaves the lock in place. Verify that no process owns the directory before
  explicitly removing a stale lock; automatic lock stealing is not supported.
- Random temporary files are created exclusively in the selected directory,
  synced before same-directory rename, and cleaned up on ordinary refusal.

All mutations require the exact expected current digest and are serialized per
instance. The service refuses linked/non-regular or oversized entries and
observed concurrent changes. A save validates before writing, preserves the
previous valid file, then atomically replaces the project file. Recovery
validates the backup, preserves the current bytes, and then replaces the project.
The backup and project are **not a multi-file atomic transaction**; an interruption
may leave an updated backup or recovery copy while the original current file
remains intact. There is no implicit deletion of recovery copies. A directory
sync failure is reported separately from the already-committed file write.

Scope: cooperative writers on a trusted local filesystem. Digest checks cannot
prevent an unrelated process changing a name between the final check and rename.
Do not use this as a hostile-directory sandbox, a multi-user shared filesystem,
or evidence of power-loss durability across operating systems. Oversized or
non-regular corrupt entries require explicit operator preservation outside the
service. External backups, automatic file watching, autosave, native GUI
integration, full multi-project persistence, and Windows/macOS qualification
remain outstanding.

The standalone CLI avoids modifying the existing Agent 02 engineering CLI while
its stacked extension PR is being integrated. A later CLI dispatcher can reuse
the same storage service. No new dependency, browser host grant, runtime profile,
hardware command, normative verdict or approval is introduced.

## Workspace composition decision
A native project directory owns one project configuration. A future managed workspace may index multiple such directories through a separately versioned manifest of explicitly admitted relative paths; no renderer-provided path is trusted. The browser inspection workspace interchange envelope is a configuration collection, not a native path grant or a replacement for the directory store. Keep native file admission and recovery in this service layer.

Internal execution evidence: [ARC-007](../evidence/tasks/arc-007.txt), [backup/restore candidate](../evidence/tasks/prj-012.txt), [locking candidate](../evidence/tasks/prj-017.txt). Foundation executed eight storage regression groups; these are not cross-platform, power-loss, or independent qualification.

## Session state and restart

The persistence scope is declared once in code — `WORKSPACE_DOCUMENT_FIELDS`,
`PROJECT_CONFIGURATION_FIELDS` and `WORKSPACE_SESSION_STATE_TRANSIENT` in
`lab/project.mjs` — and both the Studio interface and this page read that
declaration instead of restating it. `tests/workspace-persistence-scope.test.mjs`
fails if the three drift apart.

**What survives a restart.** A workspace document carries `schema`, `active` and
`projects`, and each project carries only the eleven admitted configuration fields
`version`, `name`, `kind`, `architecture`, `parameters`, `ecus`, `services`,
`links`, `packages`, `scene` and `environment`. Workspace restore rejects any document with an additional
top-level member, so nothing outside that envelope can be written to
`workspace.json`, to the native workspace store, or to the optional browser
recovery copy. Engineering data written by the native host is the same
configuration document.

**What does not survive a restart.** Reopening a project does not restore session
working state. Studio states this in the footer as an explicit warning that names
the categories currently held only in the open tab
(`#sessionScopeWarning`), and repeats the full scope on the Project perspective
(`#persistenceScope`). The declared categories are:

- `projectConfiguration` — project configuration edits until you export them or the
  native workspace store saves them.
- `scratchSourceDocuments` — local source text; export it explicitly, or enable the
  opt-in scratch checkpoint.
- `projectNotes` — notes; export them explicitly, or enable the scratch checkpoint.
- `otherProjectScratch` — work held in memory for projects that are not active.
- `measurementRecordings`, `signalCaptures`, `triggerWindows` — recordings, captures
  and trigger windows; each is retained only by its own export.
- `calibrationDocuments`, `scenarioDefinitions`, `measurementToolState` — calibration
  edits, scenario definitions and assertions, and measurement working selections.
- `requirementsDrafts`, `engineeringAnnotations`, `twinWorkingModel`, `viewpoints` —
  draft changes, engineering and safety annotations, twin edits and saved viewpoints.
- `mediaRecordings`, `activeOperations` — renderer video recordings and any in-progress
  build, capture, scenario run or native operation.
- `presentationLayout` — tabs, panels, split and viewport sizes.

**Opt-in exceptions, all off by default and all confirmed before use.** Local
recovery (`createWorkspaceRecovery`) retains a configuration-only copy of the
workspace bounded to 2,000,000 bytes. The scratch checkpoint
(`validateScratchCheckpoint`) retains configurations plus local source text and
notes only, up to 3,000,000 bytes, and its own dialog states that other artifact
types are not retained. Current-layout retention (`CURRENT_LAYOUT_KEY`, 65,536
bytes) and named layouts store presentation settings, never engineering data. The
native host session keeps display geometry only within 16,384 bytes. None of these
paths is a session restore, and enabling one never changes what the workspace
document itself persists.

Deliberate limitation: full session restore is not implemented. Broadening the
persisted scope would move unsaved user content into browser storage or workspace
files, which is a retention and privacy decision rather than a storage fix. Studio
therefore makes the boundary visible and prompts before an explicit close, project
close or workspace install, naming the categories at risk in that prompt.

## CR-006 retention policy candidate

The [owner direction](governance/cr-006-retention-direction.json) defines local-first, class-configurable retention and default-deny external transmission. `lab/retention-policy.mjs` evaluates expiry from explicit class policy and record metadata without accessing the filesystem, deleting data or granting disclosure. Required evidence, active data and legal holds are retained; missing policy does not permit disposal. The trusted storage service must independently verify exact identity, approvals, holds and recovery copies before any mutation. Deployment retention durations and actual deletion integration remain open; STU-DATA-003 is not promoted.

## Saved-project evidence associations

The trusted local host exposes the saved active project context when workspace storage and an exact upstream revision are configured, even without development execution authorization. Requirements, measurement, source development/debugger and runtime panels offer an explicit local association export. The envelope retains the exact stored configuration identity, the UTF-8 payload text and its SHA-256; stale saved revisions are refused before export. Existing import/export formats remain unchanged. The association is operator-declared and does not infer a runtime/project binding, source authenticity, requirement acceptance or measurement provenance. It does not write into the workspace or to a target. Credentials remain in memory. Standalone offline pages still work without the host; association is optional.

## Optional local session text handoff

The configuration export remains unchanged. To preserve selected work separately,
prepare a private JSON object containing only the text fields you choose from
`notes`, `layout`, `recordings`, `captures`, `drafts` and `source`.
For example, `{"notes":"Review brakes","layout":"two panes"}`. Keep private
material out of shared folders. The unencrypted sidecar is limited to 8 MiB.

```sh
node tools/project-sharing-package.mjs session-export project.json selected.json --include-selected-text > session.json
node tools/project-sharing-package.mjs session-restore project.json session.json EXPECTED_SHA256 > restored.json
```

Record the SHA-256 printed on stderr separately. Restore checks both that value
and the exact canonical configuration before returning the selected text. Use
new output paths. No files are discovered automatically, no content is executed,
and the browser workspace is unchanged. The digest checks consistency only.
