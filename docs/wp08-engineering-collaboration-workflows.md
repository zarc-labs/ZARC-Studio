# WP08 — Durable engineering collaboration implementation

Status: implementation candidate, explicitly opt-in. This supersedes the
foundation-only limitations in wp08-engineering-collaboration.md; the earlier
document remains historical evidence. No formal safety qualification, external
deployment or independent security approval is claimed.

## Architecture and authority

The selected central optimistic revision service is retained. The trusted project
store remains the configuration authority, with its existing validation, SHA-256
CAS, locking and backup mechanics. A separate bounded project-scoped metadata
codec uses the same durable storage implementation. Metadata is an event log
replayed against a closed schema and role/state transitions. It stores team and
member records, revision-bound discussions/annotations, proposals and review
decisions, tasks, explicit snapshots and attributed commit receipts. The
metadata store, not stale configuration, determines current membership.

Audited commits reserve journal capacity, record the authenticated intent before
saving, and record a result only after observing the actual project digest. An
interrupted save is reconciled against the prior and target digests; an unknown
digest fails closed for operator investigation. Retrying an identical operation
identity returns the recorded receipt, not a second write. An earlier unconfirmed
operation is not automatically applied. Separate store files are not a distributed
transaction database: cooperative ownership, durable file writes and journal
reconciliation are the design assumptions; abrupt power-loss testing is pending.

The optional TLS collaboration host is isolated from the native Studio runtime
host. It never proxies runtime/development grants, source paths, hardware or
vehicle commands. Its fixed browser workbench and native JSON clients use the
same service authority, project membership checks and expiry checks. Remote
clients require explicitly configured TLS 1.3, a matching configured HTTPS
origin and a certificate trusted by their clients. No CORS, cookies, automatic
artifact discovery, cloud dependency or third-party library was added. The
loopback HTTP fixture path remains for the prior independent tests only.
The default Studio entrypoints do not start collaboration.

## Scope implementation

| Scope | Candidate implementation |
| --- | --- |
| 1–3 Optional collaboration, local operation, shared projects | Explicit operator launcher; local Studio paths unchanged; explicit project provisioning |
| 4–7 Identities, membership and roles | Operator-provisioned expiring credentials, durable project-scoped users/teams, four role policies and revocation |
| 8–10 Comments/discussions/annotations | Revision-bound entity-kind/ID references and authenticated durable comments |
| 11–13 Review and proposed changes | Author submission, assigned independent reviewer, decision, returned proposal revision and reassignment after reviewer removal |
| 14–17 History, snapshots and comparisons | Durable activity and commit digest history, explicit canonical snapshot bytes, reused architecture and line comparison; source text comparison is local only |
| 18–21 Concurrent editing, optimistic CAS, conflicts and resolution | Whole-project revision and metadata sequence CAS, journaled writes, explicit draft comparison and base adoption; no silent rebase |
| 22–23 Presence and shared selection | Explicit publication, current revision only, 30-second TTL and revoked-member removal |
| 24–27 Reviews, activity, assignment, notifications | Authenticated review state machine, activity and task records; optional authorized polling in workbench |
| 28 Offline and reconnect | Explicit scoped outbox; local file export/import, idempotent retry, stop on conflict; no automatic sending |
| 29–30 Export, backup, recovery | Explicit project package export, offline operator backup, digest-validated recovery into empty directory and reactivation gate |
| 31–32 Attribution and isolation | Server-derived actor, ordered durable journal and receipts, explicit distinct project directories and per-operation authorization |

Entity references are project- and revision-bound identifiers, not a full
semantic binding to every native requirements/source/component subsystem.
Review approval is advisory engineering evidence; it never applies a proposal,
changes a controlled baseline, or implies safety certification. Team membership
is informational within a project; access is granted per admitted user and role.
No identity provider integration beyond operator-provisioned credentials is claimed.

## Operator deployment — candidate, qualification required

Use disposable data until the real-store, TLS, browser and full regression tests
have passed and the operator has independently reviewed identity, backup,
certificate, host/network and retention policy.

1. Choose distinct existing private directories containing valid project.json
   documents. Provision them through the existing trusted workspace CLI.
   Protect directories and configuration with OS account permissions; the
   store is designed for cooperative ownership, not a hostile local filesystem.
