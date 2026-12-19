# OAIF 2.0.0 canonical member-order migration record

Provenance: `DELEGATED_AGENT_EXECUTED_2026-12-19`. Closes the residual that
`docs/governance/module-graph-dead-code-disposition-2026-12-18.md` left open for owner decision: the
Studio canonicalisers that ordered JSON object members by UTF-16 code unit instead of Unicode code
point. The owner authorized the migration on 2026-12-19, including the re-derivation of any pinned
digest it moved.

Basis: `git ls-files` at `78ff41f24b73148a6c97484b6d91f7c6b952b3dc` (`origin/pre-main` when this branch
was cut). Rule authority: upstream `zarc-labs/OAIF` at
`932cdee7d47ff94adbf844ca27daca90bb932a30` (tree `69285762bd0720a38ba51d8f2b89a501153d3cf2`),
`specification/core.md:26`. No OAIF byte was fetched, vendored or modified; Studio continues to hold
the upstream digests as literals only.

## The measured inventory

The open residual was described as "eight code-unit canonicalisers". Enumerated from the source, the
figure is **fourteen member-ordering sites in thirteen files**, and the eight named in the old module
header were neither the whole set nor all canonicalisers:

| site | orders members by | feeds a digest? | disposition |
| --- | --- | --- | --- |
| `lab/digital-twin.mjs:14` | was code unit | yes — twin document identity | migrated |
| `lab/safety-project.mjs:161` | was code unit | yes — evidence record equality/digest | migrated |
| `lab/security-store.mjs:54` | was code unit | yes — secure-config canonical projection | migrated |
| `lab/hw-board-registry.mjs:47` | was code unit | yes — registry digest | migrated |
| `lab/w3-camera-cinematic-systems.mjs:578` | was code unit | yes — cinematic shot graph digest | migrated |
| `lab/w3-devws-codegen.mjs:81` | was code unit | yes — generated artifact digest | migrated |
| `runtime/bridge.mjs:278` | was code unit | yes — `records_sha256`, `datagram_sha256` verification | migrated |
| `services/demo-c-campaign.mjs:37` | was code unit | yes — campaign digest | migrated |
| `services/runtime-session-manager.mjs:53` | was code unit | yes — session digest | migrated |
| `studio/runtime-observation.mjs:175` | was code unit | yes — `canonicalMemory` digest | migrated |
| `studio/runtime-observation.mjs:406` | was code unit | yes — host-record canonical re-serialisation check | migrated |
| `tools/safety-approval.mjs:37` | was code unit | yes — exported `approvalDigest` | migrated |
| `tests/runtime-observation.test.mjs:103` | was code unit | yes, in-test mirror of the above | migrated |
| `contracts/schema-subset.mjs:57` | still code unit | no — subset projection text only | **exempt, owner-gated** |

Two orderings in `lab/digital-twin.mjs:89` sort twin *link* arrays by their canonical form; they were
migrated onto the same comparator because comparing canonical strings by code unit reintroduces the
identical divergence one level up.

Everything else matching `.sort(`/`localeCompare` was left alone. Sorting is not canonicalisation: the
`localeCompare` list orders in the desktop UI, the numeric benchmark sorts, the `rtos-observation`
priority tie-breaks, the `tco-model` deterministic sweep order and the `w3-test-model` case ordering all
order *display or schedule* content and never produce a byte string that is hashed. `core/contracts.mjs`,
`lab/extension-lifecycle.mjs`, `lab/extension-sdk-v1.mjs`, `lab/de-scene-binary.mjs` and
`requirements/draft-model.mjs` sort for reporting or set-like dedup, not for a digest. Calling those
"canonicalisers" and migrating them would have changed user-visible ordering to buy nothing.

Two sites already conformed and were not touched: `tools/w3-delivery-package.mjs` and
`tools/release-candidate-signing.mjs` order by `Buffer.compare` over UTF-8 bytes, and UTF-8 byte order
**is** code-point order.

