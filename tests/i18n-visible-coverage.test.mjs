// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S1::S1-017 — index.html ships visible English that studio/i18n.mjs can never localise, because
   bindLocale() only touches [data-i18n] / [data-i18n-aria] / [data-i18n-title] / [data-i18n-placeholder]
   nodes. The audit measured 444 candidates; the wave has since bound a large part of the shell, so this
   gate re-measures the remainder at the shipped document and refuses to let it grow or drift:

   * a visible text node with no binding, no lang="en" ancestry and no shell-side repaint is an offender;
   * every offender must appear in tests/i18n-unbound-ledger.json with a reason (the itemised exemption
     list the row asks for), and every ledger line must still match a live offender, so the list can only
     shrink;
   * an offender whose text the catalog ALREADY owns can never be exempted here — that is a missing
     binding and belongs to the stricter gate in tests/i18n-usage.test.mjs;
   * a node excused only because studio/app.mjs assigns it at runtime must keep that assignment, which
     is re-derived from the shipped source on every run rather than recorded here.

   The count in UNBOUND_NODES is a ceiling, not a floor: the day somebody binds a hundred of these, the
   ledger diff fails and the number has to come down. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const text = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const {catalogs} = await import('../studio/i18n-catalogs.mjs');
const ledger = JSON.parse(text('tests/i18n-unbound-ledger.json'));
const UNBOUND_NODES = 351;   /* measured on index.html at this commit; may only go down */
const LEDGER_LINES = 350;    /* distinct (host, text) exemptions, same rule */

const fold = (s) => s.replace(/\s+/g, ' ').trim();
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const SHADOW = new Set(['script', 'style', 'noscript', 'template', 'head', 'title', 'svg', 'h1']);
const VISIBLE = new Set(['span', 'p', 'button', 'label', 'option', 'summary', 'th', 'td', 'h2', 'h3', 'h4', 'legend', 'div', 'strong', 'em', 'small', 'code', 'a', 'li', 'figcaption', 'caption']);
const BIND = ['data-i18n', 'data-i18n-aria', 'data-i18n-title', 'data-i18n-placeholder', 'data-i18n-ordinal', 'data-i18n-exempt'];

/* The ids whose text the shell itself writes, so bindLocale would clobber a live value if the markup
   were bound too. Derived from the shipped sources, never from a list frozen here. */
function runtimeWrittenIds() {
  const src = ['studio/app.mjs', 'studio/scene-editor.mjs', 'studio/engineering.mjs', 'studio/measurement-tools.mjs',
    'studio/assistant-workspace.mjs', 'studio/w3-ux-cockpit.mjs', 'studio/digital-twin.mjs', 'studio/requirements.mjs',
    'studio/runtime.mjs', 'studio/development.mjs', 'studio/w2-ux-completion.mjs', 'studio/virtual-simulation.mjs']
    .filter((f) => { try { readFileSync(new URL(f, ROOT)); return true; } catch { return false; } })
    .map((f) => text(f)).join('\n');
  const ids = new Set();
  for (const re of [/\$\(\s*'([A-Za-z0-9_-]+)'\s*\)\s*(?:\.[A-Za-z-]+)*\.(?:textContent|innerText|innerHTML)\s*=/g,
    /getElementById\(\s*'([A-Za-z0-9_-]+)'\s*\)\s*(?:\.[A-Za-z-]+)*\.(?:textContent|innerText|innerHTML)\s*=/g,
    /querySelector(?:All)?\(\s*'#([A-Za-z0-9_-]+)'\s*\)[^\n]{0,90}?\.(?:textContent|innerText|innerHTML)\s*=/g]) {
    for (const m of src.matchAll(re)) ids.add(m[1]);
  }
  return ids;
}
const runtime = runtimeWrittenIds();
const catalogValues = new Set(Object.values(catalogs.en).filter((v) => typeof v === 'string').map(fold));

