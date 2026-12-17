/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const base = ['composition.c','composition','observed.json','zephyr-app/main.c','zephyr-app/prj.conf','zephyr-app/CMakeLists.txt'];
const target = ['target/zephyr/zephyr.elf','target/zephyr/zephyr.hex','target/zephyr/zephyr.bin','target-build.log','renode.log','robot_output.xml'];
const outcomes = ['READY','UNAVAILABLE','EMPTY'];
const counters = ['ready','unavailable','empty'];

// The report and topology are already digest-bound by the caller. Reconcile
// their observable content rather than trusting repeated summary fields.
export function reconcileBuildOutcomes(summary, native, topology) {
  const fail = () => { throw Error('Retained build outcomes differ'); };
  if (!Array.isArray(native?.nodes) || !Array.isArray(topology?.nodes) ||
      native.nodes.length < 1 || native.nodes.length > 128 ||
      summary.nodeCount !== native.nodes.length || topology.nodes.length !== native.nodes.length) fail();
  const ids = topology.nodes.map(n => n?.id);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) fail();
  const seen = new Set(), totals = [0,0,0];
  const mode = summary.firmware === 'EMULATED_PASS_SCOPED' ? 'PASS_SCOPED' :
    summary.firmware === 'GENERATED_NOT_BUILT' ? 'NOT RUN' : null;
  if (mode === null || summary.targetEmulation !== mode || (native.target_emulation ?? 'NOT RUN') !== mode) fail();
  for (const n of native.nodes) {
    if (!ids.includes(n?.id) || seen.has(n.id) || n.firmware !== summary.firmware) fail();
    seen.add(n.id);
    const i = outcomes.indexOf(n.observed?.start);
    if (i < 0) fail();
    totals[i]++;
  }
  if (counters.some((k,i) => summary[k] !== totals[i])) fail();
  return totals;
}

// The only allowed artifact paths are those emitted by the selected native
// producer. The caller supplies its existing bounded, regular-file reader.
export async function verifyBuildArtifacts(root, native, read, budget) {
  const fail = () => { throw Error('Retained ECU artifact manifest differs'); };
  if (typeof read !== 'function' || !Number.isSafeInteger(budget?.remaining) ||
      budget.remaining < 0 || !Array.isArray(native?.nodes) ||
      native.nodes.length < 1 || native.nodes.length > 128) fail();
  // Older manifests without artifact declarations remain report-only.
  if (native.nodes.every(n => n?.artifacts === undefined)) return {state:'NOT_AVAILABLE',count:0};
  const files = [], directories = new Set();
  for (const node of native.nodes) {
    if (!/^ecu-\d{3}$/.test(node?.directory ?? '') || directories.has(node.directory) ||
        !node.artifacts || typeof node.artifacts !== 'object' || Array.isArray(node.artifacts)) fail();
    directories.add(node.directory);
    const expected = node.firmware === 'EMULATED_PASS_SCOPED' ? [...base,...target] :
      node.firmware === 'GENERATED_NOT_BUILT' ? base : null;
    if (!expected || Object.keys(node.artifacts).length !== expected.length ||
        expected.some(name => !Object.hasOwn(node.artifacts,name) || !digest(node.artifacts[name]))) fail();
    for (const name of expected) files.push({path:join(root,node.directory,...name.split('/')),pin:node.artifacts[name]});
  }
  let count = 0;
  for (const file of files) {
    if (budget.remaining === 0) return {state:'INCOMPLETE_LIMIT',count};
    const bytes = await read(file.path,Math.min(64*1024*1024,budget.remaining));
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > budget.remaining) fail();
    budget.remaining -= bytes.byteLength;
    if (hash(bytes) !== file.pin) fail();
    count++;
  }
  return {state:'MATCHED',count};
}

// Final-phase progress checkpoint reconciliation. The caller binds the retained
// checkpoint digest; this function reconciles observable content against the
// native build evidence and the summary, and never invents progress states.
export function validateBuildProgress(progress, summary, native) {
  const fail = () => { throw Error('Retained build progress checkpoint differs'); };
  if (!progress || typeof progress !== 'object' || Array.isArray(progress) ||
      !summary || !Array.isArray(native?.nodes) ||
      native.nodes.length < 1 || native.nodes.length > 128) fail();
  const firmware = [ 'EMULATED_PASS_SCOPED', 'GENERATED_NOT_BUILT' ];
  if (firmware.indexOf(summary.firmware) < 0 || !Number.isSafeInteger(summary.nodeCount)) fail();
  if (progress.phase !== 'VERIFYING' || !Array.isArray(progress.completed) ||
      progress.completed.length !== native.nodes.length ||
      progress.completed.length !== summary.nodeCount) fail();
  const byId = new Map();
  for (const node of native.nodes) {
    if (typeof node?.id !== 'string' || !node.id || byId.has(node.id) ||
        node.firmware !== summary.firmware || outcomes.indexOf(node.observed?.start) < 0) fail();
    byId.set(node.id, node);
  }
  const seen = new Set();
  for (const entry of progress.completed) {
    const node = byId.get(entry?.id);
    if (!node || seen.has(entry.id) || entry.firmware !== node.firmware ||
        entry.start !== node.observed?.start) fail();
    seen.add(entry.id);
  }
  if (seen.size !== native.nodes.length) fail();
  return {phase: progress.phase, count: seen.size};
}

// Bounded, purely textual build-log inspection for evidence review. Severity
// counts are observations of retained text only; nothing here evaluates or
// claims build success, and acceptance always stays NOT RUN.
export function inspectBuildLog(text, budget = {}) {
  if (typeof text !== 'string') throw Error('Build log text required');
  const cap = Number.isSafeInteger(budget.maxChars) && budget.maxChars > 0
    ? Math.min(budget.maxChars, 64 * 1024 * 1024) : 8 * 1024 * 1024;
  const truncated = text.length > cap;
  const scoped = truncated ? text.slice(0, cap) : text;
  let lines = 0, errors = 0, warnings = 0, notes = 0;
  for (const line of scoped.length ? scoped.split('\n') : []) {
    lines++;
    if (/\berror\b:/i.test(line)) errors++;
    else if (/\bwarning\b:/i.test(line)) warnings++;
    else if (/\bnote\b:/i.test(line)) notes++;
  }
  return {lineCount: lines, errors, warnings, notes, truncated, acceptance: 'NOT RUN'};
}
