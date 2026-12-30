// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Genesis L8: real product capture for the served Studio workspace.
   Directive §11 asks for actual product screenshots, clearly separated from concept artwork, and for a
   performance assessment on a named reference machine. §13 asks that the local-first and provenance
   product targets (T1, T2, T6) be measured rather than asserted.

   This tool does all four with ONE instrument, because they all need the same thing: a real browser
   engine pointed at the served application.

   Zero new dependencies. Node builtins only. The browser is discovered on the host, never downloaded:
   the repository does not admit `playwright` as a dependency (see tools/licence-policy.mjs, which records
   it as "planned, not installed"), so this harness speaks the Chrome DevTools Protocol directly over the
   WebSocket that Node ships as a global. That keeps the capture path reproducible from a clean clone on
   any host that has Chrome, Edge or a Playwright-cached Chromium, without adding a dependency or a lockfile.

   Honesty contract, enforced in code:
   - Every artefact records the Studio revision, the exact server and browser commands, the viewport, the
     UTC timestamp and a SHA-256, so a reader can re-run it or reject it.
   - The renderer is MEASURED per run from WEBGL_debug_renderer_info and classified software vs
     hardware-backed. A software-rendered number is never written as hardware-accelerated qualification.
   - Anything a headless run cannot observe is written as null with a `reason`, never estimated.
   - `qualification` is always an internal-engineering value. Nothing here is independent review.
   - If no browser is present the tool exits 2 with the remedy and writes NOTHING. It does not fall back
     to generated artwork, because a generated mockup presented as a product screenshot is fabrication.
*/
import {spawn, execFileSync} from 'node:child_process';
import {mkdirSync, writeFileSync, readdirSync, existsSync, rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, dirname, resolve} from 'node:path';
import {tmpdir, cpus, totalmem, release as release$} from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = process.env.ZARC_CAPTURE_OUT || 'evidence/product-screenshots';
const VIEWPORT = (process.env.ZARC_CAPTURE_VIEWPORT || '1600x1000').split('x').map((n) => parseInt(n, 10));
const SETTLE_MS = Number(process.env.ZARC_CAPTURE_SETTLE_MS || 1200);
const QUALIFICATION = 'internal-engineering-observation';

/* ---------- browser discovery (host only, never a download) ---------- */
/* Preference order matters as much as presence. A Playwright `chrome-headless-shell` build is a trimmed
   shell: it is a valid capture engine but `--version` on it can block, and it lacks the full browser's
   flag surface, so a full browser build is always preferred when one exists. Measured on the reference
   host: a `chromium_headless_shell` first pick stalled the harness before any output. */
const KIND_RANK = {env: 0, chrome: 1, edge: 1, chromium: 1, path: 2, 'playwright-chromium': 3, 'playwright-headless-shell': 4};
const CANDIDATE_DIRS = [
  process.env.LOCALAPPDATA + '/ms-playwright',
  (process.env.HOME || process.env.USERPROFILE || '') + '/.cache/ms-playwright',
  process.env['ProgramFiles'] + '/Google/Chrome/Application',
  process.env['ProgramFiles(x86)'] + '/Google/Chrome/Application',
  process.env['ProgramFiles'] + '/Microsoft/Edge/Application',
  process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application',
];
function browserVersion(bin) {
  try { return execFileSync(bin, ['--version'], {encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore']}).trim(); }
  catch { return 'unknown'; }
}
function discoverBrowser() {
  const found = [];
  const seen = new Set();
  const push = (bin, kind) => {
    if (!bin || !existsSync(bin) || seen.has(bin)) return;
    seen.add(bin); found.push({path: bin, kind, version: browserVersion(bin)});
  };
  if (process.env.ZARC_STUDIO_BROWSER) push(resolve(process.env.ZARC_STUDIO_BROWSER), 'env');
  // Playwright-cached Chromium next: it is the same engine family the browser gates use, so the capture
  // matches the gate's rendering instead of a vendor build with its own flags.
  for (const dir of CANDIDATE_DIRS) {
    if (!dir || !existsSync(dir)) continue;
    let dirs = [];
    try { dirs = readdirSync(dir); } catch { continue; }
    for (const name of dirs.sort().reverse()) {
      push(join(dir, name, 'chrome-win64', 'chrome.exe'), 'playwright-chromium');
      push(join(dir, name, 'chrome-linux', 'chrome'), 'playwright-chromium');
    }
    for (const name of dirs.sort().reverse()) {
      push(join(dir, name, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'), 'playwright-headless-shell');
      push(join(dir, name, 'chrome-linux', 'headless_shell'), 'playwright-headless-shell');
    }
    push(join(dir, 'chromium', 'chrome'), 'playwright-chromium');
  }
  for (const dir of CANDIDATE_DIRS.slice(2)) {
    push(join(dir, 'chrome.exe'), 'chrome'); push(join(dir, 'msedge.exe'), 'edge');
    push(join(dir, 'chromium'), 'chromium'); push(join(dir, 'google-chrome'), 'chrome');
  }
  for (const name of ['chrome', 'msedge', 'chromium', 'google-chrome']) {
    try { push(execFileSync('where', [name], {encoding: 'utf8', timeout: 8000}).split(/\r?\n/)[0].trim(), 'path'); } catch { /* not on PATH */ }
  }
  return found.sort((a, b) => (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9));
}
/* ---------- minimal CDP client over Node's global WebSocket ---------- */
class CDP {
  constructor(ws) { this.ws = ws; this.next = 1; this.pending = new Map(); this.listeners = []; this.ws.onmessage = (e) => this._recv(JSON.parse(e.data)); }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(Error('CDP websocket connect failed')); });
    ws.onmessage = () => {};
    return new CDP(ws);
  }
  _recv(m) {
    if (m.id && this.pending.has(m.id)) { const {res, rej} = this.pending.get(m.id); this.pending.delete(m.id); m.error ? rej(Error(m.method + ': ' + m.error.message)) : res(m.result); return; }
    if (m.method) for (const l of this.listeners) l(m);
  }
  send(method, params = {}, sessionId) {
    const id = this.next++;
    return new Promise((res, rej) => { this.pending.set(id, {res, rej}); this.ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})})); });
  }
  on(fn) { this.listeners.push(fn); }
  close() { try { this.ws.close(); } catch { /* already gone */ } }
}

