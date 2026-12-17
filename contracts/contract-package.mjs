// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Governed consumption of the ZARC interface package.

   The published contract lives in the ZARC repository under `interfaces/schemas/`. Studio is a
   browser application with no build step and no dependency beyond the pinned viewport engine, so the
   package is vendored byte-for-byte under `contracts/zarc-interfaces/` and pinned in
   `contracts/integrity.json` by git blob SHA-1 and SHA-256, the same identity form the existing
   ZARC governance records use. This module is what makes the vendoring honest rather than a copy:

   * every vendored file is re-hashed from its own bytes and compared with its pin;
   * the vendored file set has to equal the file set the published coverage manifest enumerates, so a
     schema added, renamed or dropped on either side fails here;
   * the coverage manifest has to be internally consistent: one status per file, a consumer named for
     every file claimed as consumed, a defect for every record type left ad-hoc;
   * records are validated with `contracts/schema-subset.mjs`, the port of the platform validator, so
     both repositories apply one dialect.

   No file system, no clock, no Node built-in and no network: the caller injects `readFile`, which
   returns exact bytes or text, and WebCrypto supplies the digests.
*/
import {validate, checkSchemaKeywords, dialectGap, SUPPORTED_KEYWORDS, DECLARED_EXTENSION_KEYWORDS} from './schema-subset.mjs';

export const INTEGRITY_PATH = 'contracts/integrity.json';
export const VENDOR_ROOT = 'contracts/zarc-interfaces';
export const COVERAGE_PATH = VENDOR_ROOT + '/coverage-manifest.json';
export const REGISTRY_PATH = VENDOR_ROOT + '/local-engineering/registry.json';
/* The one published record type that crosses the repository boundary: the recipient-side delivery
   file ZARC writes as recipients/<RECIPIENT>/delivery.json for the Studio preview exchange. */
export const DELIVERY_SCHEMA_PATH = 'interfaces/schemas/engineering-exchange/delivery.json';
const STATUSES = ['authoritative-schema-consumed', 'ad-hoc-pending', 'not-shared'];

export class ContractPackageError extends Error {}

const need = (condition, message) => { if (!condition) throw new ContractPackageError(message); };

