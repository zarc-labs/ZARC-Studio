// W3-VIZ-CAM (mission §7): engineering visualization — view modes, projections,
// exploded assemblies, cutaways, isolation, data overlays, sensor coverage,
// trajectories, collision geometry and measurement. Pure geometry and rules;
// the Babylon-facing helpers accept an engine module parameter so the exact
// same logic is testable against the installed Babylon.js NullEngine headlessly.
//
// HONESTY RULES ENFORCED HERE:
//  * every overlay declares its data provenance ('measured' | 'simulated' |
//    'estimated' | 'illustrative'); an 'illustrative' overlay is explicitly
//    flagged as a visual effect and never reported as computed data;
//  * stress and aerodynamic overlays require externally computed valid field
//    data — this product ships no stress solver and no CFD solver, and says so;
//  * 'photorealistic' view mode is an admitted candidate approximation: the
//    configuration-gated photorealistic stack (lab/render-config.mjs /
//    lab/render-features.mjs, merged with W1-RENDER) ships on main and the
//    live renderer carries a photorealistic view mode; it is a real-time
//    rasterizer approximation — never ray tracing, path tracing or GI, and
//    never certified photoreal imagery.
import {
  finiteNumber, vec3, vecAdd, vecSub, vecScale, vecDot, vecCross, vecLength, vecDistance,
  vecNormalize, vecLerp, clamp, smoothstep, yawPitchRollMatrix, forwardFromYawPitch,
  matIdentity, matMultiply, lookAtRH, perspectiveRH, orthoRH, transformPoint,
  transformDirection, ndcToScreen, catmullRom, fnv1aHex} from './w3-camera-math.mjs';

export {
  vecAdd, vecSub, vecScale, vecDot, vecCross, vecLength, vecDistance, vecNormalize,
  matIdentity, matMultiply, lookAtRH, perspectiveRH, orthoRH, transformPoint,
  transformDirection, ndcToScreen} from './w3-camera-math.mjs';

const fail = (message) => { throw new Error(message); };

// ---------------------------------------------------------------------------
// §7 view modes
// ---------------------------------------------------------------------------

export const SHADE_MODES = Object.freeze(['wireframe', 'solid', 'photorealistic', 'transparent', 'xray']);

// Honest per-mode status. operational reflects what the current tree can actually
// do; the configuration-gated photorealistic stack (W1-RENDER) is merged on main
// and the live renderer carries a photorealistic view mode.
export function shadeModeStatus(mode) {
  if (!SHADE_MODES.includes(mode)) fail(`Unknown shade mode: ${String(mode)}`);
  if (mode === 'photorealistic') {
    return Object.freeze({mode, operational: true,
      basis: 'candidate approximation: the configuration-gated photorealistic stack (render '
        + 'configurations, procedural sky, post-processes) is merged on main and the renderer '
        + 'ships a photorealistic view mode; material shading is solid PBR and the photorealistic '
        + 'stack is applied through the gated render configuration, not per-material flags. '
        + 'No ray tracing, path tracing or GI is operational in this product.'});
  }
  return Object.freeze({mode, operational: true, basis: 'material state computed and applied below; pinned numerically in tests'});
}

// Apply a shade mode to a Babylon material (any material exposing the standard
// state fields; validated, never guessed). Returns the applied state record so
// callers and tests can assert exactly what changed.
export function applyShadeMode(B, material, mode) {
  const status = shadeModeStatus(mode);
  if (!status.operational) fail(`Shade mode refused: ${status.reason}`);
  if (!material || typeof material !== 'object') fail('A material is required');
  const state = {mode};
  switch (mode) {
    case 'wireframe':
      material.wireframe = true;
      state.wireframe = true;
      break;
    case 'solid':
    case 'photorealistic':
      // Photorealistic material shading is solid PBR; the photorealistic stack
      // (sky, post-processes, quality configuration) is applied through the
      // gated render configuration in the renderer, not through per-material
      // flags. The state record says so explicitly.
      material.wireframe = false;
      material.alpha = 1;
      if (B && material.transparencyMode !== undefined) material.transparencyMode = B.Material?.MaterialModeOpaque ?? 0;
      state.wireframe = false;
      state.alpha = 1;
      if (mode === 'photorealistic') state.stack = 'configuration-gated candidate approximation';
      break;
    case 'transparent':
      material.wireframe = false;
      material.alpha = clampTransparent(material.__transparentAlpha ?? 0.35);
      if (B && material.transparencyMode !== undefined) material.transparencyMode = B.Material?.MaterialModeAlphablend ?? 2;
      state.wireframe = false;
      state.alpha = material.alpha;
      break;
    case 'xray':
      // X-ray: translucent shell plus unlit edge emphasis; depth-ordered so the
      // interior reads through the exterior. This is a rendering state, not a
      // physical transparency claim.
      material.wireframe = false;
      material.alpha = clampTransparent(material.__xrayAlpha ?? 0.18);
      if (B && material.transparencyMode !== undefined) material.transparencyMode = B.Material?.MaterialModeAlphablend ?? 2;
      if (material.emissiveColor && B?.Color3) material.emissiveColor = new B.Color3(0.25, 0.55, 0.9);
      state.wireframe = false;
      state.alpha = material.alpha;
      state.emissive = [0.25, 0.55, 0.9];
      break;
    default:
      fail(`Unhandled shade mode: ${mode}`);
  }
  return Object.freeze(state);
}

