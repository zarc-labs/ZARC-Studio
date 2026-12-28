/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// The OAIF 6.0.0 zonal surface: the placement law of `specification/core.md`
// clauses OAIF2-083..OAIF2-089, projected over the vocabularies the release bytes
// actually declare. It is mounted by studio/oaif5-zonal-lab.mjs, which page/app.mjs
// imports, so the surface is reachable in the lab rather than sitting unused; it is
// also exercised by tests/oaif5-zonal.test.mjs. It reads no filesystem and imports no
// Node built-in, because the `studio` layer is refused both.
//
// Every vocabulary here is READ from studio/oaif5-authority.mjs, which tools/
// oaif5-authority.mjs generates from the vendored bytes. No enum, count or clause key
// is typed into this file, so a release that changes one changes the projection rather
// than leaving a stale literal behind the test.
//
// What this module is NOT, stated where a reader would otherwise assume it:
//   * OAIF2-085 names "29 software-defined-vehicle architecture classes". Those 29
//     classes are NOT enumerated anywhere in the pinned release bytes — the count is
//     parsed out of the clause body, `governance/enforcement.json` marks the clause
//     EXTERNAL, and the carrier records that zero vendored files enumerate them.
//     Studio therefore models zero classes and reports the enumeration as absent.
//     Naming a class here would be inventing one, which the owner directive forbids.
//   * OAIF2-084 requires the difference between two declarations to be classified from
//     a "closed change vocabulary" but names none of its members: the carrier measures
//     that no vendored file spells them out. The labels below are therefore STUDIO's
//     names for the slots the clause declares, carried with that origin, and are
//     reported as such wherever the classification is shown.
//   * "substrate" occurs in the release bytes only inside OAIF2-085 and OAIF2-086.
//     The substrate axes below are Studio's mapping onto the declared facet
//     vocabulary, labelled as a mapping, and are not an upstream admission table.
//   * A deployment admitted here is a DESCRIBED architecture. OAIF2-088 says a
//     described architecture MUST NOT be reported as a supported or exercised
//     platform, so every report carries `supported: false`, `exercised: false` and
//     the enforcement class of each clause it relied on.
import {OAIF_AUTHORITY, CARRIER_CONSUMER_CUTOVER, CARRIER_QUALIFICATION} from './oaif5-authority.mjs';

export const ZONAL_SCHEMA = 'zarc-studio.oaif5-zonal/1';
/** The clause keys, in the order the carrier stated them when it read core.md. */
export const PLACEMENT_CLAUSES = Object.freeze(Object.keys(OAIF_AUTHORITY.placement_clauses));

/** OAIF2-085's class count as the carrier parsed it from the clause body, plus the
    measured record of what the release bytes actually carry. No field here is typed:
    the count comes from `specification/core.md`, the enforcement class from
    `governance/enforcement.json`, and the zero from scanning every indexed file. */
const SDV = OAIF_AUTHORITY.sdv_class_claim;
export const SDV_CLASS_AUTHORITY = Object.freeze({
  clause: SDV.clause,
  claimed_count: SDV.claimed_count,
  carried_in_release_bytes: SDV.enumerated_in_release_bytes,
  enumerating_paths: Object.freeze([...SDV.enumerating_paths]),
  enforcement: SDV.enforcement,
  status: SDV.enumerated_in_release_bytes === 0 ? 'ABSENT_FROM_RELEASE_BYTES' : 'ENUMERATED_IN_RELEASE_BYTES',
  count_source: SDV.count_source,
  count_source_sha256: SDV.count_source_sha256,
  note: 'core.md requires each of the ' + SDV.claimed_count + ' software-defined-vehicle architecture classes to be describable as a placement and forbids admitting one without its assumption stated; the release enumerates none. Studio models none and reports any claim over them as NOT_DEMONSTRATED.',
});

/** The declared axes a substrate is expressed with, and where each one comes from. */
export const SUBSTRATE_AXES = Object.freeze({
  scope: 'facets.distribution.scope',
  devices: 'facets.compute.devices',
  connectivity: 'facets.distribution.connectivity',
  timing: 'facets.timing.class',
  ownership: 'facets.trust.identity',
});

/** The timing ladder, read from the carried copy of the interface schema's declared
    enum order. OAIF2-087 says the order comes from the declaration, so the carrier
    carries it in that order and no Studio ranking is introduced here. */
