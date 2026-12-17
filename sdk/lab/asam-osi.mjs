/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Owner decision 3 (docs/governance/owner-decisions-2026-12-17.md): SIM-030 is
   unblocked at DRAFT level. This module implements a draft-level virtual ASAM
   OSI-style surface against the publicly documented OSI structure (dataset
   containers -> datasets -> data DIDs -> typed data), projected from the
   Studio signal-catalog data model. It is NOT an ASAM OSI implementation:
   no licensed tooling, no schema-version pin, no conformance, certification
   or licence claim, and no real OSI provider transport exists. Every record
   is labelled accordingly. Bounded and fail-closed throughout. */

export const OSI_SCHEMA = 'zarc-studio.virtual-osi-workspace/1';
export const OSI_STORE_SCHEMA = 'zarc-studio.virtual-osi-dataset-store/1';
export const OSI_LIMITS = Object.freeze({
  containers: 4, datasetsPerContainer: 8, didsPerDataset: 256,
  writes: 4096, maxTextLength: 1024,
});

const check = (ok, message) => { if (!ok) throw new TypeError('Virtual OSI surface: ' + message); };
const copy = value => JSON.parse(JSON.stringify(value));
const ident = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._-]{0,95}$/.test(value);
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);

// OSI-style data type names over the Studio catalog's four admitted types.
const DATA_TYPES = Object.freeze({ number: 'Float64', integer: 'Int64', boolean: 'Bool', string: 'Utf8String' });
const TYPE_MEMBERS = Object.freeze({
  Float64: value => typeof value === 'number' && Number.isFinite(value),
  Int64: value => Number.isSafeInteger(value),
  Bool: value => typeof value === 'boolean',
  Utf8String: value => text(value, OSI_LIMITS.maxTextLength),
});

/* Project the admitted signal-catalog workspace/data model into a synthetic
   OSI-like structure: one container, one dataset, one DID per signal. The
   projection preserves the declared type, unit and range; nothing else is
   invented. Input definitions must already satisfy the catalog contract of
   lab/measurement.mjs (checked field by field here). */
export function projectOsiWorkspace({ definitions, containerId = 'studio.workspace' } = {}) {
  check(Array.isArray(definitions) && definitions.length > 0 && definitions.length <= 256, 'Invalid signal definition inventory');
  check(ident(containerId), 'Invalid container id');
  const dids = definitions.map((definition, index) => {
    check(definition && typeof definition === 'object' && !Array.isArray(definition), 'Invalid signal definition');
    check(text(definition.namespace, 96) && text(definition.localId, 96) && text(definition.unit, 100), 'Invalid signal identity or unit');
    check(['number', 'integer', 'boolean', 'string'].includes(definition.type), 'Unsupported signal type');
    const datatype = DATA_TYPES[definition.type];
    return {
      id: `DID_${String(index).padStart(4, '0')}_${definition.localId.replace(/[^A-Za-z0-9_-]/g, '_')}`,
      name: definition.localId,
      datatype,
      unit: definition.unit,
      min: definition.min ?? null,
      max: definition.max ?? null,
      description: `${definition.namespace}.${definition.localId}`,
      value: null,
    };
  });
  check(new Set(dids.map(did => did.id)).size === dids.length, 'Duplicate projected DID');
  const document = {
    schema: OSI_SCHEMA,
    basis: 'SYNTHETIC_VIRTUAL_OSI_STRUCTURE',
    conformance: 'NONE — draft-level virtual surface per owner decision 3; no ASAM OSI licence, schema pin or conformance claim',
    containerId,
    containers: [{
      id: containerId,
      name: 'Studio workspace projection',
      datasets: [{ id: `${containerId}.signals`, name: 'Signal catalog dataset', dids }],
    }],
    limitations: [
      'Draft-level projection of the Studio signal-catalog model into an OSI-like container/dataset/DID shape documented from the public specification structure.',
      'No ASAM OSI provider transport, schema version pin, or conformance claim exists.',
      'Values start null; writes are virtual in-memory observations, never simulation-environment state exchange.',
    ],
  };
  return copy(document);
}

