// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S2::S2-043 — onboarding stopped at the five-item Quick start picker and never established a next
   action. This pins the replacement: a next-step strip whose target is DERIVED from the live session
   state, not a sentence in the markup.

   Method, and why it is not a string-existence test: the strip's real source is lifted verbatim out of
   studio/app.mjs and evaluated against a stub DOM whose state (seen-onboarding flag, project count,
   dirty flag, active workspace, loaded trace, loaded recording) the test drives. The assertions then
   compare the target the strip offers for each state. A static sentence cannot pass these, because the
   same inputs with one field flipped must yield a different target — and an empty state must yield a
   hidden strip. Nothing here re-implements the rules: they are read from the shipped module text. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app = readFileSync(new URL('../studio/app.mjs', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../studio/style.css', import.meta.url), 'utf8');
const {catalogs} = await import('../studio/i18n-catalogs.mjs');

const START = "const nextStepSeenKey='";
const END = "$('nav').append(";
const start = app.indexOf(START);
const end = app.indexOf(END, start);
assert.ok(start > 0 && end > start, 'the next-step block must be present in studio/app.mjs exactly once');
const block = app.slice(start, end);

/* The controls the rules can point at, plus the strip itself. Text is what the shipped markup carries,
   so "the label is copied from the control" is checked against real strings rather than a fixture. */
const CONTROL_TEXT = {
  quickStart: 'Quick start', newProject: 'New project', saveProject: 'Export project',
  loadTrace: 'Load controlled trace', capture: 'Start recording',
  diagnosticOpen: '', measurementOpen: '', scenarioRun: 'Execute synthetic scenario',
  nextStep: '', nextStepScope: '', nextStepAction: '', quickDialog: ''
};

function harness(state = {}) {
  const els = {};
  const mk = (id) => ({
    id, textContent: CONTROL_TEXT[id] ?? '', hidden: true, disabled: false, clicks: 0, dataset: {},
    listeners: {},
    addEventListener(name, fn) { (this.listeners[name] ??= []).push(fn); },
    click() { if (!this.disabled) this.clicks++; }
  });
  for (const id of Object.keys(CONTROL_TEXT)) els[id] = mk(id);
  const store = new Map();
  if (state.seenOnboarding) store.set('zarc.next.onboarding-seen.v1', 'seen');
  const localStorage = {getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v))};
  const $ = (id) => els[id] ?? null;
  const t = (key) => catalogs.en[key] ?? '[' + key + ']';
  const pageLabel = (id) => catalogs.en[id] ?? id;
  const fn = new Function('$', 'pageLabel', 't', 'localStorage', 'projectIds', 'dirty', 'page', 'trace', 'recording', 'capturing', 'diagnosticModel', 'scenarioReport',
    block + '\nreturn {refreshNextStep, nextStepRules, nextStepSeenKey};');
  /* `in`, not ?? : an explicit null trace/recording is the state under test, not a missing argument. */
  const at = (name, fallback) => (name in state ? state[name] : fallback);
  const api = fn($, pageLabel, t, localStorage,
    at('projectIds', ['p1']), at('dirty', false), at('page', 'vehicle'),
    at('trace', {rows: []}), at('recording', {catalog: []}), at('capturing', false),
    at('diagnosticModel', {}), at('scenarioReport', {}));
  const fire = (id, name) => { for (const f of els[id].listeners[name] ?? []) f(); };
  return {els, api, store, fire, localStorage};
}

