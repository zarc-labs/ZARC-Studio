// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* S2-040 credential-placement gate. The assistant workspace may offer an operator model, but the
   64-character operator token entry must not sit in the main workspace flow: it belongs behind an
   explicit opt-in disclosure that starts closed, and the field itself must be a masked password
   control. Driven against a DOM stub, so the claims here are the built tree and its attributes —
   no browser was run and no rendered pixel or computed style is asserted. No real credential value
   appears in this suite; the input is only ever inspected, never filled. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogs } from '../studio/i18n-catalogs.mjs';
import { languages } from '../studio/i18n.mjs';

class El {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.style = {}; this.attrs = {}; this.dataset = {};
    this.classList = { add() {}, remove() {}, toggle() {} };
    this._text = ''; this.value = ''; this.checked = false; this.open = false; this.files = []; this.disabled = false;
  }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {} removeEventListener() {} focus() {} click() {} blur() {}
  replaceChildren(...nodes) { this.children = nodes; }
  getClientRects() { return []; }
  setCustomValidity() {} checkValidity() { return true; } reportValidity() { return true; }
}
const descendants = (node, tag, out = []) => { for (const c of node.children) { if (c.tagName === tag) out.push(c); descendants(c, tag, out); } return out; };
const parentOf = (root, target, node = root) => {
  for (const c of node.children) { if (c === target) return node; const found = parentOf(root, target, c); if (found) return found; }
  return null;
};

const { mountAssistant } = await import('../studio/assistant-workspace.mjs');

function mount() {
  globalThis.document = { createElement: (tag) => new El(tag), activeElement: null };
  globalThis.Option = class extends El { constructor(text, value) { super('option'); this.text = text; this.value = value; } };
  globalThis.confirm = () => false;
  const root = new El('div');
  const api = mountAssistant(root, {
    scope: () => 'studio-test-scope', getContext: () => [], notes: null, source: null,
    configuration: { rollback() {}, canApply() { return false; }, canRollback() { return false; } },
    t: (key) => catalogs.en[key] ?? key, formatDate: (d) => new Date(d).toISOString()
  });
  return { root, api };
}

test('the operator token entry is mounted behind a disclosure that starts closed', () => {
  const { root } = mount();
  const input = descendants(root, 'input').find((n) => n.attrs.pattern || n.type === 'password');
  assert.ok(input, 'the assistant workspace still offers the operator token control (nothing was disabled to pass this gate)');
  const group = parentOf(root, input);
  const disclosure = descendants(root, 'details').find((d) => parentOf(d, input) !== null);
  assert.ok(disclosure, 'the token field must live inside a details disclosure, not in the workspace flow');
  assert.equal(disclosure.open, false, 'the disclosure must start closed: the field is opt-in, not ambient');
  assert.equal(disclosure.className, 'assistant-connection', 'the disclosure is the styled assistant connection group');
  assert.ok(descendants(disclosure, 'input').includes(input), 'the field itself, not only its row, is inside the disclosure');
  assert.equal(group.tagName, 'label', 'the field keeps a labelling element');
  assert.ok(parentOf(disclosure, group) === disclosure, 'that row is a direct child of the disclosure');
  const summary = descendants(disclosure, 'summary')[0];
  assert.ok(summary, 'the disclosure has a summary the user activates to opt in');
  assert.equal(summary.textContent.trim(), catalogs.en.assistantConnectionLegend, 'the opt-in label is the existing catalog value');
});

test('the token field is a masked, memory-only password control with the declared shape', () => {
  const { root } = mount();
  const input = descendants(root, 'input').find((n) => n.type === 'password');
  assert.equal(input.type, 'password', 'the operator token must never render as plain text');
  assert.equal(input.autocomplete, 'off', 'the browser must not offer to remember the token');
  assert.equal(String(input.maxLength), '64', 'the field is bounded to the provisioned token length');
  assert.equal(input.pattern, '[a-f0-9]{64}', 'the field states the admitted token shape');
  const help = descendants(root, 'p').find((p) => p.id === input.getAttribute('aria-describedby'));
  assert.ok(help, 'the field is described by a node that exists in the same tree');
  assert.equal(help.textContent, catalogs.en.assistantTokenHelp);
  assert.ok(/not engineering context/.test(catalogs.en.assistantTokenHelp), 'the description states the token is not engineering context');
});

test('the credential affordances and their copy are inside the disclosure and translated in every locale', () => {
  const { root } = mount();
  const disclosure = descendants(root, 'details')[0];
  const titles = descendants(disclosure, 'button').map((b) => b.textContent);
  assert.deepEqual(titles, [catalogs.en.assistantConnectHost, catalogs.en.assistantDisconnect],
    'connect and disconnect sit with the field, so no credential action is reachable outside the opt-in');
  for (const locale of Object.keys(languages)) {
    for (const key of ['assistantConnectionLegend', 'assistantTokenLabel', 'assistantTokenHelp', 'assistantConnectHost', 'assistantDisconnect']) {
      assert.ok(typeof catalogs[locale][key] === 'string' && catalogs[locale][key].trim(), locale + ' must carry ' + key);
    }
  }
  assert.equal(Object.keys(languages).length, 13, 'the locale inventory this gate assumes');
});
