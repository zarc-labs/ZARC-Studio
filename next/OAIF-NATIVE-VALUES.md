# Native OAIF exact-value workbench boundary

Provenance: DELEGATED_AGENT_OAIF_NATIVE_FOUNDATION_2027-01-01

The development module [src/oaif-values.mjs](src/oaif-values.mjs) records the exact
frozen upstream commit and tree in its single candidate authority object. The
release's product version is independent of semantic-library format and library
version. No package version or declaration format is inferred from it.

The module implements exact integer and rational value interpretation and SL-R09
affine unit and fixed-point conversion with signed rounding, including negative
ties and overflow. It does not coerce engineering quantities through JavaScript
Number. Conversion takes a single already-admitted local semantic library, one
explicit quantity identity, resolved local unit IDs, and optional matching local
frame IDs. It does not infer a frame transformation. Internal intermediate
rational arithmetic is unbounded so exact results may exceed a document's
storage limits; document admission is separate.

The adapter evaluateSemanticValueCase(library, testCase) supports the sixteen
portable semantic-library value cases of kinds unit, fixed-decode, fixed-encode,
boundedText and boundedBytes.
It derives outcomes from declarations and inputs, not expected outcomes; it
returns exact rational strings, raw decimal strings, or actual refusal codes.
Unsupported case kinds throw UNSUPPORTED_VALUE_KIND.

Not implemented here: complete structural and semantic declaration admission,
encoding or canonical-byte handling, typed value documents, timing and clocks, module-set/domain integration, representation mappings,
engineering packages, interactions, or production UI integration. Parsed
objects are not evidence of admitted original bytes. The controlled baseline's
existing OAIF authority and consumers are unchanged: this is a candidate
replacement component, not a second production admission authority.

The focused suite next/tests/oaif-values.test.mjs contains authored exact-value
checks and is discoverable by the candidate test command. Test execution,
production build, cross-product agreement, review, and full consumer acceptance
are NOT RUN / NOT RECORDED for this change. No conformance, product approval, or
release readiness is claimed.
