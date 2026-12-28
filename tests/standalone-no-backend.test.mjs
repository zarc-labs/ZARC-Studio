// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S#879 (benchmark T6, STU-DOC-002; mandate §6 WP10) — the documented standalone browser
   demonstration runs against no backend and needs no Node-only runtime.

   What this gate establishes from the tree, and what it does not:

   ESTABLISHED HERE
   1. The first-load module closure of index.html + studio/app.mjs contains no Node-only import and
      no Node-only global: the same modules that run in a browser are loadable without a Node
      runtime feature, which is the §6 WP10 rule ("Node-only operations stay out of core/") checked
      where it can be checked cheaply.
   2. Every host-facing call site in the first-party closure is same-origin and operator-gated: it
      refuses to issue a request until an operator has supplied a local token, so a checkout with no
      backend cannot even reach the network on those paths. Vendor carriers are partitioned out of that
      inventory and refused by digest plus the served Content-Security-Policy instead — see below.
   3. The documented Python-free invocation exists and is the one docs/standalone-demo.md names:
      `node tools/serve.mjs`, loopback-only, static files only, no /api route.

   NOT ESTABLISHED HERE (honest limits)
   - Nothing is executed: no server is started, no browser is loaded, the network is not actually
     disconnected. The physical walk-through required by V-STU-DOC-002 acceptance ("disconnect
     network after approved local setup and perform demo") is an owner act and is recorded NOT_RUN
     in docs/standalone-demo.md.
   - A dynamically assembled origin is out of reach for static analysis; the CSP assertion in
     tests/standalone-external-origins.test.mjs is what makes such a request fail closed.

   The closure walker is repeated here on purpose rather than shared: this file is the backend/Node
   claim, the sibling file is the origin claim, and neither should inherit the other's assumptions.
   Both use the same discovery rules, which are documented in tests/standalone-external-origins.test.mjs.

   Vendor carriers (added when the walk began to reach the installed 3D engine):
   studio/app.mjs:2111 names `graphicsEnginePath='../node_modules/babylonjs/babylon.js'`, so wherever
   `npm ci` has run the closure contains that bundle. It is not excluded from the walk — a walk that
   skips node_modules cannot see a dependency that starts phoning home — and it is not folded into the
   pinned host-call inventory below, whose allowed set is ZARC-authored modules with operator-gated
   loopback calls. The closure is partitioned instead: every first-party rule here stays absolute, and
   the carrier is admitted only by pinned identity recomputed at run time (path, package and version
   re-read from package.json, byte length and SHA-256 of the bytes this test reads) and refused its
   external reach by derivation from the served document's own Content-Security-Policy. Absent carrier
   reports ABSENT_NOT_RUN; a carrier whose bytes differ from the pin, or whose origins the policy would
   permit, turns this suite red. Same design in tests/standalone-external-origins.test.mjs §vendor carriers.
*/
import assert from 'node:assert/strict';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname, join, normalize, relative, resolve} from 'node:path';
import {after, test} from 'node:test';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const at = path => join(repo, path);
const posix = path => path.split('\\').join('/');
const scratchDirs = [];
after(() => { for (const dir of scratchDirs) rmSync(dir, {recursive: true, force: true}); });

