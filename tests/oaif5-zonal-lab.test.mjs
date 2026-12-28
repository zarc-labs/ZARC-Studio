// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// The zonal lab is only wired if mounting it produces the released content. This suite drives
// studio/oaif5-zonal-lab.mjs the way the page does — through its exported mount — and then checks
// that what appears on screen is derived from the vendored release bytes, not typed into the panel.
// The document below is a rendering target with no behaviour of its own: it records the text nodes the
// module asks for. Every verdict and every vocabulary word asserted here is re-read from the carrier or
// from the vendored schema in the same run, so a stub cannot make this pass on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {OAIF_AUTHORITY} from '../studio/oaif5-authority.mjs';
import {PINNED_OAIF_REVISION, PINNED_OAIF_TREE} from '../core/oaif-revision.mjs';
import {
  declaredZones, buildReferenceDeployment, evaluateDeployment, renderOaif5ZonalLab,
} from '../studio/oaif5-zonal-lab.mjs';
import {scoreCorpus} from '../studio/oaif5-conformance.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendored = (relative) => JSON.parse(readFileSync(join(ROOT, 'examples/oaif-6.0.0', relative), 'utf8'));

/* A text-recording DOM: createElement, append, table scaffolding and a click queue. It stores
   textContent exactly as the module sets it and concatenates on append, which is all the probe needs.
   `children` is deliberately NOT an Array: Element.children is a live HTMLCollection in a browser —
   length, indexed access and item(), no array methods and no Symbol.iterator — and while this fake
   handed out a plain Array, two module-level TypeErrors of exactly that shape (Element.append()
   returning undefined, and (root.children ?? []).map) passed the whole Node battery and then aborted
   the browser mount. The shape is measured, not assumed: reproduced 2026-12-28 in a headless Chromium
   against the served page, where #notice read "(root.children ?? []).map is not a function". */
function makeDocument() {
  const nodes = [];
  const mk = (tag) => {
    const kids = [];
    const node = {
      tag, text: '', attrs: {}, listeners: [], rows: [],
      get textContent() {
        return this.text + kids.map((child) => child.textContent).join('');
      },
      set textContent(value) {
        this.text = String(value);
        kids.length = 0;
      },
      get children() {
        const view = {length: kids.length, item: (index) => kids[index]};
        for (let index = 0; index < kids.length; index += 1) view[index] = kids[index];
        return view;
      },
      append(...rest) {
        for (const child of rest) {
          if (child && child.tag) kids.push(child);
          else this.text += String(child);
        }
        return this;
      },
      appendChild(child) {
        return this.append(child);
      },
      setAttribute(name, value) {
        this.attrs[name] = String(value);
      },
      getAttribute(name) {
        return this.attrs[name];
      },
      addEventListener(type, handler) {
        this.listeners.push({type, handler});
      },
      /* Real DOM createCaption/createTHead/createTBody attach to the table, so the text they carry
         is part of the table's textContent. The stub keeps that property or the probe would miss
         content the browser really renders. */
      createCaption() {
        const caption = mk('caption');
        this.append(caption);
        return caption;
      },
      createTHead() {
        const head = mk('thead');
        this.append(head);
        return head;
      },
      createTBody() {
        const body = mk('tbody');
        this.append(body);
        return body;
      },
      insertRow() {
        const row = mk('tr');
        this.rows.push(row);
        this.append(row);
        return row;
      },
    };
    nodes.push(node);
    return node;
  };
  return {createElement: mk, nodes};
}

/* Descendant walk over the same length/index interface a live HTMLCollection offers, so the probe asks
   "is this painted inside this host" rather than trusting a flat list of every node the run created. */
/* Descendant walk over the same length/index interface a live HTMLCollection offers, so the probe asks
   "is this painted inside this host" rather than trusting a flat list of every node the run created. */
function holdsId(node, id) {
  const kids = node.children;
  for (let index = 0; index < kids.length; index += 1) {
    const child = kids.item(index);
    if (child.id === id || holdsId(child, id)) return true;
  }
  return false;
}
/* Reads a host's children the way the module must: length and indexing only, because a live
   HTMLCollection supports nothing else. Used by the assertions below so the suite cannot be more
   generous than the browser it stands in for. */
