// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S#875 — benchmark T2 (STU-UX-005): every data-bearing view of the standalone demonstration is
   labelled with its provenance class, and candidate output plus qualification limits are marked.

   The gate is a completeness check over a DERIVED view set, not over a hand-written list, so it
   keeps working when the interface grows. Predicate, stated exactly so a reviewer can re-run it:

   - page view   : every <section data-page="…"> in index.html. Measured 11.
   - data region : every element inside such a section that is
                   (a) tagged div|pre|table|tbody|ul|ol|section|output|canvas|svg, and
                   (b) assigned by a studio/*.mjs module through
                       $('id').innerHTML | .textContent | .replaceChildren | .append | .prepend
                   Measured 74, i.e. 85 label slots in total.
   - ids that stay outside the unit: the walk finds 1004 ids in index.html and 187 that studio
     modules write to; the 113 outside the container set are button captions, <select> options,
     one-line status prose and <span> labels. They inherit their page's class and are covered by
     the page-level entry, which is recorded here rather than silently assumed.

   Source of truth: docs/standalone-provenance.json (authored in this repository; no generator).

   What this gate does NOT claim: it cannot show that a human visitor sees the label, because the
   served markup carries no provenance attribute yet. That gap is stated in the ledger's uiRendering
   block and in docs/standalone-provenance.md, and the matching index.html / studio/app.mjs edit is a
   NEEDS-INTEGRATION item for the lane that owns those files. The ratchet below refuses a partially
   labelled interface, so the gap cannot be closed halfway by accident.
*/
import assert from 'node:assert/strict';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative, resolve} from 'node:path';
import {after, test} from 'node:test';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const at = path => join(repo, path);
const posix = path => path.split('\\').join('/');
const scratchDirs = [];
after(() => { for (const dir of scratchDirs) rmSync(dir, {recursive: true, force: true}); });

const CONTAINER = /^(?:div|pre|table|tbody|ul|ol|section|output|canvas|svg)$/;
const REGION_WRITE = /\$\(\s*'([A-Za-z][\w-]*)'\s*\)\s*\.(innerHTML|textContent|replaceChildren|append|prepend)/g;
const SECTION = /<section data-page="([a-z0-9-]+)"([\s\S]*?)(?=<section data-page=|<\/body>)/g;
const ID_ATTR = /\bid="([A-Za-z][\w-]*)"/g;
const TAG_ID = /<([a-z0-9]+)\b[^>]*?\bid="([A-Za-z][\w-]*)"/gi;

/* Derive the view set over a root (this checkout, or a scratch copy used by the controls). */
function deriveViews(root) {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const tagOf = new Map();
  for (const m of html.matchAll(TAG_ID)) if (!tagOf.has(m[2])) tagOf.set(m[2], m[1].toLowerCase());
  const writers = new Map();
  const studioDir = join(root, 'studio');
  for (const file of existsSync(studioDir) ? readdirSync(studioDir) : []) {
    if (!file.endsWith('.mjs')) continue;
    const source = readFileSync(join(studioDir, file), 'utf8');
    for (const m of source.matchAll(REGION_WRITE)) {
      if (!writers.has(m[1])) writers.set(m[1], new Set());
      writers.get(m[1]).add('studio/' + file.replace(/\.mjs$/, ''));
    }
  }
  const pages = [];
  const regions = [];
  for (const section of html.matchAll(SECTION)) {
    const page = section[1];
    pages.push(page);
    for (const id of new Set([...section[2].matchAll(ID_ATTR)].map(m => m[1]))) {
      if (CONTAINER.test(tagOf.get(id) || '') && writers.has(id)) {
        regions.push({page, id, writers: [...writers.get(id)].sort(), tag: tagOf.get(id)});
      }
    }
  }
  const idCount = new Set([...html.matchAll(ID_ATTR)].map(m => m[1])).size;
  const writtenCount = [...writers.keys()].filter(id => new Set([...html.matchAll(ID_ATTR)].map(m => m[1])).has(id)).length;
  return {pages, regions, stats: {idCount, writtenCount, pageViews: pages.length, dataRegions: regions.length}};
}

const ledger = JSON.parse(readFileSync(at('docs/standalone-provenance.json'), 'utf8'));
const views = await deriveViews(repo);
const entryById = new Map(ledger.entries.map(entry => [entry.id, entry]));

