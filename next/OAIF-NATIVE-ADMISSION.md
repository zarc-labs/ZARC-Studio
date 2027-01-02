# Native OAIF document admission

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2027-01-01

The native document admission command uses the single release identity exported
by the exact-value module and a SHA-256 manifest of the ten schema blobs at that
identity. The exact frozen schema bytes ship in the core; optionally supply a local frozen OAIF `contract/` directory for byte-verified substitution.
No implicit network resolution or fallback occurs. Document bytes are decoded
before format dispatch; external library and timing inputs are explicit.

This is admission only, not a runtime action or independent engineering approval.
The existing product-specific workflows and their earlier contract surfaces have
not yet been removed or replaced.

From the Studio checkout with Node 22:

```sh
node tools/oaif-native-admit.mjs module.json
```

For a standalone composition, interaction or representation declaration, supply
`--library path/to/library.json`; interaction may additionally use `--timing`.
The command returns exit 0 for ADMIT, 1 for refusal, and 2 for unavailable input
or schema authority. The browser measurement panel uses the same native admission core.

## OAIF 7 numerical engineering

The main branch includes exact fixed-storage reencoding, measurement unit and uncertainty conversion, measurement-document creation/import/export, and intra- and cross-document offline comparison (PR #1130). The core and SDK numerical implementations use the pinned OAIF 7.0.0 release identity exported by `core/oaif-values.mjs`. These are offline numerical operations; no physical observation, calibration or qualification is inferred. See [the migration inventory](../docs/oaif-7-migration-status.md) for the remaining application work.