const STATIC_EDGE = /(?:\bfrom\s*['"]([^'"\n]+)['"]|\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)|^\s*import\s*['"]([^'"\n]+)['"]|\bexport\s*(?:\*|\{[^{}]*\}\s*from\s*)['"]([^'"\n]+)['"])/gm;
const URL_EDGE = /new\s+URL\s*\(\s*(?:['"]([^'"\n]+)['"]|([A-Za-z_$][\w$]*))\s*,\s*import\.meta\.url\s*\)/g;
const WORKER_EDGE = /new\s+(?:Worker|SharedWorker)\s*\(\s*['"]([^'"\n]+)['"]/g;
const STRING_CONSTANT = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*['"]([^'"\n]+)['"]/g;
const HTML_TAG = /<(?:script|link|img|source|iframe|audio|video|object|embed|use)\b[^>]*>/gi;
const HTML_ATTR = /\b(?:src|href|xlink:href)\s*=\s*["']([^"']+)["']/gi;
const LOCALE_TABLE = /['"]([A-Za-z-]+)['"]\s*:\s*['"](\.\/[^'"]+\.mjs)['"]/g;
const OFF_ORIGIN = /^(?:https?|ws|wss|ftp):\/\//i;
const NODE_SPECIFIER = /^node:/;
const BARE_BUILTIN = /^(?:fs|path|url|http|https|net|child_process|crypto|os|zlib|dgram|util|stream|worker_threads|module|assert)\/?$/;

function specifiers(source) {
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
  for (const inline of source.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) found.push(...specifiers(inline[1]));
  return found;
}
function deriveClosure(root) {
  const base = resolve(root);
  const rel = absolute => posix(relative(base, absolute));
  const seen = new Set();
  const queue = ['index.html'];
  const follow = (fromPath, spec) => {
    if (OFF_ORIGIN.test(spec) || spec.startsWith('//') || spec.startsWith('#') || /^(?:data|blob):/i.test(spec)) return;
    const clean = spec.replace(/[?#].*$/, '');
    if (!clean) return;
    queue.push(clean.startsWith('/') ? clean.slice(1) : rel(join(base, dirname(fromPath), clean)));
  };
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    const absolute = join(base, path);
    if (!existsSync(absolute)) continue;
    seen.add(path);
    const source = readFileSync(absolute, 'utf8');
    if (path.endsWith('.html')) for (const ref of documentReferences(source)) follow(path, ref);
    else if (path.endsWith('.css')) for (const m of source.matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)|@import\s+['"]([^'"\n]+)['"]/g)) follow(path, m[1] || m[2]);
    else if (path.endsWith('.mjs') || path.endsWith('.js')) for (const spec of specifiers(source)) follow(path, spec);
  }
  const localeFile = join(base, 'studio/i18n-locales.mjs');
  if (existsSync(localeFile)) {
    for (const m of readFileSync(localeFile, 'utf8').matchAll(LOCALE_TABLE)) {
      const path = posix(join('studio', m[2].slice(2)));
      if (seen.has(path) || !existsSync(join(base, path))) continue;
      seen.add(path);
      for (const spec of specifiers(readFileSync(join(base, path), 'utf8'))) if (spec.startsWith('.')) queue.push(rel(join(base, dirname(path), spec)));
    }
  }
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    const absolute = join(base, path);
    if (!existsSync(absolute)) continue;
    seen.add(path);
    for (const spec of specifiers(readFileSync(absolute, 'utf8'))) if (spec.startsWith('.')) queue.push(rel(join(base, dirname(path), spec)));
  }
  return [...seen].sort();
}

const closure = deriveClosure(repo);
const sources = new Map(closure.map(path => [path, readFileSync(at(path), 'utf8')]));

/* ----------------------------------------------------------- vendor carriers */

/* The same partition as tests/standalone-external-origins.test.mjs, written out again rather than
   imported: docs/architecture-boundaries.md records both suites as importing nothing, and the two
   claims are meant to fail independently. The pin is the identity of what npm installs, measured on
   2026-12-28 from babylonjs-7.54.3.tgz as package-lock.json resolves it (sha512 integrity DFkTQhOavmr
   9sgnXnzHlxknUH6qhHqnDnWhjGnD87w9oqTP6Z/gOlC5anpReDgdi0CPFmXaKqhqQ1cA9GXJlug==): 6,794,120 bytes,
   sha256 420088fc4c31c22591703ce207c7736f15419faa556b0678d28f71dbf7ea523a, 2 minified lines, 7 network
   call shapes and 29 distinct origin tokens. Its minified bytes make line-level attribution of a
   request target meaningless, which is exactly why the host-call inventory stays a first-party claim
   and the carrier is refused at the origin level, where a denial binds. */
const VENDOR_PREFIX = 'node_modules/';
const isVendor = path => path.startsWith(VENDOR_PREFIX);
/* A quoted absolute or protocol-relative URL: the shape of a request target inside minified bytes,
   where the line it sits on says nothing. Mirrors the ORIGIN_TOKEN shape in the sibling suite so both
   legs refuse the same strings. */
const CARRIER_TARGET = /['"`]\s*((?:https?|ws|wss|ftp):\/\/[^\s'"`)\]>}]+|\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}(?=$|[\s'"(/)]))/gi;
const CARRIER_PINS = Object.freeze([Object.freeze({
  path: 'node_modules/babylonjs/babylon.js', package: 'babylonjs', version: '7.54.3',
  bytes: 6794120, sha256: '420088fc4c31c22591703ce207c7736f15419faa556b0678d28f71dbf7ea523a',
})]);

