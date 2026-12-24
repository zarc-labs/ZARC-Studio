// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Usage guard: every literal t('key') call site in studio/, cli/ and ui/ must resolve in
// the English catalog. Catalog-integrity tests validate catalog parity but cannot see
// call sites; this test closes that gap so a key referenced by app code but never added
// to the catalog fails locally instead of in CI (the bracket-placeholder fallback of
// t() would otherwise surface only as a rendering defect).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { catalogs } from '../studio/i18n-catalogs.mjs';

test('every literal t(key) call site resolves in the English catalog', () => {
  const en = new Set(Object.keys(catalogs.en));
  const missing = [];
  for (const dir of ['studio', 'cli', 'ui']) {
    for (const f of readdirSync(new URL('../' + dir + '/', import.meta.url))) {
      if (!f.endsWith('.mjs')) continue;
      const src = readFileSync(new URL('../' + dir + '/' + f, import.meta.url), 'utf8');
      for (const m of src.matchAll(/\bt\(\s*['"]([A-Za-z][A-Za-z0-9_]*)['"]/g)) {
        if (!en.has(m[1])) missing.push(dir + '/' + f + ': ' + m[1]);
      }
    }
  }
  assert.deepEqual(missing, [], 't() literal keys must exist in catalogs.en');
});

/* PRD-265 / PRD-089 gate. The catalog already carries English text for many labels that the markup and
   the view code nevertheless write as their own private copy. Those strings stay English in all 13 locales
   for no reason: a key exists, so binding costs nothing and invents no translation. The rule is
   deliberately narrow and therefore needs no threshold — a hardcoded string only counts when it is
   byte-identical (after whitespace folding) to an en catalog VALUE and reaches the user through a visible
   DOM sink. Copy the catalog does not know about is the separate, larger finding, tracked by the ratchet. */
const enValueOf = new Map();
for (const [key, value] of Object.entries(catalogs.en)) {
  if (typeof value !== 'string' || /\{/.test(value)) continue; /* interpolated values need arguments */
  const fold = value.replace(/\s+/g, ' ').trim();
  if (fold.length > 1 && !enValueOf.has(fold)) enValueOf.set(fold, key);
}
const fold = (s) => s.replace(/\s+/g, ' ').trim();

/* ids the shell writes text into, so a static markup bind on that node would be overwritten at runtime */
const shellSources = ['app', 'engineering', 'requirements', 'runtime', 'measurement-tools', 'project-services',
  'development', 'nested-docking', 'virtual-window', 'w3-ux-cockpit', 'assistant-workspace', 'scene-editor',
  'w2-ux-completion'].map((n) => {
    try { return readFileSync(new URL('../studio/' + n + '.mjs', import.meta.url), 'utf8'); } catch { return ''; }
  }).join('\n');
const runtimeWrittenIds = new Set();
for (const m of shellSources.matchAll(/\$\(\s*'([A-Za-z0-9_-]+)'\s*\)\s*(?:\.[A-Za-z-]+)*\.(?:textContent|innerText|innerHTML)\s*=/g)) runtimeWrittenIds.add(m[1]);
for (const m of shellSources.matchAll(/getElementById\(\s*'([A-Za-z0-9_-]+)'\s*\)\s*(?:\.[A-Za-z-]+)*\.(?:textContent|innerText|innerHTML)\s*=/g)) runtimeWrittenIds.add(m[1]);

test('no hardcoded visible string duplicates a value the catalog already owns (studio and ui sources)', () => {
  const offenders = [];
  const sinks = [
    [/\.(?:textContent|innerText)\s*=\s*'((?:[^'\\]|\\.)*)'/g, 'textContent'],
    [/\.setAttribute\(\s*'(?:aria-label|title|placeholder)'\s*,\s*'((?:[^'\\]|\\.)*)'/g, 'attribute'],
    [/\btext\(\s*'[a-z0-9]+'\s*,\s*'((?:[^'\\]|\\.)*)'/g, 'text()'],
    [/\bbutton\(\s*'((?:[^'\\]|\\.)*)'\s*,/g, 'button()'],
    [/\.append\(\s*'((?:[^'\\]|\\.)*)'/g, 'append'],
  ];
  for (const dir of ['studio', 'ui']) {
    for (const f of readdirSync(new URL('../' + dir + '/', import.meta.url))) {
      if (!f.endsWith('.mjs') || f === 'i18n-catalogs.mjs') continue;
      const src = readFileSync(new URL('../' + dir + '/' + f, import.meta.url), 'utf8');
      for (const [re, kind] of sinks) {
        for (const m of src.matchAll(re)) {
          const key = enValueOf.get(fold(m[1]));
          if (key) offenders.push(dir + '/' + f + ' [' + kind + '] "' + m[1] + '" -> t(\'' + key + '\')');
        }
      }
      /* table(root, ['Header', ...]) column captions are visible copy */
      for (const m of src.matchAll(/\btable\(\s*[^,;]+?,\s*\[((?:\s*'[^']*'\s*,?)+)\]/g)) {
        for (const cell of m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
          const key = enValueOf.get(fold(cell[1]));
          if (key) offenders.push(dir + '/' + f + ' [table header] "' + cell[1] + '" -> t(\'' + key + '\')');
        }
      }
    }
  }
  assert.deepEqual([...new Set(offenders)], [],
    'visible strings the English catalog already owns must be read through t(), not copied');
});

test('no static markup string duplicates a value the catalog already owns (index.html)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const voids = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  const skip = new Set(['script', 'style', 'noscript', 'template', 'head', 'title', 'svg']);
  const bindAttrs = ['data-i18n', 'data-i18n-aria', 'data-i18n-title', 'data-i18n-placeholder', 'data-i18n-ordinal'];
  const offenders = [];
  const stack = [];
  let cursor = 0;
  const shadowed = () => stack.some((f) => f.nonText || f.en || f.bound || f.exempt);
  for (const tk of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)/g)) {
    const between = html.slice(cursor, tk.index).replace(/^\s*>/, '');
    cursor = tk.index + tk[0].length;
    const tag = tk[2].toLowerCase(), attrs = tk[3] || '';
    if (between && stack.length && !shadowed()) {
      const text = fold(between);
      const key = enValueOf.get(text);
      const top = stack[stack.length - 1];
      /* A node whose text the shell assigns at runtime is not untranslated copy: it is repainted from the
         catalog by refreshLanguage(). Binding the static markup as well would make bindLocale overwrite a
         live value (the PRD-258 locale-switch clobber), so those sites are excluded on measured evidence. */
      if (key && /[A-Za-z]/.test(text) && !skip.has(top.tag) && !(top.id && runtimeWrittenIds.has(top.id)))
        offenders.push('<' + top.tag + (top.id ? '#' + top.id : '') + '> "' + text + '" -> data-i18n="' + key + '"');
    }
    if (tk[1] === '/') { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack.length = i; break; } continue; }
    if (['input', 'textarea', 'button'].includes(tag)) {
      for (const [attr, bind] of [['placeholder', 'data-i18n-placeholder'], ['aria-label', 'data-i18n-aria'], ['title', 'data-i18n-title']]) {
        const m = new RegExp('\\b' + attr + '="([^"]{2,200})"').exec(attrs);
        if (!m || new RegExp('\\b' + bind + '="').test(attrs) || shadowed()) continue;
        const key = enValueOf.get(fold(m[1]));
        if (key) {
          const idm = /\bid="([^"]+)"/.exec(attrs);
          if (idm && runtimeWrittenIds.has(idm[1])) continue; /* the shell repaints this node; see PRD-258 */
          offenders.push('<' + tag + '> @' + attr + ' "' + m[1] + '" -> ' + bind + '="' + key + '"');
        }
      }
    }
    if (!voids.has(tag) && !/\/\s*$/.test(attrs)) stack.push({
      tag,
      id: (/\bid="([^"]+)"/.exec(attrs) || [])[1] || '',
      bound: bindAttrs.some((a) => new RegExp('\\b' + a + '="').test(attrs)),
      en: tag !== 'html' && /\blang="en"/.test(attrs),
      exempt: /\bdata-i18n-exempt="/.test(attrs),
      nonText: skip.has(tag),
    });
  }
  assert.deepEqual([...new Set(offenders)], [],
    'static markup whose text is already a catalog value must bind that key, or carry data-i18n-exempt with a reason');
});

