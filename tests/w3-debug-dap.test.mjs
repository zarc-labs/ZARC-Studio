/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-001: Debug Adapter Protocol over virtual ECU targets — the bounded
 * session state machine and the JSON-over-stdio server driven end to end. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDapSession, validateBreakCondition, DAP_LIMITS} from '../lab/w3-debug-dap.mjs';
import {createFrameReader, frame, DAP_SERVER_LIMITS} from '../tools/w3-dap-server.mjs';
import {normalizeVirtualEcuConfig} from '../lab/w3-devws-virtual-ecu.mjs';
import {isStudioError} from '../core/errors.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);

const targetConfig = () => normalizeVirtualEcuConfig({
  ecus: [{id: 'sensor-ecu', behaviour: 'gain', gain: 2, input: 'raw', output: 'command', memoryKib: 64, cpuBudgetTicks: 500}],
  applications: [{id: 'app-sensor', ecuId: 'sensor-ecu', artifact: {name: 'sensor-app.bin', sizeBytes: 4096}}],
});

let seq = 0;
const request = (command, args) => ({seq: ++seq, type: 'request', command, arguments: args ?? {}});
const drive = (session, ...messages) => messages.flatMap(m => session.handle(m).messages);

test('initialize, configurations and launch establish a virtual ECU target', () => {
  const session = createDapSession();
  const [init] = drive(session, request('initialize'));
  assert.equal(init.type, 'response');
  assert.equal(init.command, 'initialize');
  assert.equal(init.success, true);
  assert.equal(init.body.adapterID, 'zarc-virtual-dap');
  assert.equal(init.body.supportsConditionalBreakpoints, true);
  const [configs] = drive(session, request('configurations'));
  assert.equal(configs.body.configurations.length, 1);
  assert.equal(configs.body.configurations[0].debugType, 'zarc-virtual-ecu');
  const messages = drive(session, request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  assert.equal(messages[0].success, true);
  assert.equal(messages[1].type, 'event');
  assert.equal(messages[1].event, 'output');
});

test('launch refuses an unknown target ECU and a missing configuration (fail closed)', () => {
  const session = createDapSession();
  const [unknownEcu] = drive(session, request('launch', {config: targetConfig(), ecuId: 'ghost-ecu'}));
  assert.equal(unknownEcu.success, false);
  assert.match(unknownEcu.message, /Unknown launch target ECU/);
  const [noConfig] = drive(session, request('launch', {ecuId: 'sensor-ecu'}));
  assert.equal(noConfig.success, false);
  assert.match(noConfig.message, /Launch requires a virtual ECU configuration/);
  throws(() => session.handle({seq: 1, type: 'event', event: 'x'}));
  throws(() => session.handle({seq: 0, type: 'request', command: 'initialize'}));
});

test('setBreakpoints binds deterministic tick breakpoints with optional conditions', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  const [set] = drive(session, request('setBreakpoints', {breakpoints: [{line: 3}, {line: 5, condition: 'output > 1'}]}));
  assert.equal(set.success, true);
  assert.deepEqual(set.body.breakpoints.map(b => [b.line, b.condition]), [[3, null], [5, 'output > 1']]);
  // A malformed condition is refused with a stated reason (fail closed).
  const [badCondition] = drive(session, request('setBreakpoints', {breakpoints: [{line: 4, condition: 'output; rm -rf'}]}));
  assert.equal(badCondition.success, false);
  assert.match(badCondition.message, /Watch expression/);
  const [unknownName] = drive(session, request('setBreakpoints', {breakpoints: [{line: 4, condition: 'ghost > 1'}]}));
  assert.equal(unknownName.success, false);
  const [badLine] = drive(session, request('setBreakpoints', {breakpoints: [{line: 0}]}));
  assert.equal(badLine.success, false);
  assert.match(badLine.message, /Invalid breakpoint entry/);
  const [oversized] = drive(session, request('setBreakpoints', {breakpoints: Array.from({length: DAP_LIMITS.maxBreakpoints + 1}, (_, i) => ({line: i + 1}))}));
  assert.equal(oversized.success, false);
  assert.match(oversized.message, /Breakpoint limit exceeded/);
  // Breakpoint management before launch is refused.
  const fresh = createDapSession();
  const [notLaunched] = drive(fresh, request('setBreakpoints', {breakpoints: [{line: 1}]}));
  assert.equal(notLaunched.success, false);
  assert.match(notLaunched.message, /not launched/);
});