## One implementation, not fourteen copies

`core/canonical-order.mjs` is the shared ordering. It exports `compareCodePoints`, `sortedMemberNames`
and `compareCodeUnits` (the last exists only so a negative control can be written without re-deriving
the wrong behaviour inline).

- It is placed in `core` because that layer's `may_import` is `[]` and the `core/*.mjs` wildcard already
  covers a new file: no `architecture/boundaries.json` edit, so no owner approval is being manufactured
  by an agent, and no import cycle is possible from a layer that imports nothing.
- It fixes the **order only**. It carries no serializer, no escaping policy and no digest function, so
  it cannot become a competing canonical model: each consumer keeps its own byte writer, and the rule
  implementation the shared vector set is proved against stays `tools/oaif-200-rule.mjs`. Folding the
  production path and the proof path into one body of code would have downgraded the vector agreement
  from two independent implementations to a tautology, so it was rejected. `tests/oaif200-canonical-order.test.mjs`
  asserts the two orderings agree instead.
- Only `sortedMemberNames` is a member-ordering API; nothing in the estate lost its own escaping or
  number-formatting choices.

## Measured digest impact: none

The premise carried into this work was that migrating these sites moves digests that other artifacts
assert, and that pins would have to be re-derived. Measured at `78ff41f2`, that premise is **false for
this tree**, and the measurement is stated here rather than the pins being quietly absent:

- A divergence needs a JSON object whose key set puts a character in `U+D800..U+FFFF` beside a
  code point `>= U+10000`. A sweep of every tracked `.json` document and every `.jsonl` line in the
  repository — recursively, at every object, recording the key set and both orderings — found
  **zero** such objects. The only place the two orders separate in tracked data is the authored
  `C-02` key pair inside `tests/fixtures/oaif-200/vectors.json`, which is the published negative
  control itself and was not modified.
- Therefore every canonical byte string these thirteen functions hash over unchanged inputs is
  byte-identical before and after, and every digest derived from it is unchanged.
- Confirmed by re-running every suite that consumes a migrated canonicaliser with its assertions
  **unchanged**: `tests/zarc-oaif-200-vectors.test.mjs` 15 pass / 0 fail / 0 skip; the twin and safety
  group (`digital-twin`, `twin-imports-registry`, `safety-project`, `safety-evidence-binding`,
  `safety-review-record`, `safety-validation-plan`, `safety-approval`) 59 / 59 / 0 / 0; the
  secrets/secure-config, hw and w3 group 58 pass / 1 fail / 0 skip, where the one failure is
  `tests/w3-camera-nullengine.test.mjs` requiring the installed `babylonjs` package, which this
  checkout does not carry (`node_modules` empty in both the primary checkout and this worktree) and
  which no test file in this change touches; the runtime group (`demo-c-campaign`,
  `runtime-session-manager`, `runtime-observation`, three `runtime-bridge*`, `native-grant`)
  86 tests / 70 pass / 0 fail / **16 skipped**, every skip an `actual QEMU / Renode / Linux-host /
  native-firmware` case guarded on hardware this environment does not have, none digest-related; and
  the secondary consumers (`runtime-protocol`, `de-swa-apps`, `oaif-model-map`, `runtime-workspace`,
  `i18n-lint`) carry no canonicaliser pin and pass.
- Pin surfaces named by the brief: `docs/qa/2026-12-16-exact-main-review-register.json` holds one
  64-hex literal and it is `source_commit`, a git object id, not a canonicaliser digest — nothing to
  re-derive. `contracts/integrity.json` pins only `contracts/zarc-interfaces/**` vendored bytes, which
  this change does not touch. `tests/w3-devws-codegen.test.mjs:26-29` look like canonical pins and are
  not: they are the FIPS 180-4 `SHA-256("")`, `SHA-256("abc")` and `SHA-256("abcdbcde…")` constants on
  the pure hash function, not on a canonical object.
