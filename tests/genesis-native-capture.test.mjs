// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// Wiring test for studio/genesis-native-capture.mjs, the retained-evidence panel that
// studio/runtime.mjs mounts. The module is DOM-only, so this suite drives it through the same
// entry point the page uses — mountGenesisNativeCapture(anchor, download) — against a recording
// fake document, and asserts what the panel actually renders.
//
// The fake has no behaviour of its own beyond storing text, children and click handlers. Two
// deliberate fidelity choices: Element.append() returns undefined (as in the browser, so a module
// that chained it would fail here rather than in the field), and a <select> defaults its value to
// the first option it is given. One known gap: setting an <input type=file>'s value to '' does not
// clear this stub's `files`, so close() is asserted on the visible state, not on file references.
//
// NOT browser-verified: this is a Node unit test of a DOM consumer. Nothing here proves the panel
// renders in a real browser, and nothing here is native execution, bench contact or acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {GENESIS_CAPTURE_ROLES, MAX_GENESIS_CAPTURE_BYTES} from '../studio/runtime-observation.mjs';

/* ---- minimal recording DOM ------------------------------------------------------------------ */
function makeElement(tag) {
  const kids = [];
  const el = {
    tag, attrs: {}, hidden: false, disabled: false, value: '', files: null, text: '', parent: null, _kids: kids,
    get textContent() { return el.text + kids.map((k) => k.textContent).join(''); },
    set textContent(v) { el.text = String(v); kids.length = 0; },
    /* Browser Element.append() returns undefined; kept that way on purpose. */
    append(...rest) {
      for (const child of rest) {
        if (child && child.tag) { child.parent = el; kids.push(child); }
        else el.text += String(child);
      }
      return undefined;
    },
    replaceChildren(...nodes) {
      kids.length = 0; el.text = '';
      for (const child of nodes) if (child && child.tag) { child.parent = el; kids.push(child); }
      if (tag === 'select' && kids.length) el.value = String(kids[0].value ?? '');
      return undefined;
    },
    setAttribute(name, value) { el.attrs[name] = String(value); },
    getAttribute(name) { return Object.hasOwn(el.attrs, name) ? el.attrs[name] : null; },
    removeAttribute(name) { delete el.attrs[name]; },
    insertRow() { const row = makeElement('tr'); row.parent = el; kids.push(row); return row; },
    insertCell() { const cell = makeElement('td'); cell.parent = el; kids.push(cell); return cell; },
    createTHead() { const head = makeElement('thead'); head.parent = el; kids.push(head); return head; },
    createTBody() { const body = makeElement('tbody'); body.parent = el; kids.push(body); return body; },
    after(node) {
      const parent = el.parent;
      if (!parent) return;
      node.parent = parent;
      parent._kids.splice(parent._kids.indexOf(el) + 1, 0, node);
    },
    remove() {
      const parent = el.parent;
      if (!parent) return;
      const at = parent._kids.indexOf(el);
      if (at >= 0) parent._kids.splice(at, 1);
      el.parent = null;
    },
  };
  if (tag === 'input') Object.defineProperty(el, 'valueAsNumber', {get: () => (el.value === '' ? NaN : Number(el.value))});
  return el;
}
globalThis.document = {
  createElement: (tag) => makeElement(tag),
  createElementNS: (_ns, tag) => makeElement(tag),
};
globalThis.Option = class Option {
  constructor(text, value) { this.tag = 'option'; this.text = String(text); this.value = String(value); this._kids = []; }
  get textContent() { return this.text; }
};

const {mountGenesisNativeCapture} = await import('../studio/genesis-native-capture.mjs');

