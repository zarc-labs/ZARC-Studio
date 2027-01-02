# Offline reference lab — extended candidate

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2027-01-02. Agent-authored implementation
and observations; no maintainer review, independent assessment, acceptance or release
authorization is asserted.

## Run locally

Run `npm ci --ignore-scripts` and `npm start` as documented in the README.
Open **Offline reference lab** in the Studio toolbar, or navigate to
`http://127.0.0.1:8760/studio/reference-lab.html`. This opens a separate transient
browser session so the existing vehicle project is not mutated. The lab has no
additional product dependency and requests only files from the same local origin. The local workspace host also lists the specific lab modules and example artifacts in its exact-path static allowlist; no new operational route is added.
The candidate interface is English; the existing thirteen production locale
catalogs remain unchanged. Candidate copy is externalized for later integration.

Choose a central or zonal allocation, inspect a component and four declared
platform perspectives. The reference project is a fictional Studio-local fixture
(`zarc-fictional-temperature-1`), not an upstream project schema. All four
platforms are declarations only: no emulator, Linux, Zephyr or VM execution
record is packaged or implied. Workspace navigation supports task-name filtering and a focus-one-workspace mode. The executive and technical walkthrough presets
navigate the same lab sections, without changing artifact state; expert mode
allows unrestricted navigation.

Choose a temperature scenario, inspect the plot and exact table, and select a
sample. The nominal six-sample sequence is 20.0, 20.5, 21.0, 21.5, 22.0, 22.5 °C.
The recurrence adds 0.5 °C per logical second; the separate literal oracle
tests the resulting sequence. Model uncertainty is 0.1 °C and the explicit
difference tolerance is 0.2 °C. The discrepancy case omits sample 2 and adds
0.8 °C at sample 4 (four within tolerance, one missing, one outside tolerance).
An unrelated clock blocks comparison and withholds the overlay and numeric
deltas. These are synthetic inputs, not physical measurements. The separate imported-measurement comparison accepts admitted OAIF measurement documents, requires exactly matching semantic library and sample clock/observation context, compares canonical rationals against an explicit 1/5 K tolerance, and withholds incompatible values and deltas. Missing and extra IDs remain visible; declared source and quality are not source authentication. Original bytes can be exported and the review JSON carries the exact import digest and comparison.

Stage an experiment artifact or select your own native OAIF document and explicit
local context files. The staged raw text and structured scalar fields can be edited. Field edits preserve unrelated token spelling; raw text supports structural changes. Validate before applying;
a refusal or cancellation cannot overwrite the previous committed bytes.
The raw and committed previews are side by side. Untouched file bytes, including
whitespace, are preserved; edited text is encoded as UTF-8 (the browser editor
may normalize newlines). Export the admitted document and separately selected
context files. Up to eight isolated document tabs are supported. Switching tabs cancels a staged draft only after confirmation, and retains the previously committed artifact. Explicit local session export/restore persists the admitted documents, separate contexts, selected variant, component, experiment and active tab within a 2 MiB limit. Every imported artifact is re-admitted and checked against its digest before replacing the current session; rejected restoration retains current work. The lab has no automatic persistence or undo history. Imported specialist and plan records are exported separately. The filtered component list, declared relationship topology and original orthographic 3D canvas share selection; the topology-only, 3D-only and split presentation modes change no project declarations; orbit, elevation and zoom are presentation controls, not physical geometry or GPU qualification. Existing production 3D and project state remain separate.

The OAIF template selector exposes all twelve exact informative examples from the pinned release, including the two additional module-set examples. `tools/reference-oaif-templates.mjs` regenerates the bundle from the exact clean OAIF checkout, recording the source paths, SHA-256, license and NOTICE. Each template stages its declared library context (only where required) and uses the same native admission path. These are upstream informative templates, not new normative material and not newly authored synthetic examples for all profiles.

