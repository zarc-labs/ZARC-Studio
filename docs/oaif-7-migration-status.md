# OAIF 7.0.0 migration status — 2027-01-02

Review baseline: `b564dd9ce7fb35243b905e3cf8fccb29df0b5ec4`. This is a scoped, read-only source-reference inventory and documentation update, not full-tree acceptance or physical qualification.

## Authority

OAIF upstream main `VERSION` reports `7.0.0`. Studio's native exact-value authority records OAIF 7.0.0 at commit `1afe750752a7501aa4808703b4e66c90703f5c52`. OAIF product release, declaration grammar identifiers and Studio product version are distinct. Historical records must not be mechanically restamped.

## Observed source references

| Surface | Observed identity / disposition |
|---|---|
| `core/oaif-values.mjs` | Native OAIF 7.0.0 authority; exact arithmetic integrated through PR #1130. |
| `core/oaif-measurement-document.mjs`, `core/oaif-measurement-comparison.mjs` | Current native offline measurement operations. |
| `core/oaif-timing.mjs`, `core/oaif-domain-catalog.mjs`, `core/oaif-composition.mjs`, `core/oaif-representations.mjs`, `core/oaif-module-set.mjs` | Native declaration modules; complete consumer call-path and corpus verification remain to be established for the integrated revision. |
| `core/oaif-revision.mjs` | Explicit 6.0.0 legacy release identity. Determine all callers before replacement or retirement. |
| `core/oaif-canonical.mjs`, `core/canonical-order.mjs`, `core/oaif-yaml.mjs` | Legacy representation/canonicalization references. Keep historical semantics separate from native 7.0.0 behavior. |
| `studio/oaif5-authority.mjs` | Older pinned 6.0.0 carrier. Establish current application call paths before retirement. |
| `docs/oaif-6.0.0-release-pin.json`, `tests/oaif5-conformance.test.mjs` | Older release pin and associated historical test scope. Do not change their original meaning by replacing the version number. |
| `sdk/sdk-manifest.json` | Generated artifact; current main still needs regeneration after #1130. |
| `next/README.md`, `next/OAIF-NATIVE-ADMISSION.md` | Workbench still candidate-only; native admission and numerical scope documented. |

## Next application work

- Reconcile native document, measurement and recording workflows through the current and React workbench.
- Establish functional parity for project data exchange, selection, 3D and visualization, portable sessions, and report exports.
- Record actual consumers of the legacy representation/carrier surfaces. Migrate active application readers to applicable native OAIF contracts; retain historical fixtures and evidence as historical.
- Regenerate SDK and other derived artifacts using their established generators and verify the integrated revision.
- Keep the 7.0.0 Studio version candidate separate from claims of publication or physical/independent acceptance.

## Evidence and limits

PR #1130 was normally merged into main and its isolated numerical source/test files passed 23 focused Node tests. Full checkout failed certificate verification; code search supplied no matches. This inventory covers the named retrieved files only and is not an exhaustive line-level repository census. Full integrated verification is pending. No legacy module is retired by this document.