function clampTransparent(alpha) {
  return clamp(alpha, 0.02, 0.98);
}

// ---------------------------------------------------------------------------
// §7 projections and standard views
// ---------------------------------------------------------------------------

export const PROJECTION_MODES = Object.freeze(['perspective', 'orthographic']);

export function projectionMatrix(mode, params = {}) {
  if (!PROJECTION_MODES.includes(mode)) fail(`Unknown projection mode: ${String(mode)}`);
  if (mode === 'perspective') {
    return perspectiveRH(
      finiteNumber(params.fovRadians ?? Math.PI / 3, 'fovRadians', 1e-4, Math.PI - 1e-4),
      finiteNumber(params.aspect ?? 16 / 9, 'aspect', 1e-4, 1e4),
      finiteNumber(params.near ?? 0.1, 'near', 1e-4, 1e6),
      finiteNumber(params.far ?? 500, 'far', 0.1, 1e7));
  }
  return orthoRH(
    finiteNumber(params.width ?? 10, 'width', 1e-4, 1e6),
    finiteNumber(params.height ?? 6, 'height', 1e-4, 1e6),
    finiteNumber(params.near ?? 0.1, 'near', 1e-4, 1e6),
    finiteNumber(params.far ?? 500, 'far', 0.1, 1e7));
}

// The four orthographic engineering standard views. Each returns an exact,
// deterministic camera pose (position, target, up) plus the orthographic
// projection parameters; the numbers are pinned in tests.
export const STANDARD_VIEWS = Object.freeze(['top', 'front', 'rear', 'side']);

export function standardViewPose(view, options = {}) {
  if (!STANDARD_VIEWS.includes(view)) fail(`Unknown standard view: ${String(view)}`);
  const distance = finiteNumber(options.distance ?? 8, 'distance', 1, 1000);
  const height = finiteNumber(options.height ?? 1.2, 'height', -100, 100);
  const poses = Object.freeze({
    top: {position: [0, distance, 1e-6], target: [0, 0, 0], up: [0, 0, -1], projection: 'orthographic'},
    front: {position: [0, height, -distance], target: [0, height, 0], up: [0, 1, 0], projection: 'orthographic'},
    rear: {position: [0, height, distance], target: [0, height, 0], up: [0, 1, 0], projection: 'orthographic'},
    side: {position: [distance, height, 0], target: [0, height, 0], up: [0, 1, 0], projection: 'orthographic'}});
  const pose = poses[view];
  return Object.freeze({view, position: vec3(pose.position), target: vec3(pose.target),
    up: vec3(pose.up), projection: pose.projection,
    viewMatrix: lookAtRH(pose.position, pose.target, pose.up)});
}

// ---------------------------------------------------------------------------
// §7 exploded assembly
// ---------------------------------------------------------------------------

// Components: [{id, anchor:[x,y,z], explodeDistance?}]. The exploded layout
// moves each component radially away from the assembly centroid (or along a
// declared axis) by factor * explodeDistance. factor 0 is the identity; the
// mapping is linear in factor and strictly ordered in explodeDistance.
export function explodedLayout(components, options = {}) {
  if (!Array.isArray(components) || components.length === 0) fail('Exploded layout needs at least one component');
  const factor = finiteNumber(options.factor ?? 1, 'factor', 0, 3);
  const axis = options.axis ?? null;
  if (axis !== null) vec3(axis, 'axis');
  const ids = new Set();
  const anchors = components.map(c => {
    if (!c || typeof c.id !== 'string' || !c.id) fail('Every component needs an id');
    if (ids.has(c.id)) fail(`Duplicate component id: ${c.id}`);
    ids.add(c.id);
    return {id: c.id, anchor: vec3(c.anchor, `anchor of ${c.id}`),
      explodeDistance: finiteNumber(c.explodeDistance ?? 1, `explodeDistance of ${c.id}`, 0, 100)};
  });
  const centroid = vecScale(
    anchors.reduce((acc, c) => vecAdd(acc, c.anchor), [0, 0, 0]), 1 / anchors.length);
  const radial = axis ? vecNormalize(axis, 'axis') : null;
  return Object.freeze(anchors.map(c => {
    let direction;
    if (radial) direction = radial;
    else {
      const offset = vecSub(c.anchor, centroid);
      direction = vecLength(offset) < 1e-9 ? [0, 1, 0] : vecNormalize(offset);
    }
    const magnitude = factor * c.explodeDistance;
    return Object.freeze({id: c.id, anchor: c.anchor,
      explodedPosition: vecAdd(c.anchor, vecScale(direction, magnitude)),
      direction: Object.freeze(direction), magnitude});
  }));
}

