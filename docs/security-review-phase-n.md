# Phase N — Reliability and Defensive Security Review

**Date:** 2026-12-12
**Reviewer:** Qoder Engineering Agent
**Scope:** `core/`, `lab/`, `services/`, `runtime/`, `desktop/`, `cli/`, `package.json`
**Reference:** Directive Phase 20 (SEC-001 through SEC-032), `docs/risks.md`

---

## 1. Executive Summary

ZARC Studio exhibits a **mature defensive security posture** for a local-first engineering tool. The codebase demonstrates deliberate, defense-in-depth design choices across every reviewed module: bounded inputs, closed shapes, prototype-pollution guards, opaque host-issued grants, loopback-only networking with token authentication, process namespace containment, and SHA-256 artifact integrity verification.

**Overall assessment: STRONG foundation with specific gaps in formal audit trails, dependency scanning automation, and secret storage encryption.**

| Area | Rating | Summary |
|---|---|---|
| Input validation | **Strong** | Bounded JSON, closed shapes, UTF-8 byte budgets, prototype-pollution guards |
| File admission | **Strong** | O_NOFOLLOW, staged writes, SHA-256 revision tracking, lock ownership |
| Network security | **Strong** | Loopback-only, timing-safe token auth, strict CSP, origin enforcement |
| Runtime isolation | **Strong** | bubblewrap PID+network namespace, process group supervision |
| Dependency integrity | **Moderate** | Single dependency, no known CVEs, but no automated scanning pipeline |
| Plugin boundaries | **Strong** | Declarative-only extensions, no code execution, signature verification flagged as false |
| Audit trails | **Weak** | Error codes and diagnostics present; no formal security audit log |
| Secret management | **Moderate** | Random tokens, timing-safe comparison; localStorage recovery unencrypted |
| Error handling | **Strong** | Typed error taxonomy, safe message truncation, no stack trace leakage |
| Recovery | **Strong** | Staged writes, backup/previous revision, explicit operator recovery |

---

## 2. Input Validation Assessment

### 2.1 Core Contract Validation (`core/contracts.mjs`)

The contract module implements comprehensive input validation for the entire native IPC surface (12 methods):

- **Closed shapes:** Every object is validated against an explicit field allowlist. Unknown fields are rejected (`shape()` function, line 331).
- **Bounded JSON:** `validateBoundedJson()` enforces node count (4096), nesting depth (8), key count (64), array length (512), string length (4096), and a 2MB UTF-8 byte budget.
- **UTF-8 byte accounting:** `encodedBytes()` charges multibyte characters correctly, preventing UTF-16 length bypass.
- **Prototype pollution protection:** `FORBIDDEN_KEYS` rejects `__proto__`, `constructor`, `prototype` (line 161). `isPlainObject()` verifies `Object.prototype` or null prototype.
- **Identifier patterns:** Strict regex patterns for IDs (`/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/`), grants (`/^[A-Za-z0-9][A-Za-z0-9._~+-]{7,127}$/`), file names (no path separators).
- **Enumerated values:** All status, severity, role, type and method fields are validated against frozen allowlists.

### 2.2 Source Workbench (`core/source-workbench.mjs`)

- Text bounded to 2MB / 10,000 rows / 4096 query characters.
- Search is literal only (no regex execution), preventing ReDoS.
- Workspace operations validate document sets (128 max, 2MB aggregate).
- Trace parsing enforces strict schema (exact key set, monotonic timestamps).

### 2.3 Domain Validation (`lab/domain.mjs`)

- Project documents validated against version, name, kind, architecture, parameter ranges.
- ECU, service, link, package arrays bounded (128, 256, 512, 32 respectively).
- CPU budget enforced per ECU. Dependency cycle detection present.
- Package validation rejects executable capabilities (`capabilities[0] !== 'signal-definitions'`).

### 2.4 CLI Input (`cli/main.mjs`)

- File size bounded to `MAX_PROJECT_BYTES` (2MB).
- Batch commands limited to 16, each argument bounded to 4096 bytes, total output to 4MB.
- Argument parsing validates option uniqueness and types.

### 2.5 Desktop Server (`desktop/main.mjs`)

