# WP07 — Optional engineering assistant, development increment

Status: development candidate; acceptance NOT RUN. Reconciled against Studio main 1ba593b03a1f6800c1044b95b8fdcd989196c216. Earlier WP07 draft history preserved. Upstream ZARC remains unchanged.

## Delivered

Modern assistant perspective, disabled by default, deterministic offline retrieval with bounded excerpts, explicit scope and per-request context/destination preview, one-shot consent, project-generation invalidation, quotas and cancellation. The trusted local host additionally supports a separately authorized OpenAI-compatible local loopback or HTTPS cloud endpoint. The provider endpoint, model, credentials, limits and authorization are operator supplied; no default provider or outbound access exists. The provider credential stays host-side in the environment and HTTP authorization header; the existing local host operator token is transient memory only. No shell, tool calls, device access, repository writes, merges, deployment, or automatic verification evidence. All outputs are UNVERIFIED_ASSISTANCE.

Structured response and proposal admission checks require closed fields, exact source IDs and before text, matching task and bounded payload. Complete configuration proposals must pass the existing project domain validator and are preview-only for manual engineering review. Source and notes proposals may edit only the active scratch document after a separate explicit permission and approval; rollback checks exact current content. No safety-critical change can be approved or applied by a model. Secret-pattern redaction with exact provider credential exclusion is heuristic and not comprehensive; do not select secrets. Model output is text only, and the model has no execution tools. Prompt instructions and isolation reduce injection impact; semantic prompt-injection immunity is not established.

## Operator setup

The existing trusted host launch arguments and runtime authorization remain required. Add exactly one of --authorize-ai-local or --authorize-ai-cloud, with ZARC_AI_ENDPOINT set to an exact /v1/chat/completions endpoint and ZARC_AI_MODEL to the operator-approved model. Local endpoint must use 127.0.0.1, with no credential. Cloud requires HTTPS and ZARC_AI_API_KEY supplied through the host environment (never browser input). Optional ZARC_AI_MAX_REQUESTS (1–100), ZARC_AI_MAX_OUTPUT_TOKENS (128–4096) and ZARC_AI_MAX_INPUT_BYTES (1024–192000) cap requests, output and input; billing remains provider-specific. The broker reports provider-reported token counts, not billing evidence. Use the existing local operator token to connect; explicitly enable and preview each request. No actual provider has been authorized or contacted during development verification. A loopback model server is trusted to remain local; OS/network isolation must be configured by the operator.

## Verification and limitations

Committed deterministic policy, broker mock-transport and browser journey tests. Full checkout is blocked by DNS resolution in this session; browser, complete Node suite, actual model execution, independent security and automotive acceptance remain NOT RUN until separately executed. The architecture publication is updated for WP07; concurrent work packages have existing manifest/publication drift requiring separate reconciliation. No gate was weakened. Request limits and audit are session/host-lifetime controls, not durable billing or tamper-evident audit. Context adapters expose current selected configuration, filtered loaded controlled trace, active scratch source, compiler log, displayed recording/scenario summaries and scratch notes; large corpus indexing and raw dataset interpretation are not complete. Local/cloud real-model quality depends on actual operator-selected model; engineering output is never evidence. Configuration application remains manual and source edits are scratch-only. UI control translations are English except provisional navigation label across 13 locales. Do not claim completed product qualification.

## Follow-up verification and reconciliation

Reconciled with concurrent main f784e15b9e745bc40654f713aa93aa5eb661dfcf. Nine policy tests and three broker tests executed successfully in isolated V8 script wrappers with test/platform shims. The broker tests used deterministic mock transport and shimmed URL, crypto, byte decoding and abort behavior; they are not native Node, cryptographic or real HTTP verification. Prior static inspection found 528 unique HTML IDs, 11 perspectives and no missing literal app DOM references. No GitHub Actions completion was awaited. Full checkout, native Node/browser test execution, actual operator model qualification and independent acceptance remain outstanding.


