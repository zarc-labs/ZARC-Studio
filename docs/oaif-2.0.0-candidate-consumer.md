# OAIF 2.0.0 candidate consumer path

## What this is

A vendored, digest-pinned copy of the OAIF 2.0.0 interface-contract candidate
path, plus an environment-neutral engine that reads it, canonicalises it,
validates it and projects it into a display model.

The pinned upstream object is commit
`932cdee7d47ff94adbf844ca27daca90bb932a30` of `zarc-labs/OAIF`, whose own
governance labels it `FROZEN_REVIEW_CANDIDATE`. Everything here is prepared
against that candidate and nothing else.

    core/oaif200-canonical.mjs   canonical bytes and SHA-256 over an injected crypto
    core/oaif200-yaml.mjs        dependency-free reader for the admitted YAML subset
    core/oaif200-validate.mjs    semantic validation of a contract document
    core/oaif200-model.mjs       plain display data for one validated contract
    core/oaif200-pins.mjs        re-measures every vendored file against the index
    tools/oaif200-pin.mjs        regenerates examples/oaif-2.0.0 from an OAIF checkout
    examples/oaif-2.0.0/         43 vendored upstream files plus index.json
    docs/oaif-2.0.0-candidate-pin.json   the additive pin record

## What this is not

Consumer use in ZARC or other projects is not authorized by the upstream
freeze. This path authorises nothing. It records, verbatim, the gate state it
inherited:

    normative_admission     NOT_APPROVED
    release_authorization   NOT_GRANTED
    consumer_cutover        NOT_AUTHORIZED
    rights_clearance        NOT_RECORDED
    independent_review      NOT_RUN

It is additive. `docs/oaif-review-pin.json` and
`docs/oaif-review-manifest.json` are untouched, un-repointed and still carry
the live authority. No version number of Studio, no contract, no schema and no
architecture boundary changes here. This is not a cutover, an admission, a
release, a review, an approval, an audit or a qualification, and no output of
any module in this path may be presented as one. The display model carries the
banner string `CANDIDATE_NOT_AUTHORIZED` in every projection for exactly that
reason.

## Integrity

`examples/oaif-2.0.0/index.json` lists one row per vendored file with
`path`, `originPath`, `bytes`, `sha256` and `gitBlob`. The rows are the record;
there is deliberately **no aggregate digest** and no single combined hash. One
changed file therefore names itself as one row instead of perturbing an opaque
total, which is the property the campaign needs from a pin.

`verifyPinnedSet({index, readFile, crypto})` re-measures bytes and re-hashes
them, then reports one row per file with a status of `MATCHED`,
`DIGEST_MISMATCH`, `BYTE_COUNT_MISMATCH`, `UNREADABLE` or `MISSING`, and only
returns `ok: true` when every file is present and `MATCHED`. Flipping one byte
in one file yields exactly one `DIGEST_MISMATCH` row naming that file.

The `gitBlob` field is a Git blob identifier computed locally over
`blob <length>\0` plus the payload, so the vendored copy is re-anchored to
upstream object identity without trusting a `git` subprocess. A digest is
equality evidence against this pin; it is not authenticity.

## Layout disposition

The OAIF 2.0.0 clean sheet deleted the top-level directories the earlier
consumption layers were written against (`idl/`, `test-vectors/`,
`specifications/`, `conformance/`, `registry/`, `candidates/`, `metamodel/`,
`api/`, `generators/`, `docs/`), which is recorded as
`retired_candidate_layout` in `docs/oaif-2.0.0-candidate-reference.json`. A plan
that names one of those roots describes a zero-entry tree, so every surface
carries a classifier (`candidateArtifactLayout`) and reports a disposition
instead of implying coverage:

