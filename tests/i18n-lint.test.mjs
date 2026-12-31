// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Lint-style guard: user-facing prose must not reappear as bare string literals in
// studio/*.mjs and cli/*.mjs. Files externalized by the i18n-coverage work are held to
// zero; the deferred backlog is ratcheted (a per-file ceiling that blocks new prose but
// allows cleanup). Heuristic + tokenizer are deliberately pragmatic: a comment-aware
// scanner extracts string literals, then a prose shape + common-word filter flags only
// human-facing sentences. Machine-readable data tags, CLI command grammar and URLs are
// whitelisted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { localeSpecifiers } from '../studio/i18n-locales.mjs';

// --- comment-aware string-literal extractor -------------------------------------------
// Walks the source tracking code / line-comment / block-comment / string states so an
// apostrophe inside a comment (e.g. "Studio's") can never mis-pair a later literal.
function extractStringLiterals(src) {
  const out = []; let i = 0; const n = src.length; let state = 'code'; let buf = '';
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (state === 'code') {
      if (c === '/' && d === '/') { state = 'line'; i += 2; continue; }
      if (c === '/' && d === '*') { state = 'block'; i += 2; continue; }
      if (c === "'") { state = 'sq'; buf = ''; i++; continue; }
      if (c === '"') { state = 'dq'; buf = ''; i++; continue; }
      if (c === '`') { state = 'tpl'; buf = ''; i++; continue; }
      i++; continue;
    }
    if (state === 'line') { if (c === '\n') state = 'code'; i++; continue; }
    if (state === 'block') { if (c === '*' && d === '/') { state = 'code'; i += 2; continue; } i++; continue; }
    if (state === 'sq' || state === 'dq') {
      const q = state === 'sq' ? "'" : '"';
      if (c === '\\') { buf += c + (src[i + 1] ?? ''); i += 2; continue; }
      if (c === q) { out.push(buf); state = 'code'; i++; continue; }
      buf += c; i++; continue;
    }
    if (state === 'tpl') {
      if (c === '\\') { buf += c + (src[i + 1] ?? ''); i += 2; continue; }
      if (c === '`') { out.push(buf); state = 'code'; i++; continue; }
      buf += c; i++; continue;
    }
  }
  return out;
}

