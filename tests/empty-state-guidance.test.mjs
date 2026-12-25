// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* PRD-276 / PRD-376 — the empty-status shorthand ("Not loaded.", "No virtual session started.",
   "Recovery off." …) must be replaced at first paint by copy that names the real control that fills
   the region, and a live status written by a real render must never be clobbered.

   Method follows tests/onboarding-next-step.test.mjs: the guidance block is lifted verbatim out of
   studio/app.mjs and evaluated against a stub DOM, so the assertions compare the text the shipped
   code produces per state rather than checking that a sentence exists in the source. Every result
   must be free of bracket placeholders (i18n fallback markers), must contain a label an existing
   control actually carries, and must differ from the shorthand it replaces. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogs} from '../studio/i18n-catalogs.mjs';

const ROOT = new URL('../', import.meta.url);
const app = readFileSync(new URL('studio/app.mjs', ROOT), 'utf8');
const html = readFileSync(new URL('index.html', ROOT), 'utf8');

const START = 'function actionLabel(id,key)';
const END = 'function emptyStateBlock(';
const start = app.indexOf(START);
const end = app.indexOf(END, start);
assert.ok(start > 0 && end > start, 'the guidance block must be present in studio/app.mjs exactly once');
const block = app.slice(start, end);

/* Control captions the shipped markup carries, read from index.html so the test compares against the
   strings a user sees, not invented ones. Bound nodes report their English catalog value because
   bindLocale repaints them from catalogs.en before renderPages runs. */
function markupLabel(id) {
  const tag = new RegExp('<[a-z]+[^>]*\\bid="' + id + '"[^>]*>([^<]{1,120})');
  const m = tag.exec(html);
  if (!m) return '';
  const owner = html.slice(Math.max(0, html.lastIndexOf('<', m.index)), m.index + m[0].length);
  const bound = /\bdata-i18n="([A-Za-z0-9_]+)"/.exec(owner);
  if (bound) return catalogs.en[bound[1]] ?? '';
  return m[1].trim();
}

const REGION_IDS = ['traceStatus', 'revisionHistoryStatus', 'w2MixedStatus', 'diagnosticStatus',
  'diagnosticInventoryStatus', 'diagnosticTraceStatus', 'diagnosticCompareStatus', 'diagSessionStatus'];

function harness(overrides = {}) {
  const els = {};
  for (const id of REGION_IDS) els[id] = {textContent: '', dataset: {}};
  const fn = new Function('$', 't', block + '\nreturn {emptyStateGuidance, applyEmptyStateGuidance, guidanceText};');
  /* Region nodes come from the fixture; action controls report their shipped markup caption, so the
     builders see exactly the labels the browser would show. */
  const $ = (id) => (id in overrides ? {textContent: overrides[id]}
    : els[id] ?? (markupLabel(id) ? {textContent: markupLabel(id)} : null));
  const t = (key) => catalogs.en[key] ?? '[' + key + ']';
  return {els, fn: fn($, t), markupLabel};
}

test('every guidance trigger matches the shipped index.html shorthand it replaces', () => {
  const {fn} = harness();
  assert.equal(fn.emptyStateGuidance.length, 8, 'one entry per shorthand region the register names');
  for (const [re, id] of fn.emptyStateGuidance) {
    const m = new RegExp('<p[^>]*id="' + id + '"[^>]*>([^<]*)</p>').exec(html);
    assert.ok(m, 'index.html must still carry #' + id);
    assert.ok(re.test(m[1]), '#' + id + ' ships "' + m[1] + '" which the trigger regex must match');
  }
});