The separate specialist workbench reuses three existing Studio profile parsers: DBC classic CAN Intel declarations, LDF unconditional LIN 2.0–2.2 definitions, and the AUTOSAR r4.0 default-namespace CAN ARXML profile. Each bundled original fictional example has a verified tracked-projection re-import. The exact source is exportable; the reconstructed subset is separately labeled and not source-lossless or OAIF-equivalent. DBC uses the existing numerical projection; no exact decimal equivalence is asserted. ARXML ignored elements remain counted, not validated. Unsupported input leaves the last inspection intact. No bus, external model execution or third-party access is added.

The ZARC plan workspace consumes a real `zarc.local-studio-project/1` not-run plan from the pinned upstream interface. Reproduce the bundled sealed artifact with `python tools/reference_zarc_plan.py /path/to/clean/ZARC > /local/plan.json`. It checks exact checkout commit/tree and invokes the actual upstream `project` and `plan` producer, with no simulation or native execution. Browser inspection checks the record digest and bounded projection; source authentication is explicitly NOT VERIFIED. This is native-case planning, **not** a heterogeneous project/variant/provider implementation. The fictional virtual vehicle model stays separate.

The Platforms workbench also inspects a bounded ASCII subset of `zarc.studio-recording/2` (2 MiB, 10,000 rows, 200 visible matching rows). It verifies the complete canonical seal, provider/clock/quality mapping, ordered per-channel timestamps, revision-state pair and exact signed 64-bit tokens. Filters operate on the admitted local rows and the original JSONL is exportable; the report retains the header, seal, source digest and exact string-valued integer projection. No cross-clock alignment or source authentication is asserted. Reproduce the bundled specimen with `python tools/reference_zarc_recording.py /path/to/clean/ZARC /local/new-recording.jsonl`. The pinned upstream `record` and `query` functions produced and re-read eight deliberately synthetic rows, including a separate replay lane. It is not a Linux, Zephyr, AAOS or VM observation. The browser intentionally refuses identities outside printable ASCII and recordings over its bound; the upstream reader supports a larger profile.

Export the selected experiment's native OAIF measurement document and its
Studio-local review JSON. SHA-256 binds the report's selected measurement
document to the exact exported bytes. The report records the inspected
upstream and OAIF pins, fixture inputs, outcomes, platform availability and
limitations, and the Studio base tree. When selected, the report also carries the inspected sealed ZARC plan, the specialist source digest and tracked projection re-import outcome. Candidate SHA is explicitly absent in
the static report because the distribution does not embed it. The report is
not a normative OAIF document, a signature, approval or acceptance record.

## Verification

- `node --test tests/reference-lab.test.mjs tests/oaif-native*.test.mjs tests/first-load-preload-hints.test.mjs`
- `node tools/oaif-7-consumer-corpus.mjs /path/to/clean/frozen/OAIF`: checks exact
  commit/tree, tracked cleanliness and release inventory; runs the 418
  declaration, 31 exact-value and 10 encoding cases on Studio's own shared
  admission implementation, preserving numeric token spelling. Reconciles all
  94 trace rows. It is not the independent companion verifier.
- `python tests/browser_reference_lab.py --browser /path/to/chromium --output /local/output`:
  requires separately provisioned Playwright and Chromium. Exercises
  commit, refusal, cancel, download, report digest, reopen, variant selection,
  clock refusal, chart selection, guide, exact field edit, separate tabs, session restore, ZARC plan and three specialist source downloads, explicit-context composition template, imported measurement comparison, keyboard skip/focus and label checks, an actual 3D component pick, local readiness and synchronous scenario-update timing, and viewport overflow. Captures two
  screenshots and the generated document/report in the specified output
  directory. No browser dependency is added to Studio. Timing is local Chromium software-rendered reference-lab only; it is not a comparable production baseline or physical GPU measurement.
- `node tools/de-generate-all.mjs`: refresh and check generated surfaces.

## Starting authority and upstream dependency ledger