## WP07 closure increment: explicit indexed context, synthetic candidates, audit and budget

- The local assistant can index explicitly selected UTF-8 TXT, MD, CSV, JSON and LOG documents (64 documents, 128,000 characters/document, 2,000,000 characters/corpus; maximum 16 files per import). Retrieval is lexical and bounded. Duplicate content is detected by SHA-256; excerpts identify the original digest and character range. The corpus is in memory only and cleared on project/configuration-generation change. Entire documents with recognized credential patterns are refused; this is heuristic, not comprehensive secret detection. No directory scanning, arbitrary file reads, external embedding or background transmission occurs.
- Selected measurement context uses the existing admitted recording and signal-series/statistics APIs: actual retained observations (first up to 64 in the selected window), quality, units, clock domain, declared provenance, omitted count and full retained numeric statistics. Synthetic scenario context requires a completed scenario. Neither constitutes new verification evidence.
- A separate explicit configuration-write grant is required. Only a domain-validated project display-name change can modify the active project. Other valid engineering changes may create a separate, uniquely named synthetic candidate through a distinct confirmation. The original project remains intact. No safety approval, native execution or deployment is granted. Exact before-image and scope checks are mandatory. Rollback uses normal project admission; candidate removal refuses retained work or saved candidates and cannot silently discard edits.
- Optional host audit: set ZARC_AI_AUDIT_FILE to an operator-controlled absolute path in a private directory. The host opens an append-only regular file, refuses unsafe permissions on POSIX, writes metadata-only JSONL records and flushes each event. No prompt, artifact, response, credential or project content is persisted. An audit failure blocks further model dispatch. This is not a tamper-proof audit service; platform filesystem semantics and operator access controls matter. Local mock and scratch-action history remains session-local and can be exported explicitly.
- Optional reserved monetary exposure: set ZARC_AI_BUDGET_CURRENCY (EUR or USD), ZARC_AI_BUDGET_MICROS and ZARC_AI_REQUEST_RESERVATION_MICROS together. A reservation is charged against the host-session budget before each provider dispatch, even if it fails. This is a conservative operator-configured estimate, not actual invoiced charges; choose the reservation against provider pricing and input/output limits. Provider-reported token counts are separate. Restart resets request and budget counters. Do not equate this with a provider billing cap.
- The application remains functional with AI disabled and without a model host. All model output remains UNVERIFIED_ASSISTANCE. Model credentials and real model testing require operator authorization; no live provider was contacted in this increment.

Verification: 18 policy/context/broker cases passed in isolated V8 script wrappers with deterministic platform shims before the candidate-creation extension. Native filesystem, full browser, full Node suite and real-provider qualification are distinct, not established by those shims. The native audit-file regression and candidate approval regression are committed for actual execution. Git checkout remained DNS-blocked in the execution environment. No GitHub Actions completion was awaited. No claim of 100% acceptance or vehicle safety qualification is made.


## Offline engineering and native qualification increment

The additional optional **Local engineering analysis** provider is deterministic, not a language model. It handles all sixteen existing task selectors with bounded, selected-context output. It calculates declared CPU headroom, identifies missing declared host/dependency references, summarizes requirement/trace records and their gaps, reports admitted measurement statistics and completed synthetic scenario values, extracts source/log excerpts, and drafts review notes. It also supports exact operator-specified scratch replacements (question JSON with find and replace fields; exactly one occurrence required) and metadata rename drafts (question JSON with name only). Unrestricted language-model interpretation and broader configuration proposals remain available only through the separately authorized model provider. No offline task acquires native execution or safety authority.

Changing provider, enablement, write grant or request limit immediately revokes current consent. Changing a task, question or selection cancels pending and in-flight requests. Before approval the selected context is reconstructed and compared against the exact admitted preview; any changed payload requires a new preview. Broker previews are detached copies and the SHA-256 consent fingerprint is recomputed before dispatch.

### Actual scoped execution, 2026-12-13

