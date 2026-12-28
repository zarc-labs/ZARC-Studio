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
| `CANDIDATE` | A path whose qualification is explicitly not granted. | native runtime and development results, OAIF 6.0.0 candidate use, retained evidence |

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

> Superseded for steps 1–3 and 5 on 2026-12-28 — see "The interface edit landed" below. This section is
> kept verbatim as the record of what was owed and of what was measured when the ledger was authored.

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

## 2026-12-28 — steps 1–3 and 5 landed, step 4 handed back

The counts below are what the gates re-derive from the tree, not what was intended.

- **Step 1.** All **11** `<section data-page="…">` views in `index.html` carry `data-provenance` and
  `data-provenance-qualification` taken from the matching `page:<view>` entry. Each section's own `<h1>`
  carries that entry's `limits` sentence in `data-provenance-limits`. The sentence is deliberately not on
  the `<section>` tag: `tests/next-studio.test.mjs:150` walks a 400-character window from the section tag
  to the `<h1>`, and eleven long attributes inside that window break an unrelated shell assertion.
- **Steps 2 and 3.** `studio/app.mjs` `renderProvenanceChips()` runs during boot, reads those attributes
  (no fetch, no new request) and inserts one visible chip per declaring host. **30** hosts are declared:
  the 11 page views plus the **19** `region:<page>.<id>` entries whose `classes` differ from their page
  rule; the other **55** region entries inherit the page chip, which is what `switch: "page"` means. Chip
  text is the class vocabulary joined with ` · ` and the qualification when one is set, so a candidate
  view literally shows the word `CANDIDATE`; the `limits` sentence is the chip's `title` and `aria-label`.
  The chip reuses the existing `.mode-label` design-token class, so it adds no CSS values and no raw px,
  and the class is carried as text rather than colour alone.
- **Step 5.** The driven-browser assertion is named `every view states its provenance class as text in the
  served page` in `tests/next-studio.test.mjs`, and that name is recorded in `ledger.uiRendering.testHint`.
  It clicks each of the 11 nav buttons, waits for the view to be visible, and checks each chip's text
  against the ledger, its placement at or after the page title, `lang="en"`, a font size of at least 12 px
  (PRD-259) and a non-transparent badge background; then the same census over the 19 region chips.
- **Ledger.** `uiRendering.state` moved `NOT_RENDERED` → `RENDERED` and its `blocker` is `null`. The prior
  state, blocker and measurement are kept beside it as `*_before_2026_12_28` siblings; nothing is
  rewritten in place.
- **Gates added.** `tests/standalone-provenance.test.mjs` gained three static assertions (markup restates
  the ledger for every page view; the 19/55 region split; a control that removes one declaration, one
  `limits` sentence and smuggles a `LIVE` class, all of which must turn red). `evidence/test-manifest.json`
  was regenerated in the same commit: 516 suites, 3649 tests.

### What this change does NOT claim

- **Step 4 is a hand-back, not a delivery.** No locale catalog key was added.
  `tests/i18n-split-parity.test.mjs:31-55` pins every locale's digest to the authored catalog at
  `ac11ad22c` plus a literal key count, and re-baselining that freeze to carry new UI copy belongs to the
  i18n lane, not here. The chip words are this ledger's own declared class vocabulary — a label vocabulary
  rendered with `lang="en"`, the idiom the shipped English-only status regions already use. The hand-back
  is also recorded in `ledger.uiRendering.localization`.
- No browser was driven locally for this edit. The pixel claim rests on the `lab-browser` leg of the
  consolidated pilot run named in the commit body, and on nothing else.
- `reviewStatus` stays `NOT_RECORDED`: no reviewer, approver or review date is recorded here, because none
  was supplied. A rendered label is a disclosure control over data whose qualification is unchanged; it
  qualifies nothing and approves nothing.

### 2026-12-28 (later) — two hosted cycles, and what each one actually proved

The section above stated the pixel claim rests on the pilot. It did, twice, and both runs came back red on
the chips leg before it went green in design:

- **Pilot `52228844378` at `96c6e6ae`** reported `19 of 30 chips carried their bounds sentence`. Cause:
  a page section carries its limits sentence on its own `<h1>` — the 400-character window in
  `tests/next-studio.test.mjs:150` cannot hold it on the section attribute — while `renderProvenanceChips()`
  read only the host. The renderer now reads the heading too, so a chip never states a class a viewer cannot
  bound. Same commit fixed the rail-cap re-derivation to also run on the paint path, because `ResizeObserver`
  callbacks were measured never to be delivered under `chrome --headless --dump-dom` (canary `controlFired=0`),
  so the observer alone is unprovable locally.
- **Pilot `52232055259` at `e9926e1e`** reported `liveSampleTable / commandCount / commandList: chip claims
  view null but sits in project`. This was my gate's error, not the product's: those three surfaces are the
  monitor dock and the command dialog, which live outside every `<section data-page>`. Their chips correctly
  state a class with its bounds and refuse to name a view. The ledger now carries that fact per entry as
  `surface: "chrome"` (three entries, explained in `ledger.uiRendering.regionSurfaces`), and the browser leg
  pins it in both directions — a fourth unexplained surface is refused, and so is a chrome chip that claims a
  view or a non-chrome chip whose attribute disagrees with the section actually containing it.

Nothing in the earlier section is rewritten: the counts, the `RENDERED` state and the i18n hand-back stand as
first recorded. Step 4 remains a hand-back, `reviewStatus` remains `NOT_RECORDED`, and the green claim for the
browser leg belongs to whichever completed pilot run the commit body names — not to this document.
