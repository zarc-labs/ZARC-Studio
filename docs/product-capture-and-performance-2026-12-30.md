# Product capture and performance record — 2026-12-30 (Genesis L8)

Internal engineering observation. Not independent review, not third-party qualification, not a
customer acceptance result. Every number below was produced on one named host by the commands shown.

## Why this file exists

Directive §11 asks for real product screenshots, clearly separated from concept artwork, and for a
performance assessment on a named reference machine. The Genesis lane brief recorded this host as
having **no chromium**, which would have forced a "screenshots pending a host with a browser" gap
statement. That premise was re-measured and is **false**. Real captures were obtained, so no gap
statement and no generated substitute is used here.

## Browser availability (measured, not assumed)

| Engine | Path | Version | Usable |
|---|---|---|---|
| Chrome | `C:/Program Files/Google/Chrome/Application/chrome.exe` | 159.0.8154.113 | yes |
| Edge | `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe` | 159.0.4402.78 | yes |
| Playwright chromium-1259 | `%LOCALAPPDATA%/ms-playwright/chromium-1259/chrome-win64/chrome.exe` | cached build | yes |
| Playwright headless shell 1255/1259 | `%LOCALAPPDATA%/ms-playwright/chromium_headless_shell-*/` | cached build | yes, but `--version` blocks; ranked last |

The `playwright` **npm package is not installed** (`npm ls -g` returns only `@openai/codex` and `pnpm`;
the checkout has no `node_modules`), and `tools/licence-policy.mjs` records playwright as
`planned, not installed`. The capture harness therefore speaks the Chrome DevTools Protocol over the
WebSocket that Node ships as a global, so it adds no dependency and downloads no browser.

## Reference machine

Recorded by the harness from the operating system, not asserted:

- hostname `ANNA`, Windows build `10.0.26300`, `win32`, `x64`
- CPU `Intel64 Family 6 Model 186 Stepping 3, GenuineIntel` — market name
  `13th Gen Intel(R) Core(TM) i7-1355U`, 12 logical processors
- total memory 16 876 888 064 bytes (15.7 GiB); ~3.5 GiB free at capture time
- Node `v26.13.0` for the harness; Python `3.14.10` serving the tree
- GPU advertised by `Win32_VideoController`: `Intel(R) Iris(R) Xe Graphics`

## Renderer — measured per run

`WEBGL_debug_renderer_info` returned:

```
ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A1) Direct3D11 vs_5_0 ps_5_0, D3D11)
```

so the classification recorded in the manifest is **hardware-backed ANGLE/GL driver observed**.

This is stated with its limit: one unmasked renderer string from one headless session on one host is
not hardware-accelerated *qualification*. `--enable-unsafe-swiftshader` is passed because a GPU-less
headless Chrome otherwise refuses WebGL outright; that flag permits a software rasteriser, it does not
create a GPU. Had the string named SwiftShader or llvmpipe, the record would say so and no
hardware-accelerated reading would be available. `tests/genesis-product-capture.test.mjs` refuses a
software string classified as hardware-backed.

## Screenshots

Eleven PNGs at 1600x1000, one per served workspace, in `evidence/product-screenshots/`, listed with
SHA-256, byte count, PNG dimensions, capture timestamp and the navigation action that reached the view
in `capture-manifest.json`. Workspaces are reached by clicking the real `#nav [data-page-id]` control;
navigating to `#workspace=<id>` does not switch views because `studio/app.mjs` reads that hash only at
startup. All eleven frames have distinct SHA-256 values, and the test rejects a frame that duplicates
another workspace, so eleven copies of one screen cannot be published as eleven workspaces.

These are product screenshots of the running application. They are not concept artwork and are not
generated imagery.

## Startup and interaction (measured on this host)

