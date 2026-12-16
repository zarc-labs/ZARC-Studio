// W3-VIZ-CAM mission §8: camera rigs, animation, cinematic paths, sequence
// state machines, bookmarks, persistence, viewport sync, split layouts and
// capture sessions are pinned on a synthetic clock. Every pose is a pure
// function of the injected inputs; no hidden clock, no tolerance hiding.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_MODES, createCameraRig, SEAT_ANCHORS, INTERIOR_EYE, CAMERA_PRESETS,
  createCameraAnimator, createCinematicPath, SEQUENCE_STATES, createCinematicSequence,
  CAMERA_STATE_SCHEMA, serializeCameraState, deserializeCameraState, createBookmarkStore,
  VIEWPORT_SYNC_MODES, createViewportGroup, computeSplitLayout, CAPTURE_MODES,
  createCaptureSession} from '../lab/w3-camera-cinematic-systems.mjs';

const approx = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const VEH = {position: [10, 0, 20], yaw: Math.PI / 2, pitch: 0, roll: 0}; // heading -X... yaw 90deg

test('all eleven camera modes exist and unknown modes are refused', () => {
  assert.equal(CAMERA_MODES.length, 11);
  for (const mode of CAMERA_MODES) {
    const rig = createCameraRig(mode, {sensorId: 'front', pose: VEH});
    assert.equal(rig.mode, mode);
  }
  assert.throws(() => createCameraRig('telepathic'), /Unknown camera mode/);
});

test('orbit camera is deterministic, bounded and preset-seeded', () => {
  const rig = createCameraRig('orbit', {preset: 'chase'});
  const snap = rig.snapshot();
  assert.equal(snap.alpha, CAMERA_PRESETS.chase.alpha);
  assert.equal(snap.radius, CAMERA_PRESETS.chase.radius);
  const pose = rig.evaluate();
  assert.equal(pose.projection.type, 'perspective');
  // Updating beyond the bounds clamps instead of exploding.
  rig.update({beta: 100, radius: 1000});
  assert.ok(rig.snapshot().beta <= Math.PI - 0.04 + 1e-12);
  assert.equal(rig.snapshot().radius, 24);
  rig.update({alpha: -1000});
  assert.ok(rig.snapshot().alpha < -900);
  assert.throws(() => createCameraRig('orbit', {beta: 0}), /Invalid beta/);
});

test('free-flight integrates thrust on the synthetic clock exactly', () => {
  const rig = createCameraRig('free-flight', {position: [0, 0, 0], yaw: 0, pitch: 0, speed: 4});
  // Yaw 0 faces -Z: full forward thrust for 250 ms moves exactly 1 m along -Z.
  rig.update({forward: 1}, 250);
  const snap = rig.snapshot();
  approx(snap.position[2], -1);
  approx(snap.position[0], 0);
  // Zero thrust is a no-op; strafe right moves along -X (right = cross(up, forward)).
  rig.update({}, 1000);
  approx(rig.snapshot().position[2], -1);
  rig.update({strafe: 1}, 250);
  approx(rig.snapshot().position[0], -1);
  assert.throws(() => rig.update({forward: 1}, -5), /Invalid dtMs/);
  assert.throws(() => rig.update({forward: 2}, 10), /thrust.forward/);
});

test('first-person and seat rigs attach the eye to the declared anchors', () => {
  const fp = createCameraRig('first-person', {eyeOffset: [0, 1.6, 0]});
  const pose = fp.evaluate({pose: {position: [0, 0, 0], yaw: 0, pitch: 0}});
  approx(pose.position[1], 1.6);
  approx(pose.position[2], 0);
  // Driver seat: the anchor is the published interior eye point of viewport-cameras.
  const driver = createCameraRig('driver-seat', {vehicleKind: 'EV'});
  const seated = driver.evaluate({pose: {position: [0, 0, 0], yaw: 0, pitch: 0}});
  assert.deepEqual([...seated.position], [...INTERIOR_EYE.EV]);
  assert.deepEqual(SEAT_ANCHORS.driver, [-0.4, 1.24, 0.32]);
  // The anchor rotates with the vehicle: yaw 90deg maps +X of the body onto -Z... 
  const turned = driver.evaluate({pose: {position: [0, 0, 0], yaw: Math.PI / 2, pitch: 0}});
  // R_y(90deg) * (-0.4, 1.24, 0.32): x' = cos* lx + sin* lz = 0.32, z' = -sin* lx + cos* lz = 0.4
  approx(turned.position[0], 0.32, 1e-12);
  approx(turned.position[2], 0.4, 1e-12);
  approx(turned.position[1], 1.24);
  const passenger = createCameraRig('passenger', {vehicleKind: 'EV'});
  assert.equal(passenger.mode, 'passenger');
  assert.throws(() => createCameraRig('driver-seat', {vehicleKind: 'Tram'}), /Unknown vehicle kind/);
  assert.throws(() => fp.evaluate({}), /first-person pose/);
});

