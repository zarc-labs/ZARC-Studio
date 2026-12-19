# Developer guide

Scope: educational development candidate. This guide maps existing source and tooling; it makes no qualification or acceptance claim.

## Repository layout

- `lab/` — domain code: project model, simulation provider, recording, measurement, virtual hardware, digital twin, extension SDK (`lab/domain.mjs`, `lab/measurement.mjs`, `lab/virtual-hardware.mjs`, `lab/digital-twin.mjs`, `lab/extension-sdk-v1.mjs`, ...).
- `core/` — shared logic: contracts, bus, clock, errors, project context (`core/contracts.mjs`, `core/errors.mjs`, ...).
- `cli/` — local command-line tools sharing the portable project model (`cli/main.mjs`, `cli/collaboration.mjs`, ...).
- `services/` — storage and collaboration services (`services/storage.mjs`, `services/collaboration*.mjs`).
- `studio/`, `desktop/`, `ui/` — workspace shell, native host candidate and browser runtime.
- `tests/` — `node:test` suites, auto-discovered by `tools/run-tests.mjs`.
- `tools/` — verification, QA and generation scripts (Python and Node ESM).
- `requirements/`, `docs/`, `evidence/`, `architecture/` — controlled register, documentation and evidence.

Module convention: compact closure-factory modules with destructured exports at the module boundary, `Error` on invalid input, and no executable user content. See the header comment of `lab/domain.mjs` for the pattern.

## Running and testing

```sh
npm ci --ignore-scripts
npm test                                  # full suite via tools/run-tests.mjs
node --test tests/lab.test.mjs            # single file
node cli/main.mjs --help                  # CLI discovery
python tools/verify.py                    # repository verification
node tools/licence.mjs --check            # licence policy
```

Tests are deterministic and use `node:test` with `assert/strict`. Browser checks run through `tools/browser-smoke.mjs` (`npm run smoke`) and the QA tools under `tools/qa-*.mjs`.

## CLI surface

`node cli/main.mjs` exposes project, architecture, package, config, source, build, trace, service, p01, delivery and batch commands (run `--help` for the exact list). Every command is local and configuration-only; exit codes are 0/1 and diagnostics go to stderr. The collaboration operator CLI is separate: `node cli/collaboration.mjs` (see WP08 (`docs/wp08-engineering-collaboration.md`)).

## Extension SDK v1

`lab/extension-sdk-v1.mjs` exposes the public declarative extension contract: `parseExtensionManifestV1`, `discoverExtensionsV1`, `installExtensionV1`, `removeExtensionV1`. Manifests are data, never executable code; permissions and dependencies must be empty and capabilities exactly `signal-definitions`. Full contract and limits: extension SDK v1 (`docs/extension-sdk-v1.md`). Synthetic examples: `examples/alpha.json`, `examples/beta.json`; discovery via `node cli/main.mjs package discover examples/alpha.json examples/beta.json`.

## Packaged SDK mirror (`sdk/`)

`sdk/` is a generated, shipped mirror of the tracked public module closure. It is produced by `node tools/de-sdk-package.mjs` and is never hand-edited. This mirror is a different artifact from the declarative Extension SDK v1 above.

`sdk/sdk-manifest.json` records per-file digests for every packaged file, but it cannot contain a digest of itself. Its `revision`, `generated` and `generatedFrom` fields are revision pointers: `revision` is the `git rev-parse HEAD` value at generation time, and because the manifest is committed in a later commit, that value legitimately trails the tree tip by however many commits have landed since the last regeneration. This lag is by design, not drift.

Freshness is judged by rebuild identity, not by the revision value. `node tools/de-sdk-package.mjs --check` rebuilds from the tree and compares file-for-file with the three pointer fields normalized; `tests/de-sdk-surface.test.mjs` proves the committed mirror is byte-identical to a fresh build (the manifest itself excluded, since it cannot digest itself) and asserts the recorded `revision` is a full commit id and an ancestor of HEAD. Regenerate only through the generator command above.

## Architecture and contracts

- Architecture (`docs/architecture.md`) and boundaries (`docs/architecture-boundaries.md`) describe the layering.
- API contracts (`docs/api-contracts.md`) and component contracts (`docs/component-contracts.md`) describe interfaces.
- Error propagation (`docs/error-propagation.md`) and the ADRs under `docs/adr/` record decisions.
- Extension and interoperability (`docs/interoperability.md`) describe external formats.

## Contribution process

Follow CONTRIBUTING (`CONTRIBUTING.md`), governance (`docs/governance.md`) and change control (`docs/change-control.md`). Requirements status changes go through the controlled register (`requirements/register.json`) and the evidence ladder described in verification (`docs/verification.md`); contributions never self-promote a requirement to TESTED or ACCEPTED.

## Repository documents not shipped in this package

This guide is generated from `docs/developer-guide.md` in the ZARC-Studio repository. The 12 document references rewritten above (`docs/wp08-engineering-collaboration.md`, `docs/extension-sdk-v1.md`, `docs/architecture.md`, `docs/architecture-boundaries.md`, `docs/api-contracts.md`, `docs/component-contracts.md`, `docs/error-propagation.md`, `docs/interoperability.md`, `CONTRIBUTING.md`, `docs/governance.md`, `docs/change-control.md`, `docs/verification.md`) are not part of this SDK package. They are named by their path in that repository, which holds the canonical copy.
