/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-015 Memory inspection for the virtual ECU debug surface. Bounded target
 * memory reads over an admitted virtual memory map derived from the declared
 * ECU configuration, optionally backed by a caller-supplied bounded
 * memory-map descriptor. Addresses outside the admitted ranges are refused
 * (fail closed) and oversized reads are refused with a limit error. The
 * default backing content is a deterministic synthetic derivation over the
 * simulated internals — it is never claimed to be real target RAM. No files,
 * no processes, no sockets, no wall clock. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const limit = m => expect(false, CODES.LIMIT_EXCEEDED, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

export const MEMORY_LIMITS = Object.freeze({
  maxReadBytes: 4096, maxRegions: 8, maxRegionBytes: 262_144,
  maxBackingRegions: 4, maxBackingTotalBytes: 65_536,
  ramBase: 0x2000_0000, codeBase: 0x0800_0000, maxCodeRegionBytes: 65_536,
});

/** The admitted virtual memory map for one ECU: a RAM region sized from the
 * declared memory budget plus a code region when an application is deployed.
 * Regions are declared, bounded and deterministic — never host memory. */
export function virtualMemoryMap(config, ecuId) {
  check(config && Array.isArray(config.ecus), 'Invalid virtual ECU configuration');
  const ecu = config.ecus.find(e => e.id === ecuId);
  check(ecu, 'Unknown ECU');
  const regions = [{name: 'ram', base: MEMORY_LIMITS.ramBase, sizeBytes: ecu.memoryKib * 1024}];
  const application = (config.applications ?? []).find(a => a.ecuId === ecuId);
  if (application) regions.push({name: 'code', base: MEMORY_LIMITS.codeBase, sizeBytes: Math.min(application.artifact.sizeBytes, MEMORY_LIMITS.maxCodeRegionBytes)});
  check(regions.length <= MEMORY_LIMITS.maxRegions, 'Virtual memory region limit exceeded');
  return Object.freeze(regions.map(r => Object.freeze({...r, scope: 'Declared virtual memory region; not host memory'})));
}

function normalizeBacking(backing) {
  check(plain(backing) && Array.isArray(backing.regions) && backing.regions.length > 0, 'Invalid memory backing descriptor');
  if (backing.regions.length > MEMORY_LIMITS.maxBackingRegions) limit('Memory backing region limit exceeded');
  let total = 0;
  const regions = backing.regions.map(r => {
    check(plain(r) && typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 64 && safeInt(r.base, 0, 2 ** 32), 'Invalid memory backing region');
    check(Array.isArray(r.bytes) && r.bytes.length > 0 && r.bytes.length <= MEMORY_LIMITS.maxBackingTotalBytes, 'Invalid memory backing size');
    for (const b of r.bytes) check(safeInt(b, 0, 255), 'Memory backing bytes must be 0..255');
    total += r.bytes.length;
    if (total > MEMORY_LIMITS.maxBackingTotalBytes) limit('Memory backing total size limit exceeded');
    return {name: r.name, base: r.base, bytes: Object.freeze([...r.bytes])};
  });
  return Object.freeze(regions);
}

function syntheticByte(address, state, ecuState) {
  const scaledOutput = Math.round((Number.isFinite(ecuState.output) ? ecuState.output : 0) * 13);
  return (Math.imul(address, 31) + state.tick * 7 + Math.imul(scaledOutput, 17)) & 0xff;
}

/** Bounded read of virtual target memory. `request` is
 * {address, count, backing?}: the range must lie entirely inside one admitted
 * region of the declared map (or of the supplied backing descriptor), and the
 * count is bounded by MEMORY_LIMITS.maxReadBytes. Anything else is refused. */
export function readVirtualMemory(state, config, ecuId, request) {
  check(state && plain(state.ecus) && Object.hasOwn(state.ecus, ecuId), 'Unknown ECU');
  check(plain(request), 'Invalid memory read request');
  check(safeInt(request.address, 0, 2 ** 32), 'Invalid memory read address');
  check(Number.isSafeInteger(request.count) && request.count >= 1, 'Invalid memory read count');
  if (request.count > MEMORY_LIMITS.maxReadBytes) limit('Memory read size limit exceeded');
  const backing = request.backing === undefined ? null : normalizeBacking(request.backing);
  const regions = backing ?? virtualMemoryMap(config, ecuId);
  const region = regions.find(r => request.address >= r.base && request.address + request.count <= r.base + (r.bytes ? r.bytes.length : r.sizeBytes));
  check(region !== undefined,
    `Address range 0x${request.address.toString(16)}..0x${(request.address + request.count - 1).toString(16)} is outside the admitted virtual memory map; read refused`);
  const s = state.ecus[ecuId];
  const bytes = Object.freeze(Array.from({length: request.count}, (_, i) => {
    const address = request.address + i;
    return backing ? region.bytes[address - region.base] : syntheticByte(address, state, s);
  }));
  return Object.freeze({
    ecuId, address: request.address, count: request.count, bytes,
    backing: backing ? 'supplied-memory-map' : 'derived-synthetic',
    region: region.name, tick: state.tick, quality: 'simulated',
    scope: 'Bounded virtual memory read; derived backing is synthetic, never real target RAM',
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}