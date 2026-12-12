# Experience

## Visual system
Premium engineering cockpit: left project tree, central viewport, right inspector, lower synchronized signals. Use consistent labels, focus, neutral surfaces, color plus text status, reduced motion, scale and keyboard navigation. No decorative UI that obscures source or safety state. Render quality can be lowered independently of sample rate.
## Interaction
Pick component from tree or vehicle, inspect hosted signals, preview removal, explicit commit, observe unavailable values, restore. Mode presets alter presentation, not project authority. Provide undo/redo and error messages as later work. Distinguish virtual vehicle from live physical connection at all times.
## Workspaces
Explorer: guided vehicle; Student: concepts and experiments; Engineer: graph, plots and scenario; Developer: schemas and SDK; OEM: architecture comparisons, private data; Executive: transparent estimates. Layout presets switch emphasis between engineering, architecture, telemetry and presentation without changing project authority; freely dockable panels remain future work. XR, world environments, fleet, visual programming, cockpit design and reports remain future features.

## Workspace shell increment (development candidate)
The existing authorized local workspace keeps its synthetic laboratory and fixed native profiles separate. The shell adds searchable presentation commands, keyboard perspective navigation (Alt+1/2), a Ctrl/Command+K command dialog, visible focus, a skip link, explicit perspective status, and display settings for system/dark/light/high-contrast themes, text size, density and reduced motion. Settings are shell-only and stored locally under one versioned preference key; credentials, provider operations, reports and project content are not persisted by these settings. Invalid or unavailable storage falls back to defaults or session-only settings. The command palette never invokes a native operation.
This increment contributes to UI-003/012–016/018/021–027/033/039/040 and STU-UX-002/003/004, without claiming their full acceptance. The existing browser fixture exercises filtering, keyboard navigation, setting changes, persistence, reset and the original authorized runtime flow. Exact hosted execution and independent accessibility review are required; the embedded lab's separate controls, dockable/detachable windows, native installation, full document editing, terminal, session/crash recovery, localization and complete action audit are outstanding.

## Workspace activity, startup and split layout (development candidate)
The welcome view provides explicit synthetic and native workflows, a keyboard guide, and navigation to a split workspace. Both existing panel instances stay mounted; changing the shell layout neither restarts the synthetic project nor creates/cancels a native operation. The activity sidebar may be placed left/right or hidden. An explicit startup view, split order and up to four favorite view IDs persist in the existing bounded presentation preference record. Recent views and the 24-entry bounded status/notice list are session-only. No token, report, project data, operation or host resource identifier is saved by this feature. The sidebar status mirrors the existing operation state, not estimated progress or a new clock.
Contributes to UI-002/004–006/008–009/012–016/018/028–031/033–036/039–040/043–045. This is a fixed two-panel layout, not arbitrary panel docking, a complete project explorer, a document editor, native window detachment, multi-monitor management, localization or automatic crash recovery. Browser checks cover startup preferences, split visibility, favorites, sidebar placement and hiding, and observed operation status retention through view changes. Existing provider execution remains the only source of native operation state. No requirement or task verdict promotion.

## Local engineering notes workbench (development candidate)
A separate presentation view offers up to eight 64-KiB UTF-8 plain-text documents with tabs, a second editable comparison pane, bounded per-note undo/redo, explicit close confirmation, local file import, individual text export, and versioned explicit session export/restore. Parsing precedes replacement; invalid/oversized files leave the existing session unchanged. No note is executed, written to the project repository, passed to a provider, or automatically persisted to browser storage. A before-unload warning is best-effort; it is not automatic crash recovery. Exported session files are portable local data and should be handled according to the user's data policy. This is not Agent 07's source/build/debug editor, not project-file storage, and not an OS terminal. Contributes to UI-007/008/020/033/036/040/045; full verification, crash recovery, desktop installation, and native window management remain outstanding.

## Context actions, document search, drag/drop and diagnostics
Note tabs support local reordering by drag/drop and equivalent keyboard-accessible context actions (ContextMenu/Shift+F10 or Note actions). Rename, move earlier/later, single-file text drop, and search across admitted open note titles/text are functional. Favorite view shortcuts can be enabled or hidden in the header without hiding essential settings. Native diagnostics are projected from actual observed operation records and bounded to 24 visible entries; no synthetic diagnostics or percent completion are invented. Download requests alone do not mark text retained: the operator must confirm the exported file was checked. This contributes to UI-004/016/017/019/024/029–031/040/044/045. Project-wide search, arbitrary docking/detachment, system terminal, multi-monitor management, full localization, visual regression baselines, large-tree virtualization and independent accessibility acceptance remain open. No task or requirement verdict changes.

