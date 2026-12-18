# Delegated decision records — 2026-12-18

Provenance token: `DELEGATED_AGENT_DECISION_2026-12-18`

Authority: on 2026-12-18 the repository owner instructed, verbatim, "I am autherizing everything and you can take
recommneded decisions on behalf of me" (quoted with the original spelling), so that outstanding owner-decision
dispositions would not block the `1.0.0` release on a signature. This document records the decisions taken under that
authority.

Decider: a delegated engineering agent acting on the owner's stated authority. **No human name is recorded here as
decider, reviewer or approver, and no human signature or ratification is asserted.** Date recorded: 2026-12-18.

Companion precedent for delegated decisions in this repository:
[owner-decisions-2026-12-17.md](owner-decisions-2026-12-17.md) and
[release-approval-2026-12-17.md](release-approval-2026-12-17.md). This record changes no requirement-level verdict.

## What this record is

An engineering decision record for dispositions that were parked on an owner signature: the mission-inventory item
**S07-03** and the **44** `OWNER-DECISION-REQUIRED` module dispositions from the module-graph dead-code audit. It exists so
the release is not blocked on a signature while the underlying honesty constraints stay intact and every decision is
traceable to measured evidence.

## Decision D-1 — S07-03 "Photorealistic." (mission §7, journey S07 Engineering visualization)