- Request body bounded to 64KB (`MAX_BODY`).
- Content-type enforced as `application/json`.
- Static asset map is closed (explicit allowlist of paths).
- Static file size bounded to 32MB (`MAX_STATIC`).
- Server timeouts configured: request 15s, headers 5s, keep-alive 2s.
- Max connections capped at 16.

**Finding:** Input validation is consistently applied across all entry points. No unbounded input paths identified.

---

## 3. File Admission Security

### 3.1 Storage Service (`services/storage.mjs`)

- **Path validation:** Absolute paths required, resolved via `realpath()`.
- **File type enforcement:** `O_NOFOLLOW` prevents symlink attacks. `nlink === 1n` ensures regular files only.
- **Size enforcement:** Pre-stat and post-stat size checks with `BigInt` comparison.
- **Race condition mitigation:** Triple-stat pattern (before stat, after stat, final name stat) detects mid-read modifications.
- **Staged writes:** New content written to temp file, synced, then atomically renamed.
- **Lock ownership:** Random 32-byte token written to lock file, verified before every operation.
- **SHA-256 revision tracking:** Every read and write carries a content digest; stale revisions rejected.
- **Backup chain:** previous → recovery cascade preserves data integrity.

### 3.2 Runtime Bridge (`runtime/bridge.mjs`)

- `O_NOFOLLOW` on all retained evidence file reads.
- Bounded file reads (8MB + 4KB limit).
- `realpath()` canonicalization for artifact paths.
- Path traversal prevention: `..` and `.` rejected in artifact names.

### 3.3 Python Bridge (`runtime/bridge.py`)

- `path.resolve(strict=True)` for all trusted paths.
- Symlink rejection: `not path.is_symlink()` checked before file reads.
- Output directory created with mode `0o700`.
- Output must be new and outside both source checkouts.

### 3.4 glTF Asset Import (`lab/renderer.mjs`, `lab/gltf.mjs`)

- Asset size bounded to 8MB.
- Parsed locally by `lab/gltf.mjs` before GPU work.
- No external resource fetching.

**Finding:** File admission is well-controlled. The storage service implements enterprise-grade race-condition mitigation. One observation: the lock mechanism is cooperative (same-process), not adversarial — this is documented and accepted.

---

## 4. Dependency Integrity

### 4.1 Current Dependency Surface

| Dependency | Version | Purpose | npm audit |
|---|---|---|---|
| `babylonjs` | 7.54.3 | 3D rendering (UMD, local only) | 0 vulnerabilities |

**Total production dependencies: 1** (plus its transitive closure).

### 4.2 Observations

- **Minimal dependency surface** is a significant security strength. Only one production dependency.
- **No known CVEs** per `npm audit` at time of review.
- **No postinstall scripts** or dynamic dependency loading observed.
- **Lockfile present** (`package-lock.json`) ensures reproducible installs.
- **WebGPU disabled deliberately** — the UMD build would pull external wasm, which the offline candidate must not request (`lab/renderer.mjs` line 3 comment).

### 4.3 Gaps

- **No automated dependency scanning** in CI (no Dependabot, no Snyk, no `npm audit` in workflows).
- **No SBOM generation** despite SEC-010 requiring it.
- **No license compatibility check** automation despite R09 in `docs/risks.md`.
- **babylonjs is a large dependency** (~3MB UMD bundle) with its own supply chain; its integrity is only protected by `package-lock.json` hash.

**Finding:** The minimal dependency count is excellent. The absence of automated scanning is the primary gap.

---

## 5. Runtime Isolation Assessment

### 5.1 Process Containment (`runtime/bridge.py`)

- **bubblewrap (`bwrap`) namespace containment** for firmware profiles:
  - `--unshare-pid`: Dedicated PID namespace.
  - `--unshare-net`: Network namespace isolation (prevents external network access).
  - `--die-with-parent`: Children terminate if parent dies.
  - Filesystem: bind mount `/`, dedicated `/dev`, `/proc`.
- **Namespace verification:** `namespace_ready()` reads `/proc/self/ns/pid` and `/proc/self/ns/net` to confirm actual namespace difference, not just bwrap presence.
- **Process group supervision:** `os.killpg()` with SIGTERM → timeout → SIGKILL escalation.
- **Output containment:** Dedicated output directory per session, outside both source checkouts.

### 5.2 Desktop Server Isolation (`desktop/main.mjs`)

