# WP08 — Engineering collaboration architecture and operator boundary

Status: **foundation candidate, not production-enabled; WP08 remains open.**
Source baseline: `4e60b4aa5b1cf2167f9ca3dc165407372a24ab91`.

## Decision

Use an optional authoritative collaboration service with optimistic, whole-project
revision comparison, initially a single process owning each explicitly admitted
project store. Keep the existing single-user and local trusted host paths unchanged.
Do not expose runtime or development authority through collaboration.

Alternatives considered:

| Approach | Benefits | Reasons for selection or deferral |
| --- | --- | --- |
| Git-backed collaboration | Proven history and offline branches | Useful for source documents, but does not by itself enforce engineering object authorization or validate project edits; do not make Git a second live project authority. |
| Peer-to-peer/CRDT | Fine-grained concurrent editing and offline merge | Defers incompatible engineering changes to a merge algorithm; harder to demonstrate semantic validity, project revocation and causal audit. Defer until a measured use case justifies it. |
| Central revision service with CAS | Explicit conflicts, straightforward project isolation, existing validation and locking | Selected for the foundation. Single writer per project; availability and throughput limits must be measured before distributed deployment. |
| Hosted third-party collaboration backend | Managed identity and persistence | No automatic artifact upload or provider commitment authorized; defer comparative evaluation and explicit approval. |

Existing source authorities: `services/storage.mjs::openProjectStore` and
`openWorkspaceStore` provide validated SHA-256 revisions, locking, backup and explicit
recovery. The collaboration adapter accepts the former store interface without
implementing a second project codec or disk store. The existing project context
identity in `core/project-context.mjs` is not an authorization grant.
`desktop/main.mjs` remains the local runtime host and must not be made remotely
reachable. Existing `requirements/draft-model.mjs` provides LOCAL REVIEW ONLY,
comments, history and draft comparison; `requirements/draft-store.mjs` provides
local CAS. Reuse these semantics in future authorized server workflows; do not
promote client-supplied local reviewer names to authenticated decisions.
`lab/architecture-model.mjs::compareArchitecture` and
`core/source-workbench.mjs::lineChange` are existing comparison functions.

## Candidate components and authority

- `services/collaboration.mjs`: opt-in project registry and service-side role
  checks. The trusted caller injects authentication and existing project stores.
  Each operation rechecks authenticated subject and project membership. The
  project queue orders reads, CAS commits and membership revocation. A revocation
  does not cancel a write already admitted ahead of it. Unknown and inaccessible
  projects both deny access. No remote request chooses a filesystem path.
- `services/collaboration-http.mjs`: separate opt-in IPv4 loopback-only JSON
  transport; exact Host, explicit bearer credential, no browser-origin requests,
  no credential in URLs, no CORS, bounded request body, connection and request
  limits, generic errors, no runtime routes. The optional credential adapter
  admits only operator-provisioned subject/digest/expiry records and stores no
  raw tokens. No production identity provider or TLS deployment is included.
- Configuration is an explicit trusted programmatic input, not a renderer
  preference or default application setting. No existing application entrypoint
  imports or starts the candidate. A project's registration is explicit consent
  to share its complete configuration with that project's admitted members.

| Role | Read | Commit validated project configuration | Revoke project membership |
| --- | --- | --- | --- |
| viewer | yes | no | no |
| contributor | yes | yes | no |
| reviewer | yes | no | no |
| administrator | yes | yes | yes, except self |

The reviewer role is reserved for later authenticated review operations; no
approval endpoint or formal safety decision exists in this slice.

## Operator instructions — isolated development only

Do not deploy this candidate to a network, proxy it, bind it to a public interface,
or use real confidential project artifacts. It has no production launcher.
The existing Studio application remains usable with zero collaboration configuration.

1. In a trusted Node test or development harness, provision distinct disposable
   project directories and open each once using `openProjectStore`. Store a
   validated project in each before admitting it.
2. Instantiate `createConfiguredAuthenticator({credentials})` with real operator
   identities if authorized; for tests use clearly marked fixtures only.
   Each record contains `subject`, `tokenSha256` (SHA-256 of a cryptographically
   random 32-byte token encoded as 64 lowercase hex characters), and
   `expiresAt` (integer Unix milliseconds). Keep raw tokens out of Git, logs,
   screenshots and artifacts. Do not reuse the desktop runtime operator token.
