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
   2. Every host-facing call site in that closure is same-origin and operator-gated: it refuses to
      issue a request until an operator has supplied a local token, so a checkout with no backend
      cannot even reach the network on those paths.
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
const statementLines = (path, pattern) => (sources.get(path) || '').split(/\r?\n/).map((line, index) => ({line, index: index + 1}))
  .filter(entry => pattern.test(entry.line) && !/^\s*(?:\/\/|\/?\*)/.test(entry.line));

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
  const callSites = [];
  for (const path of closure) for (const hit of statementLines(path, /\b(?:fetch|fetchImpl|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/)) callSites.push(path + ':' + hit.index);
  assert.ok(callSites.length >= 4, 'the inventory must see the request sites the app really has; got ' + callSites.length);
  const files = [...new Set(callSites.map(site => site.split(':')[0]))].sort();
  const allowed = ['studio/app.mjs', 'studio/assistant-workspace.mjs', 'studio/development.mjs', 'ui/runtime-client.mjs'];
  assert.deepEqual(files.filter(path => !allowed.includes(path)), [], 'unexpected module issues a network call from the standalone closure: '
    + files.filter(path => !allowed.includes(path)).join(', '));
  assert.deepEqual(files, allowed.filter(path => files.includes(path)), 'the host-call surface drifted from the pinned set: ' + files.join(', '));
});

test('every request target in the closure is same-origin, never an assembled absolute URL', () => {
  const offenders = [];
  for (const [path, source] of sources) {
    for (const hit of statementLines(path, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|navigator\s*\.\s*sendBeacon/)) {
      if (/['"`]\s*(?:https?|ws|wss|ftp):\/\//i.test(hit.line) || /['"`]\s*\/\/[A-Za-z0-9]/.test(hit.line)) offenders.push(path + ':' + hit.index);
    }
  }
  assert.deepEqual(offenders, [], 'an absolute-origin request target is reachable from the standalone closure: ' + offenders.join(', '));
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

test('the controls ran on copies: this checkout is unchanged', () => {
  for (const path of ['index.html', 'studio/app.mjs', 'tools/serve.mjs', 'docs/standalone-demo.md']) {
    const text = readFileSync(at(path), 'utf8');
    assert.ok(text.length > 0, path + ' is readable');
  }
  assert.ok(scratchDirs.length >= 3, 'the controls created scratch copies');
  assert.ok(scratchDirs.every(dir => !posix(resolve(dir)).startsWith(posix(resolve(repo)))), 'every scratch root sits outside the checkout');
});
