# API Contracts

This document specifies the public API surface of each ZARC-Studio module layer, derived from the actual exports of the code. Every function, class, and constant listed here is the contract — internal helpers are not listed.

## 1. Core Layer (`core/`)

The core layer is environment-neutral. No Node built-ins, no browser APIs. It is the shared contract layer that every consumer depends on.

### `core/errors.mjs` — Error Taxonomy

```javascript
// Stable error code enumeration (frozen object)
export const CODES = {
  INVALID_INPUT: 'invalid-input',
  UNSUPPORTED_VERSION: 'unsupported-version',
  LIMIT_EXCEEDED: 'limit-exceeded',
  UNKNOWN_IDENTIFIER: 'unknown-identifier',
  CONFLICT: 'conflict',
  CANCELLED: 'cancelled',
  INTERNAL: 'internal'
};

// Error class with code, message, and optional details
export class StudioError extends Error {
  constructor(code, message, details);
  code: string;
  details: any;
}

export const isStudioError: (value) => boolean;
export const codeOf: (value) => string;       // extracts code, defaults to INTERNAL
export const describe: (value) => string;     // "code: message" for logs
export function fail(code, message, details); // throws StudioError
export function expect(condition, code, message, details); // throws if !condition
```

### `core/clock.mjs` — Fixed-Step Clock

```javascript
export const MAX_STEP_MS = 250;
export const MAX_TICKS = 64;

export class Clock {
  constructor({stepMs?: number, maxTicks?: number});
  stepMs: number;
  maxTicks: number;
  elapsedMs: number;
  ticks: number;
  pendingMs: number;
  droppedMs: number;

  reset(): this;
  step(): {stepMs, ticks, elapsedMs, pendingMs, droppedMs};
  advance(deltaMs: number): number;  // returns fired tick count
  get seconds(): number;
  get state(): {stepMs, ticks, elapsedMs, pendingMs, droppedMs};
}

export function runSteps(clock: Clock, sink: ((state, index) => void) | null, steps: number): state;
```

### `core/bus.mjs` — Bounded Event Bus

```javascript
export const MAX_QUEUE = 1024;
export const MAX_DRAIN = 256;
export const MAX_ERRORS = 1024;

export class Bus {
  constructor({queueLimit?: number, errorLimit?: number});
  queueLimit: number;

  reset(): this;
  subscribe(topic: string, handler: Function): () => boolean;  // returns unsubscribe
  publish(topic: string, payload: any): boolean;               // false if queue full
  drain(maxDrain?: number): number;                            // returns processed count

  get pending(): number;
  get delivered(): number;
  get dropped(): number;
  get errors(): Array<{topic, reason}>;
  get discardedErrors(): number;
  // state.errors: number (cumulative discarded error count) — distinct from get errors(): Array<{topic, reason}> (current bounded error records)
  get state(): {delivered, dropped, pending, errors: number, topics};
}
```

### `core/schema.mjs` — Versioned Schema Registry

```javascript
export class SchemaRegistry {
  register(name: string, version: number, {validate?: Function, step?: Function}): this;
  versions(name: string): number[];
  latest(name: string): number;
  admit(name: string, version: number, document: any): any;
  migrate(name: string, document: any, target: number): {document, from, to, applied};
}

export const schemas: SchemaRegistry;  // shared singleton instance
```

### `core/contracts.mjs` — Protocol Version 1 Contracts

The complete native IPC surface. Every shape is closed; unknown fields are rejected.

