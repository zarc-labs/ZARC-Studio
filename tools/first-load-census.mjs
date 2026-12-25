// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* S2-006: measured first-load census over a running static server.

   The audit figure for S2-006 is a request census ("112 requests, 10,202,721
   bytes, zero Content-Encoding"), so it has to be re-measured as a census:
   load the product workspace document over HTTP, follow every subresource the
   document and its modules name, and count what the socket actually carried.

   Discovery rules, deliberately narrow so the census cannot silently grow:
   - HTML: <script src>, <link href> (stylesheet/modulepreload), <img src>,
     <source src>, and inline <script> bodies (import specifiers inside them).
   - CSS: @import and url() references.
   - JavaScript/ES modules: static `import ... from '…'`, side-effect
     `import '…'`, `export … from '…'`, dynamic `import('…')`, and
     `new URL(<literal>, import.meta.url)` — the last rule is what discovers the
     Worker modules and, together with the identifier rule below, the runtime
     graphics engine.
   - `new URL(<identifier>, import.meta.url)` where the identifier is assigned a
     string literal in the same file. studio/app.mjs injects its 3D engine with
     exactly this shape (`const graphicsEnginePath='../node_modules/babylonjs/babylon.js'`),
     so the 6.8 MB engine bundle is censused from the source constant instead of
     being hard-coded here.
   Bare specifiers (`from 'playwright'`), data:/blob: URLs and off-origin URLs
   are reported as unfollowed, not counted. So is any reference whose resolved
   path does not name a served asset extension — JS text contains `x=…` shapes
   that a loose matcher turns into phantom GETs, and a census must not book them.

   Every number printed is a response this process received; nothing here is
   arithmetic over file sizes. Transfer bytes are response body lengths (the
   encoded payload); protocol header bytes are excluded and named as such.
*/
import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync, brotliDecompressSync} from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..');
const ENTRY = 'index.html';
const MODULE_SPEC = /(?:\bimport|\bexport)\s*(?:[^;'"]*?\bfrom\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const URL_IMPORT_META = /\bnew\s+URL\s*\(\s*(?:['"]([^'"]+)['"]|([A-Za-z_$][\w$]*))\s*,\s*import\.meta\.url\s*\)/g;
const HTML_REF = /<(?:script|link|img|source)\b[^>]*?>/gi;
const HTML_ATTR = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
const CSS_REF = /@import\s+(?:url\()?["']?([^"')]+)["']?\)?|\burl\(\s*["']?([^"')]+)["']?\s*\)/g;
const IDENT_LITERAL = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*['"]([^'"]+)['"]/g;
const FOLLOWABLE = /\.(?:mjs|cjs|js|css|html?|json|jsonl|map|svg|xml|txt|md|csv|wasm|glb|gltf|png|jpe?g|webp|ico|woff2?|ttf|pdf)$/i;

/* Raw socket-level GET. node's global fetch transparently decompresses
   Content-Encoding bodies, so it reports the decoded length and cannot measure
   transfer bytes. This client records the exact bytes the wire carried as
   wireBytes and keeps a decoded copy only for the reference-scanning step. */
export function rawGet(origin, path, acceptEncoding, extraHeaders = {}) {
  return new Promise((solve, reject) => {
    const target = new URL(origin + path);
    const headers = {'Accept': '*/*', 'Connection': 'close', ...extraHeaders};
    if (acceptEncoding !== undefined && acceptEncoding !== null) {
      if (acceptEncoding === '') headers['Accept-Encoding'] = 'identity';
      else headers['Accept-Encoding'] = acceptEncoding;
    }
    const req = http.request({hostname: target.hostname, port: target.port, path: target.pathname + (target.search ?? ''), method: 'GET', headers}, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const wire = Buffer.concat(chunks);
        const encoding = response.headers['content-encoding'] ?? '';
        let body = wire;
        try {
          if (encoding === 'gzip') body = gunzipSync(wire);
          else if (encoding === 'br') body = brotliDecompressSync(wire);
        } catch { body = Buffer.alloc(0); }
        solve({
          path,
          status: response.statusCode,
          headers: response.headers,
          type: response.headers['content-type'] ?? '',
          encoding,
          devCompression: response.headers['x-zarc-dev-compression'] ?? '',
          wireBytes: wire.length,
          decodedBytes: body.length,
          raw: wire,
          body,
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function get(origin, path, acceptEncoding) {
  const response = await rawGet(origin, path, acceptEncoding);
  if (response.status === 301 || response.status === 302) {
    // A directory reference needs its trailing slash; follow the redirect target once.
    return rawGet(origin, path.endsWith('/') ? path : path + '/', acceptEncoding);
  }
  return response;
}

function specsFrom(kind, text) {
  const found = [];
  const source = String(text);
  if (kind === 'html') {
    for (const tag of source.match(HTML_REF) ?? []) {
      for (const match of tag.matchAll(HTML_ATTR)) found.push(match[1]);
    }
    // Inline module scripts import through the same specifier syntax.
    for (const match of source.matchAll(MODULE_SPEC)) found.push(match[1] ?? match[2]);
  } else if (kind === 'css') {
    for (const match of source.matchAll(CSS_REF)) found.push(match[1] ?? match[2]);
  } else {
    for (const match of source.matchAll(MODULE_SPEC)) found.push(match[1] ?? match[2]);
    const literals = new Map();
    for (const match of source.matchAll(IDENT_LITERAL)) literals.set(match[1], match[2]);
    for (const match of source.matchAll(URL_IMPORT_META)) {
      const token = match[1] ?? literals.get(match[2]);
      if (token) found.push(token);
    }
  }
  return found.filter(Boolean);
}

function kindOf(path, type) {
  if (/\.html?$/i.test(path) || /text\/html/.test(type)) return 'html';
  if (/\.css$/i.test(path) || /text\/css/.test(type)) return 'css';
  return 'js';
}

/* One census pass: fetch the entry, then every reference discovered, breadth-first. */
export async function runCensus({origin, acceptEncoding = '', entry = ENTRY, maxRequests = 4000} = {}) {
  if (!origin) throw new Error('census: --origin is required');
  const queue = ['/' + entry.replace(/^\/+/, '')];
  const seen = new Map();
  const unfollowed = [];
  while (queue.length) {
    const path = queue.shift();
    if (seen.has(path)) continue;
    if (seen.size >= maxRequests) throw new Error('census: exceeded ' + maxRequests + ' requests — discovery is running away');
    const response = await get(origin, path, acceptEncoding);
    seen.set(path, response);
    if (response.status !== 200) continue;
    const isText = /text|javascript|json|svg|xml/.test(response.type) || /\.(m?js|css|html?|json)$/i.test(path);
    if (!isText) continue;
    const kind = kindOf(path, response.type);
    for (const spec of specsFrom(kind, response.body.toString('utf8'))) {
      if (/^(?:data:|blob:|about:|#)/i.test(spec)) { unfollowed.push({from: path, spec, reason: 'non-http-scheme'}); continue; }
      let url;
      try { url = new URL(spec, origin + path); } catch { unfollowed.push({from: path, spec, reason: 'unparseable'}); continue; }
      if (url.origin !== new URL(origin).origin) { unfollowed.push({from: path, spec, reason: 'off-origin'}); continue; }
      if (!FOLLOWABLE.test(url.pathname) && !url.pathname.endsWith('/')) { unfollowed.push({from: path, spec: url.pathname, reason: 'names-no-served-asset-extension'}); continue; }
      const key = url.pathname;
      if (!seen.has(key)) queue.push(key);
    }
  }
  const resources = [...seen.values()];
  const ok = resources.filter(resource => resource.status === 200);
  const encodings = {};
  for (const resource of ok) encodings[resource.encoding || 'identity'] = (encodings[resource.encoding || 'identity'] ?? 0) + 1;
  const total = (list, key) => list.reduce((sum, item) => sum + item[key], 0);
  return {
    schema: 'zarc-studio.first-load-census/1',
    origin,
    entry,
    acceptEncoding: acceptEncoding || 'identity',
    requests: resources.length,
    served: ok.length,
    failed: resources.filter(resource => resource.status !== 200).map(resource => ({path: resource.path, status: resource.status})),
    transferBytes: total(ok, 'wireBytes'),
    decodedBytes: total(ok, 'decodedBytes'),
    encodingCounts: encodings,
    compressedTransfers: ok.filter(resource => resource.encoding).length,
    largest: ok.slice().sort((a, b) => b.wireBytes - a.wireBytes).slice(0, 10).map(resource => ({path: resource.path, wireBytes: resource.wireBytes, decodedBytes: resource.decodedBytes, encoding: resource.encoding || 'identity', type: resource.type})),
    resources: ok.map(resource => ({path: resource.path, wireBytes: resource.wireBytes, decodedBytes: resource.decodedBytes, encoding: resource.encoding || 'identity', type: resource.type})),
    unfollowed: unfollowed.slice(0, 40),
    unfollowedCount: unfollowed.length,
    scopeNote: 'Body bytes as received over loopback; HTTP header bytes excluded. Static reference graph, not a rendered-DOM census.',
  };
}

function freePort() {
  return new Promise((solvePort, rejectPort) => {
    const server = net.createServer();
    server.on('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      server.close(() => solvePort(port));
    });
  });
}

async function waitFor(origin, tries = 60) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try { const response = await fetch(origin + '/'); if (response.status < 500) { await response.arrayBuffer(); return true; } } catch { /* not listening yet */ }
    await new Promise(done => setTimeout(done, 250));
  }
  throw new Error('census: server at ' + origin + ' never answered');
}

async function withServer(flavour, run) {
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const spec = flavour === 'python'
    ? {command: process.platform === 'win32' ? 'python' : 'python3', args: ['-m', 'http.server', String(port), '--bind', '127.0.0.1']}
    : {command: process.execPath, args: [resolve(REPO_ROOT, 'tools', 'serve.mjs'), String(port), '--quiet']};
  const child = spawn(spec.command, spec.args, {cwd: REPO_ROOT, stdio: 'ignore', windowsHide: true});
  try {
    const exited = new Promise((solveExit, rejectExit) => child.on('exit', code => rejectExit(new Error('census: server exited with ' + code))));
    await Promise.race([waitFor(origin), exited]);
    return await run(origin);
  } finally {
    child.kill();
    await new Promise(done => setTimeout(done, 150));
  }
}

function summarise(label, census) {
  const encodings = Object.entries(census.encodingCounts).map(([key, value]) => `${key}:${value}`).join(' ');
  return `${label}: ${census.requests} unique GETs, ${census.transferBytes} B transferred, encodings {${encodings}}, non-200 ${census.failed.length}`;
}

export async function compare({server = 'serve', root = REPO_ROOT} = {}) {
  return withServer(server, async origin => {
    const identity = await runCensus({origin});
    const gzip = await runCensus({origin, acceptEncoding: 'gzip'});
    const brotli = await runCensus({origin, acceptEncoding: 'gzip, deflate, br'});
    return {origin, server, identity, gzip, brotli, lines: [
      summarise(`${server} identity`, identity),
      summarise(`${server} gzip`, gzip),
      summarise(`${server} br-offer`, brotli),
    ]};
  });
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const args = process.argv.slice(2);
  const flag = name => { const hit = args.find(token => token.startsWith('--' + name + '=')); return hit ? hit.split('=').slice(1).join('=') : null; };
  const jsonPath = flag('json');
  const origin = flag('origin');
  try {
    let result;
    if (origin) {
      const census = await runCensus({origin, acceptEncoding: flag('accept-encoding') ?? ''});
      result = {censuses: {[origin]: census}, lines: [summarise(origin, census)]};
    } else {
      const flavours = (flag('with-server') ?? 'python,serve').split(',').filter(Boolean);
      const runs = [];
      for (const flavour of flavours) runs.push(await compare({server: flavour.trim()}));
      result = {runs, lines: runs.flatMap(run => run.lines)};
    }
    process.stdout.write(result.lines.join('\n') + '\n');
    if (jsonPath) { writeFileSync(jsonPath, JSON.stringify(result, null, 1)); process.stdout.write('census JSON: ' + jsonPath + '\n'); }
  } catch (error) {
    process.stderr.write('first-load-census: ' + String(error.stack ?? error) + '\n');
    process.exit(1);
  }
}
