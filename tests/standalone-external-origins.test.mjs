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

   Vendor carriers, and why the first-party rules above stay absolute:
   studio/app.mjs:2111 declares `graphicsEnginePath='../node_modules/babylonjs/babylon.js'`, so the
   walk reaches the installed bundle wherever `npm ci` has run — on the CI legs that is every leg.
   The bundle is NOT excluded from the walk (a walk that skips node_modules cannot see a dependency
   that starts phoning home, which is the failure mode this file exists to prevent) and its CDN
   defaults are NOT added to the allowlist below (that list is a closed set of ZARC-authored
   identifiers, attributions and citations; a third party's asset hosts do not belong in it). The
   closure is partitioned instead: first-party files keep the absolute rules unchanged, and a vendor
   carrier is admitted only by pinned identity recomputed at run time — path, package, version from
   package.json, byte length and SHA-256 of the bytes the test reads — and is refused its external
   reach by derivation from the served document's own Content-Security-Policy. Widen `connect-src` to
   an external host and these tests fire; swap one byte of the bundle and they fire. If the carrier is
   absent the leg reports ABSENT_NOT_RUN rather than passing silently. See
   tests/standalone-no-backend.test.mjs for the same partition on the host-call claim.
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

/* The partition the carrier leg turns on. Declared here, next to the walker, because the walker is
   what produces both halves: the files it reached and the vendor targets it tried and could not. */
const VENDOR_PREFIX = 'node_modules/';
const isVendor = path => path.startsWith(VENDOR_PREFIX);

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
  const vendorMissed = new Set();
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
    /* A vendor target that is not installed is recorded, not swallowed: the carrier leg has to be
       able to say ABSENT_NOT_RUN, which it cannot do if the walk forgets it ever tried the path. */
    if (!existsSync(absolute)) { if (isVendor(path)) vendorMissed.add(path); else unfollowed.push(path); continue; }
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
  return {files, bytes, unfollowed, vendorMissing: [...vendorMissed].sort(), relPath};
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
  /* 2026-12-28: the four upstream licence URLs the pinned OAIF 6.0.0 release carries as ATTRIBUTION.
     They arrive through the generated carrier: tools/oaif5-authority.mjs embeds the edition-6 provenance
     document byte-for-byte, and that document's references.{verifier,vss,broker,up}.licenseSource fields
     are exactly these strings (examples/oaif-6.0.0/edition6/provenance.json, 3,467 B, carried verbatim as
     the PAYLOADS entry "edition:provenance.json" at studio/oaif5-authority.mjs:526 and readable through
     payload('edition:provenance.json') — note it is NOT a field of OAIF_AUTHORITY itself). Each reference
     states `"distributed": false` — the licence text is not shipped and not
     there is no resolver, no <a href>, no fetch and no preload for any github.com origin in the standalone
     first-party tree, which is what the call-site leg below measures. They are listed rather than stripped
     because the alternative — deleting upstream attribution from a vendored release document — would make
     the carrier disagree with the bytes it is generated from and with tools/oaif5-authority.mjs --check. */
  {origin: 'https://github.com/COVESA/vehicle_signal_specification/blob/249dc03f3d75f96218c95483df0a32a2c3535964/LICENSE', kind: 'attribution', files: ['studio/oaif5-authority.mjs'], reason: 'references.vss.licenseSource of the pinned edition-6 provenance document: COVESA vehicle_signal_specification at revision 249dc03f3d, `"distributed": false`. Attribution text carried verbatim from the release; the closure never requests it.'},
  {origin: 'https://github.com/eclipse-kuksa/kuksa-databroker/blob/92855fc390566f28bf60fe193b82be7a624777b2/LICENSE', kind: 'attribution', files: ['studio/oaif5-authority.mjs'], reason: 'references.broker.licenseSource of the same document: eclipse-kuksa kuksa-databroker at 92855fc390, `"distributed": false`. Attribution text, not a request target.'},
  {origin: 'https://github.com/eclipse-uprotocol/up-spec/blob/681e31b94530a3fd12cd4d690261e1ead6219a4d/LICENSE', kind: 'attribution', files: ['studio/oaif5-authority.mjs'], reason: 'references.up.licenseSource of the same document: eclipse-uprotocol up-spec at 681e31b945, `"distributed": false`. Attribution text, not a request target.'},
  {origin: 'https://github.com/zarc-labs/OAIF-verification/blob/e3abfa19259351655c8884bd89a5faec5eea93ac/LICENSE', kind: 'attribution', files: ['studio/oaif5-authority.mjs'], reason: 'references.verifier.licenseSource of the same document: the independent edition-6 verifier at e3abfa1925, `"distributed": false`. The verifier is named by OAIF_AUTHORITY.edition6.dependencies.verifier and run offline; this URL is its licence credit.'},
]);
const ALLOWED = new Map(ALLOWLIST.map(entry => [entry.origin, entry]));

