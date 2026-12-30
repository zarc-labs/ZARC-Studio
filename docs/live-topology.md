# Live topology and provenance

The demonstration workbench includes an expandable, read-only topology panel. Its ECU selector also selects the workbench control ECU. The modeled paths show only received frames, with signal age and provenance. Replay is labeled separately. The existing architecture canvas remains available.

Virtual host-process network observations and mixed collector logs appear in a separate table with session, sequence and freshness. These feeds are not automatically joined to simulated ECU nodes, and collected log content does not establish native execution or authenticate a producer. Use the existing trusted host evidence and provisioned campaign verification for native claims. Disconnected, old and replayed observations are labeled historical or unavailable.

Run `node --test tests/live-topology.test.mjs` for projection checks. Browser accessibility and native feed execution still require the repository's browser and provisioned integration campaigns.
