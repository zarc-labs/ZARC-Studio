# OAIF release declaration and typed-value consumption

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-26. No independent reviewer,
approval, product acceptance or qualification is recorded here.

Studio now has an explicit local normative declaration path for the published
OAIF 4.0.0 release. Its upstream commit, tree, source lengths and SHA-256/Git
blob pins are recorded in the generated
[`studio/oaif4-authority.mjs`](../studio/oaif4-authority.mjs). The exact schema and
syntax vocabulary source bytes are embedded and verified before admission,
so the browser and CLI use the same release authority without a network fetch.
The structural reader checks the actual closed schema keyword subset, then
the independent declaration semantics (reference graph, exact bounds,
identifier classes, enum codes, presence and roles). Value checks are
mechanically adapted from the release's SDK value runtime into a
per-declaration closure; no code from a selected contract is executed.
The authority data and adapted runtime were generated from the same
source paths/pins as ZARC; the release format is derived from the pin and
checked against the normative schema. The pin is not a trusted signature.

## Use

The existing local consumption command now accepts explicit normative modes:

```sh
node tools/oaif-consume.mjs inspect contract.json
node tools/oaif-consume.mjs canonical contract.json
node tools/oaif-consume.mjs admit contract.json INTERACTION ROLE value.json --declaration-sha256 CANONICAL_DIGEST
node tools/oaif-consume.mjs check-release /path/to/OAIF all-cases.jsonl
```

The same modes are available directly through `tools/oaif4-consume.mjs` so
they have no dependency on the old consumer's checkout resolution. The
no-argument command retains its historical review meaning. The contract is
read as bounded JSON, not the old YAML or interface member grammar.
`inspect` publishes source and canonical declaration digests; optionally check
an externally supplied `--source-sha256`. `admit` requires the exact canonical
declaration digest and typed member/role, then emits the validated value and
canonical value digest. Refusals exit nonzero. No network, runtime dependency,
or provider invocation is added.

In the Measurement page's OAIF contract and offline observation review,
select the local contract JSON and enter its separately supplied source
SHA-256. Studio validates the exact bytes and displays the normative format,
release commit, identity, revision, canonical digest, and filterable typed
roles. The old observation review remains explicitly separate; unsupported
declaration dialects and malformed inputs are rejected rather than silently
falling back. The panel does not modify the active project or runtime.

Both consumers use the same local resource/representation limits: 2 MiB source,
128 nesting levels, 200,000 nodes/keys, safe integer tokens, strict Unicode,
strict UTF-8 and duplicate-key rejection. Exact domain numbers are strings.
These are consumer ingress limits, not universal hardware guarantees.

## Verification and limitations

The focused Node tests consume the exact 98 released study and engineering
cases and check malformed declarations, digest/role mismatch, numeric exactness,
cycles, unknown type references and browser presentation selection.
The release check takes the separately verified release checkout and a
complete upstream-generated LF-delimited corpus (see the ZARC consumer guide).
It verifies all pinned source files and exercises both verdicts for every
declared role. All 27 declarations and 918 cases passed in the delegated
implementation workspace in both consumers. All 459 accepted payloads
produced identical canonical SHA-256 digests, and the two generated Studio
modules matched reproduction from the immutable release. Independent implementations,
full repository CI, native interoperability, product acceptance and consumer
cutover were not granted by this evidence.

The original 2.0 candidate and local record UI paths are preserved deliberately.
A contract declaration is not permission to control a service. OAIF 4.0's
offline grammar cannot express all remote operations, safety/lifecycle,
streaming, QoS or security constraints already relied upon by ZARC. Existing
product/runtime authority stays in effect until the remaining interface
deviations and shared record definitions are resolved through coordinated
migration. No existing product pin is silently replaced.