/* ----------------------------------------------------------- vendor carriers */

/* Identity pins, nothing else. `path` is where the declared dependency lands under npm; `version` is
   re-read from package.json at run time (never restated as the source of truth); `bytes`/`sha256` are
   measured over node_modules/babylonjs/babylon.js from the tarball package-lock.json resolves
   (babylonjs-7.54.3.tgz, sha512 integrity DFkTQhOavmr9sgnXnzHlxknUH6qhHqnDnWhjGnD87w9oqTP6Z/gOlC5anpRe
   Dgdi0CPFmXaKqhqQ1cA9GXJlug==, verified against that lockfile entry on 2026-12-28), which is the byte
   for byte file CI installs. Its measured content is what the leg accounts for: 6,794,120 bytes on 2
   lines, 29 distinct origin tokens over 9 authorities, 7 network call shapes (5 importScripts, 1 fetch,
   1 WebSocket) and 1 analytics-shaped line, which is the property name `doubleClick`. */
const CARRIER_PINS = Object.freeze([Object.freeze({
  path: 'node_modules/babylonjs/babylon.js', package: 'babylonjs', version: '7.54.3',
  bytes: 6794120, sha256: '420088fc4c31c22591703ce207c7736f15419faa556b0678d28f71dbf7ea523a',
})]);

const CSP_META = /<meta\b([^>]*)>/gi;

/* Parse the policy the served document declares for itself, from any meta element and in any
   attribute order — the same order-independence the preload guard was cut for. Directives are keyed
   lower-case; source expressions keep their written case because a scheme source is case-significant
   to the browser that reads it. */