test('chase and follow converge on the vehicle deterministically', () => {
  const chase = createCameraRig('chase', {distance: 6, height: 2, responsiveness: 100});
  const ctx = {pose: {position: [0, 0, 0], yaw: 0, pitch: 0}};
  // Yaw 0: forward is -Z, so the chase point sits at +Z behind the vehicle.
  let snap = chase.snapshot();
  for (let i = 0; i < 200; i++) snap = chase.update(ctx, 10);
  approx(snap.position[0], 0, 1e-6);
  approx(snap.position[1], 2, 1e-6);
  approx(snap.position[2], 6, 1e-6);
  const follow = createCameraRig('follow', {standoff: 4, lagSeconds: 0.05});
  let fSnap = follow.snapshot();
  for (let i = 0; i < 100; i++) fSnap = follow.update(ctx, 10);
  approx(fSnap.position[2], 4, 1e-6); // first-order lag converges within the 1 s span
  assert.throws(() => chase.update(ctx, -1), /Invalid dtMs/);
});

test("bird's-eye, vehicle-mounted, sensor-mounted and orthographic rigs compute exact poses", () => {
  const birds = createCameraRig("bird's-eye", {altitude: 30});
  const top = birds.evaluate({center: [1, 2, 3]});
  approx(top.position[0], 1); approx(top.position[1], 32); approx(top.position[2], 3 + 1e-6);
  assert.deepEqual(top.up, [0, 0, -1]);
  const mounted = createCameraRig('vehicle-mounted', {anchor: [0, 2, 0], yawOffset: 0});
  const mountPose = mounted.evaluate({pose: {position: [5, 0, 5], yaw: 0, pitch: 0}});
  approx(mountPose.position[1], 2);
  // Sensor-mounted: the camera sits on the declared sensor anchor and follows its aim.
  const sensors = createCameraRig('sensor-mounted', {sensorId: 'frontCam'});
  const sensorCtx = {pose: {position: [0, 0, 0], yaw: 0, pitch: 0},
    sensorAnchors: [{id: 'frontCam', position: [0, 1.5, 2.2], yaw: 0, pitch: -0.2}]};
  const sensorPose = sensors.evaluate(sensorCtx);
  approx(sensorPose.position[1], 1.5);
  approx(sensorPose.position[2], 2.2);
  assert.equal(sensorPose.sensorId, 'frontCam');
  assert.throws(() => sensors.evaluate({pose: {position: [0, 0, 0], yaw: 0}, sensorAnchors: [{id: 'other', position: [0, 0, 0]}]}), /Unknown sensor anchor/);
  const ortho = createCameraRig('orthographic-engineering', {axis: 'front', width: 6, height: 4});
  const orthoPose = ortho.evaluate({focus: [0, 1, 0]});
  assert.equal(orthoPose.projection.type, 'orthographic');
  approx(orthoPose.projection.width, 6);
  approx(orthoPose.position[2], -8); // the eye keeps the front offset from the focus
  // A sensor-mounted rig without declared anchors refuses honestly at evaluation.
  const noAnchors = createCameraRig('sensor-mounted', {});
  assert.throws(() => noAnchors.evaluate({pose: {position: [0, 0, 0], yaw: 0}}), /Sensor anchors are required/);
});