test('first paint replaces each shorthand with copy naming an existing control', () => {
  const {fn} = harness();
  for (const [re, id, build] of fn.emptyStateGuidance) {
    const next = build().trim();
    assert.ok(next.length > 0, id + ' must produce copy');
    assert.ok(!next.includes('['), id + ' must not surface an i18n bracket placeholder');
    assert.ok(re.test({traceStatus: 'Not loaded.', revisionHistoryStatus: 'History not inspected.',
      w2MixedStatus: 'Interface disconnected.', diagnosticStatus: 'No dataset loaded.',
      diagnosticInventoryStatus: 'No retained diagnostic reviews.', diagnosticTraceStatus: 'No component trace reviewed.',
      diagnosticCompareStatus: 'No comparison retained.', diagSessionStatus: 'No virtual session started.'}[id]),
    id + ' result is only offered in place of its shorthand');
    /* The action half must be a label a real control carries (localized via catalog or markup). */
    const labels = [...html.matchAll(/<(?:button|span|input)[^>]*?(?:data-i18n="([A-Za-z0-9_]+)")?[^>]*>([^<]{4,90})/g)]
      .map((m) => (m[1] ? catalogs.en[m[1]] ?? m[2].trim() : m[2].trim()));
    assert.ok(labels.some((label) => label.length > 3 && next.includes(label)),
      id + ' copy "' + next + '" must name the control the user presses next');
  }
});

test('applyEmptyStateGuidance only rewrites nodes still holding the shorthand', () => {
  const els = {
    traceStatus: {textContent: 'Not loaded.'},
    diagnosticCompareStatus: {textContent: '3 of 9 records · reviewed'},
    w2MixedStatus: {textContent: 'Interface disconnected.'},
  };
  const fn = new Function('$', 't', block + '\nreturn {applyEmptyStateGuidance};')(
    (id) => els[id] ?? null, (key) => catalogs.en[key] ?? '[' + key + ']');
  fn.applyEmptyStateGuidance();
  assert.notEqual(els.traceStatus.textContent, 'Not loaded.', 'shorthand must be replaced');
  assert.equal(els.diagnosticCompareStatus.textContent, '3 of 9 records · reviewed',
    'a live status written by a real render must survive untouched');
  assert.notEqual(els.w2MixedStatus.textContent, 'Interface disconnected.');
});

test('the render path actually calls the guidance, and the trace writer reuses it', () => {
  // Lead integration note (2026-12-25): the lane inserted the guidance call ahead of
  // syncExplorerIdentity(), which broke the pre-existing ordering pin at tests/next-studio.test.mjs:554
  // ("syncExplorerIdentity must run first in renderPages"). The invariant was kept and the guidance call
  // moved after it, so this assertion pins the same two-call sequence in the surviving order.
  assert.match(app, /function renderPages\(\)\{syncExplorerIdentity\(\);applyEmptyStateGuidance\(\);/,
    'renderPages must repaint the first-paint shorthand on every navigation, after the rail label sync');
  assert.match(app, /if\(!trace\)\{const st=\$\('traceStatus'\);if\(st\)st\.textContent=guidanceText\('traceStatus'\)/,
    'renderTrace with no register loaded writes the guidance copy instead of staying silent');
});

test('no guidance copy reintroduces a string the catalog owns as a bare literal', () => {
  /* The i18n-usage gate flags visible sinks whose literal equals a catalog VALUE. The guidance builds
     its copy from t() calls and live control labels only; this pins that the literal fragments inside
     the block are punctuation, never sentences. */
  /* Comments are prose but never reach a DOM sink; strip them the way the lint's extractor does. */
  const code = block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const literals = [...code.matchAll(/'([^']*)'/g)].map((m) => m[1])
    .filter((s) => s.length >= 8 && /^[A-Za-z][A-Za-z0-9 ,.:;!'()\/-]* [A-Za-z]/.test(s));
  const values = new Set(Object.values(catalogs.en).map((v) => String(v).replace(/\s+/g, ' ').trim()));
  for (const lit of literals)
    assert.ok(!values.has(lit.trim()), 'bare prose literal in the guidance block: ' + JSON.stringify(lit));
  assert.deepEqual(literals.filter((s) => !/^\\/.test(s) && /[a-z]{3}/.test(s)), [],
    'the guidance block must carry no prose-shaped single-quoted literal');
});
