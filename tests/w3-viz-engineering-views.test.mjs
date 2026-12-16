// W3-VIZ-CAM mission §7: every engineering-visualization computation is pinned
// against hand-derived arithmetic. Overlays must declare provenance and refuse
// invalid or illustrative data; stress and flow overlays refuse to invent fields.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHADE_MODES, shadeModeStatus, applyShadeMode, PROJECTION_MODES, projectionMatrix,
  STANDARD_VIEWS, standardViewPose, explodedLayout, cutawayPlane, planeSignedDistance,
  clipPoints, cutawayPlaneFromBox, isolationPlan, PROVENANCE, THERMAL_BANDS, thermalBand,
  thermalOverlay, electricalOverlay, networkOverlay, signalFlow, serviceVisualization,
  FAULT_SEVERITIES, faultOverlay, stressOverlay, flowOverlay, sensorCoverage,
  trajectoryGeometry, boundingBox, aabbOverlap, obbCorners, sphereOverlap, rayCastAabb,
  measurePointToPoint, measurePointToPlane, measureDimensions, measureAngleDegrees,
  measurePolylineLength, transformPoint, lookAtRH} from '../lab/w3-viz-engineering-views.mjs';

const approx = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('shade modes are honestly gated: photorealistic is an admitted candidate approximation', () => {
  assert.deepEqual([...SHADE_MODES], ['wireframe', 'solid', 'photorealistic', 'transparent', 'xray']);
  const photo = shadeModeStatus('photorealistic');
  // The configuration-gated photorealistic stack (W1-RENDER) is merged on main and
  // the renderer carries a photorealistic view mode; the status must state the
  // approximation ceiling instead of the stale unmerged-branch refusal.
  assert.equal(photo.operational, true);
  assert.match(photo.basis, /candidate approximation/);
  assert.match(photo.basis, /gated render configuration/);
  assert.match(photo.basis, /No ray tracing, path tracing or GI/);
  assert.equal(photo.reason, undefined);
  for (const mode of ['wireframe', 'solid', 'transparent', 'xray']) {
    assert.equal(shadeModeStatus(mode).operational, true);
  }
  assert.throws(() => shadeModeStatus('nope'), /Unknown shade mode/);
  // Applying photorealistic computes solid PBR material state and records that the
  // photorealistic stack rides the render configuration, not per-material flags.
  const photoMaterial = {alpha: 0.5, wireframe: true};
  const applied = applyShadeMode(null, photoMaterial, 'photorealistic');
  assert.equal(photoMaterial.wireframe, false);
  assert.equal(photoMaterial.alpha, 1);
  assert.equal(applied.stack, 'configuration-gated candidate approximation');
  // A missing material is still refused honestly for every mode.
  assert.throws(() => applyShadeMode(null, null, 'photorealistic'), /A material is required/);
});

test('shade modes compute real material state on a bare material record', () => {
  const material = {alpha: 1, wireframe: false};
  const wire = applyShadeMode(null, material, 'wireframe');
  assert.equal(material.wireframe, true);
  assert.equal(wire.wireframe, true);
  const solid = applyShadeMode(null, material, 'solid');
  assert.equal(material.wireframe, false);
  assert.equal(material.alpha, 1);
  const transparent = applyShadeMode(null, material, 'transparent');
  assert.ok(material.alpha >= 0.02 && material.alpha <= 0.98);
  assert.equal(transparent.alpha, material.alpha);
  const xray = applyShadeMode(null, material, 'xray');
  assert.ok(xray.alpha < transparent.alpha, 'x-ray is more translucent than transparent');
  assert.ok(Array.isArray(xray.emissive));
  assert.throws(() => applyShadeMode(null, null, 'solid'), /material is required/);
});

test('projections compute the documented matrices and reject invalid parameters', () => {
  assert.deepEqual([...PROJECTION_MODES], ['perspective', 'orthographic']);
  const persp = projectionMatrix('perspective', {fovRadians: Math.PI / 2, aspect: 1, near: 1, far: 100});
  const near = transformPoint(persp, [0, 0, -1]);
  approx(near[2] / near[3], -1);
  const ortho = projectionMatrix('orthographic', {width: 4, height: 2, near: 1, far: 11});
  const edge = transformPoint(ortho, [2, 0, -6]);
  approx(edge[0] / edge[3], 1);
  assert.throws(() => projectionMatrix('cylindrical'), /Unknown projection mode/);
  assert.throws(() => projectionMatrix('perspective', {near: -1}), /Invalid near/);
});

