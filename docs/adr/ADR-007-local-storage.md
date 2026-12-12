# ADR-007: Local operator storage with cooperative lock

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio stores portable project documents on the local filesystem. The storage layer must keep authoritative project admission in the domain, own explicit filesystem access in the services layer, prevent concurrent writers from corrupting the project file, survive interruption, and not grant filesystem authority to the renderer.

## Decision

Implement **local operator storage** in `services/storage.mjs`:

1. **One version-1 configuration per selected directory.** The directory is chosen explicitly by the local operator.
2. **Cooperative exclusive lock.** `.zarc-studio.lock` with `wx` create, containing a random 32-byte token. Ownership verified by SHA-256 digest before every operation.
3. **Raw-byte revision digests.** Every read computes SHA-256. A save requires `expectedSha256`; stale is conflict.
4. **Staged write.** Write to temp file, sync, rename over destination. Failure leaves previous revision intact.
5. **Previous valid copy.** Current file backed up to `project.previous.json` before overwrite.
6. **Explicit recovery.** `restorePrevious()` moves current to `project.recovery.json` and installs previous.
7. **File and directory sync.** `fsync` on file and directory after every write.
8. **Serialized operations.** Every read/mutation enqueued behind a single `tail` promise.

## Rationale

1. **Domain owns admission.** The portable document is parsed and validated by `lab/project.mjs` before storage.
2. **Renderer has no filesystem authority.** All access goes through the desktop host IPC using grants, not paths.
3. **Conflict detection by digest.** A stale revision is a conflict, not a silent overwrite.
4. **Interruption survival.** Staged write means a crash mid-write leaves the previous file intact.

## Consequences

- **Positive:** A crash mid-write does not corrupt the current project.
- **Positive:** Concurrent instances are coordinated by the cooperative lock.
- **Positive:** The renderer has no filesystem authority.
- **Negative:** The lock is cooperative, not a hostile-root CAS.
- **Negative:** Only one revision of backup is retained.
