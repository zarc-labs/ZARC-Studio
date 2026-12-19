# Error Propagation

This document specifies the error taxonomy, error handling rules per layer, error recovery strategies, and cross-layer error propagation rules for ZARC-Studio.

## 1. Error Taxonomy

The error taxonomy is defined in `core/errors.mjs` and shared by every layer.

### 1.1 Error Codes

| Code | String | Category | When |
|------|--------|----------|------|
| `INVALID_INPUT` | `invalid-input` | Contract violation | A value fails validation: wrong type, out of range, bad shape, pattern mismatch. |
| `UNSUPPORTED_VERSION` | `unsupported-version` | Contract violation | A document or protocol version is not registered or not admitted. |
| `LIMIT_EXCEEDED` | `limit-exceeded` | Resource bound | A bounded resource (size, count, nesting, nodes, array length) exceeds its cap. |
| `UNKNOWN_IDENTIFIER` | `unknown-identifier` | Contract violation | A name, method, schema, or identifier is not in the admitted set. |
| `CONFLICT` | `conflict` | State violation | A state transition is illegal: resetting during drain, downgrading a schema, mutating identity between updates, saving over a newer revision. |
| `CANCELLED` | `cancelled` | Lifecycle | An operation was cancelled before completion. |
| `INTERNAL` | `internal` | Fault | A bug or unexpected condition. A non-`StudioError` thrown value is reported as `internal`. |

### 1.2 Error Class

```javascript
class StudioError extends Error {
  code: string;      // one of the seven codes above
  message: string;   // human-readable diagnosis
  details: any;      // optional structured context (bounded by LIMITS.PAYLOAD_BYTES)
}
```

### 1.3 Error Helpers

```javascript
fail(code, message, details)           // throws StudioError immediately
expect(condition, code, message, details)  // throws if condition is falsy
codeOf(value)                          // extracts code from StudioError, returns INTERNAL for others
describe(value)                        // "code: message" string for logs
isStudioError(value)                   // true if value is a StudioError
```

## 2. Error Handling Rules Per Layer

### 2.1 Core Layer (`core/`)

**Rule:** Throw `StudioError` with a stable code. Never swallow. Never catch and re-throw with a different code.

- `core/errors.mjs` defines the taxonomy and throws.
- `core/clock.mjs` uses `expect()` for input validation and throws `LIMIT_EXCEEDED` for clock exhaustion.
- `core/bus.mjs` isolates handler failures: a throwing handler is recorded in `errors[]` and the remaining handlers and messages still run. The bus never propagates handler exceptions to the publisher.
- `core/schema.mjs` throws `UNSUPPORTED_VERSION` for unregistered versions, `CONFLICT` for downgrade attempts, `CONFLICT` when a migration step function throws an exception, and `INTERNAL` when a migration step produces a document with the wrong version number.
- `core/contracts.mjs` throws `INVALID_INPUT` for shape violations, `LIMIT_EXCEEDED` for budget violations, `UNSUPPORTED_VERSION` for protocol version mismatches, `CONFLICT` for state conflicts (identity changes between updates, terminal status rollback).

### 2.2 Domain Layer (`lab/`)

**Rule:** Throw `Error` with a descriptive message. Domain modules (`lab/domain.mjs`, `lab/project.mjs`) use plain `Error`, not `StudioError`. Validation failures are thrown, not returned.

- `lab/domain.mjs` `validate()` throws `Error` with messages like `"Invalid project"`, `"Dependency cycle"`, `"CPU budget exceeded"`.
- `lab/project.mjs` `parseProject()` throws if the text is not valid JSON or fails domain validation.
- `lab/simulation-engine.mjs` imports `core/errors.mjs` and uses `expect()` for input validation.

### 2.3 View Layer (`lab/renderer.mjs`)

**Rule:** Throw `Error` for initialization failures (missing Babylon.js, asset parse failure). The renderer does not throw during `sync()` — it applies whatever state it can and leaves the rest unchanged.

- `makeRenderer()` throws if `globalThis.BABYLON` is absent.
- `loadAsset()` throws if the asset exceeds the size limit or fails glTF parsing.
- `sync()` never throws — it rebuilds markers and arcs from the snapshot, disposing old ones first.

### 2.4 App Layer (retired: `lab/app.mjs`)

`lab/app.mjs` was removed in commit `122205d0` ("Retire previous frontend applications and legacy tree") and does not exist, and `app` is no longer declared in `architecture/boundaries.json`, the enforced layer manifest read by `tools/architecture.py`. The composition root is now `studio/app.mjs`, loaded by `index.html`. The rules below state the behaviour the retired app layer was held to; this document does not assert that `studio/app.mjs` implements them.

**Rule:** Catch domain and renderer errors, report them as diagnostics, and leave the previous state intact.

- Configuration edits follow preview → validation → explicit commit → audit → snapshot. Failed validation leaves state unchanged.
- New/Open fully validate before any confirmation. A failed validation is reported, not swallowed.
- The epoch counter supersedes stale asynchronous reads. A superseded read neither delivers a result nor clears newer state.

### 2.5 Service Layer (`services/storage.mjs`)

**Rule:** Throw `Error` with a descriptive message. Storage errors are not `StudioError` — they are operational failures (file missing, lock lost, corrupt data).

- `openProjectStore()` throws if the directory is not absolute, not a directory, or already locked.
- `save()` throws if the expected SHA-256 does not match (stale revision), if the current project is corrupt, or if the previous project is corrupt.
- `close()` stops admitting new operations, waits for all in-flight operations to complete, then releases the lock.