test('standard views are exact deterministic orthographic poses', () => {
  assert.deepEqual([...STANDARD_VIEWS], ['top', 'front', 'rear', 'side']);
  const top = standardViewPose('top', {distance: 8});
  assert.deepEqual(top.position, [0, 8, 1e-6]);
  assert.equal(top.projection, 'orthographic');
  const front = standardViewPose('front', {distance: 8, height: 1.2});
  assert.deepEqual(front.position, [0, 1.2, -8]);
  const rear = standardViewPose('rear', {distance: 8, height: 1.2});
  assert.deepEqual(rear.position, [0, 1.2, 8]);
  const side = standardViewPose('side', {distance: 8, height: 1.2});
  assert.deepEqual(side.position, [8, 1.2, 0]);
  // The view matrix maps the target to (0, 0, -distance) in camera space.
  const cam = transformPoint(front.viewMatrix, front.target);
  approx(cam[0], 0, 1e-12); approx(cam[1], 0, 1e-12); approx(cam[2], -8, 1e-12);
  assert.throws(() => standardViewPose('diagonal'), /Unknown standard view/);
});

test('exploded layout is the identity at factor 0, linear and radially ordered', () => {
  const components = [
    {id: 'core', anchor: [0, 0, 0], explodeDistance: 2},
    {id: 'left', anchor: [-2, 0, 0], explodeDistance: 1},
    {id: 'right', anchor: [2, 0, 0], explodeDistance: 1}];
  const identity = explodedLayout(components, {factor: 0});
  for (const item of identity) {
    approx(item.explodedPosition[0], item.anchor[0]);
    approx(item.explodedPosition[1], item.anchor[1]);
    approx(item.explodedPosition[2], item.anchor[2]);
  }
  const full = explodedLayout(components, {factor: 1});
  // Centroid is (0,0,0): 'left' moves along -X by 1, 'right' along +X by 1,
  // 'core' sits at the centroid and uses the declared fallback direction +Y.
  const byId = Object.fromEntries(full.map(c => [c.id, c]));
  approx(byId.left.explodedPosition[0], -3);
  approx(byId.right.explodedPosition[0], 3);
  approx(byId.core.explodedPosition[1], 2);
  // Linearity in factor.
  const half = explodedLayout(components, {factor: 0.5});
  const halfLeft = half.find(c => c.id === 'left');
  approx(halfLeft.explodedPosition[0], -2.5);
  // Axis mode moves everything along the declared axis.
  const axial = explodedLayout(components, {factor: 1, axis: [0, 0, 1]});
  for (const item of axial) approx(item.explodedPosition[2], item.anchor[2] + item.magnitude);
  assert.throws(() => explodedLayout([], {}), /at least one component/);
  assert.throws(() => explodedLayout(components, {factor: 5}), /Invalid factor/);
  assert.throws(() => explodedLayout([{id: 'a', anchor: [0, 0, 0]}, {id: 'a', anchor: [1, 0, 0]}], {}), /Duplicate/);
});

test('cutaway planes compute signed half-space distances and box-derived cuts', () => {
  const plane = cutawayPlane([0, 0, 0], [1, 0, 0]); // keep x >= 0
  approx(planeSignedDistance(plane, [3, 9, 9]), 3);
  approx(planeSignedDistance(plane, [-3, 0, 0]), -3);
  approx(planeSignedDistance(plane, [0, 5, -5]), 0);
  const clipped = clipPoints(plane, [[1, 0, 0], [-1, 0, 0], [0, 0, 0]]);
  assert.deepEqual(clipped.map(c => c.kept), [true, false, true]);
  // The cut keeps the min side: x <= min + fraction*(max-min) along the axis.
  // A box cut at fraction 0.5 along X keeps the half x <= 1 (box 0..2).
  const cut = cutawayPlaneFromBox([0, 0, 0], [2, 2, 2], 0, 0.5);
  assert.deepEqual(clipPoints(cut, [[0.5, 0, 0], [1.5, 0, 0]]).map(c => c.kept), [true, false]);
  // fraction 1 keeps the whole box; fraction 0 keeps only the min face.
  const keepAll = cutawayPlaneFromBox([0, 0, 0], [2, 2, 2], 0, 1);
  assert.equal(clipPoints(keepAll, [[0, 0, 0], [2, 0, 0]]).every(c => c.kept), true);
  const keepMinFace = cutawayPlaneFromBox([0, 0, 0], [2, 2, 2], 0, 0);
  assert.equal(clipPoints(keepMinFace, [[0.1, 0, 0], [2, 0, 0], [5, 0, 0]]).every(c => !c.kept), true);
  assert.equal(clipPoints(keepMinFace, [[0, 0, 0]]).every(c => c.kept), true, 'the min face itself is kept');
  assert.throws(() => cutawayPlane([0, 0, 0], [0, 0, 0]), /degenerate/);
  assert.throws(() => cutawayPlaneFromBox([0, 0, 0], [2, 2, 2], 1.5, 0.5), /integer/);
});