| surface | measured state | disposition |
| --- | --- | --- |
| `services/oaif-deep-consumer.mjs` | 43 planned artifacts over 7 areas, all under `examples/oaif-2.0.0/`, `retired_artifacts: 0` | `PINNED_CANDIDATE` |
| `tools/oaif-model-map.mjs` (`OAIF_CANDIDATE_REFERENCE`) | 12 domain-example contracts | `PINNED_CANDIDATE` |
| `studio/oaif-consumer.mjs` | 9 of 11 planned artifacts on retired roots | `BLOCKED_PENDING_APPROVAL` |
| `tools/xrepo-sdk-bindings.mjs` | 7 planned paths on retired roots, named as `retired_roots_read_by_this_tool` | `BLOCKED_PENDING_APPROVAL` |

The two `BLOCKED_PENDING_APPROVAL` rows are the pre-2.0.0 surfaces on the
authorized legacy path. They stay that way until an owner decides to retire them
(Milestone B): retargeting them is a separate change, and reporting them as
blocked is what stops a skip from reading as coverage. Vendoring moves bytes
into this repository; it does not re-measure them against a live OAIF checkout,
so `upstream_remeasure` is `NOT_RUN` and the candidate stays
`FROZEN_REVIEW_CANDIDATE` with `consumer_cutover: NOT_AUTHORIZED`.
`tests/zarc-oaif-200-reference.test.mjs` pins the per-site retired-path counts
above, and `tests/oaif-deep-consumer.test.mjs` pins that the classifier
vocabulary and the reference document cannot drift apart.

## Canonical recipe

Upstream `oaif/contract.py` at the pinned commit defines the canonical form:

    json.dumps(doc, ensure_ascii=False, sort_keys=True,
               separators=(",", ":"), allow_nan=False).encode("utf-8")

preceded by `check_tree(doc)`. The digest is the SHA-256 hex of those bytes.
`canonicalBytes(value)` reproduces that byte string and `digestHex(value,
crypto)` hashes it. Four consequences are load-bearing and are implemented
rather than approximated:

- `sort_keys=True` orders by Unicode **code point**. JavaScript's default
  `.sort()` orders by UTF-16 code unit, which diverges for keys containing
  supplementary-plane characters, so the comparator is explicit.
- `ensure_ascii=False` emits non-ASCII raw, so the encoder must not escape it.
- `separators` removes every space that `JSON.stringify` would insert.
- `allow_nan=False` is unreachable here because `check_tree` refuses those
  values first, but the refusal is reproduced rather than relied upon.

No trailing newline is produced. `verifyDigestHex` enforces the 64-character
lowercase-hex shape for every digest that crosses the API.

The recipe refuses, and this engine refuses with it:

- any non-integer number in the document — exact quantities are strings, so a
  JSON `1` where the semantics want a quantity is not silently promoted;
- `-0`, and any integer whose magnitude exceeds 2^53-1 or whose decimal form
  exceeds 17 characters;
- a non-string mapping key, a lone Unicode surrogate, nesting deeper than 48
  levels, more than 50 000 nodes, more than 1 048 576 input bytes;
- a YAML anchor, alias, explicit tag, `%` directive, multi-document stream,
  block scalar (`|`, `>`), tab indentation, or a flow collection spanning lines;
- an empty plain scalar, a numeric-looking plain scalar, and `.nan`/`.inf`.

Nothing is coerced. Where the reader cannot tell what a value is, it refuses
and names the construct.

## YAML subset admitted

The 14 YAML documents under `examples/oaif-2.0.0/examples/` are exactly the
shape the upstream reference parser accepts, and `parseControlledYaml(text)`
covers that shape and no more:

- a leading `---` document marker;
- block mappings and block sequences, nested to any admitted depth;
- mappings and sequences inside a flow collection on one line;
- flow sequences `[a, b]`, the empty flow sequence `[]`, and the empty flow map
  `{}`;
- single-quoted scalars with `''` escaping;
- double-quoted scalars with the escapes `\" \\ \/ \b \f \n \r \t \uXXXX`
  matching the reference escaping table;
- plain scalars, including ones containing `,`, `[`, `]`, `{`, `}` when those
  characters are not leading, since they are flow-context indicators only;
