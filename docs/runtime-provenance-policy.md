# Runtime provenance and claims

The workbench's vehicle model remains behavioral. The Execution provenance panel
shows model, replay and provisional host-reported board output separately. A
browser event cannot establish native execution or product qualification.
A workbench session gets a new identity on reset. Session downloads include the
current provenance projection.

`studio/provenance-policy.mjs` defines bounded observation admission and a
per-source ledger. Native and emulated claims require an exact matching
completed receipt supplied by the trusted host adapter after verification of
the run and retained artifacts. The caller must never construct this receipt
from an imported report or a browser event. This policy is a presentation and
consistency check and provides no cryptographic authentication itself. Existing
host-side runtime admission and artifact verification remain mandatory.

The ledger rejects identity changes, duplicate sequences and time regression.
Freshness uses the caller's wall clock and a configurable age limit, defaulting
to 15 seconds. Stale observations retain their provenance and cannot be treated
as live. Recorded observations are historical and retain the original origin
and recording digest. Planned capabilities carry no observed value.

Run `node --test tests/provenance-policy.test.mjs` for focused checks. Native
execution and hardware qualification require separate provisioned campaigns.
