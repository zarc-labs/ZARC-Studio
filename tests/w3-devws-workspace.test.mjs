/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_LIMITS, LANGUAGE_SUPPORT, normalizeProjectTree, normalizeEditorBuffer, editEditorBuffer,
  highlight, complete, symbols, findReferences, normalizeDiagnostics, BUILD_PROFILES,
  normalizeBuildTask, normalizeBuildOutput, createTerminalSession, submitTerminalCommand, TERMINAL_COMMANDS,
  normalizeGitStatus, diffLines, normalizeDependencyManifest, detectDependencyCycles,
  normalizeBreakpoints, normalizeCallStack, evaluateWatchExpression,
} from '../lab/w3-devws-workspace.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('project explorer builds a bounded, deterministic tree', () => {
  const tree = normalizeProjectTree([
    {path: 'src/app/main.c', bytes: 10}, {path: 'src/app/util.c'}, {path: 'src/readme.md', bytes: 3},
  ]);
  assert.equal(tree[0].name, 'src');
  assert.equal(tree[0].children[0].name, 'app');
  assert.deepEqual(tree[0].children.map(c => c.name), ['app', 'readme.md']); // directories first
  assert.deepEqual(tree[0].children[1], {name: 'readme.md', file: true, bytes: 3});
  assert.deepEqual(tree[0].children[0].children.map(c => c.bytes), [10, null]);
  throws(() => normalizeProjectTree([{path: '../escape.c'}]));
  throws(() => normalizeProjectTree([{path: '/absolute.c'}]));
  throws(() => normalizeProjectTree([{path: 'src//app.c'}]));
  throws(() => normalizeProjectTree(Array.from({length: WORKSPACE_LIMITS.treeFiles + 1}, (_, i) => ({path: `f${i}.c`}))), 'limit-exceeded');
});

test('editor buffers validate revisions and stay bounded', () => {
  const buf = normalizeEditorBuffer({name: 'src/app.c', text: 'int main(void)', revision: 0});
  assert.equal(buf.dirty, false);
  const edited = editEditorBuffer(buf, 'int main(void) { return 0; }', 1);
  assert.equal(edited.dirty, true);
  throws(() => editEditorBuffer(buf, 'x', 2));
  throws(() => editEditorBuffer(buf, 'x'.repeat(WORKSPACE_LIMITS.sourceBytes + 1), 1));
});

test('language support covers every §33 language with honest capabilities', () => {
  for (const id of ['c', 'cpp', 'python', 'rust', 'javascript', 'typescript', 'json', 'yaml', 'xml', 'cmake', 'kconfig', 'devicetree', 'text'])
    assert.ok(Object.hasOwn(LANGUAGE_SUPPORT, id), id);
  for (const id of ['c', 'cpp', 'python', 'rust', 'javascript', 'typescript']) {
    assert.equal(LANGUAGE_SUPPORT[id].highlighting, true);
    assert.equal(LANGUAGE_SUPPORT[id].symbols, true);
    assert.equal(LANGUAGE_SUPPORT[id].diagnostics, 'delegated-to-native-host');
  }
  assert.equal(LANGUAGE_SUPPORT.text.highlighting, false);
});

test('lexical highlighting produces deterministic token spans', () => {
  const source = 'int speed = 42; // clamp\nconst s = "hi";';
  const tokens = highlight(source, 'c');
  const kinds = tokens.map(t => t.kind);
  assert.deepEqual(kinds, ['keyword', 'identifier', 'punctuation', 'number', 'punctuation', 'comment', 'keyword', 'identifier', 'punctuation', 'string', 'punctuation']);
  for (const t of tokens) assert.equal(source.slice(t.start, t.end).length, t.end - t.start);
  assert.deepEqual(highlight(source, 'c'), tokens); // deterministic
  const py = highlight('def run():\n  # note\n  return 1', 'python');
  assert.ok(py.some(t => t.kind === 'comment'));
  assert.ok(py.some(t => t.kind === 'keyword' && t.end - t.start === 3));
  throws(() => highlight('x', 'text'));
  throws(() => highlight('const a = "unterminated', 'javascript'));
});

