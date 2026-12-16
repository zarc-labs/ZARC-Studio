# Programme C track C14 report — Collaboration, extensions, AI and automation

Branch: `prog-c/c14-collaboration-extensions`, base `592af34` (origin/main).
Environment observed: Node v26.13.0, Python 3.14.10, Windows 11.

## Audit findings (plan target §5.14 → current state → implemented → remaining)

- Local collaboration and project sharing: implemented at base
  (`collaboration/**`, `services/collaboration*.mjs`, `cli/collaboration.mjs`;
  STU-FEAT-033 TESTED in the features register). No gap found inside owned
  files; no production change made.
- Version and change review: implemented (proposal/review/snapshot workflow in
  `services/collaboration.mjs`; `tests/collaboration-workflows.test.mjs`).
- Extension SDK (admitted contract): implemented (`lab/extension-sdk-v1.mjs`,
  `schemas/extension.schema.json`; STU-FEAT-021/024). Audit found one genuine
  contract gap: the published schema signal-id pattern `^[a-zA-Z0-9_-]+$` is
  looser than the SDK v1 admission profile `^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$`,
  so a manifest that passes schema validation could be refused by Studio
  (examples: `_speed`, `speed.rpm`, ids over 96 characters). The tightening was
  implemented and then reverted in this branch because
  `schemas/extension.schema.json` is digest-pinned by evidence record
  V-STU-EXT-002 and registers are owner/integrator territory (see integration
  items for the exact patch and re-pin digests). A new test pins the
  containment invariant that holds today: every SDK-admitted signal id
  satisfies the published schema pattern.
- Extension package lifecycle: implemented (`lab/extension-lifecycle.mjs`;
  STU-FEAT-022 TESTED). No gap found.
- Local package discovery: implemented (`lab/package-discovery.mjs`;
  STU-FEAT-023 TESTED). No gap found.
- Marketplace infrastructure: software scope only (discovery plus the admitted
  SDK/schema contract). No marketplace participation or third-party adoption
  is claimed; external service availability is distinct from software feature
  completion.
- Advisory AI assistant: implemented with the approved functionality only
  (`core/assistant-policy.mjs`, `core/assistant-context.mjs`,
  `core/assistant-engineering.mjs`, `core/assistant-model-admission.mjs`,
  `services/assistant-broker.mjs`, `studio/assistant-workspace.mjs`;
  STU-FEAT-035 TESTED). Model-admission policy checks were audited and left
  fully intact; no autonomous action claims.
- CLI: implemented (`cli/collaboration.mjs` operator actions serve, initialize,
  backup, anchor-legacy, recover-new; `cli/delivery-preview.mjs` bounded
  structural inspection; covered by `tests/cli.test.mjs`).
- Automation: no automation production module exists inside C14 ownership. The
  applicable workflows are the collaboration workflow engine and its tests;
  further automation modules would need ownership allocation (integration
  item).
- Reporting: no reporting production module inside C14 ownership; the assistant
  session audit export and collaboration export cover the applicable C14
  reporting scope (integration item for any broader reporting module).
- External tool adapters: the operator-configured model broker
  (`services/assistant-broker.mjs`) is the selected external interface; it was
  audited unchanged.

## Implemented in this track

1. `docs/governance/prog-c/C14-ownership.json` — ownership declaration.
2. `tests/extension-schema-parity.test.mjs` — new auto-discovered test:
   published schema constants match the admitted SDK v1 contract; every
   SDK-admitted signal id satisfies the published schema pattern; SDK-installed
   manifests satisfy every published schema field constraint and survive
   serialize/re-parse.
