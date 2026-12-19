/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Regeneration driver for the D-15 format-token coverage record.

   It lives here, in the test layer, for one measured reason: `tests/*.mjs` is the only
   layer whose `may_import` list carries `contracts` in architecture/boundaries.json, and
   the coverage legs call the contracts-layer schema validator. The tooling module cannot
   import that validator without a new admitted edge, and declaring one is an OWNER-approval
   act under tools/dependency-change-gate.mjs, so the validator is supplied by the caller
   instead of being smuggled in. Same validator, same legs, one seam moved.

   Not named *.test.mjs: tools/run-tests.mjs discovers suites by that suffix, so this driver
   is never run as a test and never enters evidence/test-manifest.json. It has no assertions;
   it writes the record and then reports what the tool's own check says about it.

   usage: node tests/oaif-200-format-tokens-regen.mjs
*/
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RECORD_REL, buildRecord, checkAll, loadFixture, serialize,
} from '../tools/oaif-200-format-tokens.mjs';
import { validate } from '../contracts/schema-subset.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = loadFixture();
const record = buildRecord(fixture, validate);
writeFileSync(path.join(REPO, RECORD_REL), serialize(record), 'utf8');
const report = checkAll(validate);
console.log(JSON.stringify({ written: RECORD_REL, ...report }, null, 2));
process.exitCode = report.status === 'PASS' ? 0 : 1;