test('code completion offers keywords and document identifiers over the prefix', () => {
  const source = 'int velocity = 0;\nint volume = 0;\nvelocity = volume;';
  const at = source.indexOf('volu') + 4;
  const candidates = complete(source, 'c', at).map(c => c.label);
  // completion runs in language c: keywords first, then matching identifiers
  assert.ok(candidates.includes('volume'));
  assert.ok(candidates.includes('velocity') === false); // prefix is 'volu'
  assert.ok(candidates.every(c => c.startsWith('volu')));
  const kw = complete('if', 'c', 2).map(c => c.label);
  assert.ok(kw.includes('if'));
  assert.ok(kw.length <= WORKSPACE_LIMITS.completions);
});

test('symbol navigation extracts declarations lexically', () => {
  const c = symbols('struct Vehicle {\n  int wheels;\n};\nstatic int speed(void) { return 0; }', 'c');
  // struct Vehicle is a type symbol; plain function bodies are not inferred
  assert.ok(c.some(s => s.kind === 'type' && s.name === 'Vehicle'));
  const py = symbols('def launch():\n    pass\n\nclass Ecu:\n    pass', 'python');
  assert.deepEqual(py.map(s => [s.kind, s.name]), [['function', 'launch'], ['class', 'Ecu']]);
  assert.equal(py[0].line, 0);
  const rs = symbols('fn brake(p: u8) -> u8 { p }', 'rust');
  assert.deepEqual(rs.map(s => [s.kind, s.name]), [['function', 'brake']]);
  const ts = symbols('interface Sensor {}\nclass Actuator {}', 'typescript');
  assert.deepEqual(ts.map(s => [s.kind, s.name]), [['type', 'Sensor'], ['class', 'Actuator']]);
});

test('reference search counts whole words only', () => {
  const source = 'speed = speed + slower_speed; // speed';
  const refs = findReferences(source, 'speed', 'c');
  assert.equal(refs.length, 2); // 'slower_speed' is one identifier token, not a match
  assert.equal(refs[0].line, 0);
  throws(() => findReferences(source, 'if', 'c'));
  throws(() => findReferences(source, '1bad', 'c'));
});

test('diagnostics validate severity, ranges and bounds', () => {
  const list = normalizeDiagnostics([{severity: 'error', message: 'bad token', line: 3, character: 7, rule: 'E001'}]);
  assert.deepEqual(list[0], {severity: 'error', message: 'bad token', line: 3, character: 7, endLine: null, endCharacter: null, rule: 'E001'});
  throws(() => normalizeDiagnostics([{severity: 'fatal', message: 'x', line: 0, character: 0}]));
  throws(() => normalizeDiagnostics([{severity: 'error', message: 'x', line: 5, character: 2, endLine: 5, endCharacter: 1}]));
  throws(() => normalizeDiagnostics(Array.from({length: WORKSPACE_LIMITS.diagnostics + 1}, () => ({severity: 'info', message: 'x', line: 0, character: 0}))), 'limit-exceeded');
});

test('build tasks and profiles are descriptors, never executions', () => {
  assert.deepEqual(Object.keys(BUILD_PROFILES).sort(), ['debug', 'release', 'test']);
  const task = normalizeBuildTask({profile: 'debug', toolchain: 'gcc-arm', arguments: ['-O0']});
  assert.equal(task.execution, 'NOT RUN');
  assert.equal(task.acceptance, 'NOT RUN');
  throws(() => normalizeBuildTask({profile: 'turbo', toolchain: 'gcc'}));
  throws(() => normalizeBuildTask({profile: 'debug', toolchain: 'gcc;rm -rf /'}));
  const out = normalizeBuildOutput({exitCode: 0, lines: [{stream: 'stdout', text: 'linked'}], startedTick: 1, finishedTick: 4});
  assert.equal(out.acceptance, 'NOT RUN');
  throws(() => normalizeBuildOutput({exitCode: 0, lines: [{stream: 'error', text: 'x'}]}));
  throws(() => normalizeBuildOutput({exitCode: 0, lines: [], startedTick: 5, finishedTick: 2}));
});

test('synthetic terminal refuses commands outside the fixed table', () => {
  let session = createTerminalSession();
  session = submitTerminalCommand(session, 'status');
  assert.equal(session.accepted.quality, 'simulated');
  assert.throws(() => submitTerminalCommand(session, 'rm -rf /'), e => isStudioError(e) && /no shell authority/.test(e.message));
  session = submitTerminalCommand(session, 'clear');
  assert.deepEqual([...session.history], []);
  assert.ok(Object.values(TERMINAL_COMMANDS).every(v => typeof v === 'string'));
});