test('camera animation interpolates deterministically and clamps outside the track', () => {
  const anim = createCameraAnimator({easing: 'linear', keyframes: [
    {tMs: 0, position: [0, 0, 0], target: [0, 0, 1]},
    {tMs: 1000, position: [10, 0, 0], target: [0, 0, 1]}]});
  const mid = anim.evaluate(500);
  approx(mid.position[0], 5);
  approx(mid.t, 500);
  assert.equal(anim.durationMs, 1000);
  // Clamping: before and after the track the pose is the endpoint pose.
  const before = anim.evaluate(-100);
  approx(before.position[0], 0);
  const after = anim.evaluate(5000);
  approx(after.position[0], 10);
  // Smooth easing puts the midpoint at the smoothstep value.
  const smooth = createCameraAnimator({keyframes: [
    {tMs: 0, position: [0, 0, 0], target: [0, 0, 1]},
    {tMs: 1000, position: [10, 0, 0], target: [0, 0, 1]}]});
  approx(smooth.evaluate(500).position[0], 5); // smoothstep(0.5) = 0.5
  approx(smooth.evaluate(250).position[0], 10 * 0.15625); // smoothstep(0.25)
  assert.throws(() => createCameraAnimator({keyframes: [{tMs: 0, position: [0, 0, 0], target: [0, 0, 1]}]}), /at least two/);
  assert.throws(() => createCameraAnimator({keyframes: [
    {tMs: 10, position: [0, 0, 0], target: [0, 0, 1]},
    {tMs: 10, position: [1, 0, 0], target: [0, 0, 1]}]}), /strictly increase/);
  assert.throws(() => createCameraAnimator({easing: 'bounce', keyframes: [
    {tMs: 0, position: [0, 0, 0], target: [0, 0, 1]},
    {tMs: 1, position: [1, 0, 0], target: [0, 0, 1]}]}), /Unknown easing/);
});

test('cinematic paths pass through their knots and travel at constant speed', () => {
  const waypoints = [
    {position: [0, 0, 0]}, {position: [10, 0, 0]}, {position: [20, 0, 5]}, {position: [30, 0, 0]}];
  const path = createCinematicPath({waypoints, samplesPerSegment: 64});
  assert.ok(path.totalLengthMeters > 30);
  // Knot distances are published; the pose at a knot is the waypoint.
  const knots = path.knotDistances;
  assert.equal(knots.length, waypoints.length);
  for (let i = 0; i < waypoints.length; i++) {
    const pose = path.poseAtDistance(knots[i]);
    approx(pose.position[0], waypoints[i].position[0], 1e-6);
    approx(pose.position[2], waypoints[i].position[2], 1e-6);
  }
  // Constant speed: equal time steps at 2 m/s advance equal arc lengths.
  const a = path.poseAtTime(1000, {speedMps: 2});
  const b = path.poseAtTime(2000, {speedMps: 2});
  const step = Math.hypot(b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]);
  assert.ok(step > 1.9 && step < 2.1, `constant-speed step ~2 m, got ${step}`);
  assert.throws(() => createCinematicPath({waypoints: [{position: [0, 0, 0]}]}), /at least two/);
  assert.throws(() => path.poseAtDistance(-1), /Invalid distance/);
  assert.throws(() => path.poseAtDistance(path.totalLengthMeters + 1), /Invalid distance/);
});

test('cinematic sequence runs a deterministic state machine on the synthetic clock', () => {
  const anim = createCameraAnimator({easing: 'linear', keyframes: [
    {tMs: 0, position: [0, 0, 0], target: [0, 0, 1]},
    {tMs: 1000, position: [10, 0, 0], target: [0, 0, 1]}]});
  const seq = createCinematicSequence({shots: [
    {id: 'intro', durationMs: 500, animator: anim},
    {id: 'outro', durationMs: 1000, animator: anim}]});
  assert.deepEqual([...SEQUENCE_STATES], ['idle', 'playing', 'paused', 'complete']);
  assert.equal(seq.snapshot().state, 'idle');
  assert.throws(() => seq.pause(0), /Cannot pause from idle/);
  seq.play(1000);
  let tick = seq.tick(1400);
  assert.equal(tick.state, 'playing');
  assert.equal(tick.shotId, 'intro');
  approx(tick.pose.position[0], 4); // 40% of the 1000 ms track
  seq.pause(1400);
  assert.equal(seq.snapshot().state, 'paused');
  tick = seq.tick(99999); // paused: the clock must not advance the shot
  assert.equal(tick.pose, null);
  seq.resume(2000);
  tick = seq.tick(2600); // 400 + 600 = 1000 ms: the 500 ms shot boundary is crossed
  assert.equal(tick.shotId, 'outro');
  tick = seq.tick(2900); // 800 ms into 'outro': the linear track sits at x = 8
  assert.equal(tick.shotId, 'outro');
  approx(tick.pose.position[0], 8);
  tick = seq.tick(5000); // past the end: complete, clamped at the last shot
  assert.equal(tick.state, 'complete');
  seq.stop();
  assert.equal(seq.snapshot().state, 'idle');
  assert.throws(() => createCinematicSequence({shots: [{id: 'x', durationMs: 10}]}), /path or an animator/);
});

