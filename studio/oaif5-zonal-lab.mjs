/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* The OAIF 5.0.0 zonal lab: the browser surface that makes the placement law and the
   conformance corpus visible in the Architecture page.

   WHY THIS FILE EXISTS. studio/oaif5-zonal.mjs and studio/oaif5-conformance.mjs are real
   engines — they read the vendored release bytes through studio/oaif5-authority.mjs — but
   an engine no page imports is not a feature. This module is the importer: it is reached
   from the shell through studio/app.mjs, so it sits inside the eager module closure that
   tests/first-load-preload-hints.test.mjs pins and inside the served set that
   tests/desktop-static-allowlist.test.mjs pins. Both gates fail if it is registered on one
   side only.

   WHAT IS ACTUALLY COMPUTED HERE, and what is not. Nothing in this file decides anything.
   Every zone, substrate, timing class, profile, facet key and clause shown is read from the
   carrier; every admission verdict comes from admitDeployment(); every vector verdict comes
   from scoreCorpus(), which verifies the carrier's own byte/SHA/blob pins before it scores a
   single vector. There is no fixture, no canned row and no copied expectation: delete the
   vendored bytes and this panel reports the refusal rather than a picture.

   THE REFERENCE DEPLOYMENT IS DERIVED, NOT AUTHORED. buildReferenceDeployment() emits one
   component per distribution scope the released schema declares, nested under the vehicle
   root, carrying only facets the released interface schema admits and only profiles the
   released profile set declares with their required facets satisfied. It is therefore a
   projection of the release's own vocabulary, and it is labelled DESCRIBED — OAIF2-088
   forbids presenting it as a supported or exercised platform, so `supported` and `exercised`
   are shown as false on every render and the report's own coverage limit is printed.

   SCOPE HONESTY, printed not implied: matching the corpus proves byte-identical
   canonicalisation of the declared profile and nothing else. consumers_cutover is
   NOT_AUTHORIZED and qualification is NOT_RUN; both words come from the carrier, not from a
   string in this file, and both stay on screen whatever the vectors do. */
import {OAIF_AUTHORITY, CARRIER_CONSUMER_CUTOVER, CARRIER_QUALIFICATION, payloadNames} from './oaif5-authority.mjs';
import {scoreCorpus, conformanceLimits, describeScore} from './oaif5-conformance.mjs';
import {
  SDV_CLASS_AUTHORITY, SUBSTRATE_AXES, CHANGE_VOCABULARY_ORIGIN, placementLaw, zonalVocabulary,
  admitDeployment, classifyEvolution, canonicalKey, timingClasses,
} from './oaif5-zonal.mjs';

const MAX_REPORT_ROWS = 40;
const MAX_INPUT_BYTES = 65_536;

/** The release's own zones, in the order the released schema declares them. */
export function declaredZones() {
  return zonalVocabulary().distribution_scopes;
}

/** The facet bodies this view knows how to describe, with the values Studio uses for a
    described deployment. The engine refuses a facet key the release does not admit, so the
    set below is checked against the carried facet keys at build time: an invented key stops
    the panel rather than reaching the screen. */
const DECLARED_FACETS = {
  distribution: null, // filled per component from the released scope
  delivery: {reliability: 'reliable', ordering: 'per_source', history: 1, overflow: 'drop_oldest', deduplication: 'none'},
  compute: {transfer: 'shared', synchronization: 'fence', lifetime: 'owner_retained', max_inflight: 2, fallback: 'refuse'},
  timing: {clock: 'monotonic', deadline_ns: 2_000_000, freshness_ns: 1_000_000, jitter_ns: 100_000, on_miss: 'discard'},
  trust: {identity: 'mutual', integrity: true, confidentiality: true, audit: true, revocation: 'required'},
  resource: {max_payload_bytes: 1_048_576, max_memory_bytes: 16_777_216, max_concurrency: 2, allocation: 'bounded'},
  state: {mode: 'stateful'},
};

/**
 * One component per distribution scope the released schema declares, nested under the first
 * declared scope, carrying only facet keys the release admits and only profiles whose
 * obligations those facet bodies actually satisfy — including the state_mode binding, which
 * is why `stateful` can appear and `stateless` cannot. The panel therefore shows the placement
 * law doing work rather than decorating a fixed answer.
 */
