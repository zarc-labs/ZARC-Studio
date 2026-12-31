# Studio Next — M4 workbench rewrite

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

Development branch candidate only. No human approval, qualification, release or full parity is claimed.

This is the first implementation increment of the independent React/TypeScript workbench. It imports the existing authoritative project model, not the previous presentation modules. M4 is defined by the repository roadmap: graph validation, transactions, undo/redo and resource/placement comparisons.

## Candidate development

From this directory, install the candidate dependencies, run `npm run dev`, and open the URL printed by Vite. Run `npm test` for focused domain tests and `npm run build` for TypeScript and bundling. Dependencies are proposed exact versions; a generated lockfile, resolved dependency inventory, build verification and formal selection are still outstanding. Do not copy this manifest over the controlled baseline.

## Initial working surfaces in source

- Architecture visualization driven by authentic project topology
- Service placement using the domain transaction API
- Project graph validation; undo and redo
- Vehicle and architecture templates and resource comparisons
- Synthetic spatial controller visualization using Babylon.js with WebGPU/WebGL fallback
- Validated portable project configuration import and export
- Educational deterministic reference simulation and recorded speed visualization

The spatial layout is not a full vehicle digital twin. No synthetic data masquerades as real telemetry.

## Migration gates

1. Map every requirement and existing engineering perspective to replacement behavior and its test.
2. Port native persistence and remaining import/export families, full vehicle scene, selection and editing, signal and replay views, simulation, engineering verification, extensions and remaining workflows using existing domain APIs.
3. Prove functional parity, accessibility, offline operation and cross-platform performance with repeatable tests.
4. Remove superseded UI modules and entry points from the branch only after the replacement is complete. Retain the authoritative domain, requirements, data fixtures and still-applicable verification.
5. Qualify new runtime dependencies, bundling, and deployment. Candidate dependency entry points are not approved product entry points.
6. Beyond M4: replaceable simulation and co-simulation (M5), cockpit/visual modeling and teaching (M6), optional collaboration and advanced extensions (M7), release evidence and performance (M8).

Focused business-model checks for placement, undo/redo, validation, comparison, project round-trip and reference determinism passed on an existing local snapshot whose domain/project source blob digests matched main. The new React application has not been built or browser-tested; those checks are NOT RUN.

The baseline UI is still present in the branch while these gates are open. This branch is not complete and must not be merged as a production release.