- **Loopback-only binding:** `server.listen(port, '127.0.0.1', ...)`.
- **Host header validation:** `req.headers.host !== new URL(origin).host` → 403.
- **Remote address check:** `req.socket.remoteAddress !== '127.0.0.1'` → 403.
- **Origin enforcement:** Same-origin required for API requests.
- **CSP:** Strict Content-Security-Policy with `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`, `form-action 'none'`.
- **Security headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

### 5.3 Extension SDK Boundaries (`lab/extension-sdk-v1.mjs`)

- **No code execution:** `executable: false` declared and enforced.
- **Declarative-only:** Packages limited to `signal-definitions` capability.
- **Signature verification:** Explicitly `false` — documented as not yet implemented.
- **Manifest validation:** Strict field checking, bounded sizes.

**Finding:** Runtime isolation is strong. The bubblewrap containment is real and verified, not just declared. The desktop server has defense-in-depth with multiple origin/identity checks.

---

## 6. Data Handling Review

### 6.1 Local-First Processing

- All project data processed locally. No network exfiltration paths in reviewed code.
- The desktop server serves only to `127.0.0.1` and accepts only same-origin requests.
- CLI commands explicitly documented: "No command writes input files, executes compilers or providers, or connects to hardware."

### 6.2 Revision Control

- Save policy (`SAVE_POLICY` in `core/contracts.mjs`): validation before write, staged install, bounded history (32 revisions max).
- Conflict detection: `assertSaveable()` requires `expectedRevision === currentRevision`.
- Session ledger (`createSessionLedger()` in `lab/project.mjs`): tracks replacement and read generations to prevent stale operations.

### 6.3 Sensitive Data

- **Operator token:** Generated via `randomBytes(32)`, compared with `timingSafeEqual()`.
- **Grant tokens:** Generated via `randomBytes(24)`, opaque, validated against strict pattern.
- **Lock tokens:** Generated via `randomBytes(32)`, stored in filesystem with `0o600` permissions.
- **Preferences:** Stored in `localStorage` unencrypted (display settings only, no credentials).
- **Recovery data:** Stored in `localStorage` unencrypted (scratch notes text only).

### 6.4 Data Lifecycle

- Project documents: bounded 2MB, versioned, validated on parse and serialize.
- Scratch notes: bounded 64KB per note, 8 notes max, 20-step undo, explicit export/acknowledge flow.
- Simulation recordings: bounded 10,000 frames, bounded Recorder capacity.
- Runtime evidence: bounded 8MB per file, SHA-256 digested.

**Finding:** Data handling is conservative and well-bounded. The explicit operator acknowledge flow for note exports is a notable defensive pattern.

---

## 7. Gap Analysis vs Directive Requirements (SEC-001 through SEC-032)

