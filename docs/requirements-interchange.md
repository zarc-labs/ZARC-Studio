# Requirements interchange: what the ReqIF profile actually does

Module: `requirements/reqif.mjs`. Coverage: `tests/reqif-interchange.test.mjs`
(11 cases, Node-only), plus the pre-existing `tests/requirements-engineering-completion.test.mjs`
and `tests/requirements-exchange.test.mjs`.

**This is a Studio-to-Studio exchange profile. It is not an interoperable ReqIF
importer and it is not ODM ReqIF conformance.** No third-party ReqIF file was used to
produce any statement on this page; the wording below is derived from the code and from
tests that execute under `node --test`.

## Reachability

Unlike the `lab/comm-*` modules, this one *is* product-reachable: `studio/requirements.mjs`
imports `importReqIF`/`exportReqIF`, `desktop/main.mjs` maps the module for the desktop
runtime, and `index.html` exposes `accept=".csv,.reqif,.xml"` with an "Export ReqIF"
button. The UI copy is already honest ("Canonical Studio ReqIF and CSV only"), so no
interface change was needed.

## The gate that decides interoperability

`importReqIF` ends with:

```js
if(exportReqIF(draft).trim()!==text.trim())throw Error('Non-canonical or extended ReqIF profile; …');
```

An accepted document must re-serialise **byte-for-byte** to the Studio canonical
profile. Any content the profile cannot represent is therefore refused rather than
partially imported. That is the honest design for a traceability tool, but it also
means foreign files cannot import even if their structure were understood. Two earlier
error paths were only reaching this same gate indirectly; the error text at the tool-ID
check and at the equality check now states plainly that this is Studio-to-Studio
exchange, so a user is not left guessing whether vendor import is "almost" supported.

## Round-trips today

- A draft produced by `newDraft`/`changeDraft`, exported with `exportReqIF`, re-imported
  with `importReqIF` under plain Node (no `DOMParser` present), with `records`
  deep-equal to the source.
- `id`, `kind`, `statement`, `acceptance`, `links` and hierarchy `parent`.
- Characters that break naive XML handling: `& < > " '` control-free, plus embedded tab
  and newline in `acceptance`, and `<`/`&` inside link targets (`links` travel as
  exact JSON in a `THE-VALUE`).
- A 90-level hierarchy (the profile bounds depth at 100 and record count at 2000; export
  refuses beyond that instead of emitting a document its own importer would reject).
- An empty draft (0 records).

## Does not round-trip

- **Review data**: `comments`, impact, revision history and review `state` are not
  carried. Import yields `comments: []` and `state: 'DRAFT'` regardless of the source
  draft's review posture. The UI copy states this.
- **Any non-Studio `REQ-IF-TOOL-ID`.** Rejected with a message naming the observed
  identifier (bounded to 80 characters, control characters stripped) and stating that a
  foreign STR/REQ-IF file needs a mapped importer. Standards-shaped tool identifiers are
  **not** accepted, because accepting them would only relocate the failure to the
  byte-equality gate and produce a misleading error.
- **Native relations.** A non-empty `<SPEC-RELATIONS>` or `<SPEC-RELATION-GROUPS>` is
  refused as `Unsupported native relations`; the exporter always emits them empty, so
  typed links travel as JSON inside the `links` attribute instead.
- **Header metadata the profile does not own**: `TITLE`, `SOURCE-TOOL-ID`,
  `CREATION-TIME`, and any vendor extension element. Each is refused by the canonical
  gate — verified per field in the test suite.
- **Ordinary ReqIF XML that differs only in syntax.** The DOM-free reader
  (`parseCanonicalXml`) accepts a deliberately narrow subset: the exact canonical
  prologue, double-quoted attributes, no comments, no processing instructions, no DTD,
  no entity declarations, no prefixed names. A well-formed ReqIF file from another tool
  commonly fails here with `Malformed XML` or `Comments, processing instructions and
  DTDs unsupported` **before** any profile message appears. Recorded as a test so the
  behaviour is visible rather than surprising.
- DOCTYPE and ENTITY constructs are rejected outright and never resolved. No network or
  filesystem access occurs during import.

## The compiled-out assertion, and the coverage that replaces it

`tests/requirements-exchange.test.mjs:32` read:

```js
if(globalThis.DOMParser)assert.deepEqual(importReqIF(xml).records,d.records);
```

`globalThis.DOMParser` is `undefined` under Node, so this round-trip assertion never
executed in CI — even though `importReqIF` has carried its own DOM-free reader all
along and the assertion passes when ungated. The guard was removed (this strengthens the
test; nothing was weakened) and `tests/reqif-interchange.test.mjs` now owns the coverage
explicitly, including a case asserting `globalThis.DOMParser === undefined` so the
Node-only nature of the proof cannot silently regress.

Two further gaps found while doing this:

1. `tests/requirements-engineering-completion.test.mjs:63` used
   `xml.replace('ZARC-STUDIO-PROJECT-REQUIREMENTS-1','VENDOR-TOOL')`. `String.replace`
   with a string pattern replaces only the **first** occurrence, which is the
   `REQ-IF-HEADER/COMMENT` element, not `REQ-IF-TOOL-ID`. So that case exercised the
   canonical-equality gate and the `REQ-IF-TOOL-ID` branch was **never** reached by any
   test. The new suite targets the element directly. The old test was left untouched
   (it still asserts something true).
2. Non-vacuity: tampering requirement *text* is correctly **not** rejected, because text
   is what the profile carries. A test asserts that; separate tests assert that header
   and structure tampering **is** rejected. Verified by corrupting `importReqIF` in a
   scratch run to drop `acceptance` on read: 5 of the new cases failed, then the file was
   restored. The round-trip assertions can therefore actually fail.

## For an owner deciding on real interop

Interoperable import needs, at minimum: a general ReqIF XML reader (comments, PIs,
namespaces, `SPEC-RELATION` traversal, `DATATYPE-DEFINITION-*` resolution, embedded
`SPECIFICATION-TYPE` attribute mapping), plus a documented loss report for whatever the
Studio draft model cannot hold. Importing a vendor file while preserving the
"no silent import loss" property is the hard part; relaxing the equality check alone
would trade a refusal for undetectable data loss, which would be worse.