test('component isolation produces an exact visibility plan and refuses unknown ids', () => {
  const components = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
  const plan = isolationPlan(components, 'b');
  assert.deepEqual(plan.map(p => [p.id, p.visible]), [['a', false], ['b', true], ['c', false]]);
  const multi = isolationPlan(components, ['a', 'c']);
  assert.deepEqual(multi.map(p => p.visible), [true, false, true]);
  assert.throws(() => isolationPlan(components, 'missing'), /Unknown component id/);
  assert.throws(() => isolationPlan(components, []), /at least one component id/);
});

test('thermal overlay maps declared ranges onto bands and flags illustrative data', () => {
  assert.deepEqual([...PROVENANCE], ['measured', 'simulated', 'estimated', 'illustrative']);
  const overlay = thermalOverlay([
    {position: [0, 0, 0], value: 0},
    {position: [1, 0, 0], value: 50},
    {position: [2, 0, 0], value: 100}], {provenance: 'measured', range: [0, 100]});
  assert.equal(overlay.isData, true);
  assert.deepEqual(overlay.range, [0, 100]);
  assert.equal(overlay.points[0].band, 'cold');
  assert.equal(overlay.points[1].band, 'mild');
  assert.equal(overlay.points[2].band, 'hot');
  approx(overlay.points[1].normalized, 0.5);
  assert.equal(thermalBand(0).label, 'cold');
  assert.equal(thermalBand(1).label, 'hot');
  const illustrative = thermalOverlay([{position: [0, 0, 0], value: 1}], {provenance: 'illustrative'});
  assert.equal(illustrative.isData, false);
  assert.match(illustrative.note, /NOT computed from physical data/);
  assert.throws(() => thermalOverlay([], {provenance: 'measured'}), /needs samples/);
  assert.throws(() => thermalOverlay([{position: [0, 0, 0], value: 1}]), /provenance/);
  assert.throws(() => thermalOverlay([{position: [0, 0, 0], value: NaN}], {provenance: 'measured'}), /Invalid/);
  assert.equal(THERMAL_BANDS.length, 5);
});

test('electrical overlay computes downstream load over the supply tree and refuses cycles', () => {
  const nodes = [{id: 'battery', position: [0, 0, 0]}, {id: 'fusion', position: [1, 0, 0]}, {id: 'motor', position: [2, 0, 0]}];
  const links = [{from: 'battery', to: 'fusion', currentAmps: 100}, {from: 'fusion', to: 'motor', currentAmps: 80}];
  const overlay = electricalOverlay(nodes, links, {provenance: 'simulated'});
  const byId = Object.fromEntries(overlay.nodes.map(n => [n.id, n]));
  approx(byId.battery.downstreamLoadAmps, 180); // 100 + (80 + 0)
  approx(byId.fusion.downstreamLoadAmps, 80);
  approx(byId.motor.downstreamLoadAmps, 0);
  approx(overlay.totalSourceCurrentAmps, 180);
  assert.throws(() => electricalOverlay(nodes, [{from: 'motor', to: 'battery', currentAmps: 1}, {from: 'battery', to: 'motor'}], {provenance: 'simulated'}), /cycle/);
  assert.throws(() => electricalOverlay(nodes, [{from: 'ghost', to: 'motor'}], {provenance: 'simulated'}), /unknown node/);
  assert.throws(() => electricalOverlay(nodes, [], {provenance: 'made-up'}), /provenance/);
});

