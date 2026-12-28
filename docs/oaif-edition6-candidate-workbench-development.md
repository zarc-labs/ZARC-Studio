# Edition 6 draft workbench — development increment

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-28.

This is unverified implementation source on a candidate feature branch. No build, test, workflow, provider or qualification has run as part of this increment. It does not update the existing legacy authority pin or approve normative consumption.

## Scope

The existing Measurement OAIF panel now distinguishes actual Edition 6 source bundles from historical declarations and observation records. An embedded candidate schema and a minimal speed example derive from OAIF main 154a7585881b06a0e45547a9b7536eec277e62d3. Their raw UTF-8 bytes and SHA-256 values are preserved in studio/edition6-candidate-schema.mjs. The schema-specific structural checker handles the keywords present in that candidate schema and reports JSON pointer paths. It is not a semantic verifier or an independent review. The schema's annotations and optional profile tables still require a dedicated semantic pass.

The authoring controls provide an editable local JSON draft, a source example, copying inspected source into the draft, a structural check with separate draft and source identity, and export of exact editor text. No draft is represented as source-pin verified. The interface displays canonical bundle/contract hashes as candidate identities, not conformance evidence. The first-pass implementation reuses the bounded legacy UTF-8/JSON reader with a separate number mode; those ingress limits are Studio authoring limits and not Edition 6 normative limits.

The code's structural result, canonical calculation, accessibility, localization, browser behavior and regression fixtures have not been executed. The authority artifact must be refreshed reproducibly when OAIF main changes. Production rights and upstream publication decisions are not resolved by this increment. No operational backend or vehicle command is introduced.

## Candidate declaration and comparison increment

On the rebased feature branch, core declaration checks cover duplicate member and type names, unresolved named types, graph cycles and dependency depth, duplicate fields and symbol codes, variant optional alternatives, flag single-bit and enum width constraints, tensor dimension and element-count checks, exact decimal range ordering, operation/call access and selected flow rules, and profile section presence. Tensor byte storage, wire layout, full value typing and all side-section semantics remain outside this subset. A checked subset is not semantic admission.

The draft editor can compare against an imported Edition 6 source using its recorded source hash. The comparison reports existing-member modifications/removals, additions, named type changes and changed side sections separately. It is conservative about changes to the complete named type table. It does not declare migration, projection or rollout admission. Regression cases are authored in the existing review-panel suite and not executed.

## Result inspection increment

The read-only import now dispatches actual oaif.result/1 records to the exact Edition 6 result schema, extracted from the same immutable OAIF main commit. The schema digest and recorded verifier revision are displayed separately from the result's stated revisions. L1–L4 evidence requirements are structural conditions, not establishment of an evidence level. The panel displays recorded outcome, subjects, profiles, checks, limitations, target, participants and reviewer statements as reported data. It does not open referenced evidence, compare results against an imported bundle, validate artifact bytes or certify reviewers. These remaining result-semantic checks are not implemented. Authored regression cases are not run.

## Visual editing, local history and migration

The workbench now supports explicit visual edits of contract identity and basic member fields, addition and removal of members, and bounded undo/redo of the exact JSON source (including invalid intermediate drafts). Visual edits preserve untouched optional fields and side sections; member renaming requires an explicit source edit because references are not rewritten. Advanced type and call/flow authoring remains in JSON. The visual selection is refreshed explicitly to avoid applying changes against stale source.

An explicit meaning map allows reversible migration of the documented read-only float32 property subset with required description and decimal ranges. It refuses unsupported metadata, changed access and mismatched meanings. Original files must be kept for rollback; restoration produces the semantic object, not the original formatting. The catalogue exposes the 32 declaration-only mapping entries from the pinned schema, including scope, loss, selectors and inverse restrictions. It neither implements transports nor certifies projections. When checking a draft against a loaded result, the workbench compares the recorded contract and bundle digests with the draft's calculated identities; evidence verification remains NOT RUN.