const derivedIds = [
  ...views.pages.map(page => 'page:' + page),
  ...views.regions.map(region => 'region:' + region.page + '.' + region.id),
];

test('the view derivation is real: the numbers the document quotes come from this walk', () => {
  // Floors sit below the measurement (11 pages, 74 regions) so a truthful trim stays green while a
  // collapse of the derivation — a broken regex, an unread index.html — cannot pass silently.
  assert.ok(views.stats.pageViews >= 10, 'data-page sections measured: ' + views.stats.pageViews);
  assert.ok(views.stats.dataRegions >= 60, 'container output regions measured: ' + views.stats.dataRegions);
  assert.ok(views.stats.idCount > 500 && views.stats.writtenCount > 150, 'document census: '
    + views.stats.idCount + ' ids, ' + views.stats.writtenCount + ' written by studio modules');
  assert.ok(views.regions.every(region => region.writers.length > 0), 'every derived region names a writing studio module');
  const layers = new Set(views.regions.flatMap(region => region.writers));
  assert.ok(layers.size >= 5, 'regions must be produced by several modules, got ' + layers.size);
  assert.equal(ledger.measuredAt.pages, views.stats.pageViews, 'the ledger page count must equal this measurement');
  assert.equal(ledger.measuredAt.regions, views.stats.dataRegions, 'the ledger region count must equal this measurement');
});

test('every data-bearing view has exactly one provenance entry, and no entry is stale', () => {
  const missing = derivedIds.filter(id => !entryById.has(id));
  const stale = ledger.entries.map(entry => entry.id).filter(id => !derivedIds.includes(id));
  const duplicates = derivedIds.filter((id, index) => derivedIds.indexOf(id) !== index);
  assert.deepEqual({missing, stale, duplicates}, {missing: [], stale: [], duplicates: []},
    'provenance ledger and the derived view set disagree: missing=' + missing.join(',')
    + ' stale=' + stale.join(',') + ' duplicated=' + duplicates.join(','));
  assert.equal(entryById.size, ledger.entries.length, 'ledger ids are unique');
});

test('every entry names a known class and states its qualification limits', () => {
  const known = new Set(Object.keys(ledger.classes));
  const problems = [];
  for (const entry of ledger.entries) {
    if (!Array.isArray(entry.classes) || entry.classes.length === 0) problems.push(entry.id + ': no class');
    for (const value of entry.classes ?? []) if (!known.has(value)) problems.push(entry.id + ': unknown class ' + value);
    if (typeof entry.limits !== 'string' || entry.limits.trim().length < 25) problems.push(entry.id + ': qualification limits missing or too thin');
    if ((entry.classes ?? []).length > 1 && !(typeof entry.switch === 'string' ? entry.switch.length > 2 : entry.switch === 'page')) {
      problems.push(entry.id + ': mixed-source view must state how the class switches');
    }
    if ((entry.classes ?? []).includes('CANDIDATE') && !entry.id.startsWith('page:')) {
      const page = entryById.get('page:' + entry.id.split(':')[1].split('.')[0]);
      if (!page || page.qualification !== 'CANDIDATE') problems.push(entry.id + ': CANDIDATE class on a page that is not marked CANDIDATE');
    }
  }
  assert.deepEqual(problems, [], 'provenance ledger defects: ' + problems.join(' | '));
});

test('page entries carry the standalone default and the qualification mark the mandate asks for', () => {
  const problems = [];
  for (const page of views.pages) {
    const entry = entryById.get('page:' + page);
    if (!entry) { problems.push('page:' + page + ' absent'); continue; }
    if (!entry.standaloneDefault) problems.push('page:' + page + ': no standaloneDefault');
    if (!(entry.classes ?? []).includes(entry.standaloneDefault)) problems.push('page:' + page + ': standaloneDefault outside the declared classes');
    if (!ledger.qualificationValues.includes(entry.qualification)) problems.push('page:' + page + ': qualification ' + entry.qualification + ' is not a declared value');
    if (!/NOT RUN|not |no /i.test(entry.limits)) problems.push('page:' + page + ': limits statement must say what is NOT asserted');
  }
  assert.deepEqual(problems, [], 'page-level provenance defects: ' + problems.join(' | '));
});