// ---------------------------------------------------------------------------
// §7 cross-sectional cutaway
// ---------------------------------------------------------------------------

// A cutaway plane is a half-space: points with signed distance >= 0 are kept.
export function cutawayPlane(point, normal) {
  point = vec3(point, 'plane point');
  const n = vecNormalize(vec3(normal, 'plane normal'), 'plane normal');
  return Object.freeze({point, normal: n, d: -vecDot(n, point)});
}

export function planeSignedDistance(plane, p) {
  if (!plane || !Array.isArray(plane.normal)) fail('Invalid cutaway plane');
  p = vec3(p, 'point');
  return vecDot(plane.normal, p) + plane.d;
}

export function clipPoints(plane, points) {
  if (!Array.isArray(points)) fail('Invalid point list');
  return Object.freeze(points.map(p => vec3(p)).map(p => ({point: p, kept: planeSignedDistance(plane, p) >= 0})));
}

// Derive a cutaway plane from a bounding box: cut at `fraction` of the box
// extent along the given axis, keeping the negative side (so fraction 0 keeps
// everything, fraction 1 keeps nothing past the far face).
export function cutawayPlaneFromBox(min, max, axisIndex, fraction) {
  if (!Array.isArray(min) || !Array.isArray(max) || min.length !== 3 || max.length !== 3) fail('Invalid bounding box');
  finiteNumber(axisIndex, 'axisIndex', 0, 2);
  if (!Number.isInteger(axisIndex)) fail('axisIndex must be an integer');
  const f = finiteNumber(fraction, 'fraction', 0, 1);
  const axis = [0, 0, 0];
  axis[axisIndex] = 1;
  const point = [0, 0, 0];
  for (let i = 0; i < 3; i++) point[i] = min[i] + (max[i] - min[i]) * f;
  return cutawayPlane(point, vecScale(axis, -1)); // keep the negative side of the axis
}

// ---------------------------------------------------------------------------
// §7 component isolation
// ---------------------------------------------------------------------------

export function isolationPlan(components, isolated) {
  if (!Array.isArray(components) || components.length === 0) fail('Isolation needs at least one component');
  const ids = components.map(c => {
    if (!c || typeof c.id !== 'string' || !c.id) fail('Every component needs an id');
    return c.id;
  });
  const wanted = Array.isArray(isolated) ? isolated : [isolated];
  if (wanted.length === 0) fail('Isolation needs at least one component id');
  const wantedSet = new Set(wanted);
  for (const id of wanted) {
    if (typeof id !== 'string' || !ids.includes(id)) fail(`Unknown component id for isolation: ${String(id)}`);
  }
  return Object.freeze(ids.map(id => Object.freeze({id, visible: wantedSet.has(id)})));
}

// ---------------------------------------------------------------------------
// §7 data overlays with declared provenance
// ---------------------------------------------------------------------------

export const PROVENANCE = Object.freeze(['measured', 'simulated', 'estimated', 'illustrative']);

function requireProvenance(provenance, kind) {
  if (!PROVENANCE.includes(provenance)) {
    fail(`${kind} overlay requires declared provenance in ${PROVENANCE.join(', ')}; got ${String(provenance)}`);
  }
  return Object.freeze({provenance, isData: provenance !== 'illustrative'});
}

// Thermal overlay: map scalar temperature samples onto normalized bands and a
// declared color ramp. The ramp is a fixed, documented visualization mapping —
// the colors carry no physical meaning beyond the declared band.
export const THERMAL_BANDS = Object.freeze([
  {max: 0.2, color: [0.1, 0.2, 0.8], label: 'cold'},
  {max: 0.4, color: [0.1, 0.7, 0.9], label: 'cool'},
  {max: 0.6, color: [0.2, 0.8, 0.3], label: 'mild'},
  {max: 0.8, color: [0.95, 0.85, 0.15], label: 'warm'},
  {max: 1.0001, color: [0.9, 0.15, 0.1], label: 'hot'}]);

export function thermalBand(normalized) {
  finiteNumber(normalized, 'normalized', 0, 1);
  return THERMAL_BANDS.find(b => normalized <= b.max);
}