## Read-only exported-project explorer and opt-in notes recovery
The new explorer uses the existing portable project parser, configuration serializer and service-availability model. It explicitly admits only locally selected project exports, displays declared counts, grouped controller/service/link/package records, filters and 32-record pages, and never implies active lab or native identity. Invalid imports leave the previous snapshot unchanged. Page-window rendering bounds DOM rows, but is not a general virtualized tree. Notes recovery is off by default. Per-session operator consent permits a bounded local browser-storage copy; previous copies cannot be overwritten without explicit restore/delete decisions. No native credentials, project files or provider state are stored by recovery. A retained copy is restored in memory only after confirmation; recovery does not auto-enable after reload. Storage failures are disclosed. Local browser storage is unencrypted and best-effort, not a guarantee of crash survival. Contributes to UI-006/016/036/037/042/043. Full live project explorer, arbitrary docking, native desktop/monitor support, authorized terminal, general localization, visual regression and independent review remain open. No task/requirement verdict promotion.

## Localization boundary and concurrent recovery
English/German localization covers shell navigation, activity headings and buttons, selected display settings and their option labels. English is still the explicit fallback for the embedded laboratory, engineering details, provider messages and untranslated commands; translated labels are language-tagged. A per-session recovery writer stops on observed changes from another window and refuses to replace a different stored copy; restore checks that the retained bytes did not change during confirmation. Browser storage has no atomic cross-window transaction, so one recovery-enabled window at a time remains required. This is infrastructure and a partial UI-038 localization slice, not complete localization or guaranteed crash recovery.

## Flexible in-window docking and engineering dashboard
The shell admits two distinct existing panels selected from architecture, runtime, project explorer and notes. Panel placement, order, stacked/column arrangement and width presets are saved as presentation preferences. Changing layout does not move or duplicate the existing iframe or native session. The dashboard offers configurable cards for the imported project, observed runtime status, notes and retained notices; values are derived from actual shell state rather than invented telemetry. This is a bounded in-window docking implementation (UI-009/012/013/043); native window detachment, multi-monitor placement, desktop packaging and complete project explorer integration remain outside it. UI-040 browser regression assertions were extended; no CI success or acceptance is claimed.

## Visual regression slice and command localization
The browser fixture compares the rendered dashboard in dark/light themes and checks repeatability when dark theme is restored. This is a within-run screenshot comparison, not a reviewed golden-image baseline or cross-platform visual qualification. Command search admits both English and German shell labels. Full engineering content localization, native window management, OS terminal and external accessibility review remain unimplemented.

## Integrated offline engineering tools

The engineering workspace opens the independent topology, measurement, source, requirements and diagnostics views. Its trusted loopback host admits their named static assets only; the same-origin operator-token runtime API remains unchanged. The offline views use local imports or explicit browser exports and do not launch providers. The topology project and recorded data do not automatically become the native workload. Full browser, native and independent qualification are still outstanding.

## Multi-project inspection workspace (PRJ-006 candidate)
The existing project explorer now keeps up to eight independently validated synthetic project exports and allows selecting and closing snapshots. Project names are compared after trimming, Unicode NFC normalization and lowercasing; duplicates are refused rather than silently replacing a snapshot. The versioned `zarc-studio.workspace/1` document is a configuration-only collection with a selected index, an 8,000,000-byte UTF-8 aggregate limit and the existing per-project 2,000,000-byte admission bound. Explicit workspace export and confirmed restore use the existing project validation; every contained project must pass before replacement. Unsupported versions, corrupt content, conflicting names and invalid active indices leave the existing collection unchanged. Pending file reads are superseded by selection, close or newer import requests. No credentials, native session, project file path, capture, or execution authority is exported. There is no automatic browser storage or native filesystem write; this is a bounded inspection-workspace candidate, not full editable multi-project session management, disk locking, backups, autosave, native migration or a collaboration package. The unit and existing browser fixture tests exercise the model and controls; qualification requires actual exact-head runs.


### Durable local multi-project collections
The trusted local operator CLI supports `workspace-read DIRECTORY`, `workspace-save DIRECTORY WORKSPACE_FILE EXPECTED_SHA256_OR_none`, and `workspace-restore DIRECTORY EXPECTED_SHA256_OR_none` via `node cli/workspace.mjs`. Select an existing directory and an explicitly chosen portable workspace file; saves validate the entire collection and require the observed SHA-256 (or `none` for creation). The collection has its own `workspace.json`, previous and recovery files, and cooperative lock; single-project storage is unchanged and independent. Restoration is explicit and preserves the displaced bytes. The domain model also supports transactional replacement of the selected configuration without changing other snapshots. No automatic native session activation, provider execution, background autosave, hostile-filesystem protection or physical acceptance is claimed. Tests cover save/reopen, stale and invalid writes, corrupt recovery, lock exclusion, CLI operations and isolated replacement. Full exact-head execution is required before controlled status promotion.