/* ---- capture fixtures ----------------------------------------------------------------------- */
const P = 'ZARC-GENESIS-HPC ';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
/* bytesOf: a plain string gains the central prefix, a '~' prefix marks verbatim capture noise. */
const bytesOf = (lines) => new TextEncoder().encode(lines.map((l) => (l.startsWith('~') ? l.slice(1) : P + l)).join('\n') + '\n');
const ROUND_FULL = [
  'READY zones=5',
  'SAMPLE seq=1 zone=1 value=1', 'SAMPLE seq=1 zone=2 value=0', 'SAMPLE seq=1 zone=3 value=0',
  'SAMPLE seq=1 zone=4 value=1', 'SAMPLE seq=1 zone=5 value=1',
  'ACK seq=1 zone=1 led=1', 'ACK seq=1 zone=2 led=0', 'ACK seq=1 zone=3 led=0',
  'ACK seq=1 zone=4 led=1', 'ACK seq=1 zone=5 led=1',
  'ROUND seq=1 complete=1 warning=1',
  'SAMPLE seq=2 zone=1 value=0', 'SAMPLE seq=2 zone=2 value=1', 'SAMPLE seq=2 zone=3 value=1',
  'SAMPLE seq=2 zone=4 value=0', 'SAMPLE seq=2 zone=5 value=0',
  'ACK seq=2 zone=1 led=0', 'ACK seq=2 zone=2 led=1', 'ACK seq=2 zone=3 led=1',
  'NO_ACK seq=2 zone=4 led=0', 'ACK seq=2 zone=5 led=1',
  'ROUND seq=2 complete=1 warning=1',
];
/* One zone reported unavailable in the only round, so the panel must show a gap instead of a zero. */
const ROUND_GAP = [
  'READY zones=5',
  'SAMPLE seq=1 zone=1 value=1', 'SAMPLE seq=1 zone=2 value=0', 'UNAVAILABLE seq=1 zone=3',
  'SAMPLE seq=1 zone=4 value=0', 'SAMPLE seq=1 zone=5 value=0',
  'ACK seq=1 zone=1 led=0', 'ACK seq=1 zone=2 led=0', 'ACK seq=1 zone=4 led=0', 'ACK seq=1 zone=5 led=0',
  'ROUND seq=1 complete=0 warning=0',
];
/* One closed round plus a half-open trailing round the reader must exclude. */
const TRAILING = [...ROUND_FULL.slice(0, 12), 'SAMPLE seq=2 zone=1 value=1'];

const fileOf = (bytes) => ({size: bytes.length, arrayBuffer: async () => bytes.slice().buffer});
/* Every assertion below waits on the promise the module's own click handler returns, so no
   timing assumption is made about when the platform digest settles. */

async function mount(lines = ROUND_FULL) {
  const root = makeElement('div');
  const anchor = makeElement('div');
  root.append(anchor);
  const downloads = [];
  const api = mountGenesisNativeCapture(anchor, (name, text) => downloads.push({name, text}));
  const byTag = (tag) => {
    const out = [];
    const walk = (node) => { for (const kid of node._kids ?? []) { if (kid.tag === tag) out.push(kid); walk(kid); } };
    walk(root);
    return out;
  };
  const inputs = byTag('input');
  const buttons = byTag('button');
  const named = (text) => buttons.find((b) => b.textContent.includes(text));
  const rows = (index) => byTag('tbody')[index]._kids.map((row) => row._kids.map((c) => c.textContent));
  const panel = byTag('details')[0];
  const fake = {
    api, root, anchor, downloads, byTag, named, rows,
    panel,
    file: inputs[0],
    pin: inputs.find((i) => i.type === 'text'),
    sequence: inputs.find((i) => i.type === 'number'),
    select: byTag('select')[0],
    read: named('Inspect raw capture'), clear: named('Clear capture'), save: named('Export derived capture'),
    previous: named('Previous sequence'), next: named('Next sequence'),
    status: byTag('p').find((p) => p.attrs.role === 'status'),
    provenance: byTag('pre')[0],
    tables: byTag('table'),
    text: () => panel.textContent,
    /* A browser renders nothing for a hidden subtree, so "stated in the DOM" and "shown to the
       operator" are different claims. This collector honours `hidden` the way the surface must. */
    visibleText: () => {
      const out = [];
      const walk = (el) => { if (el.hidden) return; out.push(el.text ?? ''); for (const kid of el._kids ?? []) walk(kid); };
      walk(panel);
      return out.join('');
    },
  };
  await load(fake, lines);
  return fake;
}
async function load(fake, lines) {
  const bytes = bytesOf(lines);
  fake.file.files = [fileOf(bytes)];
  fake.pin.value = sha(bytes);
  return bytes;
}