function scan(html) {
  const stack = [];
  let cursor = 0;
  const out = [];
  let total = 0;
  for (const tk of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)/g)) {
    const between = html.slice(cursor, tk.index).replace(/^\s*>/, '');
    cursor = tk.index + tk[0].length;
    const tag = tk[2].toLowerCase(), attrs = tk[3] || '';
    if (between && stack.length) {
      const top = stack[stack.length - 1];
      const body = fold(between.replace(/&[a-z#0-9]+;/gi, ' '));
      if (body) {
        total++;
        const bound = BIND.some((a) => new RegExp('\\b' + a + '="').test(top.attrs));
        const en = stack.slice(1).some((f) => /\blang="en"/.test(f.attrs));
        if (!bound && !en && !(top.id && runtime.has(top.id)) && VISIBLE.has(top.tag) && !top.shadow && /[A-Za-z]{3}/.test(body)) {
          let host = top.id ? top.tag + '#' + top.id : '';
          if (!host) for (let i = stack.length - 1; i >= 0; i--) if (stack[i].id) { host = top.tag + ' under #' + stack[i].id; break; }
          if (!host) for (let i = stack.length - 1; i >= 0; i--) if (stack[i].scope) { host = top.tag + ' in [data-page=' + stack[i].scope + ']'; break; }
          if (!host) { const cls = (/\bclass="([^"]+)"/.exec(top.attrs) || [])[1]; if (cls) host = top.tag + '.' + fold(cls).split(' ')[0]; }
          const scope = (stack.slice().reverse().find((f) => f.scope) || {}).scope || 'document';
          out.push({host: host || top.tag, scope, text: body, inCatalog: catalogValues.has(body)});
        }
      }
    }
    if (tk[1] === '/') { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack.length = i; break; } continue; }
    const id = (/\bid="([^"]+)"/.exec(attrs) || [])[1] || '';
    if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) stack.push({tag, attrs, id, shadow: SHADOW.has(tag), scope: (/\bdata-page="([^"]+)"/.exec(attrs) || [])[1] || ''});
  }
  return {offenders: out, total};
}

const shipped = scan(text('index.html'));

test('every visible unbound English node is named in the exemption ledger', () => {
  const keys = new Map();
  for (const o of shipped.offenders) { const k = o.host + ' ' + o.text; keys.set(k, (keys.get(k) ?? 0) + 1); }
  const listed = new Set(ledger.map((e) => e.node + ' ' + e.text));
  const unlisted = [...keys].filter(([k]) => !listed.has(k)).map(([k, n]) => k + (n > 1 ? ' x' + n : ''));
  assert.deepEqual(unlisted, [],
    shipped.offenders.length + ' unbound visible nodes and ' + unlisted.length +
    ' of them are not exempted: ' + unlisted.slice(0, 8).join(' | ') +
    ' — bind them or add them to tests/i18n-unbound-ledger.json with a reason');
});

test('the ledger carries no exemption that nothing needs any more', () => {
  const live = new Set(shipped.offenders.map((o) => o.host + ' ' + o.text));
  const stale = ledger.filter((e) => !live.has(e.node + ' ' + e.text)).map((e) => e.node + ' ' + e.text);
  assert.deepEqual(stale, [], 'these exemptions cover nothing now — the list only shrinks: ' + stale.slice(0, 8).join(' | '));
  assert.equal(shipped.offenders.length, UNBOUND_NODES,
    'visible unbound English measured at ' + shipped.offenders.length + ' against the recorded ' + UNBOUND_NODES);
  assert.equal(ledger.length, LEDGER_LINES, 'the ledger itself drifted from ' + LEDGER_LINES);
});

