// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded deterministic rigid-body physics kernel (mission §15).

   Original in-house solver, chosen over external libraries for the reasons
   recorded in docs/adr/ADR-009-physics-solver-decision.md: the repository
   governance admits exactly one dependency (tools/graphics-dependency.mjs),
   WASM/native engines are blocked by the binary admission policy in
   tools/licence-policy.mjs, and the seeded fixed-step replay contract
   requires a solver whose arithmetic is fully deterministic and inspectable.

   Scope and honest limitations (all published, none qualified):
   - Dynamic bodies are spheres only. Static colliders are planes, axis-aligned
     boxes and one bilinear heightfield. No dynamic boxes, convex hulls,
     meshes or soft bodies.
   - Collision detection is discrete with a configurable sub-step count, plus
     a swept-volume continuous pass (S15-12): before every position integration
     a moving sphere whose per-step travel exceeds half its radius is swept
     against planes, AABB boxes (exact Minkowski ray casts), dynamic spheres
     (exact relative-motion quadratic) and the bilinear heightfield (a bounded
     sampled-and-bisected approximation, published). A swept hit stops the
     normal velocity component at the contact (restitution 0) and is recorded
     as a ccd event; rotational tunnelling and swept capsules are not covered.
   - Sequential-impulse solver with a fixed iteration count and a fixed
     contact order (body insertion order). Convergence is not guaranteed for
     large stacked stacks; the kernel is an educational fixture.
   - Semi-implicit (symplectic) Euler integration. Energy is not conserved by
     the integrator itself; restitution and friction are impulse-level models.
   - No sleeping, no joints solver stacks, no friction anisotropy.
   - Deterministic: pure arithmetic, no clock, no randomness, no iteration
     over unordered structures. Identical setups produce identical states. */

export const PHYSICS_KERNEL = 'zarc-physics-kernel/1';
export const GRAVITY_DEFAULT = 9.80665;

