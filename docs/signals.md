# Signals

## Envelope
Signal identity = namespace + schema version + original local ID; sample = identity, timestamp, clock domain, quality, source kind, value. Units, type and provenance are definitions. Distinguish stale, unavailable, invalid, unknown, valid; null for absent data. Do not invent proprietary semantics. Raw payload retention requires authorization and separate controls.
## Timing
Reference steps use integer milliseconds, deterministic ordered inputs and explicit reset. Wall clock must not alter numerical outcomes. A live adapter declares source clock and mapping uncertainty. No latency or time-correlation claim without clock evidence. Ingestion bounds queues, records loss and supports decimated presentation independent of source storage. Replay is a distinct source kind.
## Compatibility
Coexistence is default; mapping to COVESA VSS or other semantics optional and versioned. Format-specific units, scales, enumerations, byte order, arrays and structured values require golden vectors. Never imply automatic decoding from unknown messages. Future exports must retain provenance and loss reports.