/* Ratchet, not a threshold: this counts the larger, separate finding — visible copy the catalog does not
   contain at all, which needs authored translations and is therefore tracked as debt. It may only move
   DOWN, so new unbound English can never land unnoticed. */
test('unbound visible copy does not grow beyond the recorded debt (ratchet)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const known = new Set(Object.values(catalogs.en).filter((v) => typeof v === 'string').map(fold));
  let unbound = 0;
  for (const m of html.matchAll(/<(?:span|p|button|label|option|summary|th|td|h2|h3|legend|div)\b((?:"[^"]*"|'[^']*'|[^<>"'])*)>([^<]{2,200})<\/(?:span|p|button|label|option|summary|th|td|h2|h3|legend|div)>/g)) {
    if (/\bdata-i18n(?:-[a-z]+)?="/.test(m[1]) || /\blang="en"/.test(m[1]) || /\bdata-i18n-exempt="/.test(m[1])) continue;
    const text = fold(m[2]);
    if (!text || !/[A-Za-z]{3}/.test(text) || known.has(text)) continue;
    unbound++;
  }
  const KNOWN_DEBT = 360; /* measured at this commit on 2026-12-24; lower it whenever copy is bound */
  assert.ok(unbound <= KNOWN_DEBT, 'unbound visible copy rose to ' + unbound + ' from the recorded debt of ' + KNOWN_DEBT);
});