test('mounting the surface states offline, unverified and not live before any inspection', async () => {
  const fake = await mount();
  assert.equal(fake.root._kids.indexOf(fake.panel), fake.root._kids.indexOf(fake.anchor) + 1,
    'the panel was not inserted directly after the anchor');
  assert.match(fake.text(), /Genesis five-zone native capture . OFFLINE \/ NOT LIVE/);
  assert.equal(fake.status.textContent, 'UNAVAILABLE — no independently pinned Genesis capture inspected.');
  assert.match(fake.text(), /does not start, connect to, or control a vehicle/);
  assert.match(fake.text(), /not independent GPIO readback/);
  assert.match(fake.text(), /Acknowledgement does not establish actuation/);
  assert.equal(fake.save.disabled, true, 'export is offered with no retained artefact');
  assert.equal(fake.read.disabled, false, 'the inspect control is unavailable');
  assert.deepEqual(fake.select._kids.map((o) => o.value), [...GENESIS_CAPTURE_ROLES]);
  assert.equal(fake.provenance.textContent, '');
  assert.equal(fake.visibleText().includes('Completed-capture zone counts'), false,
    'the result tables are rendered to the operator before any inspection');
});

test('the panel refuses a capture with no file and a digest that is not a lowercase pin', async () => {
  const fake = await mount();
  fake.file.files = null;
  fake.pin.value = '';
  await fake.read.onclick();
  assert.match(fake.status.textContent, /Capture refused — Select a raw UART capture of at most 32 MiB/);
  assert.equal(fake.text().includes('acceptance NOT RUN'), false, 'a refusal rendered a verdict');
  await load(fake, ROUND_FULL);
  fake.pin.value = sha(bytesOf(ROUND_FULL)).toUpperCase();
  await fake.read.onclick();
  assert.match(fake.status.textContent, /Capture refused — Independent lowercase capture SHA-256 required/);
  fake.pin.value = 'a'.repeat(63);
  await fake.read.onclick();
  assert.match(fake.status.textContent, /Capture refused — Independent lowercase capture SHA-256 required/);
  assert.equal(fake.provenance.textContent, '');
  // Behavioural form of the same rule, independent of the refusal wording: the surface must not
  // read the operator's file at all until there is a well-formed pin to compare the bytes against.
  const good = bytesOf(ROUND_FULL);
  let reads = 0;
  fake.file.files = [{size: good.length, arrayBuffer: async () => { reads += 1; return good.slice().buffer; }}];
  fake.pin.value = 'deadbeef';
  await fake.read.onclick();
  assert.equal(reads, 0, 'a malformed pin still read the capture bytes');
  fake.pin.value = sha(good);
  await fake.read.onclick();
  assert.equal(reads, 1, 'a well-formed pin refused to read the capture bytes');
  assert.match(fake.status.textContent, /^OFFLINE/);
});

test('the file guard uses the published capture ceiling and rejects an empty file', async () => {
  const fake = await mount();
  const over = new Uint8Array(MAX_GENESIS_CAPTURE_BYTES + 1);
  fake.file.files = [{size: over.length, arrayBuffer: async () => over.buffer}];
  fake.pin.value = sha(over);
  await fake.read.onclick();
  assert.match(fake.status.textContent, /Capture refused — Select a raw UART capture of at most 32 MiB/);
  assert.equal(MAX_GENESIS_CAPTURE_BYTES, 32 * 1024 * 1024, 'the rendered bound no longer matches the module ceiling');
  fake.file.files = [{size: 0, arrayBuffer: async () => new ArrayBuffer(0)}];
  fake.pin.value = sha(new Uint8Array(0));
  await fake.read.onclick();
  assert.match(fake.status.textContent, /Capture refused —/);
  assert.equal(fake.text().includes('acceptance NOT RUN'), false);
});