- comments, and trailing content after ` #`;
- the plain tokens `true`, `false` and `null`, which resolve to booleans and
  null as the reference resolver does.

## YAML subset refused

Everything outside the admitted subset is refused loudly, naming the construct
and its line, never guessed: anchors (`&`) and aliases (`*`), tags (`!`),
reserved directives (`%`), merge keys, block scalars, multiple documents in one
stream, a mapping value that is itself a mapping on the same line, duplicate
keys in one mapping, control characters, and any indentation that does not
resolve. `{}` with content that is not a valid flow mapping is a refusal, not a
string.

`core/oaif200-yaml.mjs` is a second, deliberately different subset from
`parseYamlText` in `lab/comm-compatibility.mjs`. That parser refuses flow
collections outright, which is correct for its own inputs; the OAIF candidate
documents use them, so this reader admits them and refuses elsewhere instead.
The divergence is intentional and the two subsets are not interchangeable.
Neither module imports the other, and `core` cannot import `domain` at all, so
`parseYamlText` is left entirely alone rather than generalised.

One measured divergence is documented at the reader and matters for digests.
Upstream reads these documents through `yaml.BaseLoader`, which keeps every
scalar a string, whereas `yaml.safe_load` would apply YAML 1.1 boolean
resolution. On the pinned documents the only token that separates the two is
the bare key `y` in `examples/oaif-2.0.0/examples/robot_observation.yaml`: under `BaseLoader` it is
the text `"y"`, under `safe_load` it would be a boolean, and the digest recorded
in `index.json` requires the text. The reader therefore resolves `y`, `yes`,
`on`, `True` and `~` as text, matching the digest path rather than the generic
YAML 1.1 intuition. "Match PyYAML" is ambiguous between those two loaders; the
one that produces the pinned bytes wins.

## Why the engine validates semantics instead of interpreting JSON Schema

`examples/oaif-2.0.0/schemas/interface.schema.json` is vendored for reference
and is not executed. Studio's JSON Schema dialect (`contracts/schema-subset.mjs`)
is an allow-list: `SUPPORTED_KEYWORDS` admits 32 keywords, plus the 2 declared
extensions `exclusiveMinimum`/`exclusiveMaximum` for 34 admitted keys, and any other
key throws
`unsupported keywords`. None of the six keywords the vendored schema documents use
are admitted — counted as JSON keys by walking the five schema files:
`maxProperties` 13, `minProperties` 12, `propertyNames` 13, `if` 2, `then` 2,
`else` 1. `interface.schema.json` alone accounts for 9 / 9 / 9 and carries no
conditional; the `if`/`then`/`else` uses are in `binding-catalog.schema.json`
(1/1/1) and `qualification.schema.json` (1/1/0).
Interpreting those schemas is therefore not available in this repository today,
and a permissive interpreter that ignored the unadmitted keywords would report
contracts as conformant that the schema forbids.

`core/oaif200-validate.mjs` encodes the declared semantics directly, which is
also what the upstream reference implementation does. It covers the `format`
const, the reverse-domain `id`, `version` as `MAJOR.MINOR.PATCH` in quotes,
required `description` and `members`, closed key sets at every level, exactly
five member kinds, the 16 primitive types, the 12 named-type kinds, an acyclic
fully-resolved type graph under a depth bound, exact quantities as canonical
strings, ranges as exactly two ordered quoted endpoint strings, lexical unit
presence where the spec requires a unit, `profiles` resolved against the
profiles document passed in by the caller including `required_facets`
satisfaction, and extension handling.

`validateContract` returns `{ok, findings:[{code, where, message}]}`. A
semantic problem never throws and never returns success. Each finding carries a
distinct code so a regression in one rule cannot be masked by another.

Extensions follow the upstream rule. Any non-empty `required_extensions`
produces `UNSUPPORTED_REQUIRED_EXTENSION`, because the candidate checker admits
no external mandatory extension; that finding is fail-closed and is asserted
against a positive control that keeps `required_extensions` empty. Informational
`extensions` are kept as canonical data, are included in the digest, and are
given no policy effect.