test('the strip target follows the session state, not a fixed sentence', () => {
  const fresh = harness({seenOnboarding: false});
  fresh.api.refreshNextStep();
  assert.equal(fresh.els.nextStep.hidden, false, 'a first visit must show a next step');
  assert.equal(fresh.els.nextStepAction.dataset.nextTarget, 'quickStart');
  assert.equal(fresh.els.nextStepAction.disabled, false);

  const unsaved = harness({seenOnboarding: true, dirty: true});
  unsaved.api.refreshNextStep();
  assert.equal(unsaved.els.nextStepAction.dataset.nextTarget, 'saveProject',
    'with onboarding seen and unsaved edits the next step is the export, not Quick start');

  const empty = harness({seenOnboarding: true, dirty: true, projectIds: []});
  empty.api.refreshNextStep();
  assert.equal(empty.els.nextStepAction.dataset.nextTarget, 'newProject',
    'a workspace with no projects must be offered creation before export');

  const traceless = harness({seenOnboarding: true, page: 'requirements', trace: null});
  traceless.api.refreshNextStep();
  assert.equal(traceless.els.nextStepAction.dataset.nextTarget, 'loadTrace',
    'on Requirements with nothing loaded, the next step is the trace import');

  const signalless = harness({seenOnboarding: true, page: 'vehicle', recording: null});
  signalless.api.refreshNextStep();
  assert.equal(signalless.els.nextStepAction.dataset.nextTarget, 'capture',
    'on Vehicle with no recording, the next step is the capture that produces a plotted signal');

  const done = harness({seenOnboarding: true, dirty: false, projectIds: ['p1', 'p2'], page: 'measurement', trace: {}, recording: {catalog: []}});
  done.api.refreshNextStep();
  assert.equal(done.els.nextStep.hidden, true,
    'when every state predicate is satisfied the strip withdraws — it is not an always-visible notice');
});

test('the strip label is borrowed from the control it drives, so no locale gains new English copy', () => {
  const h = harness({seenOnboarding: true, dirty: true});
  h.api.refreshNextStep();
  assert.equal(h.els.nextStepAction.textContent, CONTROL_TEXT.saveProject,
    'the button repeats the export control own label instead of inventing a sentence');
  const first = harness({seenOnboarding: false});
  first.api.refreshNextStep();
  assert.equal(first.els.nextStepAction.textContent, catalogs.en.getStarted,
    'on a first visit it uses the catalog key the settings surface already ships');
  const scope = harness({seenOnboarding: true, page: 'requirements', trace: null});
  scope.api.refreshNextStep();
  assert.equal(String(scope.els.nextStepScope.textContent).includes(catalogs.en.requirements), true,
    'the strip names the active workspace from the catalog, so it re-localises with the interface');
});

test('the strip cannot offer a step the application itself refuses to take', () => {
  const h = harness({seenOnboarding: true, dirty: true});
  h.els.saveProject.disabled = true;
  h.api.refreshNextStep();
  assert.equal(h.els.nextStepAction.dataset.nextTarget, 'saveProject');
  assert.equal(h.els.nextStepAction.disabled, true, 'a disabled export control must disable the next step');
  h.els.saveProject.disabled = false;
  h.api.refreshNextStep();
  assert.equal(h.els.nextStepAction.disabled, false);
  /* The action delegates: clicking it drives the real control rather than duplicating its behaviour. */
  h.els.nextStepAction.onclick();
  assert.equal(h.els.saveProject.clicks, 1, 'the next step must perform the action, not describe it');
  assert.equal(h.els.nextStepAction.dataset.nextTarget, 'saveProject');
  const absent = harness({seenOnboarding: true});
  absent.els.capture = null;
  assert.doesNotThrow(() => absent.api.refreshNextStep());
});

test('closing Quick start retires the first-visit rule so onboarding cannot loop', () => {
  const h = harness({seenOnboarding: false});
  h.api.refreshNextStep();
  assert.equal(h.els.nextStepAction.dataset.nextTarget, 'quickStart');
  h.fire('quickDialog', 'close');
  assert.equal(h.store.get('zarc.next.onboarding-seen.v1'), 'seen', 'the visit must be recorded once the dialog closes');
  /* A session with nothing outstanding withdraws the strip; it never falls back to Quick start again. */
  h.api.refreshNextStep();
  assert.equal(h.els.nextStep.hidden, true, 'closing the picker must not leave onboarding looping on Quick start');
  const busy = harness({seenOnboarding: false, dirty: true});
  busy.fire('quickDialog', 'close');
  busy.api.refreshNextStep();
  assert.equal(busy.els.nextStepAction.dataset.nextTarget, 'saveProject',
    'after the first visit the strip moves on to the real engineering step the state demands');
});

