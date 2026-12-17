/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-035: per-target debug/trace limitation registry validated for each
 * declared target class and surfaced through the compatibility/limitation
 * reporting convention. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEBUG_TARGET_CLASSES, debugTargetLimitationRecord, validateDebugTargetLimitations,
  debugLimitationReport} from '../lab/w3-debug-target-limits.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('every declared target class validates to a complete limitation record', () => {
  const records = validateDebugTargetLimitations();
  assert.equal(records.length, DEBUG_TARGET_CLASSES.length);
  for (const record of records) {
    for (const field of ['debugSupport', 'traceSupport', 'memoryModel', 'registerModel', 'disassemblyBasis'])
      assert.ok(typeof record[field] === 'string' && record[field].length > 0, `${record.targetClass}.${field}`);
    assert.equal(typeof record.hardwareExcluded, 'boolean');
    assert.ok(record.limitations.length >= 1);
    assert.equal(record.acceptance, 'NOT RUN');
    assert.equal(record.quality, 'simulated');
  }
  // The hardware-excluded J-Link class states its exclusion honestly.
  const jlink = debugTargetLimitationRecord('jlink-hardware-adapter');
  assert.equal(jlink.hardwareExcluded, true);
  assert.match(jlink.limitations.join(' '), /Physical J-Link hardware required/);
});

test('unknown classes, duplicates and empty lists are refused (fail closed)', () => {
  throws(() => debugTargetLimitationRecord('ghost-class'));
  throws(() => validateDebugTargetLimitations(['virtual-ecu', 'virtual-ecu']));
  throws(() => validateDebugTargetLimitations([]));
  throws(() => validateDebugTargetLimitations('virtual-ecu'));
});

test('the surfaced report follows the compatibility/limitation reporting convention', () => {
  const report = debugLimitationReport();
  assert.equal(report.schema, 'zarc-studio.debug-target-limitations/1');
  assert.equal(report.declaredClasses, DEBUG_TARGET_CLASSES.length);
  assert.equal(report.validatedClasses, DEBUG_TARGET_CLASSES.length);
  assert.equal(report.hardwareQualified, 0);
  assert.equal(report.execution, 'NOT RUN');
  assert.equal(report.acceptance, 'NOT RUN');
  assert.ok(report.limitations.length > 0);
  // A subset validates too; the report only covers what was validated.
  const subset = debugLimitationReport(['virtual-ecu', 'native-core-gdb-harness']);
  assert.equal(subset.validatedClasses, 2);
  assert.equal(subset.declaredClasses, DEBUG_TARGET_CLASSES.length);
});

test('an incomplete or tampered record can never be surfaced', () => {
  // The registry is frozen: structural mutation attempts do not silently pass.
  assert.throws(() => {
    const record = debugTargetLimitationRecord('virtual-ecu');
    record.limitations.push('injected');
  });
  throws(() => debugTargetLimitationRecord(Object.create(null)));
});