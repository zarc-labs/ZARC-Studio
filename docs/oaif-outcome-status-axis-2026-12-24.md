# OAIF outcome categories vs Studio's status enums — orthogonal axes (2026-12-24)

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-24`. No reviewer, approver or review date is recorded, and
none is implied. Transcribing actor: `DELEGATED_AGENT`.

Finding key: stable `X1::X1-007`; register id at authoring time `PRD-016` (numeric ids move when the audit
register is consolidated, so the stable key is the durable one). Related open row, not closed here:
`O1::O1-015` records the same vocabulary gap from the OAIF side. The ZARC-side counterpart of this note is
`docs/governance/oaif-outcome-status-axis-2026-12-24.md` in zarc-labs/ZARC.

Measured trees: Studio `main` = `pre-main` = `0ae7930308a437a42ac9bb1716f83c4b0bed94cb`; OAIF authority text
read at `specification/core.md:77`.

## 1. What the authority publishes

`OAIF:specification/core.md:77`, verbatim:

> Common outcome categories: accepted, succeeded, rejected, failed, cancelled, timeout, unavailable,
> invalid, unauthorized, stale, unsupported, conflict. Their wire code, retries, correlation, cancellation
> races, deadline handling and result retrieval must be specified by the relevant binding; a successful
> transport response never implies domain success.

That is twelve **terminal outcome categories for one contracted call**, and the sentence assigns their wire
encoding and retry/correlation semantics to the binding, not to a consumer.

## 2. What this repository actually has, measured

Three closed lists in `core/contracts.mjs`:

| Line | Constant | Values | Count |
| --- | --- | --- | --- |
| `:54` | `OPERATION_STATUS` | `queued`, `running`, `succeeded`, `failed`, `cancelled` | 5 |
| `:55` | `FINAL_OPERATION_STATUS` | `succeeded`, `failed`, `cancelled` | 3 |
| `:58` | `PROVIDER_HEALTH` | `ok`, `degraded`, `unavailable`, `unknown` | 4 |

Studio is not entirely free of the word `outcome`, and the finding's phrasing should be read precisely. The
only `outcome` in a contract shape is the **cancellation result**, `core/contracts.mjs:145` requiring
`['operation','outcome']` and `:697` shaping it as `shape(data.outcome, path+'.outcome', ['cancelled',
'reason','status'])`. That is one boolean-plus-reason record about a cancel request, not the twelve-category
vocabulary; `:144` and `:35` say the renderer "states nothing about the outcome" and that "a cancellation
outcome never claims success". Token coverage, measured as quoted-string occurrences in `core/`
(`for t in …; do grep -rho "'$t'" core/ | wc -l; done`): `succeeded` 3, `failed` 5, `cancelled` 10,
`unavailable` 2, `invalid` 1, `unsupported` 1, `conflict` 1, and **0** for `accepted`, `rejected`,
`timeout`, `unauthorized`, `stale`. Seven of the twelve appear somewhere in `core/` as a string in unrelated
positions; none of them is declared there as an outcome vocabulary.

So the two surfaces are not two spellings of one thing, and they are neither superset nor subset.

## 3. The stated relationship

- `OPERATION_STATUS` is a **lifecycle** axis: `queued` and `running` are progress states with no OAIF
  outcome counterpart, and the terminal subset is exactly `FINAL_OPERATION_STATUS` (`:55`). The three
  spellings that coincide with OAIF outcome categories (`succeeded`, `failed`, `cancelled`) are a shared
  word for terminality. They are **not** an established mapping: nothing in this repository records that a
  Studio `failed` is the OAIF `failed` rather than an OAIF `invalid`, `timeout` or `unavailable` outcome.
- `PROVIDER_HEALTH` is a **standing-condition** axis, independent of any single call. A provider may report
  `degraded` while every operation succeeds. Its `unavailable` shares a spelling with an OAIF outcome and
  not a meaning.
- The cancellation `outcome` record (`:145`, `:697`) is a third thing again: the host's response to one
  cancel request.
- Consequence: neither surface may be translated to the other by string equality. An authoritative mapping
  arrives with the binding that `specification/core.md:77` assigns it to, and no consumer may author it
  unilaterally.

## 4. Scope

This note is the "state explicitly that these are orthogonal axes" limb of the finding's acceptance. It
unifies nothing: `OPERATION_STATUS`, `FINAL_OPERATION_STATUS` and `PROVIDER_HEALTH` keep their members and
order, no outcome enum was added, and no CI assertion over the two vocabularies was introduced — a gate
asserting a mapping here would manufacture the authority's decision. Re-measure the counts before quoting
them; they are tree-relative.
