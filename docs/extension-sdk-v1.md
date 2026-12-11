# Public declarative extension SDK — version 1

The versioned, environment-neutral module `lab/extension-sdk-v1.mjs` exposes:

| Export | Contract |
| --- | --- |
| `EXTENSION_SDK_V1` | Immutable API version, capability and bounded admission limits |
| `parseExtensionManifestV1(text)` | Parse authorized UTF-8 JSON text, validate the public profile and return an immutable manifest; throw on refusal |
| `discoverExtensionsV1(documents)` | Discover 1–32 caller-supplied {source,text} documents, reject conflicting IDs/labels, return deterministic namespace-sorted immutable records |
| `installExtensionV1(snapshot,text)` | Return replacement validated project snapshot; never mutate or save input |
| `removeExtensionV1(snapshot,id)` | Return replacement validated snapshot; reject unknown ID |

Example (the caller reads the authorized local text; the SDK itself has no I/O):

```js
import {discoverExtensionsV1,installExtensionV1} from './lab/extension-sdk-v1.mjs';
const result = discoverExtensionsV1([{source:'supplier A',text:alphaManifestText},
                                     {source:'supplier B',text:betaManifestText}]);
const nextProject = installExtensionV1(projectSnapshot, alphaManifestText);
```

The existing synthetic fixtures `examples/alpha.json` and `examples/beta.json` share a local signal ID. Full signal keys remain different (extension ID, schema version, local ID), and units are preserved. No implicit conversion occurs. The SDK calls existing runtime admission and transactional Project implementation; it is not a second project format.

Run `node cli/main.mjs package discover examples/alpha.json examples/beta.json`. Batch configuration can use the same command. Inputs are explicit local files, output is JSON and exit codes remain 0/1. Discovery is not installation or publisher approval. A source label is display-only, not a path or network grant in the public SDK.

## Compatibility and migration

SDK v1 takes the narrower common profile of the existing runtime validator and published JSON schema: API version 1, exactly signal-definitions, empty permissions/dependencies, at most 128 uniquely named signals, signal IDs starting with an alphanumeric character and containing only alphanumeric, underscore or hyphen characters (96-character maximum), units at most 32 Unicode code points, safe integer schema versions, exact nested signal/ECU-type fields, at most 32 ECU types. Individual manifest text is limited to 128,000 UTF-8 bytes; discovery accepts 32 manifests and 2,000,000 aggregate bytes. Source labels are unique and at most 256 UTF-8 bytes. The earlier schema permits up to 1000 signals while the runtime permits 128; the runtime also permits broader signal IDs, unit lengths and nested fields. This public SDK chooses the narrower common profile without changing earlier project loading or the frozen schema. Existing runtime-only package validation remains separate from SDK discovery; review differences before migration.

One package per extension namespace is admitted to a project. Discovery rejects conflicting namespace versions; version coexistence, conversion adapters, explicit update/rollback, verified signatures, registry trust and independent third-party compatibility are not claimed. A breaking SDK contract requires a new major API/version and explicit migration; API v1 does not accept v2 manifests. JSON manifests are data, never modules or executable code. Permissions, dependency loading, native providers, filesystem, network, hardware, process privileges and third-party executable extensions remain denied. Signature verification and isolation are not implemented. Each discovery record explicitly states MANIFEST_VALIDATED_ONLY, signatureVerified:false and executable:false.

## Verification and integration

`node --test tests/extension-sdk-v1.test.mjs tests/agent02-engineering-cli.test.mjs` exercises two distinct fixtures, deterministic discovery, snapshot lifecycle, negative and boundary cases, CLI discovery and batch integration. Execute Foundation and applicable exact-head checks before promotion. Candidate contributions: EXT-001/002/003/004/005/007/008/009/024/025/026/028 and CLI-017/022/024/025. No signed requirements or previous evidence are modified. A single domain member is added to the existing layer policy; Agent 01 integration review remains applicable. Agent 03 virtual runtime contracts are untouched.