/* In-memory bounded read/write store over a projected OSI-like document.
   Reads and writes are refused (fail-closed, stated reasons) for unknown
   DIDs, type mismatches, declared-range violations and budget exhaustion. */
export function createOsiDatasetStore(document) {
  check(document && document.schema === OSI_SCHEMA && Array.isArray(document.containers) && document.containers.length <= OSI_LIMITS.containers, 'Invalid OSI projection');
  const dids = new Map();
  for (const container of document.containers) {
    check(ident(container.id) && Array.isArray(container.datasets) && container.datasets.length <= OSI_LIMITS.datasetsPerContainer, 'Invalid container or dataset inventory');
    for (const dataset of container.datasets) {
      check(ident(dataset.id) && Array.isArray(dataset.dids) && dataset.dids.length <= OSI_LIMITS.didsPerDataset, 'Invalid dataset');
      for (const did of dataset.dids) {
        check(ident(did.id) && Object.hasOwn(TYPE_MEMBERS, did.datatype) && !dids.has(did.id), 'Invalid or duplicate DID');
        dids.set(did.id, { did: copy(did), value: null });
      }
    }
  }
  let writes = 0;
  const state = () => copy({
    containers: document.containers.map(container => ({
      ...container,
      datasets: container.datasets.map(dataset => ({ ...dataset, dids: dataset.dids.map(did => ({ ...did, value: dids.get(did.id).value })) })),
    })),
    writes,
  });
  return Object.freeze({
    schema: OSI_STORE_SCHEMA,
    /* Bounded read of one DID's current virtual value. */
    read(didId) {
      check(ident(didId), 'Invalid DID identifier');
      const entry = dids.get(didId);
      check(entry, 'Unknown DID: ' + didId);
      return copy({ schema: 'zarc-studio.virtual-osi-read/1', did: copy(entry.did), value: entry.value, basis: 'SYNTHETIC_VIRTUAL_VALUE' });
    },
    /* Bounded write against the declared type and range; refuses over budget. */
    write(didId, value) {
      check(ident(didId), 'Invalid DID identifier');
      const entry = dids.get(didId);
      check(entry, 'Unknown DID: ' + didId);
      check(writes < OSI_LIMITS.writes, 'Virtual OSI write budget exhausted');
      check(TYPE_MEMBERS[entry.did.datatype](value), `Value does not match declared datatype ${entry.did.datatype} or text bound`);
      if (entry.did.min !== null) check(value >= entry.did.min, 'Value below the declared minimum');
      if (entry.did.max !== null) check(value <= entry.did.max, 'Value above the declared maximum');
      entry.value = value;
      writes += 1;
      return copy({ did: didId, value, writes });
    },
    state,
    describe() {
      return copy({ schema: OSI_STORE_SCHEMA, didCount: dids.size, writes, conformance: 'NONE', basis: 'SYNTHETIC_VIRTUAL_STRUCTURE', acceptance: 'NOT RUN' });
    },
  });
}

/* Honest applicability record for the standards-applicability register. */
export function describeAsamOsiSurface() {
  return copy({
    schema: 'zarc-studio.asam-osi-applicability/1',
    register: 'STD-028',
    draftLevel: true,
    conformance: 'NONE — no ASAM OSI conformance, certification or licence claim is made',
    implementation: ['lab/asam-osi.mjs'],
    structure: 'Dataset containers, datasets, data DIDs and typed data projected from the Studio signal-catalog model, documented from the public OSI specification structure only.',
    limitations: [
      'No ASAM licence, schema-version pin, provider transport or independent provider fixtures exist.',
      'The virtual surface admits bounded container/dataset/DID read and write only.',
      'Formal conformance and independent certification remain NOT_ASSESSED.',
    ],
    acceptance: 'NOT RUN',
  });
}