export function thermalOverlay(samples, options = {}) {
  const provenance = requireProvenance(options.provenance, 'thermal');
  if (!Array.isArray(samples) || samples.length === 0) fail('Thermal overlay needs samples');
  const range = options.range ?? null;
  if (range !== null) {
    if (!Array.isArray(range) || range.length !== 2 || range[0] >= range[1]) fail('Invalid thermal range');
    finiteNumber(range[0], 'range min'); finiteNumber(range[1], 'range max');
  }
  const values = samples.map((s, i) => {
    if (!s || typeof s !== 'object') fail(`Thermal sample ${i} is not an object`);
    const position = vec3(s.position, `thermal sample ${i} position`);
    const value = finiteNumber(s.value, `thermal sample ${i} value`);
    return {position, value};
  });
  const [min, max] = range ?? values.reduce((acc, s) => [Math.min(acc[0], s.value), Math.max(acc[1], s.value)], [Infinity, -Infinity]);
  const span = max - min;
  const points = Object.freeze(values.map(s => {
    const normalized = span > 0 ? (s.value - min) / span : 0.5;
    const band = thermalBand(normalized);
    return Object.freeze({position: s.position, value: s.value, normalized,
      band: band.label, color: Object.freeze(band.color.slice())});
  }));
  return Object.freeze({...provenance, kind: 'thermal', range: Object.freeze([min, max]), points,
    count: points.length,
    note: provenance.isData
      ? 'Values come from the declared data source; colors are the fixed visualization ramp.'
      : 'Illustrative effect: colors are NOT computed from physical data.'});
}

// Electrical distribution overlay: nodes carry a domain, links carry current
// capacity; the aggregate downstream load of each node is computed over the
// supply tree. Cycles and unknown references are refused, never guessed.
export function electricalOverlay(nodes, links, options = {}) {
  const provenance = requireProvenance(options.provenance, 'electrical');
  if (!Array.isArray(nodes) || nodes.length === 0) fail('Electrical overlay needs nodes');
  if (!Array.isArray(links)) fail('Electrical overlay needs links');
  const nodeMap = new Map();
  for (const n of nodes) {
    if (!n || typeof n.id !== 'string' || !n.id) fail('Every electrical node needs an id');
    if (nodeMap.has(n.id)) fail(`Duplicate electrical node: ${n.id}`);
    nodeMap.set(n.id, {id: n.id, domain: String(n.domain ?? 'generic'), position: vec3(n.position ?? [0, 0, 0], `position of ${n.id}`)});
  }
  const adjacency = new Map([...nodeMap.keys()].map(id => [id, []]));
  let totalCurrent = 0;
  for (const [i, l] of (links || []).entries()) {
    if (!l || typeof l.from !== 'string' || typeof l.to !== 'string') fail(`Electrical link ${i} is malformed`);
    if (!nodeMap.has(l.from) || !nodeMap.has(l.to)) fail(`Electrical link ${i} references an unknown node`);
    const current = finiteNumber(l.currentAmps ?? 0, `current of link ${i}`, 0, 2000);
    adjacency.get(l.from).push({to: l.to, currentAmps: current});
    totalCurrent += current;
  }
  // Downstream aggregate load via DFS with cycle refusal.
  const load = new Map();
  const visiting = new Set();
  function aggregate(id) {
    if (load.has(id)) return load.get(id);
    if (visiting.has(id)) fail(`Electrical distribution contains a cycle at ${id}`);
    visiting.add(id);
    let sum = 0;
    for (const edge of adjacency.get(id)) sum += edge.currentAmps + aggregate(edge.to);
    visiting.delete(id);
    load.set(id, sum);
    return sum;
  }
  const nodeResults = Object.freeze([...nodeMap.values()].map(n => Object.freeze({
    ...n, downstreamLoadAmps: aggregate(n.id)})));
  return Object.freeze({...provenance, kind: 'electrical', nodes: nodeResults,
    linkCount: (links || []).length, totalSourceCurrentAmps: totalCurrent,
    note: 'Downstream load is the computed sum over the supply tree; no load-flow solve is claimed.'});
}

// Communication network overlay: validate a topology (nodes on declared buses,
// links with bit rate) and compute per-bus statistics. No traffic simulation
// is claimed — geometry and inventory only.
export const BUS_TYPES = Object.freeze(['CAN', 'CAN-FD', 'LIN', 'FlexRay', 'Ethernet', 'MOST']);

export function networkOverlay(topology, options = {}) {
  const provenance = requireProvenance(options.provenance, 'communication network');
  if (!topology || !Array.isArray(topology.nodes) || !Array.isArray(topology.links)) {
    fail('Network overlay needs {nodes, links}');
  }
  const nodeMap = new Map();
  for (const n of topology.nodes) {
    if (!n || typeof n.id !== 'string' || !n.id) fail('Every network node needs an id');
    if (!BUS_TYPES.includes(n.bus)) fail(`Unknown bus type for ${n.id}: ${String(n.bus)}`);
    nodeMap.set(n.id, {id: n.id, bus: n.bus, position: vec3(n.position ?? [0, 0, 0], `position of ${n.id}`)});
  }
  const perBus = new Map();
  for (const n of nodeMap.values()) {
    perBus.set(n.bus, (perBus.get(n.bus) ?? 0) + 1);
  }
  let totalBitRate = 0;
  for (const [i, l] of topology.links.entries()) {
    if (!l || !nodeMap.has(l.from) || !nodeMap.has(l.to)) fail(`Network link ${i} is malformed`);
    totalBitRate += finiteNumber(l.bitRateBps ?? 0, `bit rate of link ${i}`, 0, 1e10);
  }
  return Object.freeze({...provenance, kind: 'network',
    nodes: Object.freeze([...nodeMap.values()]),
    linkCount: topology.links.length,
    nodesPerBus: Object.freeze(Object.fromEntries([...perBus.entries()].sort())),
    totalBitRateBps: totalBitRate});
}

