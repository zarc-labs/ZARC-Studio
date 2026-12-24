/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Studio-side consumer pin for the OAIF 2.0.0 review candidate and the
// resolution rules that verify pinned artifacts through it.
//
// Authority model: ZARC (zarc-labs/ZARC) holds the single governance pin at
// docs/governance/oaif-2-0-0-candidate-pin.json. Studio's consumer pin is a
// DERIVED record: it points at that authority document and restates the
// pinned revision as an immutable identifier. It is never a second
// independent authority, and its status is derived from the authority record
// instead of being hand-asserted. Absent, malformed or mismatched content
// resolves to explicit UNRESOLVED / MISMATCH states; this module never
// degrades silently, and nothing in it authorizes consumer cutover.

import {OAIF_UPSTREAM_REPOSITORY, PINNED_OAIF_REVISION as OAIF_PINNED_REVISION} from './oaif-revision.mjs';
import {
  InvalidContract, parseStrictJson, canonicalBytes, sha256HexOfBytes, OAIF2_LIMITS,
} from './oaif2-canonical.mjs';
import { parseYamlSubset } from './oaif2-yaml-subset.mjs';

export const CONSUMER_PIN_SCHEMA = 'zarc-studio.oaif-consumer-pin/1';
export const AUTHORITY_PIN_SCHEMA = 'zarc.oaif-candidate-pin/1';
export const AUTHORITY_REPOSITORY = 'zarc-labs/ZARC';
export const AUTHORITY_PIN_PATH = 'docs/governance/oaif-2-0-0-candidate-pin.json';
export const CONTRACT_FORMAT = 'oaif/2.0.0';
// The pinned upstream revision. A commit object id is content-addressed and
// immutable; this is the identifier every resolved artifact is verified
// against. Branch names and tree URLs are deliberately not used: the 2.0.0
// clean sheet retired the previous candidate tree, so only a revision id
// stays meaningful across the retirement.
export const PINNED_OAIF_REVISION = OAIF_PINNED_REVISION;
export const UPSTREAM_REPOSITORY = OAIF_UPSTREAM_REPOSITORY;
// Any status that this consumer pin is allowed to DERIVE from the authority
// record. "authorized" is not expressible here by construction.
export const NOT_AUTHORIZED_STATUSES = Object.freeze([
  'CANDIDATE_NOT_AUTHORIZED',
]);
export const ARTIFACT_STATE = Object.freeze({
  MATCH: 'MATCH',
  MISMATCH: 'MISMATCH',
  UNRESOLVED: 'UNRESOLVED',
});

function fail(where, message) {
  throw new InvalidContract(where, message);
}

// Reads and verifies a Studio consumer-pin document. The caller injects the
// text (this layer performs no I/O). Refuses hand-asserted authority: the
// status must be derived=true in the document, the authority must be the
// ZARC pin, and the revision must be the pinned candidate.
export function parseConsumerPin(text) {
  const pin = parseStrictJson(text);
  if (pin === null || typeof pin !== 'object' || Array.isArray(pin)) {
    fail('pin', 'the consumer pin must be a JSON object');
  }
  if (pin.schema !== CONSUMER_PIN_SCHEMA) fail('pin.schema', `expected '${CONSUMER_PIN_SCHEMA}'`);
  if (pin.authority?.pin_repository !== AUTHORITY_REPOSITORY) {
    fail('pin.authority.pin_repository', `expected '${AUTHORITY_REPOSITORY}'`);
  }
  if (pin.authority?.pin_path !== AUTHORITY_PIN_PATH) fail('pin.authority.pin_path', `expected '${AUTHORITY_PIN_PATH}'`);
  if (!/^[0-9a-f]{40}$/.test(String(pin.referenced_revision ?? ''))) {
    fail('pin.referenced_revision', 'expected a 40-hex commit object id');
  }
  if (pin.referenced_revision !== PINNED_OAIF_REVISION) {
    fail('pin.referenced_revision', `expected the pinned candidate '${PINNED_OAIF_REVISION}'`);
  }
  if (pin.upstream_repository !== UPSTREAM_REPOSITORY) {
    fail('pin.upstream_repository', `expected '${UPSTREAM_REPOSITORY}'`);
  }
  if (pin.contract_format !== CONTRACT_FORMAT) fail('pin.contract_format', `expected '${CONTRACT_FORMAT}'`);
  if (pin.status?.derived !== true) fail('pin.status.derived', 'status must be derived from the authority record, never hand-asserted');
  if (!NOT_AUTHORIZED_STATUSES.includes(pin.status?.value)) {
    fail('pin.status.value', `only not-authorized candidate statuses are derivable, got '${pin.status?.value}'`);
  }
  if (pin.consumer_cutover !== 'NOT_AUTHORIZED') {
    fail('pin.consumer_cutover', "must read 'NOT_AUTHORIZED' while the authority gate says so");
  }
  if (pin.normative_admission !== false) fail('pin.normative_admission', 'must be false while admission is NOT_APPROVED');
  return pin;
}

