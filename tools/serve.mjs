// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* S2-006: compression-capable static development server for the documented
   loopback port.

   The documented default (`npm start`) is `python -m http.server 8760
   --bind 127.0.0.1`. That handler never compresses: it answers
   `Accept-Encoding: gzip` with the full on-disk body, so the first load of
   `index.html` transfers the whole browser module graph uncompressed. This
   server serves the SAME tree over the SAME loopback port and adds content
   negotiation, so the same first load transfers the gzip/brotli body instead.

   Contract, all of it measured by tests/dev-server-compression.test.mjs:
   - Serves the repository root (the directory `python -m http.server` is
     started in), so `node_modules/babylonjs/babylon.js` and every studio/lab/
     core module resolve exactly as they do under the Python handler.
   - Sets `Content-Encoding` ONLY when the client offered it. A client that
     sends no `Accept-Encoding` gets identity bytes.
   - Keeps correct `Content-Type` for .mjs/.js/.css/.html/.json (and the rest
     of the served extensions), independent of the compression state.
   - Refuses path traversal: containment is lexical on the decoded URL path,
     the same model the Python handler uses, so the `node_modules` junction in
     a development checkout keeps serving while `..`, encoded `..`, NUL bytes
     and absolute-path sneaks are refused with 404/400.
   - Prints the compression state it served, one line per response, and names
     it in the `X-ZARC-Dev-Compression` header so a browser gate can assert it.
   - Binds loopback only and refuses a non-loopback `--bind`, because the
     documented rule is "never widen --bind".
   Zero new dependencies: node builtins only.

   Usage: node tools/serve.mjs [port] [--bind 127.0.0.1] [--root DIR]
          [--compression gzip|br|off] [--quiet]
*/
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile, stat, readdir} from 'node:fs/promises';
import {dirname, extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync, brotliCompressSync, constants as zlibConstants} from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..');
const DEFAULT_PORT = 8760;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const GZIP_LEVEL = 9;
const BROTLI_QUALITY = 5;
// Cached encoded bodies are a development convenience; the cap keeps a long
// session bounded even though the served tree contains a 6.8 MB engine bundle.
const CACHE_BUDGET_BYTES = 96 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.dbc': 'text/plain; charset=utf-8',
  '.arxml': 'application/xml; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.pdf': 'application/pdf',
};
const TEXTUAL = /^(?:text\/|application\/(?:json|x-ndjson|xml|javascript)|image\/svg\+xml)/;
const COMPRESSIBLE_EXT = new Set(['.mjs', '.cjs', '.js', '.css', '.html', '.json', '.jsonl', '.map', '.xml', '.svg', '.txt', '.md', '.csv', '.dbc', '.gltf']);