function summariesOf(node) {
  const kids = node.children;
  const out = [];
  for (let index = 0; index < kids.length; index += 1) {
    const child = kids.item(index);
    if (String(child.tag ?? child.tagName ?? '').toLowerCase() === 'summary') out.push(child);
  }
  return out;
}

test('the lab exposes the released zone vocabulary rather than a Studio list', () => {
  const schema = vendored('schemas/interface.schema.json');
  const scopes = schema.$defs.facets.properties.distribution.properties.scope.enum;
  assert.deepEqual(declaredZones(), scopes, 'the panel shows zones the release does not declare');
  assert.ok(scopes.length >= 2, 'the released scope set is empty');
});

test('the described deployment is admitted by the real placement law and spans every zone', () => {
  const deployment = buildReferenceDeployment();
  assert.equal(deployment.components.length, declaredZones().length + 1);
  const outcome = evaluateDeployment(JSON.stringify(deployment));
  assert.equal(outcome.error, undefined, 'the reference deployment did not evaluate: ' + outcome.error);
  const report = outcome.report;
  assert.deepEqual(report.refusals, [], 'the released vocabulary refused its own described map: '
    + JSON.stringify(report.refusals));
  assert.equal(report.result, 'ADMITTED');
  assert.deepEqual(report.zones, [...declaredZones()].sort());
  assert.equal(report.coverage.supported, false);
  assert.equal(report.coverage.exercised, false);
  assert.equal(report.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(report.qualification, 'NOT_RUN');
  assert.equal(report.sdv_classes.carried_in_release_bytes, 0);
  assert.equal(report.change_vocabulary_origin.named_in_release_bytes, false);
  /* A component naming an undeclared profile must be refused, so the panel is not a rubber stamp. */
  const invented = evaluateDeployment(JSON.stringify({
    components: [{...deployment.components[0], name: 'invented', profiles: ['not_a_released_profile']}],
  }));
  assert.equal(invented.report.result, 'REFUSED');
  assert.ok(invented.report.refusals.some((row) => row.clause === 'OAIF2-084'));
});

test('evaluateDeployment reports a refusal instead of throwing on unusable input', () => {
  assert.match(evaluateDeployment(undefined).error, /no deployment text/);
  assert.match(evaluateDeployment('{not json').error, /not valid JSON/);
  assert.match(evaluateDeployment('{"components":[]}').error ?? '', /^$/);
  const empty = evaluateDeployment('{"components":[]}');
  assert.equal(empty.report.result, 'REFUSED');
  assert.match(evaluateDeployment(JSON.stringify({components: [{name: 'x'.repeat(70_000)}]})).error, /exceeds/);
});

test('mounting the lab renders the carried authority, the law, the zones and the corpus', () => {
  const doc = makeDocument();
  const root = doc.createElement('div');
  renderOaif5ZonalLab(doc, root);
  const rendered = root.textContent;
  for (const value of [
    OAIF_AUTHORITY.release, OAIF_AUTHORITY.interface_format, OAIF_AUTHORITY.canonical_profile,
    OAIF_AUTHORITY.canonical_profile_version, OAIF_AUTHORITY.commit, OAIF_AUTHORITY.tree,
    OAIF_AUTHORITY.edition6.format, OAIF_AUTHORITY.edition6.publication,
    OAIF_AUTHORITY.edition6.rights_decision,
  ]) assert.ok(rendered.includes(value), 'the panel never shows the carried value ' + value);
  /* The edition axis is shown exactly as the released control records state it. Every value here is read
     out of the vendored bytes, so this leg fails if the carrier drifts from the release AND if the panel
     stops rendering the words the release uses: publication "blocked" and the pending decisions are
     upstream state, and a panel that rendered something greener would be fabrication. */
  const editionRelease = vendored('edition6/release.json');
  const editionProvenance = vendored('edition6/provenance.json');
  assert.equal(OAIF_AUTHORITY.edition6.format, editionRelease.format, 'the carried edition format is not the released token');
  assert.equal(OAIF_AUTHORITY.edition6.publication, editionRelease.publication, 'the carried edition publication is not the released word');
  assert.deepEqual(OAIF_AUTHORITY.edition6.decisions, editionRelease.decisions, 'the carried edition decisions are not the released set');
  assert.equal(OAIF_AUTHORITY.edition6.rights_decision, editionProvenance.rightsDecision, 'the carried rights state is not the released one');
  assert.ok(rendered.includes(editionRelease.publication) && rendered.includes(editionProvenance.rightsDecision),
    'the panel rendered the edition axis without the released status words');
  const labSource = readFileSync(join(ROOT, 'studio/oaif5-zonal-lab.mjs'), 'utf8');
  /* Scoping matters: the same tokens recur legitimately elsewhere in the module — in candidateAuthority()'s
     comparison of the parsed carrier against the expected release, in the host-reference admission check, and
     inside the embedded carrier payload itself — where they refuse a drifted release instead of displaying a
     Studio word for it. Grading those as fabrication is a false positive; this slice grades only the code
     that builds the panel rows, and refuses to pass on an empty slice. */
  const renderHead = labSource.indexOf('function renderAuthority(');
  assert.ok(renderHead >= 0, 'renderAuthority is gone from the lab module: this guard would pass on nothing');
  const renderBody = labSource.slice(renderHead, labSource.indexOf('\n}', renderHead));
  assert.ok(renderBody.length > 400, 'the renderAuthority slice is too short to hold the edition rows: ' + renderBody.length);
  for (const [row, access] of [
    ['Edition bundle format', 'OAIF_AUTHORITY.edition6.format'],
    ['Edition publication', 'OAIF_AUTHORITY.edition6.publication'],
    ['Edition decisions', 'OAIF_AUTHORITY.edition6.decisions'],
    ['Edition rights', 'OAIF_AUTHORITY.edition6.rights_decision'],
  ]) assert.ok(renderBody.includes(row) && renderBody.includes(access),
    row + ' is no longer rendered from ' + access);
  assert.ok(!/['"`]oaif\/6\.0\.0['"`]/.test(renderBody),
    'the panel states the edition format token itself instead of reading it from the carrier');
  assert.ok(!/['"`](blocked|pending)['"`]/.test(renderBody),
    'the panel hard-codes an edition status instead of rendering the carried release state');
  for (const clause of Object.keys(OAIF_AUTHORITY.placement_clauses)) {
    assert.ok(rendered.includes(clause), clause + ' is carried but never rendered');
    assert.ok(rendered.includes(OAIF_AUTHORITY.placement_clauses[clause].slice(0, 40)),
      clause + ' is rendered without its released text');
  }
  for (const scope of declaredZones()) assert.ok(rendered.includes('zone-' + scope), scope + ' is not in the map');
  for (const device of OAIF_AUTHORITY.compute_devices) {
    assert.ok(rendered.includes(device), 'the released substrate ' + device + ' never appears');
  }
  for (const timing of OAIF_AUTHORITY.timing_classes) {
    assert.ok(rendered.includes(timing), 'the released timing class ' + timing + ' never appears');
  }
  assert.ok(rendered.includes('NOT_AUTHORIZED') && rendered.includes('NOT_RUN'),
    'the panel rendered its results without the standing status words');
  assert.ok(rendered.includes(String(OAIF_AUTHORITY.sdv_class_claim.claimed_count)),
    'the architecture-class count is not stated on screen');
  /* The corpus leg is driven by a button; clicking it must actually run the real runner. */
  const scorer = doc.nodes.find((node) => node.tag === 'button' && node.text.includes('Score the carried corpus'));
  assert.ok(scorer, 'the corpus leg was not rendered');
  const run = scorer.listeners.find((entry) => entry.type === 'click');
  assert.ok(run, 'the corpus button carries no handler');
  return run.handler().then(async () => {
    const score = await scoreCorpus();
    assert.equal(score.failed, 0, 'the corpus the panel would show has failing vectors: ' + score.failing.join(', '));
    const after = root.textContent;
    assert.ok(after.includes(score.profile), 'clicking did not render the scored profile');
    assert.ok(after.includes(String(score.vectors)), 'clicking did not render the vector count');
  });
});

/* The served host is <details id="oaif5ZonalLab"> with a <summary> authored in index.html. Until
   2026-12-28 the render cleared the host without re-emitting that summary, which removed the panel's
   only open control and its accessible name — tools/browser-smoke.mjs then timed out waiting for
   `#oaif5ZonalLab > summary`. Both limbs below are that bug's shape: a host that ships a caption keeps
   it, and a host that ships none is still openable. */
test('re-rendering leaves the panel openable: the authored summary survives and a bare host gains one', () => {
  const doc = makeDocument();
  const details = doc.createElement('details');
  const authored = doc.createElement('summary');
  authored.textContent = 'OAIF 6.0.0 zonal architecture and canonicalisation lab';
  details.append(authored);
  /* Positive control for the shape this fake now claims: an array method is absent and the collection
     is not iterable, as in a browser. Without these two lines the whole suite would pass against an
     ordinary Array and the hazard class would be unmeasured again. */
  assert.equal(typeof details.children.map, 'undefined',
    'the fake must not hand out an Array for Element.children, or a module reading .map off it passes here and throws in a browser');
  assert.throws(() => [...details.children], TypeError,
    'the fake is iterable, which a live HTMLCollection is not');
  renderOaif5ZonalLab(doc, details);
  const kept = summariesOf(details);
  assert.equal(kept.length, 1, 'the re-render must leave exactly one open control, got ' + kept.length);
  assert.equal(details.children.item(0), kept[0], 'the open control must be the first child, or the panel opens on prose');
  assert.equal(kept[0].textContent, 'OAIF 6.0.0 zonal architecture and canonicalisation lab',
    'the re-render rewrote the caption, so the accessible name of the panel changed under the authoring surface');
  const bare = doc.createElement('div');
  renderOaif5ZonalLab(doc, bare);
  const added = summariesOf(bare);
  assert.equal(added.length, 1, 'a host that shipped no summary must be given one, not left unopenable');
  assert.ok(added[0].textContent.includes(String(OAIF_AUTHORITY.release)),
    'the fallback caption must name the carried release rather than invent a version: ' + added[0].textContent);
  /* The mount has to reach the leg the browser reads: the evolution inputs are created during the same
     append, so their absence means the render aborted part-way, which is what the browser showed. The
     status line is asserted through the node the render RETURNS, not a copy, so writing a verdict into a
     paragraph that never entered the host fails here as it fails on screen. */
  assert.ok(holdsId(details, 'oaif5EvolutionBefore') && holdsId(details, 'oaif5EvolutionAfter'),
    'the authored host never painted the evolution inputs, so the mount aborted part-way');
  assert.ok(holdsId(bare, 'oaif5ZonalInput') && holdsId(bare, 'oaif5ZonalResult'),
    'the bare host never painted its workbench, so the mount aborted part-way');
  const second = renderOaif5ZonalLab(doc, bare);
  assert.ok(holdsId(bare, second.status.id), 'the render writes a status paragraph the host never contains: #'
    + second.status.id + ' is unreachable, so no page or leg can read a verdict');
  assert.ok(holdsId(details, 'oaif5ZonalStatus'), 'the authored host lost its status line, which the legs write their verdict into');
  assert.ok(String(details.children.item(0).textContent).length > 0, 'the re-emitted summary lost its caption');
});

/* A Playwright click and fill wait for VISIBILITY, which no Node fake can express: a control inside a
   closed <details> still answers textContent and inputValue, and is still unclickable. Pilot 52238795563
   died exactly there — tools/browser-smoke.mjs:168, TimeoutError, "element is not visible" — while every
   Node leg stayed green, because the read-only assertions in that block all pass against a collapsed
   section. Two facts have to be pinned together: this lab ships its blocks collapsed, and the browser leg
   opens the block it is about to act inside. Measured 2026-12-28 over CDP in a real browser: with the host
   open, #oaif5ZonalInput and the Admit button were checkVisibility()===false and turned true only after
   their own section's summary was clicked. */
test('the lab ships its blocks collapsed, so a browser leg must open one to act inside it', () => {
  const doc = makeDocument();
  const host = doc.createElement('details');
  const caption = doc.createElement('summary');
  caption.textContent = 'OAIF 6.0.0 zonal architecture and canonicalisation lab';
  host.append(caption);
  renderOaif5ZonalLab(doc, host);
  /* Positive control: the fake must be ABLE to record an open details, or the closedness assertion below
     proves nothing about the product and only reflects an unimplemented property. */
  const control = doc.createElement('details');
  control.open = true;
  assert.equal(Boolean(control.open), true, 'this fake cannot record an open <details>, so closedness is unmeasured here');
  const blocks = [];
  const walk = (node) => {
    const kids = node.children;
    for (let index = 0; index < kids.length; index += 1) {
      const child = kids.item(index);
      if (String(child.tag ?? '').toLowerCase() === 'details') blocks.push(child);
      walk(child);
    }
  };
  walk(host);
  assert.ok(blocks.length >= 2, 'the lab renders no collapsible blocks, so this pin measures nothing');
  for (const id of ['oaif5ZonalInput', 'oaif5ConformanceResult']) {
    const block = blocks.filter((candidate) => holdsId(candidate, id))[0];
    assert.ok(block, '#' + id + ' is no longer inside a collapsible block, so the browser leg that clicks a '
      + 'summary before touching it is clicking for nothing');
    assert.ok(!block.open, '#' + id + ' now renders inside an OPEN block: keep the smoke helper idempotent, '
      + 'or its summary click closes the section it was meant to reveal');
  }
});

test('the smoke leg opens the lab block before it clicks or fills inside it', () => {
  const smoke = readFileSync(join(ROOT, 'tools/browser-smoke.mjs'), 'utf8');
  const pairs = [["openLabSection('#oaif5ZonalInput')", "'Admit the described deployment'}).click()"],
    ["openLabSection('#oaif5ConformanceResult')", "'Score the carried corpus'}).click()"]];
  for (const [open, act] of pairs) {
    assert.ok(smoke.includes(open), 'the browser leg lost the disclosure ' + open
      + ', so the action that follows it targets a control a browser considers invisible');
    assert.ok(smoke.indexOf(open) < smoke.indexOf(act), open + ' must run before ' + act
      + ': clicking or filling inside a collapsed section can only time out');
    assert.ok(smoke.indexOf(act) > -1, 'the leg lost ' + act + ', so this pin has no ordering to measure');
  }
  assert.match(smoke, /if\(!await box\.evaluate\(\(node\)=>node\.open\)\)await box\.locator\('> summary'\)\.click\(\);/,
    'the disclosure helper must open a CLOSED block only, so a block that is already open is not clicked shut');
  assert.match(smoke, /assert\.equal\(await box\.evaluate\(\(node\)=>node\.open\),true,/,
    'the helper must prove the block opened, so the next failure names the collapsed section instead of timing out');
});

test('Genesis demonstration is mounted before historical authority and waits for hosted observations', () => {
  const doc=makeDocument(); const host=doc.createElement('details');
  renderOaif5ZonalLab(doc,host);
  assert.ok(holdsId(host,'oaif6GenesisMainStatus'));
  assert.match(host.textContent,/Genesis demonstration — OAIF 6\.0\.0/);
  assert.match(host.textContent,/Awaiting hosted Genesis campaign result/);
});
test('Genesis reference binds exact main source and rejects invented or stale host identity', async () => {
  const {OAIF6_GENESIS_ORIGIN,inspectGenesisMainReference,inspectGenesisHostReport}=await import('../studio/oaif5-zonal-lab.mjs');
  // The identity is DERIVED from the single authority home, not restated as a hand-copied literal
  // here. The literal this line used to carry was a sixth copy of the pinned revision and it went
  // stale silently on the re-key: the workbench reads commit and tree out of the generated carrier,
  // the carrier out of the vendored pin, and the pin out of core/oaif-revision.mjs, so comparing the
  // workbench's own value against the home closes that whole chain in one assertion. A stale embed,
  // a stale carrier or a stale pin each fail here and name the surface that drifted.
  assert.equal(OAIF6_GENESIS_ORIGIN.commit, PINNED_OAIF_REVISION, 'the Genesis authority names a revision other than the pinned OAIF release');
  assert.equal(OAIF6_GENESIS_ORIGIN.tree, PINNED_OAIF_TREE, 'the Genesis authority names a tree other than the pinned OAIF release tree');
  const checked=await inspectGenesisMainReference();
  assert.equal(checked.document.format,'oaif/6.0.0');
  assert.equal(checked.document.node.length,6);
  assert.equal(checked.document.contract.members.length,21);
  assert.match(checked.bundle_digest,/^sha256:[0-9a-f]{64}$/);
  assert.throws(()=>inspectGenesisHostReport({},undefined),/Load exact Genesis/);
  assert.throws(()=>inspectGenesisHostReport({status:'HOST_REFERENCE_PASS'},checked),/campaign schema/);
  const stale={schema:'zarc.genesis-oaif6-main-campaign/1',status:'HOST_REFERENCE_PASS',
    scope:'SYNTHETIC_HOST_REFERENCE_WITH_ACTUAL_LOCAL_SOCKETS',native_ecu_execution:'NOT RUN',
    physical_timing:'NOT ASSERTED',acceptance:'NOT RUN',
    admission:{status:'CANDIDATE_ADMITTED',format:'oaif/6.0.0',specification:'old'}};
  assert.throws(()=>inspectGenesisHostReport(stale,checked),/Main pin mismatch/);
});

  test('the absent zonal vocabulary is measured by a walk that can report presence', async () => {
    const {genesisAbsentVocabulary, inspectGenesisMainReference} = await import('../studio/oaif5-zonal-lab.mjs');
    const {document: bundle} = await inspectGenesisMainReference();
    const probe = genesisAbsentVocabulary(bundle);
    // Anti-vacuity first: a walk that found no keys would make every absence below trivially true.
    assert.ok(probe.keyCount > 100, 'the key walk found ' + probe.keyCount + ' keys, too few to evidence any absence');
    // The controls are the positive arm: keys that DO exist must be reported as existing.
    assert.equal(probe.controls.length, 2, 'the guard must keep its declared positive controls');
    for (const row of probe.controls) {
      assert.ok(row.keyMatches >= 1, 'control needle ' + row.needle + ' matched nothing, so the walk is broken rather than the data absent');
    }
    for (const row of probe.absent) {
      assert.equal(row.keyMatches, 0, 'the panel declares ' + row.needle + ' absent but the carrier matches it at ' + row.paths.join(', '));
    }
    // A needle that the carrier does carry must come back present: zeros are evidence, not a constant.
    const present = genesisAbsentVocabulary(bundle, ['zone'], ['zone']);
    assert.ok(present.absent[0].keyMatches >= 1, 'the walk cannot report a present key, so its zeros prove nothing');
    // And the guard must flip when a power axis actually arrives, otherwise the panel would keep
    // declaring an absence that the data had outgrown.
    const injected = structuredClone(bundle);
    injected.node[0].sleep_state = {wake: 1, power_domain: 'front'};
    const after = genesisAbsentVocabulary(injected);
    for (const needle of ['sleep', 'wake', 'power']) {
      const row = after.absent.find((entry) => entry.needle === needle);
      assert.ok(row.keyMatches >= 1, 'injecting a ' + needle + ' key still reads as absent: the guard is decorative');
    }
    const clean = genesisAbsentVocabulary(structuredClone(bundle));
    assert.equal(clean.absent.reduce((sum, row) => sum + row.keyMatches, 0), 0, 'the clone diverged from the measured bundle');
  });

test('the bundle schema parses on the derived carrier route and the same bytes still refuse as an instance document', async () => {
  /* The Edition 6 re-key to 154a75858 collided with the strict-integer guard exactly the way ZARC
     documented in 2d7a7982: upstream #508 spelled the bundle schema's float bounds as IEEE-754
     literals, which the instance-document rule of specification/core.md section 2 refuses BY DESIGN,
     while upstream's own CI reads that schema with a JSON Schema validator. The Studio answer mirrors
     the ZARC split: a narrow carrier route relaxes ONE clause (out-of-range numbers written with
     float spelling) for paths that are schema-suffixed MEMBERS OF THE EMBEDDED CORPUS, and every
     other limit stays. This test pins both directions and each preserved limit. */
  const {parseOaif6Candidate, parseOaif6SchemaCarrier, OAIF6_SCHEMA_CARRIERS} =
    await import('../studio/oaif5-zonal-lab.mjs');
  const carrier = 'edition6/bundle.schema.json';
  const bytes = readFileSync(join(ROOT, 'examples/oaif-6.0.0', carrier), 'utf8');
  // The carrier set is derived from the corpus, never typed: exactly the schema-suffixed inputs.
  assert.deepEqual([...OAIF6_SCHEMA_CARRIERS], [carrier],
    'the carrier set is not the schema-suffixed membership of the embedded corpus');
  // Carrier direction: the pinned bytes parse and the IEEE-754 bounds survive as numbers.
  const schema = parseOaif6SchemaCarrier(bytes, carrier);
  assert.equal(typeof schema, 'object');
  assert.ok(JSON.stringify(schema).includes('1.7976931348623157e+308'),
    'the carrier parse did not carry the float bounds through');
  // Document direction: the SAME bytes refuse as a candidate instance document — the exemption is
  // route-scoped, not reader-scoped. This is the assertion a loosened global reader would fail.
  assert.throws(() => parseOaif6Candidate(bytes), /Number outside interoperable JSON range/,
    'the instance-document route accepted carrier bytes');
  // Limits kept on the carrier route, each pinning one clause that was NOT relaxed:
  assert.throws(() => parseOaif6SchemaCarrier(bytes, 'examples/temperature.json'),
    /Not a pinned schema carrier/, 'a non-corpus path rode the carrier route');
  assert.throws(() => parseOaif6SchemaCarrier('{"a":1.7976931348623157e+308,"a":2}', carrier),
    /duplicate JSON key/, 'the carrier route lost the duplicate-key refusal');
  assert.throws(() => parseOaif6SchemaCarrier('['.repeat(70) + '1.7976931348623157e+308' + ']'.repeat(70), carrier),
    /nesting or node ceiling/, 'the carrier route lost the depth ceiling');
  assert.throws(() => parseOaif6SchemaCarrier('{"b":"' + 'x'.repeat(129 * 1024) + '"}', carrier),
    /input byte limit/, 'the carrier route lost the byte ceiling');
  assert.throws(() => parseOaif6SchemaCarrier('[1.7976931348623157e+308]', carrier),
    /top-level document must be an object/, 'the carrier route lost the top-level object rule');
  // The relaxation is spelling-keyed, mirroring ZARC's int/float separation: an out-of-range
  // INTEGER-spelled token refuses on both routes, and a float spelling that parses non-finite does too.
  assert.throws(() => parseOaif6SchemaCarrier('{"n":9007199254740992}', carrier),
    /Number outside interoperable JSON range/, 'the carrier route admitted an integer-spelled out-of-range number');
  assert.throws(() => parseOaif6SchemaCarrier('{"n":1e1000}', carrier),
    /Number outside interoperable JSON range/, 'the carrier route admitted a non-finite number');
  assert.throws(() => parseOaif6Candidate('{"n":9007199254740992}'),
    /Number outside interoperable JSON range/, 'the document route lost the interoperable-range rule');
});
