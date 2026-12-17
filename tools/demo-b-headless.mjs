// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Demo B headless runner (mission §52): executes an ADAS virtual validation
// campaign and prints the simulated evidence JSON, following the bounded-file
// and exit-code conventions of tools/simulation-headless.mjs. No networking,
// no runtime bridge, no physical target. Usage:
//   node tools/demo-b-headless.mjs <scenarioId> [--seed N] [--out FILE]
import {writeFileSync} from 'node:fs';
import {runDemoB, verifyDemoBReplay, DEMO_B_SCENARIO_IDS} from '../lab/adas-demo-b.mjs';

try {
  const args = process.argv.slice(2);
  if (args.length < 1) throw new Error('Usage: node tools/demo-b-headless.mjs <scenarioId> [--seed N] [--out FILE]');
  const scenarioId = args[0];
  if (!DEMO_B_SCENARIO_IDS.includes(scenarioId)) throw new Error('Unknown Demo B scenario: ' + scenarioId + '. Admitted: ' + DEMO_B_SCENARIO_IDS.join(', '));
  let seed = 20261216, outFile = null;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--seed') { seed = Number(args[++i]); if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be uint32'); }
    else if (args[i] === '--out') outFile = args[++i];
    else throw new Error('Unknown option: ' + args[i]);
  }
  const evidence = runDemoB({scenarioId, seed});
  const replay = verifyDemoBReplay(evidence);
  // Committed artifacts stay bounded: the full recording is reproducible from
  // (scenarioId, seed) and is referenced by digest instead of embedded.
  const {recording, trajectory, ...summary} = evidence;
  const output = {
    ...summary,
    recordingSummary: {frames: recording.frames.length, dropped: recording.dropped, digestSha256: evidence.recordingDigestSha256},
    trajectorySample: trajectory.filter((_, index) => index % Math.max(1, Math.floor(trajectory.length / 40)) === 0),
    replayVerification: replay
  };
  const text = JSON.stringify(output, null, 1);
  if (outFile) writeFileSync(outFile, text, 'utf8');
  process.stdout.write(text + '\n');
} catch (error) {
  process.stderr.write(String(error.message) + '\n');
  process.exitCode = 1;
}