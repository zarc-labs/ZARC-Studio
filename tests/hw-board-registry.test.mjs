/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createBoardRegistry, registerBoard, lookupBoard, verifyBoardPin, normalizeBoardDescription, canonicalJson, boardPin, SYNTHETIC_BOARD_DESCRIPTIONS, SOC_CLASSES} from '../lab/hw-board-registry.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);
const registry = () => createBoardRegistry();

test('registry seeds the synthetic board inventory and pins every description', () => {
  const r = registry();
  assert.equal(r.version, 1);
  assert.equal(r.boards && Object.keys(r.boards).length, SYNTHETIC_BOARD_DESCRIPTIONS.length);
  for (const board of SYNTHETIC_BOARD_DESCRIPTIONS) {
    const entry = lookupBoard(r, board.id);
    assert.equal(entry.descriptionSha256, boardPin(board));
    assert.match(entry.descriptionSha256, /^[a-f0-9]{64}$/);
    assert.equal(entry.description.targetKind, 'virtual');
    assert.equal(entry.description.vendorQualification, 'NOT QUALIFIED');
  }
  assert.match(r.registryPin, /^[a-f0-9]{64}$/);
  // Pins are re-derivable independently of the module: SHA-256 (node:crypto)
  // over the canonical JSON of the description must match the registered pin.
  const first = SYNTHETIC_BOARD_DESCRIPTIONS[0];
  assert.equal(entry(first).descriptionSha256,
    createHash('sha256').update(canonicalJson(first), 'utf8').digest('hex'));
});

function entry(description) {
  return lookupBoard(registry(), description.id);
}

test('unknown board refusal', () => {
  const r = registry();
  throws(() => lookupBoard(r, 'nonexistent-board'), 'unknown-identifier');
  throws(() => verifyBoardPin(r, 'no-such-board', 'a'.repeat(64)), 'unknown-identifier');
});

test('pin verification accepts the registered pin and refuses mismatches', () => {
  const r = registry();
  const id = 'synthetic-cortex-m7-automotive-mcu';
  assert.equal(verifyBoardPin(r, id, lookupBoard(r, id).descriptionSha256), true);
  throws(() => verifyBoardPin(r, id, 'b'.repeat(64)), 'conflict');
  throws(() => verifyBoardPin(r, id, 'not-a-pin'), 'invalid-input');
});

test('physical board descriptions are refused with the owner-decision reason', () => {
  assert.throws(() => normalizeBoardDescription({id: 'real-board', targetKind: 'physical',
    socClass: {isa: 'arm-a', core: 'cortex-a78ae', mmu: true, endianness: 'little'},
    memory: {regions: [{name: 'ram', baseKiB: 0, sizeKiB: 1024, kind: 'ram'}]}, peripherals: []}),
  e => isStudioError(e) && e.code === 'invalid-input' && e.message.includes('owner decision 12'));
});

test('vendor qualification claims and overlapping memory maps are refused', () => {
  const base = {id: 'synthetic-test-board', targetKind: 'virtual',
    socClass: {isa: 'arm-m', core: 'cortex-m4', mmu: false, endianness: 'little'},
    memory: {regions: [{name: 'ram', baseKiB: 0, sizeKiB: 512, kind: 'ram'}]}, peripherals: ['uart']};
  assert.throws(() => normalizeBoardDescription({...base, vendorQualification: 'QUALIFIED'}),
    e => isStudioError(e) && e.message.includes('NOT QUALIFIED'));
  assert.throws(() => normalizeBoardDescription({...base,
    memory: {regions: [{name: 'a', baseKiB: 0, sizeKiB: 1024, kind: 'ram'}, {name: 'b', baseKiB: 512, sizeKiB: 1024, kind: 'ram'}]}}),
    e => isStudioError(e) && e.message.includes('Overlapping'));
  assert.throws(() => normalizeBoardDescription({...base, socClass: {isa: 'arm-a', core: 'cortex-m4', mmu: false, endianness: 'little'}}));
  assert.throws(() => normalizeBoardDescription({...base, peripherals: ['quantum-bus']}));
  assert.throws(() => normalizeBoardDescription({...base, memory: {regions: []}}));
});

test('registration returns a new versioned registry and refuses duplicates', () => {
  const r = registry();
  const next = registerBoard(r, {id: 'synthetic-extra-board', targetKind: 'virtual',
    socClass: {isa: 'riscv32', core: 'generic-rv32', mmu: false, endianness: 'little'},
    memory: {regions: [{name: 'ram', baseKiB: 0, sizeKiB: 256, kind: 'ram'}]}, peripherals: ['uart', 'gpio']});
  assert.equal(next.version, r.version + 1);
  assert.notEqual(next.registryPin, r.registryPin);
  assert.equal(lookupBoard(next, 'synthetic-extra-board').description.socClass.isa, 'riscv32');
  assert.throws(() => lookupBoard(r, 'synthetic-extra-board'), e => isStudioError(e) && e.code === 'unknown-identifier'); // original registry unchanged
  throws(() => registerBoard(next, {id: 'synthetic-extra-board', targetKind: 'virtual',
    socClass: {isa: 'riscv32', core: 'generic-rv32', mmu: false, endianness: 'little'},
    memory: {regions: [{name: 'ram', baseKiB: 0, sizeKiB: 256, kind: 'ram'}]}, peripherals: []}), 'conflict');
  throws(() => registerBoard(r, 'not-a-description'), 'invalid-input');
  throws(() => registerBoard({schema: 'wrong', boards: {}}, {}), 'invalid-input');
});

test('canonical JSON is key-order independent', () => {
  assert.equal(canonicalJson({a: 1, b: {d: 2, c: 3}}), canonicalJson({b: {c: 3, d: 2}, a: 1}));
  assert.equal(canonicalJson([1, {b: 1, a: 2}]), '[1,{"a":2,"b":1}]');
});

test('SoC class vocabulary is closed', () => {
  assert.deepEqual(Object.keys(SOC_CLASSES), ['arm-a', 'arm-m', 'arm-r', 'riscv32', 'riscv64', 'x86-64']);
  assert.ok(SOC_CLASSES['arm-m'].includes('cortex-m33'));
  assert.ok(SOC_CLASSES['arm-r'].includes('cortex-r52'));
});