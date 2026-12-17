// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Synthetic fixture only, not product qualification. Run with installed Playwright.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {snapshotControls} from './qa-control-snapshot.mjs';
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.setContent('<section data-page="vehicle"><button id="b">Open</button><label>Private<input id="s" value="sensitive-fixture" type="password"></label><button disabled>Disabled</button><button hidden>Hidden</button><div role="button" tabindex="0">Custom</div><div role="status">Status only</div><dialog id="d"><button id="inside">Close</button></dialog><div id="shadow"></div></section>');
  await page.evaluate(()=>{document.querySelector('#shadow').attachShadow({mode:'open'}).innerHTML='<button>Shadow</button>';document.querySelector('#d').showModal();document.querySelector('#d').close();});
  const result=await page.evaluate(snapshotControls),rows=result.controls;
  assert.ok(rows.some(r=>r.id==='b'&&r.labelCandidate==='Open'));
  assert.ok(rows.some(r=>r.id===null&&r.disabled));
  assert.ok(rows.some(r=>r.labelCandidate==='Hidden'&&!r.visible));
  assert.ok(rows.some(r=>r.role==='button'&&r.id===null));
  assert.ok(!rows.some(r=>r.role==='status'));
  assert.ok(rows.some(r=>r.id==='inside'&&!r.visible));
  assert.ok(rows.some(r=>r.labelCandidate==='Shadow'));
  assert.ok(rows.some(r=>r.id==='b'&&r.workspace==='vehicle'));
  assert.ok(!JSON.stringify(result).includes('sensitive-fixture'));
  assert.ok(result.acceptance==='NOT_RUN'&&rows.every(r=>r.functionalResult==='NOT_RUN'));
  console.log(JSON.stringify({fixtureOnly:true,passed:10,browser:browser.version()}));
} finally {await browser.close();}