export function contentTypeFor(path) {
  return MIME[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

export function isCompressible(path, mime = contentTypeFor(path)) {
  return TEXTUAL.test(mime) || COMPRESSIBLE_EXT.has(extname(path).toLowerCase());
}

/* Pick an encoding from the client's offer. Empty string means identity. Brotli
   wins when offered because the served set is text and it is smaller; a client
   that only lists gzip never sees brotli. A forced --compression choice is still
   content negotiation: it serves that encoding only when the client offered it,
   so a br-only client is never handed gzip. */
export function negotiateEncoding(acceptEncoding, preference = 'auto') {
  if (preference === 'off') return '';
  const offer = String(acceptEncoding ?? '').toLowerCase()
    .split(',')
    .map(token => token.trim().split(';')[0].trim())
    .filter(Boolean);
  if (preference === 'gzip' || preference === 'br') return offer.includes(preference) ? preference : '';
  if (offer.includes('br')) return 'br';
  if (offer.includes('gzip')) return 'gzip';
  return '';
}

/* Lexical containment only. realpath() would reject the node_modules junction a
   development checkout points outside the worktree, which the Python handler
   happily serves; the security model here is the documented loopback-only one,
   plus a hard refusal of every escape attempt in the URL itself. */
export function safeJoin(root, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return {error: 'bad-percent-encoding'}; }
  if (decoded.includes('\0')) return {error: 'nul-in-path'};
  const windows = /^[a-zA-Z]:[\\/]/.test(decoded);
  if (windows) return {error: 'absolute-path-in-url'};
  const segments = decoded.split(/[\\/]/).filter(Boolean);
  const clean = [];
  for (const segment of segments) {
    if (segment === '.') continue;
    if (segment === '..') return {error: 'path-traversal'};
    if (/[<>|:*?"\0]/.test(segment)) return {error: 'rejected-character-in-segment'};
    clean.push(segment);
  }
  const target = resolve(root, ...clean);
  const within = target === resolve(root) || target.startsWith(resolve(root) + sep);
  if (!within) return {error: 'escapes-root'};
  return {target, segments: clean};
}

function etagFor(size, mtimeMs, encoding) {
  return 'W/"' + createHash('sha1').update([size, mtimeMs, encoding].join('|')).digest('hex').slice(0, 24) + '"';
}

function encode(body, encoding) {
  if (encoding === 'gzip') return gzipSync(body, {level: GZIP_LEVEL});
  return brotliCompressSync(body, {params: {[zlibConstants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY}});
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[character]));
}

function directoryListing(requested, entries) {
  const rows = entries
    .slice()
    .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
    .map(entry => `<li><a href="${escapeHtml(entry.name)}${entry.dir ? '/' : ''}">${escapeHtml(entry.name)}${entry.dir ? '/' : ''}</a>${entry.dir ? '' : ` (${entry.size} bytes)`}</li>`)
    .join('\n');
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>Directory listing for ${escapeHtml(requested)}</title></head>\n<body><h1>Directory listing for ${escapeHtml(requested)}</h1>\n<ul>\n${rows}\n</ul></body></html>\n`;
}

/* One request handler, exported so a test can drive it without a socket. */
export function createDevHandler(options = {}) {
  const root = resolve(options.root ?? REPO_ROOT);
  const preference = options.compression ?? 'auto';
  const log = options.log ?? (() => {});
  const cache = new Map();
  let cacheBytes = 0;
  const remember = (key, body) => {
    if (cacheBytes + body.length > CACHE_BUDGET_BYTES) { cache.clear(); cacheBytes = 0; }
    cache.set(key, body);
    cacheBytes += body.length;
    return body;
  };
  const recall = key => cache.get(key);

  return async function handle(request, response) {
    const method = request.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      response.writeHead(405, {'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD'});
      response.end(method === 'HEAD' ? undefined : 'method not allowed\n');
      return;
    }
    const rawUrl = (request.url ?? '/').split('?')[0].split('#')[0];
    const joined = safeJoin(root, rawUrl);
    if (joined.error) {
      log({method, path: rawUrl, status: 400, encoding: 'none', note: joined.error});
      response.writeHead(400, {'Content-Type': 'text/plain; charset=utf-8'});
      response.end(method === 'HEAD' ? undefined : 'bad request: ' + joined.error + '\n');
      return;
    }
    let statEntry;
    try { statEntry = await stat(joined.target); } catch { statEntry = null; }
    if (statEntry?.isDirectory()) {
      if (!rawUrl.endsWith('/')) {
        const location = rawUrl.replace(/\/+$/, '') + '/';
        response.writeHead(301, {Location: location});
        response.end();
        log({method, path: rawUrl, status: 301, encoding: 'none', note: 'directory-redirect'});
        return;
      }
      try {
        // Same precedence as the Python handler: a directory that carries index.html serves it.
        let indexFile = null;
        try { const s = await stat(join(joined.target, 'index.html')); if (s.isFile()) indexFile = {statEntry: s, body: await readFile(join(joined.target, 'index.html'))}; } catch { indexFile = null; }
        if (indexFile) {
          send({
            response, method, request, rawUrl: rawUrl + 'index.html', path: join(joined.target, 'index.html'),
            mime: contentTypeFor('index.html'), body: indexFile.body, log, remember, recall, preference,
            statKey: rawUrl + 'index.html:' + indexFile.statEntry.size + ':' + Math.round(indexFile.statEntry.mtimeMs),
            mtimeMs: Math.round(indexFile.statEntry.mtimeMs),
          });
          return;
        }
        const names = await readdir(joined.target);
        const entries = await Promise.all(names.map(async name => {
          try { const s = await stat(join(joined.target, name)); return {name, dir: s.isDirectory(), size: s.size}; }
          catch { return {name, dir: false, size: 0}; }
        }));
        const listing = Buffer.from(directoryListing(rawUrl, entries), 'utf8');
        send({response, method, request, rawUrl, path: joined.target, mime: 'text/html; charset=utf-8', body: listing, log, remember, recall, preference, statKey: rawUrl + ':listing:' + entries.length, mtimeMs: Date.now()});
        return;
      } catch {
        response.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
        response.end(method === 'HEAD' ? undefined : 'not found\n');
        log({method, path: rawUrl, status: 404, encoding: 'none', note: 'directory-unreadable'});
        return;
      }
    }
    if (!statEntry?.isFile()) {
      response.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
      response.end(method === 'HEAD' ? undefined : 'not found\n');
      log({method, path: rawUrl, status: 404, encoding: 'none', note: 'missing'});
      return;
    }
    let body;
    try { body = await readFile(joined.target); }
    catch (error) {
      response.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'});
      response.end(method === 'HEAD' ? undefined : 'read failed\n');
      log({method, path: rawUrl, status: 500, encoding: 'none', note: String(error.code ?? error.message)});
      return;
    }
    send({
      response, method, request, rawUrl, path: joined.target, mime: contentTypeFor(joined.target), body, log, remember, recall, preference,
      statKey: rawUrl + ':' + statEntry.size + ':' + Math.round(statEntry.mtimeMs),
      mtimeMs: Math.round(statEntry.mtimeMs),
    });
  };
}

function send(context) {
  const {response, method, request, rawUrl, path, mime, body, log, remember, recall, preference, statKey, mtimeMs} = context;
  const offered = negotiateEncoding(request.headers['accept-encoding'], preference);
  const wantEncoding = offered && isCompressible(path, mime) ? offered : '';
  // Only advertise what fits: a compressed body larger than the original would be a regression.
  let encoding = '';
  let payload = body;
  if (wantEncoding) {
    const hit = recall(statKey + ':' + wantEncoding);
    const compressed = hit ?? remember(statKey + ':' + wantEncoding, encode(body, wantEncoding));
    if (compressed.length < body.length) { encoding = wantEncoding; payload = compressed; }
  }
  const tag = etagFor(body.length, mtimeMs ?? 0, encoding || 'identity');
  const headers = {
    'Content-Type': mime,
    'Content-Length': String(payload.length),
    'Cache-Control': 'no-cache',
    Vary: 'Accept-Encoding',
    ETag: tag,
    'X-ZARC-Dev-Server': 'tools/serve.mjs',
    'X-ZARC-Dev-Compression': encoding || 'identity',
  };
  if (encoding) headers['Content-Encoding'] = encoding;
  if (request.headers['if-none-match'] === tag) {
    response.writeHead(304, {ETag: tag, Vary: 'Accept-Encoding', 'Cache-Control': 'no-cache', 'X-ZARC-Dev-Server': 'tools/serve.mjs', 'X-ZARC-Dev-Compression': encoding || 'identity'});
    response.end();
    log({method, path: rawUrl, status: 304, encoding: encoding || 'identity', diskBytes: body.length, wireBytes: 0, type: mime});
    return;
  }
  response.writeHead(200, headers);
  response.end(method === 'HEAD' ? undefined : payload);
  log({method, path: rawUrl, status: 200, encoding: encoding || 'identity', diskBytes: body.length, wireBytes: payload.length, type: mime});
}

export function parseArgs(argv) {
  const out = {port: DEFAULT_PORT, bind: '127.0.0.1', root: REPO_ROOT, compression: 'auto', quiet: false, help: false};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => { index += 1; const value = argv[index]; if (value === undefined) throw new Error('serve: ' + token + ' needs a value'); return value; };
    if (token === '--port') out.port = Number(next());
    else if (token === '--bind') out.bind = next();
    else if (token === '--root') out.root = resolve(next());
    else if (token === '--compression') out.compression = next();
    else if (token === '--quiet') out.quiet = true;
    else if (token === '--help' || token === '-h') out.help = true;
    else if (/^\d+$/.test(token)) out.port = Number(token);
    else throw new Error('serve: unknown argument ' + token);
  }
  if (!Number.isSafeInteger(out.port) || out.port < 0 || out.port > 65535) throw new Error('serve: invalid port ' + out.port);
  if (!['auto', 'gzip', 'br', 'off'].includes(out.compression)) throw new Error('serve: --compression must be auto, gzip, br or off');
  return out;
}

export function startServer(options = {}) {
  const settings = {root: REPO_ROOT, bind: '127.0.0.1', port: DEFAULT_PORT, compression: 'auto', quiet: false, ...options};
  if (!LOOPBACK_HOSTS.has(settings.bind)) {
    throw new Error('serve: refusing to bind ' + settings.bind + ' — this server exposes every file under its root and is documented as loopback-only');
  }
  const describe = entry => {
    if (settings.quiet) return;
    if (entry.status === 200) {
      const saved = entry.diskBytes && entry.wireBytes ? ` ${entry.diskBytes} -> ${entry.wireBytes} B (${(100 - (100 * entry.wireBytes / entry.diskBytes)).toFixed(1)}% less)` : '';
      process.stdout.write(`GET ${entry.path} ${entry.status} ${entry.encoding}${saved}\n`);
      return;
    }
    process.stdout.write(`${entry.method} ${entry.path} ${entry.status} ${entry.encoding}${entry.note ? ' (' + entry.note + ')' : ''}\n`);
  };
  const server = createServer(createDevHandler({root: settings.root, compression: settings.compression, log: describe}));
  return {server, settings};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let settings;
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.help) {
      process.stdout.write('usage: node tools/serve.mjs [port] [--bind 127.0.0.1] [--root DIR] [--compression auto|gzip|br|off] [--quiet]\n');
      process.exit(0);
    }
    settings = parsed;
  } catch (error) { process.stderr.write(String(error.message) + '\n'); process.exit(2); }
  let handle;
  try { handle = startServer(settings); } catch (error) { process.stderr.write(String(error.message) + '\n'); process.exit(1); }
  handle.server.listen(handle.settings.port, handle.settings.bind, () => {
    const address = handle.server.address();
    process.stdout.write(`ZARC dev server: http://${handle.settings.bind}:${address.port}/ root=${handle.settings.root} compression=${handle.settings.compression}\n`);
    process.stdout.write('Serves the whole checkout like `python -m http.server` does — loopback-only, synthetic files only.\n');
    process.stdout.write('WP11-5: this is the compressing stand-in for the documented start path. Started on the\n'
      + '           documented port it answers the documented URL (http://127.0.0.1:8760/) with the same\n'
      + '           tree and the same module routes, and adds Content-Encoding when the client offers one.\n'
      + '           `npm start` still names the Python handler at this revision; package.json is outside this\n'
      + '           lane, so the one-line switch is recorded as a NEEDS-INTEGRATION act, not assumed.\n');
  });
  handle.server.on('error', error => { process.stderr.write('dev server: ' + String(error.message) + '\n'); process.exit(1); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => handle.server.close(() => process.exit(0)));
}
