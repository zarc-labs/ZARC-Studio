# WP13 paired-exchange acceptance matrix (Studio side)

Scope: mandate §7 WP13 — "Studio must carry the paired-exchange acceptance assertions with expected
values coming from the pinned OAIF 5.0.0 specification bytes / independent vectors, never regenerated
from the implementation under test." One row per scenario (a)–(l).

Authority of the expected values
: Every assertion in the suites below compares against (i) bytes the OAIF 5.0.0 release publishes inside
this repository (`examples/oaif-5.0.0/**`, pinned file-by-file by `examples/oaif-5.0.0/index.json` and
`docs/oaif-5.0.0-release-pin.json`), (ii) the conformance vectors of that release (35: 22 ACCEPT,
13 REFUSE), or (iii) fixed-point properties that need no expected value. No digest, ceiling, token,
class or label was read back out of the Studio implementation and written down as a target. The single
hand-derived expectation (a code-point ordering of five authored keys) is labelled as hand-derived in
`wp13-paired-anchors.json → hand_derived` and in the test that consumes it.

Anchors: pinned cross-product fixture
: [`wp13-paired-anchors.json`](wp13-paired-anchors.json) — 37 576 bytes,
  SHA-256 `16932b128775df8dfd821324e1a0f0b3dbee5f912549c14e447c672bce6a793f`, OAIF commit
  `f449a24253748631d7f4e4328a13a9897238bc16`, tree `0209f4d6e6722ae3fb5472566213f774213a2fc6`,
  interface format `oaif/3.0.0`, canonical profile `oaif-canonical-json/1` at profile version 4.0.0.
  Its agreement with the carrier is itself a test leg
  (`tests/wp13-paired-representation.test.mjs:359`), so the table cannot drift silently.
  Rights: the fixture is derived only from bytes the release distributes under `examples/oaif-5.0.0/LICENSE`
  (Apache-2.0, carried and digested); the upstream `rights_clearance` field stays `NOT_RECORDED` and this
  document does not clear it.

Test suites that carry the rows
: `tests/wp13-paired-representation.test.mjs` (12 legs), `tests/wp13-paired-declaration.test.mjs`
  (11 legs), `tests/wp13-paired-product.test.mjs` (15 legs). Node's test runner only: no Python, no ZARC
  checkout, no remote service, no new dependency.

Statuses are quoted, never promoted
: The carrier states `consumer_cutover = NOT_AUTHORIZED`, `qualification = NOT_RUN`; the release pin
  states `release_authorization = NOT_GRANTED` and `rights_clearance = NOT_RECORDED`; the review-record
  model states `acceptance = NOT RUN` and `portable_clock_order = NOT ESTABLISHED`. The suites assert
  those values instead of restating them, and a row below is never raised to DONE because a hosted job
  happened to be skipped. **A skipped or missing result is not a pass.**

## The matrix

Disposition key — DONE: the scenario's acceptance assertion is carried in Studio with an independent
expected value and a hosted act that runs it. PARTIAL: carried for the part Studio can decide, with the
undecidable part named and assigned to a specific other act. BLOCKED: the assertion cannot be authored
or run in Studio at all. NOT-APPLICABLE: the scenario does not address a Studio surface.

