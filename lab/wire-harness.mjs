// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// D-19 — Wire-harness engineering model (studio.wire-harness/1).
//
// VIRTUAL WIRE-HARNESS MODEL, SYNTHETIC REFERENCE ONLY. A wire harness is a
// physical assembly of conductors, connectors, and routing paths that transmit
// electrical power or signals within a vehicle. This module models harness
// topology at the bundle and conductor level against synthetic vehicle
// parameters. No physical harness, connector pinout, or routing path is claimed;
// the model is an educational reference for harness architecture inspection.
//
// The model distinguishes:
//   - Wire bundles: groups of conductors sharing a routing path and protection
//   - Conductors: individual wires with gauge, signal type, and shielding
//   - Connectors: endpoint and junction interfaces with pin assignments
//   - Routing paths: declared traversal routes between attachment points
//   - Signal classifications: power, ground, data, and analog/digital types
//
// Fail-closed: every declaration problem is refused with a stated reason.
// The model never opens a socket, never touches a filesystem, and never claims
// measured connectivity, production pinout, or safety qualification.

export const WIRE_HARNESS_SCHEMA = 'zarc-studio.wire-harness/1';
export const WIRE_HARNESS_MODE = Object.freeze('VIRTUAL_SYNTHETIC');

export const CONDUCTOR_SIGNAL_TYPES = Object.freeze([
  'power-high',
  'power-low',
  'ground',
  'signal-digital',
  'signal-analog',
  'signal-differential',
  'signal-pwm',
  'signal-frequency',
  'shield-drain'
]);

export const CONNECTOR_TYPES = Object.freeze([
  'pin-header',
  'blade-terminal',
  'pcb-edge',
  'circular-military',
  'circular-commercial',
  'metri-pack',
  'amp-mini--fit',
  'dt-small-series',
  'custom-synthetic'
]);

export const BUNDLE_PROTECTION = Object.freeze([
  'none',
  'corrugated-tubing',
  'braided-sleeve',
  'taped',
  'conduit-rigid',
  'conduit-flexible'
]);

export const ROUTING_TOPOLOGY = Object.freeze([
  'point-to-point',
  'star',
  'daisy-chain',
  'tree',
  'mesh'
]);

export const HARNESS_LIMITS = Object.freeze({
  bundles: 128,
  conductorsPerBundle: 256,
  connectors: 256,
  routingPaths: 64,
  idLength: 96,
  labelLength: 128
});

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const ident = value => typeof value === 'string' && value.length <= HARNESS_LIMITS.idLength && /^[a-z0-9][a-z0-9._/-]*$/.test(value);
const label = value => typeof value === 'string' && value.length > 0 && value.length <= HARNESS_LIMITS.labelLength;
const finite = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const unique = (list, key) => new Set(list.map(x => x[key])).size === list.length;

