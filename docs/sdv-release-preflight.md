# SDV release preflight

Run `node tools/sdv-release-readiness.mjs` from a clean Git checkout to check
register/trace consistency and identify the exact revision. A dirty checkout,
missing revision or inconsistent trace blocks the preflight. Historical
source-pin drift is listed for review and does not change controlled verdicts.
The output is JSON and the command exits nonzero when blocked.

After `npm ci --ignore-scripts`, run
`node tools/sdv-release-readiness.mjs --startup` to additionally check the
loopback server and installed Babylon engine over HTTP on an ephemeral port.
This tests resource serving, not browser rendering or the default Python
launcher. Run the existing browser smoke and native campaigns separately.

The preflight reports acceptance as NOT_RUN. It does not authenticate CI,
promote requirements, sign artifacts, publish releases or qualify hardware.
Use the existing release gate with independently reviewed policy and retained
artifacts, and obtain owner approval separately. Review all historical pin
warnings before relying on a trace for current release claims.

Tests: `node --test tests/sdv-release-readiness.test.mjs`.