test('git status reports validate revision, branch and file states', () => {
  const status = normalizeGitStatus({revision: 'a'.repeat(40), branch: 'mission/w3-devws', files: [{path: 'lab/x.mjs', index: 'modified', worktree: 'none'}]});
  assert.equal(status.files.length, 1);
  assert.equal(status.acceptance, 'NOT RUN');
  throws(() => normalizeGitStatus({revision: 'main', branch: 'x', files: []}));
  throws(() => normalizeGitStatus({revision: 'a'.repeat(40), branch: 'x', files: [{path: 'p', index: 'modified', worktree: 'exploded'}]}));
});

test('diffLines computes real, bounded, deterministic hunks', () => {
  const a = 'l1\nl2\nl3\nl4\nl5';
  const b = 'l1\nl2X\nl3\nl4\nl5\nl6';
  const d = diffLines(a, b, 1);
  assert.equal(d.identical, false);
  assert.ok(d.hunks.length >= 1);
  const flat = d.hunks.flatMap(h => [...h.changes]);
  assert.ok(flat.some(c => c.kind === 'add' && c.text === 'l6'));
  assert.ok(flat.some(c => c.kind === 'del' && c.text === 'l2'));
  assert.deepEqual(diffLines(a, b, 1), d); // deterministic
  assert.equal(diffLines(a, a, 3).identical, true);
  throws(() => diffLines('a\n'.repeat(WORKSPACE_LIMITS.diffLines + 1), 'b'), 'limit-exceeded');
});

test('dependency manifests validate and cycles are detected deterministically', () => {
  const manifest = normalizeDependencyManifest({dependencies: [{name: 'core', version: '1.2.3', dev: false}]});
  assert.equal(manifest.dependencies[0].name, 'core');
  throws(() => normalizeDependencyManifest({dependencies: [{name: 'core', version: 'not-a-version'}]}));
  const cyclic = detectDependencyCycles({nodes: ['a', 'b', 'c'], edges: [{from: 'a', to: 'b'}, {from: 'b', to: 'c'}, {from: 'c', to: 'a'}]});
  assert.equal(cyclic.acyclic, false);
  assert.equal(cyclic.cycles.length, 1);
  assert.deepEqual([...cyclic.cycles[0]], ['a', 'b', 'c', 'a']);
  const acyclic = detectDependencyCycles({nodes: ['a', 'b'], edges: [{from: 'a', to: 'b'}]});
  assert.equal(acyclic.acyclic, true);
  throws(() => detectDependencyCycles({nodes: ['a'], edges: [{from: 'a', to: 'ghost'}]}));
});

test('breakpoints and call stacks validate bounds and identity', () => {
  const bp = normalizeBreakpoints({document: 'lab/x.mjs', lines: [10, 2]});
  assert.deepEqual([...bp.lines], [2, 10]);
  throws(() => normalizeBreakpoints({document: 'x', lines: [3, 3]}));
  throws(() => normalizeBreakpoints({document: 'x', lines: [0]}));
  const stack = normalizeCallStack({frames: [{function: 'main', line: 3}, {function: 'tick::step'}]});
  assert.deepEqual(stack.frames.map(f => f.depth), [0, 1]);
  assert.equal(stack.frames[1].location, null);
  throws(() => normalizeCallStack({frames: Array.from({length: WORKSPACE_LIMITS.callStackFrames + 1}, () => ({function: 'f'}))}), 'limit-exceeded');
});

test('watch expressions evaluate a bounded arithmetic subset over scope data', () => {
  const scope = {speed: 12.5, enabled: true, ecu: {load: 3}};
  assert.equal(evaluateWatchExpression('speed * 2 + 1', scope).value, 26);
  assert.equal(evaluateWatchExpression('ecu.load > 2 && enabled', scope).value, true);
  assert.equal(evaluateWatchExpression('-speed', scope).value, -12.5);
  assert.equal(evaluateWatchExpression('(1 + 2) * (3 - 1)', scope).value, 6);
  assert.equal(evaluateWatchExpression('speed != 12.5', scope).value, false);
  assert.throws(() => evaluateWatchExpression('ghost', scope));
  assert.throws(() => evaluateWatchExpression('1 / 0', scope));
  assert.throws(() => evaluateWatchExpression('speed = 3', scope));
  assert.throws(() => evaluateWatchExpression('!speed', scope));
  assert.throws(() => evaluateWatchExpression('x'.repeat(WORKSPACE_LIMITS.watchExpressionLength + 1), scope));
  assert.equal(evaluateWatchExpression('speed', scope).quality, 'simulated');
});