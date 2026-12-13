/* SPDX-License-Identifier: MIT */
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
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > budget.remaining) fail();
    budget.remaining -= bytes.byteLength;
    if (hash(bytes) !== file.pin) fail();
    count++;
  }
  return {state:'MATCHED',count};
}