export const timingClasses = () => [...OAIF_AUTHORITY.timing_classes];
const TIMING_CLASSES = Object.freeze(timingClasses());
if (!TIMING_CLASSES.length) throw new Error('the carrier states no timing ladder; OAIF2-087 cannot be applied');

/** The vocabularies this surface may project, all read from the carried authority. */
export function zonalVocabulary() {
  return {
    profiles: [...OAIF_AUTHORITY.profiles],
    profile_format: OAIF_AUTHORITY.profile_format,
    profile_obligations: OAIF_AUTHORITY.profile_obligations,
    element_types: [...OAIF_AUTHORITY.element_types],
    scalar_bases: [...OAIF_AUTHORITY.scalar_bases],
    member_kinds: [...OAIF_AUTHORITY.member_kinds],
    member_availability: [...OAIF_AUTHORITY.member_availability],
    facet_keys: [...OAIF_AUTHORITY.facet_keys],
    distribution_scopes: [...OAIF_AUTHORITY.distribution_scopes],
    compute_devices: [...OAIF_AUTHORITY.compute_devices],
    outcomes: [...OAIF_AUTHORITY.outcomes],
  };
}

/** The carried clauses, with their upstream enforcement class, the upstream text and
    what Studio actually checks. The clause set is `PLACEMENT_CLAUSES`, which is read
    from the carrier, so nothing here hard-codes how many clauses the release has: if
    the vendored core.md gains or loses one, this projection follows it or refuses. */
export function placementLaw() {
  const enforcement = Object.fromEntries(OAIF_AUTHORITY.placement_enforcement.map((row) => {
    const [clause, value] = row.split('=');
    return [clause, value];
  }));
  const checked = {
    'OAIF2-083': 'facet-carried queue depth, store recovery class, declared dependency targets, acyclic dependency order',
    'OAIF2-084': 'one canonical key per sorted profile list; subtraction outranks addition; a different id is a different interface',
    'OAIF2-085': 'a stated assumption per placement and a strict nesting order; the architecture classes stay unenumerated',
    'OAIF2-086': 'substrate and host per component, unique names, no self-nesting, no empty deployment, host able to hold guest',
    'OAIF2-087': 'obligations read from the pinned profile set; a ceiling stricter than the host requires a stated reservation',
    'OAIF2-088': 'external reach reported with its path; a disconnected vehicle holds no external component; coverage stays descriptive',
    'OAIF2-089': 'byte identity: an artifact whose bytes do not match its own description is refused',
  };
  return PLACEMENT_CLAUSES.map((clause) => {
    const klass = enforcement[clause] ?? 'UNCLASSIFIED';
    const studioCheck = checked[clause];
    if (typeof studioCheck !== 'string') {
      throw new Error('the release carries placement clause ' + clause + ', which Studio states no check for');
    }
    return {
      clause,
      enforcement: klass,
      text: OAIF_AUTHORITY.placement_clauses[clause],
      studio_check: studioCheck,
      reference_machine_enforced: klass === 'SEMANTIC' || klass === 'CHECKER',
    };
  });
}

/** The canonical key of a declaration: its sorted, duplicate-free profile list. */
export function canonicalKey(profiles) {
  if (!Array.isArray(profiles) || profiles.some((row) => typeof row !== 'string')) {
    throw new Error('a profile list must be an array of declared profile names');
  }
  if (new Set(profiles).size !== profiles.length) throw new Error('profile list carries a duplicate');
  const unknown = profiles.filter((row) => !OAIF_AUTHORITY.profiles.includes(row));
  if (unknown.length) throw new Error('undeclared profile: ' + unknown.join(', '));
  return JSON.stringify([...profiles].sort());
}

/** OAIF2-084 requires classification "from a closed change vocabulary" and states that
    subtraction outranks addition. The release bytes declare that requirement but name
    none of the members — `OAIF_AUTHORITY.evolution_vocabulary.named_in_release_bytes`
    is measured per build and is `false` at this pin — so these three labels are STUDIO's
    names for the three slots the clause distinguishes, and `CHANGE_VOCABULARY_ORIGIN`
    says so wherever the vocabulary is displayed. A viewer must not be able to read a
    Studio label as an upstream token. */
export const CHANGE_VOCABULARY = Object.freeze(['profile_removed', 'profile_added', 'profile_unchanged']);
export const CHANGE_VOCABULARY_ORIGIN = Object.freeze({
  clause: OAIF_AUTHORITY.evolution_vocabulary.clause,
  named_in_release_bytes: OAIF_AUTHORITY.evolution_vocabulary.named_in_release_bytes,
  naming_paths: [...OAIF_AUTHORITY.evolution_vocabulary.naming_paths],
  labels: 'STUDIO',
  rule: 'subtraction outranks addition (stated by the clause); the member names are not stated by the release',
});