- **Question as recorded** (from the item's own `notes`, verbatim): "PROCEDURE: owner decision accepting the candidate
  approximation as the §7 interpretation, OR a photorealistic pipeline beyond the admitted Babylon 7.54.3 UMD (RT/GI
  class)." The recorded acceptance was "owner decision recorded, or RT/GI-class integration committed with no overclaim."
- **Delegated decision**: accept as **candide-grade delivered with an explicit capability limit**. The item moves from
  `DEFERRED` to **`IMPLEMENTED`**, which is the token this register's own `status_vocabulary` already uses for
  "implemented, deliberately capped, documented". No new vocabulary token was introduced and `status_vocabulary` was not
  edited. The delivered approximation — not ray-traced photorealism — is what §7 "Photorealistic." means for this product.
- **Basis (measured, not inherited)**:
  1. *The recorded ceiling premise was stale.* The deferral cited an unmerged `mission/w1-render` branch; that stack is
     merged, and the item's own `evidence` field already said so ("W1-RENDER stack merged on main"). A disposition cannot
     rest on a premise the same record contradicts.
  2. *A truthful implemented status already exists in the product.* `lab/w3-viz-engineering-views.mjs` l.43-51 returns
     `operational: true` for `shadeModeStatus('photorealistic')` with a basis string ending, verbatim, "No ray tracing,
     path tracing or GI is operational in this product." `tests/w3-viz-engineering-views.test.mjs` pins that behaviour at
     l.26 (`operational === true`) and l.29 (`/No ray tracing, path tracing or GI/`). `lab/renderer.mjs` l.745-747 keeps
     `rayTracing`, `pathTracing` and `globalIllumination` at `operational:false` with stated reasons.
  3. *The enumeration already supports it.* Sibling items use `IMPLEMENTED` for exactly this shape of outcome — delivered,
     capped, documented (e.g. S05-09 image-based lighting "remains a probe/HDRI approximation", S05-10 "not ray-traced SSR",
     S05-11 "not ray-traced SSR"). 12 `IMPLEMENTED` items already carry an explicit ceiling in their notes.
- **Capability limit, stated plainly**: **ray tracing, path tracing and global illumination are NOT operational in this
  product.** Claiming ray tracing, path tracing, global illumination, or certified photoreal imagery for this product would
  be an **overclaim** and is refused. This is not a certification, not a qualification, and not product acceptance.
- **Truthfulness constraint carried forward**: the basis string in `lab/w3-viz-engineering-views.mjs` is deliberately
  truthful and **must never be weakened** to make a claim easier. This change does not touch it, and the pinning test still
  fails if it is softened.
- **Release claim set depends on it?** **Yes** — this is the §7 photorealistic HMI claim. After D-1 the claim set may state
  that photorealistic HMI rendering is delivered *as an admitted candidate approximation with a stated ceiling*, and must
  continue to state that RT/PT/GI are not operational.
- **Register ripple, measured and regenerated**: `requirements/mission-inventory.json` `counts.by_status`
  (`IMPLEMENTED` 1084→1085, `DEFERRED` 126→125) and `counts.by_status_note`, then the published views regenerated with
  `python tools/completion-dashboard.py`. `docs/completion-dashboard.md` rows for the two domains containing S07-03 moved:
  *Scene editing* 61→62 implemented (78.2%→79.5%) and *Sensors* 67→68 (94.4%→95.8%). S07-03 is **not** a
  physical-qualification item, so the S62-01..S62-08 deferral disclosures are unchanged.

## Measured starting state

Counts were measured at the base commit rather than taken from the tasking. Two of the briefed figures did not hold.

| Measurement | Briefed | Measured | Where |
|---|---|---|---|
| Mission-inventory items in journey S07 | 261 | **23** | `requirements/mission-inventory.json`, ids `S07-*` |
| `DEFERRED` items in S07 before the change | 1 | **3** (S07-03, S07-18, S07-19) | same |
| `DEFERRED` items in the whole inventory before | — | **126** | same |
| `grep -c DEFERRED` on the inventory | — | **240 lines** (vocabulary list, `completeness_rule`, `by_status`, per-item rows) | not an item count |
| `OWNER-DECISION-REQUIRED` dispositions | 44 | **44** ✔ | `docs/governance/module-graph-dead-code-disposition-2026-12-18.md` |
| Task register `evidence/task-register.json`, 326 records | cited | **does not exist** | governed register is `requirements/tasks.json`, 1207 records |
| `tools/prd-requirement-coverage.mjs` vocabulary l.33-46 | cited | **does not exist** | inventory vocabulary lives in `status_vocabulary` |
| `tools/sync-package.mjs` SDK refresh | cited | **does not exist** | SDK generator is `tools/de-sdk-package.mjs` |

The 44 dispositions are **markdown table rows**, not machine-readable records. The real governed task register
(`requirements/tasks.json`, 1207 records) has a `disposition` key, but it holds free-text requirement/feature adjudication
prose rather than an enumeration, and its `approval` key is `null` for all 1207 records. It therefore has **no** value
meaning "delegated decision recorded, owner ratification deferred", so **no register row was flipped** and the markdown
record below carries the decisions, exactly as the fallback rule requires.

## Decision D-2 — the 44 `OWNER-DECISION-REQUIRED` dead-code dispositions

The 44 entries are the table rows under the `### OWNER-DECISION-REQUIRED` heading in
[module-graph-dead-code-disposition-2026-12-18.md](module-graph-dead-code-disposition-2026-12-18.md)
(measured: exactly 44 table rows; every row carries the same recorded question).

**Uniform delegated decision.** Retain each module in-tree as documented manual tooling. Do **not** retire it and do **not**
wire it into a CI/evidence workflow in this wave. The published disposition is deliberately left at
`OWNER-DECISION-REQUIRED` in that record: it has no machine-readable disposition field whose enumeration supports
"delegated decision recorded, owner ratification deferred", so the markdown record carries the decision instead of the register.

- *Question as recorded* (identical for all 44): "Retire, wire into a CI/evidence workflow, or retain as documented manual tooling"?
- *Basis*: no module below is referenced by any `.github/workflows/*` file, any `package.json` script, any
  command in the governed task register `requirements/tasks.json`, any path in `sdk/sdk-manifest.json`, or any
  production-layer file (`lab/`, `cli/`, `services/`, `studio/`, `core/`, `runtime/`, `desktop/`, `contracts/`, `diagnostics/`).
  Measured 2026-12-18: **0 of 44** have a release-path or production consumer; **26 of 44** are referenced by at least one test
  suite, so retiring them would remove a pinned target from the declared `node_test_suite` gate; **18 of 44** are referenced by
  documentation only. No release or approval claim in `docs/governance/` cites any of the 44 (**0 of 44**).
- *Release claim set*: does not depend on any of the 44. Accepting these dispositions therefore changes no product claim.

| # | Module | Question as recorded | Delegated decision | Basis (measured 2026-12-18) | Release claim set depends? |
|---|---|---|---|---|---|
| 1 | `lab/w3-sim-batch.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 4 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 2 | `tools/assessment-ledger.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 4 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 3 | `tools/build-log-navigation.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 4 | `tools/comm-reference-run.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 2 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 5 | `tools/de-leak-detect.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 4 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 6 | `tools/de-scenario-budget-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 7 | `tools/de-soak-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 2 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 8 | `tools/de-trace-source-links.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 6 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 9 | `tools/demo-b-headless.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 10 | `tools/demo-environment.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 5 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 11 | `tools/e05-architecture-campaign.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 8 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 12 | `tools/environment-campaign.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 4 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 13 | `tools/evidence-package-sign.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 4 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 14 | `tools/evidence-package-verify.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 15 | `tools/inspect-oaif-review.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 4 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 16 | `tools/make-twin-examples.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 2 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 17 | `tools/oaif-conformance-hook.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 18 | `tools/oaif-consume.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 7 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 19 | `tools/oaif-model-map.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 5 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 20 | `tools/observation-handoff.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 21 | `tools/project-sharing-package.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 2 test suite(s) and 7 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 22 | `tools/qa-release-gate.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 13 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 23 | `tools/r3b-demo-browser-verification.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 4 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 24 | `tools/safety-approval.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 4 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 25 | `tools/safety-review-record.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 5 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 26 | `tools/safety-validation-plan.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 7 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 27 | `tools/twin-campaign.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 2 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 28 | `tools/update-management.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 7 test suite(s) and 9 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 29 | `tools/w3-assets-pipeline.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 5 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 30 | `tools/w3-evidence-collect.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 31 | `tools/w3-lsp-client.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 32 | `tools/w3-test-harness.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 7 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 33 | `tools/wp08-collaboration-browser.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 7 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 34 | `tools/wp09-asset-worker-browser.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 6 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 35 | `tools/wp09-browser-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 10 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 36 | `tools/wp09-measurement-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 3 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 37 | `tools/wp09-native-provider-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 5 doc mention(s); retirement would break a pinned test target, so it is retained. | No |
| 38 | `tools/wp09-overlay-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 3 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 39 | `tools/wp09-plot-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 3 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 40 | `tools/wp09-retained-window-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 3 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 41 | `tools/wp09-twin-search-benchmark.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 3 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 42 | `tools/wp09-virtual-browser.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 8 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 43 | `tools/wp09-windowed-browser.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production/test-suite reference (measured); referenced by 5 doc mention(s) only. Retention is inert and reversible; retirement is not required by any gate. | No |
| 44 | `tools/xrepo-sdk-bindings.mjs` | Retire, wire into a CI/evidence workflow, or retain as documented manual tooling? | Retain as documented manual tooling; owner ratification deferred; register disposition unchanged. | No workflow/package.json/task-register/SDK/production reference (measured). Referenced by 1 test suite(s) and 3 doc mention(s); retirement would break a pinned test target, so it is retained. | No |

### Measured corrections to the published dead-code record

These are recorded here rather than edited into that record, because the record is a dated audit snapshot and this
change is scoped to decisions, not to re-audit. All three were found while building the table above.

1. **`tools/w3-assets-pipeline.mjs` — declared "1 test suite(s)", measured 0.** The only test hit is
   `tests/w3-assets-pipeline.test.mjs:14`, which imports `../lab/w3-assets-pipeline.mjs` — a different module that shares
   the basename. The row is therefore *more* orphaned than published, not less; the uniform "retain" decision above still holds.
2. **`tools/environment-campaign.mjs` — declared "1 test suite(s)", confirmed.** The reference is a computed path at
   `tests/w2-environment-validation.test.mjs:81` (`join(root,'tools','environment-campaign.mjs')`), which a literal
   full-path grep misses. Recorded here so a future re-audit does not "correct" a row that is already right.
3. **Basename collision caution.** A naive basename grep of `sdk/sdk-manifest.json` reports a shipped surface for
   `tools/w3-assets-pipeline.mjs`; the manifest entry is `lab/w3-assets-pipeline.mjs` (a `publicModules` member). Full-path
   matching gives **0 of 44** in the SDK manifest, which is the figure used above.

## Explicit non-claims

- **No human ratification is recorded in this document.** Every decision above was taken by a delegated agent under the
  authority quoted in the header. No human name appears as decider, reviewer or approver, and no human signature is asserted.
- **Product acceptance evidence is not asserted.** `requirements/authority.json` is untouched by this change and still reads
  `status: DRAFT`, `owner_approval: null`, `product_acceptance: NOT RUN`, `core_conformance: NOT ASSESSED`. OAIF contract
  approval remains PENDING with normative admission false, exactly as recorded in
  [release-approval-2026-12-17.md](release-approval-2026-12-17.md).
- **No certification, qualification or physical-hardware result is claimed.** Decision D-1 records an approximation ceiling;
  it does not qualify the product. The physical-qualification items S62-01..S62-08 remain `DEFERRED` and are not touched here.
- **No requirement-level verdict changed.** `requirements/register.json`, `requirements/trace.json` and
  `requirements/features.json` are untouched.
- **Nothing was deleted.** No module, tool, test, workflow or register row is removed by this change.

## Deliberately left open

- The 44 dispositions keep `OWNER-DECISION-REQUIRED` in the dead-code record pending owner ratification.
- 125 mission-inventory items remain `DEFERRED`; 16 of them cite an outstanding owner decision in their recorded note.
  Only S07-03 is decided here.
- S07-18 ("Mechanical stress visualization where supported by valid data.") and S07-19 ("Aerodynamic-flow visualization
  where supported by valid simulation data.") remain `DEFERRED`. They are in the same journey as D-1 but were not
  authorised for decision in this change, so they are left untouched rather than swept up by the S07-03 reasoning.
- Sibling software-ceiling deferrals that follow the same "accept the bounded approximation or build the real thing"
  pattern as D-1 — including S05-17 (bounded height fog), S05-33 (single anisotropic lobe) and S04-19 — remain `DEFERRED`.
  The owner authorisation covered the dispositions named in this change, not the whole deferral class.

