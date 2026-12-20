# Plugin-ecosystem boundary record — accepted controlled scope (S04-20 / §45)

- Date: 2026-12-21
- Provenance: DELEGATED_AGENT_EXECUTED_2026-12-21 (agent-authored measurement record; not an
  independent human review; no reviewer or approver is recorded here — none supplied for this
  record).
- Scope: inventory item S04-20 ("Plugin management."), adjudicated in SDV completion campaign
  wave W-STUDIO-2A. The adjudication's remaining work: "record the accepted controlled-ecosystem
  boundary (docs/governance/controlled-extension-ecosystem-direction-2026-12-13.json) against
  the shipped plugin host/lifecycle/SDK; residual S45-09 (plugin-driven test execution) is
  separately owner-gated."

## The accepted boundary

The governing direction is the existing owner-confirmed record
`docs/governance/controlled-extension-ecosystem-direction-2026-12-13.json`
(`status: OWNER_DIRECTION_CONFIRMED`, `selection: "A"`, dated 2026-12-13): "Open modular
extension architecture with stable versioned APIs, configurable adapters, controlled plugins
and configuration-specific independent conformance verification." That document is referenced
here, not restated or extended; this record binds it to the runtime that actually shipped.

The accepted ecosystem boundary as implemented:

1. **Plugins are controlled data, never executable code.** `lab/w3-plugin-host.mjs` states its
   own honest scope in its header: "a plugin is validated, permission-bounded,
   compatibility-checked, trust-gated DATA. No plugin code is loaded, executed or sandboxed,
   because no executable plugin loading is admitted." Untrusted or over-permissioned manifests
   are refused at discovery. No network, filesystem, process, hardware or secret access.
2. **The public SDK is declarative and authority-free.** `lab/extension-sdk-v1.mjs` exports
   `EXTENSION_SDK_V1` with `capability:'signal-definitions'`, `executable:false`,
   `signatureVerification:false` and "No file, network, process or device authority."
   Documented in `docs/extension-sdk-v1.md`.
3. **Lifecycle is a controlled store.** `lab/extension-lifecycle.mjs` implements
   install/disable/uninstall/update/rollback with version coexistence and explicit conversion
   adapters; "No I/O, no network, no executable code." Admission reuses the runtime
   `validatePackage` boundary unchanged.
4. **Bound kinds route to real in-repository consumers.** Plugin kinds S45-01/02/05/06/07/08/10/11/12
   route admitted descriptors through the shipped consumer modules via `bindPluginSurface`;
   kinds without a backing runtime surface remain explicitly descriptor-only.
5. **Executable plugin loading and plugin-driven test execution are outside the boundary.**
   Inventory item S45-09 ("Custom test providers.") is `DEFERRED` and owner-gated; nothing in
   this record accepts it.

## Measured state at this revision (2026-12-21)

- §45 scope: 20 of 21 inventory items `IMPLEMENTED`; S45-09 `DEFERRED` (owner-gated).
  Source: `requirements/mission-inventory.json`, items S45-01..S45-21.
- Plugin task backlog: 24/24 plugin/extension tasks `IMPLEMENTED` in `requirements/tasks.json`
  (per the W-STUDIO-2A adjudication measurement; the four remaining `NOT_STARTED` tasks
  HW-011/DBG-005/PER-001/PRO-035 are hardware/debug/performance/prototype items, not
  plugin tasks).
- Focused test run at this revision:
  `node --test tests/w3-plugin-host.test.mjs tests/extension-lifecycle.test.mjs tests/extension-sdk-v1.test.mjs tests/extension-schema-parity.test.mjs`
  -> `ℹ tests 35`, `ℹ pass 35`, `ℹ fail 0`, `ℹ skipped 0`.

## Limits of this record

- This record documents the boundary the shipped code states and the tests pin; it is not an
  owner decision, an approval, or a security certification. The owner direction of
  2026-12-13 remains the governing authority for the boundary.
- S45-09 stays open for an owner decision; closing §45 scope fully requires that decision or a
  later dated record.