test('a digest-verified capture renders as retained evidence that still claims no acceptance', async () => {
  const fake = await mount();
  await fake.read.onclick();
  assert.match(fake.status.textContent, /^OFFLINE \/ NOT LIVE · raw bytes match independent SHA-256 · 2 completed sequences/);
  assert.match(fake.status.textContent, /no incomplete trailing round/);
  assert.match(fake.status.textContent, /acceptance NOT RUN\.$/);
  const provenance = JSON.parse(fake.provenance.textContent);
  assert.equal(provenance.acceptance, 'NOT RUN');
  assert.equal(provenance.producer_authenticity, 'NOT_ESTABLISHED', 'the panel asserted a producer it never authenticated');
  assert.equal(provenance.clock_order, 'SEQUENCE_ONLY', 'the panel implied wall-clock ordering it cannot observe');
  assert.equal(provenance.source_revision, 'NOT ESTABLISHED');
  assert.equal(provenance.deployment_binding, 'NOT ESTABLISHED');
  assert.equal(provenance.project_association, 'NONE');
  assert.equal(Object.hasOwn(provenance, 'native_execution'), false, 'the provenance block implied native execution');
  assert.equal(provenance.capture_sha256, sha(bytesOf(ROUND_FULL)));
  assert.match(provenance.interpretation, /Retained capture, not host-admitted live telemetry/);
  const [current, aggregate, trend] = [fake.rows(0), fake.rows(1), fake.rows(2)];
  assert.deepEqual(current.map((r) => r[0]), [...GENESIS_CAPTURE_ROLES]);
  // The panel opens on the newest completed round, whose samples are 0,1,1,0,0.
  assert.deepEqual(current.map((r) => r[1]), ['0', '1', '1', '0', '0']);
  assert.deepEqual(current.map((r) => r[4]), ['ACK', 'ACK', 'ACK', 'NO_ACK', 'ACK']);
  assert.deepEqual(aggregate.map((r) => r[0]), [...GENESIS_CAPTURE_ROLES]);
  assert.deepEqual(aggregate.map((r) => r[1]), ['2', '2', '2', '2', '2'], 'valid samples must be summed from the rounds');
  assert.deepEqual(aggregate.map((r) => r[2]), ['0', '0', '0', '0', '0']);
  assert.deepEqual(aggregate.map((r) => r[3]), ['2', '2', '2', '1', '2'], 'ACK counts must not absorb NO_ACK rows');
  assert.equal(trend.length, 2, 'one trend row per captured sequence in the window');
  assert.match(fake.text(), /recorded only/);
  const shown = fake.visibleText();
  assert.match(shown, /Selected sequence — observed zone status/);
  assert.match(shown, /Completed-capture zone counts/, 'an admitted capture kept its tables hidden');
  assert.match(shown, /Captured sequence/, 'an admitted capture kept the sequence picker hidden');
});

test('the derived export carries the retained verdicts untouched', async () => {
  const fake = await mount();
  await fake.read.onclick();
  assert.equal(fake.downloads.length, 0, 'export happened without a click');
  fake.save.onclick();
  assert.equal(fake.downloads.length, 1);
  assert.equal(fake.downloads[0].name, 'zarc-genesis-native-capture-derived.json');
  const exported = JSON.parse(fake.downloads[0].text);
  assert.equal(exported.schema, 'zarc.genesis-native-capture/1');
  assert.equal(exported.acceptance, 'NOT RUN');
  assert.equal(exported.producer_authenticity, 'NOT_ESTABLISHED');
  assert.equal(exported.clock_order, 'SEQUENCE_ONLY');
  assert.equal(exported.completed_rounds, 2);
  assert.equal(exported.rounds.length, 2);
  assert.equal(Object.hasOwn(exported, 'native_execution'), false);
  assert.equal(Object.hasOwn(exported, 'sourceRevision'), false);
});

