# E03 track report — Studio–OAIF integration

- Repository: `zarc-labs/ZARC-Studio`
- Branch: `prog-e/e03-studio-oaif-integration`
- Base: `e09625b` (merged PR #631)
- Ownership: [E03-ownership.json](E03-ownership.json) · Area document: [E03-studio-oaif.md](E03-studio-oaif.md)
- Sibling reference: `C:/workspace/OAIF` at `8b700b6`, read-only. No branch, commit, file or directory was created there by this track. (The checkout carries a pre-existing untracked `tests/__pycache__/` directory dated before this track started; it was not created, used or removed here.)

## 1. Audit against plan §7.3

Plan target: use approved OAIF contracts for engineering observations, interface
inspection, service representation, configuration semantics, virtual execution
metadata and interoperability evidence, and complete the transition beyond
Studio's existing read-only review inspection.

**Approved OAIF contracts do not exist.** Programme D is still producing them.
Everything consumed by this track is a DRAFT review artifact or the MIT
experimental candidate `0.1.0-candidate.1`. Contract approval is therefore
**PENDING** and no normative claim is made anywhere in the delivered code or
documents.

| Plan area | State before E03 | Implemented by E03 | Remaining / PENDING |
| --- | --- | --- | --- |
| Engineering observations | Only the pinned single-record review inspection (`lab/oaif-review-inspection.mjs`, open PR #638) | Read-only consumption of `draft.oaif.observation/1` and `draft.oaif.observation-envelope/1` vectors plus their declared JSON profiles, validated field by field | Approved observation contracts; semantic equivalence NOT ESTABLISHED |
| Interface inspection | No Studio-side consumption of the OAIF interface registry | Read-only consumption of `registry/draft-interfaces.json` (13 DRAFT entries, kinds, revisions, specification and vector paths, review checks, rights clearance) | Rights clearance is `NOT_RECORDED` for every entry; specification prose is named but not consumed |
| Service representation | None | Governed service traces (`draft.oaif.governed-service/1`) and the service-lifecycle section of the stateful vectors | Clock, sequence and compatibility sections of that document are not consumed; no service admission |
| Configuration semantics | None | Build and configuration identity digests carried by `draft.oaif.diagnostic-correlation/1` records | **Partial by construction**: OAIF DRAFT has no dedicated configuration contract |
| Virtual execution metadata | None | Host and supplied-sample measurement metadata (`draft.oaif.resource-measurement/1`): scope, origin, quantity, unit, interval in the declared clock domain | Scopes are declarations, not physical measurement; no host qualification; physical qualification NOT RUN |
| Interoperability evidence | The pinned OAIF review candidate was checked by an existing test | The open review compatibility matrix (every disposition `NOT_QUALIFIED`) and the MIT experimental candidate `0.1.0-candidate.1` record | No independent compatibility evidence exists; every matrix row is open |
| Transition beyond read-only review inspection | One pinned record, browser panel only | A reusable consumption layer (`studio/oaif-consumer.mjs`), a bounded sibling-checkout resolver (`tools/oaif-consumer-source.mjs`) and a command-line report (`tools/oaif-consume.mjs`) | The report is not yet surfaced in the browser workspace UI; that composition is an integration item |

## 2. Delivered files

New: `studio/oaif-consumer.mjs`, `tools/oaif-consumer-source.mjs`,
`tools/oaif-consume.mjs`, `tests/e03-oaif-consumer.test.mjs`,
`tests/e03-oaif-consumer-source.test.mjs`,
`docs/governance/prog-e/E03-ownership.json`,
`docs/governance/prog-e/E03-studio-oaif.md`, this report.

Modified: `docs/architecture-boundaries.md` (regenerated exactly once by
`python tools/architecture.py --generate`; studio 24→25, tooling 45→47,
test 187→189 files, 368 classified files and 572 edges), and
`architecture/reuse-catalog.json` (one additive component entry — see §5).

No file was created in `lab/`, `services/`, `cli/`, `desktop/`, `runtime/`,
`public-site/` or `examples/`. No bare specifier was introduced. `package.json`
and `architecture/boundaries.json` are untouched.

## 3. Gates, verbatim

### 3.1 `npm test` (`node tools/run-tests.mjs`)

Pristine baseline on this worktree before any implementation file existed
(`e09625b` plus the ownership declaration commit):

```
ℹ tests 1173
ℹ suites 0
ℹ pass 1138
ℹ fail 0
ℹ cancelled 0
ℹ skipped 35
ℹ todo 0
ℹ duration_ms 179810.3165
EXIT=0
```

First full run after the implementation commit — **one failure, caused by this
track's own new file**, not a load flake:

```
ℹ tests 1187
ℹ suites 0
ℹ pass 1151
ℹ fail 1
ℹ cancelled 0
ℹ skipped 35
ℹ todo 0
ℹ duration_ms 212893.1009
EXIT=1
```

```
test at tests\architecture.test.mjs:150:1
✖ ARC-002 reuse catalog classifies all production modules deterministically (6271.2471ms)
  AssertionError [ERR_ASSERTION]: reuse catalog: missing component paths: studio/oaif-consumer.mjs
```

Standalone re-run of that suite after the catalogue entry was added:

```
ℹ tests 15
ℹ suites 0
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 161886.5997
```

Final full run on the committed tree:

```
ℹ tests 1187
ℹ suites 0
ℹ pass 1152
ℹ fail 0
ℹ cancelled 0
ℹ skipped 35
ℹ todo 0
ℹ duration_ms 207015.9304
EXIT=0
```

The 14 added tests are the two new `tests/e03-*.test.mjs` files; both ran inside
the full suite (for example "the real sibling checkout is consumed or skipped
with an explicit reason" and "the command line report is reproducible and never
fails on a missing checkout"). No failure outside E03 files occurred, so no
load-flake attribution was needed.

### 3.2 Architecture, register and verify

```
$ python tools/architecture.py --generate
published docs/architecture-boundaries.md

$ python tools/architecture.py
14 layers, 368 classified files, 572 edges; publication consistent

$ python tools/architecture.py --self-test
27 negative cases rejected

$ python tools/reuse-catalog.py
{"classified_modules": 132, "components": 72}

$ python tools/reuse-catalog.py --self-test
8 negative catalog cases rejected

$ python tools/verify.py
71 unique requirements; 9 tested; 0 accepted; publication consistent

$ python tools/register.py --self-test
10 negative cases rejected; ladder enforced
Provenance synthetic regression checks passed; no actual evidence or approval created

$ python -m unittest discover -s tests -p test_source_quality.py -v
Ran 6 tests in 0.054s

OK

$ python -m unittest discover -s tests -p test_verify_entrypoint.py -v
Ran 2 tests in 0.002s

OK
```

### 3.3 Source quality and licence

```
$ python tools/source_quality.py
tracked_paths 845 | path_findings 0 | python_files 55 | python_findings 0 | naming_candidates 9
scope: Tracked checkout paths and Python syntax; naming candidates require caller review.

$ node tools/licence.mjs --check
1 dependencies admitted; docs/licences.md is current
```

The nine naming candidates are pre-existing Python filenames; none is an E03
file. `tracked_paths` counts committed paths, so this report itself is one
further tracked path once committed.

### 3.4 Other declared CI gates that run in this environment

```
$ python tools/requirements_quality.py     -> exit 0 ("product_acceptance": "NOT RUN")
$ python tools/tasks.py                    -> exit 0, "1207 tasks; 121 implemented or better; 82 tested or better; 18 blocked; publications consistent; 30 ready"
$ python tools/baseline.py                 -> exit 0, "380 requirements; 46 clauses; 54 needs; 131 vocabulary entries; approval PENDING"
$ python tools/features.py                 -> exit 0, "39 features (IMPLEMENTED 16, TESTED 23); 71 requirements in the matrix; publication consistent"
$ python tools/benchmark.py                -> exit 0, "26 families (EVALUATED 3, NOT_EVALUATED 21, PARTIAL 2); 6 targets; publication consistent"
$ python tools/manifest_pins.py            -> exit 0
$ node tools/graphics-dependency.mjs --check documentation -> exit 0
```

### 3.5 NOT RUN

- `node tools/graphics-dependency.mjs --check runtime` — exit 1 with "the admitted
  dependency is not installed in this checkout, so node_modules/babylonjs/babylon.js
  does not exist". No `node_modules` directory exists anywhere in this environment,
  so this gate cannot pass here regardless of E03. Not run as a pass; it is an
  environment condition, not an E03 regression.
- Browser, emulator and hardware dependent checks: NOT RUN. No browser surface was
  added by this track, and no physical, emulator or hardware qualification is
  claimed anywhere.
- `python -B tests/test_integration_preflight.py` and the offline-install gate:
  NOT RUN, to avoid adding load to a concurrently running full suite.

## 4. Consumption evidence

`node tools/oaif-consume.mjs` against the read-only sibling checkout at `8b700b6`:

```
source: {"root":"C:\\workspace\\OAIF","source":"default","specifier":"../../OAIF","available":true,"reason":null}
totals: {"areas":6,"areas_consumed":6,"areas_skipped":0,"artifacts":11,"artifacts_consumed":11,"artifacts_skipped":0,"artifacts_refused":0,"rows":83}
```

Rows per artifact: observation vectors 38, envelope vectors 10, observation
profile 1, envelope profile 1, interface registry 13, governed service traces 1,
service-lifecycle section 1, correlation vectors 6, resource measurement vectors
7, compatibility matrix rows 4, candidate records 1. Every consumed artifact
carries the SHA-256 of the exact bytes read.

With an absent checkout the same command exits 0 and reports all six areas
skipped with the explicit reason naming `OAIF_STUDIO_ROOT`.

### 4.1 Reproducibility of §4 at the OAIF 2.0.0 candidate (added 2026-12-19, nothing above altered)

The §4 totals are a historical capture against a read-only sibling checkout at OAIF
`8b700b6` (2026-12-16; measured with `git merge-base --is-ancestor` to be an ancestor of
the frozen candidate `932cdee7d47ff94adbf844ca27daca90bb932a30`). They are kept verbatim
because they were true at that revision. They are **not** reproducible against the 2.0.0
candidate, and this addendum states that rather than letting `11/11 consumed` imply
coverage that no longer has a source:

- `CONSUMPTION_AREAS` in `studio/oaif-consumer.mjs` plans 11 artifacts. **9** sit on roots
  the 2.0.0 clean sheet deletes — `test-vectors/` ×6, `registry/` ×1, `metamodel/` ×1,
  `candidates/` ×1 — measured against the module's own exported `RETIRED_LAYOUT_ROOTS`,
  and pinned per site by `tests/zarc-oaif-200-reference.test.mjs`.
- The remaining **2** (`schemas/draft-observation-v1.json`,
  `schemas/draft-observation-envelope-v1.json`) are absent for a *different* reason:
  `git cat-file -e 8b700b6:schemas/draft-observation-v1.json` succeeds and the same probe
  at `932cdee7…` fails for both. `schemas/` survives in 2.0.0 with other files, so the
  layout classifier reports these two as `ROOT_PRESENT_AT_PINNED_CANDIDATE` and they fail
  later, as a missing read, not as a retired plan. So the honest number is **0 of 11
  planned artifacts readable at the candidate**, not 2.
- Consequence for the exit code noted above: `tools/oaif-consume.mjs` exits 0 with every
  area skipped. That is right for a read-only observer, but it means a green exit from
  that tool is **not** evidence of consumption and must not be cited as such. The
  candidate-path accounting in `services/oaif-deep-consumer.mjs` counts skipped rows in
  `unverified_artifacts` and reports `complete: false` for exactly this reason, and it
  separates `absent` from `unreadable` so a missing file is never read as a refusal.
- Retiring or retargeting this legacy surface is Milestone B and an owner decision.
  `docs/oaif-review-pin.json` and `docs/oaif-review-manifest.json` remain the live
  authority and are untouched.

## 5. Disclosures

1. **The architecture publication was regenerated exactly once**, as required
   after adding test files. No hand edit.
2. **`architecture/reuse-catalog.json` needed one additive entry.** The ARC-002
   gate refuses any production module the catalogue does not classify, so
   `studio/oaif-consumer.mjs` could not exist without it. The entry is
   `studio-oaif-consumption`, decision `adapter`, review test
   `tests/e03-oaif-consumer.test.mjs`. No existing entry, decision, rationale or
   path was changed. This is a shared architecture file that Programme C briefs
   place under owner control, so the integrator and owner should confirm the
   entry against the catalogue conventions; it is recorded as an integration
   item rather than silently accepted.
3. **The first full run after implementation failed** for the reason in §3.1. It
   is disclosed rather than hidden, and the fix is a catalogue entry, not a test
   change.
4. **The track report was committed after the final full run.** Only markdown was
   added afterwards; no code, test or register file changed after that run.
5. **Line endings** are LF for every new or modified JSON, MD and MJS file.

## 6. Honest gaps

- No approved OAIF contract is consumed; approval is PENDING (Programme D).
- Configuration semantics and virtual execution metadata are partial mappings,
  because OAIF DRAFT has no dedicated contract for either.
- The stateful vector document is only partly consumed (service section only).
- The consumption report is not surfaced in the browser workspace UI.
- The pre-existing read-only review inspection was neither modified nor replaced;
  the two surfaces validate overlapping OAIF records with independent code.
- No requirement-register entry, feature entry or task entry was added for E03.
- The default root `../../OAIF` assumes the worktree layout; a checkout directly
  at `C:/workspace/ZARC-Studio` would resolve to `C:/OAIF` and must set
  `OAIF_STUDIO_ROOT`.

## 7. Integration items

1. Approved OAIF contracts (Programme D and owner review) are the prerequisite
   for any normative use of this consumption layer.
2. A studio-layer host binding, if an owner wants one, must be declared in
   `architecture/boundaries.json`; this track claims no such declaration.
3. OAIF-side configuration and virtual-execution contracts would close the two
   partial mappings.
4. Unifying this consumer with `lab/oaif-review-inspection.mjs` needs open PR
   #638 merged first.
5. Owner decision on a requirements-register entry for Studio–OAIF consumption.
6. Owner/integrator confirmation of the `architecture/reuse-catalog.json` entry
   described in §5.
7. Surfacing the consumption report in the workspace UI is a separate composition
   change owned by whoever owns `index.html` and the studio app composition.