/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* §33-30 config-language completion and symbol navigation. Lexical, bounded,
 * deterministic — no schema or semantic inference is claimed. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LANGUAGE_SUPPORT, complete, symbols, highlight} from '../lab/w3-devws-workspace.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('config languages advertise honest completion and symbol capabilities', () => {
  for (const id of ['json', 'yaml', 'xml', 'cmake', 'kconfig', 'devicetree']) {
    assert.equal(LANGUAGE_SUPPORT[id].completion, true, id);
    assert.equal(LANGUAGE_SUPPORT[id].symbols, true, id);
  }
  assert.equal(LANGUAGE_SUPPORT.text.completion, false);
  assert.equal(LANGUAGE_SUPPORT.text.symbols, false);
});

test('json completion offers document keys and value keywords', () => {
  const src = '{\n  "engine": "gasoline",\n  "boost": {\n    "maxBar": 2.5\n  }\n}\n';
  const labels = complete(src, 'json', src.length).map(c => c.label);
  assert.ok(labels.includes('engine'));
  assert.ok(labels.includes('boost'));
  assert.ok(labels.includes('maxBar'));
  assert.ok(labels.includes('true')); // value keywords still complete
  const keys = complete(src, 'json', src.length).filter(c => c.kind === 'key').map(c => c.label);
  assert.deepEqual(keys, ['boost', 'engine', 'maxBar']); // sorted, deduplicated
});

test('yaml completion offers line keys', () => {
  const src = 'canBUS:\n  bitrate: 500000\nfirmware:\n  version: 3\n';
  const keys = complete(src, 'yaml', src.length).filter(c => c.kind === 'key').map(c => c.label);
  assert.deepEqual(keys, ['bitrate', 'canBUS', 'firmware', 'version']);
});

test('xml completion offers element names', () => {
  const src = '<root>\n  <ecu id="a">\n    <sensor unit="rpm"/>\n  </ecu>\n</root>\n';
  const elements = complete(src, 'xml', src.length).filter(c => c.kind === 'element').map(c => c.label);
  assert.ok(elements.includes('ecu'));
  assert.ok(elements.includes('sensor'));
  assert.ok(elements.includes('root'));
});

test('devicetree completion offers node names and ignores comments', () => {
  const src = '/ {\n  soc {\n    // uart0 {\n    uart1 {\n      compatible = "arm,cortex-a53";\n    };\n  };\n};\n';
  const nodes = complete(src, 'devicetree', src.length).filter(c => c.kind === 'node').map(c => c.label);
  assert.ok(nodes.includes('soc'));
  assert.ok(nodes.includes('uart1'));
  assert.ok(!nodes.includes('uart0'), 'commented-out node must not be offered');
});

test('cmake completion covers commands plus set/option variables', () => {
  const src = 'project(demo)\nset(Demo_VERSION 1.0)\nadd_library(demo_core src/core.c)\n';
  const labels = complete(src, 'cmake', src.length).map(c => c.label);
  assert.ok(labels.includes('add_library'));
  assert.ok(labels.includes('set'));
  assert.ok(labels.includes('Demo_VERSION'));
});

test('kconfig completion covers keywords and symbol names', () => {
  const src = 'config DEMO_ENGINE\n  tristate "Demo engine"\n  default n\n';
  const labels = complete(src, 'kconfig', src.length).map(c => c.label);
  assert.ok(labels.includes('config'));
  assert.ok(labels.includes('DEMO_ENGINE'));
});

test('json symbols are document keys with positions', () => {
  const src = '{\n  "engine": "gasoline",\n  "boost": { "maxBar": 2.5 }\n}\n';
  const found = symbols(src, 'json');
  assert.deepEqual(found.map(s => s.name), ['engine', 'boost', 'maxBar']);
  for (const s of found) {
    assert.equal(s.kind, 'key');
    assert.ok(Number.isInteger(s.line) && s.line >= 0);
    assert.ok(src.split('\n')[s.line].includes(s.name));
  }
});

test('yaml symbols are line keys', () => {
  const src = 'canBUS:\n  bitrate: 500000\n  # not: a key comment\nfirmware:\n  version: 3\n';
  const found = symbols(src, 'yaml');
  assert.deepEqual(found.map(s => s.name), ['canBUS', 'bitrate', 'firmware', 'version']);
  assert.deepEqual(found.map(s => s.kind), ['key', 'key', 'key', 'key']);
  const lineOfBitrate = found.find(s => s.name === 'bitrate');
  assert.equal(src.split('\n')[lineOfBitrate.line], '  bitrate: 500000');
});

test('xml symbols are element declarations, comments excluded', () => {
  const src = '<!-- <ghost/> -->\n<root>\n  <ecu id="a">\n    <sensor unit="rpm"/>\n  </ecu>\n</root>\n';
  const found = symbols(src, 'xml');
  assert.deepEqual(found.map(s => s.name), ['root', 'ecu', 'sensor']);
  assert.ok(found.every(s => s.kind === 'element'));
});

test('devicetree symbols are node declarations, comments excluded', () => {
  const src = '/ {\n  soc {\n    /* uart0 { }; */\n    uart1 {\n      compatible = "arm,cortex-a53";\n    };\n  };\n};\n';
  const found = symbols(src, 'devicetree');
  assert.deepEqual(found.map(s => s.name), ['soc', 'uart1']);
  assert.ok(found.every(s => s.kind === 'node'));
  const lineOfUart1 = found.find(s => s.name === 'uart1');
  assert.equal(src.split('\n')[lineOfUart1.line], '    uart1 {');
});

test('cmake symbols cover library targets and variables', () => {
  const src = 'project(demo)\nset(Demo_VERSION 1.0)\nadd_library(demo_core src/core.c)\nadd_executable(demo_app main.c)\n';
  const found = symbols(src, 'cmake');
  assert.deepEqual(found.map(s => [s.name, s.kind]), [
    ['demo', 'function'],
    ['Demo_VERSION', 'variable'],
    ['demo_core', 'function'],
    ['demo_app', 'function'],
  ]);
});

test('kconfig symbols cover config and choice blocks', () => {
  const src = 'config DEMO_ENGINE\n  tristate "Demo engine"\nchoice DEMO_MODE\n  bool "Fast"\nendchoice\n';
  const found = symbols(src, 'kconfig');
  assert.deepEqual(found.map(s => [s.name, s.kind]), [
    ['DEMO_ENGINE', 'config'],
    ['DEMO_MODE', 'choice'],
  ]);
});

test('symbol extraction stays deterministic and bounded', () => {
  const src = '{\n  "a": 1,\n  "b": 2\n}\n';
  assert.deepEqual(symbols(src, 'json'), symbols(src, 'json'));
  const big = JSON.stringify(Object.fromEntries(Array.from({length: 600}, (_, i) => [`k${i}`, i])));
  const found = symbols(big, 'json');
  assert.ok(found.length <= 512, 'symbol list stays within WORKSPACE_LIMITS.symbols');
});

test('highlighting still works for config languages after the extension', () => {
  const toks = highlight('config FOO\n  default n\n', 'kconfig');
  assert.ok(toks.some(t => t.kind === 'keyword'));
  assert.ok(toks.some(t => t.kind === 'identifier'));
  throws(() => symbols('{', 'text'));
});