// Signal-flow visualization: a directed graph rendered in flow order. Topological
// order is computed and cycles refused; each edge gets a direction segment.
export function signalFlow(edges, options = {}) {
  const provenance = requireProvenance(options.provenance ?? 'simulated', 'signal-flow');
  if (!Array.isArray(edges)) fail('Signal flow needs an edge list');
  const nodes = new Set();
  for (const [i, e] of edges.entries()) {
    if (!e || typeof e.from !== 'string' || typeof e.to !== 'string') fail(`Signal edge ${i} is malformed`);
    nodes.add(e.from); nodes.add(e.to);
  }
  const adjacency = new Map([...nodes].map(id => [id, []]));
  const indegree = new Map([...nodes].map(id => [id, 0]));
  for (const e of edges) {
    adjacency.get(e.from).push(e.to);
    indegree.set(e.to, indegree.get(e.to) + 1);
  }
  // Kahn topological sort — deterministic by insertion order of node names.
  const ordered = [...nodes].sort();
  const queue = ordered.filter(id => indegree.get(id) === 0);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const next of adjacency.get(id)) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (order.length !== nodes.size) fail('Signal flow contains a cycle; flow order is undefined');
  const rank = new Map(order.map((id, i) => [id, i]));
  return Object.freeze({...provenance, kind: 'signal-flow',
    flowOrder: Object.freeze(order),
    edges: Object.freeze(edges.map(e => Object.freeze({from: e.from, to: e.to,
      fromRank: rank.get(e.from), toRank: rank.get(e.to),
      forward: rank.get(e.from) < rank.get(e.to)}))),
    nodeCount: nodes.size});
}

// Software-service visualization: services with dependencies, dependency depth
// per service, cycles refused.
export function serviceVisualization(services, options = {}) {
  const provenance = requireProvenance(options.provenance ?? 'simulated', 'software-service');
  if (!Array.isArray(services) || services.length === 0) fail('Service visualization needs services');
  const map = new Map();
  for (const s of services) {
    if (!s || typeof s.id !== 'string' || !s.id) fail('Every service needs an id');
    if (map.has(s.id)) fail(`Duplicate service: ${s.id}`);
    map.set(s.id, {id: s.id, runtime: String(s.runtime ?? 'unknown'), dependsOn: []});
  }
  for (const s of services) {
    for (const dep of s.dependsOn ?? []) {
      if (!map.has(dep)) fail(`Service ${s.id} depends on unknown service ${dep}`);
      map.get(s.id).dependsOn.push(dep);
    }
  }
  const depth = new Map();
  function depthOf(id, stack) {
    if (depth.has(id)) return depth.get(id);
    if (stack.has(id)) fail(`Service dependency cycle at ${id}`);
    stack.add(id);
    const deps = map.get(id).dependsOn;
    const d = deps.length === 0 ? 0 : 1 + Math.max(...deps.map(dep => depthOf(dep, stack)));
    stack.delete(id);
    depth.set(id, d);
    return d;
  }
  const results = Object.freeze([...map.values()].map(s => Object.freeze({
    id: s.id, runtime: s.runtime, dependsOn: Object.freeze(s.dependsOn.slice()),
    depth: depthOf(s.id, new Set())})));
  return Object.freeze({...provenance, kind: 'software-service', services: results,
    maxDepth: Math.max(...results.map(s => s.depth))});
}

// Diagnostic fault overlay: faults with declared severity markers, sorted by
// severity then code. The vocabulary is fixed; unknown severities are refused.
export const FAULT_SEVERITIES = Object.freeze(['fatal', 'error', 'warning', 'info']);

export function faultOverlay(faults, options = {}) {
  const provenance = requireProvenance(options.provenance ?? 'measured', 'diagnostic fault');
  if (!Array.isArray(faults)) fail('Fault overlay needs a fault list');
  const markers = faults.map((f, i) => {
    if (!f || typeof f.code !== 'string' || !f.code) fail(`Fault ${i} needs a code`);
    if (!FAULT_SEVERITIES.includes(f.severity)) fail(`Unknown fault severity: ${String(f.severity)}`);
    const position = f.position === undefined ? null : vec3(f.position, `fault position of ${f.code}`);
    return Object.freeze({code: f.code, severity: f.severity, position,
      label: String(f.label ?? f.code)});
  });
  const rank = Object.fromEntries(FAULT_SEVERITIES.map((s, i) => [s, i]));
  const sorted = markers.slice().sort((a, b) => rank[a.severity] - rank[b.severity] || a.code.localeCompare(b.code));
  const counts = Object.fromEntries(FAULT_SEVERITIES.map(s => [s, markers.filter(m => m.severity === s).length]));
  return Object.freeze({...provenance, kind: 'diagnostic-fault', markers: Object.freeze(sorted), counts});
}