// Parses the ZARC-side authority record (the single pin) and derives exactly
// the status facts Studio may mirror. Refuses any record shape that would
// silently make Studio's derived claims stale.
export function parseAuthorityRecord(text) {
  const record = parseStrictJson(text);
  if (record?.schema !== AUTHORITY_PIN_SCHEMA) fail('authority.schema', `expected '${AUTHORITY_PIN_SCHEMA}'`);
  if (record.upstream?.repository !== UPSTREAM_REPOSITORY) fail('authority.upstream.repository', `expected '${UPSTREAM_REPOSITORY}'`);
  if (!/^[0-9a-f]{40}$/.test(String(record.upstream?.revision ?? ''))) {
    fail('authority.upstream.revision', 'expected a 40-hex commit object id');
  }
  if (record.contract_format !== CONTRACT_FORMAT) fail('authority.contract_format', `expected '${CONTRACT_FORMAT}'`);
  if (!NOT_AUTHORIZED_STATUSES.includes(record.status)) {
    fail('authority.status', `unexpected candidate status '${record.status}'`);
  }
  const cutover = record.authorization?.gates?.consumer_cutover;
  if (cutover !== 'NOT_AUTHORIZED') fail('authority.consumer_cutover', `expected NOT_AUTHORIZED, got '${cutover}'`);
  if (!Array.isArray(record.artifacts) || record.artifacts.length === 0) fail('authority.artifacts', 'missing artifact table');
  if (record.artifacts.length > OAIF2_LIMITS.maxNodes) fail('authority.artifacts', 'artifact table exceeds the node bound');
  const artifacts = new Map();
  for (const entry of record.artifacts) {
    if (typeof entry.path !== 'string' || entry.path === '' || entry.path.startsWith('/') || entry.path.includes('\\')
      || entry.path.split('/').some(part => part === '' || part === '.' || part === '..')) {
      fail('authority.artifacts', `unsafe artifact path '${entry.path}'`);
    }
    if (!/^[0-9a-f]{64}$/.test(String(entry.sha256 ?? ''))) fail('authority.artifacts', `bad sha256 for '${entry.path}'`);
    if (!Number.isSafeInteger(entry.size) || entry.size < 0) fail('authority.artifacts', `bad size for '${entry.path}'`);
    if (artifacts.has(entry.path)) fail('authority.artifacts', `duplicate artifact path '${entry.path}'`);
    artifacts.set(entry.path, entry);
  }
  const digests = new Map();
  for (const [path, digest] of Object.entries(record.contract_digests ?? {})) {
    if (!artifacts.has(path)) fail('authority.contract_digests', `digest for unpinned path '${path}'`);
    if (!/^[0-9a-f]{64}$/.test(String(digest))) fail('authority.contract_digests', `bad digest for '${path}'`);
    digests.set(path, digest);
  }
  return { record, revision: record.upstream.revision, artifacts, digests };
}