test('network overlay inventories buses and refuses unknown bus types', () => {
  const overlay = networkOverlay({
    nodes: [{id: 'ecm', bus: 'CAN', position: [0, 0, 0]}, {id: 'icm', bus: 'CAN'}, {id: 'gw', bus: 'Ethernet'}],
    links: [{from: 'ecm', to: 'gw', bitRateBps: 1e8}, {from: 'icm', to: 'gw', bitRateBps: 5e5}]},
    {provenance: 'measured'});
  assert.deepEqual(overlay.nodesPerBus, {CAN: 2, Ethernet: 1});
  assert.equal(overlay.linkCount, 2);
  approx(overlay.totalBitRateBps, 1.005e8);
  assert.throws(() => networkOverlay({nodes: [{id: 'x', bus: 'TokenRing'}], links: []}, {provenance: 'measured'}), /Unknown bus type/);
});

test('signal flow computes topological order and refuses cycles', () => {
  const flow = signalFlow([
    {from: 'sensor', to: 'fusion'},
    {from: 'fusion', to: 'actuator'},
    {from: 'sensor', to: 'logger'}], {provenance: 'simulated'});
  assert.equal(flow.flowOrder[0], 'sensor');
  assert.equal(flow.nodeCount, 4); // sensor, fusion, actuator, logger
  assert.equal(new Set(flow.flowOrder).size, 4);
  const fusion = flow.edges.find(e => e.from === 'fusion');
  assert.equal(fusion.forward, true);
  assert.throws(() => signalFlow([{from: 'a', to: 'b'}, {from: 'b', to: 'a'}]), /cycle/);
});

test('service visualization computes dependency depth and refuses cycles', () => {
  const viz = serviceVisualization([
    {id: 'ui', dependsOn: ['api']},
    {id: 'api', dependsOn: ['auth', 'telemetry']},
    {id: 'auth'},
    {id: 'telemetry', dependsOn: ['auth']}], {provenance: 'simulated'});
  const byId = Object.fromEntries(viz.services.map(s => [s.id, s]));
  assert.equal(byId.ui.depth, 3); // ui -> api -> (auth|telemetry -> auth)
  assert.equal(byId.auth.depth, 0);
  assert.equal(byId.telemetry.depth, 1);
  assert.equal(viz.maxDepth, 3);
  assert.throws(() => serviceVisualization([{id: 'a', dependsOn: ['b']}, {id: 'b', dependsOn: ['a']}]), /cycle/);
  assert.throws(() => serviceVisualization([{id: 'a', dependsOn: ['ghost']}]), /unknown service/);
});

test('fault overlay sorts by severity and counts the fixed vocabulary', () => {
  const overlay = faultOverlay([
    {code: 'DTC-02', severity: 'warning'},
    {code: 'DTC-01', severity: 'fatal'},
    {code: 'DTC-03', severity: 'warning', position: [1, 2, 3]}], {provenance: 'measured'});
  assert.deepEqual(overlay.markers.map(m => m.code), ['DTC-01', 'DTC-02', 'DTC-03']);
  assert.deepEqual(overlay.counts, {fatal: 1, error: 0, warning: 2, info: 0});
  assert.equal(overlay.markers[2].position.length, 3);
  assert.throws(() => faultOverlay([{code: 'X', severity: 'catastrophic'}]), /Unknown fault severity/);
  assert.deepEqual([...FAULT_SEVERITIES], ['fatal', 'error', 'warning', 'info']);
});

test('stress overlay computes von Mises from supplied tensors and refuses invented fields', () => {
  // Uniaxial 100 MPa: tensor [100,0,0,0,0,0] -> von Mises exactly 100.
  const overlay = stressOverlay([{position: [0, 0, 0], tensor: [100, 0, 0, 0, 0, 0]}],
    {provenance: 'simulated', yieldStrengthMPa: 250});
  approx(overlay.points[0].vonMisesMPa, 100);
  approx(overlay.points[0].utilization, 0.4);
  assert.equal(overlay.points[0].yielded, false);
  // Pure shear 57.735 MPa -> von Mises = sqrt(3)*tau.
  const shear = stressOverlay([{position: [0, 0, 0], tensor: [0, 0, 0, 57.735, 0, 0]}], {provenance: 'measured'});
  approx(shear.points[0].vonMisesMPa, Math.sqrt(3) * 57.735, 1e-3);
  const yielded = stressOverlay([{position: [0, 0, 0], vonMisesMPa: 300}], {provenance: 'estimated', yieldStrengthMPa: 250});
  assert.equal(yielded.points[0].yielded, true);
  assert.match(overlay.note, /no stress solver/);
  assert.throws(() => stressOverlay([{position: [0, 0, 0]}], {provenance: 'simulated'}), /tensor or vonMisesMPa/);
  assert.throws(() => stressOverlay([{position: [0, 0, 0], tensor: [1, 2, 3]}], {provenance: 'simulated'}), /tensor or vonMisesMPa/);
  assert.throws(() => stressOverlay([{position: [0, 0, 0], vonMisesMPa: 1}], {provenance: 'illustrative'}), /refuses illustrative/);
  assert.throws(() => stressOverlay([{position: [0, 0, 0], vonMisesMPa: 1}], {}), /provenance/);
});