export const KERNEL_LIMITS = Object.freeze({
  maxBodies: 64,
  maxStaticColliders: 32,
  maxJoints: 16,
  maxTriggers: 32,
  maxIterations: 8,
  maxRaycastSteps: 512,
  maxContactsPerStep: 256,
  heightfieldColumns: 256,
  heightfieldRows: 256,
  heightfieldCellSizeM: [0.05, 50],
  heightfieldHeightM: [-50, 50],
  restitution: [0, 0.95],
  friction: [0, 2],
  bodyMassKg: [0.1, 50000],
  sphereRadiusM: [0.01, 20],
  gravityMps2: [-30, 30],
  positionCorrection: 0.4,
  restitutionSpeedThresholdMps: 0.5,
  stepMs: [1, 250]
});

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const vec = (v, name) => {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(n => typeof n === 'number' && Number.isFinite(n))) fail('Invalid vector: ' + name);
  return [v[0], v[1], v[2]];
};
const vec4 = (v, name) => {
  if (!Array.isArray(v) || v.length !== 4 || !v.every(n => typeof n === 'number' && Number.isFinite(n))) fail('Invalid vector: ' + name);
  return [v[0], v[1], v[2], v[3]];
};
const ident = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,63}$/.test(x);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.sqrt(dot(a, a));
const len4 = a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3]);
const norm = a => { const l = len(a); return l > 1e-12 ? scale(a, 1 / l) : [0, 1, 0]; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Rotate vector v by quaternion q = [x, y, z, w] (Hamilton, right-handed). */
function qRotate(q, v) {
  const [qx, qy, qz, qw] = q;
  const t = scale(cross([qx, qy, qz], v), 2);
  return add(v, add(scale(t, qw), cross([qx, qy, qz], t)));
}
/** Integrate quaternion by angular velocity w over dt; renormalize (bounded drift). */
function qIntegrate(q, w, dt) {
  const [qx, qy, qz, qw] = q;
  const hx = (w[0] * dt) / 2, hy = (w[1] * dt) / 2, hz = (w[2] * dt) / 2;
  const nq = [
    qx + (hx * qw + hy * qz - hz * qy),
    qy + (hy * qw + hz * qx - hx * qz),
    qz + (hz * qw + hx * qy - hy * qx),
    qw - (hx * qx + hy * qy + hz * qz)
  ];
  const l = len4(nq);
  if (l < 1e-12) fail('Quaternion degenerate');
  return nq.map(v => v / l);
}

/** Physical material: Coulomb friction coefficient and restitution.
 * Pair combination rule (published): friction = min of the pair, restitution = max. */
export function createMaterial({ id = 'default', friction = 0.8, restitution = 0 } = {}) {
  if (!ident(id)) fail('Invalid material id');
  if (!finite(friction, ...KERNEL_LIMITS.friction)) fail('Material friction outside published limits');
  if (!finite(restitution, ...KERNEL_LIMITS.restitution)) fail('Material restitution outside published limits');
  return Object.freeze({ id, friction, restitution });
}

const combine = (a, b) => Object.freeze({
  friction: Math.min(a?.friction ?? 0.8, b?.friction ?? 0.8),
  restitution: Math.max(a?.restitution ?? 0, b?.restitution ?? 0)
});

/** Dynamic rigid body. shape: {kind:'sphere', radiusM}. Inertia defaults to a
 * solid-sphere diagonal 2/5 m r² and may be overridden with an explicit
 * diagonal body-frame inertia (kg m²). Orientation is a unit quaternion. */
export function createBody({
  id, shape, mass, position = [0, 0, 0], velocity = [0, 0, 0], angularVelocity = [0, 0, 0],
  quaternion = [0, 0, 0, 1], inertia = null, material = null, force = [0, 0, 0], torque = [0, 0, 0]
} = {}) {
  if (!ident(id)) fail('Invalid body id');
  if (!shape || shape.kind !== 'sphere' || !finite(shape.radiusM, ...KERNEL_LIMITS.sphereRadiusM)) fail('Only spherical dynamic shapes are admitted by this kernel');
  if (!finite(mass, ...KERNEL_LIMITS.bodyMassKg)) fail('Body mass outside published limits');
  const pos = vec(position, 'position'), vel = vec(velocity, 'velocity'), ang = vec(angularVelocity, 'angularVelocity');
  const q = vec4(quaternion, 'quaternion');
  if (Math.abs(len4(q) - 1) > 1e-6) fail('Quaternion must be unit length');
  let diag;
  if (inertia === null) {
    const i = 0.4 * mass * shape.radiusM * shape.radiusM;
    diag = [i, i, i];
  } else {
    if (!Array.isArray(inertia) || inertia.length !== 3 || !inertia.every(v => finite(v, 1e-6, 1e7))) fail('Invalid diagonal inertia');
    diag = [...inertia];
  }
  return {
    id, kind: 'dynamic', shape: Object.freeze({ kind: 'sphere', radiusM: shape.radiusM }), mass, invMass: 1 / mass,
    inertiaDiagonal: diag, invInertiaDiagonal: diag.map(v => 1 / v),
    position: pos, velocity: vel, angularVelocity: ang, quaternion: q,
    force: vec(force, 'force'), torque: vec(torque, 'torque'), material
  };
}

/** Bilinear heightfield terrain. heights are row-major [row * columns + col],
 * metres, row 0 at originZ, column 0 at originX. */
export function createHeightfield({ id = 'terrain', originX = 0, originZ = 0, cellSizeM = 1, columns, rows, heights } = {}) {
  if (!ident(id)) fail('Invalid heightfield id');
  if (!Number.isSafeInteger(columns) || columns < 2 || columns > KERNEL_LIMITS.heightfieldColumns) fail('Heightfield columns outside published limits');
  if (!Number.isSafeInteger(rows) || rows < 2 || rows > KERNEL_LIMITS.heightfieldRows) fail('Heightfield rows outside published limits');
  if (!finite(cellSizeM, ...KERNEL_LIMITS.heightfieldCellSizeM)) fail('Heightfield cell size outside published limits');
  if (!Array.isArray(heights) || heights.length !== columns * rows) fail('Heightfield heights length must equal columns * rows');
  if (!heights.every(h => finite(h, ...KERNEL_LIMITS.heightfieldHeightM))) fail('Heightfield height outside published limits');
  if (!finite(originX, -1e5, 1e5) || !finite(originZ, -1e5, 1e5)) fail('Heightfield origin outside published limits');
  return Object.freeze({ id, kind: 'heightfield', originX, originZ, cellSizeM, columns, rows, heights: Object.freeze([...heights]) });
}

/** Height (m) and surface normal of the heightfield at a world (x, z).
 * Outside the grid the edge height is extrapolated flat (published behaviour). */
export function heightfieldSample(field, x, z) {
  const fx = clamp((x - field.originX) / field.cellSizeM, 0, field.columns - 1);
  const fz = clamp((z - field.originZ) / field.cellSizeM, 0, field.rows - 1);
  const c0 = Math.min(Math.floor(fx), field.columns - 2), r0 = Math.min(Math.floor(fz), field.rows - 2);
  const tx = fx - c0, tz = fz - r0;
  const h = (c, r) => field.heights[r * field.columns + c];
  const h00 = h(c0, r0), h10 = h(c0 + 1, r0), h01 = h(c0, r0 + 1), h11 = h(c0 + 1, r0 + 1);
  const height = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  const dx = ((h10 - h00) * (1 - tz) + (h11 - h01) * tz) / field.cellSizeM;
  const dz = ((h01 - h00) * (1 - tx) + (h11 - h10) * tx) / field.cellSizeM;
  return { height, normal: norm([-dx, 1, -dz]) };
}

/** Static plane collider: points with dot(normal, p) = offset are on the plane. */
export function createStaticPlane({ id = 'plane', normal = [0, 1, 0], offset = 0, material = null } = {}) {
  if (!ident(id)) fail('Invalid plane id');
  const n = norm(vec(normal, 'normal'));
  if (!finite(offset, -1e5, 1e5)) fail('Invalid plane offset');
  return Object.freeze({ id, kind: 'plane', normal: n, offset, material });
}

/** Static axis-aligned box collider. */
export function createStaticBox({ id = 'box', min, max, material = null } = {}) {
  if (!ident(id)) fail('Invalid box id');
  const lo = vec(min, 'box min'), hi = vec(max, 'box max');
  if (lo.some((v, i) => v > hi[i])) fail('Box min must not exceed max');
  return Object.freeze({ id, kind: 'box', min: lo, max: hi, material });
}

/** Trigger volume: sphere or AABB. Overlap is reported as enter/exit events;
 * triggers never apply forces. */
export function createTrigger({ id, kind, center = [0, 0, 0], radiusM = 1, halfExtentsM = [1, 1, 1] } = {}) {
  if (!ident(id)) fail('Invalid trigger id');
  const c = vec(center, 'trigger center');
  if (kind === 'sphere') {
    if (!finite(radiusM, 0.01, 1000)) fail('Trigger radius outside published limits');
    return Object.freeze({ id, kind: 'sphere', center: c, radiusM });
  }
  if (kind === 'aabb') {
    const h = vec(halfExtentsM, 'trigger half extents');
    if (!h.every(v => finite(v, 0.01, 1000))) fail('Trigger half extents outside published limits');
    return Object.freeze({ id, kind: 'aabb', center: c, halfExtents: h });
  }
  fail('Unknown trigger kind');
}

export function triggerContains(trigger, position) {
  const p = vec(position, 'position');
  if (trigger.kind === 'sphere') return len(sub(p, trigger.center)) <= trigger.radiusM;
  return trigger.center.every((c, i) => Math.abs(p[i] - c) <= trigger.halfExtents[i]);
}

/** Joint: 'distance' holds two anchor points at a rest length; 'hinge' locks a
 * point-to-point anchor pair and preserves only the angular velocity component
 * along the declared axis (a published simplification of a revolute joint). */
export function createJoint({ id, kind, bodyA, bodyB, anchorA = [0, 0, 0], anchorB = [0, 0, 0], lengthM = 1, axis = [0, 1, 0] } = {}) {
  if (!ident(id)) fail('Invalid joint id');
  if (!['distance', 'hinge'].includes(kind)) fail('Unknown joint kind');
  const a = vec(anchorA, 'anchorA'), b = vec(anchorB, 'anchorB');
  if (!finite(lengthM, 0.01, 1000)) fail('Joint length outside published limits');
  const ax = norm(vec(axis, 'axis'));
  return Object.freeze({ id, kind, bodyA, bodyB, anchorA: a, anchorB: b, lengthM, axis: ax });
}

/** The physics world. One heightfield per world is admitted. */
export function createWorld({ gravity = [0, -GRAVITY_DEFAULT, 0] } = {}) {
  const g = vec(gravity, 'gravity');
  if (g[1] < KERNEL_LIMITS.gravityMps2[0] || g[1] > KERNEL_LIMITS.gravityMps2[1]) fail('Gravity outside published limits');
  const bodies = [], statics = [], joints = [], triggers = [];
  const bodyIndex = new Map();
  let heightfield = null;
  const triggerState = new Map();

  const world = {
    get gravity() { return [...g]; },
    addBody(body) {
      if (bodies.length >= KERNEL_LIMITS.maxBodies) fail('Body limit exceeded');
      if (bodyIndex.has(body.id)) fail('Duplicate body id');
      if (typeof body.id !== 'string' || body.kind !== 'dynamic') fail('Invalid body');
      bodies.push(body); bodyIndex.set(body.id, body);
      return body;
    },
    addStaticCollider(collider) {
      if (statics.length >= KERNEL_LIMITS.maxStaticColliders) fail('Static collider limit exceeded');
      if (!collider || !['plane', 'box'].includes(collider.kind) || statics.some(s => s.id === collider.id)) fail('Invalid or duplicate static collider');
      statics.push(collider);
      return collider;
    },
    setHeightfield(field) {
      if (field !== null && (!field || field.kind !== 'heightfield')) fail('Invalid heightfield');
      heightfield = field;
      return field;
    },
    addJoint(joint) {
      if (joints.length >= KERNEL_LIMITS.maxJoints) fail('Joint limit exceeded');
      if (!joint || joints.some(j => j.id === joint.id)) fail('Invalid or duplicate joint');
      if (!bodyIndex.has(joint.bodyA) || !bodyIndex.has(joint.bodyB) || joint.bodyA === joint.bodyB) fail('Joint must connect two distinct world bodies');
      joints.push(joint);
      return joint;
    },
    addTrigger(trigger) {
      if (triggers.length >= KERNEL_LIMITS.maxTriggers) fail('Trigger limit exceeded');
      if (!trigger || triggers.some(t => t.id === trigger.id)) fail('Invalid or duplicate trigger');
      triggers.push(trigger); triggerState.set(trigger.id, false);
      return trigger;
    },
    /** Ground height/normal at (x, z); null when no heightfield is set. */
    ground(x, z) { return heightfield ? heightfieldSample(heightfield, x, z) : null; },
    /**
     * Swept-sphere continuous cast (S15-12): earliest time-of-impact fraction
     * t in [0, maxT] for a sphere of radiusM travelling from `position` by
     * `displacement`. Exact analytic tests against planes (signed-distance
     * linear solve), AABB boxes (Minkowski-expanded slab ray cast) and dynamic
     * spheres (relative-motion quadratic). The bilinear heightfield is tested
     * by bounded sampling along the sweep with bisection refinement — a
     * published approximation, not an exact bilinear-surface solve. Dynamic
     * bodies other than the source are swept with their own step displacement.
     */
    sweptSphereCast({ position, displacement, radiusM, excludeBodyId = null, others = null, maxT = 1 } = {}) {
      const p0 = vec(position, 'cast position'), d = vec(displacement, 'cast displacement');
      if (!finite(radiusM, ...KERNEL_LIMITS.sphereRadiusM)) fail('Cast radius outside published limits');
      if (!finite(maxT, 0, 4)) fail('Cast time bound outside published limits');
      let best = null;
      const consider = (t, normal, colliderId, bodyId) => {
        if (Number.isFinite(t) && t >= 0 && t <= maxT && (!best || t < best.t - 1e-12)) best = { hit: true, t, normal, colliderId, bodyId, point: add(p0, scale(d, t)) };
      };
      for (const s of statics) {
        if (s.kind === 'plane') {
          const denom = dot(s.normal, d);
          if (denom < -1e-12) {
            const t = (s.offset + radiusM - dot(s.normal, p0)) / denom;
            consider(t, scale(s.normal, -1), s.id, null);
          }
        } else {
          // Minkowski sum: expanded AABB slab ray cast against the sphere centre path.
          let tmin = -Infinity, tmax = Infinity, entryAxis = -1, entrySign = 1;
          for (let i = 0; i < 3; i++) {
            const lo = s.min[i] - radiusM, hi = s.max[i] + radiusM;
            if (Math.abs(d[i]) < 1e-12) {
              if (p0[i] < lo || p0[i] > hi) { tmin = Infinity; break; }
              continue;
            }
            let t0 = (lo - p0[i]) / d[i], t1 = (hi - p0[i]) / d[i], sign = 1;
            if (t0 > t1) { [t0, t1] = [t1, t0]; sign = -1; }
            if (t0 > tmin) { tmin = t0; entryAxis = i; entrySign = sign; }
            tmax = Math.min(tmax, t1);
          }
          if (tmin <= tmax && entryAxis >= 0 && tmin > 0) {
            consider(tmin, [entryAxis === 0 ? entrySign : 0, entryAxis === 1 ? entrySign : 0, entryAxis === 2 ? entrySign : 0], s.id, null);
          }
        }
      }
      // Dynamic sphere pairs: exact relative-motion quadratic. Callers may
      // pass the other bodies' step displacements (`others`); by default the
      // other spheres are treated as static for the cast (published).
      const otherDisp = new Map((Array.isArray(others) ? others : []).map(o => [o.id, vec(o.displacement, 'other displacement')]));
      for (const b of bodies) {
        if (b.id === excludeBodyId) continue;
        const e = otherDisp.get(b.id) ?? [0, 0, 0];
        const w = sub(p0, b.position), u = sub(d, e);
        const R = radiusM + b.shape.radiusM;
        const a = dot(u, u), bq = 2 * dot(w, u), c = dot(w, w) - R * R;
        if (c < 0) continue; // already overlapping: the discrete contact path owns it
        if (a < 1e-18) continue;
        const disc = bq * bq - 4 * a * c;
        if (disc < 0) continue;
        const t = (-bq - Math.sqrt(disc)) / (2 * a);
        if (t < 0) continue;
        const hit = add(p0, scale(d, t));
        // Solver convention (matching the discrete pair path): the normal points
        // from the swept body INTO the other collider.
        consider(t, norm(sub(b.position, hit)), null, b.id);
      }
      if (heightfield) {
        // Bounded sampled sweep with bisection refinement (published approximation).
        const samples = KERNEL_LIMITS.maxRaycastSteps;
        let prevT = 0, prevF = null;
        for (let i = 0; i <= samples; i++) {
          const t = (i / samples) * maxT;
          const p = add(p0, scale(d, t));
          const g = heightfieldSample(heightfield, p[0], p[2]);
          const f = p[1] - g.height - radiusM;
          if (f <= 0) {
            let lo = prevT, hi = t;
            for (let it = 0; it < 32; it++) {
              const mid = (lo + hi) / 2;
              const pm = add(p0, scale(d, mid));
              const gm = heightfieldSample(heightfield, pm[0], pm[2]);
              if (pm[1] - gm.height - radiusM <= 0) hi = mid; else lo = mid;
            }
            const hit = add(p0, scale(d, hi));
            const gh = heightfieldSample(heightfield, hit[0], hit[2]);
            consider(hi, scale(gh.normal, -1), heightfield.id, null);
            break;
          }
          prevT = t; prevF = f;
        }
        void prevF;
      }
      return best ?? { hit: false, t: null, normal: null, colliderId: null, bodyId: null, point: null };
    },
    raycast({ origin, direction, maxDistanceM = 100 } = {}) {
      const o = vec(origin, 'ray origin'), d = norm(vec(direction, 'ray direction'));
      if (!finite(maxDistanceM, 0.01, 10000)) fail('Raycast distance outside published limits');
      let best = null;
      const consider = (distanceM, point, normal, colliderId, bodyId) => {
        if (distanceM >= 0 && distanceM <= maxDistanceM && (!best || distanceM < best.distanceM)) {
          best = { hit: true, distanceM, point, normal, colliderId, bodyId };
        }
      };
      // Sphere and plane colliders.
      for (const s of statics) {
        if (s.kind === 'plane') {
          const denom = dot(s.normal, d);
          if (Math.abs(denom) > 1e-9) {
            const t = (dot(s.normal, s.normal) * 0 + s.offset - dot(s.normal, o)) / denom;
            if (t > 0) consider(t, add(o, scale(d, t)), s.normal, s.id, null);
          }
        } else {
          // Slab method against the AABB.
          let tmin = 0, tmax = maxDistanceM;
          for (let i = 0; i < 3; i++) {
            if (Math.abs(d[i]) < 1e-12) {
              if (o[i] < s.min[i] || o[i] > s.max[i]) { tmin = Infinity; break; }
              continue;
            }
            let t0 = (s.min[i] - o[i]) / d[i], t1 = (s.max[i] - o[i]) / d[i];
            if (t0 > t1) [t0, t1] = [t1, t0];
            tmin = Math.max(tmin, t0); tmax = Math.min(tmax, t1);
          }
          if (tmin <= tmax && tmin > 0) {
            const p = add(o, scale(d, tmin));
            const mid = [(s.min[0] + s.max[0]) / 2, (s.min[1] + s.max[1]) / 2, (s.min[2] + s.max[2]) / 2];
            const n = [0, 1, 0];
            const axis = [0, 1, 2].find(i => Math.abs(p[i] - s.min[i]) < 1e-9 || Math.abs(p[i] - s.max[i]) < 1e-9) ?? 1;
            n[axis] = p[axis] >= mid[axis] ? 1 : -1;
            consider(tmin, p, n, s.id, null);
          }
        }
      }
      for (const b of bodies) {
        const to = sub(b.position, o);
        const project = dot(to, d);
        if (project < 0) continue;
        const closest = sub(to, scale(d, project));
        const d2 = dot(closest, closest);
        const r = b.shape.radiusM;
        if (d2 <= r * r) {
          const t = project - Math.sqrt(r * r - d2);
          if (t > 0) {
            const p = add(o, scale(d, t));
            consider(t, p, norm(sub(p, b.position)), null, b.id);
          }
        }
      }
      // Heightfield: bounded vertical-arc marching (published simplification).
      if (heightfield) {
        const stepM = Math.max(heightfield.cellSizeM / 4, maxDistanceM / KERNEL_LIMITS.maxRaycastSteps);
        let travelled = 0;
        for (let i = 0; i < KERNEL_LIMITS.maxRaycastSteps; i++) {
          const p = add(o, scale(d, travelled));
          const g2 = heightfieldSample(heightfield, p[0], p[2]);
          if (p[1] <= g2.height) {
            // Linear refine between the previous and current march point.
            const prev = add(o, scale(d, Math.max(0, travelled - stepM)));
            const pg = heightfieldSample(heightfield, prev[0], prev[2]);
            const span = prev[1] - pg.height; // clearance above ground at the previous point
            const drop = g2.height - p[1];
            const t = span > 1e-9 ? clamp(span / (span + drop), 0, 1) : 0;
            const hitT = Math.max(0, travelled - stepM) + t * stepM;
            const hp = add(o, scale(d, hitT));
            consider(hitT, hp, g2.normal, heightfield.id, null);
            break;
          }
          travelled += stepM;
          if (travelled > maxDistanceM) break;
        }
      }
      return best ?? { hit: false, distanceM: null, point: null, normal: null, colliderId: null, bodyId: null };
    },
    /** Advance the world by one fixed step. Returns contact and trigger events.
     * Accumulated body.force/torque are consumed by the step and reset. */
    step(dtMs) {
      if (!finite(dtMs, ...KERNEL_LIMITS.stepMs) || !Number.isSafeInteger(dtMs)) fail('Invalid physics step');
      const dt = dtMs / 1000;
      const events = { contacts: 0, triggerEvents: [] };
      // 1. Integrate velocities from forces (semi-implicit Euler).
      for (const b of bodies) {
        const accel = scale(add(b.force, scale(g, b.mass)), b.invMass);
        b.velocity = add(b.velocity, scale(accel, dt));
        // Angular: world inertia approximated by rotating the body diagonal.
        const w = b.angularVelocity;
        const worldInertia = v => qRotate(b.quaternion, [
          v[0] * b.invInertiaDiagonal[0], v[1] * b.invInertiaDiagonal[1], v[2] * b.invInertiaDiagonal[2]
        ]);
        // Torque applied in world frame; convert through inverse rotation for the diagonal.
        const localTorque = qRotate([b.quaternion[0], -b.quaternion[1], -b.quaternion[2], b.quaternion[3]], b.torque);
        const alpha = worldInertia(localTorque);
        b.angularVelocity = add(w, scale(alpha, dt));
        b.force = [0, 0, 0]; b.torque = [0, 0, 0];
      }
      // 2. Detect contacts in deterministic order.
      const contacts = [];
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        // Static colliders and heightfield.
        for (const s of statics) {
          if (s.kind === 'plane') {
            const dist = dot(s.normal, a.position) - s.offset;
            const r = a.shape.radiusM;
            if (dist < r) {
              // Solver convention (matching dynamic pairs): the contact normal points
              // from the body INTO the collider, so surface normals are negated here.
              contacts.push({ a, b: null, normal: scale(s.normal, -1), penetration: r - dist, point: sub(a.position, scale(s.normal, dist)), material: combine(a.material, s.material) });
            }
          } else {
            const closest = a.position.map((v, k) => clamp(v, s.min[k], s.max[k]));
            const delta = sub(a.position, closest);
            const d2 = dot(delta, delta);
            const r = a.shape.radiusM;
            if (d2 < r * r && d2 > 1e-18) {
              const dlen = Math.sqrt(d2);
              contacts.push({ a, b: null, normal: scale(delta, -1 / dlen), penetration: r - dlen, point: closest, material: combine(a.material, s.material) });
            } else if (d2 <= 1e-18) {
              // Centre inside the box: push out along the smallest axis (published fallback).
              const axes = [0, 1, 2].map(k => ({ k, depth: Math.min(Math.abs(a.position[k] - s.min[k]), Math.abs(s.max[k] - a.position[k])) }));
              axes.sort((p, q) => p.depth - q.depth);
              const k = axes[0].k, n = [0, 0, 0];
              n[k] = a.position[k] - (s.min[k] + s.max[k]) / 2 >= 0 ? -1 : 1;
              contacts.push({ a, b: null, normal: n, penetration: r + axes[0].depth, point: a.position, material: combine(a.material, s.material) });
            }
          }
        }
        if (heightfield) {
          const g2 = heightfieldSample(heightfield, a.position[0], a.position[2]);
          const clearance = a.position[1] - g2.height;
          const r = a.shape.radiusM;
          if (clearance < r) {
            contacts.push({ a, b: null, normal: scale(g2.normal, -1), penetration: Math.max(0, r - clearance), point: [a.position[0], g2.height, a.position[2]], material: combine(a.material, null), heightfield: true });
          }
        }
        // Dynamic pairs (sphere-sphere), deterministic order i < j.
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          const delta = sub(b.position, a.position);
          const d2 = dot(delta, delta);
          const rsum = a.shape.radiusM + b.shape.radiusM;
          if (d2 < rsum * rsum && d2 > 1e-18) {
            const dlen = Math.sqrt(d2);
            contacts.push({ a, b, normal: scale(delta, 1 / dlen), penetration: rsum - dlen, point: add(a.position, scale(delta, a.shape.radiusM / rsum)), material: combine(a.material, b.material) });
          }
        }
      }
      if (contacts.length > KERNEL_LIMITS.maxContactsPerStep) fail('Contact limit exceeded; sub-step the scenario');
      // 3. Sequential impulses (fixed order, fixed iteration count).
      for (let iter = 0; iter < KERNEL_LIMITS.maxIterations; iter++) {
        for (const c of contacts) {
          const { a, b, normal } = c;
          const invMassSum = a.invMass + (b ? b.invMass : 0);
          // Relative velocity at the contact (rotation neglected for spheres: r × ω contributes
          // spin, not orbital contact velocity; published simplification).
          const rv = b ? sub(b.velocity, a.velocity) : scale(a.velocity, -1);
          const vn = dot(rv, normal);
          if (vn < 0) {
            const e = -vn > KERNEL_LIMITS.restitutionSpeedThresholdMps ? c.material.restitution : 0;
            const jn = -(1 + e) * vn / invMassSum;
            if (jn > 0) {
              const impulse = scale(normal, jn);
              a.velocity = sub(a.velocity, scale(impulse, a.invMass));
              if (b) b.velocity = add(b.velocity, scale(impulse, b.invMass));
              // Coulomb friction: clamp the tangential impulse to μ · jn.
              const tangent = sub(rv, scale(normal, vn));
              const tl = len(tangent);
              if (tl > 1e-9) {
                const tdir = scale(tangent, 1 / tl);
                let jt = -dot(b ? sub(b.velocity, a.velocity) : scale(a.velocity, -1), tdir) / invMassSum;
                const maxFriction = c.material.friction * jn;
                jt = clamp(jt, -maxFriction, maxFriction);
                const fImpulse = scale(tdir, jt);
                a.velocity = sub(a.velocity, scale(fImpulse, a.invMass));
                if (b) b.velocity = add(b.velocity, scale(fImpulse, b.invMass));
              }
            }
          }
        }
        // Joints: distance and hinge anchor locks, projected impulses.
        for (const j of joints) {
          const A = bodyIndex.get(j.bodyA), B = bodyIndex.get(j.bodyB);
          const pa = add(A.position, qRotate(A.quaternion, j.anchorA));
          const pb = add(B.position, qRotate(B.quaternion, j.anchorB));
          if (j.kind === 'distance') {
            const delta = sub(pb, pa);
            const d = len(delta);
            if (d > 1e-9) {
              const n = scale(delta, 1 / d);
              const stretch = d - j.lengthM;
              const va = add(A.velocity, cross(A.angularVelocity, scale(j.anchorA, 1)));
              const vb = add(B.velocity, cross(B.angularVelocity, scale(j.anchorB, 1)));
              const vn = dot(sub(vb, va), n);
              const jn = -vn / (A.invMass + B.invMass);
              const impulse = scale(n, jn);
              A.velocity = sub(A.velocity, scale(impulse, A.invMass));
              B.velocity = add(B.velocity, scale(impulse, B.invMass));
              // Positional stabilization.
              const corr = scale(n, stretch * KERNEL_LIMITS.positionCorrection);
              A.position = add(A.position, scale(corr, A.invMass / (A.invMass + B.invMass)));
              B.position = sub(B.position, scale(corr, B.invMass / (A.invMass + B.invMass)));
            }
          } else {
            // Hinge: lock the anchor points (3 impulse components) and keep only the
            // angular velocity component along the axis.
            const delta = sub(pb, pa);
            const va = A.velocity, vb = B.velocity;
            const rv = sub(vb, va);
            const jn = scale(rv, -1 / (A.invMass + B.invMass));
            A.velocity = sub(A.velocity, scale(jn, A.invMass));
            B.velocity = add(B.velocity, scale(jn, B.invMass));
            A.position = add(A.position, scale(delta, 0.5 * A.invMass / (A.invMass + B.invMass)));
            B.position = sub(B.position, scale(delta, 0.5 * B.invMass / (A.invMass + B.invMass)));
            const alongB = dot(B.angularVelocity, j.axis);
            const perpA = sub(A.angularVelocity, scale(j.axis, dot(A.angularVelocity, j.axis)));
            const perpB = sub(B.angularVelocity, scale(j.axis, dot(B.angularVelocity, j.axis)));
            A.angularVelocity = add(scale(j.axis, dot(A.angularVelocity, j.axis)), scale(perpB, 0.5));
            B.angularVelocity = add(scale(j.axis, alongB), scale(perpA, 0.5));
          }
        }
      }
      // 4. Positional contact correction and integration.
      for (const c of contacts) {
        const { a, b, normal, penetration } = c;
        const invMassSum = a.invMass + (b ? b.invMass : 0);
        const corr = scale(normal, penetration * KERNEL_LIMITS.positionCorrection);
        a.position = sub(a.position, scale(corr, a.invMass / invMassSum));
        if (b) b.position = add(b.position, scale(corr, b.invMass / invMassSum));
      }
      events.contacts = contacts.length;
      // 4b. Swept-volume CCD pass (S15-12): fast movers (travel > radius/2) are
      // swept before integration; a hit parks the body at the contact point and
      // cancels the inward normal velocity component (restitution 0, published).
      const ccdEvents = [];
      for (const b of bodies) {
        const disp = scale(b.velocity, dt);
        const travel = len(disp);
        if (travel <= b.shape.radiusM * 0.5) continue;
        const cast = world.sweptSphereCast({
          position: b.position, displacement: disp, radiusM: b.shape.radiusM, excludeBodyId: b.id,
          others: bodies.filter(o => o.id !== b.id).map(o => ({id: o.id, displacement: scale(o.velocity, dt)}))
        });
        if (cast.hit) {
          b.position = add(b.position, scale(disp, cast.t));
          // Normals point body-into-collider (solver convention): motion INTO
          // the collider has a positive projection and is cancelled.
          const vn = dot(b.velocity, cast.normal);
          if (vn > 0) b.velocity = sub(b.velocity, scale(cast.normal, vn));
          ccdEvents.push({bodyId: b.id, colliderId: cast.colliderId, otherBodyId: cast.bodyId, tFraction: cast.t});
        }
      }
      events.ccd = ccdEvents;
      for (const b of bodies) {
        b.position = add(b.position, scale(b.velocity, dt));
        b.quaternion = qIntegrate(b.quaternion, b.angularVelocity, dt);
      }
      // 5. Trigger enter/exit events in declaration order.
      for (const t of triggers) {
        let inside = false;
        for (const b of bodies) if (triggerContains(t, b.position)) { inside = true; break; }
        const was = triggerState.get(t.id);
        if (inside && !was) events.triggerEvents.push({ id: t.id, kind: 'enter' });
        if (!inside && was) events.triggerEvents.push({ id: t.id, kind: 'exit' });
        triggerState.set(t.id, inside);
      }
      return events;
    },
    state() {
      return {
        kernel: PHYSICS_KERNEL, gravity: [...g],
        bodies: bodies.map(b => ({ id: b.id, position: [...b.position], velocity: [...b.velocity], angularVelocity: [...b.angularVelocity], quaternion: [...b.quaternion] })),
        heightfield: heightfield ? { id: heightfield.id, columns: heightfield.columns, rows: heightfield.rows, cellSizeM: heightfield.cellSizeM } : null,
        triggers: triggers.map(t => ({ id: t.id, inside: triggerState.get(t.id) }))
      };
    }
  };
  return world;
}