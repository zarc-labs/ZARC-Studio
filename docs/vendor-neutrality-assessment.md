# Vendor-neutrality assessment (S01-07)

Formal assessment produced 2026-12-16 from the existing licence gate and the
committed dependency graph. Method: `node tools/licence.mjs --check` (passing:
"1 dependencies admitted; docs/licences.md is current"), the committed
`package-lock.json`, `architecture/boundaries.json` layer rules and
`docs/licences.md`. This is an assessment of the current tree, not a
certification; it makes no owner-acceptance claim.

## Dependency graph (real, from the committed lockfile)

- Lockfile version 3. Packages: 1. Direct: 1. Transitive: 0.
- The single admitted runtime dependency is **Babylon.js 7.54.3**,
  Apache-2.0, allowlisted by `tools/licence-policy.mjs`.
- Install scripts recorded for babylonjs; the install policy
  (`npm ci --ignore-scripts`) means none runs.
- No bundled or binary runtimes are inventoried or claimed (no Chromium,
  Electron or other runtime bytes in this repository).
- Repository license: Apache-2.0 (`package.json`, SPDX headers across
  production modules).

## Layer neutrality (from architecture/boundaries.json)

- The `core`, `domain`, `view` (except the pinned renderer), `diagnostics`
  and `contracts` layers declare **no Node built-ins** (`may_import_node:
  false`); the architecture checker refuses any node built-in outside the
  tooling layers, so production logic cannot silently acquire a
  platform-vendor API.
- Babylon.js appears only in the browser view layer and is pinned exactly
  (7.54.3) in the lockfile; a new dependency requires a licence-gate change
  through the owner, never a lockfile edit.
- Python tooling (requirements, register, maturity, baseline) uses only the
  Python standard library; no vendor SDK is imported anywhere in `tools/`.

## Recorded ecosystem-specific boundaries

Vendor neutrality is **bounded**, and the boundaries are by design:

1. **OAIF** (Open Automotive Interface Framework, as the frozen candidate
   names itself at `README.md:1` of `932cdee7`) interfaces are
   ecosystem-specific: `tools/oaif-consumer-source.mjs`,
   `services/oaif-compatibility.mjs` and the OAIF review tooling read the
   zarc-labs/OAIF repository shape. These are integration adapters, not
   portable standards implementations.
2. **ZARC** requirement/baseline tooling (`tools/baseline.py`,
   `requirements/upstream-baseline.json`) is pinned to the zarc-labs/ZARC
   register layout and commit history. The normative ZARC records are never
   altered from this repository.
3. The collaboration transport, desktop candidate and native twin paths
   target the documented host matrix; they are candidate integrations, not
   vendor qualifications.

## Conclusion

Within its committed scope — one Apache-2.0 dependency, standard-library
Python tooling, layer-enforced platform neutrality — ZARC Studio is
vendor-neutral: no component requires a proprietary vendor runtime, and the
licence gate plus architecture checker mechanically prevent silent vendor
lock-in of the production layers. The OAIF/ZARC integrations are recorded as
deliberate ecosystem-specific boundaries. Any future dependency admission
must pass the existing licence policy and boundary registration; no broader
neutrality claim (cross-vendor portability, hardware support, certification)
is made or implied here.