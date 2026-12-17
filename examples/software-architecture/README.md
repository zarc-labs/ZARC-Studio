# Example software-architecture deliverable (S50-09)

This directory is the dedicated example software-architecture deliverable for
ZARC Studio. It demonstrates the inspection tooling on a committed,
in-repository example project rather than describing an invented system.

## Contents

- `../lab-project.json` — the example software architecture: a zonal EV
  project with three declared zonal controllers, services and links
  (tracked in the repository, schema version 1).
- `lab-project-validation.json` — output of
  `node cli/main.mjs architecture validate examples/lab-project.json`.
  Recorded verbatim: the topology is valid with two `DISABLED_ENDPOINT`
  warnings (services bound to a disabled controller are surfaced, never
  hidden).
- `lab-project-report.json` — output of
  `node cli/main.mjs architecture report examples/lab-project.json`:
  per-ECU CPU/cost allocation, capabilities, services and the declared
  virtual topology scope.

## Regenerating

```
node cli/main.mjs architecture validate examples/lab-project.json
node cli/main.mjs architecture report examples/lab-project.json
```

Both commands are read-only. The recorded outputs above were produced from
the tracked example file; regenerate them after any change to
`examples/lab-project.json` and commit the refreshed artifacts.

## Boundary

Scope is `declared-virtual-topology`: the report describes the declared
virtual E/E topology only. It is not a hardware qualification, not a real-time
scheduling proof and not a certification artifact. Comparison of two
architectures uses `node cli/main.mjs architecture compare BEFORE AFTER`.