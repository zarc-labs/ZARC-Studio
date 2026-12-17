// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WP06 / STU-UX-002 (DRAFT): studio/style.css gives every pre a max-height with overflow:auto,
   so each one is a scrollable region. A scrollable region with no focusable descendant cannot be
   scrolled by keyboard, which axe-core reports as a serious violation. axe only flags the regions
   whose content happens to overflow at scan time, so the static markup is checked for all of them
   instead of relying on which pages a given browser run happened to fill. This contributes to the
   requirement; it does not claim its acceptance. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync('index.html', 'utf8');
const opens = [...html.matchAll(/<pre\b[^>]*>/g)].map(match => match[0]);

test('the markup holds output regions to inspect', () => {
  assert.ok(opens.length >= 25, `expected the audit surface, found ${opens.length}`);
});

test('every pre output region is keyboard focusable and named', () => {
  for (const tag of opens) {
    const id = tag.match(/id="([^"]+)"/);
    assert.ok(id, `pre without an id: ${tag}`);
    assert.match(tag, /\btabindex="0"/, `${id[1]}: scrollable region needs tabindex="0"`);
    assert.match(tag, /\brole="region"/, `${id[1]}: role="region" makes the label meaningful`);
    const label = tag.match(/\baria-label="([^"]*)"/);
    assert.ok(label?.[1]?.trim(), `${id[1]}: region needs a non-empty aria-label`);
  }
});

test('region roles never collide with an empty or duplicate label', () => {
  const labels = opens.map(tag => tag.match(/\baria-label="([^"]*)"/)[1]);
  assert.equal(new Set(labels).size, labels.length, 'duplicate aria-label found');
  const ids = opens.map(tag => tag.match(/id="([^"]+)"/)[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate pre id found');
});

test('the stylesheet still makes pre output scrollable', () => {
  const css = readFileSync('studio/style.css', 'utf8');
  assert.match(css, /pre\{[^}]*overflow:\s*auto/, 'pre no longer scrolls; revisit the focus rule');
});

 test('imported compiler diagnostics are not labelled as execution', () => {
  const tag = opens.find(value => value.includes('id="compilerResult"'));
  assert.ok(tag);
  assert.match(tag, /aria-label="Parsed compiler diagnostics"/);
});