| SEC Item | Status | Assessment |
|---|---|---|
| SEC-001 Security architecture | **Partial** | De facto architecture exists (loopback, grants, namespaces) but not formally documented as a security architecture. |
| SEC-002 Asset inventory | **Partial** | File admission controls exist; no formal asset inventory tool. |
| SEC-003 Threat modeling | **Not started** | `docs/risks.md` has 12 risks but no formal TARA or threat model. |
| SEC-004 Trust boundary modeling | **Partial** | Trust boundaries are implemented in code (loopback, grants, namespaces) but not modeled in a diagram. |
| SEC-005 TARA workflows | **Not started** | No TARA workflow implementation. |
| SEC-006 Cybersecurity requirements | **Partial** | Input validation and access control requirements are implemented; not traced as cybersecurity requirements. |
| SEC-007 Security requirement allocation | **Not started** | No formal allocation. |
| SEC-008 Mitigation tracking | **Partial** | `docs/risks.md` tracks risks with mitigations but not in a formal tool. |
| SEC-009 Security evidence management | **Partial** | `evidence/` directory exists with runtime evidence; no security-specific evidence. |
| SEC-010 SBOM browsing | **Not started** | No SBOM generation or browsing. |
| SEC-011 Dependency vulnerability reporting | **Not started** | `npm audit` clean but no automated reporting. |
| SEC-012 Secure-development checks | **Partial** | Tests exist; no security-specific development checks. |
| SEC-013 Secrets detection | **Partial** | No secrets in source code; no automated detection (e.g., gitleaks). |
| SEC-014 Secure credential storage | **Moderate** | Tokens generated securely; localStorage recovery unencrypted. |
| SEC-015 Certificate management | **Not started** | Not applicable to current local-only deployment. |
| SEC-016 Signing-key interfaces | **Not started** | Extension signature verification declared but not implemented. |
| SEC-017 Software signature verification | **Partial** | SHA-256 digest verification for runtime artifacts; no code signing. |
| SEC-018 Secure boot configuration | **N/A** | Not applicable to desktop application. |
| SEC-019 Secure update verification | **Partial** | Schema versioning and migration steps exist (`core/schema.mjs`); no update mechanism. |
| SEC-020 Role-based access control | **Partial** | Workspace roles defined (explorer, student, engineer, etc.) but explicitly presentation-only; authorization via grants. |
| SEC-021 Least-privilege execution | **Strong** | bubblewrap PID+network namespace, O_NOFOLLOW, loopback-only server, declarative-only extensions. |
| SEC-022 Extension permissions | **Strong** | Extensions are declarative-only with no executable capabilities. |
| SEC-023 Security audit logs | **Gap** | Error codes and diagnostics exist; no formal security audit log (who did what, when). |
| SEC-024 Sensitive-data redaction | **Partial** | Error messages truncated; no formal redaction policy. |
| SEC-025 Incident documentation | **Not started** | No incident documentation process. |
| SEC-026 Remediation tracking | **Not started** | No remediation tracking tool. |
| SEC-027 Cybersecurity reporting | **Not started** | No security reporting dashboard. |
| SEC-028 ISO/SAE 21434 mapping | **Not started** | No mapping present. |
| SEC-029 R155/R156 evidence mapping | **Not started** | No mapping present. |
| SEC-030 Dependency integrity verification | **Partial** | `package-lock.json` provides integrity; no runtime verification of installed packages. |
| SEC-031 Defensive security regression tests | **Partial** | Extensive unit tests exist; no security-specific regression tests. |
| SEC-032 Validate security controls | **Partial** | Tests validate contract enforcement; no isolated security fixture tests. |

### Directive Principle Assessment

| Principle | Status | Evidence |
|---|---|---|
| Least-privilege permissions | **Strong** | bubblewrap namespaces, O_NOFOLLOW, 0o600 file permissions, loopback-only server |
| Strict input validation | **Strong** | Bounded JSON, closed shapes, prototype-pollution guards, UTF-8 byte budgets |
| Local-first processing | **Strong** | All processing local; no network exfiltration; loopback-only server |
| Explicit operator authorization | **Strong** | `--authorize-runtime` flag, grant-based access, confirm dialogs for destructive actions |
| Bounded memory/resource consumption | **Strong** | Queue limits (1024), drain limits (256), error limits (1024), node limits (4096), array limits (512) |
| Dependency integrity validation | **Moderate** | Lockfile present; no automated scanning or SBOM |
| Secure secret management | **Moderate** | Secure generation and comparison; localStorage unencrypted for recovery |
| Audit trails | **Gap** | Error codes present; no security audit log |
| Safe error handling | **Strong** | Typed error taxonomy, no stack trace leakage, message truncation |
| Controlled recovery | **Strong** | Staged writes, backup chain, explicit operator recovery, session ledger |

---

## 8. Prioritized Security Improvements

### Priority 1 — Critical (Address Before Next Release)

1. **Add security audit logging (SEC-023).** Implement a bounded audit log that records: operation identity, method, timestamp, outcome (admitted/denied), and provider identity. The bus infrastructure (`core/bus.mjs`) provides a natural integration point.

2. **Add automated dependency scanning to CI.** Integrate `npm audit` as a CI gate. Consider adding Dependabot or Renovate for automated vulnerability alerting. Current clean audit is good but unmonitored.

3. **Add security regression tests (SEC-031).** Create tests that specifically validate: prototype pollution rejection, grant pattern enforcement, path traversal prevention, token timing-safe comparison, and CSP header presence.

### Priority 2 — High (Address in Current Phase)

4. **Encrypt localStorage recovery data.** The scratch note recovery copy in `localStorage` is unencrypted. While not credentials, it is operator text. Consider Web Crypto API encryption with a session-derived key.

5. **Generate SBOM (SEC-010).** Produce a CycloneDX or SPDX SBOM from `package-lock.json` and make it browsable. This is a Directive requirement.