Profiles and the profiles document are arguments, not constants. The 19 profile
names live in `examples/oaif-2.0.0/schemas/profiles.json`; hard-coding them into
`core/` would duplicate authority that this package does not hold.

The engine has no outcomes construct, and that is a measured property of the
revision it was copied from, not an omission here. The 2.0.0 candidate grammar
carries no outcome enumeration, and the member key table in
`core/oaif200-validate.mjs` therefore reports `MEMBER_UNKNOWN_KEY` for a member
that declares one. The current OAIF interface grammar does carry twelve outcome
categories, which is why Studio's five-value `OPERATION_STATUS` and those twelve
categories have never met in a checked place. They meet now in
`docs/governance/oaif-outcome-vocabulary-mapping-2026-12-25.md`, which states
which provider status may stand for which outcome and which have no counterpart,
and `tests/oaif200-outcome-vocabulary-mapping.test.mjs` refuses an unmapped value
in either list. Adding an `outcomes` key to this engine's member table is a
contract change against the pinned candidate and is not what that record decides.

## Display model

`buildDisplayModel({contract, profilesDocument, report, digest})` returns plain
data only: identity (id, version, format, digest), the member table (name, kind,
type, unit, range, access, availability), profile obligations with their
satisfaction state, extension state, and the non-authority banner plus the
disposition table. It contains no DOM, no UI text and no rendering, so this
package stays out of the i18n gate and the browser-smoke source list. Presenting
the model is a separate package.

## Regenerating the pins

The vendored copies are generated, not hand-placed. Against an OAIF checkout
that contains the pinned commit:

    node tools/oaif200-pin.mjs --repo <path-to-OAIF-checkout> \
      --revision 932cdee7d47ff94adbf844ca27daca90bb932a30

The tool reads each file with `git cat-file blob <revision>:<path>`, recomputes
its Git blob identifier from the bytes it received, and compares that against
the frozen row before writing anything. It exits non-zero without writing if
the revision argument is not the pinned commit, if a blob identifier disagrees,
or if a byte count disagrees. Output is deterministic, so a re-run over the same
commit reproduces `examples/oaif-2.0.0/**` byte for byte.

No OAIF checkout is needed to run the suite or to use the engine: everything the
consumer path reads lives in `examples/oaif-2.0.0/`, and `docs/oaif-2.0.0-candidate-pin.json`
is re-measurable from those files alone.

## Verification status