All new regression cases were authored against the exact upstream declaration objects and have not been executed. Browser accessibility and responsiveness remain unverified. Storage is session-local and history is bounded, not a persisted project revision system.

## Separate candidate authority inventory

The writer tools/oaif6-candidate-authority.mjs derives the complete 27-artifact corpus from exact Git blobs at OAIF main 154a7585881b06a0e45547a9b7536eec277e62d3 (tree 6b3383249af01d112cf28739d8de2ceb5b4786de). The generated docs/oaif-edition6-candidate-corpus.json preserves UTF-8 bytes, manifest classification, Git blob, SHA-256 and length. The compact browser carrier studio/edition6-candidate-authority.mjs derives its schemas, example, identity and verifier pin from that corpus; the historical carrier is unchanged. The full corpus is not loaded by the UI. A fixed inventory digest prevents the offline writer from silently accepting a different inventory.

Use `node tools/oaif6-candidate-authority.mjs --from-repo PATH` against a local checkout containing the immutable commit to recreate both publications, or run the writer without arguments to regenerate the browser module from the retained corpus. Its read-only check has been wired into the existing generated-surface chain. The writer was run for generation only; no read-only check, test or hosted workflow was invoked. This is a separate candidate lane, not approval of the normative pin, rights, publication or verifier parity.

## Offline declaration checks and Genesis preview

The candidate checker now additionally handles fixed-width storage and exact type range bounds (including uint64 decimal limits), map keys, fixed storage, tensor element types, wire size, void types, flow placement, state-machine reachability, duplicate or ambiguous transitions, twin units and decimal tolerance, declared power/temperature/energy comparisons, local link reference and conversion rules, and clock-extension declaration references. These rules were compared in source with the pinned verifier's language.py; their newly authored cases are not executed. This is not a full verifier, transport implementation, runtime assurance or physical measurement.

The generated browser authority additionally carries the exact pinned Genesis declaration. The workbench can load this source into a draft and inspect the six declared nodes, deployment references and named service/member rows. The display checks the deployment subject against the current calculated contract identity and keeps abstract platform, resource, and evidence labels explicitly declared. It does not claim that a Renode instance, Zephyr firmware or ZARC provider has run.

## Outstanding

- Full source-line review, generated surface reconciliation, semantic verifier parity and complete Edition 6 authority-carrier lifecycle.
- Complete authoring workflows, graphical model editing, migration, projection/results, integration with the shared project and all other engineering perspectives.
- Full localization and accessibility, architecture publications, generated manifests and browser/runtime evidence.
- All WP01–WP16 exit criteria still need source disposition and hosted verification. Pre-main integration must wait for the full implementation and repository-required approvals. No dependency or controlled authority approval is asserted.

## Candidate branch reconciliation (2026-12-28)

The separately developed OAIF 6 realization branch is combined in a feature candidate, not in pre-main or main. It already refreshes the existing authority home and vendored set to the same OAIF commit with publication/cutover still refused. The new browser carrier and writer now import the existing core revision and tree, rather than restating an independent live revision. The full candidate corpus remains a byte-identified input to the writer. Tests of the combined source, SDK and generated surfaces are outstanding; earlier lane-specific results do not establish the combined candidate result.

## Local draft reopening and section editing (2026-12-28)

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-28.

The candidate draft workbench can reopen a local UTF-8 draft (including incomplete JSON) without claiming a separately verified source pin. Line-ending normalization is disclosed. A stale asynchronous file read cannot replace a subsequently edited draft. The section editor derives available array sections from the carried bundle schema, including contract.types; it replaces or removes only the chosen section and retains other fields, with the same explicit draft validation and undo/redo flow. Changing the comparison input invalidates prior draft results. The new regression cases and generated declaration inventory are source-only; browser behavior, semantic parity and acceptance remain NOT RUN. This is local file recovery, not project-integrated persistence.