test('break conditions validate against the bounded watch-expression grammar', () => {
  assert.equal(validateBreakCondition('output > 1'), 'output > 1');
  assert.equal(validateBreakCondition('(accumulator + lastInput) >= 2 && !overrun'), '(accumulator + lastInput) >= 2 && !overrun');
  throws(() => validateBreakCondition(''));
  throws(() => validateBreakCondition('x'.repeat(DAP_LIMITS.conditionLength + 1)), 'limit-exceeded');
  throws(() => validateBreakCondition(5));
  assert.throws(() => validateBreakCondition('output ; shutdown'), /Watch expression/);
});

test('continue stops at the declared breakpoint tick and emits a stopped event', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  drive(session, request('setBreakpoints', {breakpoints: [{line: 3}]}));
  const messages = drive(session, request('continue'));
  assert.equal(messages[0].success, true);
  assert.equal(messages[1].event, 'stopped');
  assert.equal(messages[1].body.reason, 'breakpoint');
  assert.equal(messages[1].body.tick, 3);
});

test('continue pauses on a satisfied conditional breakpoint', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  drive(session, request('setBreakpoints', {breakpoints: [{line: 9, condition: 'output > 2'}]}));
  const messages = drive(session, request('continue', {stimuli: {sensor: {'sensor-ecu.raw': 5}}}));
  assert.equal(messages[1].event, 'stopped');
  assert.equal(messages[1].body.reason, 'breakpoint');
  assert.equal(messages[1].body.tick, 1);
  assert.equal(messages[1].body.condition, 'output > 2');
});

test('continue refuses to fabricate a stop beyond the bounded tick window', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  const [reply] = drive(session, request('continue'));
  assert.equal(reply.success, false);
  assert.match(reply.message, /Continue limit exceeded/);
});

test('stepIn and stepOut advance the virtual target within bounded ticks', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  const stepIn = drive(session, request('stepIn', {stimuli: {sensor: {'sensor-ecu.raw': 3}}}));
  assert.equal(stepIn[0].success, true);
  assert.equal(stepIn[1].body.reason, 'step');
  const stepOut = drive(session, request('stepOut', {stimuli: {sensor: {'sensor-ecu.raw': 4}}}));
  assert.equal(stepOut[0].success, true);
  assert.equal(stepOut[1].body.reason, 'step');
  const idle = createDapSession();
  drive(idle, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  const [refused] = drive(idle, request('stepOut'));
  assert.equal(refused.success, false);
  assert.match(refused.message, /Step-out did not observe/);
});

test('stackTrace, scopes and variables expose the virtual inspection surface', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  const [threads] = drive(session, request('threads'));
  assert.deepEqual(threads.body.threads, [{id: DAP_LIMITS.threadId, name: 'sensor-ecu'}]);
  const [stack] = drive(session, request('stackTrace', {threadId: 1}));
  assert.equal(stack.success, true);
  assert.equal(stack.body.stackFrames[0].name, 'ecu:sensor-ecu');
  const [scopes] = drive(session, request('scopes'));
  assert.deepEqual(scopes.body.scopes.map(s => s.name), ['Virtual internals', 'Virtual CPU registers']);
  const [internals] = drive(session, request('variables', {variablesReference: 1}));
  assert.ok(internals.body.variables.some(v => v.name === 'output'));
  const [registers] = drive(session, request('variables', {variablesReference: 2}));
  assert.ok(registers.body.variables.some(v => v.name === 'pc'));
  const [unknown] = drive(session, request('variables', {variablesReference: 99}));
  assert.equal(unknown.success, false);
  assert.match(unknown.message, /Unknown variablesReference/);
});

test('unknown commands and unknown threads are refused, never guessed', () => {
  const session = createDapSession();
  drive(session, request('initialize'), request('launch', {config: targetConfig(), ecuId: 'sensor-ecu'}));
  const [unsupported] = drive(session, request('restart'));
  assert.equal(unsupported.success, false);
  assert.match(unsupported.message, /Unsupported DAP command: restart/);
  const [badThread] = drive(session, request('continue', {threadId: 7}));
  assert.equal(badThread.success, false);
  assert.match(badThread.message, /Unknown thread/);
});