test('the demo-shown default is never LIVE: the standalone path has no live source', () => {
  const live = ledger.entries.filter(entry => (entry.classes ?? []).includes('LIVE') || entry.standaloneDefault === 'LIVE');
  assert.deepEqual(live.map(entry => entry.id), [], 'a view claims LIVE data, which the standalone demonstration cannot produce: ' + live.map(entry => entry.id).join(', '));
  for (const page of views.pages) {
    const entry = entryById.get('page:' + page);
    if (entry && !['SYNTHETIC', 'AUTHORED'].includes(entry.standaloneDefault)) {
      assert.ok(['page:assistant', 'page:project', 'page:software', 'page:requirements'].includes(entry.id),
        'page ' + page + ' shows ' + entry.standaloneDefault + ' by default; the documented demo path must show synthetic or authored data');
    }
  }
});

test('the view vocabulary is reconciled against the record-level vocabulary it sits beside', () => {
  const session = readFileSync(at('diagnostics/session.mjs'), 'utf8');
  const declared = (session.match(/INFORMATION_CLASSES\s*=\s*Object\.freeze\(\[([^\])]+)\]/) || [])[1];
  assert.ok(declared, 'diagnostics/session.mjs must declare INFORMATION_CLASSES');
  const recordClasses = declared.split(',').map(value => value.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  assert.ok(recordClasses.length >= 4, 'expected the four record classes, got ' + recordClasses.join(', '));
  const notes = ledger.classNotes.join(' ');
  for (const recordClass of recordClasses) assert.ok(notes.includes(recordClass), 'the ledger must relate record class ' + recordClass + ' to the view vocabulary');
  for (const viewClass of Object.keys(ledger.classes)) assert.ok(typeof ledger.classes[viewClass] === 'string' && ledger.classes[viewClass].length > 30, 'class ' + viewClass + ' needs a definition');
});

test('the rendered-label gap is declared, and a partial label rollout stays red', () => {
  const html = readFileSync(at('index.html'), 'utf8');
  const labelled = new Set([...html.matchAll(/<section data-page="([a-z0-9-]+)"[^>]*\bdata-provenance="([A-Z_]+)"/g)].map(m => m[1]));
  const state = ledger.uiRendering?.state;
  assert.ok(state, 'the ledger must declare whether the labels are rendered in the served markup');
  if (labelled.size === 0) {
    assert.equal(state, 'NOT_RENDERED', 'ledger claims ' + state + ' while index.html carries no data-provenance attribute');
    assert.ok(ledger.uiRendering.blocker && /NEEDS-INTEGRATION/i.test(ledger.uiRendering.blocker), 'an unrendered gap must name the blocking integration act');
  } else if (labelled.size < views.pages.length) {
    assert.fail('partially labelled interface: ' + [...labelled].join(', ') + ' carry data-provenance but '
      + views.pages.filter(page => !labelled.has(page)).join(', ') + ' do not; finish the rollout or label none');
  } else {
    assert.equal(state, 'RENDERED', 'every page view carries data-provenance now; update ledger.uiRendering');
    assert.ok(ledger.uiRendering.testHint, 'a rendered label needs a matching browser assertion, named in the ledger');
  }
});

/* --------------------------------- served declarations against the ledger (S#875 steps 1-3) */

const decode = (value) => String(value ?? '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function declared(html) {
  const pages = new Map();
  for (const m of html.matchAll(/<section data-page="([a-z0-9-]+)"([^>]*)>/g)) {
    pages.set(m[1], {
      cls: (/\bdata-provenance="([^"]*)"/.exec(m[2]) ?? [])[1] ?? null,
      qualification: (/\bdata-provenance-qualification="([^"]*)"/.exec(m[2]) ?? [])[1] ?? null,
      limits: '',
    });
  }
  const regions = new Map();
  for (const m of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*?\bid="([A-Za-z][\w-]*)"[^>]*?\bdata-provenance="([^"]*)"[^>]*?>/g)) {
    regions.set(m[1], {cls: decode(m[2]), limits: decode((/\bdata-provenance-limits="([^"]*)"/.exec(m[0]) ?? [])[1] ?? '')});
  }
  for (const [page, info] of pages) {
    const at = html.indexOf('<section data-page="' + page + '"');
    const h1 = /<h1\b[^>]*>/.exec(html.slice(at));
    info.limits = h1 ? decode((/\bdata-provenance-limits="([^"]*)"/.exec(h1[0]) ?? [])[1] ?? '') : '';
  }
  return {pages, regions};
}