test('a pin mismatch clears the surface instead of showing unverified content', async () => {
  const fake = await mount();
  await fake.read.onclick();
  assert.match(fake.status.textContent, /^OFFLINE/);
  // Editing the digest pin must invalidate before anything is re-inspected.
  fake.pin.oninput();
  assert.match(fake.status.textContent, /capture selection or digest changed; inspect again/);
  assert.equal(fake.provenance.textContent, '');
  assert.equal(fake.save.disabled, true);
  fake.pin.value = sha(bytesOf(ROUND_GAP));
  await fake.read.onclick();
  assert.match(fake.status.textContent, /Capture refused — Capture digest mismatch/);
  assert.equal(fake.provenance.textContent, '', 'a refused capture left provenance on screen');
  assert.equal(fake.text().includes('acceptance NOT RUN'), false);
});

test('an incomplete trailing round is announced as excluded from the counts', async () => {
  const fake = await mount(TRAILING);
  await fake.read.onclick();
  assert.match(fake.status.textContent, /1 completed sequences · incomplete trailing round \(excluded\)/);
  assert.match(fake.status.textContent, /acceptance NOT RUN\.$/);
  const aggregate = fake.rows(1);
  assert.equal(aggregate.length, GENESIS_CAPTURE_ROLES.length);
  // Only the closed round may be counted: the excluded half-round adds no sample anywhere.
  assert.deepEqual(aggregate.map((r) => r[1]), ['1', '1', '1', '1', '1']);
  assert.deepEqual(aggregate.map((r) => r[2]), ['0', '0', '0', '0', '0']);
  assert.equal(fake.rows(2).length, 1, 'the trend window admitted the excluded round');
});

test('a boot marker with no completed round admits no zone measurement', async () => {
  const fake = await mount(['READY zones=5', '~noise']);
  await fake.read.onclick();
  assert.match(fake.status.textContent, /0 completed sequences/);
  assert.match(fake.text(), /UNAVAILABLE — boot marker present but no completed round; no zone measurements admitted\./);
  const shown = fake.visibleText();
  assert.match(shown, /no zone measurements admitted/);
  assert.equal(shown.includes('Selected sequence — observed zone status'), false,
    'the round table is shown to the operator with no admitted round');
  assert.equal(shown.includes('Completed-capture zone counts'), false,
    'the aggregate table is shown to the operator with no admitted round');
  assert.equal(shown.includes('Captured sequence'), false, 'the sequence picker is shown with no admitted round');
  assert.equal(fake.select.disabled, true, 'zone selection was enabled with no data');
  assert.equal(fake.sequence.disabled, true, 'sequence entry was enabled with no data');
  assert.equal(fake.next.disabled, true);
  assert.equal(fake.rows(1).length, 0, 'the aggregate table was populated with no admitted round');
});

test('a stale inspection cannot publish over a newer selection', async () => {
  const fake = await mount();
  const bytes = bytesOf(ROUND_FULL);
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  fake.file.files = [{size: bytes.length, arrayBuffer: () => pending}];
  fake.pin.value = sha(bytes);
  const inflight = fake.read.onclick();
  assert.equal(fake.status.textContent, 'Inspecting raw capture and independent digest…');
  assert.equal(fake.read.disabled, true, 'a second inspect can be started while one is in flight');
  // The operator changes the selection while the read is in flight.
  fake.file.onchange();
  release(bytes.slice().buffer);
  await inflight;
  assert.match(fake.status.textContent, /capture selection or digest changed; inspect again/);
  assert.equal(fake.provenance.textContent, '', 'a stale read published a result');
  assert.equal(fake.text().includes('acceptance NOT RUN'), false);
  assert.equal(fake.read.disabled, false, 'the dropped read left the control dead after invalidate() re-armed it');
});