export function createWireHarnessModel({ now = Date.now } = {}) {
  require(typeof now === 'function', 'a clock function is required');
  const bundles = new Map();
  const connectors = new Map();
  const routingPaths = new Map();
  const ledger = [];
  let sequence = 0;

  const record = (decision, detail) => {
    ledger.push({
      sequence: sequence++,
      timestamp: now(),
      decision,
      detail: { ...detail }
    });
    if (ledger.length > 1024) ledger.shift();
  };

  const refusal = (code, reason, context = {}) => {
    record('REFUSED', { code, reason, ...context });
    return { ok: false, code, reason };
  };

  function registerConnector({ connectorId, connectorType, pinCount, label: connectorLabel }) {
    if (!ident(connectorId)) return refusal('INVALID_CONNECTOR_ID', 'connector id must match the identity pattern');
    if (!Object.values(CONNECTOR_TYPES).includes(connectorType)) {
      return refusal('UNKNOWN_CONNECTOR_TYPE', 'connector type ' + connectorType + ' is outside the admitted set');
    }
    if (!Number.isSafeInteger(pinCount) || pinCount < 1 || pinCount > 512) {
      return refusal('INVALID_PIN_COUNT', 'pin count must be an integer between 1 and 512');
    }
    if (!label(connectorLabel)) return refusal('INVALID_CONNECTOR_LABEL', 'connector label must be a non-empty string');
    if (connectors.has(connectorId)) return refusal('DUPLICATE_CONNECTOR', 'connector ' + connectorId + ' is already registered');

    const connector = {
      id: connectorId,
      type: connectorType,
      pinCount,
      label: connectorLabel,
      pins: [],
      registeredAt: now()
    };
    connectors.set(connectorId, connector);
    record('CONNECTOR_REGISTERED', { connectorId, connectorType, pinCount });
    return { ok: true, connectorId };
  }

  function assignPin({ connectorId, pinNumber, signalType, conductorId }) {
    const connector = connectors.get(connectorId);
    if (!connector) return refusal('UNKNOWN_CONNECTOR', 'connector ' + connectorId + ' is not registered');
    if (!Number.isSafeInteger(pinNumber) || pinNumber < 1 || pinNumber > connector.pinCount) {
      return refusal('INVALID_PIN_NUMBER', 'pin number must be between 1 and ' + connector.pinCount);
    }
    if (!Object.values(CONDUCTOR_SIGNAL_TYPES).includes(signalType)) {
      return refusal('UNKNOWN_SIGNAL_TYPE', 'signal type ' + signalType + ' is outside the admitted set');
    }
    if (connector.pins.some(p => p.pinNumber === pinNumber)) {
      return refusal('PIN_ALREADY_ASSIGNED', 'pin ' + pinNumber + ' on connector ' + connectorId + ' is already assigned');
    }

    const pin = { pinNumber, signalType, conductorId: conductorId || null };
    connector.pins.push(pin);
    connector.pins.sort((a, b) => a.pinNumber - b.pinNumber);
    record('PIN_ASSIGNED', { connectorId, pinNumber, signalType, conductorId });
    return { ok: true, connectorId, pinNumber };
  }

  function registerBundle({ bundleId, bundleLabel, protection, routingTopology, conductorCount }) {
    if (!ident(bundleId)) return refusal('INVALID_BUNDLE_ID', 'bundle id must match the identity pattern');
    if (!label(bundleLabel)) return refusal('INVALID_BUNDLE_LABEL', 'bundle label must be a non-empty string');
    if (!Object.values(BUNDLE_PROTECTION).includes(protection)) {
      return refusal('UNKNOWN_PROTECTION', 'protection type ' + protection + ' is outside the admitted set');
    }
    if (!Object.values(ROUTING_TOPOLOGY).includes(routingTopology)) {
      return refusal('UNKNOWN_TOPOLOGY', 'routing topology ' + routingTopology + ' is outside the admitted set');
    }
    if (!Number.isSafeInteger(conductorCount) || conductorCount < 1 || conductorCount > HARNESS_LIMITS.conductorsPerBundle) {
      return refusal('INVALID_CONDUCTOR_COUNT', 'conductor count must be an integer between 1 and ' + HARNESS_LIMITS.conductorsPerBundle);
    }
    if (bundles.has(bundleId)) return refusal('DUPLICATE_BUNDLE', 'bundle ' + bundleId + ' is already registered');

    const bundle = {
      id: bundleId,
      label: bundleLabel,
      protection,
      routingTopology,
      conductorCount,
      conductors: [],
      attachmentPoints: [],
      registeredAt: now()
    };
    bundles.set(bundleId, bundle);
    record('BUNDLE_REGISTERED', { bundleId, bundleLabel, protection, routingTopology, conductorCount });
    return { ok: true, bundleId };
  }

  function addConductor({ bundleId, conductorId, gaugeMm2, signalType, shielding, lengthEstimateM }) {
    const bundle = bundles.get(bundleId);
    if (!bundle) return refusal('UNKNOWN_BUNDLE', 'bundle ' + bundleId + ' is not registered');
    if (!ident(conductorId)) return refusal('INVALID_CONDUCTOR_ID', 'conductor id must match the identity pattern');
    if (!finite(gaugeMm2, 0.05, 120)) {
      return refusal('INVALID_GAUGE', 'conductor gauge must be between 0.05 and 120 mm²');
    }
    if (!Object.values(CONDUCTOR_SIGNAL_TYPES).includes(signalType)) {
      return refusal('UNKNOWN_SIGNAL_TYPE', 'signal type ' + signalType + ' is outside the admitted set');
    }
    if (!['none', 'braided', 'foil', 'foil-plus-braided'].includes(shielding)) {
      return refusal('UNKNOWN_SHIELDING', 'shielding type ' + shielding + ' is outside the admitted set');
    }
    if (lengthEstimateM !== null && !finite(lengthEstimateM, 0.01, 10000)) {
      return refusal('INVALID_LENGTH_ESTIMATE', 'length estimate must be between 0.01 and 10000 metres or null');
    }
    if (bundle.conductors.some(c => c.id === conductorId)) {
      return refusal('DUPLICATE_CONDUCTOR', 'conductor ' + conductorId + ' is already declared in bundle ' + bundleId);
    }
    if (bundle.conductors.length >= bundle.conductorCount) {
      return refusal('BUNDLE_CAPACITY_EXCEEDED', 'bundle ' + bundleId + ' has reached its declared conductor count of ' + bundle.conductorCount);
    }

    const conductor = {
      id: conductorId,
      gaugeMm2,
      signalType,
      shielding,
      lengthEstimateM,
      declaredAt: now()
    };
    bundle.conductors.push(conductor);
    record('CONDUCTOR_ADDED', { bundleId, conductorId, gaugeMm2, signalType, shielding });
    return { ok: true, bundleId, conductorId };
  }

  function addAttachmentPoint({ bundleId, attachmentId, connectorId, positionX, positionY, positionZ }) {
    const bundle = bundles.get(bundleId);
    if (!bundle) return refusal('UNKNOWN_BUNDLE', 'bundle ' + bundleId + ' is not registered');
    if (!ident(attachmentId)) return refusal('INVALID_ATTACHMENT_ID', 'attachment id must match the identity pattern');
    if (connectorId && !connectors.has(connectorId)) {
      return refusal('UNKNOWN_CONNECTOR', 'connector ' + connectorId + ' is not registered');
    }
    if (!finite(positionX, -100, 100) || !finite(positionY, -100, 100) || !finite(positionZ, -100, 100)) {
      return refusal('INVALID_POSITION', 'position coordinates must be between -100 and 100 metres');
    }
    if (bundle.attachmentPoints.some(a => a.id === attachmentId)) {
      return refusal('DUPLICATE_ATTACHMENT', 'attachment point ' + attachmentId + ' is already declared in bundle ' + bundleId);
    }

    const attachment = {
      id: attachmentId,
      connectorId: connectorId || null,
      position: { xM: positionX, yM: positionY, zM: positionZ },
      declaredAt: now()
    };
    bundle.attachmentPoints.push(attachment);
    record('ATTACHMENT_POINT_ADDED', { bundleId, attachmentId, connectorId, positionX, positionY, positionZ });
    return { ok: true, bundleId, attachmentId };
  }

  function declareRoutingPath({ pathId, bundleId, fromAttachment, toAttachment, waypoints, estimatedLengthM }) {
    if (!ident(pathId)) return refusal('INVALID_PATH_ID', 'path id must match the identity pattern');
    if (!ident(bundleId)) return refusal('INVALID_BUNDLE_ID', 'bundle id must match the identity pattern');
    const bundle = bundles.get(bundleId);
    if (!bundle) return refusal('UNKNOWN_BUNDLE', 'bundle ' + bundleId + ' is not registered');
    if (!ident(fromAttachment) || !ident(toAttachment)) {
      return refusal('INVALID_ATTACHMENT_REFERENCE', 'from and to attachment ids must match the identity pattern');
    }
    if (!bundle.attachmentPoints.some(a => a.id === fromAttachment)) {
      return refusal('UNKNOWN_FROM_ATTACHMENT', 'attachment ' + fromAttachment + ' is not declared in bundle ' + bundleId);
    }
    if (!bundle.attachmentPoints.some(a => a.id === toAttachment)) {
      return refusal('UNKNOWN_TO_ATTACHMENT', 'attachment ' + toAttachment + ' is not declared in bundle ' + bundleId);
    }
    if (!Array.isArray(waypoints) || waypoints.length > 32) {
      return refusal('INVALID_WAYPOINTS', 'waypoints must be an array with at most 32 entries');
    }
    for (const wp of waypoints) {
      if (!finite(wp.xM, -100, 100) || !finite(wp.yM, -100, 100) || !finite(wp.zM, -100, 100)) {
        return refusal('INVALID_WAYPOINT', 'each waypoint must have xM, yM, zM coordinates between -100 and 100');
      }
    }
    if (estimatedLengthM !== null && !finite(estimatedLengthM, 0.01, 10000)) {
      return refusal('INVALID_LENGTH_ESTIMATE', 'estimated length must be between 0.01 and 10000 metres or null');
    }
    if (routingPaths.has(pathId)) return refusal('DUPLICATE_PATH', 'routing path ' + pathId + ' is already declared');

    const path = {
      id: pathId,
      bundleId,
      fromAttachment,
      toAttachment,
      waypoints: waypoints.map(wp => ({ xM: wp.xM, yM: wp.yM, zM: wp.zM })),
      estimatedLengthM,
      declaredAt: now()
    };
    routingPaths.set(pathId, path);
    record('ROUTING_PATH_DECLARED', { pathId, bundleId, fromAttachment, toAttachment, waypointCount: waypoints.length });
    return { ok: true, pathId };
  }

  function inventory() {
    return {
      bundleCount: bundles.size,
      connectorCount: connectors.size,
      routingPathCount: routingPaths.size,
      bundles: Array.from(bundles.values()).map(b => ({
        id: b.id,
        label: b.label,
        protection: b.protection,
        routingTopology: b.routingTopology,
        conductorCount: b.conductorCount,
        declaredConductors: b.conductors.length,
        attachmentPointCount: b.attachmentPoints.length
      })),
      connectors: Array.from(connectors.values()).map(c => ({
        id: c.id,
        type: c.type,
        pinCount: c.pinCount,
        assignedPins: c.pins.length
      })),
      routingPaths: Array.from(routingPaths.values()).map(p => ({
        id: p.id,
        bundleId: p.bundleId,
        fromAttachment: p.fromAttachment,
        toAttachment: p.toAttachment,
        waypointCount: p.waypoints.length
      }))
    };
  }

  function bundle(bundleId) {
    const bundle = bundles.get(bundleId);
    if (!bundle) return { ok: false, code: 'UNKNOWN_BUNDLE', reason: 'bundle ' + bundleId + ' is not registered' };
    return {
      ok: true,
      id: bundle.id,
      label: bundle.label,
      protection: bundle.protection,
      routingTopology: bundle.routingTopology,
      conductorCount: bundle.conductorCount,
      conductors: bundle.conductors.map(c => ({ ...c })),
      attachmentPoints: bundle.attachmentPoints.map(a => ({ ...a })),
      registeredAt: bundle.registeredAt
    };
  }

  function connector(connectorId) {
    const connector = connectors.get(connectorId);
    if (!connector) return { ok: false, code: 'UNKNOWN_CONNECTOR', reason: 'connector ' + connectorId + ' is not registered' };
    return {
      ok: true,
      id: connector.id,
      type: connector.type,
      pinCount: connector.pinCount,
      label: connector.label,
      pins: connector.pins.map(p => ({ ...p })),
      registeredAt: connector.registeredAt
    };
  }

  function routingPath(pathId) {
    const path = routingPaths.get(pathId);
    if (!path) return { ok: false, code: 'UNKNOWN_PATH', reason: 'routing path ' + pathId + ' is not declared' };
    return {
      ok: true,
      id: path.id,
      bundleId: path.bundleId,
      fromAttachment: path.fromAttachment,
      toAttachment: path.toAttachment,
      waypoints: path.waypoints.map(wp => ({ ...wp })),
      estimatedLengthM: path.estimatedLengthM,
      declaredAt: path.declaredAt
    };
  }

  function ledgerEntries() {
    return ledger.map(entry => ({ ...entry }));
  }

  return {
    schema: WIRE_HARNESS_SCHEMA,
    mode: WIRE_HARNESS_MODE,
    virtualOnly: true,
    registerConnector,
    assignPin,
    registerBundle,
    addConductor,
    addAttachmentPoint,
    declareRoutingPath,
    inventory,
    bundle,
    connector,
    routingPath,
    ledgerEntries
  };
}