### 2.6 Runtime Layer (`runtime/bridge.mjs`)

**Rule:** Resolve promises with a result object, never reject. A failure is reported as `{state: 'FAILED', error: string}`.

- `discoverRuntime()` resolves with provider descriptors or a failed result.
- `RuntimeSession.start()` resolves with a result object. A thrown error becomes `failed(error)`.
- `verifyCompleted()` throws `TypeError`/`Error` for assertion failures (digest mismatch, identity mismatch). These are host-level verification failures, not contract violations.

### 2.7 Desktop Layer (`desktop/ipc.mjs`, `desktop/main.mjs`)

**Rule:** Catch all errors from the IPC handler and return an `errorResponse()`. The renderer never sees an unhandled exception.

- `errorFromCaught(request, caught)` converts any caught value to a frozen error response with a stable code.
- A `StudioError` carries its code. A non-`StudioError` carries `INTERNAL`.
- The message is bounded to `LIMITS.MESSAGE` (2048 characters).

## 3. Error Recovery Strategies

### 3.1 Validation Recovery

| Failure | Recovery |
|---------|----------|
| Invalid project document | Report the validation error. Leave the current project intact. The user must fix the document or choose a different one. |
| Invalid IPC payload | Return `errorResponse` with `INVALID_INPUT`. The renderer shows the error. The request is not applied. |
| Version mismatch | Return `errorResponse` with `UNSUPPORTED_VERSION`. The document is refused, not half-applied. |
| Limit exceeded | Return `errorResponse` with `LIMIT_EXCEEDED`. The payload is refused before it is walked. |

### 3.2 State Recovery

| Failure | Recovery |
|---------|----------|
| Stale revision (save conflict) | Return `errorResponse` with `CONFLICT`. The renderer reports the conflict. The user must reload and retry. |
| Corrupt project file | Storage reports `state: 'CORRUPT'` with a reason. The user can attempt `restorePrevious()` or explicit recovery. |
| Lost lock | Storage throws `'Project directory lock ownership changed'`. The store is closed. The user must reopen. |
| Operation timeout | The operation runner marks the operation as `failed` with `operation.timeout`. Cleanup is requested from the adapter. |

### 3.3 Bus Recovery

| Failure | Recovery |
|---------|----------|
| Handler throws | The bus records `{topic, reason}` in `errors[]`. The remaining handlers and messages still run. The publisher sees `delivered` increment, not an exception. |
| Queue full | `publish()` returns `false` and increments `dropped`. The publisher can check `bus.dropped` to detect backpressure. |
| Reset during drain | The bus throws `CONFLICT`. A reset during dispatch is illegal. |

### 3.4 Renderer Recovery

| Failure | Recovery |
|---------|----------|
| Asset parse failure | `loadAsset()` throws. The previous geometry and status remain intact. `disposeAsset()` is not called. |
| Asset size exceeded | `loadAsset()` throws before parsing. No GPU resources are allocated. |
| Shadow/pipeline creation failure | Caught silently. The renderer continues without shadows or post-processing. |
| Quality degradation | FPS below 36 triggers hardware scaling increase. FPS below 26 disables bloom and reduces shadow refresh rate. |

## 4. Cross-Layer Error Propagation Rules

### 4.1 Core → Domain

Domain modules throw plain `Error` with descriptive messages. Only `lab/simulation-engine.mjs` imports `core/errors.mjs` and uses `expect()` for input validation. The `fail()` in `lab/domain.mjs` is a local helper that throws plain `Error`, not `StudioError`. A core error thrown in a domain context carries its stable code only when the domain module explicitly imports `core/errors.mjs`.

### 4.2 Domain → App

Domain errors are plain `Error` instances (not `StudioError`). The app layer catches them and reports them as diagnostics. The app layer does not let a domain error reach the renderer unhandled.

### 4.3 App → Desktop (IPC)

The desktop IPC handler catches all errors and converts them to `errorResponse()`:

```javascript
try {
  const result = handleInvocation(invocation);
  return okResult(method, request, result);
} catch (caught) {
  return errorFromCaught(request, caught);
}
```

A `StudioError` carries its code. A plain `Error` carries `INTERNAL`. The renderer sees a frozen response with a stable code and a bounded message.

### 4.4 Desktop → Runtime

The runtime bridge resolves promises with result objects. A child process failure is `{state: 'FAILED', error: string}`. A verification failure throws `Error` (digest mismatch, identity mismatch), which the desktop host catches and converts to an IPC error response.

### 4.5 Renderer → App

The renderer does not throw during `sync()`. It throws during initialization (`makeRenderer()`) and asset loading (`loadAsset()`). The app layer catches these and reports them to the user.

### 4.6 Bus Isolation

The bus isolates handler failures. A handler that throws does not affect:

- Other handlers for the same topic.
- Other messages in the queue.
- The publisher (which sees `publish()` return `true` or `false` for queue full).

Handler errors are recorded in `bus.errors[]` with `{topic, reason}`. The `reason` is the `describe()` output of the caught value.

### 4.7 Error Propagation Summary

```
core (StudioError with stable code)
  ↓ throws directly
domain (Error with descriptive message, or StudioError via core)
  ↓ caught by app
app (catches, reports as diagnostic, leaves state intact)
  ↓ IPC boundary
desktop (catches all, returns errorResponse with stable code)
  ↓ resolves or throws
runtime (resolves with result object, throws for verification failures)
  ↓ caught by desktop
renderer (throws on init/asset, never on sync)
  ↓ caught by app
```