test('camera state persists reproducibly with tamper detection', () => {
  const state = {position: [1.23456789, 2, 3], target: [0, 1, 0], up: [0, 1, 0],
    projection: {type: 'perspective', fovRadians: Math.PI / 3, aspect: 16 / 9, near: 0.1, far: 500}};
  const first = serializeCameraState(state);
  const second = serializeCameraState({...state});
  assert.equal(first, second, 'serialization is byte-stable');
  const parsed = JSON.parse(first);
  assert.equal(parsed.schema, CAMERA_STATE_SCHEMA);
  // Round-trip is exact to the published 1e-6 precision.
  const restored = deserializeCameraState(first);
  approx(restored.position[0], 1.234568, 1e-6);
  approx(restored.projection.far, 500);
  // Tampering with any field breaks the checksum.
  const tampered = JSON.parse(first);
  tampered.position[0] = 99;
  assert.throws(() => deserializeCameraState(JSON.stringify(tampered)), /checksum mismatch/);
  const tamperedChecksum = JSON.parse(first);
  tamperedChecksum.checksum = 'deadbeef';
  assert.throws(() => deserializeCameraState(JSON.stringify(tamperedChecksum)), /checksum mismatch/);
  assert.throws(() => deserializeCameraState('not json'), /not valid JSON/);
  assert.throws(() => deserializeCameraState(JSON.stringify({schema: 'other'})), /Unsupported camera state schema/);
  assert.throws(() => serializeCameraState({position: [0, 0, 0], target: [1, 0, 0], projection: {type: 'cylindrical'}}), /projection/);
});

test('bookmarks store, restore and remove validated camera states', () => {
  const store = createBookmarkStore();
  const state = {position: [0, 2, -8], target: [0, 1, 0], projection: {type: 'perspective'}};
  store.save('overview', state);
  store.save('detail', {position: [1, 1, 1], target: [0, 0, 0], projection: {type: 'orthographic', width: 2, height: 2}});
  assert.deepEqual(store.list(), ['detail', 'overview']);
  assert.equal(store.size(), 2);
  const restored = store.restore('overview');
  approx(restored.position[2], -8);
  assert.throws(() => store.save('', state), /Bookmark name/);
  assert.throws(() => store.restore('missing'), /Unknown bookmark/);
  assert.throws(() => store.remove('missing'), /Unknown bookmark/);
  assert.equal(store.remove('overview'), 1);
  // An invalid state never enters the store.
  assert.throws(() => store.save('bad', {position: [0, 0, 0], target: [0, 1, 0], projection: {type: 'weird'}}), /projection/);
  assert.equal(store.size(), 1);
});

test('viewport groups mirror the driver pose and keep a monotonic frame counter', () => {
  const rigA = createCameraRig('orbit', {alpha: 0, beta: 1, radius: 6, target: [0, 1, 0]});
  const rigB = createCameraRig('orbit', {alpha: 1, beta: 1, radius: 8, target: [0, 1, 0]});
  const group = createViewportGroup({viewports: [{id: 'main', rig: rigA}, {id: 'side', rig: rigB}], syncMode: 'mirror'});
  assert.deepEqual(group.viewportIds, ['main', 'side']);
  const first = group.tick(0);
  assert.equal(first.frameId, 1);
  const second = group.tick(16);
  assert.equal(second.frameId, 2);
  // Mirror mode: the non-driver viewport receives the driver's pose exactly.
  approx(second.poses.side.position[0], second.poses.main.position[0]);
  approx(second.poses.side.position[2], second.poses.main.position[2]);
  // Independent mode: each viewport evaluates its own rig.
  const independent = createViewportGroup({viewports: [{id: 'main', rig: rigA}, {id: 'side', rig: rigB}], syncMode: 'independent'});
  const indep = independent.tick(0);
  assert.notEqual(indep.poses.side.position[2], indep.poses.main.position[2]);
  assert.throws(() => createViewportGroup({viewports: [{id: 'a', rig: rigA}, {id: 'a', rig: rigB}]}), /Duplicate viewport id/);
  assert.throws(() => createViewportGroup({viewports: [{id: 'a'}]}), /needs a camera rig/);
  assert.throws(() => createViewportGroup({viewports: [{id: 'a', rig: rigA}], syncMode: 'quantum'}), /Unknown sync mode/);
  assert.throws(() => group.tick(0, {}, 'ghost'), /Unknown driver viewport/);
});

