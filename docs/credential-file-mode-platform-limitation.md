# Credential file-mode guard: platform limitation

Provenance: `DELEGATED_AGENT_FIX_2026-12-18`. No reviewer, approver or review date is
recorded here; none was supplied. This document is a source-level disclosure written by
a delegated agent. It is not an independent security assessment, not a penetration test,
not a certification and not a legal determination.

## 1. What was measured

Three guards restrict who can read operator-owned private files. Each one checks that the
file is regular, has a single hard link and is size-bounded, and then asserts that the
POSIX group/other permission bits are clear. Measured at `04b27c34`:

| Site | Guard as measured | Behaviour on Windows |
|---|---|---|
| `services/collaboration-credentials.mjs:41` (`privateRecord`) | `(process.platform==='win32'\|\|(info.mode&0o077n)===0n)` | Short-circuits to `true`; the mode test never runs |
| `services/assistant-broker.mjs:41` (`openAssistantAudit`) | `(process.platform!=='win32'&&(info.mode&0o077)!==0)` → `fail()` | Test is skipped; the `0o600` requested at open time is never verified |
| `cli/collaboration.mjs:26` (`privateFile`) | `if(secret&&process.platform!=='win32'&&(info.mode&0o077)!==0) throw` | Skipped on Windows, and additionally skipped for any read the caller marks `secret=false` |

Two distinct exemption axes existed:

1. **Platform.** On `win32` the owner-only permission assertion did not run at all. This is
   not merely a cosmetic difference: Node reports NTFS permissions as a small fixed set of
   POSIX-like bits (`0o666`/`o444`), so even if the bits were compared they would not describe
   the real ACL. On Windows nothing in these three functions constrained who can read the file.
2. **Caller-declared secrecy.** `cli/collaboration.mjs` skips the mode assertion when
   `secret=false`. Measured call sites: the TLS private key is read with the default
   `secret=true`, and only the TLS **certificate** (`cli/collaboration.mjs:152`) is read with
   `secret=false`. A certificate is public material, so that axis is intentional and unchanged.

Before this change the skip was silent: the function returned as if the guard had run, and no
caller could tell the difference.

## 2. What the product does NOT implement

- No Windows ACL, owner or integrity-level control is implemented. Node's `fs` API exposes no
  ACL interface, and an ACL control would require either a new runtime dependency (not
  permitted here) or an external tool such as `icacls.exe` that may be absent or restricted on
  a given machine. No such tool is invoked, so **no ACL enforcement is claimed anywhere**.
- No encryption at rest for the credential registry or the assistant audit file.
- No protection against a process running as the same operating-system user.
- No independent assessment of these controls.

## 3. What the product does enforce, per platform

| Check | Linux / macOS / other POSIX-like | Windows (`win32`) |
|---|---|---|
| Credential registry is a regular file | enforced | enforced |
| Exactly one hard link (no symlink/hardlink aliasing) | enforced | enforced |
| Size bounded to 1 000 000 bytes | enforced | enforced |
| `fstat`/`lstat` identity unchanged across the read (TOCTOU) | enforced | enforced |
| Owner-only permission bits (`mode & 0o077 === 0`) | **enforced** | **NOT enforced** |
| Refuse when the permission bits cannot be read | **enforced (fails closed)** | not applicable |
| O_NOFOLLOW / O_NONBLOCK open flags | enforced where the platform provides them | best effort |

The last row of the table is new behaviour, and it is a strengthening: previously a `mode`
value that was not a usable integer evaluated as "private" on the assistant-broker and CLI
guards (`undefined & 0o077 === 0`) and passed the file. Those branches now fail closed.

## 4. How the limitation is made loud and machine-visible

Rather than pretending the guard ran, each module now reports its state:

- `services/collaboration-credentials.mjs` exports `credentialIsolationStatus(platform)`,
  `credentialModeAdmission({platform,mode})`, `MODE_BIT_EXEMPT_PLATFORMS` and
  `readCredentialRegistryWithIsolation(file)`. `createFileAuthenticator(...)` carries an
  `isolation` field.
- `services/assistant-broker.mjs` exports `assistantAuditIsolationStatus(platform)`; the audit
  sink returned by `openAssistantAudit(...)` carries `isolation`.
- `cli/collaboration.mjs` exports `collaborationIsolationReport()` and prints a
  `credential isolation NOT ENFORCED` warning to stderr when the launcher runs on a platform
  where the permission check was skipped.

The status objects state `enforced:false`, `mechanism:'none'`,
`skippedChecks:['owner-only-mode-bits']`, `aclEnforcementImplemented:false`, the residual
risk, and an explicit `doesNotClaim` list. `MODE_BIT_EXEMPT_PLATFORMS` is exactly
`['win32']`, so every platform that previously had the check keeps it.

## 5. Residual risk

On Windows, an operator who places the credential registry in a directory whose ACL grants
read access to other local accounts, or to a broad built-in group, will have that file read by
those principals, and the product will not detect or report the permission problem at read time
beyond the status above. The same-user risk exists on every platform: a process running as the
operator's own account can read the registry regardless of mode bits, because mode bits do not
restrict the owner. Registry contents are SHA-256 digests of bearer tokens, so a reader obtains
verifier input rather than a plaintext token; that limits but does not eliminate the exposure,
and it does not protect the assistant audit file or the TLS private key read through
`cli/collaboration.mjs`.

Recommended operator mitigation (not enforced by code): keep these files on an NTFS volume whose
ACL grants access only to the operator account, and prefer POSIX hosts where the mode assertion
actually runs.

## 6. Correction to a prior dated record (2026-12-18)

`docs/security-review-phase-n.md` is a dated review record (`**Date:** 2026-12-12` at line 3,
`**Reviewer:** Qoder Engineering Agent` at line 4). It rates the relevant areas
`**Strong**` — line 19 "File admission | **Strong**", line 250 "Least-privilege permissions |
**Strong** | bubblewrap namespaces, O_NOFOLLOW, 0o600 file permissions, loopback-only server" —
with no disclosure of the `win32` exemption measured in section 1. That conclusion described the
POSIX behaviour of the code at that revision.

Because that file is a historical review record, its conclusion is **not rewritten here**. This
section is the dated correction, and `docs/security-review-phase-n.md` is cross-referenced rather
than edited:

- The `0o600`/`0o077` file-permission control cited as evidence is **not enforced on Windows** at
  `services/collaboration-credentials.mjs:41`, `services/assistant-broker.mjs:41` and
  `cli/collaboration.mjs:26` (measured at `04b27c34`).
- A `**Strong**` rating for file admission is therefore only accurate for POSIX platforms; on
  `win32` the correct statement for that revision is "structural checks enforced, permission
  isolation not enforced".
- The same document already rates `Dependency integrity` as `**Moderate**` with "no automated
  scanning pipeline" (line 20); the dependency/contract change gate added in this package is
  recorded in `docs/dependency-change-gate.md` and is a record-presence gate, not a scanning
  pipeline, so that `**Moderate**` rating still stands.