2. Copy collaboration/operator-config.example.json outside the repository.
   Replace placeholders with a real trusted HTTPS origin, explicit bind IP and
   port, absolute key/certificate paths, and an explicit project allowlist.
   Each project contains id, directory and initialMembers, each member with
   subject, role and team (null if none). Credentials contain subject,
   tokenSha256 and expiresAt (Unix milliseconds). The token is 32 cryptographically
   random bytes encoded as 64 lowercase hex characters; hash that encoded
   string using SHA-256. Do not store raw tokens in the configuration, logs,
   Git or shared files. Provision actual identities; do not use test fixtures.
   On POSIX, the config and TLS private key must be owner-private. On Windows,
   enforce equivalent ACLs. Use an enterprise-trusted certificate and secure
   credential delivery. Do not disable certificate validation.
3. For each explicitly selected project, initialize once using:
   `node cli/collaboration.mjs initialize --authorize-collaboration --config <absolute-config> --project <id>`.
   Existing metadata is refused; never reprovision a lost or corrupted ledger.
4. Start the optional host:
   `node cli/collaboration.mjs serve --authorize-collaboration --config <absolute-config>`.
   Open the printed HTTPS origin in a browser and explicitly enter project ID
   and issued session token. No native runtime token, project path, controlled
   baseline or source data is transmitted automatically. The workbench is a
   separate optional browser surface rather than an embedded native Studio pane.
5. The UI provides configuration drafting, current-base comparison, manual
   conflict resolution, project membership and team management, proposals,
   reviews, comments, tasks, snapshot comparison, local source comparison,
   explicit selection, optional activity polling and explicit package export.
   Queue operations while disconnected; reconnect to the same project and
   authenticated subject. Export the outbox explicitly before closing the tab
   if needed; import it only into its original scope. Never change an existing
   operation identity to force retry. Discard conflicting work only after
   preserving the needed copy; create a new operation after manual resolution.
6. Revoke project access using the administrator membership event. It persists
   across service reconstruction. To revoke a credential globally, stop the
   service, remove the credential digest from the private operator config,
   rotate any compromised credential and restart. Tokens expire and are
   rechecked on every request. Already-authorized exported data cannot be
   remotely erased. Browser credentials remain in tab memory only.
7. For an offline backup, stop the owner and run:
   `node cli/collaboration.mjs backup --authorize-collaboration --config <absolute-config> --project <id> --output <new-absolute-file>`.
   The output is private on POSIX and never overwrites an existing file.
   Store encrypted backups under organizational retention/access policies.
   Resolve pending journal intents before backup.
8. Recover only into an empty new directory:
   `node cli/collaboration.mjs recover-new --authorize-collaboration --backup <absolute-backup> --directory <empty-absolute-dir> --acknowledge-credential-rotation`.
   Both metadata and project bytes are validated. The recovery marker prevents
   serving the directory until the operator independently reconciles all
   membership changes/revocations since the backup and issues fresh credentials.
   Do not remove the marker merely because digest checks passed. If authoritative
   revocation evidence is unavailable, do not reactivate the recovered project.
   The marker is a trusted-operator control, not a cryptographic authorization.
   Do not restore an older live metadata file to undo revocation.

Metadata is limited to 4,000,000 bytes and 2,000 events, with reserved journal
capacity for a commit result. The outbox is limited to 64 operations and bounded
data. Retention/archival is explicit; when limits are reached, writes stop rather
than silently deleting history. Larger-scale replication, high availability,
independent security qualification and long-running resource benchmarks are
not established by this candidate.

## Verification record

Node v22.16.0: the exact remote blobs for collaboration/client.mjs
(`10b7bd7ff551bad3bc97130dabf76144ee3f99f3`) and
tests/collaboration-client.test.mjs
(`1c1b446ac97b21affcdf8b0e32a2ce7434168a49`) were copied locally, checked by
git hash-object and executed with node --test. **3 tests passed, 0 failed**.

The fetched metadata and service modules were also executed in an isolated
JavaScript fixture harness with module syntax normalized, JSON clone/encoder
polyfills, in-memory store adapters and deterministic digest doubles:
16 checks passed (cross-project denial, viewer denial, concurrent metadata CAS,
idempotent repeat, self-approval denial, proposal revision and review, team
association, snapshot, presence, expiry, export, interrupted journal, recovery,
operation-ID conflict, persistent-state reconstruction denial, other-project
integrity). This is not Node filesystem or TLS evidence. Ten fetched JavaScript
modules/tests passed normalized syntax parsing.