test('split layouts tile the canvas exactly without overlaps', () => {
  for (const panes of [1, 2, 4]) {
    for (const orientation of ['horizontal', 'vertical']) {
      const rects = computeSplitLayout({panes, orientation});
      assert.equal(rects.length, panes);
      const area = rects.reduce((acc, r) => acc + r.width * r.height, 0);
      approx(area, 1, 1e-12);
      // Pairwise overlap check on the closed rectangles (touching edges are fine).
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          assert.ok(overlapX <= 1e-12 || overlapY <= 1e-12, 'panes must not overlap in area');
        }
      }
    }
  }
  const quad = computeSplitLayout({panes: 4});
  assert.deepEqual(quad[0], {id: 'pane-0', x: 0, y: 0, width: 0.5, height: 0.5});
  assert.deepEqual(quad[3], {id: 'pane-3', x: 0.5, y: 0.5, width: 0.5, height: 0.5});
  assert.throws(() => computeSplitLayout({panes: 3}), /Unsupported pane count/);
  assert.throws(() => computeSplitLayout({panes: 2, orientation: 'diagonal'}), /Unknown split orientation/);
});

test('capture sessions schedule deterministic frames and never claim pixels', () => {
  const session = createCaptureSession({mode: 'frame-sequence', width: 1920, height: 1080, fps: 10, maxFrames: 5});
  assert.equal(session.snapshot().state, 'idle');
  assert.throws(() => session.stop(0), /Cannot stop capture while idle/);
  session.start(1000);
  assert.equal(session.snapshot().state, 'recording');
  // The frame clock is the caller's: at t=1000 the first slot is due.
  const f0 = session.requestFrame(1000, {position: [0, 0, 0], target: [1, 0, 0], projection: {type: 'perspective'}});
  assert.equal(f0.index, 0);
  assert.equal(f0.tMs, 0);
  assert.equal(f0.filename, 'frame-000001.png');
  assert.ok(f0.cameraStateChecksum && f0.cameraStateChecksum.length === 8);
  // Too early for the next slot (100 ms apart): refused, not fabricated.
  assert.equal(session.requestFrame(1050), null);
  const f1 = session.requestFrame(1100);
  assert.equal(f1.index, 1);
  assert.equal(f1.tMs, 100);
  // The cap is honest: after maxFrames the session returns null forever.
  for (let t = 1200; t <= 1600; t += 100) session.requestFrame(t);
  assert.equal(session.requestFrame(1700), null);
  const manifest = session.stop(1800);
  assert.equal(manifest.frameCount, 5);
  assert.equal(manifest.mode, 'frame-sequence');
  assert.match(manifest.manifestChecksum, /^[0-9a-f]{8}$/);
  // Identical schedules produce byte-identical manifests (deterministic export).
  const again = createCaptureSession({mode: 'frame-sequence', width: 1920, height: 1080, fps: 10, maxFrames: 5});
  again.start(1000);
  const state0 = {position: [0, 0, 0], target: [1, 0, 0], projection: {type: 'perspective'}};
  for (let i = 0; i < 5; i++) again.requestFrame(1000 + i * 100, i === 0 ? state0 : undefined);
  const manifest2 = again.stop(2000);
  assert.equal(manifest2.manifestChecksum, manifest.manifestChecksum);
  assert.deepEqual(manifest2.frames.map(f => f.filename), manifest.frames.map(f => f.filename));
  // Screenshot mode: exactly one frame, then the session is done.
  const shot = createCaptureSession({mode: 'screenshot'});
  shot.start(0);
  const s0 = shot.requestFrame(0);
  assert.equal(s0.filename, 'screenshot.png');
  assert.equal(shot.requestFrame(10), null);
  const shotManifest = shot.stop(10);
  assert.equal(shotManifest.frameCount, 1);
  assert.match(shotManifest.encodingNote, /browser runtime/);
  // Video mode: frames only — the encoding note is the honest PARTIAL claim.
  const video = createCaptureSession({mode: 'video', fps: 30});
  video.start(0);
  video.requestFrame(0);
  const videoManifest = video.stop(33);
  assert.match(videoManifest.encodingNote, /no video encoder/);
  assert.throws(() => createCaptureSession({mode: 'hologram'}), /Unknown capture mode/);
  assert.throws(() => createCaptureSession({fps: 0}), /Invalid fps/);
  assert.deepEqual([...CAPTURE_MODES], ['screenshot', 'video', 'frame-sequence']);
});