```javascript
// Version constants
export const PROTOCOL_VERSION = 1;
export const CONTRACT_VERSION = 1;
export const DOCUMENT_VERSION = 1;
export const PERSPECTIVE_VERSION = 1;
export const EXECUTION_VERSION = 1;

// Budget limits (frozen object)
export const LIMITS = {
  ID: 96, LABEL: 200, MESSAGE: 2048, TEXT: 4096, KEY: 64,
  DEPTH: 8, KEYS: 64, ARRAY: 512, NODES: 4096,
  PAYLOAD_BYTES: 2_000_000, DIAGNOSTICS: 100, CAPABILITIES: 64,
  HISTORY: 32, PROJECT_NAME: 100
};

// Enumeration constants (all frozen arrays)
// OPERATION_STATUS is a provider lifecycle status, not an OAIF contract outcome. Three of its five members
// are spelled identically to outcome categories the interface grammar admits on a member and mean something
// else there; which status may stand for which outcome, and which outcomes have no counterpart on this axis,
// is recorded in docs/governance/oaif-outcome-vocabulary-mapping-2026-12-25.md and held by
// tests/oaif200-outcome-vocabulary-mapping.test.mjs. Do not translate the two lists by spelling.
export const OPERATION_STATUS, FINAL_OPERATION_STATUS, CANCELLATION_REASONS;
export const SEVERITIES, PROVIDER_HEALTH, AUTHORIZATION_STATES;
export const PANEL_REGIONS, ENTITY_TYPES, RESOURCE_TYPES;
export const WORKSPACE_ROLES, EXPORT_FORMATS, ERROR_CODES;
export const EXECUTION_MODES, EXECUTION_STATES, EXECUTION_ACTIONS, EXECUTION_EVENT_TYPES;

// IPC method enumeration (12 methods — the whole native surface)
export const IPC = {
  CHOOSE_PROJECT, CHOOSE_WORKSPACE, READ_GRANTED_PROJECT,
  SAVE_PROJECT, EXPORT_PROJECT, LIST_RESOURCES, READ_RESOURCE,
  PROVIDER_CAPABILITIES, START_OPERATION, CANCEL_OPERATION,
  SUBSCRIBE_OPERATION, UNSUBSCRIBE_OPERATION
};
export const IPC_METHODS: string[];

// Payload schema table (method → required/optional/result)
export const PAYLOAD_SCHEMAS;

// Save policy (stated once, not advice)
export const SAVE_POLICY;

// Document field names (used internally by validateDocument)
export const DOCUMENT_FIELDS;

// Validation functions
export function isPlainObject(value): boolean;
export function isStrictPlainObject(value): boolean;
export function encodedBytes(value: string): number;
export function validateBoundedJson(value, path?): value;
export function validateDocument(value, path?): value;
export function validateGrant(value, path?): string;
export function validateCommand(value, path?): value;
export function validateResource(value, path?): value;
export function validateDiagnostic(value, path?): value;
export function validateOperation(value, path?): value;
export function validateProvider(value, path?): value;
export function validatePanel(value, path?): value;
export function validateSelection(value, path?): value;
export function validatePerspective(value, path?): value;
export function validateSessionRestore(value, path?): value;
export function validateRequest(value, path?): value;
export function validatePayload(method, payload, path?): payload;
export function validateInvocation(value, path?): value;
export function validateResult(method, data, path?): data;
export function validateResponse(value, path?): value;

// Constructor functions (validate + deep freeze)
export function createCommand(command): frozen command;
export function createResource(resource): frozen resource;
export function createOperation(operation): frozen operation;
export function createProvider(provider): frozen provider;
export function createPanel(panel): frozen panel;
export function createSelection(selection): frozen selection;
export function createDiagnostic(diagnostic): frozen diagnostic;
export function createPerspective(perspective): frozen perspective;
export function restoreSession(restore): frozen restore;

// Response helpers
export function okResult(method, request, data): frozen response;
export function okResponse(request, data): frozen response;
export function errorResponse(request, error): frozen response;
export function errorFromCaught(request, caught): frozen response;
export function assertEcho(request, response): response;

// Operation management
export function advanceOperation(previous, changes): frozen operation;
export function cancellationOutcome(operation, path?): frozen outcome;
export function assertSaveable(expectedRevision, currentRevision, path?): revision;
export function rolePresentation(role): frozen {role, label, note};

export const MAX_OPERATION_TIMEOUT_MS = 1_800_000;
export function createOperationRunner(initial, adapter, options?): frozen runner;
export function createPerspectiveCatalog(entries): frozen catalog;
export function createRequest(method, fields): frozen request;

// Execution contracts
export function createExecutionIdentity(value): frozen identity;
export function createExecutionProvider(value): frozen provider;
export function selectExecutionProvider(identity, providers): matched provider;
export function executionAvailability(identity, provider, action, state): frozen availability;
export function createExecutionRequest(value): frozen request;
export function createExecutionEvent(value): frozen event;
export function createExecutionCursor(identity): frozen cursor;
```