/* ---------- static server: the documented product entrypoint ---------- */
function startServer(port) {
  return new Promise((res, rej) => {
    let child, cmd;
    const python = (() => { try { execFileSync('python', ['--version'], {stdio: 'ignore'}); return 'python'; } catch { try { execFileSync('python3', ['--version'], {stdio: 'ignore'}); return 'python3'; } catch { return null; } } })();
    if (python) { cmd = [python, ['-m', 'http.server', String(port), '--bind', '127.0.0.1']]; }
    else { cmd = [process.execPath, [join(ROOT, 'tools', 'serve.mjs'), String(port)]]; }
    child = spawn(cmd[0], cmd[1], {cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe']});
    const timer = setTimeout(() => rej(Error('server did not answer on port ' + port)), 15000);
    const probe = setInterval(async () => {
      try { const r = await fetch('http://127.0.0.1:' + port + '/index.html', {signal: AbortSignal.timeout(2000)});
        if (r.ok) { clearInterval(timer); clearInterval(probe); res({child, command: [cmd[0], ...cmd[1]].join(' '), kind: python ? 'python-http.server' : 'node-serve.mjs'}); }
      } catch { /* not up yet */ }
    }, 250);
  });
}

/* ---------- PNG helpers ---------- */
function pngDims(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)};
}
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/* ---------- in-page probes ---------- */
const PROBE = `(() => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const paint = performance.getEntriesByType('paint');
  const fcp = paint.find(p => p.name === 'first-contentful-paint');
  let gl = null, renderer = null, vendor = null, unmasked = null, hw = null;
  try {
    const c = document.createElement('canvas');
    gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) { unmasked = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL); vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL); }
      renderer = gl.getParameter(gl.RENDERER);
      hw = unmasked ? !/swiftshader|llvmpipe|software|basic render/i.test(unmasked) : null;
    }
  } catch (e) { gl = null; }
  const pages = [...document.querySelectorAll('[data-page]')].map(p => p.dataset.page);
  const visible = [...document.querySelectorAll('[data-page]:not([hidden])')].map(p => p.dataset.page);
  const labelled = document.querySelectorAll('[data-provenance]').length;
  /* T2 has to be measured on what is on screen. Every section stays in the DOM and is only hidden, so a
     document-wide count is a constant (measured: 30 on every workspace) and proves nothing per view. Scope
     the count to the visible page, and count the data-bearing containers that carry NO label. */
  const vis = [...document.querySelectorAll('[data-page]:not([hidden])')];
  const inView = vis.flatMap(p => [...p.querySelectorAll('[data-provenance]')]);
  const dataBearing = vis.flatMap(p => [...p.querySelectorAll('pre, table, .metric-grid, [id$="Result"], [id$="Rows"], [id$="Status"]')]);
  const unlabelled = dataBearing.filter(e => !e.hasAttribute('data-provenance') && !e.closest('[data-provenance]'));
  return {
    readyState: document.readyState, title: document.title, url: location.href,
    nav: {domContentLoaded: nav.domContentLoadedEventEnd || null, loadEvent: nav.loadEventEnd || null,
          responseEnd: nav.responseEnd || null, domComplete: nav.domComplete || null},
    firstContentfulPaintMs: fcp ? fcp.startTime : null,
    marks: performance.getEntriesByType('mark').map(m => ({name: m.name, at: m.startTime})),
    resourceCount: performance.getEntriesByType('resource').length,
    memory: performance.memory ? {usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize, jsHeapSizeLimit: performance.memory.jsHeapSizeLimit} : null,
    webgl: {available: !!gl, renderer, unmaskedRenderer: unmasked, unmaskedVendor: vendor, hardwareBacked: hw},
    devicePixelRatio: devicePixelRatio, userAgent: navigator.userAgent,
    pages, visiblePages: visible, provenanceLabelledElements: labelled,
    inViewLabelled: inView.length, inViewDataBearing: dataBearing.length, inViewUnlabelled: unlabelled.length,
    unlabelledSample: unlabelled.slice(0, 6).map(e => (e.id || e.className || e.tagName) + ''),
    navButtons: document.querySelectorAll('#nav [data-page-id]').length
  };
})()`;