- The two generated surfaces that did change are regenerated, not hand-edited:
  `evidence/test-manifest.json` (the new suite adds rows) and `docs/architecture-boundaries.md`
  (twelve new import edges plus the new module), plus `sdk/` re-mirrored through
  `node tools/de-sdk-package.mjs`. `architecture/reuse-catalog.json` is a hand-authored reviewed
  inventory that `tools/reuse_catalog.py` only validates; it gained a `canonical-member-order`
  component because a new production module must be classified, and the validator now reports
  138 components / 308 classified modules.

## Falsifiability, measured rather than claimed

- `tests/zarc-oaif-200-vectors.test.mjs` reproduces published `C-02` through Studio's own migrated
  canonicaliser and refuses the code-unit digest `28c95d1bbb220922…` in favour of the published
  `871954531859c757…`, so the pair the residual was defined by is now a passing assertion rather than
  an open difference.
- `tests/oaif200-canonical-order.test.mjs` carries the positive separation leg: for the real `C-02` key
  pair, a code-unit comparator and a code-point comparator produce **different** canonical text and
  different digests, so reverting the comparator silently cannot satisfy the suite.
- The same file carries the guard leg: a sweep of every tracked `.mjs` outside the exemption finds no
  canonicaliser joining `{`/`}` while ordering members by code unit. It caught its own false negative
  during authoring — `tests/zarc-oaif-200-vectors.test.mjs` needed a code-unit canonicaliser for its
  negative control, and the honest fix was to route that through the exported `compareCodeUnits`
  rather than exempt the file, keeping the sweep absolute.
- Measured revert test: putting `Object.keys(value).sort()` back into `lab/hw-board-registry.mjs` alone
  turned **3 of 8** legs in `tests/oaif200-canonical-order.test.mjs` red (the C-02 reproduction, the
  cross-implementation agreement leg, and the guard sweep), and restoring it returned 8/8. The
  migration is falsifiable in the direction the brief asked for.
- `tests/zarc-oaif-200-vectors.test.mjs` now asserts the inventory positively — 13 migrated sites, each
  importing the shared module and using it, each no longer carrying the code-unit shape — and asserts
  the one exemption **still** carries the code-unit shape and still does not import the module, so the
  residual cannot be silently widened, silently closed, or silently grown by a fourteenth site.

## What remains open

- `contracts/schema-subset.mjs:57` is the one unmigrated site. `contracts/` is a `SENSITIVE_PREFIXES`
  entry in `tools/dependency-change-gate.mjs` and `AGENTS.md` requires an `OWNER` approval record there,
  which a `DELEGATED_AGENT` record does not satisfy. It is exempted by name in both suites, and proven
  inert by a leg showing nothing imports its `canonical` and nothing hashes its output in this tree, so
  the exemption costs no correctness today. It is an owner decision to close.
- Two migrated sites build their canonical form through `Object.fromEntries`, so the engine re-sequences
  integer-like keys before the comparator sees them (`lab/safety-project.mjs:161`,
  `tools/safety-approval.mjs:37`). Both operate over ASCII, field-name-constrained inventories today, so
  no reachable document is affected; the limitation is recorded rather than papered over.
- Studio's canonicaliser scope is ordering only. The byte-level rule set each site keeps independently —
  UTF-8 output, compact separators, raw non-ASCII (with the one documented `ensure_ascii=True` mirror in
  `studio/runtime-observation.mjs` that reproduces the Python producer it validates against), array
  order preserved, and SHA-256 over the compact bytes **without** the file's final LF — is asserted by
  vectors `C-03`, `C-04`, `C-06` and `C-05` respectively, in `tests/oaif200-canonical-order.test.mjs`.

Limits: this is an agent-authored engineering record, not an independent human review, and it is not a
qualification, certification or acceptance of any capability. It measures a static inventory and the
suites that ran in this environment; it does not claim the hardware-gated legs above ran.
Reviewer / approver / review_date: NOT RUN.
