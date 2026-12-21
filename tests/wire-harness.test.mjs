// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// D-19 — Wire-harness model test suite (studio.wire-harness/1).
// Synthetic reference model; no physical harness, connector pinout, or routing
// path is claimed. The model is an educational reference for harness architecture
// inspection against synthetic vehicle parameters.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createWireHarnessModel,
  WIRE_HARNESS_SCHEMA,
  WIRE_HARNESS_MODE,
  CONDUCTOR_SIGNAL_TYPES,
  CONNECTOR_TYPES,
  BUNDLE_PROTECTION,
  ROUTING_TOPOLOGY,
  HARNESS_LIMITS
} from '../lab/wire-harness.mjs';

const harness = () => createWireHarnessModel({ now: () => 1000 });

test('the wire-harness schema is versioned and labelled virtual-synthetic', () => {
  const model = harness();
  assert.equal(model.schema, WIRE_HARNESS_SCHEMA);
  assert.equal(model.mode, WIRE_HARNESS_MODE);
  assert.equal(model.virtualOnly, true);
  assert.ok(CONDUCTOR_SIGNAL_TYPES.length >= 8);
  assert.ok(CONNECTOR_TYPES.length >= 8);
  assert.ok(BUNDLE_PROTECTION.length >= 5);
  assert.ok(ROUTING_TOPOLOGY.length >= 4);
});

