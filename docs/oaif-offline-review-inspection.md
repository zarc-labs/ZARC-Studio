# Offline OAIF observation review inspection

This local Node.js inspection tool consumes a separately pinned raw
ZARC review record (not the enclosing record/record_sha256 object).
Use the exact canonical record bytes from the ZARC producer; for example
write its canonical_bytes(envelope["record"]) and retain the independent
record_sha256 separately. No reserialization is used for digest checking.
The selected upstream OAIF commit and profile/validator blob identifiers
must match the review reference from ZARC #1295. The existing vendored
product contract and pins are unchanged. This is not a new approved
consumer interface.

    node tools/inspect-oaif-review.mjs record.json <expected-sha256>

The tool accepts up to 2 MiB of local UTF-8 bytes, verifies SHA-256 against
the supplied independent pin, parses JSON and validates the bounded
diagnostic/resource projection rows. It retains explicit missing versus
zero, clock identity, scope and unit. Only host-process, host-domain and
supplied-samples review measurements are accepted, not target evidence.
It omits raw source summaries and diagnostic build/configuration digests
from its inspection output. It does not interpret calibration, source
budget acceptance, capture completeness or prove distributed ordering.
The digest proves equality with the caller pin, not authenticity. Use
only trusted producer output; JSON parsing is not a general canonical
JSON or arbitrary untrusted-document validator.

Tests: node --test tests/oaif-review-inspection.test.mjs. The existing
npm test runner discovers the suite. There is no browser UI integration,
network access, command execution, live vehicle access, or authority
change. Exact upstream validator comparison, UI integration, data rights,
independent qualification and authorized product admission remain pending.

## Workspace inspection

Open Measurement Studio → OAIF offline observation review. Choose the raw
record JSON and enter the independently supplied SHA-256. The same browser-safe
validator is used by the Node CLI and browser through Web Crypto (Node 22 or
secure local browser context). The panel displays source-local clock/epoch
groups, units, status counts and paginated rows, including diagnostic quality.
It preserves zero and unavailable reasons, never aligns clocks or infers
semantic equivalence. The session is deliberately independent of the active
project and is not saved or sent anywhere. Clear it explicitly or reload the
page. Changing selection or pin invalidates in-flight work and clears results.
No general signal import, unit conversion, target data or native execution.

Run node --test tests/oaif-review-inspection.test.mjs tests/oaif-review-panel.test.mjs.
Architecture classification and publication are reconciled for both increments.
Actual browser interaction and complete repository verification remain required.
