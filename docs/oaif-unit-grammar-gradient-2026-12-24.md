# OAIF unit-token grammar — the strictness gradient across the estate (2026-12-24)

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-24`. No reviewer, approver or review date is recorded, and
none is implied. Transcribing actor: `DELEGATED_AGENT`.

Finding key: stable `X1::X1-006`; register id at authoring time `PRD-014`. Sister note, same campaign and
same framing: [`oaif-outcome-status-axis-2026-12-24.md`](oaif-outcome-status-axis-2026-12-24.md) covers the
outcome-vocabulary row (`O1::O1-015` / `PRD-120`). The open governance limb that this note depends on is
recorded in the audit register, not here: the file whose `$id` resolves publishes `oaif/3.0.0`, and the
record that publishes `oaif/4.0.0` has no `$id`, so a URI and a grammar token are two independent claims in
this estate today.

Measured trees (all three are the pushed tips, not an audit snapshot): Studio `main` = `0ae79303` plus this
integration branch; OAIF `main` = `pre-main` = `e3056f436189a70c696eba056d493563aab665ac`; ZARC
`main` = `pre-main` = `474383777`. Every line number below was read from those trees with the commands in
§5; re-measure before quoting.

## 1. Four surfaces state a rule for a unit token, and they do not state the same rule

| Surface | What it enforces on `unit` | Measured at |
| --- | --- | --- |
| OAIF published JSON Schema (compatibility standing) | `type: string`, `minLength: 1`, `maxLength: 80`, and a structural `pattern`; referenced from member and named-type positions by `$ref: #/$defs/unit` | `schemas/interface.schema.json`, `$defs/unit` |
| OAIF Python reference checker | the same rule, written independently: one shared `MAX_TOKEN = 80` for every exact lexical token, plus `UNIT_RX` and `check_unit()` | `oaif/contract.py:44`, `:67-68`, `:675-686` |
| OAIF normative dialect record | `type: string` and nothing else — the record has no `$defs` at all, and `unit` appears exactly once in it | `collection/dialect4/schema.json:131-133` |
| ZARC-Studio's own validator | length only: 1..`BOUND.unit` (80) characters, plus a named-type conflict rule; no lexical class is tested, and the source says so | `core/oaif200-validate.mjs:63`, `:275`, `:431-432`, `:442-444` |
| ZARC's consumer validator | neither length nor lexical form: only that a unit needs a numeric scalar, and that a member unit must equal its named type's unit | `src/engineering/integration/oaif_candidate/contract.py:583-590` |

ZARC's own vendored golden-vector grammar is a fifth data point and the loosest: the candidate schema it
grades against is `$id: https://zarc-labs.github.io/OAIF/schemas/2/interface.schema.json` with
`format.const = oaif/2.0.0`, and its `$defs` are `artifactRef, facets, member, name, namedType, typeRef` —
no `unit` definition, so a vector graded through that record constrains nothing about a unit token
(`src/engineering/integration/oaif_candidate/vectors/oaif200-candidate/schemas/interface.schema.json`).

Two structural facts make the spread legible rather than accidental. First, the strictest rule lives in the
record whose `format` const is `oaif/3.0.0` (`x-oaif-normative-status: COMPATIBILITY`, owner decisions G-1
and G-2 in `governance/owner-decisions-2026-12-23.md` at the OAIF tip), while the normative `oaif/4.0.0`
dialect record carries the loosest one; that split is the estate's decision, not a consumer's drift.
Second, OAIF's compatibility schema is served at a URL containing `/schemas/4/` while its `format` const
reads `oaif/3.0.0` — a path segment and a grammar identity that disagree inside one file.

## 2. The gradient is behavioural, measured with one probe

Ten tokens through OAIF's `check_unit()` / `UNIT_RX`, Studio's length predicate and the dialect record's
declared bound (`C:\workspace\prd-2026-12-24\tools-unit-gradient-probe.py`):

| unit token | OAIF `check_unit` | Studio 1..80 | dialect4 `type: string` |
| --- | --- | --- | --- |
| `Cel` | ACCEPT | ACCEPT | ACCEPT |
| `umol/mol/s` | ACCEPT | ACCEPT | ACCEPT |
| `m-2` | ACCEPT | ACCEPT | ACCEPT |
| `%` | ACCEPT | ACCEPT | ACCEPT |
| `{[()]}` | ACCEPT | ACCEPT | ACCEPT |
| `deg C` (one space) | REFUSE — not a lexical UCUM-shaped token | ACCEPT | ACCEPT |
| `m/ s` (space after operator) | REFUSE — not a lexical UCUM-shaped token | ACCEPT | ACCEPT |
| a `U+00B0`-prefixed one-character-plus-C token | REFUSE — non-ASCII is outside the published class | ACCEPT | ACCEPT |
| an 81-character ASCII token | REFUSE — exceeds `MAX_TOKEN` | REFUSE | ACCEPT |
| the empty string | REFUSE | REFUSE | ACCEPT |

The three rows in the middle are the ones that matter to a user of this repository: a contract whose unit
contains a space or a non-ASCII degree sign passes every check Studio runs and is refused by the upstream
reference checker. The last two rows run the other way against the dialect record, which bounds nothing
beyond string-ness.

## 3. What this note deliberately does not claim

It establishes no conformance relation. Studio's validator is not a subset or superset of OAIF's checker:
they share the 80-character bound and the presence rule, and differ on the character class. A Studio
`ACCEPT` is not evidence that `python -m oaif validate` accepts the same document, and this repository must
not advertise unit-level upstream agreement — the probe above is the counter-example.

It unifies nothing. No pattern was added to `core/oaif200-validate.mjs`, `BOUND.unit` is unchanged, the
dialect record and the compatibility schema keep their current consts, and no CI assertion over unit
tokens was introduced here. That is a deliberate hold: ZARC's migration decision §3.4
(`docs/governance/oaif-2-0-0-migration-decision-2026-12-19.md` at the ZARC tip) records independent
per-consumer implementations of canonicalisation as the design, on the reasoning that agreement between
three separate implementations is the evidence a contract is understood identically. Tightening a consumer
to match another is therefore an owner decision about the estate's conformance story, not a local cleanup,
and the golden-vector surface that would have to move with it is owner-locked.

## 4. Practical rule for this repository's consumers

Studio reports what it can prove and nothing more: `UNIT_INVALID` for an out-of-range or non-string unit,
`UNIT_REQUIRES_NUMERIC` for a unit on a non-numeric scalar, `UNIT_CONFLICT` against a named type, and — by
the comment at `core/oaif200-validate.mjs:442-444` — silence about lexical form and about UCUM dimensional
equivalence, because it has no unit database. A producer that needs upstream acceptance must run the
reference checker, not this validator.

## 5. Re-measurement

```sh
# OAIF, at its pushed main
python - <<'PY'
import json;d=json.load(open('schemas/interface.schema.json',encoding='utf-8'))
print(d['properties']['format'],{k:v for k,v in d['$defs']['unit'].items() if k!='description'})
n=json.load(open('collection/dialect4/schema.json',encoding='utf-8'))
print(n.get('$id'),n['properties']['format'],sorted(n.get('$defs',{})))
PY
grep -n "MAX_TOKEN\|^UNIT_RX\|def check_unit" oaif/contract.py
# Studio
grep -n "BOUND=Object.freeze\|UNIT_INVALID\|lexical unit" core/oaif200-validate.mjs
# ZARC
grep -n "unit" src/engineering/integration/oaif_candidate/contract.py
```
