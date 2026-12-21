# AI-001 — Provider-independent engineering assistant contract

Development candidate. This records the existing provider boundary rather than
introducing a new assistant runtime. No external model, subscription or tool
authority is admitted by this document.

## Interface and ownership

The session controller in [assistant-policy.mjs](../core/assistant-policy.mjs)
accepts adapters in its explicit `providers` array. The common shape is:

- `id`: unique provider identifier, at most 100 characters.
- `local: true` or `authorized: true`: adapter admission marker. The latter is
  not a substitute for trusted host configuration or model admission.
- `respond(request, signal)`: asynchronous bounded response to the selected
  context request; the signal is an AbortSignal.
- `validUntil()`: optional expiry in milliseconds since epoch; the controller
  checks freshness before dispatch and before admitting results.

The existing policy owns `validateRequest` and `validateOutput`. Request
fields are task, question and context. Each context item carries id, kind,
label, revision and text. Response fields are answer, citations, uncertainty
and proposal; citations identify supplied context items. A provider may also
stamp a record-level `classification` field, but it must equal the exported
constant `UNVERIFIED_ASSISTANCE`
([assistant-policy.mjs](../core/assistant-policy.mjs)); any other value is
refused. The controller re-stamps the classification on every admitted record
regardless, so an offline answer carries the same honesty marker as a provider
answer. Proposals are null
or exact, task-matched, before/after drafts. All admitted outputs remain
UNVERIFIED_ASSISTANCE. The provider does not get write permissions from this
interface.

## Implementations and interoperability

| Adapter | Source | Boundary |
| --- | --- | --- |
| deterministic-mock | core/assistant-policy.mjs | Offline keyword retrieval; not a model |
| local-engineering | core/assistant-engineering.mjs | Offline deterministic engineering analysis; not a model |
| operator-model | studio/assistant-workspace.mjs and services/assistant-broker.mjs | Separately authorized host transport and expiring reviewed model admission |

The controller owns context preview and one-use consent, cancellation, project
scope, output admission, and separate scratch/candidate application permissions.
Changing provider configuration invalidates pending previews/results. The
operator transport owns its endpoint, credentials, quotas and admission; no
credential or live connection is required to exercise the two offline adapters.
No provider is permitted to approve safety, execute tools or supply
verification verdicts.

## Reproduce the contract checks

```sh
node --test tests/assistant-provider-contract.test.mjs tests/assistant-policy.test.mjs tests/assistant-engineering.test.mjs tests/assistant-broker.test.mjs
```

The added regression exercises switching the two real offline implementations
through one controller, reproducible responses, invalidation of prior consent,
and refusal of unregistered or duplicate adapters. It does not qualify an
external model or claim automotive acceptance. Record actual run evidence before
advancing the controlled AI-001 task.

## Rule-based scenario drafting (no model)
`lab/w3-ai-scenario.mjs` generates bounded scenario drafts with deterministic rule-based logic (closed profile vocabulary, seeded PRNG, explicit envelopes). It is not a language model and performs no model inference; every draft carries a generation marker declaring `aiModel: false`, `reviewRequired: true` and `executed: false`. Drafts require human engineering review before entering any authoritative scenario baseline. See `tests/w3-ai-scenario.test.mjs`.