| Measure | Value | Note |
|---|---|---|
| First contentful paint | 312 ms | repeat run; first cold run measured 768 ms |
| DOMContentLoaded | 551 ms | loopback, warm OS file cache |
| Load event | 591 ms | |
| Served resources on first load | 143 | module graph as fetched |
| Nav handler synchronous cost | 5.6 – 10.7 ms per workspace | measured inside the click handler |
| Frame interval, mean / p95 / longest | 16.7 / 17.4–18.2 / 19.0 ms | ~60 fps, rAF sample over 1 s per workspace |

The cold-vs-warm spread on FCP (768 ms → 312 ms) is larger than the difference between workspaces, so a
single FCP figure would be misleading; both are recorded.

## Memory

Browser-reported JS heap per workspace, in order visited: 6.9, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, then
5.1, 5.2, 5.4 MiB. Heap grows monotonically across the first eight views (DOM node count 24 131 →
25 790, listeners 1 230 → 1 445) and then drops at `verification`, which is a garbage collection, not a
leak-free claim. This is the JS heap only: it excludes process RSS and GPU buffers, so it is not a
memory-usage qualification of the product.

## Large-project behaviour

Not measured here. The existing instruments are `tools/large-dataset-benchmark.mjs`,
`tools/de-project-load-benchmark.mjs` and `tools/de-startup-benchmark.mjs`; this lane did not re-run
them, so no large-project number is claimed in this file.

## Local-first (target T1, issue #874) — measured

Across all eleven workspaces the engine issued 144 requests. Distinct origins:

```
["http://127.0.0.1:<port>"]
```

External origins observed: **0**. This evidences observed behaviour during load and workspace switching
of the served tree. It does **not** cover code paths that were never executed — an operator-supplied
import, an unadmitted provider call, a collaboration launch — so it is not an exhaustive static
guarantee. The static counterpart is `tests/desktop-static-allowlist.test.mjs`.

## Provenance labelling (target T2, issue #875) — measured

Counted inside the **visible** `[data-page]` section only. A document-wide count is useless here: every
section stays mounted and merely hidden, so the first capture pass returned the same 30 on all eleven
workspaces.

Per workspace, data-bearing containers in view / unlabelled: vehicle 15/0, architecture 59/0,
hardware 5/0, software 15/0, simulation 34/0, measurement 34/0, diagnostics 12/0, requirements 19/0,
verification 16/0, assistant 7/0, project 26/0. Totals: **242 data-bearing containers, 0 unlabelled,
16 carrying the attribute directly**. A container counts as labelled when it carries
`data-provenance` or sits inside one that does. This is coverage, not per-label correctness.

## Zero external services (target T6, issue #879) — partially measured

The demonstration ran from a static file server with no backend and produced the captures above with
zero external origins, which supports the claim for the paths exercised. It is not closed: a negative
network assertion under a deliberately severed network, and coverage of the collaboration and assistant
launch paths, were not executed here.

## Platform support (verified against the tool)

`node tools/w3-delivery-platform-support.mjs` on this host reports **every** target — `windows-x64`,
`windows-arm64`, `linux-x64`, `linux-arm64`, `macos-x64`, `macos-arm64` — as `PENDING`. The tool caps a
local probe at PENDING by design and refuses to synthesise an execution record. A grep of `docs/` for
assertions that Windows/Linux/macOS *are* supported returned none, and `docs/wp03-native-desktop-candidate.md`
already records the Electron path as `NOT_QUALIFIED`. No documentation change was needed for item 5;
this is a verified-clean result, not a fixed one.

## Host limitations of this record

- Headless capture at a fixed viewport: no window chrome, no real DPI scaling, no display-attached
  compositing.
- Frame intervals come from `requestAnimationFrame` in a headless renderer, not from a display.
- Memory is the JS heap only.
- No synthetic user journey is presented as real usage.
- Single host, single run per workspace; no variance estimate.

## Reproduce

```
node tools/genesis-product-capture.mjs     # writes evidence/product-screenshots/
node --test tests/genesis-product-capture.test.mjs
```

Exit 2 from the capture tool means no browser was found; it writes nothing in that case and does not
fall back to generated artwork.
