// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S#879 — benchmark T6/T1 (STU-DOC-002, STU-DATA-002): the standalone browser demonstration
   needs zero external services, and this file is what makes that claim expensive to break.

   It statically derives the first-load module closure of the served workspace document — starting
   at index.html and studio/app.mjs, following every edge a browser would follow — and refuses any
   origin-shaped reference that is not on the justified allowlist below. Nothing is fetched and no
   server is started: the walk is text analysis, so it runs headless with no network.

   Discovery rules (deliberately the shapes tools/first-load-census.mjs documents, so both halves of
   the evidence agree about what "loaded by the demo" means):
   - HTML: <script src>, <link href> (stylesheet and modulepreload), <img/source/iframe/audio/video/
     object/embed/use href>, plus the specifiers inside inline <script> bodies.
   - ES modules: static `import … from '…'`, side-effect `import '…'`, `export … from '…'`, literal
     `import('…')`, `new URL(<literal>, import.meta.url)`,
     `new URL(<identifier>, import.meta.url)` where the identifier is a string constant in the same
     file (that is how studio/app.mjs names the bundled graphics engine), and literal
     `new Worker('…')`.
   - CSS: `@import` and `url()`.
   - The one computed fetch family the literal walk cannot see — the locale modules built from the
     table in studio/i18n-locales.mjs — is read out of that table rather than restated here, the way
     tests/desktop-static-allowlist.test.mjs does it.

   Limits of this gate, stated because it must not be read as more than it is:
   - It reads the source tree; it does not execute the demo. The runtime census
     (tools/first-load-census.mjs over a running server) and the physical "unplug the network"
     walk-through are separate acts and are recorded as NOT_RUN in docs/standalone-demo.md.
   - It cannot see an origin assembled at run time from fragments (`'https:' + host`), and it does
     not claim to. The CSP assertion is the enforcement that makes such a request fail closed.
   - Absolute strings that are XML namespaces, JSON-Schema identifiers, attribution text or form
     placeholder copy are not service dependencies. Each is listed individually with a reason and
     the files that carry it, so a reviewer can reject one, and an entry that stops matching real
     content is itself a failure.
*/
import assert from 'node:assert/strict';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, relative, resolve} from 'node:path';
import {after, test} from 'node:test';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const at = path => join(repo, path);
const posix = path => path.split('\\').join('/');
const scratchDirs = [];
after(() => { for (const dir of scratchDirs) rmSync(dir, {recursive: true, force: true}); });

/* ---------------------------------------------------------------- closure walk */

