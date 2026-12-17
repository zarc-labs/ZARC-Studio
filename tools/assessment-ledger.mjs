/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// QA-034 — Record assessment results without alteration (owner decision
// 2026-12-17, decision 5: results recorded without alteration, including
// negative results).
//
// An immutable append-only log: entries are digest-chained (each entry commits
// to the digest of its predecessor), the API exposes append and verify only —
// there is no alteration or deletion path — and loading a log revalidates the
// whole chain, so any tampering with a stored entry is refused.
//
// Results recorded here come from the INTERNAL assessment framework
// (tools/internal-assessment.mjs). Entries claiming an EXTERNAL or INDEPENDENT
// classification are refused: per decision 5 such results must never be
// presented, and this log never mints that presentation.
//
// Usage:
//   node tools/assessment-ledger.mjs append <file.json> <entry.json>
//   node tools/assessment-ledger.mjs verify <file.json>
import {existsSync,readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const LEDGER_SCHEMA = 'zarc-studio.assessment-record-ledger/1';
const MAX_FILE = 4_000_000;
const MAX_ENTRIES = 1024;

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= 64 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

// Explicit stable field order; the digest covers exactly these bytes.
export function entryDigest(entry) {
  return createHash('sha256').update(JSON.stringify({
    sequence: entry.sequence,
    prevDigest: entry.prevDigest,
    recordId: entry.recordId,
    kind: entry.kind,
    verdict: entry.verdict,
    result: entry.result,
    recordedAt: entry.recordedAt,
    recordedBy: entry.recordedBy,
    classification: entry.classification
  }), 'utf8').digest('hex');
}

// The payload fields an entry must carry, checked independently of the chain
// bookkeeping fields (sequence, prevDigest, entryDigest).
export function payloadProblem(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'an entry must be an object';
  if (!id(input.recordId)) return 'recordId must be a bounded identifier';
  if (typeof input.kind !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(input.kind)) return 'kind must be a lower-case kebab-case label';
  if (!['PASS', 'FAIL', 'INCONCLUSIVE'].includes(input.verdict)) return 'verdict must be PASS, FAIL or INCONCLUSIVE';
  if (typeof input.result !== 'string' || !input.result.trim() || input.result.length > 4096) return 'result must be a non-empty statement of at most 4096 characters';
  if (!iso(input.recordedAt)) return 'recordedAt must be a UTC ISO timestamp';
  if (!id(input.recordedBy)) return 'recordedBy must be a bounded identifier';
  // Decision 5: recorded results are INTERNAL. An external or independent claim
  // is refused here so the log can never present one.
  if (input.classification !== 'INTERNAL') return "classification must be 'INTERNAL'; external or independent results are not admitted by this log";
  return null;
}

export function validateEntryInput(input) {
  if (!exact(input, ['recordId', 'kind', 'verdict', 'result', 'recordedAt', 'recordedBy', 'classification']))
    return 'an append input must carry exactly recordId, kind, verdict, result, recordedAt, recordedBy and classification';
  return payloadProblem(input);
}

export function createAssessmentLedger({ entries = [] } = {}) {
  if (!Array.isArray(entries)) fail('the ledger entries must be a list');
  const sealEntry = (input, previous) => {
    const problem = validateEntryInput(input);
    if (problem) throw Error('Ledger entry refused: ' + problem);
    const entry = {
      sequence: previous ? previous.sequence + 1 : 0,
      prevDigest: previous ? previous.entryDigest : null,
      recordId: input.recordId,
      kind: input.kind,
      verdict: input.verdict,
      result: input.result.trim(),
      recordedAt: input.recordedAt,
      recordedBy: input.recordedBy,
      classification: input.classification,
      entryDigest: null
    };
    entry.entryDigest = entryDigest(entry);
    return Object.freeze(entry);
  };
  // Entries supplied to the constructor are treated as already sealed: they are
  // deep-copied and frozen, and the chain is verified before anything is returned,
  // so a tampered store is refused here rather than resealed into a new digest.
  const chain = entries.map(entry => Object.freeze({ ...entry }));
  const verifyChain = list => {
    let previous = null;
    for (const [index, entry] of list.entries()) {
      if (!entry || typeof entry !== 'object') return { ok: false, code: 'INVALID_ENTRY', reason: `entry ${index} is not an object` };
      if (entry.sequence !== index) return { ok: false, code: 'SEQUENCE_BREAK', reason: `entry ${index} carries sequence ${entry.sequence}` };
      if (entry.prevDigest !== (previous?.entryDigest ?? null)) return { ok: false, code: 'CHAIN_BREAK', reason: `entry ${index} does not commit to its predecessor digest` };
      if (entryDigest(entry) !== entry.entryDigest) return { ok: false, code: 'DIGEST_MISMATCH', reason: `entry ${index} does not reproduce its recorded digest` };
      const problem = payloadProblem(entry);
      if (problem) return { ok: false, code: 'INVALID_ENTRY', reason: `entry ${index}: ${problem}` };
      previous = entry;
    }
    return { ok: true, entries: list.length, lastDigest: previous?.entryDigest ?? null };
  };
  const initial = verifyChain(chain);
  if (!initial.ok) throw Error(`Ledger refused on load: ${initial.code}: ${initial.reason}`);
  return Object.freeze({
    schema: LEDGER_SCHEMA,
    // Append-only: there is deliberately no mutate, replace or delete surface.
    append(input) {
      if (chain.length >= MAX_ENTRIES) throw Error('the ledger entry limit is exhausted');
      const sealed = sealEntry(input, chain.at(-1) ?? null);
      chain.push(sealed);
      return sealed;
    },
    entries() {
      return chain.map(entry => ({ ...entry }));
    },
    verify() {
      return verifyChain(chain);
    },
    serialize() {
      return JSON.stringify({ schema: LEDGER_SCHEMA, entries: chain.map(entry => ({ ...entry })) }, null, 1) + '\n';
    }
  });
}

export function parseLedger(text) {
  let document;
  try { document = JSON.parse(text); } catch { throw Error('Ledger file is not valid JSON'); }
  if (!document || document.schema !== LEDGER_SCHEMA || !Array.isArray(document.entries))
    throw Error('Ledger file does not carry the assessment record ledger schema');
  // Load revalidates the full chain; a tampered store is refused, never loaded.
  const ledger = createAssessmentLedger({ entries: document.entries });
  const verified = ledger.verify();
  if (!verified.ok) throw Error(`Ledger refused on load: ${verified.code}: ${verified.reason}`);
  return ledger;
}

export function readLedgerFile(file) {
  require(typeof file === 'string' && path.isAbsolute(file), 'an explicit absolute ledger path is required');
  if (!existsSync(file)) throw Error('Ledger file does not exist');
  const { size } = statSync(file);
  if (size > MAX_FILE) throw Error('Ledger file exceeds the published bound');
  return parseLedger(readFileSync(file, 'utf8'));
}

function main(argv) {
  const [command, file, payload] = argv;
  require(typeof file === 'string' && path.isAbsolute(file), 'an explicit absolute ledger path is required');
  if (command === 'verify') {
    const ledger = readLedgerFile(file);
    const verified = ledger.verify();
    if (!verified.ok) throw Error(`${verified.code}: ${verified.reason}`);
    console.log(`ledger verified: ${verified.entries} entries, last digest ${verified.lastDigest}`);
    return;
  }
  if (command === 'append') {
    require(typeof payload === 'string', 'an entry JSON payload is required');
    const input = JSON.parse(payload);
    let ledger;
    try { ledger = readLedgerFile(file); } catch (error) {
      if (!/does not exist/.test(error.message)) throw error;
      ledger = createAssessmentLedger();
    }
    const entry = ledger.append(input);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, ledger.serialize());
    console.log(`appended ${entry.recordId} at sequence ${entry.sequence}, digest ${entry.entryDigest}`);
    return;
  }
  throw Error('Usage: node tools/assessment-ledger.mjs append <file.json> <entry.json> | verify <file.json>');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error('Ledger refused: ' + String(error.message).replace(/[\x00-\x1f\x7f]/g, '?')); process.exitCode = 1; }
}