export function buildReferenceDeployment() {
  const vocabulary = zonalVocabulary();
  const devices = vocabulary.compute_devices;
  const scopes = vocabulary.distribution_scopes;
  const ladder = timingClasses();
  const invented = Object.keys(DECLARED_FACETS).filter((key) => !vocabulary.facet_keys.includes(key));
  if (invented.length) throw new Error('the lab declares facet keys the release does not admit: ' + invented.join(', '));
  const root = scopes[0] ?? 'local';
  const profilesFor = () => {
    const chosen = [];
    for (const name of vocabulary.profiles) {
      const obligation = OAIF_AUTHORITY.profile_obligations[name] ?? {};
      const required = obligation.required_facets ?? [];
      if (!required.every((facet) => Object.hasOwn(DECLARED_FACETS, facet))) continue;
      if (obligation.state_mode && obligation.state_mode !== DECLARED_FACETS.state.mode) continue;
      if ((obligation.conflicts_with ?? []).some((rival) => chosen.includes(rival))) continue;
      chosen.push(name);
    }
    return chosen;
  };
  const components = scopes.map((scope, index) => {
    const profiles = profilesFor();
    const required = [...new Set(profiles.flatMap((name) => OAIF_AUTHORITY.profile_obligations[name].required_facets ?? []))];
    if (!required.includes('distribution')) required.unshift('distribution');
    required.sort();
    const facets = {};
    for (const key of required) {
      if (key === 'distribution') {
        facets.distribution = {scope, connectivity: scope === root ? 'intermittent' : 'online', discovery: 'static', partition: 'fail_closed'};
      } else if (key === 'compute') {
        facets.compute = {...DECLARED_FACETS.compute, devices: devices.slice(0, Math.min(3, devices.length))};
      } else if (key === 'delivery') {
        facets.delivery = {...DECLARED_FACETS.delivery, queue_depth: 8 + index};
      } else if (key === 'timing') {
        facets.timing = {...DECLARED_FACETS.timing, class: ladder[Math.min(index, ladder.length - 1)]};
      } else if (key === 'trust') {
        facets.trust = {...DECLARED_FACETS.trust, policy_ref: 'zarc-studio:described-view'};
      } else {
        facets[key] = {...DECLARED_FACETS[key]};
      }
    }
    return {
      name: 'zone-' + scope,
      assumption: 'the operator owns the ' + scope + ' substrate end to end for this described view',
      profiles,
      facets,
    };
  });
  /* A placement relation is shown once for real: a stack nested inside the root zone, same
     declared scope, running a subset of the root's devices — the reading OAIF2-086 gives
     "the host is able to hold the guest". Nesting across scopes would be refused, so the
     view does not do it. */
  const rootComponent = components[0];
  components.push({
    name: 'stack-in-' + rootComponent.name,
    assumption: 'the described stack runs inside the root zone substrate and states no external reach',
    host: rootComponent.name,
    profiles: rootComponent.profiles.slice(0, 2),
    facets: {...structuredClone(rootComponent.facets)},
  });
  return {name: 'described-zonal-map', components};
}

/** Run the placement law over a deployment document; never throws on bad input. */
export function evaluateDeployment(source) {
  if (typeof source !== 'string') return {error: 'no deployment text supplied'};
  if (new TextEncoder().encode(source).length > MAX_INPUT_BYTES) return {error: 'deployment text exceeds ' + MAX_INPUT_BYTES + ' bytes'};
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    return {error: 'deployment is not valid JSON: ' + error.message};
  }
  try {
    return {report: admitDeployment(parsed)};
  } catch (error) {
    return {error: 'the placement law refused to run: ' + String(error?.message ?? error)};
  }
}

/* ---------------------------------------------------------------- DOM rendering */

const el = (doc, tag, value, className) => {
  const node = doc.createElement(tag);
  if (value !== undefined) node.textContent = String(value);
  if (className) node.className = className;
  return node;
};