### `core/source-workbench.mjs` — Bounded Text Workbench

```javascript
export function sourceLanguage(name: string): string;
export function findSource(text: string, needle: string): frozen matches[];
export function previewReplacement(text, needle, replacement): {count, text};
export function parseCompilerDiagnostics(log: string): frozen diagnostics[];
export function parseRecordedTrace(text: string, clock: string): frozen events[];
export function filterRecordedTrace(text, clock, options?): frozen events[];
export function exportRecordedTrace(text, clock, options?): string;
export function searchWorkspace(documents, needle): frozen results[];
export function previewWorkspaceReplacement(documents, needle, replacement): frozen changes[];
export function applyWorkspaceReplacement(documents, preview): frozen documents[];
export function lineChange(before, after): {startLine, removed, added};
export function generateSource(template, name): {template, templateVersion, name, files};
export function compareRecordedTraces(left, right, clock): {leftCount, rightCount, changes};
export function sourceTokens(text, language): frozen tokens[];
export function sourceSymbols(text, language): frozen symbols[];
export function sourceCompletions(text, language, prefix): frozen completions[];
export function formatSourceWhitespace(text): string;
export function conflictMarkers(text): frozen markers[];
export function summarizeRecordedTrace(text, clock): frozen summary;
```

## 2. Domain Layer (`lab/`)

Pure data and rules. No rendering, no DOM, no filesystem.

### `lab/domain.mjs` — Project Domain Model

```javascript
export const Project: class {
  constructor(project?);
  snapshot(): project;
  edit(fn): void;
  load(project): void;
  undo(): boolean;
  redo(): boolean;
  preview(id): {ecu, services, signals};
  remove(id): preview;
  restore(id): void;
  add(ecu): void;
  reposition(id, xyz): void;
  assign(service, host): void;
  updateService(id, version): void;
  install(package): void;
  uninstall(id): void;
  compare(): {activeECUs, configuredECUs, declaredCpu, estimatedCost, declaredLinks, unavailableServices};
};

export const ReferenceProvider: class {
  fidelity: string;
  reset(): state;
  step(project, input): state;
};

export const Recorder: class {
  constructor(limit?);
  add(frame): void;
  export(): {version, frames, dropped};
  static import(record): Recorder;
  at(index): frame;
};

export function template(kind?, architecture?): project;
export function validate(project): true;
export function validatePackage(package): true;
export function availability(project): Record<serviceId, boolean>;
export function samples(project, state): sample[];
export function scenario(project, inputs, provider?): {record, final, provider};
export const roles: string[];
export const architectures: string[];
export const types: Record<string, {mass, drag, traction}>;
export function ecu(id, name, x, z, cpu?): ecu;
```

### `lab/project.mjs` — Portable Document Lifecycle

```javascript
export const MAX_PROJECT_BYTES = 2_000_000;
export function createProject({name, kind, architecture}): snapshot;
export function parseProject(text: string): snapshot;
export function serializeProject(snapshot): string;
export function createSessionLedger(project): ledger;  // session-scoped operation ledger for a project snapshot
```

### Additional Domain Modules