// Mechanical stress overlay: accepts an externally computed nodal stress field
// (6-component tensor or scalar) and computes von Mises magnitude. This product
// ships NO stress solver; the overlay is operational only when supplied with
// valid data of declared provenance, and refuses anything else.
export function stressOverlay(nodes, options = {}) {
  if (options.provenance === 'illustrative') {
    fail('Stress overlay refuses illustrative data: stress colors without computed stress are not engineering data');
  }
  const provenance = requireProvenance(options.provenance, 'mechanical stress');
  if (!Array.isArray(nodes) || nodes.length === 0) fail('Stress overlay needs nodal samples');
  const yieldStrength = finiteNumber(options.yieldStrengthMPa ?? 250, 'yieldStrengthMPa', 1, 10000);
  const points = Object.freeze(nodes.map((n, i) => {
    if (!n || typeof n !== 'object') fail(`Stress node ${i} is malformed`);
    const position = vec3(n.position, `position of stress node ${i}`);
    let vonMises;
    if (Array.isArray(n.tensor) && n.tensor.length === 6 && n.tensor.every(v => typeof v === 'number' && Number.isFinite(v))) {
      const [sxx, syy, szz, sxy, syz, sxz] = n.tensor;
      vonMises = Math.sqrt(0.5 * ((sxx - syy) ** 2 + (syy - szz) ** 2 + (szz - sxx) ** 2)
        + 3 * (sxy * sxy + syz * syz + sxz * sxz));
    } else if (typeof n.vonMisesMPa === 'number' && Number.isFinite(n.vonMisesMPa)) {
      vonMises = n.vonMisesMPa;
    } else {
      fail(`Stress node ${i} needs a 6-component tensor or vonMisesMPa`);
    }
    finiteNumber(vonMises, `von Mises of node ${i}`, 0, 1e6);
    return Object.freeze({position, vonMisesMPa: vonMises,
      utilization: vonMises / yieldStrength, yielded: vonMises >= yieldStrength});
  }));
  return Object.freeze({...provenance, kind: 'mechanical-stress',
    yieldStrengthMPa: yieldStrength, points,
    note: 'Field is externally computed (declared provenance); this product contains no stress solver. '
      + 'Von Mises magnitude and yield utilization are computed from the supplied data.'});
}

// Aerodynamic-flow visualization: integrate streamlines through an externally
// supplied vector field (RK2 midpoint). This product ships NO CFD solver; the
// overlay requires a valid field of declared provenance and refuses illustrative
// input. The field is evaluated as sample-point interpolation over a declared
// grid OR an analytic function supplied by the caller.
export function flowOverlay(options = {}) {
  if (options.provenance === 'illustrative') {
    fail('Flow overlay refuses illustrative data: streamlines without a computed flow field are not engineering data');
  }
  const provenance = requireProvenance(options.provenance, 'aerodynamic flow');
  const seeds = options.seeds;
  if (!Array.isArray(seeds) || seeds.length === 0) fail('Flow overlay needs seed points');
  const field = options.field;
  if (typeof field !== 'function') fail('Flow overlay needs a vector-field evaluation function');
  const steps = Math.round(finiteNumber(options.steps ?? 64, 'steps', 8, 512));
  const stepLength = finiteNumber(options.stepLength ?? 0.1, 'stepLength', 1e-4, 10);
  const lines = Object.freeze(seeds.map((seed, si) => {
    const points = [];
    let p = vec3(seed, `seed ${si}`);
    for (let step = 0; step < steps; step++) {
      const v1 = field(p);
      const dir1 = vecNormalize(v1, `field vector at seed ${si} step ${step}`);
      const mid = vecAdd(p, vecScale(dir1, stepLength / 2));
      const v2 = field(mid);
      const dir2 = vecNormalize(v2, `field vector at midpoint of seed ${si} step ${step}`);
      p = vecAdd(p, vecScale(dir2, stepLength));
      points.push(p);
    }
    return Object.freeze({seed: vec3(seed), points: Object.freeze(points)});
  }));
  return Object.freeze({...provenance, kind: 'aerodynamic-flow', lines,
    note: 'Field data is externally computed (declared provenance); this product contains no CFD solver. '
      + 'Streamlines are RK2 integrations of the supplied field.'});
}

// ---------------------------------------------------------------------------
// §7 sensor coverage
// ---------------------------------------------------------------------------

