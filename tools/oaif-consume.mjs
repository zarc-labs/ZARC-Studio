/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Print the read-only Studio consumption report resolved against the pinned OAIF
// 2.0.0 candidate. Usage: node tools/oaif-consume.mjs
//
// Resolution order, and why it is this order:
//
//  1. The candidate pin document `docs/oaif-2.0.0-candidate-pin.json`, read as
//     DATA at a path. It is referenced by path and never imported, so this tool
//     does not depend on the candidate engine modules existing. That document
//     ships with zarc-labs/ZARC-Studio pull request 813
//     (feat/oaif-200-candidate-consumer), which is UNMERGED, so on pre-main it is
//     absent. Absence is reported as the named state UNRESOLVED_PIN_ABSENT with a
//     reason naming that dependency; it is never an import error, never a crash
//     and never a silent pass.
//  2. Per-file SHA-256 and byte-count verification of the vendored candidate set
//     over the bytes actually on disk, measured with `node:crypto`. A missing
//     file, an unreadable file, a moved byte count and a changed digest are four
//     separate rows, and an empty or unaccounted-for set is a failure rather than
//     a pass.
//  3. The sibling OAIF checkout (OAIF_STUDIO_ROOT, then ../../OAIF, then verified
//     ancestor discovery — tools/oaif-consumer-source.mjs). It is demoted to a
//     CACHE: its bytes reach the consumer only through a reader gated by
//     `requirePinned`, so a checkout at any revision it cannot certify by digest
//     yields the `unresolved` artifact status and never `consumed`.
//
// The report is a review input, not an acceptance record: OAIF contracts are
// DRAFT, contract approval is PENDING, and acceptance, semantic equivalence and
// physical qualification are all reported as NOT RUN. Consumer cutover at the
// candidate is NOT_AUTHORIZED, so nothing printed here admits, qualifies or
// certifies anything.
//
// Exit status stays 0 on every resolution outcome, because an absent pin or an
// absent sibling checkout is a declared unresolved state and not a defect in this
// repository. The state itself is the signal, and it is in the JSON.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANDIDATE_PIN_DOCUMENT, createOaifConsumer } from '../studio/oaif-consumer.mjs';
import { createSiblingReader, inspectOaifRoot } from './oaif-consumer-source.mjs';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PIN_DEPENDENCY = 'zarc-labs/ZARC-Studio pull request 813 (branch feat/oaif-200-candidate-consumer)';
const VERIFICATION_STATES = Object.freeze({
 VERIFIED: 'VERIFIED',
 NOT_VERIFIED_NO_PIN: 'NOT_VERIFIED_NO_PIN',
 UNREADABLE_PIN: 'UNREADABLE_PIN',
 INVALID_PIN: 'INVALID_PIN',
});

const extra = process.argv.slice(2);
// Explicit normative commands never call the legacy candidate resolver.
// The no-argument report retains its historical, read-only meaning.


/** Read the candidate pin by path as data. Every failure names itself. */
async function loadCandidatePin() {
 const absolute = resolve(REPOSITORY_ROOT, CANDIDATE_PIN_DOCUMENT);
 let text;
 try {
  text = await readFile(absolute, 'utf8');
 } catch (error) {
  const code = error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
  if (code === 'ENOENT') {
   return { pin: null, state: 'UNRESOLVED_PIN_ABSENT', reason: CANDIDATE_PIN_DOCUMENT + ' is absent from this checkout; it is produced by ' + PIN_DEPENDENCY + ', which is unmerged' };
  }
  return { pin: null, state: VERIFICATION_STATES.UNREADABLE_PIN, reason: CANDIDATE_PIN_DOCUMENT + ' could not be read (' + code + ')' };
 }
 try {
  return { pin: JSON.parse(text), state: 'LOADED', reason: null };
 } catch (error) {
  return { pin: null, state: VERIFICATION_STATES.INVALID_PIN, reason: CANDIDATE_PIN_DOCUMENT + ' is not JSON: ' + (error instanceof Error ? error.message : 'unknown error') };
 }
}

const sha256Hex = bytes => createHash('sha256').update(bytes).digest('hex');