export function classifyEvolution(before, after) {
  if (before?.id !== after?.id) {
    return {result: 'REFUSED', clause: 'OAIF2-084', detail: 'declarations ' + String(before?.id) + ' and ' + String(after?.id) + ' are different interfaces, not an evolution'};
  }
  let left, right;
  try {
    left = JSON.parse(canonicalKey(before.profiles));
    right = JSON.parse(canonicalKey(after.profiles));
  } catch (error) {
    return {result: 'REFUSED', clause: 'OAIF2-084', detail: String(error.message)};
  }
  const removed = left.filter((row) => !right.includes(row));
  const added = right.filter((row) => !left.includes(row));
  return {
    result: 'CLASSIFIED',
    clause: 'OAIF2-084',
    change: removed.length ? 'profile_removed' : added.length ? 'profile_added' : 'profile_unchanged',
    removed, added,
    vocabulary: [...CHANGE_VOCABULARY],
    vocabulary_origin: CHANGE_VOCABULARY_ORIGIN,
    /* The clause forbids reporting this as a compatibility verdict, so the field is
       present and permanently refuses to take a value. */
    compatibility: 'NOT_REPORTED',
    consumer_cutover: CARRIER_CONSUMER_CUTOVER,
    qualification: CARRIER_QUALIFICATION,
  };
}

const timingRank = (component) => TIMING_CLASSES.indexOf(component?.facets?.timing?.class);

/**
 * Apply OAIF2-083, -085, -086, -087 and -088 to one described deployment.
 * Every rejection names the clause it comes from; nothing is silently accepted.
 */