const served = declared(readFileSync(at('index.html'), 'utf8'));
const differingRegions = ledger.entries.filter(entry => {
  if (!entry.id.startsWith('region:')) return false;
  if (entry.switch === 'page') return false;
  const view = entryById.get('page:' + /^region:([^.]+)\./.exec(entry.id)[1]);
  return [...entry.classes].sort().join(' ') !== [...(view?.classes ?? [])].sort().join(' ');
});

test('every page view restates its ledger entry in the served markup', () => {
  assert.deepEqual([...served.pages.keys()].sort(), [...views.pages].sort(),
    'the labelled page set must be exactly the derived page set');
  const problems = [];
  for (const page of views.pages) {
    const entry = entryById.get('page:' + page);
    const shown = served.pages.get(page);
    if (shown?.cls !== entry.standaloneDefault) problems.push(page + ': markup class ' + shown?.cls + ' != ledger ' + entry.standaloneDefault);
    if (shown?.qualification !== entry.qualification) problems.push(page + ': markup qualification ' + shown?.qualification + ' != ledger ' + entry.qualification);
    if (shown?.limits !== entry.limits) problems.push(page + ': markup limits do not restate the ledger limits sentence');
    if (!(ledger.qualificationValues.includes(entry.qualification))) problems.push(page + ': ledger qualification is not a declared value');
  }
  assert.deepEqual(problems, [], 'served provenance declarations disagree with the ledger: ' + problems.join(' | '));
});

test('the differing regions carry their own declaration and the rest inherit their page rule', () => {
  const expected = new Set(differingRegions.map(entry => /^region:[^.]+\.(.+)$/.exec(entry.id)[1]));
  assert.deepEqual([...served.regions.keys()].sort(), [...expected].sort(),
    'exactly the regions whose classes differ from their page may declare their own provenance, got '
      + served.regions.size + ' of ' + expected.size + ' expected');
  const problems = [];
  for (const entry of differingRegions) {
    const id = /^region:[^.]+\.(.+)$/.exec(entry.id)[1];
    const shown = served.regions.get(id);
    if (shown.cls !== entry.classes.join(' · ')) problems.push(id + ': markup ' + shown.cls + ' != ledger ' + entry.classes.join(' · '));
    if (shown.limits !== entry.limits) problems.push(id + ': markup limits do not restate the ledger limits sentence');
  }
  const inheriting = ledger.entries.filter(entry => entry.id.startsWith('region:') && !expected.has(/^region:[^.]+\.(.+)$/.exec(entry.id)[1]));
  for (const entry of inheriting) {
    const id = /^region:[^.]+\.(.+)$/.exec(entry.id)[1];
    if (served.regions.has(id)) problems.push(id + ': declares its own class while the ledger says the page rule covers it');
  }
  assert.deepEqual(problems, [], 'region provenance declarations are wrong: ' + problems.join(' | '));
  assert.equal(differingRegions.length, 19, 'the split between inherited and declared regions moved: ' + differingRegions.length);
  assert.equal(inheriting.length, 55, 'ditto for the inheriting side: ' + inheriting.length);
});

test('control: dropping one declaration or one limits sentence is caught, not silently accepted', () => {
  const html = readFileSync(at('index.html'), 'utf8');
  const dropped = html.replace('<section data-page="measurement" data-provenance="SYNTHETIC"', '<section data-page="measurement"');
  assert.notEqual(dropped, html, 'the control must start from the shipped markup');
  const local = declared(dropped);
  assert.equal(local.pages.get('measurement').cls, null, 'an unlabelled page must read as unlabelled');
  const stripped = html.replace(/(<h1\b[^>]*?) data-provenance-limits="[^"]*"/, '$1');
  assert.notEqual(stripped, html);
  assert.notEqual(declared(stripped).pages.get('vehicle').limits, entryById.get('page:vehicle').limits,
    'a page whose limits sentence was removed must fail the restatement check');
  const smuggled = html.replace('<section data-page="hardware" data-provenance="SYNTHETIC" data-provenance-qualification="ILLUSTRATIVE"',
    '<section data-page="hardware" data-provenance="LIVE" data-provenance-qualification="ILLUSTRATIVE"');
  assert.notEqual(smuggled, html);
  assert.equal(declared(smuggled).pages.get('hardware').cls, 'LIVE', 'a class the ledger never declares must reach the comparison');
});