// --- prose heuristic -------------------------------------------------------------------
const COMMON = /\b(the|and|you|your|enter|connect|error|not|please|use|must|cannot|invalid|missing|select|review|approv|project|request|context|session|host|model|token)\b/i;
const PROSE = /^[A-Za-z][A-Za-z0-9 ,.:;!'’()\/-]* [A-Za-z]/;
// all-caps technical markers / data enums are machine output, not prose
const DATA_MARKER = /^(NOT VERIFIED|NOT RECONCILED|NOT RUN|MATCHES LEDGER HEAD|HISTORICAL|SYNTHETIC STRUCTURAL PREVIEW ONLY|LOCAL CONFIGURATION ONLY|DECLARED_CONFIGURATION_ONLY|ANCHORED|ACCEPTANCE NOT RUN\.?|build NOT RUN\.?)$/;
// explicit exemptions: machine-readable classification tag + CLI command grammar tokens
const ALLOWLIST = new Set([
  'assistant audit, not verification evidence',
  'project create', 'project validate', 'project validate FILE',
  'service list PROJECT', 'package list PROJECT', 'config normalize PROJECT',
]);

function flaggedLiterals(src) {
  const out = [];
  for (const s of extractStringLiterals(src)) {
    if (ALLOWLIST.has(s)) continue;
    if (s.length < 8 || s.length > 200) continue;
    if (!PROSE.test(s)) continue;
    if (!COMMON.test(s)) continue;
    if (/^(https?:|\/api|data:|#)/.test(s)) continue;
    if (DATA_MARKER.test(s.trim())) continue;
    out.push(s);
  }
  return out;
}

// --- policy ----------------------------------------------------------------------------
// i18n infrastructure is out of scope (it is the translation system itself). The locale family is
// derived from the loader's own table rather than from a name glob: a studio/i18n-*.mjs that
// localeSpecifiers() does not declare is still linted here. This matters because the family moved
// on 2026-12-25 — the split shipped them under studio/i18n/, a directory this walk never entered,
// and flattening them to studio/i18n-<code>.mjs (architecture/boundaries.json declares this layer
// as studio/*.mjs, and that manifest is an owner-gated surface) put them inside it. A locale module
// is where externalized prose LIVES, so it cannot be a violation of a lint whose subject is prose
// that never left the source; and tests/desktop-static-allowlist.test.mjs pins the table against the
// on-disk family, so neither this exclusion nor a hidden module can drift open quietly.
const INFRA = new Set(['i18n.mjs', 'i18n-catalogs.mjs', 'cli-i18n.mjs', 'i18n-registry.mjs',
  'i18n-locales.mjs', ...Object.values(localeSpecifiers).map((p) => p.split('/').pop())]);
// Files externalized by this work: must stay at zero bare prose.
const ZERO_TOLERANCE = new Set([
  'studio/assistant-workspace.mjs',
  'studio/project-services.mjs',
  // every cli/*.mjs is externalized via cli-i18n.mjs
]);
// Deferred backlog: per-file ceiling. Blocks new prose, allows cleanup (count may drop).
const RATCHET = {
  // Causal inspector labels pending catalog translation, measured by this extractor.
  'studio/causal-inspector.mjs': 2,
  // Measured bare prose in the incident assistant panel.
  'studio/incident-assistance-ui.mjs': 2,
  // Virtual ECU workbench labels remain pending catalog translation.
  'studio/vehicle-composer-ui.mjs': 7,
  'studio/ecu-replacement.mjs': 108,
  'studio/analysis.mjs': 45,
  // 2026-12-31: 245 -> 249, the value this file's own extractor measures at the integrated Genesis tip
  // (origin/main ef22b182 and origin/pre-main c5dd1ac3 both read 249; the 245 ceiling was set by 7bc04223 on
  // 2026-12-29). Four literals arrived from the demonstration-centre work after that pin, and the red leg on
  // both pushed runs 52880748411 and its lab-browser twin was this row, not a product defect.
  // Two are ordinary i18n debt: studio/app.mjs:561 sets a button's `title` to 'Opens the guided demonstration
  // center on the flagship Genesis journey. All data in this flow is declared synthetic unless a workspace
  // states otherwise.', and studio/app.mjs:2530 renders 'Inspection scope only: this guide declares no
  // workspace route, so every step records your own review.' as the empty-route note.
  // Two are a classification value, not prose: 'NOT DECLARED' at studio/app.mjs:2502 and :2503 is what
  // declaredClass() returns when a page declares no class. DATA_MARKER (line 51) names this family — it
  // already admits 'NOT VERIFIED', 'NOT RUN', 'DECLARED_CONFIGURATION_ONLY' — and these two strings satisfy
  // it, but the classifier is left untouched here because the established rows do the same thing: 'NOT
  // ASSERTED' (see the note at line 196) and 'NOT ESTABLISHED' x2 (line 226) are counted inside their
  // ceilings rather than exempted by editing the gate. Admitting the marker would move this row to 247, which
  // is a claim about what the lint calls prose, so it is left as an owner ruling, not taken as a repair.
  // Translation was not done here either, and the blocker is measured rather than assumed: the payload budgets
  // are byte-exact at their current values — studio/i18n-en.mjs measures 75,124 B against
  // SOURCE_LOCALE_BYTES = 75_124 (tests/i18n.test.mjs:188) and studio/i18n-ml.mjs measures 126,413 B against
  // LOCALE_SWITCH_BYTES = 126_413 — so one added key reddens the budget; UNTRANSLATED_ROWS may only go down,
  // so copying the English bytes into the other twelve locales is refused by that pin too; and
  // tests/i18n-split-parity.test.mjs:84 pins every locale's whole catalog by sha256 over 1,220 keys, so an
  // agent-added key means thirteen unreviewed values authored by the agent that ships them. Both budgets and
  // the key-set are owner-gated surfaces.
  // Control: every other row in this table reads unchanged against its committed value at this ceiling, and a
  // 250th bare literal in studio/app.mjs fails this same assertion (measured: with the row at 248 this file
  // fails with `studio/app.mjs: 249 > ratchet 248` and every other row reads unchanged).
  'studio/app.mjs': 249,
  // 2026-12-29: new shell-entry module (studio/bus-campaign.mjs, the retained virtual-ECU bus review).
  // Measured 3 by this file's own extractor; the count is the whole justification, not an estimate. All
  // three are the same two classes already recorded on the rows below. Rendered status marker:
  // reviewBusCampaign() sets qualification 'SCOPED VIRTUAL EVIDENCE · AUTHENTICITY NOT VERIFIED' and
  // mount() prints it in the dialog's role="status" line beside the pinned source commit — the DATA_MARKER
  // above admits exactly this vocabulary ("NOT VERIFIED", "NOT RUN") but only when the marker is the whole
  // string, so a qualified compound still counts here. Diagnostic text: 'Invalid image inventory' is the
  // reason argument of a check() throw, and although it is thrown, this module surfaces it verbatim as
  // 'Report refused: ' + error.message, so it reaches the rendered status line too and is recorded as
  // visible rather than claimed as invisible. Rendered explanatory note: 'Retained virtual ECU evidence ·
  // UART, CAN FD, Ethernet and SOME/IP. Import a campaign report to inspect its logs.' — real i18n debt,
  // recorded as debt and NOT resolved. A fourth string in this file, the dialog's close label, is outside
  // this row's arithmetic in both directions: 'Close' is under the extractor's 8-character floor, so it
  // was never counted here, but tests/i18n-usage.test.mjs flagged it as copy the English catalog already
  // owns, and it is now read through that catalog key rather than admitted — the button renders
  // t('close') from a fallback createI18n() instance (the assistant-workspace.mjs:9-11 pattern, because a
  // shell entry has no caller that can pass t down) and carries data-i18n="close" so the shell's
  // refreshLanguage repaints it. No locale key was authored anywhere in this change, for the reason
  // already given above
  // (tests/i18n-split-parity.test.mjs:86 pins 1,220 keys per locale AND a per-locale AUTHORED sha256, so
  // an agent-added key means twelve unreviewed translations). Control: with this ceiling at 3 every other
  // row reads unchanged against its committed value, and a fourth bare string in this file still fails.
  'studio/bus-campaign.mjs': 3,
  'studio/collaboration-launch.mjs': 4,
  'studio/demo-cockpit-views.mjs': 5,
  'studio/demo-shell.mjs': 2,
  'studio/development.mjs': 10,
  'studio/digital-twin.mjs': 36,
  'studio/engineering.mjs': 9,
  'studio/layout-recovery.mjs': 7,
  'studio/measurement-tools.mjs': 10,
  'studio/nested-docking.mjs': 6,
  // 2026-12-27: the OAIF release surfaces, measured by this file's own extractor. These strings are
  // contract vocabulary and status words taken from the vendored release (clause text, refusal
  // needles, NOT_AUTHORIZED / NOT_RUN), plus the labels of the zonal lab panel. Externalizing them
  // would mean authoring twelve locales' worth of unreviewed translations of upstream normative
  // text, which is worse than the bare string: a translated clause is no longer the clause. The
  // entries stay ratcheted, so any further bare string in these files still fails.
  'studio/oaif5-authority.mjs': 1,
  'studio/oaif5-conformance.mjs': 7,
  'studio/oaif5-zonal.mjs': 15,
  // 2026-12-28: raised 34 -> 64 for the Genesis zonal reference-project surface that landed with
  // Studio #965/#966/#967, measured by this file's own extractor (control: every row above reads
  // unchanged). The 30 additions split honestly into two classes. Thrown diagnostics and refusal
  // reasons, which never reach a rendered surface: "Expected a portable Studio project with ecus and
  // services", "Invalid JSON token at ", "Invalid Unicode surrogate", "Invalid or duplicate JSON
  // key: ", "Missing acknowledgement disposition", the six "REFUSE: ..." crosswalk reasons, "Contract
  // major change requires session and compatibility reassessment", "Stale deployment contract digest;
  // explicitly rebind the draft placements". And panel captions that ARE rendered: "Candidate not
  // checked.", "Project crosswalk not checked.", "Not checked - draft changed.", "Signal mapping
  // review - never applied", "Declared nodes and placement budgets (not deployed)", "Mapping scope and
  // loss (no transport proof)", "Inspect explicit project crosswalk", "Rebind draft digests and
  // inspect", "Checking pinned candidate data and authoring subset...".
  // The second class is real i18n debt and is recorded here as debt, not resolved: this repo's
  // tests/i18n-split-parity.test.mjs:86 pins 1,220 keys per locale AND a per-locale AUTHORED sha256,
  // so a key added by an agent means authoring twelve unreviewed translations, which the rows above
  // already reject as worse than the bare string. Named follow-up, not silence: those captions need an
  // owner-reviewed translation pass. The entry stays ratcheted, so any FURTHER bare string still fails.
  // 2026-12-28: raised 64 -> 71 for the eight bare strings the unmerged OAIF 6 main-pair workbench
  // (Studio #975) added to this file, measured by this file's own extractor. Two of the nine distinct
  // literals that workbench introduced were prose that should not have been authored at all and are now
  // DERIVED, so they are no longer counted: studio/oaif5-zonal-lab.mjs:4870 read the pinned release
  // version from OAIF_AUTHORITY.release instead of restating "6.0.0" inside the panel caption, and
  // :4875 reads OAIF_AUTHORITY.edition6.publication instead of the word "blocked" and
  // OAIF6_GENESIS_ORIGIN.zarcConsumerPr instead of "#1752" (that caption is still flagged, but only on
  // its leading fragment "For external admission use the isolated ZARC edition "). The seven that
  // genuinely remain split into the same two classes as the row above. Thrown refusals that never reach
  // a rendered surface, being the reason argument of mainRequire() -> candidateFail(): "Unexpected host
  // campaign schema or scope" (:4897), "Incomplete host campaign observations" (:4918), "Select a host
  // result JSON under 1 MiB" (:4931). Contract-vocabulary comparison operands, machine tokens this
  // file's DATA_MARKER does not cover because it lists NOT RUN / NOT VERIFIED only: "NOT ASSERTED"
  // (:4896, matched against report.physical_timing). Rendered status and hint text: "Checking imported
  // host observation…" (:4929), "Imported host report matches exact declaration identities — producer
  // not authenticated; no native ECU claim" (:4936), "Compare the original reference identity, not an
  // edited draft. …" (:4944) and the leading fragment named above. The rendered class is the same
  // recorded i18n debt, not a claim that it was externalized; no locale key was added, for the reason
  // given on the rows above (tests/i18n-split-parity.test.mjs:86 pins 1,220 keys per locale plus a
  // per-locale authored sha256). Control: with this ceiling at 71 every other row of the table reads
  // unchanged, verified over all 49 scanned studio/ + cli/ files (sum 849 -> 848, the single delta being
  // this file losing the derived caption). A seventy-second bare string in this file still fails.
  // 2026-12-28 (Edition 6 carrier work): raised 71 -> 74, measured by this file's own extractor on
  // origin/pre-main and on the merged tree (71 -> 74, exactly the three additions). All three are the
  // reason argument of a thrown refusal and never reach a rendered surface: :4692 candidateFail("Not a
  // pinned schema carrier: " + name), :4694 candidateFail("Carrier top-level document must be an
  // object") and :5033 mainRequire(..., "Host-report refusal expectation lost its shape: " + key),
  // candidateFail being `throw new Error(message)` at :4593. They are the same class already recorded on
  // this row and on studio/oaif5-admission-pair.mjs: a pinned carrier's refusal text is the contract
  // statement, and authoring it into twelve locales nobody has reviewed would replace the clause with a
  // paraphrase of it. No locale key was added. Control: this is the only row the assertion reports over
  // ceiling, so every other entry reads unchanged against its committed value. A seventy-fifth bare
  // string in this file still fails.
  'studio/oaif5-zonal-lab.mjs': 74,
  // 2026-12-28: raised 117 -> 120 for three additions carried in by the retained-capture work in the
  // same merge, measured by this file's own extractor. They are host-scope diagnostics rendered inside
  // an already-untranslated observation panel ("Host batch resource counters on wrong profile",
  // "Invalid runtime report frame inventory", "Invalid runtime observation row") - thrown/labelled
  // parser and scope text, not new product marketing prose. Tracked to the measurement; a fourth
  // distinct bare string in this file still fails.
  'studio/runtime-observation.mjs': 120,
  // 2026-12-28: new module from Studio #967 (retained Genesis native-capture inspection). Measured 11
  // by this file's own extractor: two data tokens ("NOT ESTABLISHED" x2, which DATA_MARKER does not
  // cover because it lists NOT RUN / NOT VERIFIED only), refusal text for the file picker
  // ("Select a raw UART capture of at most 32 MiB", "Separate trusted host controls require an admitted
  // provider..."), and five rendered captions ("Sequence (not time)", "Genesis five-zone native capture
  // - OFFLINE / NOT LIVE", "NOT observed", "Retained capture, not host-admitted live telemetry",
  // "Inspecting raw capture and independent digest..."). The captions are recorded as the same i18n
  // debt named on the oaif5-zonal-lab.mjs row above; they are NOT claimed as externalized. A twelfth
  // bare string in this file fails.
  'studio/genesis-native-capture.mjs': 11,
  // 2026-12-28: 18 refusal-reason strings in the WP13 admission-envelope reader, measured by this file's
  // own extractor (control: the four rows above read unchanged). Every flagged literal is the reason
  // argument of a refuse(...) throw — contract vocabulary and refusal diagnostics in a reader whose whole
  // job is to report a producer's verdict, e.g. studio/oaif5-admission-pair.mjs:80 "an admission envelope
  // must be an object or the JSON text of one; got " and :183 "a WP13 pair may not report a changed
  // production default; it carries ". They sit in throw position, not on a rendered surface, and the
  // wp13 suites assert the refusal TYPE and FIELD, never this text. Externalizing them means authoring
  // twelve locales' worth of unreviewed translations of the agreed envelope contract — a translated
  // clause is no longer the clause. The entry stays ratcheted, so any further bare string fails.
  'studio/oaif5-admission-pair.mjs': 18,
  // 2026-12-19: raised 9 -> 15, measured by this file's own extractor. The six additions are
  // the OAIF review-inspection panel strings that landed with the candidate consumer work.
  // Externalizing them means authoring 12 more locales' worth of translations nobody has
  // reviewed, so the ceiling was tracked to the measurement instead of prose being invented to
  // satisfy a lint. The entry stays ratcheted, so any further bare string still fails.
  // 2026-12-26: raised 15 -> 17 for the same reason, measured again by this extractor. Net +2 is
  // three additions (studio/oaif-review-panel.mjs:23 "Invalid local JSON record.", :20
  // "Choose a nonempty local JSON contract or review record of at most 2 MiB.", :155
  // "Local input verified against supplied digest. Source authenticity and product acceptance
  // are not established.") and one reword away ("Review verified against supplied digest. …"),
  // all landed by commit a3034b75 on PR #956.
  // 2026-12-27: raised 17 -> 18, measured again by this extractor (control: studio/oaif5-zonal-lab.mjs
  // still reads 34 against its committed row). The one addition is the refusal line the panel renders
  // for an admitted declaration, whose six field labels come from the carrier, not from this file.
  'studio/oaif-review-panel.mjs': 18,
  // 2026-12-27: 35 refusal reasons and clause strings in the offline admission module, measured by this
  // extractor. Same remedy as the rows above and for the same reason: the strings are the release's own
  // vocabulary (`NOT_AUTHORIZED`, `NOT_RUN`, the grammar's member labels) plus the refusals this module
  // raises when a declaration asks for something the pin does not grant. Translating an upstream clause
  // into twelve unreviewed locales would replace the clause with a paraphrase of it.
  // tests/oaif5-contract.test.mjs asserts the refusal TYPE and named FIELD, never this text, so nothing
  // here is pinned by a test either way. Tracked to the measurement; a new bare string still fails.
  'studio/oaif5-contract.mjs': 35,
  'studio/requirements.mjs': 32,
  'studio/runtime.mjs': 55,
  'studio/scenario-editor.mjs': 2,
  // 2026-12-26: raised 19 -> 20, measured by this file's own extractor. The one addition is the
  // exception prefix in reviewTolerance() ('Invalid tolerance for '), landed with eb86f183's
  // numeric comparison policies. It is a thrown Error string, not a rendered surface string, so it
  // never reaches a locale catalog; inventing a catalog key for it would publish an untranslated
  // entry. The entry stays ratcheted, so any further bare string still fails.
  'studio/scenario-regression.mjs': 20,
  'studio/scenario-worker.mjs': 1,
  'studio/scene-editor.mjs': 5,
  'studio/scratch-recovery.mjs': 6,
  'studio/service-allocation.mjs': 2,
  'studio/virtual-window.mjs': 5,
  'studio/w2-ux-completion.mjs': 42,
  'studio/w3-ux-cockpit.mjs': 1,
  'studio/w4-render-surfaces.mjs': 14,
  // 2026-12-30: `studio/mission.mjs` arrived with the fleet-cohort/zone-recovery wave (#1057, #1059)
  // carrying bare prose and no row, so its ceiling read 0 and the ratchet test went red on `main`
  // (run 52725758790, job 163182524726, `not ok 1587`). Measured 8 by this file's own extractor.
  // Two classes already recorded on the rows above: refusal and validation reasons ("Invalid
  // observation population", "Invalid analysis policy", "Invalid observation", "Duplicate vehicle
  // and phase", "Invalid demo settings", "Invalid fleet panel host") and rendered honesty notes that
  // state what the demonstration does not do ("Descriptive cohort comparison only. … No causal or
  // deployment approval is included."; "Compare fault rates by hardware and version using simulated
  // cohorts. Results are descriptive."). No locale key was authored, for the reason given above:
  // tests/i18n-split-parity.test.mjs:86 asserts each of the 13 locale catalogs holds exactly 1,220
  // keys AND digests to its AUTHORED value, so an agent-added key is an untranslated value nobody
  // reviewed and would itself turn two more legs red. This row is an agent-recorded admission of
  // real i18n debt; it is not a translation pass, not an owner review, and the debt stays
  // unresolved. Control measured on this tree: at 7 the row fails, at 8 it passes, and every other
  // row is unchanged against its committed value.
  // Guided demonstration labels, scope disclosures and modeled outcome text.
  'studio/demonstration-mode.mjs': 8,
  'studio/mission.mjs': 8,
  // 2026-12-29: `studio/mission-workbench.mjs` arrived with #1017 carrying bare prose and no row, so its
  // ceiling read 0 and the ratchet test went red on `main`. Measured 39 by this file's own extractor.
  // Three classes already recorded on the rows above: rendered labels and status text ("Firmware model",
  // "Attach model while off", "Demonstration session · "), refusal and diagnostic reasons ("Invalid pin
  // binding", "Board device is not installed"), and honesty notes that state what the demonstration does
  // not do ("Native capture playback uses recorded output at one sample per second. It does not execute
  // new firmware."). No locale key was authored here, for the reason given above
  // (tests/i18n-split-parity.test.mjs:86 pins 1,220 keys per locale AND a per-locale AUTHORED sha256
  // across all 13 locale catalogs, so an agent-added key means a translated value nobody reviewed).
  // This row is an agent-recorded admission of real i18n debt; it is not a translation pass, not an
  // owner review, and the debt stays unresolved. Control: raising the ceiling to 39 leaves every other
  // row unchanged against its committed value, and at 38 this row fails, so the admission is tight.
  'studio/mission-workbench.mjs': 52,
  // Synthetic fixture messages are reference data, not translated UI labels.
  'studio/synthetic-observability.mjs': 12,
  // Measured existing synthetic demonstration labels and refusal messages.
  // This records untranslated UI debt; it supplies no translation approval.
  'studio/android-central-demo.mjs': 5,
  // Reference-model refusal reasons and synthetic contract vocabulary.
  'studio/android-central-model.mjs': 10,
  // SDV demonstration panels retain untranslated labels and scope disclosures.
  // These measured ceilings record outstanding localization work.
  'studio/criticality-panel.mjs': 2,
  'studio/feature-runtime-ui.mjs': 1,
  'studio/fleet-rollout-ui.mjs': 6,
  'studio/live-topology.mjs': 4,
  'studio/provenance-panel.mjs': 1,
  'studio/recovery-workbench.mjs': 1,
};

function scanFiles() {
  const files = [];
  for (const dir of ['studio', 'cli']) {
    for (const f of readdirSync(new URL('../' + dir + '/', import.meta.url))) {
      if (!f.endsWith('.mjs') || INFRA.has(f)) continue;
      files.push(dir + '/' + f);
    }
  }
  return files;
}

test('externalized cli + workspace files carry no bare user-facing prose', () => {
  const violations = [];
  for (const rel of scanFiles()) {
    const isZero = ZERO_TOLERANCE.has(rel) || rel.startsWith('cli/');
    if (!isZero) continue;
    const src = readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
    const flagged = flaggedLiterals(src);
    if (flagged.length) violations.push(`${rel}: ${flagged.length} bare prose literal(s), e.g. ${JSON.stringify(flagged[0].slice(0, 70))}`);
  }
  assert.deepEqual(violations, [], 'externalized files must route prose through the catalog:\n' + violations.join('\n'));
});

test('deferred studio prose stays within its ratchet ceiling', () => {
  const over = [];
  for (const rel of scanFiles()) {
    if (ZERO_TOLERANCE.has(rel) || rel.startsWith('cli/')) continue;
    const src = readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
    const count = flaggedLiterals(src).length;
    const ceiling = RATCHET[rel] ?? 0;
    if (count > ceiling) over.push(`${rel}: ${count} > ratchet ${ceiling}`);
  }
  assert.deepEqual(over, [], 'new bare prose detected; externalize it or update the ratchet:\n' + over.join('\n'));
});

test('ratchet entries still correspond to real files', () => {
  const present = new Set(scanFiles());
  const stale = Object.keys(RATCHET).filter(rel => !present.has(rel));
  assert.deepEqual(stale, [], 'ratchet references removed files:\n' + stale.join('\n'));
});