export function admitDeployment(deployment) {
  const refusals = [];
  const reservations = [];
  const externalReach = [];
  const reject = (clause, detail) => refusals.push({clause, detail});
  const declared = Array.isArray(deployment?.components) ? deployment.components : null;
  if (!declared) {
    return {result: 'REFUSED', schema: ZONAL_SCHEMA, refusals: [{clause: 'OAIF2-086', detail: 'a deployment states no component list'}], external_reach: [], reservations: []};
  }
  if (!declared.length) {
    return {result: 'REFUSED', schema: ZONAL_SCHEMA, refusals: [{clause: 'OAIF2-086', detail: 'an empty deployment describes nothing'}], external_reach: [], reservations: []};
  }
  const byName = new Map();
  for (const component of declared) {
    const name = component?.name;
    if (typeof name !== 'string' || !name) {
      reject('OAIF2-086', 'a component states no name');
      continue;
    }
    if (byName.has(name)) reject('OAIF2-086', 'component names must be unique: ' + name + ' is declared twice');
    else byName.set(name, component);
    if (component.host === name) reject('OAIF2-086', 'self-nesting is refused: ' + name);
  }
  /* The placement relation MUST be a strict order, so a nesting chain that loops
     back on itself is refused rather than ordered by whoever walks it first. */
  for (const component of declared) {
    const seen = new Set();
    let cursor = component?.host;
    while (typeof cursor === 'string' && cursor) {
      if (seen.has(cursor)) {
        reject('OAIF2-085', 'the placement relation is not a strict order: ' + component.name + ' nests through a cycle at ' + cursor);
        break;
      }
      if (!byName.has(cursor)) {
        reject('OAIF2-086', component.name + ' sits inside an undeclared component: ' + cursor);
        break;
      }
      seen.add(cursor);
      cursor = byName.get(cursor).host;
    }
  }
  let disconnectedVehicle = false;
  for (const [name, component] of byName) {
    const facets = component.facets ?? {};
    if (typeof component.assumption !== 'string' || component.assumption.trim().length < 12) {
      reject('OAIF2-085', name + ' states no assumption a reader draws from it');
    }
    let profiles;
    try {
      profiles = JSON.parse(canonicalKey(component.profiles ?? []));
    } catch (error) {
      reject('OAIF2-084', name + ': ' + error.message);
      continue;
    }
    /* OAIF2-083: backpressure, continuity and persistence are ruled over the facet
       documents the schema admits. A required facet that is absent is an admission
       refusal; a facet key outside the declared set would be an invented field. */
    for (const profile of profiles) {
      const obligation = OAIF_AUTHORITY.profile_obligations[profile] ?? {};
      for (const facet of obligation.required_facets ?? []) {
        if (!Object.hasOwn(facets, facet)) {
          reject('OAIF2-083', profile + ' requires facet ' + facet + ', which ' + name + ' declares in no facet document');
        }
      }
      if (obligation.state_mode && facets.state?.mode !== obligation.state_mode) {
        reject('OAIF2-083', profile + ' declares state_mode ' + obligation.state_mode + ', ' + name + ' declares ' + String(facets.state?.mode));
      }
      for (const rival of obligation.conflicts_with ?? []) {
        if (profiles.includes(rival)) reject('OAIF2-084', profile + ' conflicts with ' + rival + ' in one declaration: ' + name);
      }
    }
    for (const facet of Object.keys(facets)) {
      if (!OAIF_AUTHORITY.facet_keys.includes(facet)) {
        reject('OAIF2-083', name + ' declares facet ' + facet + ', which the interface schema does not admit');
      }
    }
    const scope = facets.distribution?.scope;
    if (!OAIF_AUTHORITY.distribution_scopes.includes(scope)) {
      reject('OAIF2-086', name + ' states no declared substrate scope');
    }
    if (scope === 'vehicle' && facets.distribution?.connectivity === 'offline') disconnectedVehicle = true;
    const devices = facets.compute?.devices;
    if (devices !== undefined) {
      if (!Array.isArray(devices) || !devices.length) reject('OAIF2-086', name + ' declares an empty device set');
      else {
        const foreign = devices.filter((row) => !OAIF_AUTHORITY.compute_devices.includes(row));
        if (foreign.length) reject('OAIF2-086', name + ' names undeclared devices: ' + foreign.join(', '));
      }
    }
    if (facets.timing && !TIMING_CLASSES.includes(facets.timing.class)) {
      reject('OAIF2-087', name + ' names a timing class the interface schema does not declare: ' + String(facets.timing.class));
    }
    /* OAIF2-086: "the host substrate is not able to hold the guest substrate". Studio
       reads ability to hold as the host declaring the same scope and every device the
       guest runs on; the reading is stated here because the release states none. */
    if (typeof component.host === 'string' && component.host && byName.has(component.host)) {
      const host = byName.get(component.host);
      if (host.facets?.distribution?.scope !== scope) {
        reject('OAIF2-086', component.host + ' cannot hold ' + name + ': substrate scope ' + String(scope) + ' is outside ' + String(host.facets?.distribution?.scope));
      }
      const hostDevices = host.facets?.compute?.devices ?? [];
      const missing = (devices ?? []).filter((row) => !hostDevices.includes(row));
      if (missing.length) {
        reject('OAIF2-086', component.host + ' cannot hold ' + name + ': devices ' + missing.join(', ') + ' are absent from the host substrate');
      }
      /* OAIF2-087: a ceiling stricter than the class it sits in needs a reservation.
         Strictness follows the declared order, so a lower index is the harder bound. */
      const guestRank = timingRank(component);
      const hostRank = timingRank(host);
      if (guestRank >= 0 && hostRank >= 0 && guestRank < hostRank) {
        if (typeof component.reservation !== 'string' || component.reservation.trim().length < 12) {
          reject('OAIF2-087', name + ' is stricter than its host ' + host.name + ' (' + TIMING_CLASSES[guestRank] + ' over '
            + TIMING_CLASSES[hostRank] + ') and states no reservation');
        } else {
          reservations.push({
            component: name, host: host.name, ceiling: TIMING_CLASSES[guestRank],
            host_ceiling: TIMING_CLASSES[hostRank], reservation: component.reservation.trim(),
          });
        }
      }
    }
    if (component.ownership === 'external') {
      const path = [];
      let cursor = component.host;
      while (typeof cursor === 'string' && cursor && byName.has(cursor)) {
        path.push(cursor);
        cursor = byName.get(cursor).host;
      }
      externalReach.push({component: name, reaches_through: path});
    }
    for (const dependency of component.depends_on ?? []) {
      if (!byName.has(dependency)) reject('OAIF2-083', name + ' depends on an undeclared component: ' + dependency);
      else if (dependency === name) reject('OAIF2-083', name + ' depends on itself: a self-referential dependency graph is refused');
    }
    if (Object.hasOwn(facets, 'delivery')) {
      const depth = facets.delivery.queue_depth;
      if (!(Number.isSafeInteger(depth) && depth > 0)) {
        reject('OAIF2-083', name + ' declares a delivery facet with no positive queue depth');
      }
    }
    const store = component.store;
    if (store?.kind === 'volatile' && (store.recovery === 'restore' || store.recovery === 'reconcile')) {
      reject('OAIF2-083', name + ' is a volatile store and MUST NOT promise ' + store.recovery + ' recovery');
    }
    if (store?.kind === 'durable' && typeof store.recovery_class !== 'string') {
      reject('OAIF2-083', name + ' is a durable store and names no recovery class');
    }
  }
  /* OAIF2-083 again, over the whole graph: a dependency cycle is refused. */
  const cycle = dependencyCycle(byName);
  if (cycle) reject('OAIF2-083', 'a cyclic dependency graph MUST be refused: ' + cycle.join(' -> '));
  if (disconnectedVehicle) {
    const foreign = [...byName.entries()].filter(([, row]) => row.ownership === 'external').map(([name]) => name);
    if (foreign.length) {
      reject('OAIF2-088', 'a deployment that declares a disconnected vehicle MUST NOT also place an externally owned component: ' + foreign.join(', '));
    }
  }
  return {
    result: refusals.length ? 'REFUSED' : 'ADMITTED',
    schema: ZONAL_SCHEMA,
    release: OAIF_AUTHORITY.release,
    interface_format: OAIF_AUTHORITY.interface_format,
    deployment: typeof deployment?.name === 'string' ? deployment.name : null,
    components: byName.size,
    zones: [...new Set([...byName.values()].map((row) => row.facets?.distribution?.scope).filter(Boolean))].sort(),
    substrates: [...new Set([...byName.values()].flatMap((row) => row.facets?.compute?.devices ?? []))].sort(),
    profiles_used: [...new Set([...byName.values()].flatMap((row) => row.profiles ?? []))].sort(),
    canonical_keys: [...byName.entries()].map(([name, row]) => ({component: name, key: safeKey(row.profiles)}))
      .sort((a, b) => a.component < b.component ? -1 : 1),
    reservations,
    external_reach: externalReach.sort((a, b) => a.component < b.component ? -1 : 1),
    refusals,
    sdv_classes: SDV_CLASS_AUTHORITY,
    substrate_axes: SUBSTRATE_AXES,
    change_vocabulary_origin: CHANGE_VOCABULARY_ORIGIN,
    law: placementLaw().map((row) => ({clause: row.clause, enforcement: row.enforcement})),
    coverage: {
      claim: 'DESCRIBED_ARCHITECTURE_ONLY',
      supported: false,
      exercised: false,
      clause: 'OAIF2-088',
      limit: 'every check above projects declared vocabulary; nothing here ran on a vehicle, an ECU, an accelerator or an admitted reference tool',
    },
    consumer_cutover: CARRIER_CONSUMER_CUTOVER,
    qualification: CARRIER_QUALIFICATION,
  };
}