3. `docs/architecture-boundaries.md` regenerated once via
   `python tools/architecture.py --generate` (test layer count 187→188 plus the
   new test's import edges). This regeneration also absorbs the known pristine
   baseline 2-line reordering, so baseline failure 1
   (`tests/architecture.test.mjs`) legitimately disappears on this branch.
4. Commit `579d381` briefly aligned the schema signal-id pattern with the SDK
   profile; commit `acd0c2e` reverted the schema file (register digest pin) and
   adjusted the test to the containment invariant. Net effect on
   `schemas/extension.schema.json`: unchanged.

## Gate results (verbatim)

- `npm test` (final state, commit `acd0c2e` + report): verbatim totals
  "ℹ tests 1176 / ℹ suites 0 / ℹ pass 1139 / ℹ fail 2 / ℹ cancelled 0 /
  ℹ skipped 35 / ℹ todo 0 / ℹ duration_ms 363684.74", process exit 1 solely
  from the 2 known baseline failures:
  `tests/ci-main-consolidation.test.mjs` ("exactly one automatic main workflow
  reaches every existing standalone verification workflow") and
  `tests/source-trace.test.mjs` ("direct source trace pins and unique
  selectors resolve in current checkout"). Baseline failure 1
  (`tests/architecture.test.mjs`, stale publication) legitimately disappears on
  this branch because of the permitted `python tools/architecture.py
  --generate` regeneration; all three of its tests pass here. The new
  `tests/extension-schema-parity.test.mjs` tests all pass. No failures beyond
  the known baseline set.
- `python tools/architecture.py`: "14 layers, 364 classified files, 569 edges;
  publication consistent" (exit 0)
- `python tools/register.py`: "71 unique requirements; 9 tested; 0 accepted;
  publication consistent" (exit 0)
- `python tools/verify.py`: "71 unique requirements; 9 tested; 0 accepted;
  publication consistent" (exit 0)
- `python tools/source_quality.py`: exit 0 — 840 tracked paths, 0 path
  findings; 55 Python files, 0 Python findings; 9 pre-existing naming
  candidates (all outside C14 changes except the pre-existing
  `tests/assistant-browser-fixture.py`).
- `node tools/licence.mjs --check`: "1 dependencies admitted; docs/licences.md
  is current" (exit 0)
- Area-specific validators: the track file names standard COMMON gates only.

## Honest gaps / NOT RUN

- `tools/wp08-collaboration-browser.mjs` NOT RUN — requires the `playwright`
  package (ERR_MODULE_NOT_FOUND in this checkout) and a Chromium binary;
  `openssl` is present but the browser tooling is not installed here.
- `tests/assistant-browser-fixture.py` NOT RUN — browser/Playwright-dependent
  fixture, same missing tooling.
- The schema/SDK signal-id parity fix is deferred to the integrator (register
  digest pin on V-STU-EXT-002); the containment test does not fail while the
  published schema is looser, and will keep passing after the tightening.
- No marketplace participation, third-party adoption, external service
  availability, physical adapter compatibility or hardware claims.

## Integration items

1. Extension schema tightening (owner/integrator action, then central register
   re-pin):
   - File: `schemas/extension.schema.json`, path
     `properties.signals.items.properties.id.pattern`.
   - Change: `"^[a-zA-Z0-9_-]+$"` → `"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$"`.
   - Current file sha256:
     `dfc93d03aebfeeb98870e393207fc04303ada3d2e7468e081edf47b3a6591162`
     (matches V-STU-EXT-002).
   - Proposed file sha256 after the change:
     `60d8609c1b93a1736718a3e9ff04238c3e3f9d3034a84e423c182948cfd435f6`.
   - Register update: `requirements/evidence.json`, record `V-STU-EXT-002`,
     field `source.files["schemas/extension.schema.json"]` set to the proposed
     digest (and the record tree field refreshed by the central register
     process). No register was edited in this branch; with the schema untouched
     `tools/register.py` and `tools/verify.py` pass here.
2. If the owner links the new test, record `tests/extension-schema-parity.test.mjs`
   against STU-FEAT-024 / V-STU-EXT-002 evidence centrally.
3. Ownership allocation for any future automation/reporting production modules
   (none exist inside C14 ownership today).