test('sequence navigation is bounded by the completed rounds', async () => {
  const fake = await mount();
  await fake.read.onclick();
  assert.equal(fake.sequence.value, '2', 'the panel does not open on the newest completed round');
  assert.equal(fake.sequence.max, '2');
  assert.equal(fake.next.disabled, true, 'next is enabled past the last completed round');
  fake.previous.onclick();
  assert.equal(fake.sequence.value, '1');
  assert.equal(fake.previous.disabled, true, 'previous is enabled before the first round');
  fake.sequence.value = '99';
  fake.sequence.onchange();
  assert.equal(fake.sequence.value, '2', 'an out-of-range sequence was not clamped to the last round');
  fake.previous.onclick();
  fake.sequence.value = '0';
  fake.sequence.onchange();
  assert.equal(fake.sequence.value, '1', 'a zero sequence escaped the round bound');
  fake.sequence.value = '';
  fake.sequence.onchange();
  assert.equal(fake.sequence.value, '1', 'a blank sequence overwrote the last valid selection');
});

test('the trend view is labelled as sequence only and never zero-fills a gap', async () => {
  const fake = await mount(ROUND_GAP);
  await fake.read.onclick();
  assert.match(fake.text(), /Missing points omitted, never zero-filled/);
  assert.match(fake.text(), /Sequence \(not time\)/);
  const svg = fake.byTag('svg')[0];
  assert.match(svg.attrs['aria-label'], /No time axis/);
  assert.match(svg.attrs['aria-label'], /discrete samples, command and acknowledgement/);
  // Zone 3 was reported unavailable: it must render as UNAVAILABLE, never as a zero sample.
  fake.select.value = GENESIS_CAPTURE_ROLES[2];
  fake.select.onchange();
  const trend = fake.rows(2);
  assert.deepEqual(trend.map((r) => r[1]), ['UNAVAILABLE']);
  assert.deepEqual(trend.map((r) => r[2]), ['UNAVAILABLE']);
  assert.deepEqual(trend.map((r) => r[3]), ['UNAVAILABLE']);
  assert.equal(trend[0][4], 'no', 'all_zones_observed was rendered as yes');
  assert.deepEqual(fake.rows(0)[2], ['rear-left', 'UNAVAILABLE', 'unavailable', 'UNAVAILABLE', 'UNAVAILABLE']);
});

test('host controls stay separate from the retained capture', async () => {
  const fake = await mount();
  assert.equal(Object.isFrozen(fake.api), true, 'the mounted surface exposes a mutable control object');
  assert.deepEqual(Object.keys(fake.api).sort(), ['close', 'describeHost']);
  fake.api.describeHost(null, null, null);
  const fallback = fake.byTag('p').find((p) => p.textContent.startsWith('Separate trusted host controls'));
  assert.ok(fallback, 'the offline host statement is missing');
  assert.match(fallback.textContent, /require an admitted provider/);
  assert.match(fallback.textContent, /does not establish support for interactive Genesis operations/);
  fake.api.describeHost({id: 'native-service', mode: 'native-host'}, {version: '1.0.0'}, {run: {enabled: true}, stop: {enabled: false}});
  const host = fake.byTag('p').find((p) => p.textContent.startsWith('Separate trusted host profile'));
  assert.match(host.textContent, /native-service · native-host/);
  assert.match(host.textContent, /Run available · Stop unavailable/);
  assert.match(host.textContent, /no association with this capture/);
});

test('closing the surface removes it and drops every retained value', async () => {
  const fake = await mount();
  await fake.read.onclick();
  assert.match(fake.status.textContent, /^OFFLINE/);
  fake.api.close();
  assert.equal(fake.root._kids.includes(fake.panel), false, 'the panel survived close()');
  assert.equal(fake.file.value, '');
  assert.equal(fake.pin.value, '');
  assert.equal(fake.provenance.textContent, '');
  assert.equal(fake.status.textContent, 'UNAVAILABLE — no independently pinned Genesis capture inspected.');
  // A click after close must not resurrect a result or an export.
  await load(fake, ROUND_FULL);
  await fake.read.onclick();
  assert.equal(fake.text().includes('acceptance NOT RUN'), false, 'a closed panel published a result');
  assert.equal(fake.downloads.length, 0);
  fake.save.onclick();
  assert.equal(fake.downloads.length, 0, 'export survived close()');
});