### Local configuration authoring
The project explorer now creates projects from the existing vehicle/architecture templates and edits the selected configuration through a bounded JSON dialog. Opening the editor supersedes outstanding imports. Apply rechecks the selected configuration identity and atomically validates the full project and collection (including duplicate names); invalid edits keep the original collection and the draft available for correction. Cancel discards the draft, and explicit export retains the resulting collection. The independent synthetic laboratory and native runtime remain unaffected. Browser regression definitions cover creation, duplicate and malformed edit refusal, successful replacement, cancellation and isolation; browser execution and full native session management remain open.


### Optional local workspace autosave (PRJ-011/013 candidate)
The project explorer can explicitly enable a configuration-only local recovery copy for the current browser session. Successful project creation, edit, selection, closure, import and restore update the copy while enabled. The copy is unencrypted, limited to 2 MB UTF-8 and disabled by default; only use it for non-sensitive configurations on a trusted device. Stop preserves the last copy. Restore requires explicit confirmation, validates the complete document, rechecks the retained bytes and leaves automatic recovery off. Deletion is separate and checks the exact observed copy. An existing retained copy blocks a new enable; observed competing writes and storage/quota or validation failures stop recovery without an intentional overwrite. This is not a transactional multi-window lock, native disk autosave or guaranteed crash recovery. Keep an independent explicit export. Unit and browser test definitions cover consent, stop/restore, conflicts, deletion and bounds; exact-head browser verification remains open.


### Renode runtime observation selection
The modern workspace reuses the admitted Renode measurement adapter for completed authorized firmware and recorded-capture profiles. Fresh repeats A/B have distinct recording identities; the operator selects an ECU-local uptime clock for read-only inspection. Exports retain the complete selected run, with its independent clock domains, retained values, quality and provider digest. Recorded replay remains unverified, and untimed or unsupported profiles retain only their existing summary. No common native clock, physical measurement or live acquisition is inferred. Existing native-core logical observation behavior is retained. Unit and actual-firmware browser regression definitions exercise these paths; exact-head native/browser execution remains required.


### Existing synchronized runtime campaigns
The local operator launcher now accepts the fixed `runtime-qemu-grant` and `runtime-lockstep` profiles. Supply their separate absolute configuration files with `--qemu-grant-config` and `--lockstep-grant-config`; their schemas differ and the existing Python bridge validates the pinned toolchain and isolated execution. The renderer cannot select configuration paths or change commands. The ARM profile projects the existing three guest lifecycle observations; the lockstep profile projects separately labelled logical clock and combined-fixture summaries plus the two admitted native application results. These are completed batch reports, not a live interactive simulation, a common hardware clock or full product acceptance. Full retained evidence stays in the operator-selected output directory. No new provider or containment mechanism is introduced. Actual native execution remains subject to toolchain availability and exact-revision testing.


### Operator-selected native workspace storage
Launch the existing authorized loopback workspace with an optional absolute
`--workspace-directory` pointing to an existing trusted local directory.
The host holds the existing workspace store lock for the server lifetime.
The Project explorer offers explicit load/check, save and previous-revision
restore through the existing authenticated same-origin client. The directory
and file names are never supplied by a renderer. Saves use the last observed
SHA-256 revision and the full admitted configuration collection; a stale or
corrupt store refuses replacement. Restore is explicit and retains replaced
bytes using the existing recovery-file policy. Loading requires confirmation
before replacing in-memory configurations; a concurrently changed in-memory
collection is not replaced by a late response. Host shutdown drains admitted
store operations and releases its lock. This does not yet provide project-bound runtime execution. Browser recovery remains an
independent opt-in feature. Local HTTP/disk regression definitions are added;
exact-head Node/browser execution remains required.

Native autosave is now an explicitly enabled, connection-scoped mode in the Project explorer. It can start only when the last validated disk document is identical to the current in-memory workspace. It coalesces admitted edits with a 350 ms delay, performs one save at a time using the last acknowledged SHA-256, and queues newer edits after completion. Manual disk actions are disabled while enabled. Refusal, stale revision, or reconnect stops automatic saves; an in-flight write may finish, but stale responses cannot revive the mode. It is not a guaranteed crash backup or a project-bound execution session. A regression exercises the actual handler definitions with controlled timers and host responses; full browser and disk qualification remains separate.


### Selected native P01 project authoring