| Module | Exports | Purpose |
|--------|---------|---------|
| `lab/architecture-model.mjs` | Architecture graph operations | ECU/service relationship modeling |
| `lab/architecture-topology.mjs` | Topology validation | Network topology rules |
| `lab/simulation-engine.mjs` | `SimulationEngine` class | Deterministic step engine |
| `lab/simulation-reference.mjs` | Reference simulation | Vehicle dynamics reference |
| `lab/virtual-hardware.mjs` | Hardware abstraction | Virtual ECU hardware model |
| `lab/vehicle-geometry.mjs` | Geometry kernel | Vehicle dimension calculations |
| `lab/si-motion.mjs` | Motion model | SI-unit motion computations |
| `lab/measurement.mjs` | Measurement model | Sample ingestion and provenance |
| `lab/measurement-analysis.mjs` | Analysis functions | Offline measurement analysis |
| `lab/network-observations.mjs` | Network observations | Bus traffic observation model |
| `lab/vendor.mjs` | Vendor package handling | Declarative package validation |
| `lab/gltf.mjs` | `parseAsset(bytes)` | Bounded glTF parser |
| `lab/dbc-profile.mjs` | DBC profile | CAN database profile parsing |
| `lab/legacy-format-metadata.mjs` | Format metadata | Legacy format identification |
| `lab/standards-inventory.mjs` | Standards inventory | Standards applicability tracking |
| `lab/safety-project.mjs` | Safety project | Offline safety project records |
| `lab/extension-sdk-v1.mjs` | Extension SDK v1 | Declarative extension discovery |
| `lab/topology-workspace.mjs` | Topology workspace | Topology workspace operations |
| `requirements/draft-model.mjs` | Draft model | Requirements draft management |
| `requirements/trace-model.mjs` | Trace model | Requirements traceability |
| `requirements/reqif.mjs` | ReqIF exchange | Requirements interchange format |
| `requirements/artifact-signature.mjs` | Artifact signature | Evidence artifact signing |

## 3. View Layer (`lab/renderer.mjs`)

The renderer is a presentation adapter. It consumes immutable snapshots and never owns engineering state.

```javascript
export async function makeRenderer(
  canvas: HTMLCanvasElement,
  onPick?: (ecuId: string) => void,
  onStats?: (stats: object) => void
): {
  backend: string;           // 'WebGL2' | 'WebGL'
  sync(snapshot, selectedId): void;
  loadAsset(file: File): Promise<assetInfo>;
  clearAsset(): void;
  setFlows(enabled: boolean): void;
  setView(mode: 'solid' | 'xray' | 'exploded' | 'network' | 'isolated'): void;
  setCamera(preset: 'engineering' | 'chase' | 'driver'): void;
  quality(mode: 'auto' | 'high' | 'low'): void;
  motion(state: object | null): void;
  stats(): object;
  dispose(): void;
};
```

## 4. Service Layer (`services/`)

Trusted local operator services. Node built-ins permitted.

### `services/storage.mjs` — Local Project Storage

```javascript
export const PROJECT_STORE_FILES = {
  project: 'project.json',
  previous: 'project.previous.json',
  recovery: 'project.recovery.json',
  lock: '.zarc-studio.lock'
};

export async function readPortableProjectFile(path: string): string;

export async function openProjectStore(directory: string): {
  read(): Promise<{state, sha256, project?, reason?}>;
  save(text: string, expectedSha256: string | null): Promise<result>;
  restorePrevious(expectedSha256: string | null): Promise<result>;
  close(): Promise<{directorySynced: boolean}>;
};
```

## 5. Runtime Bridge (`runtime/bridge.mjs`)

Trusted desktop/CLI host only. Never passes renderer-controlled paths or argv.

```javascript
export async function discoverRuntime(config): {
  providers: Record<id, provider>,
  descriptors: Provider[],
  unavailable?: Record<id, reason>
};

export async function verifyCompleted(config, result): result;

export class RuntimeSession {
  constructor(config);
  observe(): snapshot;
  subscribe(listener: Function): () => void;
  start(): Promise<result>;
  cancel(): boolean;
}
```

## 6. Cross-Repository Interface (ZARC ↔ Studio)

