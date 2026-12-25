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

/* PRD-092, second limb — the attribute half of the same defect, which nothing counted before this file.
   bindLocale() (studio/i18n.mjs:63-65) repaints aria-label / title / placeholder from
   data-i18n-aria / -title / -placeholder, and tests/i18n-usage.test.mjs only refuses the narrow case where
   the literal is ALREADY a catalog value. An element that carries a hardcoded English `aria-label` with no
   binding was invisible to every gate in the corpus: a screen-reader user in any of the 13 locales hears
   English. Counted here with the same ceiling discipline as the text-node walk above. */
const UNBOUND_ATTRS = 147;   /* aria-label 99 + title 33 + placeholder 15 + alt 0 at base fd5344df */
const BIND_FOR = { 'aria-label': 'data-i18n-aria', title: 'data-i18n-title', placeholder: 'data-i18n-placeholder', alt: 'data-i18n-alt' };

function scanAttrs(html) {
  const stack = [];
  const out = [];
  for (const tk of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)/g)) {
    const tag = tk[2].toLowerCase(), attrs = tk[3] || '';
    if (tk[1] === '/') { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack.length = i; break; } continue; }
    const shadow = stack.some((f) => SHADOW.has(f.tag));
    /* the <html lang="en"> root declares the source language, it does not exempt the document (the
       text-node walk at :70 reaches the same conclusion via stack.slice(1)); every OTHER lang="en"
       ancestry is a deliberate-English marker and excuses the node. */
    const markedEn = stack.filter((f) => f.tag !== 'html').some((f) => /\blang="en"/.test(f.attrs));
    if (!shadow && !markedEn) {
      for (const at of Object.keys(BIND_FOR)) {
        const m = new RegExp('(^|[^-\\w])' + at + '="([^"]*)"').exec(attrs);
        if (!m) continue;
        if (new RegExp('(^|[^-\\w])' + BIND_FOR[at] + '="').test(attrs)) continue;
        const body = fold(m[2]);
        if (!/[A-Za-z]{3}/.test(body)) continue;
        out.push({ tag, at, text: body, inCatalog: catalogValues.has(body), id: (/\bid="([^"]+)"/.exec(attrs) || [])[1] || '' });
      }
    }
    if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) stack.push({ tag, attrs, id: (/\bid="([^"]+)"/.exec(attrs) || [])[1] || '' });
  }
  return out;
}
const shippedAttrs = scanAttrs(text('index.html'));

test('unbound localisable attributes are counted, and the count is a ceiling', () => {
  assert.equal(shippedAttrs.filter((r) => r.at === 'alt').length, 0,
    'bindLocale has no data-i18n-alt path (studio/i18n.mjs:55-65), so an unbound alt= could never localise');
  assert.ok(shippedAttrs.length <= UNBOUND_ATTRS, 'unbound localisable attributes measured at '
    + shippedAttrs.length + ' against the recorded ' + UNBOUND_ATTRS + '; the number may only go down');
  assert.equal(shippedAttrs.length, UNBOUND_ATTRS, 'unbound localisable attributes drifted from '
    + UNBOUND_ATTRS + ' — re-measure and bring the recorded number down with the fix, never up');
});

test('the attribute count is not excusing copy the catalog already translates', () => {
  /* Same rule as the text-node walk: a catalog-known literal is a missing binding, tracked by the stricter
     gate in tests/i18n-usage.test.mjs, and can never be hidden under this ceiling. */
  const leak = shippedAttrs.filter((r) => r.inCatalog).map((r) => r.tag + '@' + r.at + ' ' + r.text);
  assert.deepEqual(leak, [], 'attributes the catalog already owns: ' + leak.slice(0, 8).join(' | '));
});

/* PRD-092, third limb — the source-language copy INSIDE a bound node has to be the row it names.
   bindLocale() overwrites textContent and the aria-label/title/placeholder attributes of every bound node,
   so any divergence between the shipped markup and catalogs.en is invisible after hydration and a lie
   before it: the user sees one English while the module graph is still loading and another one after.
   Measured at base fd5344df: 15 bound text nodes and 4 bound attributes diverged (e.g. the #commands label
   shipped "Search actions" while data-i18n="search" resolves to "Search", and nav#menubar carried
   aria-label="Engineering menu" against the row "Engineering menu bar"). Those 19 were aligned in this
   commit; nothing was translated and no catalog row was invented — the markup was brought to the row the
   binding already names. The rule is asserted as an exact zero, so it cannot rot back. */