/* One rAF-second gives a real frame-rate sample; event timings give real input durations. */
const FRAME_SAMPLE = `(async (ms) => {
  const t = []; let last = performance.now(); const start = last;
  await new Promise(res => { const step = () => { const n = performance.now(); t.push(n - last); last = n;
    if (n - start < ms) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
  const sorted = t.slice(1).sort((a,b) => a-b);
  return {frames: t.length, windowMs: ms, meanFrameMs: t.length ? +(t.slice(1).reduce((a,b)=>a+b,0)/Math.max(1,t.length-1)).toFixed(2) : null,
    medianFrameMs: sorted.length ? +sorted[Math.floor(sorted.length/2)].toFixed(2) : null,
    p95FrameMs: sorted.length ? +sorted[Math.floor(sorted.length*0.95)].toFixed(2) : null,
    longestFrameMs: sorted.length ? +sorted[sorted.length-1].toFixed(2) : null};
})(${1000})`;

async function main() {
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: ROOT, encoding: 'utf8'}).trim();
  const browsers = discoverBrowser();
  if (!browsers.length) {
    console.error('product capture: no Chrome, Edge or Playwright-cached Chromium found on this host.');
    console.error('This harness deliberately does NOT download a browser and does NOT substitute generated');
    console.error('artwork. Install one, or point ZARC_STUDIO_BROWSER at a binary, then re-run:');
    console.error('  node tools/genesis-product-capture.mjs');
    console.error('Nothing was written.');
    process.exit(2);
  }
  const browser = browsers[0];
  console.log('capture browser: ' + browser.kind + ' ' + browser.version + '\n  at ' + browser.path);

  const profile = join(tmpdir(), 'zarc-capture-' + Date.now());
  const flags = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
    '--window-size=' + VIEWPORT[0] + ',' + VIEWPORT[1],
    // Permitting the software rasteriser is a HOST LIMITATION, recorded in the manifest. It is not a
    // rendering-quality setting: without it a GPU-less headless Chrome refuses WebGL entirely.
    '--enable-unsafe-swiftshader'];
  const proc = spawn(browser.path, flags, {stdio: ['ignore', 'pipe', 'pipe']});
  const wsUrl = await new Promise((res, rej) => {
    let buf = ''; const timer = setTimeout(() => rej(Error('browser produced no DevTools endpoint')), 30000);
    proc.stderr.on('data', (d) => { buf += d.toString(); const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(timer); res(m[1]); } });
    proc.on('exit', (c) => { clearTimeout(timer); rej(Error('browser exited ' + c + ' before exposing DevTools: ' + buf.slice(0, 400))); });
  });

  let server = null;
  const port = 8760 + (process.pid % 200);
  try { server = await startServer(port); }
  catch (e) { console.error('capture: could not start the documented static server: ' + e.message); proc.kill(); process.exit(3); }
  const origin = 'http://127.0.0.1:' + port;

  const cdp = await CDP.connect(wsUrl);
  const external = new Map(); const requests = [];
  cdp.on((m) => {
    if (m.method === 'Network.requestWillBeSent') {
      const u = m.params.request.url; requests.push({url: u, type: m.params.request.type, initiator: (m.params.request.initiator || {}).type || null});
      try { const o = new URL(u); if (o.protocol === 'http:' || o.protocol === 'https:') {
        if (o.hostname !== '127.0.0.1' && o.hostname !== 'localhost') external.set(o.origin, (external.get(o.origin) || 0) + 1);
      } } catch { /* data:/blob: are not origins */ }
    }
  });

  const {targetId} = await cdp.send('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await cdp.send('Target.attachToTarget', {targetId, flatten: true});
  for (const d of ['Page', 'Network', 'Runtime', 'Performance']) await cdp.send(d + '.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', {width: VIEWPORT[0], height: VIEWPORT[1], deviceScaleFactor: 1, mobile: false}, sessionId);

  const evalJs = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true}, sessionId);
    if (r.exceptionDetails) throw Error('probe threw: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };

  mkdirSync(join(ROOT, OUT_DIR), {recursive: true});
  const startedAt = new Date().toISOString();

  // Load once to discover the page set from the served document rather than a hardcoded list.
  await cdp.send('Page.navigate', {url: origin + '/index.html'}, sessionId);
  await waitReady(cdp, sessionId);
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  const base = await evalJs(PROBE);
  const pages = base.pages && base.pages.length ? base.pages : [];
  if (!pages.length) { console.error('capture: served document exposed no [data-page] sections; refusing to write an empty manifest.'); process.exit(4); }

  const shots = [];
  /* Workspace switching is driven through the real nav control, not by re-navigating to
     `#workspace=<id>`: the app reads that hash once at startup (studio/app.mjs builds `requestedWorkspace`
     from location.hash on load), so a hash-only navigate leaves the same page on screen. Driving the button
     is both the honest user path and the source of the interaction-latency numbers. */
  const clickNav = async (page) => evalJs(`(() => {
    const b = document.querySelector('#nav [data-page-id="${page}"]');
    if (!b) return 'NO_NAV_BUTTON';
    const t0 = performance.now(); b.click(); const sync = performance.now() - t0;
    return JSON.stringify({clicked: true, synchronousHandlerMs: +sync.toFixed(2)});
  })()`);
  const waitForPage = async (page, budget = 15000) => {
    const until = Date.now() + budget;
    while (Date.now() < until) {
      const vis = await evalJs('[...document.querySelectorAll("[data-page]:not([hidden])")].map(p=>p.dataset.page).join(",")').catch(() => '');
      if (String(vis).split(',').includes(page)) return true;
      await new Promise((r) => setTimeout(r, 150));
    }
    return false;
  };
  for (const page of pages) {
    const click = await clickNav(page);
    const reached = await waitForPage(page);
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    const png = Buffer.from((await cdp.send('Page.captureScreenshot', {format: 'png', clip: {x: 0, y: 0, width: VIEWPORT[0], height: VIEWPORT[1], scale: 1}}, sessionId)).data, 'base64');
    const dims = pngDims(png);
    const file = 'workspace-' + page + '.png';
    writeFileSync(join(ROOT, OUT_DIR, file), png);
    const probe = await evalJs(PROBE);
    const frames = await evalJs(FRAME_SAMPLE).catch(() => null);
    const metrics = (await cdp.send('Performance.getMetrics', {}, sessionId).catch(() => ({metrics: []}))).metrics;
    const pick = (n) => { const m = metrics.find((x) => x.name === n); return m ? m.value : null; };
    const visible = probe.visiblePages || [];
    shots.push({
      workspace: page, url: origin + '/index.html', navigation: JSON.parse(click || 'null'), reachedByNavClick: reached, file,
      bytes: png.length, sha256: sha256(png), pngMagicVerified: !!dims,
      width: dims ? dims.width : null, height: dims ? dims.height : null,
      capturedAt: new Date().toISOString(),
      renderedVisiblePages: visible,
      provenanceLabelledElements: probe.provenanceLabelledElements,
      provenance: {inViewLabelled: probe.inViewLabelled, inViewDataBearing: probe.inViewDataBearing,
        inViewUnlabelled: probe.inViewUnlabelled, unlabelledSample: probe.unlabelledSample},
      navButtons: probe.navButtons,
      firstContentfulPaintMs: probe.firstContentfulPaintMs,
      domContentLoadedMs: probe.nav.domContentLoaded, loadEventMs: probe.nav.loadEvent,
      resourceCount: probe.resourceCount,
      frames,
      cdp: {jsHeapUsedBytes: pick('JSHeapUsedSize'), jsHeapTotalBytes: pick('JSHeapTotalSize'),
        nodes: pick('Nodes'), listeners: pick('JSEventListeners'), layoutCount: pick('LayoutCount'),
        recalcStyleCount: pick('RecalcStyleCount'), scriptDurationS: pick('ScriptDuration'),
        layoutDurationS: pick('LayoutDuration'), taskDurationS: pick('TaskDuration')},
      // A blank capture is a harness failure, not a product screenshot. Reject it here.
      nonBlankCheck: png.length > 5000 ? 'passed' : 'FAILED',
      // Identical bytes across two workspaces means the view never changed — a harness failure too.
      duplicateOfPreviousFrame: shots.length && shots[shots.length - 1].sha256 === sha256(png) ? true : false,
    });
    console.log('  captured ' + page + '  ' + png.length + ' B  ' + (dims ? dims.width + 'x' + dims.height : 'no dims'));
  }

  const renderer = base.webgl || {};
  const host = {
    hostname: (process.env.COMPUTERNAME || process.env.HOSTNAME || 'unknown'),
    platform: process.platform, osRelease: release(), arch: process.arch, node: process.version,
    cpuModel: cpuModel(),
    logicalProcessors: cpus().length,
    cpuModelCount: cpus().filter((c) => c.model === cpus()[0].model).length,
    totalMemoryBytes: totalmem(),
  };

  const manifest = {
    schema: 'zarc-studio.product-capture/1',
    generatedAt: new Date().toISOString(), startedAt,
    qualification: QUALIFICATION,
    classification: 'REAL product capture from a real browser engine — not concept artwork, not a mockup, not generated imagery',
    independent: false,
    studio: {revision, branch: safeGit(['rev-parse', '--abbrev-ref', 'HEAD']), entrypoint: origin + '/index.html',
      documentedDefault: 'npm start -> python -m http.server 8760 --bind 127.0.0.1'},
    server: {command: server.command, kind: server.kind, port, note: 'same static tree as the documented default; ephemeral port to avoid colliding with a live 8760'},
    browser: {kind: browser.kind, version: browser.version, path: browser.path, command: [browser.path, ...flags.filter((f) => !f.includes(profile))].join(' ')},
    viewport: {width: VIEWPORT[0], height: VIEWPORT[1], deviceScaleFactor: 1, devicePixelRatio: base.devicePixelRatio},
    host,
    renderer: {
      webglAvailable: !!renderer.available,
      renderer: renderer.renderer, unmaskedRenderer: renderer.unmaskedRenderer, unmaskedVendor: renderer.unmaskedVendor,
      hardwareBacked: renderer.hardwareBacked,
      classification: renderer.hardwareBacked === true ? 'hardware-backed ANGLE/GL driver observed'
        : renderer.hardwareBacked === false ? 'SOFTWARE rasteriser observed (SwiftShader/llvmpipe) — NOT hardware-accelerated'
        : 'UNKNOWN — renderer string unavailable',
      limitation: 'A software-rasteriser classification means no hardware-accelerated qualification may be drawn from these numbers. --enable-unsafe-swiftshader was passed because a GPU-less headless Chrome otherwise refuses WebGL entirely; that flag permits software WebGL, it does not create a GPU.',
    },
    startup: {firstContentfulPaintMs: base.firstContentfulPaintMs, domContentLoadedMs: base.nav.domContentLoaded,
      loadEventMs: base.nav.loadEvent, responseEndMs: base.nav.responseEnd,
      resourceCount: base.resourceCount, moduleGraph: base.resourceCount},
    frames: {perWorkspace: shots.map((s) => ({workspace: s.workspace, ...(s.frames || {})}))},
    memory: {perWorkspace: shots.map((s) => ({workspace: s.workspace, jsHeapUsedBytes: s.cdp.jsHeapUsedBytes, jsHeapTotalBytes: s.cdp.jsHeapTotalBytes, nodes: s.cdp.nodes, listeners: s.cdp.listeners}))},
    // T1 / issue #874: local-first — every origin the served app actually contacted.
    network: {totalRequests: requests.length,
      distinctOrigins: [...new Set(requests.map((r) => { try { return new URL(r.url).origin; } catch { return '(non-origin scheme)'; } }))].sort(),
      externalOrigins: [...external.entries()].map(([origin_, count]) => ({origin: origin_, requests: count})),
      externalOriginCount: external.size,
      verdict: external.size === 0 ? 'ZERO external network origins observed across all served workspaces'
        : external.size + ' external origin(s) observed — see externalOrigins',
      limitation: 'This counts requests the engine actually issued during load and workspace switching of the served tree. It does not cover code paths that were never executed (e.g. an operator-supplied import or an unadmitted provider call), so it evidences observed behaviour, not an exhaustive static guarantee. The static counterpart is tests/desktop-static-allowlist.test.mjs.'},
    // T2 / issue #875: provenance labelling, counted per VISIBLE workspace in the live DOM.
    provenance: {perWorkspace: shots.map((s) => ({workspace: s.workspace, ...s.provenance})),
      totals: {
        labelled: shots.reduce((a, s) => a + (s.provenance.inViewLabelled || 0), 0),
        dataBearing: shots.reduce((a, s) => a + (s.provenance.inViewDataBearing || 0), 0),
        unlabelled: shots.reduce((a, s) => a + (s.provenance.inViewUnlabelled || 0), 0),
      },
      limitation: 'Counts elements inside the visible [data-page] section only, because every section stays mounted and a document-wide count is constant. A data-bearing container is counted unlabelled when it carries no data-provenance attribute and is not inside one. This is coverage measurement, not a correctness proof for each label; tests/surface-honesty.test.mjs and the studio provenance guards carry that assertion.'},
    workspaces: shots,
    hostLimits: [
      'Screenshots were captured headless at a fixed viewport; window chrome, real DPI scaling and GPU compositing are not represented.',
      'Frame timings come from requestAnimationFrame in a headless renderer and are not a display-attached measurement.',
      'Memory is the browser-reported JS heap only; it is not process RSS and excludes GPU buffers.',
      'Interaction latency beyond the rAF sample was not driven; no synthetic user journey is represented as real usage.',
    ],
  };
  // Trailing newline: docs/governance/source-hygiene-2026-12-18.json tracks text files without one as debt.
  writeFileSync(join(ROOT, OUT_DIR, 'capture-manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.log('\nwrote ' + OUT_DIR + '/capture-manifest.json  (' + shots.length + ' workspaces)');
  console.log('renderer: ' + manifest.renderer.classification);
  console.log('external origins: ' + manifest.network.verdict);
  console.log('FCP: ' + manifest.startup.firstContentfulPaintMs + ' ms   DCL: ' + manifest.startup.domContentLoadedMs + ' ms');

  cdp.close(); proc.kill(); server.child.kill();
  try { rmSync(profile, {recursive: true, force: true}); } catch { /* windows lock */ }
  if (shots.some((s) => s.nonBlankCheck !== 'passed')) { console.error('capture: at least one blank frame — failing'); process.exit(5); }
}
function safeGit(args) { try { return execFileSync('git', args, {cwd: ROOT, encoding: 'utf8'}).trim(); } catch { return 'unknown'; } }
/* Windows build number: os.release() gives "10.0.26300" on NT and uname on POSIX, which is what a reader
   needs to reproduce a rendering result. The friendly CPU string is taken from the registry-style
   PROCESSOR_IDENTIFIER when present and falls back to os.cpus()[0].model, never asserted. */
function release() { try { return release$(); } catch { return 'unknown'; } }
function cpuModel() {
  const env = String(process.env.PROCESSOR_IDENTIFIER || '').trim();
  if (env && env !== '%PROCESSOR_IDENTIFIER%') return env;
  try { return cpus()[0].model.trim(); } catch { return 'unknown'; }
}
/* Poll the live document instead of awaiting a one-shot Page.loadEventFired: the event can fire before the
   listener is armed on a fast loopback load, and a missed event would then hang the harness. */
async function waitReady(cdp, sessionId, budgetMs = 30000) {
  const until = Date.now() + budgetMs;
  while (Date.now() < until) {
    const state = await cdp.send('Runtime.evaluate',
      {expression: 'document.readyState + "|" + document.querySelectorAll("#nav [data-page-id]").length', returnByValue: true}, sessionId)
      .then((r) => r.result.value).catch(() => 'loading|0');
    const [rs, nav] = String(state).split('|');
    if (rs !== 'loading' && Number(nav) > 0) return state;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error('served app did not finish loading within ' + budgetMs + ' ms');
}
main().catch((e) => { console.error('product capture failed: ' + e.stack); process.exit(1); });