Added deterministic repository test files:
- tests/collaboration-workflows.test.mjs — real storage, role and workflow changes,
  snapshot/export, concurrent metadata writes, restart and interrupted journal.
- tests/collaboration-client.test.mjs — scoped offline outbox and explicit retry.
- tests/collaboration-tls.test.mjs — two independent verified HTTPS clients,
  real storage, CAS, access denial, revocation and allowlisted UI assets.
  OpenSSL is required to generate an ephemeral test certificate; if absent,
  the test reports a skip.
- tests/collaboration-operator.test.mjs — provisioning, backup and recovery gate.

Run `node --test tests/collaboration*.test.mjs`, then `npm test` from the exact
merged checkout. Full Git checkout still fails DNS resolution in the current
execution environment; real-store/TLS/backup integration and complete suite
execution are NOT RUN here. Browser interaction, cross-machine deployment,
certificate lifecycle, accessibility and independent security qualification
remain unverified. Do not represent this candidate as a fully qualified
distributed engineering platform merely because it was merged.

## Revision integrity and live authorization update

New provisioning creates a version 2 collaboration ledger containing the initial
canonical project SHA-256. Replay verifies the ordered commit chain and that
new target references and review decisions belong to the recorded head.
An unexpected project digest blocks reads, writes, serving and backup. A
pending journal may be reconciled only against its recorded prior or target
digest. Historical proposals, comments and tasks are explicitly labelled;
an old proposal cannot receive a new current-revision review. Its author
must revise it against the current revision and request a new independent
review. The workbench now retrieves project configuration and workflow state
in one serialized authorized workspace request.

Existing version 1 ledgers remain readable for inspection and recovery but
the configured host refuses to serve them until explicitly anchored. Stop the
service, retain verified backups, independently establish the original project
digest and current project and metadata digests, then run:

```text
node cli/collaboration.mjs anchor-legacy --authorize-collaboration --config <absolute-config> --project <id> --initial-project-sha256 <original-sha> --expected-project-sha256 <current-sha> --expected-metadata-sha256 <metadata-sha>
```

The operation preserves historical events and rejects inconsistent histories,
pending journals, changed digests and mismatched head revisions. Do not invent
a historical baseline or edit the ledger to get a passing migration. If the
evidence is incomplete, keep the project offline pending review. Recovered
directories retain the existing independent reactivation gate.

The recommended operator config is now version 2. Use the existing TLS and
explicit project allowlist fields, with an absolute `credentialsFile` instead
of inline credentials. Copy `collaboration/credentials.example.json` into an
operator-private directory and provision the actual user records in its
`credentials` array (version 1 registry). Replace the file atomically with a
private regular file when rotating or removing a credential. The server
revalidates the file at each authenticated operation; it never falls back to
a cached identity when the file is absent, invalid or changes during reading.
Credential removal affects new operations across all projects and persists
across restart. Already admitted operations may finish; previously exported
copies cannot be revoked. Version 1 operator config with inline credentials
remains compatible and requires a restart for global credential changes.
Real identity issuance and protected OS paths remain operator responsibilities;
this is not enterprise SSO or a deployment to a real customer network.

### Actual local verification, superseding earlier NOT RUN entries

The full checkout is still DNS-blocked. Instead, the exact source dependency
set for nine collaboration Node test files was reconstructed from connector
reads. All 19 local Git blob hashes matched their remote source revision
(`60813bea8db3e824530005f1a8ebaaa24a5a8623`).
On Linux x86_64, Node 22.16.0 and OpenSSL 3.5.5, **20 tests passed, zero
failed and zero skipped**. This includes actual durable project and metadata
store operations, interrupted journal reconciliation, two independent HTTP
clients, two independent certificate-verified TLS clients through the configured
operator launcher, concurrent writes, offline conflict, rotation and revocation
without restart, revoked access after restart, isolation, backup/recovery,
legacy anchoring, stale review refusal, outbox and launcher tests. It does not
use the earlier normalized-source fixture harness. See
[the exact-source verification record](wp08-collaboration-local-verification.json).

The additional static-asset TLS test, live browser interaction, full repository
regression, cross-host testing and independent production security qualification
remain unexecuted in this source subset. The native requirements/source
artifact semantics are not yet fully linked to authoritative project entities.
Keep collaboration opt-in and retain the independent production activation gate.