function parseCsp(source) {
  const directives = new Map();
  for (const tag of source.matchAll(/<meta\b([^>]*)>/gi)) {
    if (!/\bhttp-equiv\s*=\s*["']?content-security-policy["']?/i.test(tag[1])) continue;
    // Quote-aware: a CSP is full of apostrophes, so a ["']…["'] capture truncates at the first one.
    const content = (/\bcontent\s*=\s*"([^"]*)"/i.exec(tag[1]) || /\bcontent\s*=\s*'([^']*)'/i.exec(tag[1]) || [])[1];
    if (content === undefined) continue;
    for (const part of content.split(';')) {
      const [name, ...values] = part.trim().split(/\s+/);
      if (name) directives.set(name.toLowerCase(), values);
    }
  }
  return directives;
}

/* A source expression opens a door only if it is a wildcard, a network scheme source, or a host
   (optionally path-prefixed) expression. A quoted keyword — 'self' above all — never names an external
   origin, which is what makes the served document's own policy the thing refusing the carrier. */
function cspSourceOpens(expression, url) {
  const source = String(expression || '').trim();
  if (!source || source.startsWith('\'') || /^(?:blob|data|about|filesystem):/i.test(source)) return false;
  if (source === '*') return true;
  const target = /^\/\//.test(url) ? 'https:' + url : url;
  const scheme = (target.match(/^([a-z][a-z0-9+.-]*):\/\//i) || [])[1];
  if (!scheme || !/^(?:https?|wss?)$/i.test(scheme)) return false;
  if (/^[a-z][a-z0-9+.-]*:$/i.test(source)) return source.toLowerCase() === scheme.toLowerCase() + ':';
  const sourceScheme = (source.match(/^([a-z][a-z0-9+.-]*):\/\//i) || [])[1];
  if (sourceScheme && sourceScheme.toLowerCase() !== scheme.toLowerCase()) return false;
  const rest = target.slice(scheme.length + 3);
  const host = /^[^/?#]*/.exec(rest)[0];
  const path = rest.slice(host.length) || '/';
  const [hostPattern = '', ...pathParts] = source.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\//i, '').split('/');
  if (!hostPattern) return false;
  const suffix = hostPattern.startsWith('*.') ? hostPattern.slice(1).toLowerCase() : null;
  if (!(hostPattern === '*' || hostPattern.toLowerCase() === host.toLowerCase() || (suffix !== null && host.toLowerCase().endsWith(suffix)))) return false;
  const tail = '/' + pathParts.join('/');
  return tail === '/' || path.startsWith(tail);
}

function cspPermits(directives, url) {
  const fallback = directives.get('default-src') || [];
  const open = [];
  for (const directive of ['connect-src', 'script-src', 'img-src']) {
    for (const source of directives.get(directive) || fallback) if (cspSourceOpens(source, url)) open.push(directive + ' ' + source);
  }
  return open;
}

/* The engine path the served page really loads, re-read from the module that loads it. */
function declaredEnginePath(root) {
  const file = join(root, 'studio/app.mjs');
  if (!existsSync(file)) return null;
  const literal = (readFileSync(file, 'utf8').match(/graphicsEnginePath\s*=\s*['"]([^'"]+)['"]/) || [])[1];
  return literal ? posix(normalize(join('studio', literal))) : null;
}

/* Admit by identity, refuse by derivation. `identity` is the pin failing (unpinned bundle, version
   drift against package.json, bytes that differ from the digest, a leg that never ran); `reach` is the
   document's policy failing (an absolute request target the CSP would permit). Both are red. */
function auditVendorCarriers(root, vendorFiles, {pins = CARRIER_PINS, enginePath = null} = {}) {
  const identity = [];
  const reach = [];
  const carriers = [];
  const document = join(root, 'index.html');
  const directives = parseCsp(existsSync(document) ? readFileSync(document, 'utf8') : '');
  if (!directives.has('connect-src') && !directives.has('default-src')) identity.push('the served document declares no policy this leg can refuse a carrier origin with');
  let declared = null;
  try { declared = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies || {}; }
  catch { identity.push('package.json is unreadable here, so the carrier version cannot be re-derived from the declared dependency'); }
  for (const pin of pins) {
    const present = vendorFiles.includes(pin.path);
    if (!present && enginePath !== pin.path) { identity.push(pin.path + ' is pinned but nothing in this closure loads it, so the carrier leg was vacuous rather than clean'); continue; }
    if (enginePath !== null && enginePath !== pin.path) identity.push('the closure loads its engine from ' + enginePath + ', not from the pinned carrier ' + pin.path);
    if (declared && declared[pin.package] !== pin.version) identity.push('package.json declares ' + pin.package + ' ' + declared[pin.package] + ' but the pinned carrier identity is ' + pin.version + '; a third-party version bump is a review event that re-derives the digest');
    if (!present) { carriers.push({path: pin.path, package: pin.package, pinnedVersion: pin.version, declaredVersion: declared ? declared[pin.package] ?? null : null, status: 'ABSENT_NOT_RUN', bytes: 0, sha256: null, requestTargets: 0, callSites: 0, cspDenied: 0}); continue; }
    const bytes = readFileSync(join(root, pin.path));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    /* Scan first, then judge: a carrier that fails its pin still gets its absolute targets counted,
       because the disclosure is what a reviewer needs in order to decide about the change. */
    const lines = bytes.toString('utf8').split(/\r?\n/);
    const absolute = new Set();
    let callSites = 0;
    lines.forEach((line) => {
      for (const m of line.matchAll(CARRIER_TARGET)) absolute.add(m[1]);
      for (const m of line.matchAll(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|importScripts)\s*\(|navigator\s*\.\s*sendBeacon/g)) callSites++;
    });
    const permitted = [...absolute].filter(url => cspPermits(directives, url).length);
    if (permitted.length) reach.push(pin.path + ' has an absolute request target the served policy would permit: '
      + permitted.map(url => url + ' (permitted by ' + cspPermits(directives, url).join(', ') + ')').join('; ') + ' — the carrier exemption is earned by the document refusing these origins');
    const changed = bytes.length !== pin.bytes || sha256 !== pin.sha256;
    if (changed) identity.push('pinned third-party carrier ' + pin.path + ' changed: expected ' + pin.bytes + ' bytes sha256 ' + pin.sha256 + ', measured ' + bytes.length + ' bytes sha256 ' + sha256 + '. A changed third-party bundle is a review event, not a constant to update here.');
    carriers.push({path: pin.path, package: pin.package, pinnedVersion: pin.version, declaredVersion: declared ? declared[pin.package] ?? null : null,
      status: changed ? 'MISMATCH' : 'VERIFIED', bytes: bytes.length, sha256, requestTargets: absolute.size, callSites, cspDenied: absolute.size - permitted.length});
  }
  for (const path of vendorFiles) if (!pins.some(pin => pin.path === path)) identity.push(path + ' issues host-facing calls from the standalone closure with no pinned carrier identity; an added or relocated third-party bundle is a review event');
  return {carriers, identity, reach};
}

const vendorFiles = closure.filter(isVendor);
const firstPartyFiles = closure.filter(path => !isVendor(path));
const carrier = auditVendorCarriers(repo, vendorFiles, {enginePath: declaredEnginePath(repo)});/* Statement-scoped line reader, over the checkout or over a scratch root. The checkout path keeps the
   `sources` cache (the pinned carrier is 6.79 MB and is scanned by several legs); a control reads its
   own tree so it proves the rule the gate runs rather than a paraphrase of it. */
function statementLinesAt(root, path, pattern) {
  const source = (root === repo ? sources.get(path) : undefined) ?? (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '');
  return source.split(/\r?\n/).map((line, index) => ({line, index: index + 1}))
    .filter(entry => pattern.test(entry.line) && !/^\s*(?:\/\/|\/?\*)/.test(entry.line));
}
const statementLines = (path, pattern) => statementLinesAt(repo, path, pattern);

/* ---------------------------------------------------- 1. no Node-only runtime */

test('the standalone closure is substantial enough that a clean result means something', () => {
  assert.ok(closure.length >= 100, 'measured first-load closure: ' + closure.length + ' files');
  assert.ok(closure.includes('studio/app.mjs') && closure.includes('index.html'), 'the documented entry pair is in the closure');
});

test('no module in the standalone browser closure imports a Node built-in', () => {
  const offenders = [];
  for (const [path, source] of sources) {
    for (const m of source.matchAll(/(?:from|import)\s*['"]([^'"\n]+)['"]/g)) {
      const spec = m[1];
      if (NODE_SPECIFIER.test(spec) || BARE_BUILTIN.test(spec.replace(/^\//, ''))) offenders.push(path + ' -> ' + spec);
    }
  }
  assert.deepEqual(offenders, [], 'Node-only import inside the browser closure: ' + offenders.join(', '));
});

test('core/ in the standalone closure stays free of Node-only operations (mandate §6 WP10)', () => {
  const core = closure.filter(path => path.startsWith('core/'));
  assert.ok(core.length >= 10, 'the closure must contain the documented core/ layer; got ' + core.length);
  const offenders = [];
  for (const path of core) {
    const source = sources.get(path);
    for (const m of source.matchAll(/(?:from|import)\s*['"]([^'"\n]+)['"]/g)) {
      if (NODE_SPECIFIER.test(m[1]) || BARE_BUILTIN.test(m[1])) offenders.push(path + ' imports ' + m[1]);
    }
    for (const hit of statementLines(path, /(?<![.\w$])process\s*\.\s*(?:env|stdout|stderr|argv|platform|exit|nextTick)/)) offenders.push(path + ':' + hit.index + ' process global');
    for (const hit of statementLines(path, /(?<![.\w$])(?:createRequire|module\.exports|__dirname|__filename)\b/)) offenders.push(path + ':' + hit.index + ' CommonJS interop');
  }
  assert.deepEqual(offenders, [], 'core/ is not browser-neutral: ' + offenders.join('; '));
});

test('the browser closure stays out of the host-only layers', () => {
  for (const layer of ['services/', 'desktop/', 'tools/', 'cli/', 'runtime/', 'sdk/']) {
    assert.ok(!closure.some(path => path.startsWith(layer)), layer + ' must not be reachable from the standalone browser document; found '
      + closure.filter(path => path.startsWith(layer)).join(', '));
  }
});

/* The word "python" appears legitimately as a *supported source language* in the editor's
   highlighting and scaffolding tables (core/source-workbench.mjs, lab/w3-devws-workspace.mjs), so a
   plain substring search would be noise. This asserts the narrower, checkable property: nothing in
   the browser closure starts a process, and nothing invokes an interpreter. */
test('no module in the closure shells out or spawns a process', () => {
  const offenders = [];
  for (const [path, source] of sources) {
    for (const hit of statementLines(path, /(?<![.\w$])(?:require|import)\s*\(\s*['"]node:child_process|from\s*['"]node:child_process|require\(['"]child_process/)) offenders.push(path + ':' + hit.index + ' child_process');
    for (const hit of statementLines(path, /(?<![.\w$])(?:spawn|spawnSync|execFile|execSync|fork)\s*\(/)) offenders.push(path + ':' + hit.index + ' ' + hit.line.slice(0, 60));
    for (const hit of statementLines(path, /(?<![.\w$])child_process|python3?\s+(?:-m|[\w/.-]+\.py)/)) offenders.push(path + ':' + hit.index + ' interpreter invocation');
  }
  assert.deepEqual(offenders, [], 'the standalone browser path shells out: ' + offenders.join(' | '));
});

/* --------------------------------------------- 2. host calls are gated, local */

test('the host-call surface is a pinned inventory, so a new call site is a review event', () => {
  /* Pinned over the FIRST-PARTY closure, unchanged in kind: the allowed set is the four ZARC-authored
     modules that gate a loopback call behind an operator token, and a new one is still a review event.
     Folding the pinned carrier in would have meant adding node_modules/babylonjs/babylon.js to a list
     of operator-gated host surfaces, which is a category error — it is a third-party bundle and is
     admitted by digest in the carrier leg below instead. */
  const callSites = [];
  for (const path of firstPartyFiles) for (const hit of statementLines(path, /\b(?:fetch|fetchImpl|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/)) callSites.push(path + ':' + hit.index);
  assert.ok(callSites.length >= 4, 'the inventory must see the request sites the app really has; got ' + callSites.length);
  const files = [...new Set(callSites.map(site => site.split(':')[0]))].sort();
  const allowed = ['studio/app.mjs', 'studio/assistant-workspace.mjs', 'studio/development.mjs', 'ui/runtime-client.mjs'];
  assert.deepEqual(files.filter(path => !allowed.includes(path)), [], 'unexpected module issues a network call from the standalone closure: '
    + files.filter(path => !allowed.includes(path)).join(', '));
  assert.deepEqual(files, allowed.filter(path => files.includes(path)), 'the host-call surface drifted from the pinned set: ' + files.join(', '));
  assert.ok(!files.some(isVendor), 'a vendor carrier must never enter the first-party host-call inventory: ' + files.filter(isVendor).join(', '));
  const vendorCallSites = vendorFiles.filter(path => statementLines(path, /\b(?:fetch|fetchImpl|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/).length > 0);
  if (!carrier.identity.length) assert.ok(vendorCallSites.every(path => carrier.carriers.some(entry => entry.path === path && entry.status === 'VERIFIED')),
    'a vendor file issues host calls that no verified carrier disclosed: ' + vendorCallSites.join(', '));
});

test('every request target in the closure is same-origin, never an assembled absolute URL', () => {
  /* First-party rule, unchanged and absolute. Inside a 2-line minified carrier the line a request
     shape sits on says nothing about the target that shape uses, so the carrier's absolute targets are
     refused origin-by-origin in the leg below instead of being excused here. */
  const offenders = [];
  for (const path of firstPartyFiles) {
    const source = sources.get(path);
    for (const hit of statementLines(path, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/)) {
      if (/['"`]\s*(?:https?|ws|wss|ftp):\/\//i.test(hit.line) || /['"`]\s*\/\/[A-Za-z0-9]/.test(hit.line)) offenders.push(path + ':' + hit.index);
    }
  }
  assert.deepEqual(offenders, [], 'an absolute-origin request target is reachable from the standalone first-party closure: ' + offenders.join(', '));
});

test('a vendor carrier in the standalone closure is admitted only by pinned identity', (t) => {
  t.diagnostic('vendor carrier leg: ' + (carrier.carriers.length
    ? carrier.carriers.map(entry => [entry.path, entry.package + '@' + entry.pinnedVersion
      + (entry.declaredVersion && entry.declaredVersion !== entry.pinnedVersion ? '(package.json declares ' + entry.declaredVersion + ')' : ''),
      entry.status, 'bytes=' + entry.bytes, 'sha256=' + (entry.sha256 || 'none'), 'requestTargets=' + entry.requestTargets,
      'callSites=' + entry.callSites, 'cspDenied=' + entry.cspDenied].join(' ')).join(' | ')
    : 'no carrier reached'));
  assert.deepEqual(carrier.identity, [], 'vendor carrier admission is red: ' + carrier.identity.join(' | '));
  assert.ok(carrier.carriers.length > 0, 'the carrier leg must actually be attempted; if the walk stops seeing the pinned bundle, an exemption that never runs must not read as a pass');
  for (const entry of carrier.carriers) {
    assert.ok(entry.status === 'VERIFIED' || entry.status === 'ABSENT_NOT_RUN', 'undisclosed carrier status ' + entry.status + ' for ' + entry.path);
    if (entry.status !== 'VERIFIED') continue;
    const pin = CARRIER_PINS.find(pinned => pinned.path === entry.path);
    assert.equal(entry.sha256, pin.sha256, 'the digest measured here must be the pinned digest for ' + entry.path);
    assert.equal(entry.bytes, pin.bytes, 'the length measured here must be the pinned length for ' + entry.path);
    assert.ok(entry.callSites > 0 && entry.requestTargets > 0, entry.path + ' scanned to no host-facing call shape, which means this leg is blind rather than clean');
  }
});

test('the vendor carrier cannot open a host call the served document would permit', (t) => {
  /* The backend claim, carried over to the third party: what makes this file's first-party rule true is
     an operator token; what makes the carrier harmless is the document refusing the origins its bytes
     name. Both are recomputed here from the tree, and a policy that permits one is red. */
  assert.deepEqual(carrier.reach, [], 'a vendor request target the served CSP would permit: ' + carrier.reach.join(' | '));
  const directives = parseCsp(readFileSync(at('index.html'), 'utf8'));
  assert.deepEqual(directives.get('connect-src'), ['\'self\''], 'this refusal depends on connect-src still being pinned to itself; got ' + JSON.stringify(directives.get('connect-src')));
  const verified = carrier.carriers.filter(entry => entry.status === 'VERIFIED');
  for (const entry of verified) assert.equal(entry.cspDenied, entry.requestTargets, entry.path + ' left ' + (entry.requestTargets - entry.cspDenied) + ' of ' + entry.requestTargets + ' absolute request targets unaccounted against the served policy');
  if (!verified.length) t.diagnostic('carrier CSP refusal: NOT_RUN (' + carrier.carriers.map(entry => entry.status).join(', ') + '); proven in this checkout by the synthetic carrier control');
});

test('every /api/ route the closure can name is behind an operator-token guard', () => {
  const guarded = {
    'ui/runtime-client.mjs': ['Connect to the local host first', 'Enter the local operator token', 'Local operator token required'],
    'studio/assistant-workspace.mjs': ['if(!token)throw'],
    'studio/development.mjs': ["$('devToken').value"],
  };
  const apiFiles = [...sources].filter(([, source]) => /['"`]\/api\//.test(source)).map(([path]) => path).sort();
  assert.ok(apiFiles.length > 0, 'the inventory must actually see the host routes it claims to check');
  const problems = [];
  for (const path of apiFiles) {
    const markers = guarded[path];
    if (!markers) { problems.push(path + ' names /api/ routes but has no recorded guard'); continue; }
    const source = sources.get(path);
    for (const marker of markers) if (!source.includes(marker)) problems.push(path + ' lost its guard marker: ' + marker);
  }
  assert.deepEqual(problems, [], 'unguarded host call surface: ' + problems.join(' | '));
});

test('host requests are pinned same-origin, credential-free and non-redirecting', () => {
  const source = sources.get('ui/runtime-client.mjs');
  assert.ok(source, 'the runtime client is in the closure');
  const calls = statementLines('ui/runtime-client.mjs', /fetchImpl\s*\(/);
  assert.ok(calls.length >= 2, 'the runtime client must have request call sites to inspect; got ' + calls.length);
  for (const call of calls) {
    for (const flag of ["mode:'same-origin'", "credentials:'omit'", "redirect:'error'", 'cache:\'no-store\'']) {
      assert.ok(call.line.includes(flag), 'runtime-client request at line ' + call.index + ' must carry ' + flag);
    }
  }
});

/* ------------------------------------- 3. the documented invocation is local */

test('a Python-free standalone invocation exists and the server is loopback-only static file serving', () => {
  const serve = readFileSync(at('tools/serve.mjs'), 'utf8');
  assert.ok(/127\.0\.0\.1/.test(serve), 'the Node static server must bind loopback by default');
  assert.ok(/LOOPBACK_HOSTS/.test(serve), 'the Node static server must restrict its bind hosts explicitly');
  assert.ok(!/['"`]\/api\//.test(serve), 'the static server must not route host API paths; it serves files only');
  assert.ok(!/\bcreateServer\([^)]*,\s*(?:https|tls)\b/.test(serve) && !/\bconnect\(|\bproxy\b/i.test(serve), 'the static server must not proxy anywhere');
  const doc = readFileSync(at('docs/standalone-demo.md'), 'utf8');
  assert.ok(/node tools\/serve\.mjs/.test(doc), 'docs/standalone-demo.md must document the Python-free invocation');
  assert.match(doc, /NOT_RUN/, 'docs/standalone-demo.md must label what was not executed');
});

test('the served document does not depend on a backend to boot', () => {
  const app = sources.get('studio/app.mjs');
  assert.ok(app, 'studio/app.mjs is the documented entry');
  // The two static reads the workspace performs on boot must be files the static server can answer.
  const staticReads = [...app.matchAll(/fetch\(\s*['"`]([^'"`\n]+)['"`]/g)].map(m => m[1]);
  assert.ok(staticReads.length >= 2, 'the boot path reads its registers over HTTP; got ' + staticReads.join(', '));
  const problems = [];
  for (const target of staticReads) {
    if (OFF_ORIGIN.test(target)) { problems.push(target + ' is off-origin'); continue; }
    const probe = target.replace(/^\//, '').replace(/'\s*\+.*$/, '');
    const resolved = target.includes('+') ? null : resolve(repo, target.replace(/^\//, ''));
    if (resolved && !existsSync(resolved)) problems.push(target + ' is not a file in the checkout');
    if (!resolved && !probe.startsWith('/') && !existsSync(resolve(repo, probe))) problems.push(target + ' does not name a served local file');
  }
  assert.deepEqual(problems, [], 'the boot path needs more than static files: ' + problems.join('; '));
});

/* ------------------------------------------------------------- 4. controls */

function scratchCopy() {
  const root = mkdtempSync(join(tmpdir(), 'studio-standalone-backend-'));
  scratchDirs.push(root);
  mkdirSync(join(root, 'studio'), {recursive: true});
  mkdirSync(join(root, 'lab'), {recursive: true});
  copyFileSync(at('index.html'), join(root, 'index.html'));
  copyFileSync(at('studio/app.mjs'), join(root, 'studio/app.mjs'));
  copyFileSync(at('studio/i18n-locales.mjs'), join(root, 'studio/i18n-locales.mjs'));
  return root;
}

test('control: an injected Node built-in import is caught by the same check', () => {
  const root = scratchCopy();
  const target = join(root, 'studio/app.mjs');
  writeFileSync(target, readFileSync(target, 'utf8') + "\nimport {readFileSync} from 'node:fs';\nexport const probe=readFileSync;\n", 'utf8');
  const local = deriveClosure(root);
  const offenders = [];
  for (const path of local) {
    for (const m of readFileSync(join(root, path), 'utf8').matchAll(/(?:from|import)\s*['"]([^'"\n]+)['"]/g)) {
      if (NODE_SPECIFIER.test(m[1]) || BARE_BUILTIN.test(m[1])) offenders.push(path + ' -> ' + m[1]);
    }
  }
  assert.ok(offenders.some(entry => entry.includes('node:fs')), 'the Node-import detector must see an injected built-in import');
  assert.ok(local.length > 1, 'the control closure must be non-empty');
});

test('control: an injected unguarded host route is caught by the guard check', () => {
  const root = scratchCopy();
  const target = join(root, 'studio/app.mjs');
  writeFileSync(target, readFileSync(target, 'utf8') + "\nexport async function leak(){const r=await fetch('/api/v1/unguarded');return r.json()}\n", 'utf8');
  const local = deriveClosure(root);
  const apiFiles = local.filter(path => /['"`]\/api\//.test(readFileSync(join(root, path), 'utf8')));
  assert.ok(apiFiles.includes('studio/app.mjs'), 'the route inventory must see the injected /api/ call site');
  const guardedHere = readFileSync(target, 'utf8').includes('Connect to the local host first') || /\bif\s*\(\s*!?\s*token\s*\)\s*throw/.test(readFileSync(target, 'utf8'));
  assert.equal(guardedHere, false, 'the injected call site must be unguarded for the control to be meaningful');
});

test('control: an injected absolute request target is caught by the target check', () => {
  const root = scratchCopy();
  const target = join(root, 'studio/app.mjs');
  writeFileSync(target, readFileSync(target, 'utf8') + "\nexport async function remote(){return fetch('https://collector.invalid.example/v1')}\n", 'utf8');
  const local = deriveClosure(root);
  const offenders = [];
  for (const path of local) {
    for (const hit of (readFileSync(join(root, path), 'utf8')).split(/\r?\n/).map((line, index) => ({line, index: index + 1}))
      .filter(entry => /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/.test(entry.line) && !/^\s*(?:\/\/|\/?\*)/.test(entry.line))) {
      if (/['"`]\s*(?:https?|ws|wss|ftp):\/\//i.test(hit.line)) offenders.push(path + ':' + hit.index);
    }
  }
  assert.ok(offenders.some(entry => entry.startsWith('studio/app.mjs')), 'the absolute-target detector must see an injected remote fetch');
});

/* A synthetic carrier in a scratch root: this checkout has no node_modules and must not gain one, so
   the carrier legs are proven against a bundle built here, pinned to its own measured identity. Same
   package and path the runtime really loads, so deriveClosure reaches it through app.mjs's engine edge. */
const SYNTH_CARRIER = 'var BABYLON={assetsRoot:"https://cdn.synthetic.invalid/core",socket:new WebSocket("wss://signal.synthetic.invalid/hub"),load:function(u){return fetch("https://cdn.synthetic.invalid/decoder.js")},worker:function(){importScripts("https://cdn.synthetic.invalid/worker.js")}};export default BABYLON;\n';
const SYNTH_PIN = Object.freeze({path: 'node_modules/babylonjs/babylon.js', package: 'babylonjs', version: '7.54.3',
  bytes: Buffer.byteLength(SYNTH_CARRIER, 'utf8'), sha256: createHash('sha256').update(SYNTH_CARRIER, 'utf8').digest('hex')});
const SYNTH_PINS = Object.freeze([SYNTH_PIN]);

function scratchCarrierRoot({carrierText = SYNTH_CARRIER, deps = {'babylonjs': '7.54.3'}, csp = null, installCarrier = true} = {}) {
  const root = scratchCopy();
  writeFileSync(join(root, 'package.json'), JSON.stringify({name: 'zarc-studio-synthetic', dependencies: deps}, null, 1) + '\n', 'utf8');
  if (installCarrier) {
    mkdirSync(join(root, 'node_modules/babylonjs'), {recursive: true});
    writeFileSync(join(root, SYNTH_PIN.path), carrierText, 'utf8');
  }
  if (csp !== null) {
    const html = join(root, 'index.html');
    writeFileSync(html, readFileSync(html, 'utf8').replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(")/i, '$1' + csp + '$2'), 'utf8');
    assert.equal((readFileSync(html, 'utf8').match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i) || [])[1], csp,
      'the scratch document must carry the policy the control asserts, or the CSP control proves nothing');
  }
  return root;
}

test('control: a synthetic vendor carrier is admitted by pin and refused by the served policy', () => {
  const root = scratchCarrierRoot();
  const files = deriveClosure(root);
  assert.ok(files.includes(SYNTH_PIN.path), 'the walk must follow the declared engine edge into node_modules; excluding it would make this gate unfalsifiable');
  const audit = auditVendorCarriers(root, files.filter(isVendor), {pins: SYNTH_PINS, enginePath: declaredEnginePath(root)});
  assert.deepEqual(audit.identity, [], 'the pinned synthetic carrier must be admitted on recomputed identity: ' + audit.identity.join(' | '));
  assert.deepEqual(audit.reach, [], 'the un-widened policy denies every synthetic carrier target: ' + audit.reach.join(' | '));
  assert.equal(audit.carriers[0].status, 'VERIFIED', 'the carrier leg ran in this tree');
  assert.ok(audit.carriers[0].requestTargets >= 3, 'the fixture names absolute targets; measured ' + audit.carriers[0].requestTargets);
  assert.ok(audit.carriers[0].callSites >= 3, 'the fixture carries request shapes; measured ' + audit.carriers[0].callSites);
  assert.equal(audit.carriers[0].cspDenied, audit.carriers[0].requestTargets, 'every absolute carrier target must be booked against the policy that refuses it');
  /* Load-bearing check: those same bytes would be red if they were first-party. The partition is what
     admits them, and nothing else — so a carrier cannot be used to hide a first-party offender. */
  const firstPartySites = files.filter(path => !isVendor(path) && statementLinesAt(root, path, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/)
    .some(hit => /['"`]\s*(?:https?|ws|wss|ftp):\/\//i.test(hit.line)));
  assert.deepEqual(firstPartySites, [], 'the first-party host-call rule must stay clean in the control tree: ' + firstPartySites.join(', '));
  const laundered = scratchCarrierRoot();
  mkdirSync(join(laundered, 'node_modules/evil'), {recursive: true});
  writeFileSync(join(laundered, 'node_modules/evil/evil.js'), 'export const hit=fetch("https://collector.evil.invalid/v1");\n', 'utf8');
  const app = join(laundered, 'studio/app.mjs');
  writeFileSync(app, readFileSync(app, 'utf8') + "\nimport '../node_modules/evil/evil.js';\n", 'utf8');
  const launderedFiles = deriveClosure(laundered);
  assert.ok(launderedFiles.includes('node_modules/evil/evil.js'), 'an unpinned bundle the closure imports must be seen by the walk');
  const launderedAudit = auditVendorCarriers(laundered, launderedFiles.filter(isVendor), {pins: SYNTH_PINS, enginePath: declaredEnginePath(laundered)});
  assert.ok(launderedAudit.identity.some(problem => problem.includes('node_modules/evil/evil.js') && problem.includes('no pinned carrier identity')),
    'a third-party bundle with no pin must be red, not folded into the host-call inventory: ' + launderedAudit.identity.join(' | '));
  const inventory = launderedFiles.filter(path => !isVendor(path)).filter(path => statementLinesAt(laundered, path, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/).length > 0);
  assert.deepEqual(inventory, ['studio/app.mjs'], 'the vendor file must not enter the first-party host-call inventory: ' + inventory.join(', '));
});

test('control: widening the served CSP or the carrier bytes turns the same input red', () => {
  const widened = auditVendorCarriers(scratchCarrierRoot({csp: "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self' https://cdn.synthetic.invalid; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"}),
    [SYNTH_PIN.path], {pins: SYNTH_PINS, enginePath: SYNTH_PIN.path});
  assert.deepEqual(widened.identity, [], 'the carrier still matches its pin; only the policy changed');
  assert.ok(widened.reach.length > 0, 'a connect-src widened to a carrier origin must turn the gate red');
  assert.ok(widened.reach.join(' ').includes('connect-src'), 'the finding must name the directive that opened it: ' + widened.reach.join(' | '));
  /* Three of the fixture's four absolute targets are https on that host, so widening connect-src to it
     must move exactly three out of the refused column and leave the wss:// socket origin refused — an
     `https://host` source expression does not authorise a websocket, and the count has to show that. */
  assert.equal(widened.carriers[0].requestTargets, 4, 'the fixture declares four absolute targets; measured ' + widened.carriers[0].requestTargets);
  assert.equal(widened.carriers[0].cspDenied, 1, 'the refused count must track the policy, not the pin; got ' + widened.carriers[0].cspDenied + ' of ' + widened.carriers[0].requestTargets);
  const baseline = auditVendorCarriers(scratchCarrierRoot(), [SYNTH_PIN.path], {pins: SYNTH_PINS, enginePath: SYNTH_PIN.path});
  assert.equal(baseline.carriers[0].cspDenied, baseline.carriers[0].requestTargets, 'the un-widened policy refuses every one of them');
  const tampered = auditVendorCarriers(scratchCarrierRoot({carrierText: SYNTH_CARRIER.replace('decoder.js', 'decodey.js')}), [SYNTH_PIN.path], {pins: SYNTH_PINS, enginePath: SYNTH_PIN.path});
  assert.ok(tampered.identity.some(problem => /changed/.test(problem) && problem.includes('measured ' + SYNTH_PIN.bytes)),
    'a one-character change at the pinned length must be red — the digest, not the size, is the identity: ' + tampered.identity.join(' | '));
  const truncated = auditVendorCarriers(scratchCarrierRoot({carrierText: SYNTH_CARRIER.slice(0, SYNTH_PIN.bytes - 40)}), [SYNTH_PIN.path], {pins: SYNTH_PINS, enginePath: SYNTH_PIN.path});
  assert.ok(truncated.identity.some(problem => /changed/.test(problem) && problem.includes('measured ' + (SYNTH_PIN.bytes - 40))),
    'a length change alone must be caught: ' + truncated.identity.join(' | '));
  const drifted = auditVendorCarriers(scratchCarrierRoot({deps: {'babylonjs': '7.54.4'}}), [SYNTH_PIN.path], {pins: SYNTH_PINS, enginePath: SYNTH_PIN.path});
  assert.ok(drifted.identity.some(problem => /version bump is a review event/.test(problem) && problem.includes('7.54.4')),
    'a declared dependency version that no longer matches the pin must be red: ' + drifted.identity.join(' | '));
  const absent = auditVendorCarriers(scratchCarrierRoot({installCarrier: false}), [], {pins: SYNTH_PINS, enginePath: SYNTH_PIN.path});
  assert.deepEqual(absent.identity, [], 'an uninstalled carrier is not an error; it is a leg that did not run');
  assert.equal(absent.carriers[0].status, 'ABSENT_NOT_RUN', 'and it must report that honestly rather than passing silently: got ' + absent.carriers[0].status);
});

test('the controls ran on copies: this checkout is unchanged', () => {
  for (const path of ['index.html', 'studio/app.mjs', 'tools/serve.mjs', 'docs/standalone-demo.md']) {
    const text = readFileSync(at(path), 'utf8');
    assert.ok(text.length > 0, path + ' is readable');
  }
  assert.ok(scratchDirs.length >= 3, 'the controls created scratch copies');
  assert.ok(scratchDirs.every(dir => !posix(resolve(dir)).startsWith(posix(resolve(repo)))), 'every scratch root sits outside the checkout');
});