test('flow overlay integrates streamlines through a declared field and refuses invention', () => {
  // Uniform field along +X: streamlines are straight lines of constant direction.
  const uniform = flowOverlay({provenance: 'simulated', seeds: [[0, 0, 0], [0, 1, 0]],
    field: () => [1, 0, 0], steps: 10, stepLength: 0.5});
  assert.equal(uniform.lines.length, 2);
  const end = uniform.lines[0].points[uniform.lines[0].points.length - 1];
  approx(end[0], 5); approx(end[1], 0); approx(end[2], 0);
  // Rotational field (-y, x, 0): a seed on the unit circle stays on it (RK2 drift is small).
  const rotational = flowOverlay({provenance: 'simulated', seeds: [[1, 0, 0]],
    field: (p) => [-p[1], p[0], 0], steps: 64, stepLength: 0.1});
  const last = rotational.lines[0].points.at(-1);
  approx(Math.hypot(last[0], last[1]), 1, 1e-3);
  assert.match(rotational.note, /no CFD solver/);
  assert.throws(() => flowOverlay({provenance: 'illustrative', seeds: [[0, 0, 0]], field: () => [1, 0, 0]}), /refuses illustrative/);
  assert.throws(() => flowOverlay({provenance: 'simulated', seeds: [], field: () => [1, 0, 0]}), /seed points/);
  assert.throws(() => flowOverlay({provenance: 'simulated', seeds: [[0, 0, 0]]}), /vector-field/);
  assert.throws(() => flowOverlay({provenance: 'simulated', seeds: [[0, 0, 0]], field: () => [0, 0, 0], steps: 4}), /steps/);
});

test('sensor coverage computes cone membership and grid fractions exactly', () => {
  // Nadir camera 5 m up, 90deg x 90deg FOV, 10 m range: the ground directly below is covered.
  const sensor = {position: [0, 5, 0], yaw: 0, pitch: -Math.PI / 2, fovHorizontalRad: Math.PI / 2,
    fovVerticalRad: Math.PI / 2, rangeM: 10};
  const coverage = sensorCoverage(sensor, {groundY: 0, grid: {min: [-10, -10], max: [10, 10], spacing: 1}});
  assert.equal(coverage.isCovered([0, 0, 0]), true);
  assert.equal(coverage.isCovered([0, 0, 20]), false, 'beyond range');
  assert.equal(coverage.isCovered([0, 100, 0]), false, 'behind the sensor');
  // A rectangular 90deg x 90deg cone at 5 m altitude covers the square
  // [-5,5]x[-5,5] on the ground: 11x11 = 121 of the 21x21 = 441 grid points.
  assert.equal(coverage.totalCount, 441);
  assert.equal(coverage.coveredCount, 121);
  approx(coverage.coverageFraction, 121 / 441);
  // Horizontal sensor: everything below it is outside the forward cone.
  const horizontal = sensorCoverage({position: [0, 2, 0], yaw: 0, pitch: 0, rangeM: 50});
  assert.equal(horizontal.isCovered([0, 0, 0]), false);
  assert.equal(horizontal.isCovered([0, 2, -10]), true);
  assert.throws(() => sensorCoverage({position: [0, 5, 0], pitch: Math.PI}), /Invalid pitch/);
});

test('trajectory geometry computes arc length, speed and Menger curvature', () => {
  const straight = trajectoryGeometry([
    {tMs: 0, position: [0, 0, 0]},
    {tMs: 1000, position: [3, 0, 0]},
    {tMs: 2000, position: [6, 0, 0]}]);
  approx(straight.arcLengthMeters, 6);
  approx(straight.durationSeconds, 2);
  for (const seg of straight.segments) approx(seg.speedMps, 3); // 3 m over 1 s
  // Collinear samples have zero curvature.
  for (const k of straight.curvaturePerMeter) assert.ok(k === null || k === 0);
  // A unit-circle polyline: interior curvature approaches 1/r = 1.
  const circle = [];
  const r = 2, n = 64;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    circle.push({tMs: i * 100, position: [r * Math.cos(a), 0, r * Math.sin(a)]});
  }
  const traj = trajectoryGeometry(circle);
  const interior = traj.curvaturePerMeter.slice(1, -1);
  for (const k of interior) assert.ok(Math.abs(k - 0.5) < 0.02, `curvature ${k} ~ 1/2`);
  approx(traj.arcLengthMeters, 2 * Math.PI * r, 0.01);
  assert.throws(() => trajectoryGeometry([{tMs: 0, position: [0, 0, 0]}]), /at least two/);
  assert.throws(() => trajectoryGeometry([{tMs: 1, position: [0, 0, 0]}, {tMs: 1, position: [1, 0, 0]}]), /strictly increase/);
});