async function digest(algorithm, bytes, crypto) {
  const buffer = await crypto.subtle.digest(algorithm, bytes);
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/* Git blob identity: SHA-1 over 'blob <length>\0' followed by the content. */
export async function gitBlob(bytes, crypto) {
  const head = new TextEncoder().encode('blob ' + bytes.length + '\0');
  const body = new Uint8Array(head.length + bytes.length);
  body.set(head); body.set(bytes, head.length);
  return digest('SHA-1', body, crypto);
}

const toBytes = (value) => (typeof value === 'string' ? new TextEncoder().encode(value) : value);

/* Load, pin-check and cross-check the vendored package. Throws rather than reporting, because a
   contract package whose integrity is unknown cannot be used to admit anything. */
export async function loadContractPackage({readFile, crypto = globalThis.crypto} = {}) {
  need(typeof readFile === 'function', 'loadContractPackage needs a readFile(path) provider');
  need(crypto && crypto.subtle, 'loadContractPackage needs a SHA-1 and SHA-256 digest provider');

  const integrity = JSON.parse(new TextDecoder().decode(toBytes(await readFile(INTEGRITY_PATH))));
  need(integrity.schema === 'zarc.studio-contract-integrity/1.0.0', 'unsupported contract integrity document');
  need(integrity.package === 'zarc.interfaces/schemas', 'integrity pin is not for the ZARC interface package');
  need(integrity.coverage_manifest === COVERAGE_PATH, 'integrity pin does not name the coverage manifest');

  const files = {};
  const digests = {};
  for (const [sourcePath, pin] of Object.entries(integrity.files)) {
    const vendored = pin.vendored_path;
    need(vendored.startsWith(VENDOR_ROOT + '/'), sourcePath + ': vendored path escapes ' + VENDOR_ROOT);
    const bytes = toBytes(await readFile(vendored));
    const sha256 = await digest('SHA-256', bytes, crypto);
    const blob = await gitBlob(bytes, crypto);
    need(sha256 === pin.sha256, sourcePath + ': vendored bytes do not match the pinned SHA-256 (' + vendored + ')');
    need(blob === pin.git_blob, sourcePath + ': vendored bytes do not match the pinned git blob (' + vendored + ')');
    need(bytes.length === pin.bytes, sourcePath + ': vendored length does not match the pin');
    files[vendored] = JSON.parse(new TextDecoder().decode(bytes));
    digests[sourcePath] = {vendored, sha256, git_blob: blob, bytes: bytes.length};
  }

  const coverage = files[COVERAGE_PATH];
  need(coverage.schema === 'zarc.interface-coverage-manifest/1.0.0', 'unsupported coverage manifest schema');
  need(coverage.package === 'zarc.interfaces/schemas', 'coverage manifest is not for the ZARC interface package');
  // The manifest cannot contain the digest of its own committed bytes.
  // Distinguish the published package revision from its non-manifest schema basis.
  const schemaBasis = integrity.schema_source_commit ?? integrity.source_commit;
  need(typeof integrity.source_commit === 'string' && /^[a-f0-9]{40}$/.test(integrity.source_commit),
    'invalid published package revision');
  need(typeof schemaBasis === 'string' && /^[a-f0-9]{40}$/.test(schemaBasis), 'invalid schema basis revision');
  need(coverage.package_commit === schemaBasis,
    'coverage manifest is recorded against ' + coverage.package_commit + ' but the schema pins are ' + schemaBasis);
  need(coverage.consumption_mechanism.vendor_directory === VENDOR_ROOT, 'coverage manifest names another vendor directory');
  need(coverage.consumption_mechanism.integrity_pin === INTEGRITY_PATH, 'coverage manifest names another integrity pin');
  need(coverage.consumption_mechanism.validator.indexOf('schema-subset.mjs') >= 0, 'coverage manifest names another validator');

  const listed = coverage.published_files.map((row) => row.path);
  need(new Set(listed).size === listed.length, 'coverage manifest lists a package path twice');
  need(JSON.stringify([...listed].sort()) === JSON.stringify(Object.keys(integrity.files).sort()),
    'the coverage manifest and the integrity pins enumerate different package files: ' +
    JSON.stringify([listed.filter((p) => !(p in integrity.files)), Object.keys(integrity.files).filter((p) => !listed.includes(p))]));

  const rows = {};
  for (const row of coverage.published_files) {
    need(STATUSES.includes(row.status), row.path + ': status ' + row.status + ' is not defined');
    const pinned = digests[row.path];
    if (row.git_blob !== null) {
      need(pinned.git_blob === row.git_blob, row.path + ': manifest blob pin does not match the vendored bytes');
      need(pinned.sha256 === row.sha256, row.path + ': manifest sha256 pin does not match the vendored bytes');
      need(pinned.bytes === row.bytes, row.path + ': manifest byte count does not match the vendored bytes');
    } else {
      need(row.kind === 'governance-manifest', row.path + ': a missing digest is only allowed on the manifest itself');
    }
    if (row.status === 'authoritative-schema-consumed') {
      need(Array.isArray(row.studio_consumers) && row.studio_consumers.length, row.path + ': claimed as consumed with no consumer');
      for (const consumer of row.studio_consumers) {
        need(consumer.startsWith('contracts/') || consumer.startsWith('tests/'),
          row.path + ': consumer ' + consumer + ' is outside the governed trees');
      }
    }
    if (row.kind === 'record-schema') {
      const schema = files[pinned.vendored];
      if (row.schema_id !== null) need(schema.$id === row.schema_id, row.path + ': $id disagrees with the manifest');
      else checkNoDollarId(row, schema, coverage);
      if (row.status === 'not-shared') need(row.studio_handles_record === false, row.path + ': status and handle flag disagree');
    }
    rows[row.path] = row;
  }

  /* The ad-hoc half of the manifest is the visible gap list: a shared record type without a published
     definition must name both sides and its defect, and the arithmetic has to add up. */
  const summary = coverage.shared_record_types;
  const entries = summary.entries;
  need(summary.total_identified === summary.ad_hoc_pending + summary.authoritative_schema_consumed,
    'shared record type totals do not add up');
  need(summary.ad_hoc_pending === entries.length, 'shared record type count disagrees with its entries');
  for (const entry of entries) {
    need(entry.status === 'ad-hoc-pending', entry.record_type + ': a shared record type is not marked ad-hoc-pending');
    need(entry.published_definition === null, entry.record_type + ': ad-hoc entry claims a published definition');
    need(entry.zarc_files.length && entry.studio_files.length, entry.record_type + ': ad-hoc entry names no consumer');
    need(coverage.defects.some((defect) => defect.id === entry.defect), entry.record_type + ': ad-hoc entry names no defect');
  }
  for (const entry of coverage.studio_only_record_types) {
    need(entry.status === 'not-shared', entry.record_type + ': studio-only record type is not marked not-shared');
  }

  /* The shared dialect is exactly as wide as this manifest declares. An extension keyword the platform
     validator refuses must be named by a declared extension and a recorded defect before this package
     accepts it; a declaration with no use behind it means the two repositories no longer describe the
     same dialect either. */
  const declared = [];
  const extensionIds = new Set();
  for (const entry of coverage.declared_extensions) {
    need(/^IFC-EXT-\d+$/.test(entry.id || ''), 'a declared extension has no valid identity');
    need(!extensionIds.has(entry.id), 'duplicate declared extension ' + entry.id);
    extensionIds.add(entry.id);
    need(Array.isArray(entry.keywords) && entry.keywords.length, entry.id + ': a declared extension names no keyword');
    need(typeof entry.reason === 'string' && entry.reason.length > 20, entry.id + ': a declared extension has no reason');
    declared.push(...entry.keywords);
  }
  for (const keyword of DECLARED_EXTENSION_KEYWORDS) {
    need(declared.includes(keyword),
      keyword + ' is accepted by the shared validator, so the extension must be declared for it');
  }
  for (const keyword of declared) {
    need(!SUPPORTED_KEYWORDS.includes(keyword), keyword + ': declared as an extension but already in the subset');
    need(DECLARED_EXTENSION_KEYWORDS.includes(keyword),
      keyword + ' must be declared as an extension but is not part of the shared validator dialect');
  }
  for (const row of Object.values(rows)) {
    if (row.kind !== 'record-schema') continue;
    const gap = dialectGap(files[digests[row.path].vendored]);
    if (gap.length) {
      // Both previously declared exclusive bounds are now implemented upstream.
      // Keep the explicit extension inventory for backward-compatible pins.
      need(row.platform_validator === 'declared-dialect-gap' || row.platform_validator === 'supported',
        row.path + ': uses ' + gap.join(', ') + ' but is recorded as ' + row.platform_validator);
      need(gap.every((keyword) => declared.includes(keyword)),
        row.path + ': uses extension keywords no declared extension covers: ' + gap.join(', '));
      need(coverage.defects.some((defect) => defect.record_type === row.record_type &&
        gap.some((keyword) => defect.description.includes(keyword))),
        row.path + ': a dialect gap has no recorded defect');
    } else {
      need(row.platform_validator === 'supported',
        row.path + ': recorded as a dialect gap but uses only subset keywords');
    }
  }

  const consumedRecordTypes = Object.values(rows)
    .filter((row) => row.kind === 'record-schema' && row.status === 'authoritative-schema-consumed')
    .map((row) => row.record_type);
  need(consumedRecordTypes.length === summary.authoritative_schema_consumed,
    'the manifest claims ' + summary.authoritative_schema_consumed + ' consumed record types but ' +
    consumedRecordTypes.length + ' are recorded');
  const claims = coverage.coverage_claim;
  if (Object.hasOwn(claims, 'published_schemas_confirmed_in_studio_product')) {
    const consumed = Object.values(rows).filter(r => r.kind === 'record-schema' && r.status === 'authoritative-schema-consumed');
    need(consumed.every(r => ['test-only', 'product'].includes(r.studio_execution_scope)), 'invalid Studio execution scope');
    const product = consumed.filter(r => r.studio_execution_scope === 'product');
    const tested = consumed.filter(r => r.studio_consumers.some(c => c.startsWith('tests/')));
    need(claims.published_schemas_consumed_by_studio === consumed.length &&
      claims.published_schemas_confirmed_in_studio_product === product.length &&
      claims.published_schemas_checked_by_studio_tests === tested.length, 'Studio coverage counts disagree with execution scopes');
    for (const r of product) {
      const e = r.studio_product_evidence, p = r.studio_product_entrypoint;
      need(r.record_type === 'synthetic.one-to-many-delivery' &&
        p?.scope === 'SYNTHETIC STRUCTURAL PREVIEW ONLY' && p.acceptance === 'NOT RUN' &&
        p.command === 'node cli/main.mjs delivery preview FILE FILE_SHA256 SOURCE_SHA256' &&
        JSON.stringify(p.source_files) === JSON.stringify(['cli/main.mjs','cli/delivery-preview.mjs']),
        'unrecognized product consumption scope');
      need(e && /^[a-f0-9]{40}$/.test(e.studio_head) && /^[a-f0-9]{40}$/.test(e.zarc_source) &&
        Number.isSafeInteger(e.workflow_run) && e.workflow_run > 0 &&
        Number.isSafeInteger(e.artifact_id) && e.artifact_id > 0 && e.recipients === 3 &&
        e.structural_validation === 'PASS' && e.semantic_verification === 'NOT RUN' && e.acceptance === 'NOT RUN',
        'missing or inconsistent scoped product evidence');
    }
  }

  const registry = files[REGISTRY_PATH];
  need(registry.schema === 'zarc.schema-registry/1.0.0', 'unsupported schema registry');
  for (const [name, entry] of Object.entries(registry.schemas)) {
    const path = 'interfaces/schemas/local-engineering/' + entry.file;
    need(path in digests, 'registry names ' + entry.file + ', which is not vendored and pinned');
    need(rows[path].in_schema_registry === true, path + ': the registry lists it but the manifest says otherwise');
    need(files[digests[path].vendored].$id === 'zarc.' + name + '/' + entry.current,
      entry.file + ': $id disagrees with the registry name and current version');
  }
  for (const [path, row] of Object.entries(rows)) {
    if (row.kind !== 'record-schema') continue;
    const key = path.match(/local-engineering\/(.+)\.schema\.json$/);
    const registered = Boolean(key) && key[1] in registry.schemas;
    need(row.in_schema_registry === registered, path + ': registry membership disagrees with registry.json');
  }

  return {
    integrity, coverage, registry, files, rows, digests,
    /* Published contract content, addressed by the path it has in the ZARC repository. */
    published: Object.fromEntries(Object.entries(digests).map(([source, pin]) => [source, files[pin.vendored]])),
    consumedRecordTypes,
    /* Resolve a schema identifier through the published registry, with the same refusals as the
       platform SchemaRegistry: unknown name, unsupported major, non-current minor, identity mismatch. */
    resolve(schemaId) {
      need(typeof schemaId === 'string' && schemaId.includes('/'), 'invalid schema identifier: ' + schemaId);
      const [name, version] = [schemaId.slice(0, schemaId.lastIndexOf('/')), schemaId.slice(schemaId.lastIndexOf('/') + 1)];
      const key = name.startsWith('zarc.') ? name.slice(5) : name;
      const entry = registry.schemas[key];
      need(entry, 'unknown schema: ' + schemaId);
      const major = Number.parseInt(version.split('.')[0], 10);
      need(Number.isInteger(major), 'invalid schema version: ' + schemaId);
      need(entry.supported_major.includes(major),
        schemaId + ' has unsupported major version ' + major + '; supported: ' + entry.supported_major.join(', '));
      need(version === entry.current, schemaId + ' is not the supported version zarc.' + key + '/' + entry.current);
      const path = 'interfaces/schemas/local-engineering/' + entry.file;
      const schema = files[digests[path].vendored];
      need(schema.$id === schemaId, path + ' declares $id ' + schema.$id + ', expected ' + schemaId);
      checkSchemaKeywords(schema);
      return {name: key, schemaId, version, path, schema, status: rows[path].status};
    },
    /* Validate a record of a published record type against the authoritative definition. */
    validateRecord(schemaId, value) {
      return validate(value, this.resolve(schemaId).schema);
    },
    validatePackageFile(sourcePath, value) {
      const row = rows[sourcePath];
      need(row, sourcePath + ' is not in the coverage manifest');
      need(row.kind === 'record-schema', sourcePath + ' is not a record schema');
      return validate(value, files[digests[sourcePath].vendored]);
    },
  };
}

function checkNoDollarId(row, schema, coverage) {
  need(!('$id' in schema), row.path + ': the manifest records no $id but the schema declares one');
  need(coverage.defects.some((defect) => defect.record_type === row.record_type &&
    /registry|\$id/.test(defect.description)), row.path + ': a schema without $id has no recorded defect');
}

/* Admit a recipient-side delivery record against the published contract. Returns the record when the
   authoritative definition accepts it and throws with every reported violation otherwise. This is the
   Studio-side counterpart of the ZARC recipient verifier, and it reads the shape from the schema
   instead of restating it. */
export function admitDeliveryRecord(package_, record) {
  const errors = package_.validatePackageFile(DELIVERY_SCHEMA_PATH, record);
  need(errors.length === 0, 'delivery record refused by the published contract: ' + errors.join('; '));
  return record;
}

export {validate, checkSchemaKeywords, dialectGap, SUPPORTED_KEYWORDS, DECLARED_EXTENSION_KEYWORDS};