Each line cites a test file and a test name that exist in this repository, with the
count measured on this tree.

    vendored bytes re-measured         43/43 files: tests/oaif-deep-consumer.test.mjs,
      "the pinned bytes of every vendored file reproduce from this repository alone"
    a byte edit is detected            tests/oaif-deep-consumer.test.mjs: "a same-length
      byte edit yields one DIGEST_MISMATCH row naming that file" and "a mutated or
      truncated vendored byte is detected, not silently accepted" (truncation reports
      exactly one BYTE_COUNT_MISMATCH, and the consumer refuses the truncated artifact)
    15 anchor contract digests         15 per-file tests plus the collapse assertion
      reproduced                       (14 distinct digests over 15 rows, because
      tests/oaif200-candidate-engine   temperature.yaml and temperature.json are one
      .test.mjs                        contract in two spellings)
    canonical rules (key order, array  asserted, same engine suite
      order, no trailing newline,
      code-point sort, idempotence)
    YAML subset admitted / refused     asserted, same engine suite
    fail-closed refusal codes          11 named semantic mutations, each asserting
      report.ok === false and its own finding code, same engine suite
    contracts that validate clean      1 of the 15 anchors ("the untouched vendored
                                       temperature contract must validate clean"). The
                                       other 14 are digest-measured only: their semantic
                                       validity is NOT ASSERTED by any test here.
    core import purity / no sibling    tests/architecture.test.mjs (layer boundaries)
      checkout / no network            plus the engine suite's "core layer holds none
                                       itself" and "this suite depends on no sibling
                                       checkout and no network"
    pinned revision disagreement       NOT RUN: requires an OAIF checkout
    schema-dialect interpretation      BLOCKED: keywords listed above
    rights clearance                   NOT_RECORDED
    independent review                 NOT_RUN
    semantic equivalence to 1.x        NOT_ESTABLISHED
    runtime conformance                NOT_ASSESSED
    consumer cutover                   NOT_AUTHORIZED

## Correction to this section as first written

This section originally cited six per-concern suites —
`tests/oaif200-pins.test.mjs`, `-digests`, `-validate`, `-refusals`, `-yaml`,
`-boundary` — none of which exist in this repository, and claimed "15 contracts
semantically valid", an assertion no test makes. The engine suite is one file that
covers the digest, canonicalisation, YAML and refusal concerns, validates exactly one
contract clean, and refuses 11 mutations of it; the per-concern split was the plan,
not the tree. The same defect class this campaign recorded against upstream — a record
naming paths git does not carry — was live in this document. Both were corrected to the
measured state: the single-byte `DIGEST_MISMATCH` claim in **Integrity** was untested,
so a test was added rather than the sentence relaxed, and the untested semantic validity
of 14 anchors is now stated as NOT ASSERTED instead of implied.

## Stale-reference register

Two defects in this campaign were of the class "a record implies a reach the bytes do not
have", and both were found by hand: phantom suite names in the section above, and the E03
§4 capture being read as if it were reproducible at the candidate (see
`docs/governance/prog-e/E03-track-report.md` §4.1). A hand audit does not repeat, so the
check is now a tool.

`tools/oaif200-stale-reference-scan.mjs` sweeps every tracked path and records, per file,
whether it names an OAIF revision or an OAIF top-level root the frozen candidate does not
carry, with a disposition and the reason for it:

    node tools/oaif200-stale-reference-scan.mjs --write
    node tools/oaif200-stale-reference-scan.mjs --check

The scope is derived, not asserted. The revision set is read out of the pin and reference
records themselves plus the two constants that name a capture revision, so the sweep moves
when authority moves instead of freezing a list; the retired-root vocabulary is read from
`retired_candidate_layout.absent_top_level_paths` in `docs/oaif-2.0.0-candidate-reference.json`.
A root counts as referenced only inside a quoted or backticked literal that starts with it, so
prose that uses the word is silent.

`docs` is one of the ten retired paths but is also a Studio-native root: string-matching it
produced 101 of 226 rows, almost all quoting Studio's own tree. It is declared out of *string*
scope in `sweep_scope.roots_not_string_matched`, with its reason recorded, and the register
still carries all ten roots in `sweep_scope.retired_roots`.
`tests/oaif200-stale-reference.test.mjs` asserts both halves of that: the vocabulary stays
ten entries including `docs`, and the matched set is exactly the vocabulary minus the declared
exclusions. The same test asserts the disposition tally sums to the row count, so a tally that
aggregates the wrong field reads as a failure rather than as a clean zero, and it asserts the
known references are still found, so a matcher that stops firing cannot pass as "no findings".

The gate refuses to pass on an unclassified row: a file that names a retired root and matches
no rule must be adjudicated by a person, in the register, with a reason. Where the register is
byte-identical to a fresh sweep and no row is unclassified, `--check` exits 0 and prints the
row count; the register is regenerated whenever a tracked file changes what it names.

Counts are never transferred here as a claim about upstream authority. The cross-repo register
for the migration decision stays ZARC's
`docs/governance/oaif-2.0.0-stale-reference-inventory-2026-12-19.json`; this file records
Studio scope and references that register rather than duplicating its rows. Nothing here
authorises a cutover: `consumer_cutover` remains `NOT_AUTHORIZED` upstream, and
`docs/oaif-review-pin.json` and `docs/oaif-review-manifest.json` remain the live authority and
are untouched by this branch.