function table(doc, caption, headers, rows) {
  const wrap = el(doc, 'div', undefined, 'table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', caption);
  const node = el(doc, 'table');
  node.createCaption().textContent = caption;
  const head = node.createTHead().insertRow();
  for (const name of headers) {
    const th = el(doc, 'th', name);
    th.scope = 'col';
    head.append(th);
  }
  const body = node.createTBody();
  const shown = rows.slice(0, MAX_REPORT_ROWS);
  for (const row of shown) body.insertRow().append(...row.map((value) => el(doc, 'td', value)));
  /* Element.append() returns undefined in the DOM (unlike appendChild()), so the spanning cell is
     built as its own node and the colSpan lands on the cell, where the attribute belongs. Setting
     it on append()'s return value throws a TypeError during boot, which aborts studio/app.mjs before
     performance.mark('studio-interactive-ready') and takes every browser leg down with it. */
  if (!shown.length) {
    const cell = el(doc, 'td', '— none —');
    cell.colSpan = headers.length;
    body.insertRow().append(cell);
  }
  if (rows.length > shown.length) {
    const cell = el(doc, 'td', (rows.length - shown.length) + ' further row(s) not shown');
    cell.colSpan = headers.length;
    body.insertRow().append(cell);
  }
  node.setAttribute('lang', 'en');
  wrap.append(node);
  return wrap;
}

function section(doc, title, ...children) {
  const box = el(doc, 'details');
  const summary = el(doc, 'summary', title);
  box.append(summary, ...children);
  return box;
}

function grid(doc, pairs) {
  const box = el(doc, 'div', undefined, 'metric-grid');
  for (const [label, value] of pairs) {
    const item = el(doc, 'div');
    item.append(el(doc, 'small', label), el(doc, 'strong', value));
    box.append(item);
  }
  return box;
}

/** The authority header: what these bytes are, and what status they carry. */
function renderAuthority(doc) {
  const carried = payloadNames();
  return grid(doc, [
    ['Release', OAIF_AUTHORITY.release],
    ['Interface format token', OAIF_AUTHORITY.interface_format],
    ['Canonical profile', OAIF_AUTHORITY.canonical_profile + ' @ ' + OAIF_AUTHORITY.canonical_profile_version],
    ['Upstream commit', OAIF_AUTHORITY.commit],
    ['Commit tree', OAIF_AUTHORITY.tree],
    ['Carried payloads', String(carried.length)],
    ['Consumer cutover', CARRIER_CONSUMER_CUTOVER],
    ['Qualification', CARRIER_QUALIFICATION],
  ]);
}

/** The end-to-end zonal projection: the released scopes, substrates and ladder together. */
function renderZones(doc) {
  const vocabulary = zonalVocabulary();
  const rows = declaredZones().map((scope) => {
    const report = admitDeployment({
      components: [{
        name: 'single-' + scope,
        assumption: 'one declared scope shown on its own, to read its substrate and ceiling sets',
        profiles: [],
        facets: {
          distribution: {scope, connectivity: 'online', discovery: 'static', partition: 'fail_closed'},
          compute: {devices: vocabulary.compute_devices, transfer: 'shared', synchronization: 'fence', lifetime: 'owner_retained', max_inflight: 1, fallback: 'refuse'},
          timing: {class: 'best_effort', clock: 'monotonic', deadline_ns: 1, freshness_ns: 1, jitter_ns: 1, on_miss: 'discard'},
          trust: {identity: 'mutual', policy_ref: 'zarc-studio:zone-row', integrity: true, confidentiality: true, audit: true, revocation: 'required'},
        },
      }],
    });
    return [scope, String(report.result), report.substrates.join(', ') || '—', report.zones.join(', ') || '—'];
  });
  return [
    grid(doc, [
      ['Declared zones (facets.distribution.scope)', String(vocabulary.distribution_scopes.length)],
      ['Declared substrates (facets.compute.devices)', String(vocabulary.compute_devices.length)],
      ['Timing ladder', timingClasses().join(' > ')],
      ['Profiles', String(vocabulary.profiles.length)],
      ['Element types', String(vocabulary.element_types.length)],
      ['Member kinds', String(vocabulary.member_kinds.length)],
      ['Named type forms', String(OAIF_AUTHORITY.named_type_forms.length)],
      ['Scalar bases', String(vocabulary.scalar_bases.length)],
      ['Outcome vocabulary', vocabulary.outcomes.join(', ')],
      ['Facet keys the schema admits', vocabulary.facet_keys.join(', ')],
    ]),
    table(doc, 'Released zone vocabulary as the placement law sees it',
      ['Distribution scope', 'Placement result', 'Substrates held', 'Zones reported'], rows),
    el(doc, 'p', 'Substrate axes are Studio mapping labels onto the declared facet vocabulary: '
      + Object.entries(SUBSTRATE_AXES).map(([axis, path]) => axis + ' → ' + path).join(', ')
      + '. "substrate" occurs in the release bytes only inside OAIF2-085 and OAIF2-086.', 'hint'),
  ];
}