// The derived Studio status view. Pure projection: it copies the authority's
// dispositions verbatim and cannot widen them.
export function deriveStatus(authority) {
  return Object.freeze({
    value: authority.record.status,
    derived: true,
    from: `${AUTHORITY_REPOSITORY}/${AUTHORITY_PIN_PATH}`,
    normative_admission: authority.record.authorization?.gates?.normative_admission ?? null,
    consumer_cutover: authority.record.authorization?.gates?.consumer_cutover ?? null,
    release_eligibility: authority.record.baseline_verify?.release_eligibility ?? null,
  });
}

// Verifies pinned artifacts against bytes supplied by an injected reader.
// read(path) must return a Uint8Array, a string, or null when the artifact is
// not present. Absent content is UNRESOLVED, never silently OK; differing
// content is MISMATCH. The 13 semantic digests are recomputed through the
// independent YAML/JSON canonicalization path, so a mismatch in either the
// file hash or the semantic digest is named explicitly.
export async function resolveArtifacts(authority, read) {
  const results = [];
  for (const [path, entry] of [...authority.artifacts].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    let bytes = null;
    try {
      bytes = await read(path);
      if (typeof bytes === 'string') bytes = new TextEncoder().encode(bytes);
    } catch {
      bytes = null;
    }
    if (!(bytes instanceof Uint8Array)) {
      results.push({ path, state: ARTIFACT_STATE.UNRESOLVED, reason: 'pinned content not present for the artifact path' });
      continue;
    }
    const digest = await sha256HexOfBytes(bytes);
    const row = { path, state: digest === entry.sha256 ? ARTIFACT_STATE.MATCH : ARTIFACT_STATE.MISMATCH };
    if (row.state === ARTIFACT_STATE.MISMATCH) {
      row.reason = `sha256 ${digest} does not match the authority ${entry.sha256}`;
    } else if (bytes.length !== entry.size) {
      row.state = ARTIFACT_STATE.MISMATCH;
      row.reason = `byte length ${bytes.length} does not match the authority size ${entry.size}`;
    }
    if (authority.digests.has(path)) {
      if (row.state !== ARTIFACT_STATE.MATCH) {
        row.semantic_state = ARTIFACT_STATE.UNRESOLVED;
        row.semantic_reason = 'file content does not match the authority; the semantic digest was not recomputed';
      } else {
        try {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          const document = path.endsWith('.yaml') || path.endsWith('.yml')
            ? parseYamlSubset(text, { allowNonObjectRoot: true })
            : parseStrictJson(text);
          const semantic = await sha256HexOfBytes(canonicalBytes(document));
          row.semantic_state = semantic === authority.digests.get(path) ? ARTIFACT_STATE.MATCH : ARTIFACT_STATE.MISMATCH;
          if (row.semantic_state === ARTIFACT_STATE.MISMATCH) {
            row.semantic_reason = `semantic digest ${semantic} does not match the authority ${authority.digests.get(path)}`;
          }
        } catch (error) {
          row.semantic_state = ARTIFACT_STATE.UNRESOLVED;
          row.semantic_reason = error instanceof Error ? error.message : 'canonicalization refused the document';
        }
      }
    }
    results.push(row);
  }
  const unresolved = results.filter(row => row.state === ARTIFACT_STATE.UNRESOLVED).length;
  const mismatched = results.filter(row => row.state === ARTIFACT_STATE.MISMATCH).length;
  return {
    revision: authority.revision,
    state: mismatched > 0 ? ARTIFACT_STATE.MISMATCH : unresolved > 0 ? ARTIFACT_STATE.UNRESOLVED : ARTIFACT_STATE.MATCH,
    artifacts: results,
    totals: {
      artifacts: results.length,
      matched: results.length - unresolved - mismatched,
      unresolved,
      mismatched,
      semantic_expected: authority.digests.size,
      semantic_matched: results.filter(row => row.semantic_state === ARTIFACT_STATE.MATCH).length,
      semantic_mismatched: results.filter(row => row.semantic_state === ARTIFACT_STATE.MISMATCH).length,
      semantic_unresolved: results.filter(row => row.semantic_state === ARTIFACT_STATE.UNRESOLVED).length,
    },
  };
}