function dependencyCycle(byName) {
  const state = new Map();
  const walk = (name, stack) => {
    if (state.get(name) === 'done') return null;
    if (state.get(name) === 'open') return [...stack, name];
    state.set(name, 'open');
    for (const next of byName.get(name)?.depends_on ?? []) {
      if (byName.has(next)) {
        const found = walk(next, [...stack, name]);
        if (found) return found;
      }
    }
    state.set(name, 'done');
    return null;
  };
  for (const name of byName.keys()) {
    const found = walk(name, []);
    if (found) return found;
  }
  return null;
}

function safeKey(profiles) {
  try {
    return canonicalKey(profiles ?? []);
  } catch {
    return 'INVALID';
  }
}

/**
 * A report is publishable only while it claims what the evidence supports. This is
 * the OAIF2-088 limb as code: a caller cannot relabel a described architecture as
 * supported, exercised or admitted.
 */
export function assertClaim(report, claim) {
  const forbidden = ['supported', 'exercised', 'qualified', 'admitted_platform', 'certified', 'production'];
  if (forbidden.includes(String(claim).toLowerCase())) {
    throw new Error('OAIF2-088: a described architecture MUST NOT be reported as a ' + claim + ' platform');
  }
  if (!report || report.schema !== ZONAL_SCHEMA) throw new Error('no zonal report to claim over');
  if (report.coverage.exercised !== false || report.coverage.supported !== false) {
    throw new Error('OAIF2-088: the report stopped stating that nothing was exercised');
  }
  return {claim, permitted: true, clause: 'OAIF2-088', coverage: report.coverage.claim};
}
