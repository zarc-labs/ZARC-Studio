/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// MCL-033: CDF interoperability over the bounded text subset with round-trip
// fidelity. No Vector tooling, no binary CDF claim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCdfProfile, exportCdfProfile, describeCdfCoverage, CDF_PROFILE } from '../lab/cdf-profile.mjs';

const fixture = `FORMAT "200 UTF8"
PROGRAM "zarc-studio"
NETWORK "Body"
  BUS CAN 500000
  MESSAGE 0x100 "SpeedMsg" 8 "ECU_A"
    SIGNAL "EngineSpeed" 0 16 little unsigned (0.25, 0) [0| 16000| ] "rpm" "ECU_B, ECU_C"
    SIGNAL "Coolant" 23 8 big signed (1, -40) [-40| 215| ] "degC" "ECU_B"
  MESSAGE 0x1FF "StatusMsg" 1 "ECU_B"
    SIGNAL "Ignition" 0 1 little unsigned (1, 0) [0| 1| ] "1" "ECU_A"
`;

test('MCL-033 parses the admitted CDF text subset', () => {
  const model = parseCdfProfile(fixture);
  assert.equal(model.profile, CDF_PROFILE);
  assert.equal(model.networks.length, 1);
  const [network] = model.networks;
  assert.equal(network.bus.baudRate, 500000);
  assert.equal(network.messages.length, 2);
  const [speed, status] = network.messages;
  assert.equal(speed.id, 0x100);
  assert.equal(speed.signals.length, 2);
  assert.equal(speed.signals[0].byteOrder, 'little');
  assert.deepEqual(speed.signals[0].occupied, Array.from({ length: 16 }, (_, i) => i));
  // Big-endian MSB-referenced start bit: MSB at 23, spanning 16..23.
  assert.deepEqual(status.signals[0].occupied, [0]);
  assert.deepEqual(speed.signals[1].occupied, Array.from({ length: 8 }, (_, i) => i + 16));
});

test('MCL-033 round-trips export(parse(model)) to the identical model', () => {
  const model = parseCdfProfile(fixture);
  const text = exportCdfProfile(model);
  assert.deepEqual(parseCdfProfile(text), model);
  assert.equal(exportCdfProfile(parseCdfProfile(text)), text);
});

test('MCL-033 refuses unsupported records, overlaps and bad geometry', () => {
  assert.throws(() => parseCdfProfile(fixture.replace('BUS CAN 500000', 'BUS CAN 500000\n  ENVVAR "x"')), /unsupported CDF record/);
  assert.throws(() => parseCdfProfile(fixture.replace('"rpm" "ECU_B, ECU_C"', '"rpm" "ECU_B"\n    SIGNAL "Clone" 4 16 little unsigned (1, 0) [0| 100| ] "1" "ECU_B"')), /overlapping/);
  assert.throws(() => parseCdfProfile(fixture.replace('MESSAGE 0x1FF "StatusMsg" 1', 'MESSAGE 0x1FF "StatusMsg" 0')), /DLC/);
  assert.throws(() => parseCdfProfile(fixture.replace('(0.25, 0) [0| 16000| ]', '(0, 0) [0| 16000| ]')), /conversion/);
  assert.throws(() => parseCdfProfile(fixture.replace('"ECU_A"\n', '"ECU_A"\n') + 'NETWORK "Body"\n  BUS CAN 500000\n  MESSAGE 0x200 "Dup" 1 "X"\n    SIGNAL "S" 0 1 little unsigned (1, 0) [0| 1| ] "1" "Y"\n'), /duplicate network/);
  assert.throws(() => parseCdfProfile('FORMAT "200 UTF8"\n'), /incomplete/);
  assert.throws(() => parseCdfProfile(''), /incomplete/);
  assert.throws(() => parseCdfProfile(123), /ASCII/);
});

test('MCL-033 export refuses non-canonical models', () => {
  const model = parseCdfProfile(fixture);
  assert.throws(() => exportCdfProfile({ ...model, invented: true }), /canonical|unsupported/);
  assert.throws(() => exportCdfProfile({ ...model, profile: 'other' }), /expected a parsed/);
  const tampered = parseCdfProfile(fixture);
  tampered.networks[0].messages[0].dlc = 9;
  assert.throws(() => exportCdfProfile(tampered), /DLC|canonical/);
});

test('MCL-033 coverage boundary is honest about the binary format', () => {
  const coverage = describeCdfCoverage();
  assert.match(coverage.notCovered.join(' '), /binary/);
  assert.match(coverage.roundTrip, /identity/);
  assert.equal(coverage.acceptance, 'NOT RUN');
});