test('the request population is bounded and disconnect terminates the session', () => {
  const session = createDapSession();
  drive(session, request('initialize'));
  for (let i = 0; i < DAP_LIMITS.maxRequests - 1; i++) session.handle(request('configurations'));
  throws(() => session.handle(request('configurations')), 'limit-exceeded');
  const closed = createDapSession();
  const [bye] = drive(closed, request('disconnect'));
  assert.equal(bye.success, true);
  throws(() => closed.handle(request('configurations')));
});

test('the stdio server frames messages with DAP Content-Length encoding', () => {
  const message = {seq: 1, type: 'request', command: 'initialize'};
  const encoded = frame(message);
  const head = encoded.subarray(0, encoded.indexOf(13)).toString('ascii');
  assert.match(head, /^Content-Length: [0-9]+$/);
  const [parsed] = createFrameReader().push(encoded);
  assert.deepEqual(JSON.parse(parsed.body.toString('utf8')), message);
  assert.throws(() => createFrameReader().push(Buffer.from('Garbage-Header: 1\r\n\r\n{}')), /Content-Length/);
  assert.throws(() => createFrameReader({maxMessageBytes: 16}).push(frame({seq: 1, type: 'request', command: 'x'.repeat(64)})), /bound/);
});

test('the server refuses to start without the virtual-debug authorization', async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'w3-dap-server.mjs')], {stdio: ['pipe', 'pipe', 'pipe']});
  const code = await new Promise(resolve => {
    let stderr = '';
    child.stderr.on('data', d => { stderr += d; });
    child.on('exit', c => resolve({code: c, stderr}));
    child.stdin.end();
  });
  assert.equal(code.code, 2);
  assert.match(code.stderr, /--authorize-virtual-debug/);
});

test('the server drives a full virtual DAP session end to end over stdio', async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'w3-dap-server.mjs'), '--authorize-virtual-debug'],
    {stdio: ['pipe', 'pipe', 'pipe']});
  let buffer = Buffer.alloc(0);
  const messages = [];
  let stderr = '';
  child.stderr.on('data', d => { stderr += d; });
  child.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const end = buffer.indexOf('\r\n\r\n');
      if (end < 0) break;
      const match = /Content-Length: ([0-9]+)/.exec(buffer.subarray(0, end).toString('ascii'));
      if (!match || buffer.length < end + 4 + Number(match[1])) break;
      messages.push(JSON.parse(buffer.subarray(end + 4, end + 4 + Number(match[1])).toString('utf8')));
      buffer = buffer.subarray(end + 4 + Number(match[1]));
    }
  });
  const exited = new Promise(resolve => child.on('exit', resolve));
  const config = targetConfig();
  let s = 0;
  const send = message => child.stdin.write(frame({seq: ++s, type: 'request', ...message}));
  send({command: 'initialize'});
  send({command: 'configurations'});
  send({command: 'launch', arguments: {config, ecuId: 'sensor-ecu'}});
  send({command: 'setBreakpoints', arguments: {breakpoints: [{line: 2}]}});
  send({command: 'continue'});
  send({command: 'stackTrace', arguments: {threadId: 1}});
  send({command: 'scopes'});
  send({command: 'variables', arguments: {variablesReference: 2}});
  send({command: 'disconnect'});
  child.stdin.end();
  assert.equal(await exited, 0);
  assert.equal(stderr, '');
  assert.deepEqual(messages.filter(m => m.type === 'response').map(m => [m.command, m.success]),
    [['initialize', true], ['configurations', true], ['launch', true], ['setBreakpoints', true],
     ['continue', true], ['stackTrace', true], ['scopes', true], ['variables', true], ['disconnect', true]]);
  const stopped = messages.find(m => m.type === 'event' && m.event === 'stopped');
  assert.equal(stopped.body.reason, 'breakpoint');
  assert.equal(stopped.body.tick, 2);
});

test('the server fails closed on a malformed frame with a stated reason', async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'w3-dap-server.mjs'), '--authorize-virtual-debug'],
    {stdio: ['pipe', 'pipe', 'pipe']});
  let stderr = '';
  child.stderr.on('data', d => { stderr += d; });
  const exited = new Promise(resolve => child.on('exit', resolve));
  const body = Buffer.from('{not-json');
  child.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]));
  child.stdin.end();
  assert.equal(await exited, 1);
  assert.match(stderr, /Malformed DAP JSON frame/);
});