test('no exemption may cover copy the catalog already translates', () => {
  /* That class is a missing binding, not untranslated debt: tests/i18n-usage.test.mjs refuses it. */
  const leak = shipped.offenders.filter((o) => o.inCatalog).map((o) => o.host + ' ' + o.text);
  assert.deepEqual(leak, [], 'exemptable-but-boundable nodes: ' + leak.slice(0, 8).join(' | '));
  const claimed = ledger.filter((e) => catalogValues.has(fold(e.text))).map((e) => e.node + ' ' + e.text);
  assert.deepEqual(claimed, [], 'ledger entries whose text is already a catalog value: ' + claimed.slice(0, 8).join(' | '));
});

test('each ledger exemption states a reason that is one of the known classes', () => {
  const KNOWN = new Set(['brand', 'numeric', 'identifier', 'needs-catalog-key']);
  for (const e of ledger) {
    assert.ok(typeof e.reason === 'string' && KNOWN.has(e.reason), e.node + ' ' + e.text + ': reason ' + JSON.stringify(e.reason));
    assert.ok(typeof e.node === 'string' && e.node.length > 1, 'an exemption must name the node it covers');
    assert.ok(typeof e.scope === 'string' && e.scope.length > 0, 'an exemption must name the workspace it sits in');
  }
  /* The overwhelming majority are real translation debt, so the ledger cannot quietly relabel them. */
  const debt = ledger.filter((e) => e.reason === 'needs-catalog-key').length;
  assert.ok(debt >= ledger.length - 10, 'only brand/numeric/identifier may be excused as non-translatable');
});

test('the gate is not vacuous: an unbound visible node is reported, a bound or lang-marked one is not', () => {
  const html = text('index.html');
  const at = html.lastIndexOf('</body>');
  assert.ok(at > 0, 'the document must have a </body> to probe against');
  const SENTENCE = 'A deliberately unbound English sentence for the coverage probe';
  /* the probe element is fresh, so nothing about it can be pre-exempted: no binding, no id in the
     runtime-written set, no lang="en" ancestor (the shell roots it under <body>, not under a marked page) */
  const unbound = scan(html.slice(0, at) + '<p id="i18nCoverageProbe">' + SENTENCE + '</p>' + html.slice(at));
  assert.equal(unbound.offenders.length, shipped.offenders.length + 1,
    'an unbound visible node must show up as exactly one new offender');
  const added = unbound.offenders.find((o) => o.text === SENTENCE);
  assert.ok(added && added.host === 'p#i18nCoverageProbe', 'the new offender is the probe node itself');
  assert.equal(added.inCatalog, false);
  /* the same node, bound, is invisible to the walker — the gate bites on the binding, not on the tag */
  const bound = scan(html.slice(0, at) + '<p id="i18nCoverageProbe" data-i18n="next">' + SENTENCE + '</p>' + html.slice(at));
  assert.equal(bound.offenders.length, shipped.offenders.length, 'a data-i18n node is never an offender');
  /* and lang="en" remains a legitimate escape hatch for deliberately English copy */
  const wrapped = scan(html.slice(0, at) + '<p id="i18nCoverageProbe" lang="en">' + SENTENCE + '</p>' + html.slice(at));
  assert.equal(wrapped.offenders.length, shipped.offenders.length, 'lang="en" ancestry excuses the node');
  /* a node whose text the catalog already owns is a missing binding, not exemptable debt */
  const owned = scan(html.slice(0, at) + '<p id="i18nCoverageProbe">Next</p>' + html.slice(at));
  const hit = owned.offenders.find((o) => o.text === 'Next');
  assert.ok(hit && hit.inCatalog, 'catalog-owned copy is flagged as inCatalog so it can never join the ledger');
});

test('the measured remainder is stated where the ledger is read', () => {
  assert.ok(shipped.total > 1000, 'the walker must actually traverse the document, saw ' + shipped.total + ' text nodes');
  assert.ok(shipped.offenders.length < shipped.total, 'the ledger must not be excusing the whole document');
  const share = shipped.offenders.length / shipped.total;
  assert.ok(share < 0.4, 'unbound visible copy is ' + (share * 100).toFixed(1) + '% of visible text nodes');
});
