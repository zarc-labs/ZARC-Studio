# Architecture

## Boundaries
UI/renderer consumes immutable project snapshots and sampled presentation frames. Domain graph owns component/service/signal relationships. A simulation coordinator owns reference time. Telemetry ingestion normalizes admitted samples and retains provenance; recording and export are separate providers. Extension registry validates manifests; executable providers require an independently qualified isolation host. Upstream bridge uses reviewed ZARC contracts only; no direct access to private core internals.
## Data flow
Provider -> bounded ingestion -> validation -> semantic mapping -> authoritative project/clock -> subscribers (renderer, plots, cockpit, records). The renderer never owns engineering state. Configuration edits follow preview -> validation -> explicit commit -> audit -> snapshot; failed validation leaves state unchanged. Removed components produce unavailable signals, not guessed values.
## Interfaces
Version project, manifest, signal envelope and simulation contracts independently. Extensions supply namespaced identities and explicit version. Do not equate transport with semantic schema. Separate simulation and physical source modes; physical write paths are absent. Local storage and optional shared services are separate modules. Test determinism without UI; test renderer with fixed snapshots. Browser and desktop packaging share domain logic.
## Deployment
Initial offline browser prototype; future browser application and optional desktop shell after GPU/platform admission. Native C ABI remains in ZARC upstream, bridged only after compatibility review. External providers are independently replaceable. No mandatory cloud.
