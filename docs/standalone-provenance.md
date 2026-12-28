# Standalone view provenance labels

Scope: issue S#875 (benchmark T2, `STU-UX-005` — "Studio SHALL disclose whether data are simulated,
recorded or live in each relevant view"). This is an agent-authored record: no reviewer, approver or
review date is recorded here, because none was supplied, and nothing below is a qualification.

## Source of truth

[`standalone-provenance.json`](standalone-provenance.json) is the label ledger. It is hand-authored; no
generator writes it, and `tools/de-generated-surface-drift.mjs` discovery does not claim it either.
`tests/standalone-provenance.test.mjs` pins it against a re-derivation of the interface, so the ledger
cannot drift from the shipped views in either direction.

## Classes

| Class | Meaning | Examples in this product |
| --- | --- | --- |
| `AUTHORED` | Written by a person into this repository. | reference project templates, requirement drafts, this record |
| `SYNTHETIC` | Produced at run time by the built-in educational models. | reference simulation, procedural geometry, closed virtual hardware and diagnostic fixtures, synthetic scenario assertions |
| `RECORDED` | Captured bytes admitted as an operator file or a host-reported record. | measurement JSON/CSV/P01 imports, vendor recordings, host runtime and build reports |
| `IMPORTED_CONTRACT` | Bytes shaped by an external specification, imported from a file. | GLTF, ARXML, DBC, ReqIF, KiCad, OAIF review documents |
| `DERIVED` | Computed by a pure function over other displayed data; inherits its source's class and limits. | statistics, comparisons, topology inspections, reports, previews |
| `CANDIDATE` | A path whose qualification is explicitly not granted. | native runtime and development results, OAIF 5.0.0 candidate use, retained evidence |

The ledger reconciles itself with the record-level vocabulary that already exists in the product,
`diagnostics/session.mjs:19` `INFORMATION_CLASSES = SYNTHETIC | SIMULATED | RECORDED | MEASURED`:
`SIMULATED` maps to `SYNTHETIC` at view level and `MEASURED` to `RECORDED`. `AUTHORED`,
`IMPORTED_CONTRACT`, `DERIVED` and `CANDIDATE` have no record-level equivalent, and the record classes
stay authoritative inside diagnostic bundles.

There is deliberately **no `LIVE` class available to the standalone demonstration**: with no host bound
and no operator import, every on-screen value is `SYNTHETIC` or `AUTHORED`. The test refuses a `LIVE`
label outright and refuses a page whose documented default is anything other than those two.

## Measured view census and the predicate

Derived by the test at `4dc5a9e6`, statically, from `index.html` plus `studio/*.mjs` (no browser, no server):

| Unit | Predicate | Measured |
| --- | --- | --- |
| page view | every `<section data-page="…">` in `index.html` | **11** |
| data region | element inside such a section, tagged `div/pre/table/tbody/ul/ol/section/output/canvas/svg`, that a `studio/*.mjs` module assigns through `$('id').innerHTML|.textContent|.replaceChildren|.append|.prepend` | **74** |
| label slots | page views plus data regions | **85** |
| census context | ids declared in `index.html` | 1004 |
| census context | ids written by `studio/*.mjs` | 187 |
| census context | `<h2>` panels | 52 |

The 113 written ids outside the container set are button captions, `<select>` options, `<span>` labels
and one-line status prose. They inherit the class of their page entry; that boundary is stated in the
test header rather than left implicit, because the gate must be re-runnable by a reviewer.

## Qualification limits

Every entry carries a `limits` sentence (the test refuses anything shorter than a real statement) and
every multi-class entry states how the class switches, which is what the `STU-UX-005` acceptance asks:
"Switch sources; verify labels and mixed-source provenance." Candidate output is marked twice over —
the `CANDIDATE` class on the entry and `qualification: CANDIDATE` on its page — so a viewer cannot read
a native or OAIF panel as a qualified result. The ledger records its `scope`, the revision it was
measured at, and `reviewStatus: NOT_RECORDED`.

## What is not delivered yet, and the exact edit owed

`NOT_RUN` — no browser was driven for this change, so the labels above are enforced as a ledger, not as
pixels. `index.html` carries no `data-provenance` attribute today; the ledger says so in its
`uiRendering` block (`state: NOT_RENDERED`) and the test refuses a partial rollout. The owning lane must
apply, in `index.html` and `studio/app.mjs` (`tests/standalone-provenance.test.mjs` switches branches
automatically once all eleven page views are labelled):

1. On each `<section data-page="X">` add `data-provenance="<CLASS>"` and
   `data-provenance-qualification="<qualification>"`, using the ledger entry `page:X`.
2. Render a visible chip inside the page header from the same values, with the class name in text — not
   colour alone — and the entry's `limits` sentence as its description. Where `qualification` is
   `CANDIDATE`, the chip text must contain the word `CANDIDATE`.
3. For each ledger `region:<page>.<id>` entry whose `classes` differ from its page entry, render the
   region chip next to the panel heading; `switch: "page"` means the page rule is enough.
4. Add the i18n keys to all thirteen locale catalogs; the chip text is UI copy, not a code constant.
5. Extend `tests/next-studio.test.mjs` with the browser assertion that each visible page header states
   its class, and record the name of that assertion in `ledger.uiRendering.testHint`.

Until step 1–2 land, `docs/standalone-demo.md` must not claim the interface is labelled; it does not.