test('connector registration validates identity, type, pin count and label', () => {
  const model = harness();
  const ok = model.registerConnector({
    connectorId: 'conn-front-left',
    connectorType: 'circular-military',
    pinCount: 12,
    label: 'Front left sensor connector'
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.connectorId, 'conn-front-left');

  const dup = model.registerConnector({
    connectorId: 'conn-front-left',
    connectorType: 'circular-military',
    pinCount: 12,
    label: 'Duplicate'
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'DUPLICATE_CONNECTOR');

  const badType = model.registerConnector({
    connectorId: 'conn-bad',
    connectorType: 'not-a-real-type',
    pinCount: 8,
    label: 'Bad type'
  });
  assert.equal(badType.ok, false);
  assert.equal(badType.code, 'UNKNOWN_CONNECTOR_TYPE');

  const badPin = model.registerConnector({
    connectorId: 'conn-bad-pin',
    connectorType: 'pin-header',
    pinCount: 0,
    label: 'Zero pins'
  });
  assert.equal(badPin.ok, false);
  assert.equal(badPin.code, 'INVALID_PIN_COUNT');
});

test('pin assignment validates signal type and prevents duplicate assignment', () => {
  const model = harness();
  model.registerConnector({
    connectorId: 'conn-12',
    connectorType: 'pin-header',
    pinCount: 12,
    label: '12-pin header'
  });

  const pin1 = model.assignPin({
    connectorId: 'conn-12',
    pinNumber: 1,
    signalType: 'power-high',
    conductorId: 'cond-hv-positive'
  });
  assert.equal(pin1.ok, true);

  const dupPin = model.assignPin({
    connectorId: 'conn-12',
    pinNumber: 1,
    signalType: 'ground',
    conductorId: 'cond-ground'
  });
  assert.equal(dupPin.ok, false);
  assert.equal(dupPin.code, 'PIN_ALREADY_ASSIGNED');

  const badSignal = model.assignPin({
    connectorId: 'conn-12',
    pinNumber: 2,
    signalType: 'not-a-signal',
    conductorId: null
  });
  assert.equal(badSignal.ok, false);
  assert.equal(badSignal.code, 'UNKNOWN_SIGNAL_TYPE');

  const overRange = model.assignPin({
    connectorId: 'conn-12',
    pinNumber: 13,
    signalType: 'signal-digital',
    conductorId: null
  });
  assert.equal(overRange.ok, false);
  assert.equal(overRange.code, 'INVALID_PIN_NUMBER');
});

test('bundle registration validates protection, topology and conductor count', () => {
  const model = harness();
  const ok = model.registerBundle({
    bundleId: 'bundle-power-train',
    bundleLabel: 'Powertrain harness bundle',
    protection: 'corrugated-tubing',
    routingTopology: 'point-to-point',
    conductorCount: 24
  });
  assert.equal(ok.ok, true);

  const dup = model.registerBundle({
    bundleId: 'bundle-power-train',
    bundleLabel: 'Duplicate',
    protection: 'none',
    routingTopology: 'star',
    conductorCount: 8
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'DUPLICATE_BUNDLE');

  const badProtection = model.registerBundle({
    bundleId: 'bundle-bad',
    bundleLabel: 'Bad protection',
    protection: 'not-protection',
    routingTopology: 'star',
    conductorCount: 4
  });
  assert.equal(badProtection.ok, false);
  assert.equal(badProtection.code, 'UNKNOWN_PROTECTION');
});

test('conductor addition validates gauge, signal type, shielding and length', () => {
  const model = harness();
  model.registerBundle({
    bundleId: 'bundle-sensor',
    bundleLabel: 'Sensor harness',
    protection: 'braided-sleeve',
    routingTopology: 'daisy-chain',
    conductorCount: 8
  });

  const cond1 = model.addConductor({
    bundleId: 'bundle-sensor',
    conductorId: 'cond-lidar-power',
    gaugeMm2: 2.5,
    signalType: 'power-high',
    shielding: 'foil-plus-braided',
    lengthEstimateM: 3.2
  });
  assert.equal(cond1.ok, true);

  const dup = model.addConductor({
    bundleId: 'bundle-sensor',
    conductorId: 'cond-lidar-power',
    gaugeMm2: 2.5,
    signalType: 'power-high',
    shielding: 'none',
    lengthEstimateM: null
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'DUPLICATE_CONDUCTOR');

  const badGauge = model.addConductor({
    bundleId: 'bundle-sensor',
    conductorId: 'cond-bad-gauge',
    gaugeMm2: 0.001,
    signalType: 'signal-digital',
    shielding: 'none',
    lengthEstimateM: 1.0
  });
  assert.equal(badGauge.ok, false);
  assert.equal(badGauge.code, 'INVALID_GAUGE');

  const capacityExceeded = model.registerBundle({
    bundleId: 'bundle-tiny',
    bundleLabel: 'Tiny bundle',
    protection: 'none',
    routingTopology: 'point-to-point',
    conductorCount: 1
  });
  model.addConductor({
    bundleId: 'bundle-tiny',
    conductorId: 'cond-only',
    gaugeMm2: 0.5,
    signalType: 'signal-digital',
    shielding: 'none',
    lengthEstimateM: 0.5
  });
  const overflow = model.addConductor({
    bundleId: 'bundle-tiny',
    conductorId: 'cond-overflow',
    gaugeMm2: 0.5,
    signalType: 'signal-digital',
    shielding: 'none',
    lengthEstimateM: 0.5
  });
  assert.equal(overflow.ok, false);
  assert.equal(overflow.code, 'BUNDLE_CAPACITY_EXCEEDED');
});

test('attachment points validate connector reference and position bounds', () => {
  const model = harness();
  model.registerBundle({
    bundleId: 'bundle-chassis',
    bundleLabel: 'Chassis harness',
    protection: 'conduit-rigid',
    routingTopology: 'tree',
    conductorCount: 16
  });
  model.registerConnector({
    connectorId: 'conn-ecu',
    connectorType: 'metri-pack',
    pinCount: 40,
    label: 'ECU connector'
  });

  const attach1 = model.addAttachmentPoint({
    bundleId: 'bundle-chassis',
    attachmentId: 'attach-front',
    connectorId: 'conn-ecu',
    positionX: 1.5,
    positionY: 0.0,
    positionZ: 0.8
  });
  assert.equal(attach1.ok, true);

  const badConnector = model.addAttachmentPoint({
    bundleId: 'bundle-chassis',
    attachmentId: 'attach-bad',
    connectorId: 'conn-missing',
    positionX: 0.0,
    positionY: 0.0,
    positionZ: 0.0
  });
  assert.equal(badConnector.ok, false);
  assert.equal(badConnector.code, 'UNKNOWN_CONNECTOR');

  const badPosition = model.addAttachmentPoint({
    bundleId: 'bundle-chassis',
    attachmentId: 'attach-bad-pos',
    connectorId: null,
    positionX: 200.0,
    positionY: 0.0,
    positionZ: 0.0
  });
  assert.equal(badPosition.ok, false);
  assert.equal(badPosition.code, 'INVALID_POSITION');
});

test('routing paths validate attachment references and waypoint bounds', () => {
  const model = harness();
  model.registerBundle({
    bundleId: 'bundle-routing',
    bundleLabel: 'Routing test bundle',
    protection: 'taped',
    routingTopology: 'mesh',
    conductorCount: 4
  });
  model.addAttachmentPoint({
    bundleId: 'bundle-routing',
    attachmentId: 'attach-a',
    connectorId: null,
    positionX: 0.0,
    positionY: 0.0,
    positionZ: 0.0
  });
  model.addAttachmentPoint({
    bundleId: 'bundle-routing',
    attachmentId: 'attach-b',
    connectorId: null,
    positionX: 2.0,
    positionY: 0.5,
    positionZ: 0.3
  });

  const path1 = model.declareRoutingPath({
    pathId: 'path-a-to-b',
    bundleId: 'bundle-routing',
    fromAttachment: 'attach-a',
    toAttachment: 'attach-b',
    waypoints: [
      { xM: 0.5, yM: 0.1, zM: 0.1 },
      { xM: 1.0, yM: 0.3, zM: 0.2 }
    ],
    estimatedLengthM: 2.3
  });
  assert.equal(path1.ok, true);

  const badFrom = model.declareRoutingPath({
    pathId: 'path-bad-from',
    bundleId: 'bundle-routing',
    fromAttachment: 'attach-missing',
    toAttachment: 'attach-b',
    waypoints: [],
    estimatedLengthM: null
  });
  assert.equal(badFrom.ok, false);
  assert.equal(badFrom.code, 'UNKNOWN_FROM_ATTACHMENT');

  const badWaypoint = model.declareRoutingPath({
    pathId: 'path-bad-wp',
    bundleId: 'bundle-routing',
    fromAttachment: 'attach-a',
    toAttachment: 'attach-b',
    waypoints: [{ xM: 999.0, yM: 0.0, zM: 0.0 }],
    estimatedLengthM: 1.0
  });
  assert.equal(badWaypoint.ok, false);
  assert.equal(badWaypoint.code, 'INVALID_WAYPOINT');
});

test('inventory reports bundle, connector and routing path counts', () => {
  const model = harness();
  model.registerBundle({
    bundleId: 'bundle-inv',
    bundleLabel: 'Inventory bundle',
    protection: 'none',
    routingTopology: 'star',
    conductorCount: 3
  });
  model.registerConnector({
    connectorId: 'conn-inv',
    connectorType: 'blade-terminal',
    pinCount: 2,
    label: 'Blade terminal'
  });

  const inv = model.inventory();
  assert.equal(inv.bundleCount, 1);
  assert.equal(inv.connectorCount, 1);
  assert.equal(inv.routingPathCount, 0);
  assert.equal(inv.bundles.length, 1);
  assert.equal(inv.bundles[0].id, 'bundle-inv');
  assert.equal(inv.connectors.length, 1);
  assert.equal(inv.connectors[0].id, 'conn-inv');
});

test('bundle, connector and routing path accessors return declared records', () => {
  const model = harness();
  model.registerBundle({
    bundleId: 'bundle-access',
    bundleLabel: 'Accessor bundle',
    protection: 'conduit-flexible',
    routingTopology: 'daisy-chain',
    conductorCount: 2
  });
  model.addConductor({
    bundleId: 'bundle-access',
    conductorId: 'cond-1',
    gaugeMm2: 1.5,
    signalType: 'power-low',
    shielding: 'braided',
    lengthEstimateM: 1.8
  });

  const bundle = model.bundle('bundle-access');
  assert.equal(bundle.ok, true);
  assert.equal(bundle.id, 'bundle-access');
  assert.equal(bundle.conductors.length, 1);
  assert.equal(bundle.conductors[0].id, 'cond-1');

  const missing = model.bundle('bundle-missing');
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'UNKNOWN_BUNDLE');
});

test('refusals are recorded in the decision ledger', () => {
  const model = harness();
  model.registerConnector({
    connectorId: 'conn-ledger',
    connectorType: 'pin-header',
    pinCount: 4,
    label: 'Ledger test connector'
  });
  model.assignPin({
    connectorId: 'conn-ledger',
    pinNumber: 99,
    signalType: 'ground',
    conductorId: null
  });

  const ledger = model.ledgerEntries();
  assert.ok(ledger.length >= 2);
  const refusal = ledger.find(e => e.decision === 'REFUSED');
  assert.ok(refusal);
  assert.equal(refusal.detail.code, 'INVALID_PIN_NUMBER');
  assert.match(refusal.detail.reason, /between 1 and 4/);
});

test('the model never claims physical authority or measured connectivity', () => {
  const model = harness();
  assert.equal(model.virtualOnly, true);
  assert.equal(model.mode, 'VIRTUAL_SYNTHETIC');
  const inv = model.inventory();
  assert.equal(inv.bundleCount, 0);
  assert.equal(inv.connectorCount, 0);
  assert.equal(inv.routingPathCount, 0);
});
