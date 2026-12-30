# SDV browser verification

The browser instrument drives the real vehicle demonstration workbench over a
loopback server. It checks fault injection and restoration, rejected update
activation, modeled rollback, evidence downloads and keyboard-operated guided
views. A separate browser context disables WebGL to exercise the explicit
graphics fallback and confirm that the workbench remains usable.

The guided checks require the GAP-15 demonstration-mode integration. Without
it, the instrument records a skipped check and a PARTIAL result. Set
`SDV_REQUIRE_GUIDES=1` to make its absence a failure. The pull-request workflow
allows the dependency to be absent while the individual changes are reviewed.
After integration, run the workflow manually with `require_guides` enabled.

From the repository root, using Node 22 or later:

    npm ci --ignore-scripts
    npm install --ignore-scripts --no-save --no-package-lock playwright@1.58.2
    npx playwright install chromium
    node tools/serve.mjs 8760 --bind 127.0.0.1

In another terminal:

    node tools/sdv-browser-verification.mjs

Use `ZARC_STUDIO_ORIGIN` for another loopback origin and `SDV_BROWSER_OUTPUT`
for a fresh output directory. Set `SDV_REQUIRE_GUIDES=1` in the environment
to require the integrated guides. Linux CI may need
`npx playwright install --with-deps chromium`.

The report records the checkout revision, individual checks, download digests,
errors and scope. Inspect `report.json` for PASS, PARTIAL or FAIL. A browser
assertion failure exits nonzero. A skipped guide produces PARTIAL, which is not
full verification. Results concern behavioral UI only. Native target execution,
hardware timing, physical vehicle behavior and acceptance require separate
campaigns. The workflow retains reports and the loopback server log.
