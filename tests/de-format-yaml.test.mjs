/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded YAML ingestion (closure wave W7, item S29-13): block mappings,
// sequences and scalars; anchors/tags/flow/multi-document refused.
// Simulated basis only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseYamlText} from '../lab/comm-compatibility.mjs';

test('YAML ingestion decodes block mappings, sequences and scalars',()=>{
  const text=[
    'top: hello',
    'flag: true',
    'empty:',
    'list:',
    '- 1',
    '- 2',
    'signals:',
    '  - name: speed',
    '    unit: km/h',
    '  - name: rpm',
    'meta:',
    '  basis: simulated',
    '',
  ].join('\n');
  const result=parseYamlText(text);
  assert.equal(result.schema,'zarc-studio.format-yaml-ingest/1');
  assert.deepEqual(result.document,{
    top:'hello',flag:true,empty:null,list:[1,2],
    signals:[{name:'speed',unit:'km/h'},{name:'rpm'}],
    meta:{basis:'simulated'},
  });
  assert.ok(result.nodeCount>0);
  assert.equal(result.basis,'simulated');
});

test('YAML ingestion refuses unsupported constructs and indentation errors',()=>{
  assert.throws(()=>parseYamlText(''),/string|budget/i);
  assert.throws(()=>parseYamlText('a: &anchor x\n'),/anchor/i);
  assert.throws(()=>parseYamlText('a: *alias\n'),/alias/i);
  assert.throws(()=>parseYamlText('a: !!str x\n'),/tag/i);
  assert.throws(()=>parseYamlText('a: {b: 1}\n'),/flow/i);
  assert.throws(()=>parseYamlText('---\na: 1\n---\nb: 2\n'),/document/i);
  assert.throws(()=>parseYamlText('\ta: 1\n'),/indent|column|tab/i);
  assert.throws(()=>parseYamlText('a:\n    b: 1\n   c: 2\n'),/indentation/i);
});