3. Instantiate `createCollaborationService({enabled:true,authenticate:auth.authenticate,projects})`.
   Every project entry has an explicit `id`, a distinct trusted store and
   `members` containing subject/role pairs. No projects are discovered
   automatically. Keep the store root private to the service owner.
4. Instantiate `createCollaborationHttpServer({enabled:true,service,port:0})`.
   Use its returned loopback origin with a native test client. No browser
   connection is supported. Close the transport before closing its project stores.
5. The three POST operations under `/api/v1/collaboration/` are:
   `read` with projectId, `commit` with projectId/expectedSha256/text (serialized
   project JSON), and `revoke` with projectId/subject. Request authorization is
   checked on the service side. A 409 on commit requires reload, human comparison
   and explicit resubmission against the new digest; never automatically overwrite.
6. For backup/recovery, stop the transport and store owner, use the existing
   trusted storage procedures on disposable data, and verify recovered digests.
   A commit receipt identifies the authenticated subject and prior/new digest;
   it is not a retained audit trail. Membership and credential revocation in
   this candidate are in memory. Restarting from stale configuration would
   reinstate access, so do not treat it as production-safe revocation. No ability
   to revoke copies already exported or cached by an authorized client is implied.

## Verification

Run `node --test tests/collaboration.test.mjs` for two independent HTTP clients,
explicit enablement, concurrent edits, stale/offline retry, revision receipts,
manual resubmission, access denial, forged actor refusal, membership revocation,
credential expiry/revocation and cross-project isolation. The fixture store is a
test double; this does not demonstrate actual disk persistence.

Run `node --test tests/collaboration-storage.test.mjs` for the adapter with the
actual trusted project store, validation, CAS, separate directories, close/reopen
and previous-revision recovery. Run the entire `npm test` suite for regression
coverage.

Execution recorded for this candidate: Node v22.16.0, three HTTP/authority tests
passed, zero failures. The locally executed files matched remote Git blob IDs:
`30079bca68f60f06cd8abdc01f47236e8f725305`,
`d3ec123eeb57d8e68f6ba756a6f6612d489542a5`,
`660db9ac37ad04edc501cc70eda5bc3f944388e0`.
Full checkout DNS resolution failed; the actual-storage test and full suite were
not run locally. No production or independent security qualification asserted.

## Scope closure and deployment gates

| Mission scope | Foundation state |
| --- | --- |
| 1–3 Optional, local-only, explicitly shared projects | Candidate service present; Studio integration and off-mode regression pending |
| 4–7 Identities, membership, four roles | Operator-provisioned user identities and project membership/role checks; teams, durable membership and production session lifecycle pending |
| 8–13 Comments, requirement discussions, annotations, review requests/decisions, proposed changes | Pending authenticated durable workflow; reuse local review semantics and canonical entity identity |
| 14–17 History, snapshots, configuration/source comparison | Existing storage backup and comparison functions identified; collaborative revision history and comparison UI pending |
| 18–21 Concurrent editing, CAS, conflicts, resolution | Whole-project CAS and explicit resubmission tested using two HTTP clients; semantic merge UI and actual-store execution pending |
| 22–24 Presence, shared selection, review/approval | Pending; selection sharing must be opt-in and project/revision scoped |
| 25–27 Activity, tasks, notifications | Pending durable authenticated records, bounded delivery and membership recheck |
| 28 Offline and reconnect | Reconnection and stale offline base simulated/tested; durable client outbox and idempotent retry pending |
| 29–30 Export, backup, recovery | Existing storage mechanisms reused by interface; collaboration metadata export and real recovery verification pending |
| 31 Auditable attribution | Authenticated receipt only; durable append-only attribution pending |
| 32 Isolation | Registry and role checks tested between distinct fixture stores; real-store isolation test pending execution |

Before distributed activation, implement durable membership/credential revocation,
an approved identity and session provider, TLS and authenticated transport,
atomic revision/attribution reconciliation (including lost-response retries),
bounded revision history, authenticated comments and review state machines,
explicit portable export, backup/restore of collaboration metadata, an offline
outbox with conflict resolution and idempotency, and Studio-native integration.
Review project-store aliasing, token rotation, resource limits and process
recovery. Perform multi-client negative and recovery testing using real stores,
remote test hosts and the selected identity provider. Explicitly verify local
off-mode parity, project isolation, role transitions and no exposure of native
runtime grants. No collaboration decision is formal automotive safety certification.
