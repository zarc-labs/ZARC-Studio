// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* S2-035 regression pin. The register asked for a user-facing quality control bound to the render
   scale, defaulting to the automatic choice, with the result named in human terms in #renderState.
   All of that already exists at this base (studio/app.mjs:1820 + 1983, lab/renderer.mjs setQuality,
   studio/app.mjs renderStatusLine), but nothing pinned the *control* itself: a removed option, an
   option the renderer does not accept, or an unwired select would have returned the finding without
   a local failure. This suite closes that gap. Source-level and pure-logic only: no browser was run,
   so no backing-store pixel measurement is claimed here — the scaling numbers come from the same
   configuration table the renderer applies before it calls engine.setHardwareScalingLevel. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIGURATION_QUALITY_MODES, RENDER_CONFIGURATIONS } from '../lab/render-config.mjs';
import { catalogs } from '../studio/i18n-catalogs.mjs';
import { languages } from '../studio/i18n.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html');

const select = /<select id="quality"([^>]*)>([\s\S]*?)<\/select>/.exec(html);
const options = select
  ? [...select[2].matchAll(/<option value="([a-z]+)"([^>]*)>([^<]*)<\/option>/g)].map((m) => ({ value: m[1], attrs: m[2], label: m[3] }))
  : [];

test('the graphics control offers every quality mode and defaults to the automatic choice', () => {
  assert.ok(select, 'index.html must carry the #quality select');
  assert.doesNotMatch(select[1], /\bdisabled\b/, 'the quality control is not a disabled decoration');
  assert.ok(options.length >= 4, 'a quality dial with fewer than four modes is not the control this finding asked for');
  assert.equal(options[0].value, 'auto', 'the default stays the automatic, capability-derived choice');
  assert.equal(html.slice(select.index, select.index + select[0].length).match(/<select id="quality"[^>]*value="/), null);
});

test('every offered mode is one the renderer accepts rather than silently falling back to auto', () => {
  const accepted = /qualityMode=\[([^\]]+)\]\.includes\(mode\)/.exec(read('lab/renderer.mjs'));
  assert.ok(accepted, 'lab/renderer.mjs must keep the explicit accepted-mode list');
  const modes = [...accepted[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  const unknown = options.filter((o) => !modes.includes(o.value));
  assert.deepEqual(unknown, [], 'index.html offers modes the renderer would discard: ' + unknown.map((o) => o.value).join(', '));
  const unmapped = modes.filter((m) => m !== 'auto' && !Object.hasOwn(CONFIGURATION_QUALITY_MODES, m));
  assert.deepEqual(unmapped, [], 'every non-auto mode must resolve to a named mission section 5 configuration');
});

test('the modes actually trade render resolution, and the trade is stated in human terms', () => {
  const scales = new Set();
  for (const option of options) {
    const id = CONFIGURATION_QUALITY_MODES[option.value];
    if (!id) continue;
    const configuration = RENDER_CONFIGURATIONS[id];
    assert.ok(configuration, option.value + ' maps to the missing configuration ' + id);
    assert.ok(configuration.resolutionScale >= 1 && configuration.resolutionScale <= 2.5,
      option.value + ' render scale must stay inside the documented 1..2.5 hardware scaling band');
    scales.add(configuration.resolutionScale);
  }
  assert.ok(scales.size >= 2, 'the control must expose more than one render scale, got ' + [...scales].join(', '));
  const app = read('studio/app.mjs');
  assert.match(app, /\$\('quality'\)\.onchange=\(\)=>renderer\?\.quality\(\$\('quality'\)\.value\)/,
    'changing the select has to reach the live renderer');
  assert.match(app, /renderer\.quality\(\$\('quality'\)\.value\)/, 'the selection is re-applied when a renderer mounts');
  assert.match(app, /const RENDER_TIER_KEYS=\{[^}]*'software-minimum':'qualitySoftware'/,
    '#renderState names the tier from a catalog key instead of the internal identifier');
});

test('each mode label is a bound catalog key, translated in every shipped locale', () => {
  const missing = [];
  for (const option of options) {
    const key = /\bdata-i18n="([^"]+)"/.exec(option.attrs)?.[1];
    if (!key) { missing.push(option.value + ' (no data-i18n)'); continue; }
    for (const locale of Object.keys(languages)) {
      if (typeof catalogs[locale][key] !== 'string' || !catalogs[locale][key].trim()) missing.push(locale + ':' + key);
    }
    assert.equal(option.label.trim(), catalogs.en[key], option.value + ' markup text must equal its English catalog value');
  }
  assert.deepEqual(missing, [], 'quality mode labels must be catalog-bound in all ' + Object.keys(languages).length + ' locales');
});