const STATIC_EDGE = /(?:\bfrom\s*['"]([^'"\n]+)['"]|\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)|^\s*import\s*['"]([^'"\n]+)['"]|\bexport\s*(?:\*|\{[^{}]*\}\s*from\s*)['"]([^'"\n]+)['"])/gm;
const URL_EDGE = /new\s+URL\s*\(\s*(?:['"]([^'"\n]+)['"]|([A-Za-z_$][\w$]*))\s*,\s*import\.meta\.url\s*\)/g;
const WORKER_EDGE = /new\s+(?:Worker|SharedWorker)\s*\(\s*['"]([^'"\n]+)['"]/g;
const STRING_CONSTANT = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*['"]([^'"\n]+)['"]/g;
const HTML_TAG = /<(?:script|link|img|source|iframe|audio|video|object|embed|use)\b[^>]*>/gi;
const HTML_ATTR = /\b(?:src|href|xlink:href)\s*=\s*["']([^"']+)["']/gi;
const CSS_REF = /url\(\s*['"]?([^'")\s]+)['"]?\s*\)|@import\s+['"]([^'"\n]+)['"]/g;
const LOCALE_TABLE = /['"]([A-Za-z-]+)['"]\s*:\s*['"](\.\/[^'"]+\.mjs)['"]/g;
const OFF_ORIGIN = /^(?:https?|ws|wss|ftp):\/\//i;

function moduleSpecifiers(source) {
  const constants = new Map([...source.matchAll(STRING_CONSTANT)].map(m => [m[1], m[2]]));
  const found = [];
  for (const m of source.matchAll(STATIC_EDGE)) found.push(m[1] || m[2] || m[3] || m[4]);
  for (const m of source.matchAll(URL_EDGE)) found.push(m[1] ?? constants.get(m[2]));
  for (const m of source.matchAll(WORKER_EDGE)) found.push(m[1]);
  return found.filter(spec => typeof spec === 'string' && spec.length > 0 && !spec.includes('\n'));
}

function documentReferences(source) {
  const found = [];
  for (const tag of source.matchAll(HTML_TAG)) for (const attr of tag[0].matchAll(HTML_ATTR)) found.push(attr[1]);
  for (const inline of source.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) found.push(...moduleSpecifiers(inline[1]));
  return found;
}

/* One function, so the assertion and its control read the same path: a guard that exists only in a
   test body cannot be shown to have teeth. `declared` is every href the document attaches a
   modulepreload relation to, parsed from any element and in any attribute order, and `unseen` is the
   part of it that the reference extractor above cannot see. */
function preloadCoverage(source) {
  const refs = documentReferences(source).filter(ref => !ref.startsWith('#'));
  const declared = [];
  for (const tag of source.matchAll(/<[a-zA-Z][a-zA-Z0-9-]*([^>]*)>/g)) {
    const attrs = tag[1];
    const rel = (/\brel\s*=\s*["']([^"']*)["']/.exec(attrs) || [])[1] || '';
    if (!rel.split(/\s+/).includes('modulepreload')) continue;
    const href = (/\bhref\s*=\s*["']([^"']+)["']/.exec(attrs) || [])[1];
    if (href) declared.push(href);
  }
  return {refs, declared, unseen: declared.filter(href => !refs.includes(href))};
}

/* The locale modules a language switch really fetches, read from the loader's own closed table. */
function localeFamily(root) {
  const file = join(root, 'studio/i18n-locales.mjs');
  if (!existsSync(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(LOCALE_TABLE)].map(m => posix(join('studio', m[2].slice(2))));
}

/* Resolve the first-load closure over `root`, which is either this checkout or a scratch copy of
   it. Paths are returned root-relative and POSIX-normalised. Unfollowable specifiers (bare
   package names, targets that do not exist) are reported rather than passed over in silence. */
function deriveClosure(root) {
  const base = resolve(root);
  const relPath = absolute => posix(relative(base, absolute));
  const seen = new Set();
  const unfollowed = [];
  const queue = ['index.html'];
  const pushModule = (fromPath, spec) => {
    if (OFF_ORIGIN.test(spec) || spec.startsWith('//') || spec.startsWith('#') || /^(?:data|blob):/i.test(spec)) return;
    const clean = spec.replace(/[?#].*$/, '');
    if (!clean) return;
    const target = clean.startsWith('/') ? clean.slice(1) : posix(join(dirname(fromPath), clean));
    queue.push(target);
  };
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    const absolute = join(base, path);
    if (!existsSync(absolute)) { if (!path.startsWith('node_modules/')) unfollowed.push(path); continue; }
    seen.add(path);
    const source = readFileSync(absolute, 'utf8');
    if (path.endsWith('.html')) for (const ref of documentReferences(source)) pushModule(path, ref);
    else if (path.endsWith('.css')) for (const m of source.matchAll(CSS_REF)) pushModule(path, m[1] || m[2]);
    else if (path.endsWith('.mjs') || path.endsWith('.js')) {
      for (const spec of moduleSpecifiers(source)) {
        if (OFF_ORIGIN.test(spec) || spec.startsWith('//')) continue;
        if (!spec.startsWith('.') && !spec.startsWith('/')) { unfollowed.push(path + ' -> ' + spec); continue; }
        pushModule(path, spec);
      }
    }
  }
  for (const locale of localeFamily(base)) {
    if (seen.has(locale) || !existsSync(join(base, locale))) continue;
    queue.push(locale);
    for (const spec of moduleSpecifiers(readFileSync(join(base, locale), 'utf8'))) {
      if (spec.startsWith('.') && !OFF_ORIGIN.test(spec)) pushModule(locale, spec);
    }
  }
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    const absolute = join(base, path);
    if (!existsSync(absolute)) continue;
    seen.add(path);
    for (const spec of moduleSpecifiers(readFileSync(absolute, 'utf8'))) {
      if (spec.startsWith('.') && !OFF_ORIGIN.test(spec)) pushModule(path, spec);
    }
  }
  const files = [...seen].sort();
  let bytes = 0;
  for (const path of files) bytes += readFileSync(join(base, path)).length;
  return {files, bytes, unfollowed, relPath};
}

/* ---------------------------------------------------------------- origin scan */

const ORIGIN_TOKEN = /(?:https?|ws|wss|ftp):\/\/[^\s'"`)>\]}]+|(?<![:\w])\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}(?=$|[\s'"(/)])/g;
const NETWORK_CALL = /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|importScripts)\s*\(|navigator\s*\.\s*sendBeacon|serviceWorker\s*\.\s*register/g;
const ANALYTICS_SHAPE = /\b(?:sendBeacon|gtag|dataLayer|GoogleAnalyticsObject|_paq|posthog|matomo|mixpanel|googletagmanager|google-analytics|doubleclick|hotjar|segment\.io)\b/i;
const COMMENT_LINE = /^\s*(?:\/\/|\/?\*)/;

function scanOrigins(root, files) {
  const tokens = [];
  const callSites = [];
  for (const path of files) {
    const lines = readFileSync(join(root, path), 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const m of line.matchAll(ORIGIN_TOKEN)) tokens.push({value: m[0].replace(/[.,;:]+$/, '').replace(/\\$/, ''), path, line: index + 1, comment: COMMENT_LINE.test(line)});
      for (const m of line.matchAll(NETWORK_CALL)) callSites.push({kind: m[0].trim(), path, line: index + 1, text: line.trim(), comment: COMMENT_LINE.test(line)});
      if (ANALYTICS_SHAPE.test(line)) callSites.push({kind: 'analytics-shape', path, line: index + 1, text: line.trim(), comment: COMMENT_LINE.test(line)});
    });
  }
  return {tokens, callSites};
}

/* ------------------------------------------------------------------ allowlist */

/* Closed set, measured at HEAD 4dc5a9e6 by this very walk: 11 distinct origin-shaped tokens, none
   of which is a request target. Adding a real external service means adding an entry and arguing it
   here; deleting an entry that no longer matches content is required, not optional. */
const ALLOWLIST = Object.freeze([
  {origin: 'http://www.w3.org/2000/svg', kind: 'identifier', files: ['lab/instruments.mjs', 'studio/app.mjs', 'studio/icons.mjs', 'studio/runtime.mjs', 'studio/w2-ux-completion.mjs'], reason: 'XML namespace declared on inline <svg> markup. A namespace is a match string, never dereferenced; connect-src \'self\' would refuse it anyway.'},
  {origin: 'http://autosar.org/schema/r4.0', kind: 'identifier', files: ['lab/dbc-profile.mjs'], reason: 'AUTOSAR ARXML namespace recognised when the operator imports an ARXML file. Import is file-driven; nothing is fetched.'},
  {origin: 'http://www.omg.org/spec/ReqIF/20110401/reqif.xsd', kind: 'identifier', files: ['requirements/reqif.mjs'], reason: 'ReqIF XML namespace constant used to match an imported ReqIF document.'},
  {origin: 'https://json-schema.org/draft/2020-12/schema', kind: 'identifier', files: ['studio/oaif5-authority.mjs'], reason: '$schema declaration string inside authored schema-shaped records. No schema resolver exists in the closure; the string is data.'},
  {origin: 'https://zarc-labs.github.io/OAIF/schemas/4/', kind: 'identifier', files: ['studio/oaif5-authority.mjs'], reason: 'OAIF $id namespace family. The tree states its own limit at studio/oaif5-authority.mjs:21 — "An $id is a namespace, never a path in this tree, and nothing here resolves one."'},
  {origin: 'https://zarc-labs.github.io/OAIF/schemas/4/interface.schema.json', kind: 'identifier', files: ['studio/oaif5-authority.mjs'], reason: '$id of an OAIF interface schema whose bytes are carried in this repository, not retrieved.'},
  {origin: 'https://zarc-labs.github.io/OAIF/schemas/4/value.schema.json', kind: 'identifier', files: ['studio/oaif5-authority.mjs'], reason: '$id of an OAIF value schema whose bytes are carried in this repository, not retrieved.'},
  {origin: 'https://polyhaven.com/a/studio_small_03', kind: 'attribution', files: ['lab/renderer.mjs'], reason: 'Provenance attribution of the bundled local HDR declared at lab/renderer.mjs:21-31 (file studio_small_03_1k.hdr with recorded bytes and sha256). Served from the checkout; the URL is credit text.'},
  {origin: 'https://polyhaven.com/license', kind: 'attribution', files: ['lab/renderer.mjs'], reason: 'Licence attribution for that same bundled HDR (CC0-1.0). No licence document is fetched at run time.'},
  {origin: 'https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/', kind: 'citation', files: ['lab/twin-imports.mjs'], reason: 'Comment-only documentation citation beside the KiCad format reader.'},
  {origin: 'https://approved-host.example', kind: 'placeholder', files: ['index.html'], reason: 'Placeholder copy in the operator-approved collaboration origin field. Never a request target: studio/collaboration-launch.mjs only builds an <a> navigation after the operator types an https origin, and the launcher refuses anything but https.'},
]);
const ALLOWED = new Map(ALLOWLIST.map(entry => [entry.origin, entry]));

/* ---------------------------------------------------------------------- tests */

const closure = deriveClosure(repo);
const scan = scanOrigins(repo, closure.files);
const untouched = new Map(['index.html', 'studio/app.mjs', 'studio/i18n-locales.mjs', 'lab/renderer.mjs'].map(path => [path, readFileSync(at(path), 'utf8')]));

test('the standalone first-load closure is measured, not assumed', () => {
  assert.ok(closure.files.includes('index.html'), 'the served document is the walk root');
  assert.ok(closure.files.includes('studio/app.mjs'), 'the documented application entry is reachable from it');
  // Measured 136 files / >4 MB at the pinned base. The floor is deliberately below the measurement
  // so a truthful slimming cannot quietly turn the gate vacuous while a real shrink still trips it.
  assert.ok(closure.files.length >= 100, 'closure must stay substantial; measured ' + closure.files.length);
  assert.ok(closure.bytes > 1_000_000, 'the walk must read the modules it claims; bytes measured ' + closure.bytes);
  const layers = new Set(closure.files.map(path => path.includes('/') ? path.split('/')[0] : path));
  for (const layer of ['studio', 'lab', 'core', 'requirements', 'diagnostics', 'ui']) {
    assert.ok(layers.has(layer), 'closure must reach the documented layer ' + layer);
  }
  assert.ok(!closure.files.some(path => path.startsWith('services/')), 'no services/ module may sit in the browser closure');
});

test('the origin scan is non-empty, so a clean result means something', () => {
  assert.ok(scan.tokens.length > 0, 'the scan found no origin-shaped token at all — the walk or the pattern is broken');
  const layers = new Set(scan.tokens.map(token => token.path.split('/')[0]));
  assert.ok(layers.size >= 3, 'origin tokens must be seen across independent layers; got ' + [...layers].join(', '));
});

test('every absolute origin in the standalone closure is on the justified allowlist', () => {
  const offenders = [...new Set(scan.tokens.map(token => token.value))].filter(value => !ALLOWED.has(value)).sort();
  assert.deepEqual(offenders, [], 'unjustified external origin in the standalone closure: ' + offenders.join(', '));
});

test('every allowlist entry still matches real closure content (no stale allowance)', () => {
  const present = new Map();
  for (const token of scan.tokens) {
    if (!present.has(token.value)) present.set(token.value, new Set());
    present.get(token.value).add(token.path);
  }
  const problems = [];
  for (const entry of ALLOWLIST) {
    const where = present.get(entry.origin);
    if (!where) { problems.push(entry.origin + ' is no longer present anywhere in the closure'); continue; }
    if (!entry.files.some(file => where.has(file))) problems.push(entry.origin + ' no longer appears in the listed files (' + entry.files.join(', ') + '); actual: ' + [...where].join(', '));
    for (const file of entry.files) if (!closure.files.includes(file)) problems.push(entry.origin + ' cites ' + file + ' which is outside the closure');
  }
  assert.deepEqual(problems, [], 'allowlist evidence drifted: ' + problems.join(' | '));
});

test('no network call site in the standalone closure targets an absolute or protocol-relative origin', () => {
  const code = scan.callSites.filter(site => !site.comment);
  assert.ok(code.length > 0, 'the call-site detector must see the same-origin reads the app really performs');
  const remote = code.filter(site => /['"`]\s*(?:https?|ws|wss|ftp):\/\//i.test(site.text) || /['"`]\s*\/\/[A-Za-z0-9]/.test(site.text)
    || (site.kind === 'analytics-shape' && /sendBeacon|gtag|_paq|posthog|matomo|mixpanel|googletagmanager|google-analytics|doubleclick|hotjar|segment\.io/i.test(site.text)));
  assert.deepEqual(remote.map(site => site.path + ':' + site.line + ' ' + site.kind), [], 'off-origin or beacon-shaped call site: '
    + remote.map(site => site.path + ':' + site.line).join(', '));
});

test('the served document declares no remote subresource and pins every connection to itself', () => {
  const html = readFileSync(at('index.html'), 'utf8');
  /* Was the literal `refs.length > 100`, which read as "the extractor saw the preload surface" but
     pinned how many links index.html carried when this suite was cut. 61aa351f deliberately moved
     off-screen panel payloads out of the parse-time set (101 links -> 93), so the constant went red
     on a correct product change. Coverage of the document's own declarations is what the closure
     measurement depends on, so it is asserted directly: it holds at any preload count, refuses a
     vacuous empty surface, and fails if the extractor degrades -- none of which the constant did. */  const {refs, declared, unseen} = preloadCoverage(html);
  assert.ok(declared.length > 0, 'the served document must declare an eager preload surface for the closure to measure');
  assert.deepEqual(unseen, [], 'the document reference extractor misses ' + unseen.length + ' of ' + declared.length
    + ' declared preloads; got ' + refs.length + ' references: ' + unseen.join(', '));
  const remote = refs.filter(ref => OFF_ORIGIN.test(ref) || ref.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(ref));
  assert.deepEqual(remote, [], 'remote subresource in index.html: ' + remote.join(', '));
  const csp = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i) || [])[1];
  assert.ok(csp, 'the served document must carry its own Content-Security-Policy');
  for (const directive of ['default-src \'self\'', 'script-src \'self\'', 'style-src \'self\'', 'connect-src \'self\'', 'img-src \'self\' blob: data:', 'object-src \'none\'', 'base-uri \'none\'', 'form-action \'none\'']) {
    assert.ok(csp.includes(directive), 'CSP must pin ' + directive + ' for the standalone demo; got: ' + csp);
  }
});

test('the bundled graphics engine is a local dependency path, never a CDN URL', () => {
  const app = readFileSync(at('studio/app.mjs'), 'utf8');
  const engine = (app.match(/graphicsEnginePath\s*=\s*['"]([^'"]+)['"]/) || [])[1];
  assert.ok(engine, 'studio/app.mjs must name the 3D engine through its local constant');
  assert.ok(!OFF_ORIGIN.test(engine), 'the engine must not be a URL; got ' + engine);
  assert.ok(engine.includes('node_modules/babylonjs/'), 'the engine must be the locally installed admitted dependency; got ' + engine);
});

/* ------------------------------------------------------- positive controls */

/* A scan that passes because it looked at nothing is worthless. Each control injects a forbidden
   origin into a scratch COPY under the system temp directory — the checkout is never written — and
   requires the functions above to flag it. The last test proves the copy was a copy of the real
   files and that this checkout is byte-identical afterwards. */
function scratchCopy() {
  const root = mkdtempSync(join(tmpdir(), 'studio-standalone-origin-'));
  scratchDirs.push(root);
  mkdirSync(join(root, 'studio'), {recursive: true});
  mkdirSync(join(root, 'lab'), {recursive: true});
  mkdirSync(join(root, 'requirements'), {recursive: true});
  copyFileSync(at('index.html'), join(root, 'index.html'));
  copyFileSync(at('studio/app.mjs'), join(root, 'studio/app.mjs'));
  copyFileSync(at('studio/i18n-locales.mjs'), join(root, 'studio/i18n-locales.mjs'));
  copyFileSync(at('lab/renderer.mjs'), join(root, 'lab/renderer.mjs'));
  return root;
}
const allowedValues = tokens => [...new Set(tokens.map(token => token.value))].filter(value => !ALLOWED.has(value)).sort();

test('control: an injected absolute fetch target turns the scan red', () => {
  const root = scratchCopy();
  const target = join(root, 'studio/app.mjs');
  writeFileSync(target, readFileSync(target, 'utf8') + '\nawait fetch(\'https://telemetry.invalid.example/collect\',{method:\'POST\'});\n', 'utf8');
  const local = deriveClosure(root);
  assert.ok(local.files.includes('studio/app.mjs'), 'the control copy must be inside the walked closure');
  const found = scanOrigins(root, local.files);
  assert.ok(found.tokens.some(token => token.value === 'https://telemetry.invalid.example/collect'), 'the origin pattern must see the injected fetch target');
  assert.ok(allowedValues(found.tokens).includes('https://telemetry.invalid.example/collect'), 'the allowlist must refuse the injected origin');
});

test('control: an injected protocol-relative preload and remote script src turn the scan red', () => {
  const root = scratchCopy();
  const target = join(root, 'index.html');
  writeFileSync(target, readFileSync(target, 'utf8').replace('</head>',
    '<link rel="modulepreload" href="//cdn.invalid.example/eager.mjs"><script src="https://cdn.invalid.example/analytics.js"></script></head>'), 'utf8');
  const found = scanOrigins(root, deriveClosure(root).files);
  const values = new Set(found.tokens.map(token => token.value));
  // The protocol-relative pattern captures the authority it can see (`//cdn.invalid.example`),
  // which is enough to refuse it; the point of the control is that the reference is caught at all.
  assert.ok(values.has('//cdn.invalid.example'), 'a protocol-relative preload must be caught; got ' + [...values].join(', '));
  assert.ok(values.has('https://cdn.invalid.example/analytics.js'), 'a remote script src must be caught');
  assert.ok(allowedValues(found.tokens).includes('//cdn.invalid.example'), 'the allowlist must refuse the injected protocol-relative host');
  const refs = documentReferences(readFileSync(target, 'utf8'));
  assert.ok(refs.filter(ref => OFF_ORIGIN.test(ref) || ref.startsWith('//')).length === 2, 'the document subresource check must see both injected tags');
});

test('control: a preload the extractor cannot see turns the coverage guard red', () => {
  const root = scratchCopy();
  const target = join(root, 'index.html');
  const clean = preloadCoverage(readFileSync(at('index.html'), 'utf8'));
  /* Two injections, because the guard has two ways to lie. A declaration on an element outside
     HTML_TAG is invisible to documentReferences, so a guard that only counted links would call the
     document smaller rather than call it blind. A declaration written href-first is the mirror case:
     counted by the extractor, missed by an order-dependent reader, which would under-report the
     eager surface it is supposed to prove was measured. */
  writeFileSync(target, readFileSync(target, 'utf8').replace('</head>',
    '<div rel="modulepreload" href="lab/blindspot.mjs"></div>'
    + '<link href="lab/reversed.mjs" rel="modulepreload"></head>'), 'utf8');
  const mutated = preloadCoverage(readFileSync(target, 'utf8'));
  assert.equal(mutated.declared.length, clean.declared.length + 2, 'both injected declarations must be counted');
  assert.deepEqual(mutated.unseen, ['lab/blindspot.mjs'], 'a preload outside the swept elements must be reported as unseen; got ' + mutated.unseen.join(', '));
  assert.ok(mutated.declared.includes('lab/reversed.mjs'), 'attribute order must not hide a declaration from the guard');
  assert.ok(!mutated.unseen.includes('lab/reversed.mjs'), 'an href-first declaration the extractor does see must not be reported');
  assert.deepEqual(clean.unseen, [], 'the real document must stay clean under the same computation');
});

test('control: an injected analytics beacon turns the call-site scan red', () => {
  const root = scratchCopy();
  const target = join(root, 'studio/app.mjs');
  writeFileSync(target, readFileSync(target, 'utf8') + '\nfunction report(){navigator.sendBeacon(\'/hit\',data)}\n', 'utf8');
  const found = scanOrigins(root, deriveClosure(root).files);
  assert.ok(found.callSites.some(site => site.kind === 'analytics-shape' && site.path === 'studio/app.mjs' && !site.comment),
    'the analytics detector must see an injected sendBeacon');
  const clean = scan.callSites.filter(site => site.kind === 'analytics-shape' && !site.comment);
  assert.deepEqual(clean.map(site => site.path), [], 'the real closure must carry no beacon-shaped call site: ' + clean.map(site => site.path + ':' + site.line).join(', '));
});

test('control: the walker follows a module edge it has never seen before', () => {
  const root = scratchCopy();
  writeFileSync(join(root, 'lab/injected.mjs'), '// SPDX-License-Identifier: Apache-2.0\nimport \'../studio/app.mjs\';\nconst asset=new URL(\'https://asset.invalid.example/model.wasm\',import.meta.url);\nexport const href=asset.href;\n', 'utf8');
  const target = join(root, 'index.html');
  writeFileSync(target, readFileSync(target, 'utf8').replace('</head>', '<link rel="modulepreload" href="lab/injected.mjs"></head>'), 'utf8');
  const local = deriveClosure(root);
  assert.ok(local.files.includes('lab/injected.mjs'), 'a newly declared eager preload must enter the closure');
  assert.ok(local.files.includes('studio/app.mjs'), 'the module edge from that new entry must be followed');
  const found = scanOrigins(root, local.files);
  assert.ok(allowedValues(found.tokens).includes('https://asset.invalid.example/model.wasm'), 'new URL() with an absolute literal must be caught');
});

test('the controls ran on copies: this checkout is unchanged', () => {
  const now = new Map([...untouched].map(([path, text]) => [path, readFileSync(at(path), 'utf8')]));
  assert.deepEqual([...now].filter(([path, text]) => untouched.get(path) !== text).map(([path]) => path), [],
    'a control wrote into the checkout instead of the scratch copy');
  assert.ok(scratchDirs.length >= 4, 'the controls must actually have created scratch copies');
  assert.ok(scratchDirs.every(dir => !posix(resolve(dir)).startsWith(posix(resolve(repo)))), 'every scratch root sits outside the checkout');
});