| # | Scenario (mandate §7 WP13) | Disposition | Implementing code (file:line) | Test (file:line) | Hosted verification act | Missing evidence / assigned act |
|---|---|---|---|---|---|---|
| a | export → import → unchanged re-export; same canonical bytes, digest, member identity, exact values, semantic state | **DONE** | `core/oaif-canonical.mjs:132` (`canonicalBytes`), `:137` (`canonicalFileBytes`), `:155` (`digestCanonicalHex`), `studio/oaif5-contract.mjs:545` (`openOaifContract`) | `tests/wp13-paired-representation.test.mjs:57`, `:82`, `:116`, `:359` | `verify` (`npm test`); ZARC side: `paired-native` | — |
| b | Studio-authored edit changes only the intended semantics, unrelated content stable, diagnostic provenance correct | **DONE** | `studio/oaif5-contract.mjs:545`, `:48` (`Oaif5Refusal`), `studio/oaif-review-panel.mjs:24` | `tests/wp13-paired-product.test.mjs:49`, `:87` | `verify`; panel: `replay-browser`, `lab-browser` | — |
| c | YAML and JSON forms, non-ASCII keys, exact tokens → agreed canonical output | **DONE** | `core/oaif-yaml.mjs:321` (`parseControlledYaml`), `core/canonical-order.mjs:54`, `:87`, `core/oaif-canonical.mjs:119` | `tests/wp13-paired-representation.test.mjs:129`, `:144`, `:170`, `:199` | `verify`; ZARC side: `paired-native` | — |
| d | duplicate / unknown / malformed / oversize / unresolved refuse at the intended rule with no partial state | **DONE** | `core/oaif-canonical.mjs:34` (`OAIF_LIMITS`), `:367` (`readOaifSource`), `studio/oaif5-contract.mjs:48` | `tests/wp13-paired-representation.test.mjs:218`, `:240`, `:256`, `:323` | `verify`; ZARC side: `paired-native` | — |
| e | missing mandatory extension refused; unknown optional material refused where the grammar says so; permitted opaque data preserved | **PARTIAL** | `studio/oaif5-contract.mjs:545`; rules in `examples/oaif-5.0.0/schemas/interface.schema.json` (`extensions`, `required_extensions`) | `tests/wp13-paired-declaration.test.mjs:60`, `:73`, `:108`, `:142` | `verify` | **Measured gap:** Studio admits a declaration whose `required_extensions` names an extension it cannot admit, although `examples/oaif-5.0.0/specification/core.md:101` requires refusal — "MUST refuse validation or admission for that contract", and "the candidate checker admits no external mandatory extension". `tests/wp13-paired-declaration.test.mjs:142` characterises the current ACCEPTED behaviour and turns red when the refusal lands. Missing: the implementation act plus a pinned upstream vector for it (the 35-vector corpus has none); until then this row cannot be DONE. |
| f | named scalar and all member categories: valid inheritance accepted; missing bounds, conflict, widening refused | **PARTIAL** | `studio/oaif5-contract.mjs:545` (admission, type graph, member shape), `studio/oaif-review-panel.mjs:36` (`contractView`) | `tests/wp13-paired-declaration.test.mjs:177`, `:208`, `:249` | `verify`; endpoint/widening decision: `paired-native` | Studio compares no scalar endpoints: the released grammar states that endpoint ordering and float-grid widening are what "only `oaif/contract.py` and `oaif/value.py` can decide" (`examples/oaif-5.0.0/schemas/interface.schema.json:65`), and the member projection reports `type_resolution = NOT_PERFORMED_IN_STUDIO` (`tests/wp13-paired-declaration.test.mjs:262`). Missing: the value-side widening refusal belongs to the ZARC leg; a Studio row claiming it would be a fabricated pass. Structural bound/conflict refusals (one-endpoint range, prose unit, unDeclared access, dangling, recursive, reserved name, depth > 64 quoted from `specification/core.md:33`) are carried and would stand alone as DONE. |
| g | evolution and mixed changes: correct change list and class; different identities refused as evolution | **DONE** | `studio/oaif5-zonal.mjs:94` (`placementLaw`), `:142` (`CHANGE_VOCABULARY`), `:151` (`classifyEvolution`) | `tests/wp13-paired-declaration.test.mjs:270`, `:282`, `:302`, `:327`; `tests/wp13-paired-product.test.mjs:49` (identity move) | `verify`; ZARC side: `paired-native` | — (note, not a gap: the three change labels are Studio names for the release slots, `named_in_release_bytes = false`, asserted against every vendored byte at `tests/wp13-paired-declaration.test.mjs:302`) |
| h | binding fidelity, missing metadata, contradictory derived facts: explicit limitations, consistent refusal | **PARTIAL** | `core/oaif-canonical.mjs:367`, `:119`; `studio/oaif5-contract.mjs:545` (`UNSUPPORTED_FORMAT` on the binding dialect) | `tests/wp13-paired-product.test.mjs:107`, `:125`, `:144` | `verify`; binding resolution: `paired-native` | Studio canonicalises and re-exports the released binding document against `OAIF-CAN-019` and refuses the binding dialect by name, but resolves no binding: the value envelope reports `NOT_PERFORMED_IN_STUDIO` and the projection is asserted not to grow a `binding` field it never resolved. Missing: binding-to-value resolution assertions on the ZARC side. |
| i | complete and incomplete composition: exact pins and declared dependencies checked, unresolved obligations visible | **DONE** | `core/oaif-canonical.mjs:155` (digest reproduction), `core/oaif-canonical.mjs:367`; upstream pins in `examples/oaif-5.0.0/examples/compositions/mixed_system.json` | `tests/wp13-paired-product.test.mjs:166`, `:198` | `verify`; ZARC side: `paired-native` | — (note: Studio ships no composition admission — `oaif.composition/4.0.0` is refused by dialect and the suite asserts that refusal; the four contract digests are the release's own published pins, reproduced and poisoned-controlled) |
| j | synthetic session replay across both products: same declared sequence and time basis | **PARTIAL** | `lab/oaif-review-inspection.mjs:42`, `:76`; `studio/oaif-review-panel.mjs:24`, `:48` (`reviewView` grouping law) | `tests/wp13-paired-product.test.mjs:247`, `:280`; pre-existing Studio replay legs: `tests/diagnostic-session.test.mjs:20`, `:58`, `tests/runtime-session-manager.test.mjs:239` | `verify`; browser: `replay-browser`; cross-product: `runtime-lockstep` | The Studio half is carried: a labelled synthetic record replays to the same declared order, keeps two clock domains as two groups, and re-issuing it through the canonical form preserves the rows while changing the pinned digest. The ZARC half — one recorded session replayed by both products and compared — is `runtime-lockstep` and cannot be asserted from a browser-safe module. **Not run from here, therefore not claimed as passed.** |
| k | interrupted migration, reopen, rollback, repeat import: original restored byte-for-byte | **DONE** | `tools/project-migration.mjs:53` (`previewProjectMigration`), `:63` (`applyProjectMigration`), `lab/project.mjs:105` (`serializeProject`) | `tests/wp13-paired-product.test.mjs:291`, `:305`; pre-existing: `tests/project-migration.test.mjs:46` | `verify`; distribution side: `release-distribution` | — (repeat import of identical bytes returns an identical contract with the caller buffer unmutated; a refused apply leaves the retained file byte-identical; a reopen is a fixed point on its own digest) |
| l | installed distributions and disconnected operation | **PARTIAL** | `studio/oaif5-authority.mjs:418` (`OAIF_CARRIER_PINS`), `:549` (`corpus`), `:558` (`payloadBytes`); `core/oaif-canonical.mjs:148` (`sha256Hex`); `studio/oaif5-conformance.mjs:176` (`scoreCorpus`) | `tests/wp13-paired-product.test.mjs:365`, `:388`, `:398`, `:412` | `verify`; `generated-surface-drift`; `release-distribution` | Disconnected operation of the paired engine is carried: seven modules import nothing outside their relative graph, the whole 35-vector corpus scores from carrier bytes with no filesystem read, and a missing SHA-256 provider refuses instead of reporting a pass. Missing: the installed-distribution leg — `release-distribution` plus the Python offline-install regressions (`tests/test_offline_install.py`) run the packaged artefact, and a Python suite is not admissible as a WP10 Studio leg. Row stays PARTIAL until that hosted job is cited against a revision. |

## Pre-existing coverage this matrix built on (name match vs real assertion)

| Scenario | Pre-existing Studio test | Real assertion or name match |
|---|---|---|
| a | `tests/oaif5-contract.test.mjs:44`, `tests/oaif5-conformance.test.mjs:95` | Real — digests and the full 35-vector corpus, but no unchanged **re-export** leg; added at `tests/wp13-paired-representation.test.mjs:57` |
| b | none | Name match only in the panel suites (they inspect one input); no authored-edit differential was asserted anywhere |
| c | `tests/oaif-canonical-order.test.mjs:27`, `tests/oaif5-conformance.test.mjs:95` | Real — ordering law and corpus; no YAML-vs-JSON identity on the same document, no exact-token leg |
| d | `tests/oaif5-contract.test.mjs:190`, `tests/oaif5-conformance.test.mjs:182` | Real — source-level refusals and pinned refusal classes; unresolved-reference families (dangling, recursive, reserved, depth) were **not** covered |
| e | `tests/oaif5-contract.test.mjs:152` | Name match for extensions: the module tests the grammar's shape rules, not opaque-payload survival or a mandatory gap |
| f | `tests/oaif5-contract.test.mjs:158` | Partial — member kinds touched singly; no category sweep over released examples, no named-scalar inheritance chain |
| g | `tests/oaif5-zonal.test.mjs:188` | Real — closed vocabulary and identity refusal; the label-provenance leg was missing |
| h | `tests/oaif5-contract.test.mjs:132` | Real for the dialect refusal; no binding-document fidelity leg existed |
| i | none | No composition leg existed at all |
| j | `tests/diagnostic-session.test.mjs:20`, `:58`, `tests/runtime-session-manager.test.mjs:239` | Real but Studio-internal only; nothing tied a replay to the pinned review bytes |
| k | `tests/project-migration.test.mjs:15`, `:46` | Real — deterministic migration and refuse-overwrite; no byte-for-byte repeat-import or reopen fixed point |
| l | `tests/test_offline_install.py` | Real but Python, so it cannot be the browser-safe WP10 leg; no module-reach scan existed |

## Rules this matrix does not bend

- No digest pin was widened, no ceiling relaxed, no existing assertion edited to make a leg pass; the three
  suites only add assertions (`git log --oneline -- tests/` shows the WP13 commits as additions).
- No parallel semantics: the suites read ordering, ceilings, classes and tokens from `core/` and from the
  vendored bytes, and never re-implement them. The one comparator-shaped thing they do is compare against
  published text.
- Synthetic content is labelled where it sits: the WP13 review-record replay carries
  `provenance.note = "SYNTHETIC wp13-j replay fixture; authored for this suite, nothing was measured"`.
- `NOT RUN`, `NOT_AUTHORIZED`, `NOT_RECORDED`, `NOT_GRANTED`, `NOT ESTABLISHED` and `NOT_PERFORMED_IN_STUDIO`
  are asserted to still hold rather than quietly upgraded. The replay leg also states the enforced review
  identity epoch (`target_identity_epoch = OAIF_1_0_0_LEGACY_REVIEW_IDENTITY`) instead of letting a verified
  1.0.0-era record read as 5.0.0 approval.

## Open acts for the integration lead

See the lane findings file `C:\workspace\impl100\findings\Studio-wp13.md` → `NEEDS-INTEGRATION`. In short:
`evidence/test-manifest.json` must be regenerated by the lead (`node tools/de-test-manifest.mjs`) because
38 new test titles were added; no `sdk/**`, `architecture/boundaries.json`,
`docs/architecture-boundaries.md`, pin or workflow act is required by this lane.