function renderLaw(doc) {
  const law = placementLaw();
  return section(doc, 'Placement law — clauses ' + law[0].clause + ' to ' + law[law.length - 1].clause,
    el(doc, 'p', 'Clause text and enforcement class are the vendored bytes; the last column states what '
      + 'Studio itself checks, which is Studio text and not an upstream claim.', 'hint'),
    table(doc, 'Placement clauses with their released enforcement class',
      ['Clause', 'Enforcement', 'Reference tool machine-checks it', 'What Studio checks'],
      law.map((row) => [row.clause, row.enforcement, row.reference_machine_enforced ? 'yes' : 'no', row.studio_check])),
    el(doc, 'pre', law.map((row) => row.clause + ' — ' + row.text).join('\n\n'), 'evidence'),
    el(doc, 'p', 'Software-defined-vehicle architecture classes: ' + SDV_CLASS_AUTHORITY.claimed_count
      + ' named by ' + SDV_CLASS_AUTHORITY.clause + ', ' + SDV_CLASS_AUTHORITY.carried_in_release_bytes
      + ' enumerated anywhere in the release bytes (' + SDV_CLASS_AUTHORITY.status + '), enforcement class '
      + SDV_CLASS_AUTHORITY.enforcement + '. Count parsed from ' + SDV_CLASS_AUTHORITY.count_source
      + ' at sha256 ' + SDV_CLASS_AUTHORITY.count_source_sha256 + '. Studio models none of them.', 'hint'));
}

function renderWorkbench(doc, status) {
  const field = el(doc, 'textarea');
  field.id = 'oaif5ZonalInput';
  field.rows = 14;
  field.spellcheck = false;
  field.value = JSON.stringify(buildReferenceDeployment(), null, 1);
  field.setAttribute('aria-label', 'Described zonal deployment, as JSON');
  const out = el(doc, 'div');
  out.id = 'oaif5ZonalResult';
  const admit = el(doc, 'button', 'Admit the described deployment');
  admit.type = 'button';
  const reset = el(doc, 'button', 'Restore the released vocabulary');
  reset.type = 'button';
  const run = () => {
    const outcome = evaluateDeployment(field.value);
    out.textContent = '';
    if (outcome.error) {
      status.textContent = outcome.error;
      out.append(el(doc, 'p', outcome.error, 'hint'));
      return;
    }
    const report = outcome.report;
    status.textContent = report.result + ' · ' + report.components + ' component(s) · '
      + report.refusals.length + ' refusal(s) · consumers_cutover ' + report.consumer_cutover
      + ' · qualification ' + report.qualification;
    out.append(grid(doc, [
      ['Placement result', report.result],
      ['Components', String(report.components)],
      ['Zones', report.zones.join(', ') || '—'],
      ['Substrates', report.substrates.join(', ') || '—'],
      ['Profiles in use', report.profiles_used.join(', ') || '—'],
      ['Stated reservations', String(report.reservations.length)],
      ['External reach', String(report.external_reach.length)],
      ['Supported', String(report.coverage.supported)],
      ['Exercised', String(report.coverage.exercised)],
      ['Coverage claim', report.coverage.claim],
    ]));
    out.append(table(doc, 'Canonical key per component — the sorted duplicate-free profile list',
      ['Component', 'Canonical key'], report.canonical_keys.map((row) => [row.component, row.key])));
    out.append(table(doc, 'Refusals, each naming the clause it comes from', ['Clause', 'Detail'],
      report.refusals.map((row) => [row.clause, row.detail])));
    if (report.reservations.length) {
      out.append(table(doc, 'Reservations that make a stricter ceiling legal rather than silent',
        ['Component', 'Host', 'Ceiling', 'Host ceiling', 'Reservation'],
        report.reservations.map((row) => [row.component, row.host, row.ceiling, row.host_ceiling, row.reservation])));
    }
    if (report.external_reach.length) {
      out.append(table(doc, 'Dependency reaching outside the operator ownership (OAIF2-088)',
        ['Component', 'Reaches through'],
        report.external_reach.map((row) => [row.component, row.reaches_through.join(' → ') || '—'])));
    }
    out.append(el(doc, 'p', 'Limit of this claim: ' + report.coverage.limit, 'hint'));
  };
  admit.addEventListener('click', run);
  reset.addEventListener('click', () => {
    field.value = JSON.stringify(buildReferenceDeployment(), null, 1);
    run();
  });
  const label = el(doc, 'label');
  label.append(el(doc, 'span', 'Described deployment (JSON)'), field);
  run();
  return [
    section(doc, 'Zonal admission workbench — the placement law run over the declared vocabulary',
      el(doc, 'p', 'Every zone, substrate, timing class and profile available below is the released set; a name '
        + 'the release does not declare is refused. This is a described architecture, not a platform that ran.', 'hint'),
      label,
      el(doc, 'div', undefined, ''),
      admit, reset, out),
  ];
}