The Project explorer includes an independent authoring/export panel for the
existing upstream `zarc.studio-native-vehicle-project/1` contract. The
fixed four Renode ECU and one QEMU HPC allocation and three native networks
mirror ZARC's `engineering.simulation.p01_project` contract at
`ffa7de5cc8f8f3d9ad7581cb14651967742c67fd`. The user supplies an exact
source revision and optional bounded binary two-zone demand schedule;
1–32 grants use the short scenario schema, 33–3600 use the sustained schema.
Blank input uses the upstream default case. The compact JSON export must
be independently admitted by the selected upstream source and runner
(`p01_demo --project`); the sustained profile requires the applicable
sustained recording campaign. No synthetic configuration is translated
or activated, and no arbitrary firmware, network or command is admitted.
A candidate export does not assert build availability, execution, physical
qualification or acceptance. Native execution integration remains open.


### Historical P01 vehicle replay

The existing offline replay page now includes an independent selected P01
campaign import. Supply the completed upstream `campaign.json`, its
independently retained SHA-256, and the exact source commit. The browser
hashes the exact retained bytes, checks scoped completion and cleanup,
declared topology, five-node boot/capture inventory, every ordered grant,
HPC sequence/mask agreement, matched CAN endpoint summaries and the
redundant logical observations. All 1–3600 admitted grants are available
for manual navigation in a fixed illustrative five-node schematic and
table; host model inputs and reported firmware outputs stay separate.
This does not re-run the native UART oracles, verify raw capture files,
authenticate the producer, establish live health or infer physical timing.
The values are explicitly unverified historical report values; acceptance
is NOT RUN. The original generic measurement replay is unchanged.


### Direct selected native P01 batch operation

The modern authorized Runtime perspective now exposes `p01-native`.
The operator configures a bounded short native project exported from Studio
and independently retained SHA-256 using `--p01-project ABSOLUTE_PATH` and
`--p01-project-sha256 DIGEST` alongside the existing `--source`, `--commit`,
`--output-root`, `--profile p01-native`, `--authorize-runtime` and an
appropriate `--timeout` (maximum 1800 seconds). The renderer selects only
the configured profile. No renderer path, command, elevation, alternate
runner or physical access is admitted. The existing supervisor requires
working PID/network namespace containment and retains the exact pinned
project bytes. Inside containment the upstream P01 project validator and
native runner independently admit the project and revision-pinned images;
the existing retained campaign verifier re-derives the complete selected
projection. The Node host also checks the report, input and raw capture
digests before displaying a bounded set of completed application grants.
Host model inputs remain explicitly separate from firmware observations.

This profile admits the upstream default case or 1–32 explicit short
grants, not sustained projects. The provisioned isolated Linux environment
must satisfy the upstream runner's existing networking, tool, privilege and
cleanup preconditions *inside* the existing containment; otherwise execution
fails closed. No change to those preconditions or fallback outside containment
is made. Actual native execution on such a host is not yet demonstrated by
this change. Batch cancellation is cooperative at the existing supervisor
boundary, not interactive control or a physical timing guarantee. Full
project-bound sessions, sustained acquisition and live visualization remain
separate. The added Python/Node/HTTP regressions use explicit fixtures.

P01 discovery additionally refuses a missing or inaccessible TAP character device inside the unchanged containment. The ordinary minimal device namespace may not provide this prerequisite. This probe grants no capabilities and does not establish that the isolated runner has the required network-administration authorization. Such a runner must be qualified separately; no attempt is made to relax the host containment or automatically provision elevated access.


### Native P01 measurement projection in the Runtime perspective

Completed authorized short P01 batches now feed the existing measurement
session and instrumentation rather than only the JSON result. The selected
projection retains 19 native scalar values and two matched CAN endpoint
events per application grant (maximum 672 events, no truncation for the
32-grant profile). It validates the exact source, campaign and project
identities, grant sequence, endpoint relationships and HPC output mask.
The host-model ADC input voltages remain in the runtime summary, not the
native signal catalog. The sole observation clock is the application grant
clock; no device-uptime, shared emulator clock, wire timing or physical
timing is inferred. JSON and canonical CSV exports use the existing
measurement recording contract and retain the provider digest and project/
campaign identities. This is completed batch inspection, not live native
streaming, calibration authority or product acceptance.

### Offline P01 command-line engineering
The existing local CLI exposes `p01 create NAME COMMIT [DEMAND_FILE]`, `p01 inspect CAMPAIGN COMMIT SHA256` and `p01 compare BEFORE BEFORE_SHA256 AFTER AFTER_SHA256 COMMIT`. Creation reuses the fixed native project authoring contract. Inspection reuses the historical report byte-pin and projection validator. Comparison requires matching source, project, scenario and grant count with distinct report and run identities, and reports per-field differences separately for native values, model inputs and sequence identities. Both reports remain historical and unverified; distinct run identifiers do not prove independent execution. All three commands are offline, print JSON only and can participate in the existing bounded batch command. The source inputs are not modified; no provider, physical execution, or acceptance is claimed.