/* ------------------------------------------------------------- positive controls */

function scratchCopy() {
  const root = mkdtempSync(join(tmpdir(), 'studio-provenance-'));
  scratchDirs.push(root);
  mkdirSync(join(root, 'studio'), {recursive: true});
  copyFileSync(at('index.html'), join(root, 'index.html'));
  for (const file of ['app.mjs', 'i18n-en.mjs', 'runtime.mjs']) {
    if (existsSync(at('studio/' + file))) copyFileSync(at('studio/' + file), join(root, 'studio/' + file));
  }
  return root;
}

test('control: a new data-page section is caught as an unlabelled view', async () => {
  const root = scratchCopy();
  const target = join(root, 'index.html');
  writeFileSync(target, readFileSync(target, 'utf8').replace('</body>',
    '<section data-page="dyno" class="page" hidden><h1>Dyno</h1><div id="dynoRows"></div></section></body>'), 'utf8');
  const local = await deriveViews(root);
  assert.ok(local.pages.includes('dyno'), 'the enumerator must see the new page view');
  const trimmed = JSON.parse(readFileSync(at('docs/standalone-provenance.json'), 'utf8'));
  const ids = trimmed.entries.map(entry => entry.id);
  assert.ok(!ids.includes('page:dyno'), 'the ledger must not already cover a view invented by the control');
  assert.ok(!local.regions.some(region => region.id === 'dynoRows') || !ids.includes('region:dyno.dynoRows'),
    'the ledger must not already cover a region invented by the control');
});

test('control: a new studio-written container region is caught as an unlabelled view', async () => {
  const root = scratchCopy();
  const document = join(root, 'index.html');
  const app = join(root, 'studio/app.mjs');
  writeFileSync(document, readFileSync(document, 'utf8').replace('<section data-page="hardware"',
    '<section data-page="provenancecontrol" class="page" hidden><div id="controlRows"></div></section><section data-page="hardware"'), 'utf8');
  writeFileSync(app, readFileSync(app, 'utf8') + "\nif(false){$('controlRows').replaceChildren();}\n", 'utf8');
  const local = await deriveViews(root);
  const ids = local.pages.map(page => 'page:' + page).concat(local.regions.map(region => 'region:' + region.page + '.' + region.id));
  assert.ok(ids.includes('page:provenancecontrol'), 'the new section must enter the derived set');
  assert.ok(ids.includes('region:provenancecontrol.controlRows'), 'the written container must enter the derived set');
  const ledgerIds = new Set(ledger.entries.map(entry => entry.id));
  assert.deepEqual(ids.filter(id => !ledgerIds.has(id)).sort(),
    ['page:provenancecontrol', 'region:provenancecontrol.controlRows'],
    'exactly the injected views must be reported as lacking a class');
});

test('control: a removed ledger entry turns the completeness check red', () => {
  const pruned = {...ledger, entries: ledger.entries.slice(1)};
  const byId = new Map(pruned.entries.map(entry => [entry.id, entry]));
  const missing = derivedIds.filter(id => !byId.has(id));
  assert.equal(missing.length, 1, 'dropping one entry must produce exactly one gap: ' + missing.join(', '));
  assert.equal(missing[0], ledger.entries[0].id, 'the reported gap must name the removed view');
});

test('the controls ran on copies: the ledger and the served document are untouched', () => {
  const reread = JSON.parse(readFileSync(at('docs/standalone-provenance.json'), 'utf8'));
  assert.equal(reread.entries.length, ledger.entries.length, 'the ledger changed while the controls ran');
  assert.ok(readFileSync(at('index.html'), 'utf8').includes('data-page="vehicle"'), 'index.html unchanged');
  assert.ok(scratchDirs.every(dir => !posix(resolve(dir)).startsWith(posix(resolve(repo)))), 'scratch roots stay outside the checkout');
  assert.ok(scratchDirs.length >= 2, 'the controls created scratch copies');
});