test('collision geometry computes bounds, overlaps and ray hits exactly', () => {
  const box = boundingBox([[0, 0, 0], [2, 4, 1], [-1, 2, 3]]);
  assert.deepEqual(box.min, [-1, 0, 0]);
  assert.deepEqual(box.max, [2, 4, 3]);
  assert.deepEqual(box.size, [3, 4, 3]);
  assert.deepEqual(box.center, [0.5, 2, 1.5]);
  const a = {min: [0, 0, 0], max: [2, 2, 2]};
  const b = {min: [1, 1, 1], max: [3, 3, 3]};
  const c = {min: [5, 5, 5], max: [6, 6, 6]};
  assert.equal(aabbOverlap(a, b), true);
  assert.equal(aabbOverlap(a, c), false);
  // Identity-oriented OBB corners are center +/- half extents.
  const corners = obbCorners([1, 2, 3], [1, 1, 1]);
  assert.equal(corners.length, 8);
  assert.ok(corners.every(p => p[0] >= 0 && p[0] <= 2 && p[1] >= 1 && p[1] <= 3 && p[2] >= 2 && p[2] <= 4));
  // Yaw 90deg swaps the X and Z extents of the corner set.
  const yawed = obbCorners([0, 0, 0], [2, 1, 1], {yaw: Math.PI / 2});
  const maxX = Math.max(...yawed.map(p => Math.abs(p[0])));
  const maxZ = Math.max(...yawed.map(p => Math.abs(p[2])));
  approx(maxX, 1, 1e-12); approx(maxZ, 2, 1e-12);
  assert.equal(sphereOverlap({center: [0, 0, 0], radius: 1}, {center: [2.5, 0, 0], radius: 1}), false); // 2.5 > 1+1
  assert.equal(sphereOverlap({center: [0, 0, 0], radius: 2}, {center: [1.5, 0, 0], radius: 1}), true);
  // Ray from (-5,0,0) along +X hits the unit box at t = 4 and leaves at t = 6.
  const hit = rayCastAabb([-5, 0, 0], [1, 0, 0], {min: [-1, -1, -1], max: [1, 1, 1]});
  approx(hit.tNear, 4); approx(hit.tFar, 6);
  // A parallel ray misses entirely.
  assert.equal(rayCastAabb([-5, 5, 0], [1, 0, 0], {min: [-1, -1, -1], max: [1, 1, 1]}), null);
  // A ray pointing away from the box has no positive hit.
  assert.equal(rayCastAabb([5, 0, 0], [1, 0, 0], {min: [-1, -1, -1], max: [1, 1, 1]}), null);
});

test('measurement computes exact distances, dimensions and angles', () => {
  approx(measurePointToPoint([0, 0, 0], [3, 4, 0]), 5);
  const plane = cutawayPlane([0, 0, 0], [0, 1, 0]);
  approx(measurePointToPlane(plane, [9, -2.5, 9]), -2.5);
  const dims = measureDimensions([[0, 0, 0], [3, 4, 1], [-1, 2, 0.5]], {units: 'm'});
  assert.equal(dims.units, 'm');
  approx(dims.length, 4); // x extent
  approx(dims.width, 1); // z extent
  approx(dims.height, 4); // y extent
  approx(measureAngleDegrees([1, 0, 0], [0, 1, 0]), 90);
  approx(measureAngleDegrees([1, 0, 0], [-1, 0, 0]), 180);
  approx(measurePolylineLength([[0, 0, 0], [3, 0, 0], [3, 4, 0]]), 7);
  assert.throws(() => measureDimensions([[0, 0, 0]], {units: 'furlong'}), /Unsupported measurement unit/);
  assert.throws(() => measureAngleDegrees([0, 0, 0], [1, 0, 0]), /degenerate/);
});