function renderEvolution(doc, status) {
  /* The defaults are read from the released vocabulary rather than authored, so the panel opens
     on the classifier working instead of refusing its own input. The change both drops one
     declared profile and adds another, which is the case the clause makes subtraction outrank
     addition for. */
  const declared = zonalVocabulary().profiles;
  const dropped = declared[0];
  const shared = declared.filter((name) => name !== dropped).slice(0, 3);
  const gained = declared.find((name) => name !== dropped && !shared.includes(name));
  const before = el(doc, 'input');
  before.id = 'oaif5EvolutionBefore';
  before.value = [...shared, dropped].join(', ');
  const after = el(doc, 'input');
  after.id = 'oaif5EvolutionAfter';
  after.value = [...shared, gained].join(', ');
  const out = el(doc, 'div');
  out.id = 'oaif5EvolutionResult';
  const go = el(doc, 'button', 'Classify the change');
  go.type = 'button';
  const run = () => {
    const list = (value) => String(value).split(',').map((row) => row.trim()).filter(Boolean);
    const result = classifyEvolution({id: 'zarc-studio:described-declaration', profiles: list(before.value)},
      {id: 'zarc-studio:described-declaration', profiles: list(after.value)});
    out.textContent = '';
    out.append(table(doc, 'Two declarations sharing one id', ['Field', 'Value'],
      Object.entries(result).filter(([, value]) => typeof value !== 'object')
        .map(([key, value]) => [key, String(value)])));
    out.append(el(doc, 'p', 'Vocabulary labels are ' + CHANGE_VOCABULARY_ORIGIN.labels + '-supplied, not upstream: '
      + CHANGE_VOCABULARY_ORIGIN.rule + '. The clause requires a closed vocabulary; the release names no member'
      + (CHANGE_VOCABULARY_ORIGIN.named_in_release_bytes ? ' — but vendored paths do name them: '
        + CHANGE_VOCABULARY_ORIGIN.naming_paths.join(', ') : '.') + ' Compatibility is never reported.', 'hint'));
    status.textContent = result.result + (result.change ? ' — ' + result.change : '');
  };
  go.addEventListener('click', run);
  const pair = el(doc, 'div', undefined, 'view-tools');
  const left = el(doc, 'label');
  left.append(el(doc, 'span', 'Before (profile list)'), before);
  const right = el(doc, 'label');
  right.append(el(doc, 'span', 'After (profile list)'), after);
  pair.append(left, right);
  run();
  return [section(doc, 'Interface evolution — classified, never reported as compatibility', pair, go, out)];
}

