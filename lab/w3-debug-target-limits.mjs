/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-035 Per-target debug/trace limitation validation. A registry of declared
 * debug/trace target classes, each validated to carry a complete limitation
 * record before it can be surfaced. The report shape follows the existing
 * compatibility/limitation reporting convention (schema-tagged records with
 * explicit limitations, execution NOT RUN and acceptance NOT RUN, mirroring
 * tools/hardware_compatibility.py). Validation is fail closed: an unknown
 * class or an incomplete limitation record is refused. No hardware class is
 * qualified here; physical qualification stays open everywhere. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

export const DEBUG_TARGET_CLASSES = Object.freeze([
  'virtual-ecu',
  'native-core-gdb-harness',
  'openocd-virtual-adapter',
  'pyocd-virtual-adapter',
  'jlink-hardware-adapter',
]);

const LIMITATION_RECORDS = Object.freeze({
  'virtual-ecu': Object.freeze({
    debugSupport: 'synthetic-behavioural stepping, breakpoints, watchpoints and dataflow provenance over simulated internals only',
    traceSupport: 'bounded synthetic event/log ring over simulated ticks',
    memoryModel: 'declared bounded virtual memory map with derived synthetic backing',
    registerModel: 'declared synthetic 32-bit register projection',
    disassemblyBasis: 'synthetic projection; no machine code',
    hardwareExcluded: true,
    limitations: Object.freeze([
      'No firmware execution and no physical CPU state is represented',
      'Breakpoints are deterministic (ecuId, tick) pairs, not code addresses',
      'Simulated evidence only; never physical or HIL qualification',
    ]),
  }),
  'native-core-gdb-harness': Object.freeze({
    debugSupport: 'bounded GDB/MI session over one owned local inferior of the pinned portable-core harness',
    traceSupport: 'bounded MI event/response population per session',
    memoryModel: 'not exposed by the harness surface',
    registerModel: 'not exposed by the harness surface',
    disassemblyBasis: 'host toolchain (gdb/objdump) when present; refuses when absent',
    hardwareExcluded: false,
    limitations: Object.freeze([
      'Local host process debugging only; no embedded target attachment',
      'Closed action set; no arbitrary MI commands or source paths',
      'Requires an executed host build; acceptance stays NOT RUN',
    ]),
  }),
  'openocd-virtual-adapter': Object.freeze({
    debugSupport: 'bounded adapter surface; hardware opens refused when the tool is absent',
    traceSupport: 'not implemented beyond the virtual surface',
    memoryModel: 'virtual memory map only',
    registerModel: 'virtual register projection only',
    disassemblyBasis: 'synthetic projection; no machine code',
    hardwareExcluded: true,
    limitations: Object.freeze([
      'OpenOCD tool detection is host-executed; absence refuses hardware mode with a stated reason',
      'No OpenOCD server process is started or controlled by this repository surface',
      'Virtual-target paths are synthetic and never physical qualification',
    ]),
  }),
  'pyocd-virtual-adapter': Object.freeze({
    debugSupport: 'bounded adapter surface; hardware opens refused when the tool is absent',
    traceSupport: 'not implemented beyond the virtual surface',
    memoryModel: 'virtual memory map only',
    registerModel: 'virtual register projection only',
    disassemblyBasis: 'synthetic projection; no machine code',
    hardwareExcluded: true,
    limitations: Object.freeze([
      'pyOCD tool detection is host-executed; absence refuses hardware mode with a stated reason',
      'No pyOCD probe transport is started or controlled by this repository surface',
      'Virtual-target paths are synthetic and never physical qualification',
    ]),
  }),
  'jlink-hardware-adapter': Object.freeze({
    debugSupport: 'excluded from this wave; Segger J-Link hardware is required (DBG-005 stays open)',
    traceSupport: 'excluded from this wave',
    memoryModel: 'excluded from this wave',
    registerModel: 'excluded from this wave',
    disassemblyBasis: 'excluded from this wave',
    hardwareExcluded: true,
    limitations: Object.freeze([
      'Physical J-Link hardware required; not implemented and never fabricated',
      'Kept as a declared class so limitation reporting stays complete and honest',
    ]),
  }),
});

const REQUIRED_FIELDS = Object.freeze(['debugSupport', 'traceSupport', 'memoryModel', 'registerModel', 'disassemblyBasis', 'hardwareExcluded', 'limitations']);

/** Validate one declared target class record: complete fields, bounded text,
 * at least one stated limitation, and an explicit hardware exclusion flag. */
export function debugTargetLimitationRecord(targetClass) {
  const label = typeof targetClass === 'string' ? targetClass : '<non-string target class>';
  check(DEBUG_TARGET_CLASSES.includes(targetClass), `Unknown debug target class: ${label}`);
  const record = LIMITATION_RECORDS[targetClass];
  check(plain(record), `Missing limitation record for target class ${targetClass}`);
  for (const field of REQUIRED_FIELDS) check(Object.hasOwn(record, field), `Limitation record for ${targetClass} is missing ${field}`);
  for (const field of REQUIRED_FIELDS.slice(0, 5))
    check(typeof record[field] === 'string' && record[field].length > 0 && record[field].length <= 512, `Invalid ${field} for ${targetClass}`);
  check(typeof record.hardwareExcluded === 'boolean', 'hardwareExcluded must be an explicit boolean');
  check(Array.isArray(record.limitations) && record.limitations.length >= 1 && record.limitations.length <= 16 &&
    record.limitations.every(l => typeof l === 'string' && l.length > 0 && l.length <= 256),
    `Limitation list for ${targetClass} must hold 1..16 bounded statements`);
  return Object.freeze({targetClass, ...record, quality: 'simulated', acceptance: 'NOT RUN'});
}

/** Validate every declared target class (or a caller-supplied subset). Any
 * unknown class or incomplete record is refused — fail closed. */
export function validateDebugTargetLimitations(classes = DEBUG_TARGET_CLASSES) {
  check(Array.isArray(classes) && classes.length > 0, 'Target class list must be a non-empty array');
  check(new Set(classes).size === classes.length, 'Duplicate target class');
  return Object.freeze(classes.map(debugTargetLimitationRecord));
}

/** The surfaced per-target limitation report, following the existing
 * compatibility/limitation reporting convention. */
export function debugLimitationReport(classes = DEBUG_TARGET_CLASSES) {
  const targets = validateDebugTargetLimitations(classes);
  return Object.freeze({
    schema: 'zarc-studio.debug-target-limitations/1',
    scope: 'Per-target debug/trace limitation records validated for each declared target class',
    targets,
    declaredClasses: DEBUG_TARGET_CLASSES.length,
    validatedClasses: targets.length,
    hardwareQualified: 0,
    execution: 'NOT RUN',
    acceptance: 'NOT RUN',
    limitations: 'No target class in this registry establishes physical debug or trace qualification; virtual classes are simulated evidence only and hardware classes stay excluded until real hardware exists.',
  });
}