The [ZARC upstream repository](https://github.com/zarc-labs/ZARC) is a Python/C/C++ automotive runtime. The cross-repository interface is mediated by `runtime/bridge.mjs`, which:

1. Spawns `runtime/bridge.py` as a child process with a fixed set of profiles.
2. Communicates via stdout JSON (NDJSON for scenarios, single JSON for discovery).
3. Verifies retained evidence by SHA-256 digest comparison.

### Provider protocol and contract ownership

ZARC is the current upstream author of the published interface package. Studio owns its offline consumer, integrity checks and bridge negotiation; it does not author a second upstream package. [OAIF](https://github.com/zarc-labs/OAIF) is the proposed independent upstream authority after an authorized, compatibility-verified cutover, not the current provider protocol authority.

The Studio [integrity manifest](../contracts/integrity.json) pins the published package at `0818501a8aa2f6d12a183753824b22545d8ae3c3`, with schema basis `923972b09ee1bc4521e9ac8781caed6195a28d1b`. The [vendored provider metadata](../contracts/zarc-interfaces/studio-bridge/provider-protocol.json) declares version `1.0.0` and supported range `1.0.0`–`1.0.0`. In the source-identity review for [#464](https://github.com/zarc-labs/ZARC-Studio/issues/464), all 16 pinned Git blob identities matched the Studio revision `80efa1be5e29789cf6e6b8142e75add2786c882c`, the pinned ZARC package revision, and the inspected ZARC main tree. This establishes file identity, not executed behavioral compatibility.

[`runtime/bridge.py`](../runtime/bridge.py) checks the vendored protocol byte count and digests, requires the provider checkout advertisement to match the admitted bytes, and retains absent and invalid states. [`runtime/bridge.mjs`](../runtime/bridge.mjs) independently declares the Studio speaking version and supported range and negotiates both declared ranges; a refused negotiation does not establish a usable provider. Relevant regression sources are [the package tests](../tests/zarc-contract-package.test.mjs) and [the bridge tests](../tests/test_runtime_bridge.py). They are not represented here as newly executed tests.

The immutable [vendored coverage manifest](../contracts/zarc-interfaces/coverage-manifest.json) still labels the provider metadata `ad-hoc-pending` and describes the historical missing-vendor condition in `IFC-DEF-006`. Current pin and bridge source show that byte vendoring and admission have since been implemented. Keep the historical manifest and its pins intact until a coordinated upstream publication and consumer refresh reconcile the classification and demonstrate behavioral parity. No OAIF pin migration, requirement acceptance, production qualification or closure of IFC-DEF-006 is asserted.

### Bridge Profiles

The admitted profile set is:

```
native-service, native-core-scenario, native-core,
host-guests, host-guest-pair, host-vehicle, host-socket,
qemu-vectors, renode-capture, renode-native,
qemu-zephyr-native, runtime-qemu-grant, runtime-lockstep
```

### Session Schema

A completed session reports:

```json
{
  "schema": "zarc-studio.runtime-session/1",
  "state": "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT",
  "source_revision": "<40-char commit>",
  "profile": "<profile-name>",
  "studio_rev": "<40-char commit>",
  "provider_sha256": "<64-char digest>",
  "acceptance": "NOT RUN",
  "observations": {}
}
```

### ZARC Architecture Alignment

ZARC upstream (`docs/architecture/`) defines a layered, contract-centric embedded platform with 30 components (CMP-001 through CMP-030) and 28 interfaces (INT-001 through INT-028). The dependency direction is enforced: portable domain logic depends on contracts; contracts depend on the runtime; the runtime depends on Zephyr and board support.

The Studio bridge consumes ZARC through reviewed contracts only (CMP-024 Engineering Adapter, CMP-020 Virtual Backend). No direct access to private core internals (CMP-002 Contract Runtime, CMP-004 Scheduler) is exposed. The bridge profiles map to ZARC component capabilities:

| Bridge Profile | ZARC Components |
|---------------|-----------------|
| `native-core-scenario` | CMP-002, CMP-004, CMP-012 |
| `renode-capture` | CMP-020, CMP-012 |
| `runtime-lockstep` | CMP-002, CMP-020, CMP-012, CMP-013 |
| `runtime-qemu-grant` | CMP-002, CMP-016 |