const ATTR_BINDS = [['aria-label', 'data-i18n-aria'], ['title', 'data-i18n-title'], ['placeholder', 'data-i18n-placeholder']];
function divergence(html) {
  const out = [];
  for (const tk of html.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)>/g)) {
    const tag = tk[1].toLowerCase(), attrs = tk[2] || '';
    const grab = (name) => { const m = new RegExp('(^|[^-\\w])' + name + '="([^"]*)"').exec(attrs); return m ? m[2] : null; };
    const id = grab('id') || '';
    const key = grab('data-i18n');
    if (key && !grab('data-i18n-ordinal') && !runtime.has(id) && Object.hasOwn(catalogs.en, key)) {
      let i = tk.index + tk[0].length, depth = 1, m;
      const closer = new RegExp('<(/?)' + tag + '(?=[\\s/>])', 'g'); closer.lastIndex = i;
      while ((m = closer.exec(html))) { if (m[1] === '/') { depth--; if (!depth) break; } else depth++; }
      if (!m) continue;
      const inner = html.slice(i, m.index);
      /* a bound node with element children loses them to the textContent assignment — a defect class of
         its own, and 0 instances at this base */
      if (/<[a-zA-Z]/.test(inner)) out.push(tag + '#' + id + ' [' + key + '] carries child markup');
      else if (fold(inner)) {
        const want = String(catalogs.en[key]);
        if (/\{[a-zA-Z]/.test(want)) continue; /* an interpolated row needs its argument; markup holds a sample */
        if (inner !== want) out.push(tag + '#' + id + ' [' + key + '] markup ' + JSON.stringify(fold(inner).slice(0, 48)) + ' != catalog ' + JSON.stringify(fold(want).slice(0, 48)));
      }
    }
    for (const [attr, bind] of ATTR_BINDS) {
      const b = grab(bind), v = grab(attr);
      if (!b || v === null || !Object.hasOwn(catalogs.en, b) || /\{[a-zA-Z]/.test(catalogs.en[b])) continue;
      if (v !== catalogs.en[b]) out.push(tag + '#' + id + ' @' + attr + ' ' + JSON.stringify(fold(v).slice(0, 48)) + ' != catalog ' + JSON.stringify(fold(String(catalogs.en[b])).slice(0, 48)));
    }
  }
  return out;
}

test('a bound node ships the source-language copy its binding resolves to', () => {
  assert.deepEqual(divergence(text('index.html')), [],
    'bound markup that disagrees with catalogs.en is a pre-hydration lie');
});

test('the divergence rule bites: a stale fallback is reported, an aligned one is not', () => {
  const stale = divergence('<span id="alignProbe" data-i18n="search">Search actions</span>');
  assert.deepEqual(stale, ['span#alignProbe [search] markup "Search actions" != catalog "Search"']);
  const aligned = divergence('<span id="alignProbe" data-i18n="search">Search</span>');
  assert.deepEqual(aligned, [], 'the shipped fallback equals the row the binding names');
  const childed = divergence('<span id="alignProbe" data-i18n="search">Search <kbd>Ctrl K</kbd></span>');
  assert.ok(childed.some((d) => d.includes('child markup')), 'a bound node with element children is reported: bindLocale would delete them');
  const ordinal = divergence('<p id="alignProbe" data-i18n="vehicle" data-i18n-ordinal="01">01 / VEHICLE</p>');
  assert.deepEqual(ordinal, [], 'the eyebrow composition rule (studio/i18n.mjs:62) is markup + ordinal, not a stale fallback');
});

test('the attribute probe is not vacuous: binding removes exactly the node it names', () => {
  const at = text('index.html').lastIndexOf('</body>');
  assert.ok(at > 0, 'the document must have a </body> to probe against');
  const SENTENCE = 'A deliberately unbound attribute sentence for the coverage probe';
  const base = shippedAttrs.length;
  const unbound = scanAttrs('<button id="i18nAttrProbe" aria-label="' + SENTENCE + '">x</button>');
  assert.equal(unbound.length, 1, 'an unbound aria-label must be counted once');
  assert.equal(unbound[0].inCatalog, false, 'the probe text is copy no locale has, so it is debt not a binding gap');
  const bound = scanAttrs('<button id="i18nAttrProbe" aria-label="' + SENTENCE + '" data-i18n-aria="closeTab">x</button>');
  assert.equal(bound.length, 0, 'the binding, not the tag, is what clears the count');
  /* the shipped document still carries the class: a probe added inside </body> raises it by one */
  const inDocument = scanAttrs(text('index.html').slice(0, at)
    + '<p id="i18nAttrProbe" title="' + SENTENCE + '"></p>' + text('index.html').slice(at));
  assert.equal(inDocument.length, base + 1, 'the real document walk must bite on a fresh node, saw '
    + inDocument.length + ' against ' + base);
  /* and an element under a lang="en" ancestor is legitimately declared source-language copy */
  const marked = scanAttrs('<div lang="en"><button id="i18nAttrProbe" aria-label="' + SENTENCE + '">x</button></div>');
  assert.equal(marked.length, 0, 'lang="en" ancestry excuses the attribute as it excuses the text node');
});