// Sensor: {position, yaw, pitch, fovHorizontalRad, fovVerticalRad, rangeM}.
// Coverage is computed against a ground plane y = groundY: the frustum footprint
// polygon and the fraction of a declared sample grid inside the cone and range.
export function sensorCoverage(sensor, options = {}) {
  if (!sensor || typeof sensor !== 'object') fail('Sensor coverage needs a sensor');
  const position = vec3(sensor.position, 'sensor position');
  const yaw = finiteNumber(sensor.yaw ?? 0, 'yaw', -1e4, 1e4);
  const pitch = finiteNumber(sensor.pitch ?? 0, 'pitch', -Math.PI / 2, Math.PI / 2);
  const fovH = finiteNumber(sensor.fovHorizontalRad ?? Math.PI / 3, 'fovHorizontalRad', 1e-4, Math.PI);
  const fovV = finiteNumber(sensor.fovVerticalRad ?? Math.PI / 4, 'fovVerticalRad', 1e-4, Math.PI);
  const range = finiteNumber(sensor.rangeM ?? 50, 'rangeM', 0.1, 10000);
  const groundY = finiteNumber(options.groundY ?? 0, 'groundY', -1000, 1000);
  const grid = options.grid ?? null; // {min:[x,z], max:[x,z], spacing}
  if (grid !== null && (!Array.isArray(grid.min) || !Array.isArray(grid.max) || grid.min.length !== 2 || grid.max.length !== 2)) {
    fail('Invalid coverage grid');
  }
  const spacing = grid ? finiteNumber(grid.spacing ?? 1, 'grid spacing', 1e-3, 100) : 0;
  const forward = forwardFromYawPitch(yaw, pitch);
  // Coverage test for a ground point: within range and within the horizontal and
  // vertical FOV of the sensor axis.
  function covered(point) {
    const delta = vecSub(point, position);
    const distance = vecLength(delta);
    if (distance > range || distance < 1e-9) return false;
    const dir = vecScale(delta, 1 / distance);
    const cosAxis = vecDot(dir, forward);
    if (cosAxis <= 0) return false;
    // Exact rectangular-cone test in the sensor frame:
    // A nadir/zenith sensor cannot use world-up as the reference; switch axes.
    const refUp = Math.abs(forward[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0];
    const right = vecNormalize(vecCross(refUp, forward), 'sensor right');
    const up = vecCross(forward, right);
    const x = Math.abs(vecDot(dir, right)) * distance;
    const y = Math.abs(vecDot(dir, up)) * distance;
    // Boundary tolerance: points exactly on the FOV edge count as covered
    // (floating-point projections of exact edges otherwise flicker off by 1e-16).
    const axial = vecDot(dir, forward) * distance;
    return x <= Math.tan(fovH / 2) * axial + 1e-9 && y <= Math.tan(fovV / 2) * axial + 1e-9;
  }
  let coveredCount = 0, totalCount = 0;
  if (grid) {
    for (let x = grid.min[0]; x <= grid.max[0] + 1e-9; x += spacing) {
      for (let z = grid.min[1]; z <= grid.max[1] + 1e-9; z += spacing) {
        totalCount++;
        if (covered([x, groundY, z])) coveredCount++;
      }
    }
  }
  return Object.freeze({sensor: Object.freeze({position, yaw, pitch, fovHorizontalRad: fovH,
    fovVerticalRad: fovV, rangeM: range}),
    forward: Object.freeze(forward), groundY,
    coveredCount, totalCount,
    coverageFraction: totalCount > 0 ? coveredCount / totalCount : null,
    isCovered: covered});
}

// ---------------------------------------------------------------------------
// §7 vehicle trajectory
// ---------------------------------------------------------------------------

// Pose samples: [{tMs, position:[x,y,z]}] with strictly increasing time.
// Computes the trajectory polyline, arc length, per-segment speeds and the
// Menger curvature at interior samples.
export function trajectoryGeometry(samples) {
  if (!Array.isArray(samples) || samples.length < 2) fail('Trajectory needs at least two samples');
  let lastT = -Infinity;
  const points = samples.map((s, i) => {
    if (!s || typeof s !== 'object') fail(`Trajectory sample ${i} is malformed`);
    const t = finiteNumber(s.tMs, `time of sample ${i}`, 0, 1e9);
    if (t <= lastT) fail(`Trajectory time must strictly increase (sample ${i})`);
    lastT = t;
    return {tMs: t, position: vec3(s.position, `position of sample ${i}`)};
  });
  const segments = [];
  let arcLength = 0;
  for (let i = 1; i < points.length; i++) {
    const dt = (points[i].tMs - points[i - 1].tMs) / 1000;
    const length = vecLength(vecSub(points[i].position, points[i - 1].position));
    arcLength += length;
    segments.push(Object.freeze({fromIndex: i - 1, toIndex: i, dtSeconds: dt,
      length, speedMps: dt > 0 ? length / dt : null}));
  }
  const curvature = points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return null;
    const a = points[i - 1].position, b = p.position, c = points[i + 1].position;
    const u = vecSub(b, a), v = vecSub(c, b), w = vecSub(c, a);
    const cross = vecCross(u, v);
    const denom = vecLength(u) * vecLength(v) * vecLength(w);
    return denom < 1e-12 ? 0 : 2 * vecLength(cross) / denom; // Menger curvature (1/m)
  });
  return Object.freeze({points: Object.freeze(points.map(p => p.position)),
    durationSeconds: (points[points.length - 1].tMs - points[0].tMs) / 1000,
    arcLengthMeters: arcLength, segments: Object.freeze(segments),
    curvaturePerMeter: Object.freeze(curvature)});
}

