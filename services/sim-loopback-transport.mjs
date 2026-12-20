/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WAVE W4 / S18-21 — bounded loopback network transport for the
   transport-neutral simulation service JSON protocol (mission §18).

   The simulation service (lab/w3-sim-execution.mjs createSimulationService)
   speaks {action, payload} -> {version, ok, value|error}. This module carries
   that exact protocol over loopback HTTP using Node built-ins only:

   - the server binds exclusively to 127.0.0.1 on an ephemeral port;
   - one POST /sim per request, one JSON response, bounded body size;
   - the client applies a bounded request timeout;
   - requests never throw on the service side: admission/runtime problems come
     back as structured refusals inside the body.

   Simulation only: the transport moves deterministic JSON records; it adds no
   clock, no rendering and no physical claims. Remote simulation over loopback
   is genuine process-local networking over the declared protocol, not a claim
   about distributed deployment. */

import {createServer} from 'node:http';

export const SIM_TRANSPORT_SCHEMA = 'zarc-studio.sim-loopback-transport/1';

export const SIM_TRANSPORT_LIMITS = Object.freeze({
  maxBodyBytes: 65536,
  requestTimeoutMs: Object.freeze({min: 1, max: 60000}),
  loopbackHosts: Object.freeze(['127.0.0.1', 'localhost'])
});

const fail = (status, message) => {
  const error = new Error(message);
  error.statusCode = status;
  throw error;
};

/**
 * Start the loopback HTTP endpoint of a simulation service.
 *
 * @param {object} options — {service, host='127.0.0.1'} where service is a
 *   createSimulationService handle.
 * @returns {Promise<object>} {schema, url, port, close()} — close() shuts the
 *   server down and resolves once the port is released.
 */
export async function startLoopbackSimService({service, host = '127.0.0.1'} = {}) {
  if (!service || typeof service.handle !== 'function') fail(500, 'A simulation service handle is required');
  if (!SIM_TRANSPORT_LIMITS.loopbackHosts.includes(host)) fail(500, 'Loopback transport binds only to 127.0.0.1 or localhost');
  const send = (res, status, value) => {
    const body = JSON.stringify(value);
    res.writeHead(status, {'content-type': 'application/json', 'content-length': Buffer.byteLength(body)});
    res.end(body);
  };
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/sim/health') {
      return send(res, 200, {schema: SIM_TRANSPORT_SCHEMA, status: 'ok', transport: 'loopback-http/1', simulationOnly: true});
    }
    if (req.method !== 'POST' || req.url !== '/sim') return send(res, 405, {version: 1, ok: false, error: {code: 'method-not-allowed', message: 'Only POST /sim is admitted'}});
    let size = 0;
    const chunks = [];
    let aborted = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > SIM_TRANSPORT_LIMITS.maxBodyBytes) {
        aborted = true;
        send(res, 413, {version: 1, ok: false, error: {code: 'payload-too-large', message: 'Request body exceeds the published bound'}});
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      let request;
      try {
        request = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return send(res, 400, {version: 1, ok: false, error: {code: 'invalid-json', message: 'Request body must be JSON'}});
      }
      // The shipped createSimulationService handle never throws (it returns
      // structured refusals), but an injected service handle may; a throwing
      // service must answer 500 in the published envelope, not take the
      // loopback server down mid-run.
      let response;
      try {
        response = service.handle(request);
      } catch (error) {
        return send(res, 500, {version: 1, ok: false, error: {code: 'service-failed', message: String(error?.message ?? error).slice(0, 512)}});
      }
      send(res, 200, response);
    });
    req.on('error', () => { aborted = true; });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, resolve);
  });
  const {port} = server.address();
  return Object.freeze({
    schema: SIM_TRANSPORT_SCHEMA,
    url: 'http://' + host + ':' + port + '/sim',
    healthUrl: 'http://' + host + ':' + port + '/sim/health',
    port,
    async close() {
      await new Promise(resolve => server.close(resolve));
    }
  });
}

/**
 * Call the loopback simulation service endpoint with a bounded timeout.
 *
 * @param {string} url — endpoint URL from startLoopbackSimService.
 * @param {object} request — {action, payload} service request.
 * @param {object} options — {timeoutMs=5000}.
 * @returns {Promise<object>} the structured service response body. Service-side
 *   admission/runtime problems arrive as structured refusals inside the body
 *   ({ok:false, error}); a fired request timeout makes fetch REJECT (the
 *   AbortSignal.timeout abort), so the caller receives a thrown AbortError —
 *   not a refusal record.
 */
export async function callLoopbackSimService(url, request, {timeoutMs = 5000} = {}) {
  if (typeof url !== 'string' || !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/sim$/.test(url)) fail(500, 'Only loopback /sim endpoints are admitted');
  if (!Number.isFinite(timeoutMs) || timeoutMs < SIM_TRANSPORT_LIMITS.requestTimeoutMs.min || timeoutMs > SIM_TRANSPORT_LIMITS.requestTimeoutMs.max) fail(500, 'Timeout outside published domain');
  const body = JSON.stringify(request);
  if (Buffer.byteLength(body) > SIM_TRANSPORT_LIMITS.maxBodyBytes) fail(500, 'Request body exceeds the published bound');
  const response = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body, signal: AbortSignal.timeout(timeoutMs)});
  return response.json();
}