/**
 * Recompute every recorded identity in the pin from the bytes on disk.
 * Per-file rows only: no aggregate digest, so one changed file names itself.
 */
async function verifyVendoredSet(pin) {
 const empty = { state: VERIFICATION_STATES.NOT_VERIFIED_NO_PIN, ok: false, commit: null, candidate_version: null, file_count: 0, matched: 0, accounted: false, counts: Object.freeze({}), unmatched_rows: Object.freeze([]) };
 if (!pin || !Array.isArray(pin.files)) return empty;
 const counts = { MATCHED: 0, DIGEST_MISMATCH: 0, BYTE_COUNT_MISMATCH: 0, MISSING: 0, UNREADABLE: 0 };
 const unmatched = [];
 let fileCount = 0;
 for (const entry of pin.files) {
  fileCount += 1;
  if (!entry || typeof entry.path !== 'string' || entry.path.length === 0) {
   counts.UNREADABLE += 1;
   unmatched.push({ path: typeof entry?.path === 'string' ? entry.path : null, status: 'UNREADABLE', reason: 'the pin row carries no path' });
   continue;
  }
  let bytes;
  try {
   bytes = await readFile(resolve(REPOSITORY_ROOT, entry.path));
  } catch (error) {
   const status = error && error.code === 'ENOENT' ? 'MISSING' : 'UNREADABLE';
   counts[status] += 1;
   unmatched.push({ path: entry.path, status, reason: status === 'MISSING' ? 'the vendored file is absent' : 'the vendored file could not be read' });
   continue;
  }
  const actual = sha256Hex(bytes);
  const status = bytes.byteLength === entry.bytes
   ? (actual === entry.sha256 ? 'MATCHED' : 'DIGEST_MISMATCH')
   : 'BYTE_COUNT_MISMATCH';
  counts[status] += 1;
  if (status !== 'MATCHED') {
   unmatched.push({ path: entry.path, status, expected_bytes: entry.bytes, actual_bytes: bytes.byteLength, expected_sha256: entry.sha256, actual_sha256: actual });
  }
 }
 const accounted = Object.values(counts).reduce((total, value) => total + value, 0) === fileCount;
 return {
  state: VERIFICATION_STATES.VERIFIED,
  ok: fileCount > 0 && accounted && counts.MATCHED === fileCount,
  commit: typeof pin.commit === 'string' ? pin.commit : null,
  candidate_version: typeof pin.candidate_version === 'string' ? pin.candidate_version : null,
  file_count: fileCount, matched: counts.MATCHED, accounted,
  counts: Object.freeze(counts), unmatched_rows: Object.freeze(unmatched),
 };
}

if (extra.length !== 0) {
 const {runOaif4Command}=await import('./oaif4-consume.mjs');
 process.exitCode=await runOaif4Command(extra);
} else {
const pinDocument = await loadCandidatePin();
const vendored = await verifyVendoredSet(pinDocument.pin);
const root = await inspectOaifRoot();
const consumer = createOaifConsumer({
 // The sibling checkout is a cache, not an authority: every byte it supplies is
 // gated by a pin row, and anything it cannot certify is reported unresolved.
 read: root.available ? createSiblingReader(root.root) : async () => ({ status: 'unavailable', reason: root.reason }),
 pin: pinDocument.pin,
 requirePinned: true,
});
const report = await consumer.consume();

console.log(JSON.stringify({
 source: root,
 candidate_pin: {
  document: CANDIDATE_PIN_DOCUMENT,
  state: pinDocument.state,
  reason: pinDocument.reason,
  dependency: PIN_DEPENDENCY,
 },
 vendored_verification: {
  state: vendored.state, ok: vendored.ok, commit: vendored.commit,
  candidate_version: vendored.candidate_version, file_count: vendored.file_count,
  matched: vendored.matched, accounted: vendored.accounted, counts: vendored.counts,
  unmatched_rows: vendored.unmatched_rows,
 },
 cache: {
  role: 'CACHE_ONLY', digest_gated: true,
  available: root.available === true, root: root.available ? root.root : null,
  revision: root.revision ?? null, source: root.source ?? null, reason: root.reason ?? null,
 },
 report,
}, null, 1));
}