Baseline Studio main `3772242dfe64e4b25af311cae9cb759e0022cbdc`,
pre-main `6d5dfdd820f5d74844e61f4e9dd403c409b3bfd5`, both tree
`1c7485302c047563a773ad49561dc036bf49e3b0`. 3,438 tracked blobs were enumerated;
full line-by-line dispositions and workflow parity are **not established**.
OAIF tag v7.0.0 commit `1afe750752a7501aa4808703b4e66c90703f5c52`,
tree `07983564aec0d049e909a1e5623234d87ad20be1` was resolved read-only.

ZARC main `e958fe66aa407bda2f9157cc48615257f89bee61`, tree
`cea985972681a52bfe6149fb30f17ce25007a1f8` was resolved read-only. Its actual
existing interfaces include the following; this targeted inventory is not a
claim that the strategy's WP01–WP04 are complete.

| Work package | Actual interface inspected | Remaining Studio integration / upstream dependency |
|---|---|---|
| WP01 | `src/engineering/local_exchange/studio_project.py` validates `zarc.local-studio-project/1` native-case selection; `studio_project_exchange.py` validates versioned project/configuration envelopes with capabilities, provider profile and source commit | Studio: consumes sealed not-run plan produced by the actual pinned project/plan function; full editable authoritative project/configuration round trip remains outstanding. ZARC: authoritative heterogeneous virtual-vehicle component/variant relationships not established by this inspected project envelope. |
| WP02 | `interfaces/schemas/studio-bridge/provider-protocol.json`, `studio_protocol.py` advertisement/negotiation, and `src/engineering/platform/platform_manifest.py` validation/reconciliation | Studio: consume compatible versioned descriptors. ZARC: corresponding AAOS/Linux/Zephyr/VM observation records and declared capability subset not established for this reference. |
| WP03 | `studio_project_exchange.py` build/result records and `studio_recording.py` bounded observation rows with provider/clock/quality mapping | Studio: integrate actual result artifacts and correlation using upstream semantics; ZARC: exact reference temperature result contract and independent specimens not identified in this targeted inspection. |
| WP04 | `studio_recording.py` compare/query, `benchmark_compare.py` matched workflow calculator | Studio: consume actual interchange/comparison records rather than reproduce upstream algorithms. ZARC: temperature alignment and specialist exchange witness APIs not established by inspected functions. |

The local reference uses its own simple temperature recurrence only, not a
replacement for an upstream shared engineering API. No upstream repository was
changed. The earlier product-specific OAIF surfaces remain active pending audited
workflow replacement. No files were removed. The active Studio product version
remains 6.0.1, not a released 7.0.0.

## Readiness and work-package disposition

- STU-WP00: partial baseline and pinned interface inspection; exhaustive audit outstanding.
- STU-WP01: existing native consumer exercised by frozen corpus; old active dialect
  retirement and all per-rule consumer UI coverage outstanding.
- STU-WP02: working raw-byte transactional admission, scalar-token structured editor, isolated artifact tabs, explicit local session save/restore and twelve informative templates; integrated project contexts, collection/variant-specific typed controls and undo outstanding.
- STU-WP03–09: partial offline fixture, presentation, synthetic comparison and report.
  A sealed actual upstream not-run plan is consumed, the fictional 3D projection shares selection, and three bounded specialist declaration subsets have verified projection re-imports. Authoritative shared models, production 3D integration, normative OAIF mappings, full evidence and persona workflows remain outstanding.
- STU-WP10–14: not complete; legacy removal is deferred until parity; no full
  integrated regression, localization, UX/performance or specialist expansion claim.

Offline reference lab **slice** is executable and testable. Readiness under the
mandate's full offline showcase gate remains blocked by integrated project parity,
native workbench completeness, accessibility and performance verification.
Full public multi-platform demonstration readiness additionally requires four independent platform records and review of the three bounded specialist subset results against the complete exchange mandate.
Neither decision implies physical, runtime or vendor qualification.
