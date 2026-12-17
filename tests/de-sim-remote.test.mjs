// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S18-21 — bounded loopback network transport over the simulation
   service JSON protocol (services/sim-loopback-transport.mjs). These tests
   prove a genuine loopback HTTP session against createSimulationService:
   lifecycle round-trips, structured refusals, body/method bounds, the
   loopback-only host rule and byte-identical replays. Simulation only. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createSimulationService} from '../lab/w3-sim-execution.mjs';
import {startLoopbackSimService, callLoopbackSimService, SIM_TRANSPORT_SCHEMA, SIM_TRANSPORT_LIMITS} from '../services/sim-loopback-transport.mjs';

const fakeEngine = () => {
  const engine = {
    status: 'ready', ticks: 0,
    start() { engine.status = 'running'; },
    pause() { engine.status = 'paused'; },
    resume() { engine.status = 'running'; },
    stop() { engine.status = 'stopped'; },
    close() { engine.status = 'closed'; },
    step() { engine.ticks += 1; return {ticks: engine.ticks}; },
    snapshot() { return {clock: {stepMs: 100, ticks: engine.ticks, elapsedMs: engine.ticks * 100}}; },
    checkpoint() { return {ticks: engine.ticks}; },
    restore(cp) { engine.ticks = cp.ticks; }
  };
  return engine;
};

const withServer = async fn => {
  const service = createSimulationService({createEngine: ({seed}) => {
    const engine = fakeEngine();
    engine.seed = seed;
    return engine;
  }});
  const server = await startLoopbackSimService({service});
  try { return await fn(server, service); } finally { await server.close(); }
};

test('the transport declares loopback-only identity and bounds', () => {
  assert.equal(SIM_TRANSPORT_SCHEMA, 'zarc-studio.sim-loopback-transport/1');
  assert.ok(SIM_TRANSPORT_LIMITS.maxBodyBytes > 0);
  assert.deepEqual([...SIM_TRANSPORT_LIMITS.loopbackHosts], ['127.0.0.1', 'localhost']);
});

test('a full service lifecycle round-trips over loopback HTTP', async () => {
  await withServer(async server => {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/sim$/);
    const health = await fetch(server.healthUrl).then(r => r.json());
    assert.equal(health.status, 'ok');
    assert.equal(health.transport, 'loopback-http/1');
    const open = await callLoopbackSimService(server.url, {action: 'open', payload: {seed: 7}});
    assert.equal(open.ok, true);
    assert.equal(open.value.status, 'ready');
    const started = await callLoopbackSimService(server.url, {action: 'start'});
    assert.equal(started.value.status, 'running');
    const stepped = await callLoopbackSimService(server.url, {action: 'step', payload: {}});
    assert.equal(stepped.value.ticks, 1);
    const snap = await callLoopbackSimService(server.url, {action: 'snapshot'});
    assert.equal(snap.value.clock.ticks, 1);
    const closed = await callLoopbackSimService(server.url, {action: 'close'});
    assert.equal(closed.value.closed, true);
  });
});

test('service refusals travel as structured bodies, never transport errors', async () => {
  await withServer(async server => {
    const badAction = await callLoopbackSimService(server.url, {action: 'teleport'});
    assert.equal(badAction.ok, false);
    assert.equal(badAction.error.code, 'invalid-input');
    const notOpen = await callLoopbackSimService(server.url, {action: 'snapshot'});
    assert.equal(notOpen.ok, false);
    assert.equal(notOpen.error.code, 'conflict');
  });
});

test('malformed JSON, wrong methods and oversized bodies are refused', async () => {
  await withServer(async server => {
    const badJson = await fetch(server.url, {method: 'POST', body: '{not json'});
    assert.equal(badJson.status, 400);
    const wrongMethod = await fetch(server.url);
    assert.equal(wrongMethod.status, 405);
    const oversized = await fetch(server.url, {method: 'POST', body: JSON.stringify({action: 'open', payload: {seed: 1, filler: 'x'.repeat(SIM_TRANSPORT_LIMITS.maxBodyBytes + 10)}})});
    assert.equal(oversized.status, 413);
    const bigClientCall = await callLoopbackSimService(server.url, {action: 'open', payload: {seed: 1, filler: 'y'.repeat(SIM_TRANSPORT_LIMITS.maxBodyBytes)}}).catch(e => e);
    assert.ok(bigClientCall instanceof Error);
  });
});

test('non-loopback hosts and endpoints are refused', async () => {
  const service = createSimulationService({createEngine: () => fakeEngine()});
  await assert.rejects(() => startLoopbackSimService({service, host: '0.0.0.0'}), /loopback/i);
  await assert.rejects(() => callLoopbackSimService('http://example.com:8080/sim', {action: 'open'}), /loopback/i);
  await assert.rejects(() => callLoopbackSimService('http://127.0.0.1:1/sim', {action: 'open'}, {timeoutMs: 0}), /timeout outside/i);
});

test('a fired request timeout rejects the call, exactly as the documented contract states', async () => {
  // A loopback endpoint that accepts the request and never responds. The
  // bounded client timeout must surface as a thrown AbortError (fetch
  // rejects on AbortSignal.timeout) — the documented contract says a timeout
  // is NOT a refusal record; structured refusals only travel in service
  // bodies.
  const server = createServer(() => { /* never respond */ });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  try {
    const { port } = server.address();
    await assert.rejects(() => callLoopbackSimService('http://127.0.0.1:' + port + '/sim', { action: 'open', payload: {} }, { timeoutMs: 50 }), /abort|timeout/i);
  } finally {
    server.close();
    await new Promise(resolve => server.once('close', resolve));
  }
});

test('identical request sequences over the transport are byte-identical', async () => {
  const replay = async () => withServer(async server => {
    const out = [];
    for (const request of [{action: 'open', payload: {seed: 3}}, {action: 'start'}, {action: 'step', payload: {}}, {action: 'step', payload: {}}, {action: 'statistics'}, {action: 'close'}]) {
      out.push(await callLoopbackSimService(server.url, request));
    }
    return JSON.stringify(out);
  });
  assert.equal(await replay(), await replay());
});