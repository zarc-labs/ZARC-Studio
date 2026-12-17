/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-24: browser-workspace startup timer. Measures the real studio
   workspace startup marks ('studio-interactive-ready', 'studio-renderer-ready')
   in headless Chromium against a local static server, with a 60 s timeout guard
   per run (the same guard discipline as tools/wp09-native-host-benchmark.mjs).
   Honest scope: browser-navigation-relative marks on this host, labelled
   measured-in-this-environment; never reference-hardware or ECU qualification.
   Requires Playwright (the dependency tools/browser-smoke.mjs already uses);
   when it is absent the tool refuses loudly instead of inventing a number. */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const STARTUP_TIMEOUT_MS = 60000;
const MIME = Object.freeze({ '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' });

// Static server with the same local-origin discipline as the repo's browser
// tools: bound to 127.0.0.1, repository-rooted (like `npm start`), refusing
// traversal, dot-directories and node_modules except the admitted Babylon UMD.
function createStaticServer() {
 return createServer(async (req, res) => {
  try {
   const url = new URL(req.url ?? '/', 'http://127.0.0.1');
   let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
   if (path === '' || path === 'index.html') path = 'index.html';
   const segments = path.split('/');
   if (segments.some(s => s.startsWith('.') || s === '..')) { res.writeHead(403); res.end('forbidden'); return; }
   if (segments[0] === 'node_modules' && segments[1] !== 'babylonjs') { res.writeHead(404); res.end('not-admitted'); return; }
   const file = join(ROOT, path);
   const info = await stat(file).catch(() => null);
   if (!info?.isFile()) { res.writeHead(404); res.end('not-found'); return; }
   const body = await readFile(file);
   res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
   res.end(body);
  } catch { res.writeHead(500); res.end('server-error'); }
 });
}

async function measureStartup(chromium, origin, timeoutMs) {
 const browser = await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage'] });
 try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message ?? e)));
  const external = [];
  await page.route('**/*', route => {
   const url = new URL(route.request().url());
   if (url.origin === origin || url.protocol === 'blob:' || url.protocol === 'data:') return route.continue();
   external.push(url.origin);
   return route.abort();
  });
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  // 60 s timeout guard per run, exactly as the native-host benchmark discipline.
  const marks = await page.waitForFunction(() => {
   const interactive = performance.getEntriesByName('studio-interactive-ready').at(-1)?.startTime ?? null;
   const renderer = performance.getEntriesByName('studio-renderer-ready').at(-1)?.startTime ?? null;
   return interactive !== null && renderer !== null ? { interactive, renderer } : false;
  }, null, { timeout: timeoutMs }).then(h => h.jsonValue()).catch(error => { throw Error('Startup marks did not appear within the ' + timeoutMs + ' ms guard: ' + (error?.message ?? error)); });
  const nav = await page.evaluate(() => {
   const t = performance.getEntriesByType('navigation')[0];
   return t ? { domContentLoadedMs: t.domContentLoadedEventEnd, loadEventMs: t.loadEventEnd, responseEndMs: t.responseEnd } : null;
  });
  const rendererState = await page.locator('#renderState').textContent().catch(() => null);
  await page.close();
  return { marks, navigation: nav, rendererState, pageErrors: errors, externalRequests: external };
 } finally {
  await browser.close().catch(() => {});
 }
}

export async function runStartupBenchmark({ repetitions = 3, timeoutMs = STARTUP_TIMEOUT_MS } = {}) {
 if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 10) throw Error('Invalid repetition count (bounded 1-10)');
 if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000) throw Error('Invalid timeout guard');
 let chromium;
 try { ({ chromium } = await import('playwright')); }
 catch { throw Error('Playwright is not installed in this checkout (the dependency tools/browser-smoke.mjs already requires). Install it and a browser build before running the startup benchmark; this tool refuses loudly instead of inventing a number.'); }
 const server = createStaticServer();
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const origin = 'http://127.0.0.1:' + server.address().port;
 const runs = [];
 try {
  for (let index = 0; index < repetitions; index++) runs.push(await measureStartup(chromium, origin, timeoutMs));
 } finally {
  await new Promise(resolve => server.close(resolve));
 }
 const sorted = list => [...list].sort((a, b) => a - b);
 const median = list => sorted(list)[Math.ceil(list.length / 2) - 1];
 const interactiveMs = runs.map(r => r.marks.interactive);
 const rendererMs = runs.map(r => r.marks.renderer);
 return {
  schema: 'zarc.studio-w6-startup/1', basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  origin, repetitions, timeoutGuardMs: timeoutMs,
  interactiveReadyMs: { samples: interactiveMs, medianMs: median(interactiveMs), maxMs: sorted(interactiveMs).at(-1) },
  rendererReadyMs: { samples: rendererMs, medianMs: median(rendererMs), maxMs: sorted(rendererMs).at(-1) },
  runs: runs.map(r => ({ navigation: r.navigation, rendererState: r.rendererState, pageErrors: r.pageErrors, externalRequests: r.externalRequests })),
  caveat: 'Browser-navigation-relative startup marks on this host under headless Chromium; renderer state may report software rasterization or fallback. Not reference-hardware, GPU or ECU qualification, and not a portable benchmark.',
 };
}

async function main() {
 const args = process.argv.slice(2);
 const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
 const report = await runStartupBenchmark({ repetitions: read('--repetitions', 3), timeoutMs: read('--timeout-ms', STARTUP_TIMEOUT_MS) });
 const text = JSON.stringify(report, null, 2) + '\n';
 const outIndex = args.indexOf('--out');
 if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
 else process.stdout.write(text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
 main().catch(error => { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; });
}