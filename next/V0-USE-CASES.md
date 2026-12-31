# v0 workbench migration inventory

Provenance: DELEGATED_AGENT_IMPLEMENTATION_2026-12-31

Sources inspected: local v0-studio-reference, v0-genesis-snapshot-1 and v0-genesis-final; the last contains the continued 10-view workbench, 10 role presets, state actions and 20-step Genesis demo. This is a source inventory and migration record, not qualification or exhaustive line-by-line parity verification.

## Use cases

| v0 workflow | React Next surface / status |
|---|---|
| Project welcome, create, open, multiple project records | Project template and import/export candidate; multi-project list and switching open |
| Vehicle selection and cutaway, perspective/top/2D fallback | Vehicle authored geometry + WebGPU/WebGL candidate; cutaway, fallback/selection parity open |
| Zone/component hierarchy and context inspector | Controller explorer and inspector; all v0 selection types open |
| E/E architecture topology and resource allocation | Architecture + Hardware + Genesis resource tables; complete v0 topology detail open |
| Logical network link and node inspection | Architecture graph; retained link selection/filter journeys open |
| Fictional component catalog, slot selection, compare alternatives | Genesis Catalog migrated in source |
| Contract/version/unit/timing/resource compatibility findings | Genesis Catalog migrated using v0 compatibility functions |
| Incompatible replacement refusal | Genesis Catalog uses existing blocking findings before commit |
| Semantic mismatch explanation | Existing v0 compatibility model and finding details in Genesis |
| Affected services, signals, dependent functions, resources | Genesis impact subset; full signal and link preview open |
| Compatible virtual replacement and baseline restore | Genesis fixture allocation commit and restore in source |
| Change history and undo/redo | Genesis allocation history and undo/redo; portable project history separate |
| Named snapshots, restore, delete | Genesis session snapshots in source; durable storage open |
| Architecture/resource before-after diff | Installed component/resource table and calculated regression comparison; richer diff open |
| Contract browsing, provider/consumer and signal table | Genesis Contracts migrated in source |
| Contract edit, validation, version increment, add/remove signal | Unit, period and latency edit subset with existing validation; remaining editors open |
| Runtime instance list and lifecycle simulation | Existing model fixture retained; exact start/pause/stop/step/restart and publish-subscribe lifecycle UI open |
| Reference scenario execution and measurement recording | Studio Simulation and Measurement candidate; exact v0 fixture runtime integration open |
| Session modes, timeline seek, speed, live/replay | Measurement frame seek subset; full transport and synchronized timeline open |
| Trace search, filter, severity/time/node navigation | Diagnostics recording quality subset; v0 trace viewer open |
| Synthetic fault/recovery workflow | Existing baseline remains unchanged; no migration claimed |
| Evidence run comparison, requirements verdict display and latency distribution | Genesis calculated regression and existing controlled trace table; historical evidence/histogram parity open |
| Synthetic regression campaign | Genesis regression in source with v0 model |
| JSON evidence package with synthetic provenance | Genesis evidence export in source; inherited identifier is non-cryptographic |
| Guided 20-step demonstration, step navigation and progress | Catalog, compatibility, replacement, regression, evidence and restore actions exist; guided orchestration and runtime steps remain open |
| Ten role-focused views | Main 20 Studio presets are separately wired; v0 ten role-focus preferences not yet ported |
| Command palette, shortcuts and help | New shell navigation exists; command palette and exact shortcuts open |
| Panel preferences, reduced motion, timeline and inspector controls | Responsive workbench subset; preference and layout parity open |

The 20-step v0 demo sequence is: open deterministic Genesis baseline; inspect architecture; select ESC; review contracts; observe services; search alternatives; compare; reject incompatible option; examine semantic mismatch; select compatible option; validate interfaces/resources; preview impact; install; replay scenario; observe runtime; run regression; compare measurements; compare architecture; export evidence; restore reference.

## Boundary

The new UI imports six headless v0 TypeScript files, not its Next.js or presentation components. Genesis is explicitly a synthetic fixture laboratory within the new React shell, not a second application and not yet a unified authoritative portable project. Inherited synthetic calculated results do not prove physical measurements, standards conformity, native execution or product acceptance. All newly written React journeys remain NOT RUN pending build and browser execution.