// ---------------------------------------------------------------------------
// §7 collision geometry
// ---------------------------------------------------------------------------

export function boundingBox(points) {
  if (!Array.isArray(points) || points.length === 0) fail('Bounding box needs points');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [i, p] of points.entries()) {
    const v = vec3(p, `point ${i}`);
    for (let k = 0; k < 3; k++) {
      if (v[k] < min[k]) min[k] = v[k];
      if (v[k] > max[k]) max[k] = v[k];
    }
  }
  return Object.freeze({min: Object.freeze(min), max: Object.freeze(max),
    center: Object.freeze([0, 1, 2].map(k => (min[k] + max[k]) / 2)),
    size: Object.freeze([0, 1, 2].map(k => max[k] - min[k]))});
}

export function aabbOverlap(a, b) {
  for (const box of [a, b]) {
    if (!box || !Array.isArray(box.min) || !Array.isArray(box.max)) fail('Invalid AABB');
  }
  for (let k = 0; k < 3; k++) {
    if (a.max[k] < b.min[k] || b.max[k] < a.min[k]) return false;
  }
  return true;
}

// Oriented box corners from center, half extents and yaw/pitch/roll.
export function obbCorners(center, halfExtents, orientation = {}) {
  const c = vec3(center, 'obb center');
  if (!Array.isArray(halfExtents) || halfExtents.length !== 3) fail('Invalid half extents');
  const h = halfExtents.map((e, i) => finiteNumber(e, `halfExtent[${i}]`, 1e-6, 1000));
  const m = yawPitchRollMatrix(orientation.yaw ?? 0, orientation.pitch ?? 0, orientation.roll ?? 0);
  const corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const local = [sx * h[0], sy * h[1], sz * h[2]];
    corners.push(Object.freeze([
      c[0] + m[0] * local[0] + m[1] * local[1] + m[2] * local[2],
      c[1] + m[3] * local[0] + m[4] * local[1] + m[5] * local[2],
      c[2] + m[6] * local[0] + m[7] * local[1] + m[8] * local[2]]));
  }
  return Object.freeze(corners);
}

export function sphereOverlap(a, b) {
  if (!a || !Array.isArray(a.center) || !b || !Array.isArray(b.center)) fail('Invalid sphere');
  const ra = finiteNumber(a.radius, 'radius', 0, 1e6);
  const rb = finiteNumber(b.radius, 'radius', 0, 1e6);
  return vecDistance(a.center, b.center) <= ra + rb;
}

// Slab-method ray/AABB intersection; returns {tNear, tFar} or null.
export function rayCastAabb(origin, direction, box) {
  const o = vec3(origin, 'ray origin');
  const d = vec3(direction, 'ray direction');
  if (vecLength(d) < 1e-9) fail('Degenerate ray direction');
  if (!box || !Array.isArray(box.min) || !Array.isArray(box.max)) fail('Invalid AABB');
  let tNear = -Infinity, tFar = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) {
      if (o[k] < box.min[k] || o[k] > box.max[k]) return null;
      continue;
    }
    let t1 = (box.min[k] - o[k]) / d[k];
    let t2 = (box.max[k] - o[k]) / d[k];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tNear = Math.max(tNear, t1);
    tFar = Math.min(tFar, t2);
    if (tNear > tFar) return null;
  }
  if (tFar < 0) return null;
  return Object.freeze({tNear: Math.max(tNear, 0), tFar});
}

// ---------------------------------------------------------------------------
// §7 distance and dimension measurement
// ---------------------------------------------------------------------------

export function measurePointToPoint(a, b) { return vecDistance(a, b); }

export function measurePointToPlane(plane, p) { return planeSignedDistance(plane, p); }

// Overall length/width/height of a point set (x/y/z extents), in declared units.
export function measureDimensions(points, options = {}) {
  const units = String(options.units ?? 'm');
  if (!['m', 'mm', 'cm'].includes(units)) fail(`Unsupported measurement unit: ${units}`);
  const box = boundingBox(points);
  return Object.freeze({units, length: box.size[0], width: box.size[2], height: box.size[1],
    boundingBox: box});
}

// Angle between two direction vectors, in degrees, validated non-degenerate.
export function measureAngleDegrees(a, b) {
  const ua = vecNormalize(a, 'angle vector a');
  const ub = vecNormalize(b, 'angle vector b');
  return Math.acos(clamp(vecDot(ua, ub), -1, 1)) * 180 / Math.PI;
}

export function measurePolylineLength(points) {
  if (!Array.isArray(points) || points.length < 2) fail('Polyline needs at least two points');
  let total = 0;
  for (let i = 1; i < points.length; i++) total += vecDistance(points[i - 1], points[i]);
  return total;
}