function renderConformance(doc, status) {
  const out = el(doc, 'div');
  out.id = 'oaif5ConformanceResult';
  const go = el(doc, 'button', 'Score the carried corpus');
  go.type = 'button';
  go.addEventListener('click', async () => {
    status.textContent = 'Verifying the carrier pins, then scoring each vector…';
    out.textContent = '';
    try {
      const score = await scoreCorpus();
      status.textContent = describeScore(score);
      out.append(grid(doc, [
        ['Profile', score.profile],
        ['Profile version', score.profile_version],
        ['Corpus status', score.corpus_status],
        ['Vectors', String(score.vectors)],
        ['Matched', String(score.passed)],
        ['Not matched', String(score.failed)],
        ['ACCEPT scored', String(score.accept_scored)],
        ['REFUSE scored', String(score.refuse_scored)],
        ['Carrier payloads verified', String(score.carrier.payloads)],
        ['Source byte ceiling', String(conformanceLimits().maxSourceBytes)],
        ['Nesting ceiling', String(conformanceLimits().maxNesting)],
        ['Parsed-node ceiling', String(conformanceLimits().maxParsedNodes)],
      ]));
      out.append(table(doc, 'Per-vector verdict, produced against the real engine',
        ['Vector', 'Reader', 'Input mode', 'Expected', 'Scored', 'Checks'],
        score.results.map((row) => [row.vector, row.reader, row.mode, row.expected_outcome, row.result,
          String(row.checks.length)])));
      out.append(el(doc, 'p', score.disclaimer, 'hint'));
    } catch (error) {
      status.textContent = 'The corpus could not be scored: ' + String(error?.message ?? error);
      out.append(el(doc, 'pre', String(error?.message ?? error), 'evidence'));
    }
  });
  return [section(doc, 'Canonicalisation corpus — the vendored vectors, replayed in the browser',
    el(doc, 'p', 'This runs the same code path tests/oaif5-conformance.test.mjs runs, against the same bytes. '
      + 'A pass proves byte-identical canonicalisation of the declared profile and nothing else.', 'hint'),
    go, out)];
}

/** Build the whole lab into `root`. Exported so a test drives it without a page. */
export function renderOaif5ZonalLab(doc, root) {
  /* The host in index.html is a <details>, and clearing textContent deletes its <summary> — the only
     open control and the accessible name of the panel. Read the authored caption first and re-emit it,
     otherwise a re-render leaves the panel permanently shut (measured 2026-12-28: tools/browser-smoke.mjs
     timed out waiting for `#oaif5ZonalLab > summary` for exactly this reason). The fallback is derived
     from the carried release so a host that ships no caption still names what it shows.
     The walk uses only `length` and indexing: `Element.children` is a live HTMLCollection in a browser,
     which has no `map`. Reading an array method off it throws while this function runs, and because the
     whole lab is one `root.append(...)` expression that aborts the mount and leaves the authored
     placeholder on screen (measured the same day in a real browser: #notice carried
     "(root.children ?? []).map is not a function" and #oaif5EvolutionBefore never existed). */
  const kids = root.children ?? [];
  let caption = '';
  for (let index = 0; index < kids.length && !caption; index += 1) {
    const node = kids[index];
    if (String(node?.tag ?? node?.tagName ?? '').toLowerCase() === 'summary') {
      caption = String(node?.textContent ?? '').trim();
    }
  }
  if (!caption) caption = `OAIF ${OAIF_AUTHORITY.release} zonal architecture and canonicalisation lab`;
  root.textContent = '';
  root.setAttribute('lang', 'en');
  const status = el(doc, 'p', '', 'hint');
  status.id = 'oaif5ZonalStatus';
  root.append(
    el(doc, 'summary', caption),
    el(doc, 'p', 'ZARC Studio projects the zonal architecture of the pinned OAIF release: the zones, substrates '
      + 'and timing ceilings a deployment may name, the seven placement clauses that order them, and the '
      + 'canonicalisation corpus that fixes what one contract means byte for byte. Nothing here is simulated — '
      + 'the vocabulary is read from the vendored release bytes on every load.', 'hint'),
    /* The status line the legs below write into must itself be in the host. Clearing the host above deletes the
       paragraph authored in index.html, so a render that only hands `status` to the legs leaves no
       #oaif5ZonalStatus in the document at all — measured 2026-12-28 in a real browser, where every other
       oaif5 hook painted and this id was absent, which is why the browser leg could not read a verdict. */
    status,
    renderAuthority(doc),
    ...renderZones(doc),
    renderLaw(doc),
    ...renderWorkbench(doc, status),
    ...renderEvolution(doc, status),
    ...renderConformance(doc, status),
  );
  return {status};
}

/** Mount into a page element. studio/app.mjs calls this during boot; the module never
    touches the document at import time, so a Node suite can drive renderOaif5ZonalLab
    against its own DOM without a page. */
export function mountOaif5ZonalLab(root) {
  if (!root) return null;
  return renderOaif5ZonalLab(root.ownerDocument, root);
}