Native Node.js v22.16.0: **30 tests passed, zero failed**, using the real Node test runner, crypto, HTTP fetch/loopback fixture, and filesystem (no V8 platform shims). The full repository checkout remains DNS-blocked; exact individual source/test blobs were reconstructed from GitHub and compared with the remote Git blob IDs before execution. Command: node --test tests/*.test.mjs in the isolated nine-file WP07 subset, not the repository-wide suite.

| Path | Tested Git blob |
| --- | --- |
| core/assistant-policy.mjs | 639b7730cdeb5bdb40f499b148026ac3d75b761e |
| core/assistant-context.mjs | 753a7bbc28fd56e378662d7ec465bee4b3b6ab17 |
| core/assistant-engineering.mjs | 14c61785299940dde78d06469987d294ee5a4192 |
| services/assistant-broker.mjs | 7ea497ffe5e7a63def1b357b83b999d5bbcce927 |
| tests/assistant-policy.test.mjs | 1bf98acf5efedcda6feef14daaae043661d9a26f |
| tests/assistant-context.test.mjs | 1f4ff7259b34053530c9de7cc487b3ac3b6cf4cf |
| tests/assistant-engineering.test.mjs | 881562113b49df9df2feb06404bf232582fb440f |
| tests/assistant-broker.test.mjs | 87ef2743c2ce4a4b37b6797451ce0daf7a4ab7aa |
| tests/assistant-native-transport.test.mjs | e30a0f557329f7ef95e3fa54410fa99f3e2fd257 |

The new native transport fixture verifies actual local HTTP dispatch after consent, detached previews, exact payload, no tool declaration, foreign citation and oversized response refusal, timeout release, durable metadata-only audit, and explicit local edit/rollback. This is a synthetic endpoint, not actual language-model quality evaluation.

An isolated Chromium interaction fixture is provided in tests/assistant-browser-fixture.py. Attempted HTTP navigation was refused by the execution environment (ERR_BLOCKED_BY_ADMINISTRATOR). A separate network-free in-memory fixture also timed out in this environment. Browser acceptance is **NOT ESTABLISHED**; the tests must not be reported as passed. No external model or provider was contacted. The offline provider is not claimed to be a semantic reasoning model.

### Controlled requirement relation

STU-SAFE-005 (optional advisory AI and explicitly authorized external processing) and STU-DATA-002 (data ownership and default-deny external transmission) are the controlled Studio requirements identified by CR-008 and the optional AI engineering direction. This increment supplies development regression evidence for their candidate implementation. It does not update the controlled register/trace evidence status, certify application-wide network behavior or constitute independent acceptance. Live model identity/authenticity, model-specific evaluation and measured resource bounds, full application browser/native operation, provider billing verification, and accountable independent approval remain configuration-specific and outstanding.


## Model admission and Phase 25 coverage increment

Production host startup now requires a closed versioned operator model admission record in addition to the earlier opt-in flags. Invalid or missing admission disables the optional model broker without preventing the ordinary engineering application from starting. Set ZARC_AI_ADMISSION_JSON to a JSON object with the following fields (illustrative values only; not an approved configuration):

- schema: zarc.studio.model-admission/1
- providerId: a stable operator-assigned provider identifier
- model: exact requested model name, identical to ZARC_AI_MODEL
- modelRevision: exact model identity expected in the provider response envelope
- endpoint: exact canonical endpoint, identical to ZARC_AI_ENDPOINT after URL normalization
- processingRegion: operator-local for loopback; an explicit region code for cloud
- dataRightsRef, evaluationRef, reviewRef: identifiers of actual accountable review records
- retention: operator-controlled for loopback; no-provider-retention-operator-attested for cloud
- expiresAt: integer Unix epoch milliseconds, future and no more than 366 days from admission
- tasks and contextKinds: nonempty unique lists drawn from the existing supported tasks and context categories

The broker checks task and context scope, expiry and exact provider-reported model revision. Missing or changed revision fails closed. The preview binds the full profile; metadata audit includes its SHA-256 digest. The provider-reported identity and operator attestations are not independent proof of artifact authenticity, processing geography, retention, rights or model evaluation. These require the actual reviewed provider agreement and evaluation record. The production launch path requires the profile; direct broker construction without one remains available for existing trusted synthetic transport fixtures only. No live provider or actual subscription was authorized or contacted during development.

Preview approval expires after two minutes; advisory proposal application expires after five minutes or earlier model-profile expiry. Approval IDs never repeat across project scope changes. All selected context is checked again immediately before approving a write. Scratch source proposal identity follows editor selection lifecycle rather than reusable filenames; switching, renaming, closing or replacing a document invalidates a prior target. Applied scratch changes and rollback record response identity, provider, timestamp, proposal kind and citation count without storing source or prompt content. Configuration actions record candidate provenance; no model can approve safety or evidence. Broker timing observations measure transport elapsed time, not inference-only latency, memory, energy or quality.

Four explicit task selectors extend the previous sixteen: requirements quality review, architecture suggestions, log summarization and evidence search. Offline quality review flags missing or vague wording heuristically without editing the baseline; architecture compares declared CPU headroom and enabled/capability flags without granting an allocation; log classification counts keyword occurrences per line, not verified severity; evidence search reports recorded references and explicitly retains their stated integrity/status.

### Phase 25 controlled task implementation map

This map is a source-based development review against requirements/tasks.json, not a change to the controlled task ledger or an acceptance verdict.

| Task | Candidate implementation | Outstanding qualification or limitation |
| --- | --- | --- |
| AI-001 | core/assistant-policy.mjs; provider adapter contract | Independent interface review |
| AI-002 | services/assistant-broker.mjs; optional loopback admission | Actual admitted local model evaluation |
| AI-003 | HTTPS operator-configured broker | Actual authorized cloud model evaluation and rights |
| AI-004 | core/assistant-context.mjs; selected local corpus and project adapters | Bounded lexical indexing, not arbitrary repository ingestion |
| AI-005 | core/assistant-engineering.mjs; requirement explanation | Real model quality and representative requirements evaluation |
| AI-006 | requirement-quality handler | Heuristic review only; human judgement required |
| AI-007 | code-explanation handler | Offline excerpts, model semantic explanation not qualified |
| AI-008 | source-proposal handler and exact scratch approval | Model generation quality and code review |
| AI-009 | architecture-suggestions handler | Declared virtual constraints, no physical suitability conclusion |
| AI-010 | test-suggestions handler | Draft tests only; independent execution |
| AI-011 | compiler-diagnostics handler | Selected reported log, not compiler execution |
| AI-012 | log-summary handler | Keyword categories are not verified diagnostic severity |
| AI-013 | traceability handler | Selected trace rows; independent integrity checks |
| AI-014 | evidence-search handler | Recorded references and selected indexed excerpts only |
| AI-015 | documentation and review-summary handlers | Human review of drafts |
| AI-016 | configuration-review and configuration-proposal; synthetic candidates | No production configuration authority |
| AI-017 | exact context and destination consent, revalidation | Full application network verification |
| AI-018 | bounded redaction, credential isolation and admitted data scope | Heuristic detection is not comprehensive DLP |
| AI-019 | UNVERIFIED_ASSISTANCE response classification | Downstream artifact review and traceability remain required |
| AI-020 | separate before/after approval and guarded rollback | Full browser workflow acceptance |
| AI-021 | response and change metadata provenance; host audit profile digest | Not durable end-to-end artifact provenance or formal evidence |
| AI-022 | metadata-only active config and isolated candidate creation | Critical changes require normal human engineering approval |
| AI-023 | no frozen-requirement write adapter | Independent negative tests and browser acceptance |
| AI-024 | no safety/evidence acceptance adapter | Independent security acceptance |
| AI-025 | explicit uncertainty, citations, no evidence authority | Models can still produce inaccurate advisory text; actual quality evaluation required |
| AI-026 | model profile, limits, usage and reservation budget | Provider billing is not independently verified |
| AI-027 | optional host failure leaves non-AI application available | Full feature-off essential workflow qualification |
| AI-028 | policy, admission, broker, engineering and browser regression fixtures | Actual complete suite and independent review remain outstanding |

### Verification of this increment

32 test cases passed in isolated V8 script wrappers against the final modified policy, model admission, offline engineering and broker sources. Assertions, abort, URL, hash, byte handling, response, clone and transport/platform operations were shimmed where needed; one native filesystem regression was excluded from that wrapper. Seven modified JavaScript module bodies passed syntax parsing. This is not a new native Node, cryptographic, filesystem, HTTP or browser pass. The earlier 30 native tests refer to the specific earlier blobs in the preceding section, not this increment. A fresh git ls-remote attempt again failed with DNS resolution for github.com. No Actions completion was awaited. STU-SAFE-005 and STU-DATA-002 remain DRAFT / NOT RUN for controlled acceptance. No model-specific resource or accuracy qualification, independent acceptance, or claim of 100 percent completion is made.

## Assistant Chromium fixture wired into CI — 2026-12-18

The section above recorded browser acceptance as NOT ESTABLISHED while the fixture it describes had no execution route: `docs/test-command-mapping.md` listed `tests/assistant-browser-fixture.py` as discovered but never run, so neither the pass nor the failure had a reproducible run behind it. Issue #466 wired the script by path into the `Standalone Python regressions` job (reached by `Foundation checks` and `Consolidated main verification`), which produced three measured outcomes on ubuntu-24.04 with Chromium from the pinned `playwright==1.58.0`.

1. Run `50227800326` failed in the load phase: `Page.evaluate: TypeError: Failed to resolve module specifier "./i18n.mjs". Invalid relative url or base scheme isn't hierarchical.` The fixture mounts the assistant from blob URLs, so it must rebind every relative specifier the loaded modules import; it rebound the three `core/assistant-*.mjs` edges but not `./i18n.mjs`, which `studio/assistant-workspace.mjs` acquired when the interface was internationalised, nor the `./i18n-catalogs.mjs` edge inside it. `mountAssistant` therefore never ran. Fixed in `15c89bce` by supplying both modules to the same rebinding; no assertion changed.
2. Run `50228339225` failed later, at `Locator.select_option: Timeout 30000ms exceeded. Call log: waiting for get_by_label("Provider", exact=True)`, while every checkbox, textarea and button lookup in the same run resolved. A `<select>` nested inside its own `<label>` contributes its option text to the label text Playwright compares, so an exact label match cannot resolve a select. Fixed in `50956657` by addressing the two selects non-exactly, the form `tests/next-studio.test.mjs:73` already uses for the same engineering-task select, and adding `to_have_count(1)` plus an exact `to_have_value` assertion per select so the loosened locator cannot silently match the wrong control.
3. Run `50229115405` (job `regressions`, tip `04ed4f0c`) passed the step. The fixture's own output was: `PASS: isolated Chromium assistant; disabled default, stale context, permission revocation, approved edit/rollback, scope isolation and no HTTP(S) requests. Browser corpus: NOT RUN (WebCrypto unavailable in blank document).`

Established by that run: in real Chromium the assistant is disabled by default, refuses a stale engineering context, honours permission revocation before approval, applies an approved scratch-source edit and rolls it back, isolates state across a scope change, and issues no HTTP(S) request. Not established: the browser corpus path, which the fixture skips itself because a blank document is not a secure context for `crypto.subtle` — that hashing is exercised by the native Node suites — and nothing about a live operator model, external provider billing, offline-provider reasoning quality, install/upgrade behaviour or independent acceptance. The timed-out run referred to in the earlier section is the same select-label failure described here, now attributable to the fixture rather than to the host network stack; the `ERR_BLOCKED_BY_ADMINISTRATOR` observation is unchanged and remains a host condition.
