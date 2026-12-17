// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// C06 track: supported language scope (C, C++, Rust, Python), lexical syntax
// highlighting, symbol navigation and multi-ECU source context on the bounded
// workbench primitives. Language servers remain the source of semantic truth;
// these checks cover the integrated lexical layer only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceLanguage,sourceTokens,sourceSymbols,sourceCompletions,searchWorkspace,previewWorkspaceReplacement,applyWorkspaceReplacement,bindCompilerDiagnostics,conflictMarkers,formatSourceWhitespace} from '../core/source-workbench.mjs';
import {admitSemanticQuery} from '../desktop/development.mjs';

test('C support scope: detection, highlighting and function/struct symbols', () => {
  assert.equal(sourceLanguage('src/runtime/core/src/core.c'), 'c');
  assert.equal(sourceLanguage('include/zarc/core.h'), 'c');
  const text = '// portable core\n/* bounded */\nstruct Engine { int id; };\nstatic int zarc_admit(void) { volatile unsigned tick = 0; return (int)tick; }\n';
  const tokens = sourceTokens(text, 'c');
  for (const token of tokens) assert.equal(text.slice(token.start, token.end), token.value);
  assert.ok(tokens.some(t => t.kind === 'comment' && t.value.startsWith('//')));
  assert.ok(tokens.some(t => t.kind === 'comment' && t.value.startsWith('/*')));
  assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === 'volatile'));
  assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === 'unsigned'));
  assert.ok(tokens.some(t => t.kind === 'number' && t.value === '0'));
  const symbols = sourceSymbols(text, 'c');
  assert.deepEqual(symbols.map(s => [s.name, s.kind]), [['Engine', 'struct'], ['zarc_admit', 'function']]);
  // A declaration without a call shape is not a function symbol.
  assert.ok(!symbols.some(s => s.name === 'tick'));
  assert.deepEqual(sourceSymbols('int main(void) { return 0; }', 'c').map(s => [s.name, s.kind]), [['main', 'function']]);
});

test('C++ support scope: keywords, classes and member functions', () => {
  assert.equal(sourceLanguage('lib/sensor.cpp'), 'cpp');
  assert.equal(sourceLanguage('include/sensor.hpp'), 'cpp');
  const text = 'class Sensor {\npublic:\n  constexpr int read() { return 42; }\n};\nauto scale = 2;\n';
  const tokens = sourceTokens(text, 'cpp');
  assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === 'class'));
  assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === 'constexpr'));
  assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === 'public'));
  const symbols = sourceSymbols(text, 'cpp');
  assert.deepEqual(symbols.map(s => [s.name, s.kind]), [['Sensor', 'class'], ['read', 'function']]);
});

test('Rust support scope: keywords, functions and completions', () => {
  assert.equal(sourceLanguage('src/main.rs'), 'rust');
  const text = 'pub fn drive(speed: u8) -> u8 { speed }\nlet mut counter = 0;\n';
  const tokens = sourceTokens(text, 'rust');
  for (const keyword of ['pub', 'fn', 'let', 'mut'])
    assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === keyword), keyword);
  assert.deepEqual(sourceSymbols(text, 'rust').map(s => [s.name, s.kind]), [['drive', 'fn']]);
  assert.ok(sourceCompletions(text, 'rust', 'st').includes('static'));
});

test('Python support scope: keywords, definitions and completions', () => {
  assert.equal(sourceLanguage('tools/setup.py'), 'python');
  const text = 'def drive(speed):\n    # bounded loop\n    return speed\n';
  const tokens = sourceTokens(text, 'python');
  assert.ok(tokens.some(t => t.kind === 'keyword' && t.value === 'def'));
  assert.ok(tokens.some(t => t.kind === 'comment' && t.value.startsWith('#')));
  assert.deepEqual(sourceSymbols(text, 'python').map(s => [s.name, s.kind]), [['drive', 'def']]);
  assert.ok(sourceCompletions(text, 'python', 'lam').includes('lambda'));
});

test('multi-ECU source context: search, replacement and diagnostics bind per ECU', () => {
  const documents = [
    {name:'ecu-a/src/main.c', text:'int tick;\r\ntick = run();'},
    {name:'ecu-b/src/main.c', text:'int tick;\r\ntick = idle();'},
    {name:'shared/inc/types.h', text:'/* tick definition pending */'}
  ];
  const found = searchWorkspace(documents, 'tick');
  assert.deepEqual(found.map(f => f.name), ['ecu-a/src/main.c', 'ecu-b/src/main.c', 'shared/inc/types.h']);
  assert.equal(found[0].matches.length, 2);
  assert.equal(found[2].matches.length, 1);
  const preview = previewWorkspaceReplacement(documents, 'tick', 'heartbeat');
  assert.deepEqual(preview.map(p => [p.name, p.count]), [['ecu-a/src/main.c', 2], ['ecu-b/src/main.c', 2], ['shared/inc/types.h', 1]]);
  const applied = applyWorkspaceReplacement(documents, preview);
  assert.equal(applied[0].text, 'int heartbeat;\r\nheartbeat = run();');
  assert.equal(applied[2].text, '/* heartbeat definition pending */');
  // A stale ECU copy refuses the whole workspace replacement.
  assert.throws(() => applyWorkspaceReplacement([{...documents[0], text:'changed'}, ...documents.slice(1)], preview), /Stale/);
  const diagnostics = bindCompilerDiagnostics(documents, 'ecu-b/src/main.c:2:3: error: bad call\necu-c/src/main.c:1: error: unknown ECU');
  assert.deepEqual(diagnostics.map(d => [d.binding, d.documentIndex]), [['line-only', 1], ['unresolved', null]]);
  assert.equal(documents[1].text.slice(diagnostics[0].start, diagnostics[0].end), 'tick = idle();');
  assert.deepEqual(conflictMarkers('<<<<<<< ecu-a\nx\n=======\ny\n>>>>>>> ecu-b').map(m => m.marker), ['<<<<<<<', '=======', '>>>>>>>']);
});

test('formatting stays horizontal-whitespace bounded across ECU copies', () => {
  assert.equal(formatSourceWhitespace('int\ta;\t  \r\n\tb  '), 'int\ta;\r\n\tb');
});

test('semantic query gate keeps the exposed action surface stable', () => {
  const q = {document:'src/runtime/core/src/core.c', sourceSha256:'a'.repeat(64), line:1, character:2};
  assert.deepEqual(admitSemanticQuery('definition', q), q);
  // Staged wiring: clangd formatting is implemented in the trusted worker
  // (tools/native_development.py) but the desktop service action list and the
  // C01-owned desktop/main.mjs query-key gate are unchanged until the
  // integrator wires it (C06 integration item). This guard documents that.
  assert.throws(() => admitSemanticQuery('formatting', q));
  assert.throws(() => admitSemanticQuery('formatting', {...q, newName:'x'}));
});