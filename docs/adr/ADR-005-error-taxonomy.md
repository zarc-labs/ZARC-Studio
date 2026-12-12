# ADR-005: Stable error taxonomy with coded failures

## Status

Accepted — 2026-12-12

## Context

ZARC-Studio modules need a shared way to report failures that a caller, a log reader, and a test can agree on without parsing prose.

## Decision

Define a **closed error taxonomy** in `core/errors.mjs` with seven stable codes:

| Code | String | When |
|------|--------|------|
| `INVALID_INPUT` | `invalid-input` | A value fails validation (type, range, shape, pattern). |
| `UNSUPPORTED_VERSION` | `unsupported-version` | A document or protocol version is not registered. |
| `LIMIT_EXCEEDED` | `limit-exceeded` | A bounded resource exceeds its cap. |
| `UNKNOWN_IDENTIFIER` | `unknown-identifier` | A name, method, or schema is not in the admitted set. |
| `CONFLICT` | `conflict` | A state transition is illegal. |
| `CANCELLED` | `cancelled` | An operation was cancelled before completion. |
| `INTERNAL` | `internal` | A fault that is not a contract violation. |

Errors are thrown as `StudioError` instances with `code`, `message`, and optional `details`. `StudioError` refuses an unknown code at construction time. `codeOf(value)` extracts the code, defaulting to `INTERNAL` for non-`StudioError` exceptions.

## Rationale

1. **Stable strings, not integers.** A caller, a log reader, and a test can match `'invalid-input'` without importing a numeric enum.
2. **Closed set.** A new error category requires adding it to `CODES`, which is a visible change.
3. **Bounded details.** The `details` field is validated by the contract layer when it crosses the IPC boundary.
4. **`INTERNAL` as the fallback.** A non-`StudioError` thrown value is reported as `internal`, preventing it from masquerading as a contract violation.

## Consequences

- **Positive:** Error responses across IPC carry a stable code the renderer can match without string parsing.
- **Positive:** Tests can assert on error codes directly.
- **Negative:** Seven codes is coarse; finer distinction requires reading the message. This is deliberate.