function parseCsp(source) {
  const directives = new Map();
  for (const tag of source.matchAll(CSP_META)) {
    if (!/\bhttp-equiv\s*=\s*["']?content-security-policy["']?/i.test(tag[1])) continue;
    /* Quote-aware capture: an attribute value is delimited by ONE quote style, and a CSP is full of the
       other one. `[^"']*` truncates `content="default-src 'self'; …"` at the first apostrophe, which
       would hand the leg a one-directive policy and make every vendor origin look refused by accident. */
    const content = (/\bcontent\s*=\s*"([^"]*)"/i.exec(tag[1]) || /\bcontent\s*=\s*'([^']*)'/i.exec(tag[1]) || [])[1];
    if (content === undefined) continue;
    for (const part of content.split(';')) {
      const [name, ...values] = part.trim().split(/\s+/);
      if (name) directives.set(name.toLowerCase(), values);
    }
  }
  return directives;
}

/* The meta elements parseCsp() would read, exposed as a unit so the single-policy count is falsifiable:
   a control duplicates a weaker policy and this must report two rather than merge them away. */
function cspMetas(source) {
  return [...source.matchAll(CSP_META)]
    .filter(tag => /\bhttp-equiv\s*=\s*["']?content-security-policy["']?/i.test(tag[1]));
}

/* One CSP source expression against one absolute or protocol-relative URL, decided the way a browser
   refuses the request: only a wildcard, a scheme source, or a host (optionally path-prefixed)
   expression can name an external origin. A quoted keyword ('self', 'none', 'unsafe-inline') can
   never name one, and neither can blob:/data:/about:, so the document's current policy — every fetch
   directive pinned to 'self' — denies every vendor origin it contains. */
function cspSourceOpens(expression, url) {
  const source = String(expression || '').trim();
  if (!source || source.startsWith('\'') || /^(?:blob|data|about|filesystem):/i.test(source)) return false;
  if (source === '*') return true;
  const target = /^\/\//.test(url) ? 'https:' + url : url;
  const scheme = (target.match(/^([a-z][a-z0-9+.-]*):\/\//i) || [])[1];
  /* connect-src governs https, ws and wss alike, so a widened `default-src wss://host` has to be able
     to open the door here; a non-network scheme target is not a fetch this gate is about. */
  if (!scheme || !/^(?:https?|wss?)$/i.test(scheme)) return false;
  if (/^[a-z][a-z0-9+.-]*:$/i.test(source)) return source.toLowerCase() === scheme.toLowerCase() + ':';
  const sourceScheme = (source.match(/^([a-z][a-z0-9+.-]*):\/\//i) || [])[1];
  if (sourceScheme && sourceScheme.toLowerCase() !== scheme.toLowerCase()) return false;
  const rest = target.slice(scheme.length + 3);
  const host = /^[^/?#]*/.exec(rest)[0];
  const path = rest.slice(host.length) || '/';
  const [hostPattern = '', ...pathParts] = source.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\//i, '').split('/');
  if (!hostPattern) return false;
  const wildcard = hostPattern.startsWith('*.') ? hostPattern.slice(1).toLowerCase() : null;
  const hostMatches = hostPattern === '*' || hostPattern.toLowerCase() === host.toLowerCase()
    || (wildcard !== null && host.toLowerCase().endsWith(wildcard));
  if (!hostMatches) return false;
  const tail = '/' + pathParts.join('/');
  return tail === '/' || path.startsWith(tail);
}

/* The three contexts a carrier could reach an external host through, each falling back to default-src
   exactly as the spec does. default-src is therefore covered without being tested as its own context:
   a policy that names an external host only in default-src still opens every directive that omits one,
   and this leg says so. */
const CARRIER_FETCH_DIRECTIVES = ['connect-src', 'script-src', 'img-src'];
function cspPermits(directives, url) {
  const fallback = directives.get('default-src') || [];
  const open = [];
  for (const directive of CARRIER_FETCH_DIRECTIVES) {
    for (const source of directives.get(directive) || fallback) if (cspSourceOpens(source, url)) open.push(directive + ' ' + source);
  }
  return open;
}

/* The engine path the served bundle is actually loaded from, re-read from the single source the
   runtime uses. A pin that does not match it pins the wrong file, and the walk reaching a different
   carrier than the one admitted is precisely what this must not allow. */
function declaredEnginePath(root) {
  const file = join(root, 'studio/app.mjs');
  if (!existsSync(file)) return null;
  const literal = (readFileSync(file, 'utf8').match(/graphicsEnginePath\s*=\s*['"]([^'"]+)['"]/) || [])[1];
  return literal ? posix(normalize(join('studio', literal))) : null;
}

/* Admit carriers, then account for what they can reach. `identity` problems are the pin failing:
   an unpinned bundle, a version that drifted from package.json, bytes that differ from the digest, a
   leg that never ran when it should have. `reach` problems are the document's own policy failing: a
   vendor origin the CSP would let through. Both are red; neither is a warning. */
function auditVendorCarriers(root, vendorFiles, {pins = CARRIER_PINS, missed = [], enginePath = null} = {}) {
  const identity = [];
  const reach = [];
  const carriers = [];
  const document = join(root, 'index.html');
  const directives = parseCsp(existsSync(document) ? readFileSync(document, 'utf8') : '');
  if (!directives.size) identity.push('the served document declares no Content-Security-Policy, so no vendor reach can be refused by derivation');
  let declared = null;
  try { declared = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies || {}; }
  catch { identity.push('package.json is unreadable here, so the carrier version cannot be re-derived from the declared dependency'); }
  for (const pin of pins) {
    const present = vendorFiles.includes(pin.path);
    if (!present && !missed.includes(pin.path)) { identity.push(pin.path + ' is pinned but the walk never reached it, so the carrier leg was vacuous: the engine path the document loads is ' + enginePath); continue; }
    if (enginePath !== null && enginePath !== pin.path) identity.push('the closure loads its engine from ' + enginePath + ', not from the pinned carrier ' + pin.path);
    if (declared && declared[pin.package] !== pin.version) identity.push('package.json declares ' + pin.package + ' ' + declared[pin.package] + ' but the pinned carrier identity is ' + pin.version + '; a third-party version bump is a review event that re-derives the digest, not a constant to edit here');
    if (!present) { carriers.push({path: pin.path, package: pin.package, pinnedVersion: pin.version, declaredVersion: declared ? declared[pin.package] ?? null : null, status: 'ABSENT_NOT_RUN', bytes: 0, sha256: null, originTokens: 0, callSites: 0, cspDenied: 0}); continue; }
    const bytes = readFileSync(join(root, pin.path));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    /* Scan first, then judge. A carrier that fails its pin still gets its reach counted and reported:
       the summary is what a reviewer reads to decide, and dropping the numbers on the way to a failure
       is how a changed bundle ends up unexamined. */
    const scanned = scanOrigins(root, [pin.path]);
    const origins = [...new Set(scanned.tokens.map(token => token.value))].sort();
    const permitted = origins.filter(url => cspPermits(directives, url).length);
    if (permitted.length) reach.push(pin.path + ' reaches ' + permitted.map(url => url + ' (permitted by ' + cspPermits(directives, url).join(', ') + ')').join('; ') + ' — the vendor exemption is earned by the served policy refusing these origins, so a CSP that would allow one is red');
    const changed = bytes.length !== pin.bytes || sha256 !== pin.sha256;
    if (changed) identity.push('pinned third-party carrier ' + pin.path + ' changed: expected ' + pin.bytes + ' bytes sha256 ' + pin.sha256 + ', measured ' + bytes.length + ' bytes sha256 ' + sha256 + '. A changed third-party bundle is a review event, and re-pinning it is an owner act — this leg does not accept the new bytes by relabeling the old ones.');
    carriers.push({path: pin.path, package: pin.package, pinnedVersion: pin.version, declaredVersion: declared ? declared[pin.package] ?? null : null,
      status: changed ? 'MISMATCH' : 'VERIFIED', bytes: bytes.length, sha256, originTokens: origins.length, callSites: scanned.callSites.length, cspDenied: origins.length - permitted.length});
  }
  for (const path of vendorFiles) if (!pins.some(pin => pin.path === path)) identity.push(path + ' sits in the standalone closure as a vendor carrier with no pinned identity; an added or relocated third-party bundle is a review event, not a pin to invent in a test file');
  return {carriers, identity, reach, directives};
}

/* Run the shipped rules over any root — the checkout or a scratch copy — so every control below
   exercises the assertion it is meant to prove instead of a hand-carved approximation of it. */
function auditTree(root, options = {}) {
  const walked = deriveClosure(root);
  const vendor = walked.files.filter(isVendor);
  const firstPartyScan = scanOrigins(root, walked.files.filter(path => !isVendor(path)));
  return {...walked, vendor, firstPartyScan, vendorScan: scanOrigins(root, vendor),
    offenders: allowedValues(firstPartyScan.tokens), remoteCallSites: offOriginCallSites(firstPartyScan.callSites).length,
    ...auditVendorCarriers(root, vendor, {missed: walked.vendorMissing, enginePath: declaredEnginePath(root), ...options})};
}

const allowedValues = tokens => [...new Set(tokens.map(token => token.value))].filter(value => !ALLOWED.has(value)).sort();

/* The off-origin call-site rule as one function, so the pinned assertion and its controls read the
   same predicate. Line text is the whole statement: a 6.7 MB minified carrier line is deliberately
   excluded from this set, and accounted in the carrier leg instead. */
const BEACON_NAMED = /sendBeacon|gtag|_paq|posthog|matomo|mixpanel|googletagmanager|google-analytics|doubleclick|hotjar|segment\.io/i;
function offOriginCallSites(callSites) {
  return callSites.filter(site => !site.comment)
    .filter(site => /['"`]\s*(?:https?|ws|wss|ftp):\/\//i.test(site.text) || /['"`]\s*\/\/[A-Za-z0-9]/.test(site.text)
      || (site.kind === 'analytics-shape' && BEACON_NAMED.test(site.text)));
}

/* ---------------------------------------------------------------------- tests */

/* The checkout audit, run once at load. `closure` and `scan` keep the names the rules below have used
   since 4dc5a9e6; `scan` is now the FIRST-PARTY half of it, and the vendor half is `vendorScan` plus
   the carrier verdict, so the absolute rules cannot be diluted by a third party's bytes. */
const real = auditTree(repo);
const closure = real;
const scan = real.firstPartyScan;
const vendorScan = real.vendorScan;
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
  assert.ok(!scan.tokens.some(token => isVendor(token.path)), 'the first-party scan must not be diluted by vendor bytes; found '
    + scan.tokens.filter(token => isVendor(token.path)).map(token => token.path).join(', '));
});

test('every absolute origin in the standalone closure is on the justified allowlist', () => {
  /* Unchanged since 4dc5a9e6 and still absolute: the 11 first-party tokens measured there are the
     whole claim, and none of them is a request target. What moved is the domain of the quantifier —
     a vendor carrier has no justification to offer here, so it is admitted by digest and refused by
     the served CSP in the carrier leg below, which is a separate red with its own evidence trail
     rather than an entry in this list. */
  const offenders = allowedValues(scan.tokens);
  assert.deepEqual(offenders, [], 'unjustified external origin in the standalone first-party closure: ' + offenders.join(', '));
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
  /* Still absolute over the first-party tree, and still the same predicate — now named once, in
     offOriginCallSites, so the injected controls below prove this rule rather than a copy of it. The
     pinned carrier's 7 call shapes (measured on its 2 minified lines at 7.54.3) are NOT folded in:
     line-level attribution is meaningless inside a minified bundle, so the carrier is refused at the
     origin level by the CSP leg, where a denial actually binds. */
  const code = scan.callSites.filter(site => !site.comment);
  assert.ok(code.length > 0, 'the call-site detector must see the same-origin reads the app really performs');
  assert.ok(!code.some(site => isVendor(site.path)), 'the first-party call-site rule must not be evaluated over vendor bytes');
  const remote = offOriginCallSites(scan.callSites);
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
  const policies = cspMetas(html);
  /* The read below keeps only the first policy, while parseCsp() — used by the vendor-refusal leg —
     merges every policy meta it finds, last-wins per directive. A second, weaker meta would therefore
     change what that leg measures while this leg still saw the pinned text, and a browser enforces
     both independently of either. One policy, declared once, is the precondition for both verdicts. */
  assert.equal(policies.length, 1, 'the served document must declare exactly one Content-Security-Policy meta; found ' + policies.length);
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

/* ---------------------------------------------------- vendor carrier verdicts */

/* The exemption, stated as the machine-readable summary the durable records can quote: carrier path,
   declared version, measured digest and length, and how much external reach it was refused. A leg that
   could not run says so with status ABSENT_NOT_RUN — this checkout has no node_modules by design, and
   a silent pass would be the same lie as excluding the directory from the walk. */
function carrierSummary(carriers) {
  return carriers.map(entry => [entry.path, entry.package + '@' + entry.pinnedVersion
    + (entry.declaredVersion && entry.declaredVersion !== entry.pinnedVersion ? '(package.json declares ' + entry.declaredVersion + ')' : ''),
    entry.status, 'bytes=' + entry.bytes, 'sha256=' + (entry.sha256 || 'none'), 'origins=' + entry.originTokens,
    'callSites=' + entry.callSites, 'cspDenied=' + entry.cspDenied].join(' ')).join(' | ');
}

test('a vendor carrier in the standalone closure is admitted only by pinned identity', (t) => {
  t.diagnostic('vendor carrier leg: ' + (closure.carriers.length ? carrierSummary(closure.carriers) : 'no carrier reached'));
  t.diagnostic('vendor origin tokens ' + vendorScan.tokens.length + ', vendor call sites ' + vendorScan.callSites.length
    + ', first-party offenders ' + real.offenders.length + ', first-party off-origin call sites ' + real.remoteCallSites);
  assert.deepEqual(closure.identity, [], 'vendor carrier admission is red: ' + closure.identity.join(' | '));
  assert.ok(closure.carriers.length > 0, 'the walk must attempt the pinned carrier leg at all; if node_modules is excluded from it, or studio/app.mjs stops naming the bundle, the exemption is vacuous and this test must say so');
  for (const entry of closure.carriers) {
    assert.ok(entry.status === 'VERIFIED' || entry.status === 'ABSENT_NOT_RUN', 'undisclosed carrier status ' + entry.status + ' for ' + entry.path);
    if (entry.status !== 'VERIFIED') continue;
    const pin = CARRIER_PINS.find(pinned => pinned.path === entry.path);
    assert.equal(entry.sha256, pin.sha256, 'the digest the leg measured must be the pinned digest for ' + entry.path);
    assert.equal(entry.bytes, pin.bytes, 'the length the leg measured must be the pinned length for ' + entry.path);
    assert.ok(entry.originTokens > 0 && entry.callSites > 0, 'a verified carrier scanned to zero origins and zero call sites means the scan is blind, not that the bundle is clean');
  }
});

test('the served document CSP refuses every origin the vendor carrier reaches', (t) => {
  /* The crux. Nothing here asserts that babylon is harmless; it asserts that the policy the document
     declares for itself denies the origins the bundle actually names. Widen connect-src (or drop it
     and widen default-src) and this goes red on the same bytes, which is what makes the carrier
     exemption earn its keep instead of being a permanent silence. */
  assert.deepEqual(closure.reach, [], 'vendor reach the served CSP would permit: ' + closure.reach.join(' | '));
  const declared = parseCsp(readFileSync(at('index.html'), 'utf8'));
  assert.deepEqual(declared.get('connect-src'), ['\'self\''], 'the refusal depends on connect-src still being pinned to itself; got ' + JSON.stringify(declared.get('connect-src')));
  const verified = closure.carriers.filter(entry => entry.status === 'VERIFIED');
  for (const entry of verified) assert.equal(entry.cspDenied, entry.originTokens, entry.path + ' left ' + (entry.originTokens - entry.cspDenied) + ' of ' + entry.originTokens + ' vendor origins unaccounted against the served policy');
  if (!verified.length) t.diagnostic('vendor CSP refusal leg: NOT_RUN — ' + carrierSummary(closure.carriers) + '; proven in this checkout by control: a synthetic vendor carrier');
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
  /* Differential, not absolute, and measured on the same scratch tree before and after the write: the
     pinned carrier at 7.54.3 legitimately contains the property name `doubleClick`, which the beacon
     pattern matches (1 analytics-shaped line in 6,794,120 bytes). A baseline that counted vendor bytes
     would therefore read "already red" and the injection would prove nothing. The first-party baseline
     is what has to be empty, and the injection is what has to move it. */
  const before = scanOrigins(root, deriveClosure(root).files);
  const beforeBeacons = before.callSites.filter(site => site.kind === 'analytics-shape' && !site.comment);
  writeFileSync(target, readFileSync(target, 'utf8') + '\nfunction report(){navigator.sendBeacon(\'/hit\',data)}\n', 'utf8');
  const found = scanOrigins(root, deriveClosure(root).files);
  const after = found.callSites.filter(site => site.kind === 'analytics-shape' && !site.comment);
  assert.deepEqual(beforeBeacons.map(site => site.path), [], 'the scratch control tree must start beacon-clean or the injection proves nothing; got ' + beforeBeacons.map(site => site.path + ':' + site.line).join(', '));
  assert.ok(after.some(site => site.kind === 'analytics-shape' && site.path === 'studio/app.mjs' && !site.comment),
    'the analytics detector must see an injected sendBeacon');
  assert.ok(after.length > beforeBeacons.length, 'the injection must add a beacon-shaped site, not merely coexist with one: ' + beforeBeacons.length + ' -> ' + after.length);
  const clean = scan.callSites.filter(site => site.kind === 'analytics-shape' && !site.comment);
  assert.deepEqual(clean.map(site => site.path), [], 'the real first-party closure must carry no beacon-shaped call site: ' + clean.map(site => site.path + ':' + site.line).join(', '));
  const vendorBeacons = vendorScan.callSites.filter(site => site.kind === 'analytics-shape' && !site.comment);
  for (const entry of closure.carriers.filter(carrier => carrier.status === 'VERIFIED')) {
    assert.ok(entry.callSites >= vendorBeacons.length, entry.path + ' disclosed ' + entry.callSites + ' call sites but the carrier scan found ' + vendorBeacons.length + ' beacon-shaped ones — the count must cover them, not drop them');
  }
  /* Only require disclosure while the identity leg is clean: when a carrier fails its pin the admission
     test above is already red, and making every other leg restate that would bury the first finding. */
  if (vendorBeacons.length && !closure.identity.length) assert.ok(closure.carriers.some(entry => entry.status === 'VERIFIED' && entry.callSites >= vendorBeacons.length),
    'a beacon-shaped call site exists in vendor bytes that no verified carrier disclosed: ' + vendorBeacons.map(site => site.path + ':' + site.line).join(', '));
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

/* ------------------------------------------------- vendor carrier controls */

/* These four controls are the deliverable, not an afterthought: this checkout has no node_modules and
   must never install one, so the carrier leg could be vacuous here. Each builds a SYNTHETIC carrier
   inside a scratch root under the system temp directory — same path and package name the runtime
   really loads, so deriveClosure reaches it through studio/app.mjs's own engine edge — and drives the
   shipped functions over it. Nothing is written into the checkout; the byte-identity test at the end
   of this file still holds. */
const SYNTH_CARRIER = 'var BABYLON={assetsRoot:"https://cdn.synthetic.invalid/core",textureBase:"//assets.synthetic.invalid/textures/flare.png",socket:new WebSocket("wss://signal.synthetic.invalid/hub"),worker:function(){importScripts("https://cdn.synthetic.invalid/babylon.ktx2Decoder.js")},load:function(url){return fetch(url,{cache:"no-store"})}};export default BABYLON;\n';
const SYNTH_PIN = Object.freeze({path: 'node_modules/babylonjs/babylon.js', package: 'babylonjs', version: '7.54.3',
  bytes: Buffer.byteLength(SYNTH_CARRIER, 'utf8'),
  sha256: createHash('sha256').update(SYNTH_CARRIER, 'utf8').digest('hex')});
const SYNTH_PINS = Object.freeze([SYNTH_PIN]);
const SYNTH_CSP = 'default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' blob: data:; connect-src \'self\'; worker-src \'self\' blob:; object-src \'none\'; base-uri \'none\'; form-action \'none\'';

/* A scratch tree carrying a pinned third-party bundle, with the document policy and the carrier bytes
   left open to the control that needs to break them. */
function scratchCarrierRoot({carrier = SYNTH_CARRIER, csp = SYNTH_CSP, deps = {'babylonjs': '7.54.3'}} = {}) {
  const root = scratchCopy();
  writeFileSync(join(root, 'package.json'), JSON.stringify({name: 'zarc-studio-synthetic', dependencies: deps}, null, 1) + '\n', 'utf8');
  const html = join(root, 'index.html');
  const original = readFileSync(html, 'utf8');
  writeFileSync(html, original.replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(")/i, '$1' + csp + '$2'), 'utf8');
  /* Pin the policy the copy actually carries, not the substitution that was asked for: if the control's
     baseline string ever drifts from the served document's, every CSP verdict below would be measured
     against a policy the product never declared. */
  assert.equal((readFileSync(html, 'utf8').match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i) || [])[1], csp,
    'the scratch document must carry the policy the control asserts, or the CSP control proves nothing');
  mkdirSync(join(root, 'node_modules/babylonjs'), {recursive: true});
  writeFileSync(join(root, SYNTH_PIN.path), carrier, 'utf8');
  return root;
}

test('control: a synthetic vendor carrier is admitted by pin and its origins refused by the served CSP', () => {
  const audit = auditTree(scratchCarrierRoot(), {pins: SYNTH_PINS});
  assert.ok(audit.files.includes(SYNTH_PIN.path), 'the walk must follow the engine edge into node_modules; excluding the carrier would make the property unfalsifiable');
  assert.deepEqual(audit.identity, [], 'the pinned synthetic carrier must be admitted on recomputed identity: ' + audit.identity.join(' | '));
  assert.deepEqual(audit.reach, [], 'the un-widened policy denies every synthetic carrier origin: ' + audit.reach.join(' | '));
  const carrier = audit.carriers[0];
  assert.equal(carrier.status, 'VERIFIED', 'the carrier leg ran in this tree');
  assert.ok(carrier.originTokens >= 3, 'the synthetic carrier was built to name external origins; measured ' + carrier.originTokens);
  assert.ok(carrier.callSites >= 3, 'the synthetic carrier was built to contain request call shapes; measured ' + carrier.callSites);
  assert.equal(carrier.cspDenied, carrier.originTokens, 'every distinct carrier origin must be accounted as CSP-denied, not left unattributed');
  /* The partition is load-bearing: scan the same bytes as if they were first-party and the allowlist
     refuses them. That is what "the exemption is earned" means in executable form. */
  assert.ok(allowedValues(audit.vendorScan.tokens).length >= 3, 'the carrier origins must be unjustified on their own merits; a carrier whose origins the allowlist already accepts proves nothing: '
    + allowedValues(audit.vendorScan.tokens).join(', '));
  assert.deepEqual(audit.offenders, [], 'the carrier partition must not leak its origins into the first-party offender set: ' + audit.offenders.join(', '));
  assert.equal(audit.remoteCallSites, 0, 'the carrier partition must not leak its call sites into the first-party call-site rule');
});

test('control: widening the served CSP to a carrier origin turns the same input red', () => {
  const base = auditTree(scratchCarrierRoot(), {pins: SYNTH_PINS});
  assert.deepEqual(base.reach, [], 'the un-widened control tree must start clean or the comparison is meaningless');
  /* Two widenings, because a policy can open the door in two places: the explicit fetch directive, and
     the default it falls back to when a fetch directive is dropped. */
  const explicit = auditTree(scratchCarrierRoot({csp: SYNTH_CSP.replace('connect-src \'self\'', 'connect-src \'self\' https://cdn.synthetic.invalid')}), {pins: SYNTH_PINS});
  assert.deepEqual(explicit.identity, [], 'the carrier bytes and pin still match; only the policy changed');
  assert.ok(explicit.reach.length > 0, 'a connect-src widened to a carrier origin must turn the gate red');
  assert.ok(explicit.reach.join(' ').includes('https://cdn.synthetic.invalid'), 'the finding must name the origin it would permit: ' + explicit.reach.join(' | '));
  assert.ok(explicit.reach.join(' ').includes('connect-src'), 'the finding must name the directive that opened it: ' + explicit.reach.join(' | '));
  const inherited = auditTree(scratchCarrierRoot({csp: 'default-src https://*.synthetic.invalid; script-src \'self\'; style-src \'self\'; object-src \'none\''}), {pins: SYNTH_PINS});
  assert.ok(inherited.reach.length > 0, 'a default-src wildcard the carrier matches must turn the gate red even with no connect-src at all');
  assert.ok(inherited.reach.join(' ').includes('*.synthetic.invalid'), 'the finding must name the source expression that opened it: ' + inherited.reach.join(' | '));
  assert.ok(inherited.carriers[0].cspDenied < inherited.carriers[0].originTokens, 'a widened policy must move origins out of the refused column: '
    + inherited.carriers[0].cspDenied + ' of ' + inherited.carriers[0].originTokens);
  // Exactly one stays refused, and for the right reason: an `https://` source expression never authorises
  // a `wss://` request, so the carrier's socket origin is denied by derivation even here.
  assert.equal(inherited.carriers[0].cspDenied, 1, 'the refused count must track the policy, not the pin; got ' + inherited.carriers[0].cspDenied + ' of ' + inherited.carriers[0].originTokens);
});

test('control: a duplicated weaker policy meta is counted and would relax the derivation unnoticed', () => {
  const html = readFileSync(at('index.html'), 'utf8');
  assert.equal(cspMetas(html).length, 1, 'the served document is this control baseline; it must start with one declared policy');
  const meta = (html.match(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i) || [])[0];
  assert.ok(meta, 'the control needs the declared policy meta to duplicate');
  /* The shape a well-meant hardening commit produces: the pinned policy stays exactly as written and a
     second, weaker one is appended. Nothing here mutates the checkout; the doubled text is a string. */
  const doubled = html.replace(meta, meta + '\n' + meta.replace(/content="[^"]*"/i, 'content="connect-src https://*.synthetic.invalid"'));
  assert.equal(cspMetas(doubled).length, 2, 'the count guard must see a second policy meta');
  const first = (doubled.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i) || [])[1];
  assert.ok(first.includes('connect-src \'self\''), 'the directive leg reads the first policy, so it must still pass on the duplicated text — that is the gap');
  assert.notDeepEqual(parseCsp(doubled).get('connect-src'), ['\'self\''],
    'the merged map must show connect-src no longer pinned to itself: ' + JSON.stringify(parseCsp(doubled).get('connect-src')));
});

test('control: a carrier whose bytes differ from the pin turns the gate red', () => {
  const tampered = auditTree(scratchCarrierRoot({carrier: SYNTH_CARRIER.replace('cdn.synthetic', 'cdn-synthetic')}), {pins: SYNTH_PINS});
  assert.ok(tampered.identity.some(problem => problem.includes(SYNTH_PIN.path) && /changed/.test(problem) && problem.includes('measured ' + SYNTH_PIN.bytes)),
    'a one-character change at the pinned length must be red — the digest, not the size, is the identity');
  const truncated = auditTree(scratchCarrierRoot({carrier: SYNTH_CARRIER.slice(0, SYNTH_PIN.bytes - 40)}), {pins: SYNTH_PINS});
  assert.ok(truncated.identity.some(problem => /changed/.test(problem) && problem.includes('measured ' + (SYNTH_PIN.bytes - 40))),
    'a length change alone must be caught: ' + truncated.identity.join(' | '));
  const drifted = auditTree(scratchCarrierRoot({deps: {'babylonjs': '7.54.4'}}), {pins: SYNTH_PINS});
  assert.ok(drifted.identity.some(problem => /version bump is a review event/.test(problem) && problem.includes('7.54.4')),
    'a declared dependency version that no longer matches the pinned identity must be red: ' + drifted.identity.join(' | '));
  const unpinned = auditTree(scratchCarrierRoot(), {pins: []});
  assert.ok(unpinned.identity.some(problem => problem.includes('no pinned identity')), 'a carrier the table does not know must be red: ' + unpinned.identity.join(' | '));
});

test('control: the vendor partition never launders a first-party offender', () => {
  /* The failure mode a partition invites: hide a ZARC-authored off-origin call inside the vendor half.
     Same tree, same pin, one injected first-party line — the carrier leg must stay clean while the
     first-party legs go red, so the exemption cannot be widened by moving code across the boundary. */
  const root = scratchCarrierRoot();
  writeFileSync(join(root, 'studio/app.mjs'), readFileSync(join(root, 'studio/app.mjs'), 'utf8')
    + '\nconst laundered=\'https://cdn.synthetic.invalid/first-party-hit.js\';\nawait fetch(\'https://collector.synthetic.invalid/v1\');\nnew WebSocket(\'wss://beacon.synthetic.invalid/hub\');\n', 'utf8');
  const audit = auditTree(root, {pins: SYNTH_PINS});
  assert.ok(audit.offenders.includes('https://cdn.synthetic.invalid/first-party-hit.js'), 'a first-party literal origin must still be an offender: ' + audit.offenders.join(', '));
  assert.ok(audit.offenders.includes('https://collector.synthetic.invalid/v1'), 'the injected collector origin must be an offender too');
  assert.ok(audit.offenders.includes('wss://beacon.synthetic.invalid/hub'), 'and so must the injected socket origin');
  assert.ok(audit.remoteCallSites >= 2, 'the shipped predicate, run over the first-party half, must count both injected call sites: got ' + audit.remoteCallSites);
  const local = scanOrigins(root, audit.files.filter(path => !isVendor(path)));
  assert.ok(offOriginCallSites(local.callSites).some(site => site.path === 'studio/app.mjs'), 'the shipped off-origin call-site predicate must see the injected first-party fetch');
  assert.deepEqual(audit.identity, [], 'the carrier leg must stay clean: its bytes did not change');
  assert.deepEqual(audit.reach, [], 'the carrier leg must stay clean: the policy did not change');
});

test('the controls ran on copies: this checkout is unchanged', () => {
  const now = new Map([...untouched].map(([path, text]) => [path, readFileSync(at(path), 'utf8')]));
  assert.deepEqual([...now].filter(([path, text]) => untouched.get(path) !== text).map(([path]) => path), [],
    'a control wrote into the checkout instead of the scratch copy');
  assert.ok(scratchDirs.length >= 4, 'the controls must actually have created scratch copies');
  assert.ok(scratchDirs.every(dir => !posix(resolve(dir)).startsWith(posix(resolve(repo)))), 'every scratch root sits outside the checkout');
});