6. **Document trust boundary model (SEC-004).** Create a formal trust boundary diagram showing: renderer (untrusted) → loopback server (trusted) → runtime bridge (trusted) → bubblewrap namespace (contained) → host tools (trusted).

7. **Add rate limiting to desktop server.** The loopback server has no rate limiting. While bound to localhost, a compromised renderer could flood the API. Add a simple token-bucket rate limiter.

### Priority 3 — Moderate (Address in Following Phase)

8. **Implement secrets detection in CI (SEC-013).** Add gitleaks or trufflehog to CI to prevent accidental secret commits.

9. **Add postinstall integrity verification (SEC-030).** After `npm install`, verify installed package hashes match `package-lock.json` entries. Consider `npm ci --ignore-scripts` as a policy.

10. **Formalize security architecture document (SEC-001).** Extract the de facto security architecture from code comments and implementation into a standalone document.

11. **Add extension signature verification (SEC-016/SEC-017).** The extension SDK declares `signatureVerification: false`. Implement a signing and verification flow before extensions are admitted in production contexts.

### Priority 4 — Low (Track in Backlog)

12. **Map ISO/SAE 21434 and R155/R156 (SEC-028/SEC-029).** Compliance mapping is a documentation task, not a code task.

13. **Add incident documentation process (SEC-025).** Define an incident response template and process.

14. **Consider Content-Security-Policy `trusted-types` enforcement.** Add Trusted Types to prevent DOM-based XSS in the renderer, even though the current CSP is already strict.

---

## Appendix A: Reviewed Files

| Module | Files | Lines | Purpose |
|---|---|---|---|
| `core/` | `bus.mjs`, `clock.mjs`, `contracts.mjs`, `errors.mjs`, `schema.mjs`, `source-workbench.mjs` | ~1,828 | Headless core: contracts, validation, bus, clock, schema, text workbench |
| `lab/` | `app.mjs`, `domain.mjs`, `extension-sdk-v1.mjs`, `project.mjs`, `renderer.mjs`, `vendor.mjs`, `workspace.mjs` | ~2,252 | Lab UI: domain model, 3D renderer, extension SDK, project lifecycle, workspace |
| `services/` | `storage.mjs` | 170 | Trusted local operator storage with staged writes and SHA-256 tracking |
| `runtime/` | `bridge.mjs`, `bridge.py` | ~864 | Runtime bridge: process supervision, namespace containment, artifact verification |
| `desktop/` | `main.mjs`, `ipc.mjs` | ~417 | Loopback workspace server, runtime router, IPC composition |
| `cli/` | `main.mjs`, `workspace.mjs` | ~251 | CLI entry point, batch execution, project store commands |

## Appendix B: Security Controls Summary

| Control | Implementation | Location |
|---|---|---|
| Prototype pollution guard | `FORBIDDEN_KEYS` set, `isPlainObject()` | `core/contracts.mjs` |
| Bounded JSON | Node, depth, key, array, byte limits | `core/contracts.mjs` |
| Closed object shapes | Unknown field rejection | `core/contracts.mjs` |
| Timing-safe token comparison | `timingSafeEqual()` | `desktop/main.mjs` |
| Loopback-only binding | `127.0.0.1` listen address | `desktop/main.mjs` |
| CSP headers | Strict policy, no unsafe-inline/eval | `desktop/main.mjs` |
| Symlink attack prevention | `O_NOFOLLOW`, `is_symlink()` checks | `services/storage.mjs`, `runtime/bridge.py` |
| Staged atomic writes | Temp file → sync → rename | `services/storage.mjs` |
| Process namespace isolation | bubblewrap `--unshare-pid --unshare-net` | `runtime/bridge.py` |
| SHA-256 artifact verification | Content digest tracking | `services/storage.mjs`, `runtime/bridge.mjs` |
| Grant-based authorization | Opaque host-issued tokens | `core/contracts.mjs`, `desktop/ipc.mjs` |
| Revision conflict detection | `expectedRevision === currentRevision` | `core/contracts.mjs` |
| Bounded queues | 1024 message limit, 256 drain limit | `core/bus.mjs` |
| Declarative-only extensions | No code execution, capability restriction | `lab/extension-sdk-v1.mjs`, `lab/domain.mjs` |