test('the rules cover the whole workspace set the acceptance names, in a fixed precedence', () => {
  const targets = harness({seenOnboarding: true}).api.nextStepRules.map((r) => r.target);
  assert.deepEqual(targets, ['quickStart', 'newProject', 'saveProject', 'loadTrace', 'capture',
    'diagnosticOpen', 'measurementOpen', 'scenarioRun'],
    'the strip resolves create -> export -> trace -> signal -> dataset -> recording -> scenario; adding a rule changes this list deliberately');
  /* Precedence is observable: two unsatisfied predicates must yield the earlier one. */
  const both = harness({seenOnboarding: true, dirty: true, page: 'vehicle', recording: null});
  both.api.refreshNextStep();
  assert.equal(both.els.nextStepAction.dataset.nextTarget, 'saveProject');
});

test('the per-workspace rules fire only on their own missing state', () => {
  const noDataset = harness({seenOnboarding: true, page: 'diagnostics', diagnosticModel: null});
  noDataset.api.refreshNextStep();
  assert.equal(noDataset.els.nextStepAction.dataset.nextTarget, 'diagnosticOpen',
    'Diagnostics without an offline review must offer the dataset import, not a generic hint');
  assert.equal(noDataset.els.nextStepAction.textContent, catalogs.en.importDataset,
    'a file input has no textContent, so the strip borrows the catalog caption its label span binds');
  const withDataset = harness({seenOnboarding: true, page: 'diagnostics', diagnosticModel: {datasetId: 'd1'}});
  withDataset.api.refreshNextStep();
  assert.equal(withDataset.els.nextStep.hidden, true, 'Diagnostics with a loaded dataset withdraws the strip');
  const noRecording = harness({seenOnboarding: true, page: 'measurement', recording: null});
  noRecording.api.refreshNextStep();
  assert.equal(noRecording.els.nextStepAction.dataset.nextTarget, 'measurementOpen',
    'Measurement without a recording must offer the recording import');
  const noScenario = harness({seenOnboarding: true, page: 'verification', scenarioReport: null});
  noScenario.api.refreshNextStep();
  assert.equal(noScenario.els.nextStepAction.dataset.nextTarget, 'scenarioRun',
    'Verification without a run must offer the synthetic scenario execution');
  noScenario.els.nextStepAction.onclick();
  assert.equal(noScenario.els.scenarioRun.clicks, 1, 'the step drives the real Execute control');
  const ran = harness({seenOnboarding: true, page: 'verification', scenarioReport: {status: 'PASS'}});
  ran.api.refreshNextStep();
  assert.equal(ran.els.nextStep.hidden, true, 'a recorded scenario run withdraws the verification step');
});

test('markup and style expose the strip without shipping unbound English', () => {
  const strip = /<p id="nextStep" class="next-step" hidden>(.*?)<\/p>/s.exec(html);
  assert.ok(strip, 'index.html must carry the persistent next-step strip inside the workbench');
  assert.match(strip[1], /<span data-i18n="next">/, 'the prefix is bound to an existing catalog key');
  assert.match(strip[1], /<span id="nextStepScope" class="hint"><\/span>/, 'the scope span is filled at runtime');
  assert.match(strip[1], /<button id="nextStepAction" type="button"><\/button>/,
    'the action button carries no authored text: an empty button cannot stay English');
  const rule = /\.next-step\{([^}]*)\}/.exec(css);
  assert.ok(rule, 'the strip must be styled');
  /* The raw-px ratchet only counts padding/margin/gap/radius, so the accent border is checked by name. */
  assert.doesNotMatch(rule[1], /(?:padding|margin|margin-block|gap|border-radius)[^;]*?:\s*\d+px/,
    'every box length in the next-step rule must come from the scale tokens');
  assert.match(rule[1], /gap:var\(--ux-space-\d\)/);
  assert.match(rule[1], /padding:var\(--ux-space-\d\)/);
});

test('every catalog key the strip depends on is non-empty in all thirteen locales', () => {
  const keys = ['next', 'getStarted'];
  for (const key of keys) {
    for (const [lang, catalog] of Object.entries(catalogs)) {
      assert.ok(typeof catalog[key] === 'string' && catalog[key].trim().length > 0, lang + ': empty ' + key);
    }
  }
});
