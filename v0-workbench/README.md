# ZARC Studio v0 workbench

This Next.js workbench imports the v0 continuation snapshot into the Studio
repository. It runs independently of the existing browser-native Studio
workspaces. The two applications currently have separate state and runtimes.

## Run

Install Node.js 22.13+ and the pnpm version declared in package.json, then run
`pnpm install --frozen-lockfile`, `pnpm typecheck` and `pnpm dev` from this
directory. Open the local URL printed by Next.js.

## Demonstration

Open Demo, then follow the guide through vehicle context, catalog comparison,
compatibility review, virtual replacement, regression and evidence export.
The architecture, contract, runtime, trace and evidence views share the
workbench's local state. Supplier identities, runtime behavior and results
are synthetic. This package does not connect to a physical ECU or establish
OAIF conformance or safety qualification.

## Integration boundary

The original Studio application and its verification tools remain available
at the repository root. The v0 workbench uses its own TypeScript model and
simulation. Connecting it to the native Studio and ZARC execution APIs is
future integration work. The imported snapshot has been adjusted to use
local system fonts, omit analytics and enable TypeScript build checks.
